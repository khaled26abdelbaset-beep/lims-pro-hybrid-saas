import { Controller, Get, NotFoundException, Param, Query } from '@nestjs/common';
import {
  calculateExactAge,
  compactSearchKey,
  normalizeBilingualText,
  rankArchiveCandidates,
} from '@lims/clinical-engine';
import { PrismaService } from '../../common/prisma.service';
import { AuthUser, CurrentUser } from '../../common/auth.guard';

@Controller('api/v1/archive')
export class ArchiveController {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * High-Performance Digital Clinical Archive & Multi-Tier Priority Search (<120ms):
   * Flexible combination of ANY filters:
   * - Free query (patient name Ar/En, phone, visit number, barcode, test name/abbr)
   * - Exact date range (dateFrom .. dateTo)
   * - Specific test/abbreviation filter (testQuery)
   * - Abnormal/Critical flag filter (onlyAbnormal)
   * Returns results strictly ranked by Priority 1 (Exact) -> Priority 2 (Prefix/Recent) -> Priority 3 (Partial/Fuzzy/Test).
   */
  @Get('search')
  async searchArchive(
    @CurrentUser() user: AuthUser,
    @Query('q') q?: string,
    @Query('dateFrom') dateFrom?: string,
    @Query('dateTo') dateTo?: string,
    @Query('testQuery') testQuery?: string,
    @Query('onlyAbnormal') onlyAbnormal?: string,
    @Query('status') status?: string,
    @Query('limit') limitStr?: string,
  ) {
    const startMs = performance.now();
    const limit = Math.min(100, Math.max(1, Number(limitStr) || 40));

    const createdAtFilter: any = {};
    if (dateFrom) createdAtFilter.gte = new Date(`${dateFrom}T00:00:00.000Z`);
    if (dateTo) createdAtFilter.lte = new Date(`${dateTo}T23:59:59.999Z`);

    const visits = await this.prisma.visit.findMany({
      where: {
        tenantId: user.tenantId,
        ...(dateFrom || dateTo ? { createdAt: createdAtFilter } : {}),
        ...(status ? { status } : {}),
      },
      include: {
        patient: true,
        branch: { select: { code: true, nameAr: true } },
        samples: { select: { barcode: true, status: true, tubeColor: true } },
        orders: {
          include: {
            test: {
              select: {
                id: true,
                code: true,
                nameAr: true,
                nameEn: true,
                testType: true,
                aliases: { select: { aliasNormalized: true, aliasCompact: true } },
              },
            },
            resultValues: {
              include: { parameter: { select: { code: true, nameEn: true, nameAr: true } } },
            },
          },
        },
        reportReleases: { orderBy: { releaseVersion: 'desc' }, take: 1 },
      },
      orderBy: { createdAt: 'desc' },
      take: 300,
    });

    const normTestQ = normalizeBilingualText(testQuery ?? '');
    const compactTestQ = compactSearchKey(testQuery ?? '');

    const filtered = visits.filter((v) => {
      if (onlyAbnormal === 'true') {
        const hasAbnormal = v.orders.some((o) =>
          o.resultValues.some((rv) => rv.flag !== 'NORMAL'),
        );
        if (!hasAbnormal) return false;
      }

      if (normTestQ) {
        const matchedTest = v.orders.some((o) => {
          const codeC = compactSearchKey(o.test.code);
          const nameN = normalizeBilingualText(`${o.test.nameAr} ${o.test.nameEn}`);
          const aliasMatch = o.test.aliases.some(
            (a) => a.aliasCompact.includes(compactTestQ) || a.aliasNormalized.includes(normTestQ),
          );
          return codeC.includes(compactTestQ) || nameN.includes(normTestQ) || aliasMatch;
        });
        if (!matchedTest) return false;
      }
      return true;
    });

    const candidates = filtered.map((v) => ({
      visitId: v.id,
      visitNumber: v.visitNumber,
      patientId: v.patientId,
      patientNameAr: v.patient.fullNameAr,
      patientNameEn: v.patient.fullNameEn,
      phone: v.patient.phone,
      nationalId: v.patient.nationalId,
      mrn: v.patient.mrn,
      gender: v.patient.gender,
      age: calculateExactAge(v.patient.dateOfBirth, v.createdAt),
      branchNameAr: v.branch.nameAr,
      status: v.status,
      netTotal: v.netTotal,
      paidAmount: v.paidAmount,
      referringDoctorName: v.referringDoctorName,
      verificationToken: v.reportReleases[0]?.verificationToken ?? null,
      barcodes: v.samples.map((s) => s.barcode),
      testCodes: v.orders.map((o) => o.test.code),
      testNamesAr: v.orders.map((o) => o.test.nameAr),
      testNamesEn: v.orders.map((o) => o.test.nameEn),
      abnormalCount: v.orders.reduce(
        (acc, o) => acc + o.resultValues.filter((rv) => rv.flag !== 'NORMAL').length,
        0,
      ),
      criticalCount: v.orders.reduce(
        (acc, o) =>
          acc + o.resultValues.filter((rv) => rv.flag === 'CRITICAL_HIGH' || rv.flag === 'CRITICAL_LOW').length,
        0,
      ),
      orders: v.orders.map((o) => ({
        id: o.id,
        code: o.test.code,
        nameAr: o.test.nameAr,
        nameEn: o.test.nameEn,
        workflowStatus: o.workflowStatus,
        isAmended: o.isAmended,
        resultValues: o.resultValues.map((rv) => ({
          parameterCode: rv.parameter.code,
          parameterNameEn: rv.parameter.nameEn,
          rawValue: rv.rawValue,
          unit: rv.unitSnapshot,
          range: rv.rangeSnapshot,
          flag: rv.flag,
        })),
      })),
      createdAt: v.createdAt,
    }));

    const ranked = rankArchiveCandidates(candidates, q).slice(0, limit);

    return {
      latencyMs: Number((performance.now() - startMs).toFixed(2)),
      total: ranked.length,
      items: ranked,
    };
  }

  /**
   * Full Chronological Patient Archive Timeline + Longitudinal Trends per Parameter.
   */
  @Get('patient/:patientId/timeline')
  async getPatientTimeline(@CurrentUser() user: AuthUser, @Param('patientId') patientId: string) {
    const patient = await this.prisma.patient.findFirst({
      where: { id: patientId, tenantId: user.tenantId },
      include: {
        visits: {
          orderBy: { createdAt: 'desc' },
          include: {
            branch: { select: { nameAr: true, code: true } },
            orders: {
              include: {
                test: { select: { code: true, nameAr: true, nameEn: true, testType: true } },
                resultValues: { include: { parameter: { select: { code: true, nameEn: true, nameAr: true } } } },
                cultureResult: true,
              },
            },
            reportReleases: { orderBy: { releaseVersion: 'desc' }, take: 1 },
          },
        },
      },
    });
    if (!patient) throw new NotFoundException('Patient not found');

    // Build longitudinal numeric trends map per parameter code (oldest -> newest)
    const trends: Record<string, Array<{ date: string; visitNumber: string; value: number; unit: string | null; flag: string }>> = {};
    for (const v of [...patient.visits].reverse()) {
      for (const o of v.orders) {
        for (const rv of o.resultValues) {
          if (rv.numericValue !== null) {
            const key = `${o.test.code}:${rv.parameter.code}`;
            if (!trends[key]) trends[key] = [];
            trends[key].push({
              date: v.createdAt.toISOString().slice(0, 10),
              visitNumber: v.visitNumber,
              value: rv.numericValue,
              unit: rv.unitSnapshot,
              flag: rv.flag,
            });
          }
        }
      }
    }

    return {
      patient: { ...patient, age: calculateExactAge(patient.dateOfBirth) },
      trends,
    };
  }
}
