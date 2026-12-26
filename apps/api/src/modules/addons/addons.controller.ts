import {
  BadRequestException,
  Body,
  Controller,
  ForbiddenException,
  Get,
  Inject,
  NotFoundException,
  Param,
  Patch,
  Post,
} from '@nestjs/common';
import {
  calculateExactAge,
  evaluateNumericFlag,
  generateUuidV7,
  matchReferenceRange,
} from '@lims/clinical-engine';
import { PrismaService } from '../../common/prisma.service';
import { RealtimeService } from '../../common/realtime.service';
import { AuthUser, CurrentUser, Roles } from '../../common/auth.guard';

export type FeatureKey =
  | 'chronicRecallEngine'
  | 'customSignatureStampUpload'
  | 'doctorPortal'
  | 'familyWallet'
  | 'analyzerInterface'
  | 'whatsappCloudAndPayments';

export const DEFAULT_LAB_FEATURES: Record<FeatureKey, boolean> = {
  chronicRecallEngine: true,
  customSignatureStampUpload: true,
  doctorPortal: false,
  familyWallet: false,
  analyzerInterface: false,
  whatsappCloudAndPayments: false,
};

export interface FeatureDescriptor {
  key: FeatureKey;
  titleAr: string;
  titleEn: string;
  descriptionAr: string;
  category: 'CLINICAL' | 'GROWTH' | 'INTEGRATION' | 'FINTECH';
  route: string;
  defaultEnabled: boolean;
}

export const LAB_FEATURE_CATALOG: FeatureDescriptor[] = [
  {
    key: 'chronicRecallEngine',
    titleAr: 'محرك استعادة ومتابعة المرضى المزمنين',
    titleEn: 'Chronic Patient Recall Engine',
    descriptionAr: 'رصد مرضى السكر التراكمي HbA1c وفيتامين د والغدة TSH والدهون وإرسال تذكيرات متابعة واتساب دورية.',
    category: 'GROWTH',
    route: '/notifications',
    defaultEnabled: true,
  },
  {
    key: 'customSignatureStampUpload',
    titleAr: 'رفع صورة التوقيع والختم الحقيقي للطبيب والمعمل',
    titleEn: 'Custom Signature & Official Stamp Upload',
    descriptionAr: 'رفع صورة شفافة للتوقيع الفعلي والختم الرسمي للمعمل داخل استوديو تنسيق التقرير الطبي.',
    category: 'CLINICAL',
    route: '/report-designer',
    defaultEnabled: true,
  },
  {
    key: 'doctorPortal',
    titleAr: 'بوابة الطبيب المحوّل ومنحنيات تطور الحالات',
    titleEn: 'Doctor Referral Portal & Biomarker Trends',
    descriptionAr: 'بوابة مخصصة للأطباء المحوّلين لمتابعة نتائج مرضاهم فور الاعتماد مع رسوم بيانية لتطور القيم عبر الزيارات.',
    category: 'CLINICAL',
    route: '/doctor-portal',
    defaultEnabled: false,
  },
  {
    key: 'familyWallet',
    titleAr: 'محفظة العائلة والباقات الوقائية والموسمية',
    titleEn: 'Family Health Wallet & Preventive Bundles',
    descriptionAr: 'ربط أفراد الأسرة تحت رقم موبايل واحد مع تنبيهات الفحص السنوي الشامل وباقات وقائية وموسمية.',
    category: 'GROWTH',
    route: '/family-wallet',
    defaultEnabled: false,
  },
  {
    key: 'analyzerInterface',
    titleAr: 'الربط التلقائي مع أجهزة المعمل (ASTM / HL7)',
    titleEn: 'ASTM / HL7 Automated Analyzer Interface',
    descriptionAr: 'استقبال وقراءة رسائل أجهزة الكيمياء والـ CBC والهرمونات (Cobas / Sysmex / Mindray) وإدخال النتائج آلياً.',
    category: 'INTEGRATION',
    route: '/analyzers',
    defaultEnabled: false,
  },
  {
    key: 'whatsappCloudAndPayments',
    titleAr: 'واتساب التلقائي وبوابة الدفع الإلكتروني (Paymob / Fawry / InstaPay)',
    titleEn: 'WhatsApp Cloud API & Online Payments',
    descriptionAr: 'إرسال روابط سداد أونلاين للمرضى وفتح التقرير الطبي وإرساله عبر واتساب تلقائياً فور تأكيد الدفع.',
    category: 'FINTECH',
    route: '/online-payments',
    defaultEnabled: false,
  },
];

const ANALYZER_PROFILES = [
  { id: 'cobas-c311', name: 'Roche Cobas c311 / e411', department: 'الكيمياء والهرمونات', protocol: 'HL7', port: 'TCP:5100', status: 'READY' },
  { id: 'sysmex-xn550', name: 'Sysmex XN-550 Hematology', department: 'أمراض الدم CBC', protocol: 'ASTM', port: 'TCP:5101', status: 'READY' },
  { id: 'mindray-bs240', name: 'Mindray BS-240 / CL-1200i', department: 'الكيمياء والمناعة', protocol: 'HL7', port: 'TCP:5102', status: 'READY' },
  { id: 'beckman-au480', name: 'Beckman Coulter AU480', department: 'الكيمياء السريرية', protocol: 'ASTM', port: 'RS232/TCP:5103', status: 'READY' },
];

const SEASONAL_PREVENTIVE_BUNDLES = [
  {
    code: 'FAMILY_ANNUAL',
    nameAr: 'باقة الاطمئنان السنوي الشامل للأسرة',
    targetAr: 'للكبار (سنوياً)',
    tests: ['CBC', 'HBA1C', 'LIPID', 'LFT', 'KFT', 'TSH', 'VIT_D'],
    discountPct: 25,
    priceEgp: 1350,
  },
  {
    code: 'PRE_MARITAL',
    nameAr: 'باقة فحوصات ما قبل الزواج الشاملة',
    targetAr: 'للمقبلين على الزواج',
    tests: ['CBC', 'ABO_RH', 'HB_ELEC', 'HBSAG', 'HCV_AB', 'HIV_COMBO', 'FBS'],
    discountPct: 20,
    priceEgp: 980,
  },
  {
    code: 'RAMADAN_DIAB',
    nameAr: 'باقة متابعة صيام رمضان والسكري',
    targetAr: 'لمرضى السكر والضغط',
    tests: ['HBA1C', 'FBS', 'KFT', 'LIPID', 'URINE'],
    discountPct: 20,
    priceEgp: 690,
  },
  {
    code: 'KIDS_GROWTH',
    nameAr: 'باقة صحة ونمو الأطفال والمدرسة',
    targetAr: 'للأطفال من 2 إلى 14 سنة',
    tests: ['CBC', 'FERRITIN', 'VIT_D', 'CA_TOTAL', 'STOOL'],
    discountPct: 20,
    priceEgp: 720,
  },
];

/**
 * Parses raw HL7 v2.5 OBX segments or ASTM E1394 Result (R|) frames into code/value pairs.
 */
function parseAnalyzerPayload(protocol: 'HL7' | 'ASTM', rawPayload: string): Array<{ code: string; value: string; unit?: string }> {
  const lines = rawPayload
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  const parsed: Array<{ code: string; value: string; unit?: string }> = [];

  for (const line of lines) {
    if (protocol === 'HL7' && line.startsWith('OBX|')) {
      const cols = line.split('|');
      const codeField = (cols[3] ?? '').split('^')[0]?.trim().toUpperCase();
      const valField = (cols[5] ?? '').trim();
      const unitField = (cols[6] ?? '').trim() || undefined;
      if (codeField && valField) parsed.push({ code: codeField, value: valField, unit: unitField });
    } else if (protocol === 'ASTM' && line.startsWith('R|')) {
      const cols = line.split('|');
      const testParts = (cols[2] ?? '').split('^').filter(Boolean);
      const codeField = (testParts[testParts.length - 1] ?? '').trim().toUpperCase();
      const valField = (cols[3] ?? '').trim();
      const unitField = (cols[4] ?? '').trim() || undefined;
      if (codeField && valField) parsed.push({ code: codeField, value: valField, unit: unitField });
    }
  }
  return parsed;
}

@Controller('api/v1/addons')
export class AddonsController {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(RealtimeService) private readonly realtime: RealtimeService,
  ) {}

  private async getResolvedFeatures(tenantId: string): Promise<Record<FeatureKey, boolean>> {
    const sub = await this.prisma.subscription.findFirst({
      where: { tenantId },
      orderBy: { createdAt: 'desc' },
    });
    const stored = (sub?.featureFlags ?? {}) as Record<string, boolean>;
    return {
      chronicRecallEngine: stored.chronicRecallEngine ?? DEFAULT_LAB_FEATURES.chronicRecallEngine,
      customSignatureStampUpload: stored.customSignatureStampUpload ?? DEFAULT_LAB_FEATURES.customSignatureStampUpload,
      doctorPortal: stored.doctorPortal ?? DEFAULT_LAB_FEATURES.doctorPortal,
      familyWallet: stored.familyWallet ?? DEFAULT_LAB_FEATURES.familyWallet,
      analyzerInterface: stored.analyzerInterface ?? DEFAULT_LAB_FEATURES.analyzerInterface,
      whatsappCloudAndPayments: stored.whatsappCloudAndPayments ?? DEFAULT_LAB_FEATURES.whatsappCloudAndPayments,
    };
  }

  private async assertFeatureEnabled(tenantId: string, key: FeatureKey) {
    const features = await this.getResolvedFeatures(tenantId);
    if (!features[key]) {
      throw new ForbiddenException(
        `هذه الميزة (${key}) غير مفعّلة حالياً — يمكنك تفعيلها بضغطة واحدة من لوحة التحكم بالميزات (/features).`,
      );
    }
  }

  // ======================== 1. DOCTOR REFERRAL PORTAL ========================

  @Get('doctor-portal/overview')
  async getDoctorPortalOverview(@CurrentUser() user: AuthUser) {
    await this.assertFeatureEnabled(user.tenantId, 'doctorPortal');

    const [doctors, visits] = await Promise.all([
      this.prisma.referringDoctor.findMany({
        where: { tenantId: user.tenantId },
        orderBy: { nameAr: 'asc' },
      }),
      this.prisma.visit.findMany({
        where: { tenantId: user.tenantId },
        include: {
          patient: { select: { id: true, fullNameAr: true, fullNameEn: true, phone: true, gender: true, dateOfBirth: true } },
          referringDoctor: { select: { id: true, nameAr: true, specialtyAr: true } },
          orders: {
            include: {
              test: { select: { code: true, nameAr: true, nameEn: true } },
              resultValues: { include: { parameter: { select: { code: true, nameEn: true, nameAr: true } } } },
            },
          },
        },
        orderBy: { createdAt: 'desc' },
        take: 100,
      }),
    ]);

    const doctorStats = doctors.map((d) => {
      const docVisits = visits.filter((v) => v.referringDoctorId === d.id);
      const uniquePatients = new Set(docVisits.map((v) => v.patientId)).size;
      const abnormalCount = docVisits.reduce(
        (acc, v) => acc + v.orders.reduce((oa, o) => oa + o.resultValues.filter((r) => r.flag !== 'NORMAL').length, 0),
        0,
      );
      return {
        ...d,
        portalCode: `DR-${d.id.slice(-6).toUpperCase()}`,
        visitsCount: docVisits.length,
        uniquePatientsCount: uniquePatients,
        abnormalResultsCount: abnormalCount,
      };
    });

    return { doctors: doctorStats, recentVisits: visits.slice(0, 30) };
  }

  @Get('doctor-portal/patients/:patientId/trends')
  async getPatientBiomarkerTrends(@CurrentUser() user: AuthUser, @Param('patientId') patientId: string) {
    await this.assertFeatureEnabled(user.tenantId, 'doctorPortal');

    const patient = await this.prisma.patient.findFirst({
      where: { id: patientId, tenantId: user.tenantId },
      include: {
        visits: {
          orderBy: { createdAt: 'asc' },
          include: {
            orders: {
              include: {
                resultValues: {
                  where: { numericValue: { not: null } },
                  include: { parameter: { select: { code: true, nameEn: true, nameAr: true } } },
                },
              },
            },
          },
        },
      },
    });
    if (!patient) throw new NotFoundException('Patient not found');

    const seriesMap = new Map<
      string,
      {
        code: string;
        nameEn: string;
        nameAr: string | null;
        unit: string | null;
        points: Array<{ date: string; visitNumber: string; value: number; flag: string }>;
      }
    >();

    for (const v of patient.visits) {
      for (const o of v.orders) {
        for (const rv of o.resultValues) {
          if (rv.numericValue === null) continue;
          const entry = seriesMap.get(rv.parameter.code) ?? {
            code: rv.parameter.code,
            nameEn: rv.parameter.nameEn,
            nameAr: rv.parameter.nameAr,
            unit: rv.unitSnapshot,
            points: [],
          };
          entry.points.push({
            date: v.createdAt.toISOString().slice(0, 10),
            visitNumber: v.visitNumber,
            value: rv.numericValue,
            flag: rv.flag,
          });
          seriesMap.set(rv.parameter.code, entry);
        }
      }
    }

    return {
      patient: {
        id: patient.id,
        fullNameAr: patient.fullNameAr,
        phone: patient.phone,
        age: calculateExactAge(patient.dateOfBirth),
      },
      series: Array.from(seriesMap.values()),
    };
  }

  // ======================== 2. FAMILY HEALTH WALLET ========================

  @Get('family-wallet')
  async getFamilyWallets(@CurrentUser() user: AuthUser) {
    await this.assertFeatureEnabled(user.tenantId, 'familyWallet');

    const patients = await this.prisma.patient.findMany({
      where: { tenantId: user.tenantId, deletedAt: null },
      include: {
        visits: {
          orderBy: { createdAt: 'desc' },
          take: 5,
          select: { id: true, visitNumber: true, createdAt: true, netTotal: true, status: true },
        },
      },
      orderBy: { createdAt: 'desc' },
      take: 150,
    });

    const walletMap = new Map<
      string,
      {
        familyPhone: string;
        headNameAr: string;
        members: Array<{
          id: string;
          mrn: string;
          fullNameAr: string;
          relationAr: string;
          ageLabelAr: string;
          lastVisitDate: Date | null;
          visitsCount: number;
          annualCheckupDue: boolean;
        }>;
      }
    >();

    const oneYearAgo = Date.now() - 365 * 86_400_000;
    for (const p of patients) {
      const notes = (p.medicalNotes ?? {}) as Record<string, string>;
      const groupPhone = (notes.familyGroupPhone || p.phone).trim();
      const relationAr = notes.familyRelationAr || 'رب الأسرة / أساسي';
      const lastVisit = p.visits[0]?.createdAt ?? null;
      const annualCheckupDue = !lastVisit || lastVisit.getTime() < oneYearAgo;

      const wallet = walletMap.get(groupPhone) ?? {
        familyPhone: groupPhone,
        headNameAr: p.fullNameAr,
        members: [],
      };
      wallet.members.push({
        id: p.id,
        mrn: p.mrn,
        fullNameAr: p.fullNameAr,
        relationAr,
        ageLabelAr: calculateExactAge(p.dateOfBirth).labelAr,
        lastVisitDate: lastVisit,
        visitsCount: p.visits.length,
        annualCheckupDue,
      });
      walletMap.set(groupPhone, wallet);
    }

    return {
      wallets: Array.from(walletMap.values()).sort((a, b) => b.members.length - a.members.length),
      preventiveBundles: SEASONAL_PREVENTIVE_BUNDLES,
    };
  }

  @Post('family-wallet/link')
  async linkFamilyMember(
    @CurrentUser() user: AuthUser,
    @Body() body: { patientId: string; familyPhone: string; relationAr: string },
  ) {
    await this.assertFeatureEnabled(user.tenantId, 'familyWallet');
    const patient = await this.prisma.patient.findFirst({
      where: { id: body.patientId, tenantId: user.tenantId },
    });
    if (!patient) throw new NotFoundException('Patient not found');

    const prevNotes = (patient.medicalNotes ?? {}) as Record<string, unknown>;
    const updated = await this.prisma.patient.update({
      where: { id: patient.id },
      data: {
        medicalNotes: {
          ...prevNotes,
          familyGroupPhone: body.familyPhone.trim(),
          familyRelationAr: body.relationAr.trim() || 'فرد بالأسرة',
        } as any,
      },
    });

    this.realtime.emit({
      tenantId: user.tenantId,
      type: 'FAMILY_WALLET_UPDATED',
      channel: 'WEB',
      summaryAr: `تم ربط ${patient.fullNameAr} (${body.relationAr}) بمحفظة العائلة ${body.familyPhone}`,
      entityType: 'PATIENT',
      entityId: patient.id,
    });

    return updated;
  }

  // ======================== 3. ASTM / HL7 ANALYZER INTERFACE ========================

  @Get('analyzers')
  async getAnalyzersOverview(@CurrentUser() user: AuthUser) {
    await this.assertFeatureEnabled(user.tenantId, 'analyzerInterface');

    const [recentSamples, logs] = await Promise.all([
      this.prisma.sample.findMany({
        where: { tenantId: user.tenantId },
        include: {
          visit: { include: { patient: { select: { fullNameAr: true } } } },
          orders: { include: { test: { select: { code: true, nameAr: true } } } },
        },
        orderBy: { createdAt: 'desc' },
        take: 15,
      }),
      this.prisma.auditLog.findMany({
        where: { tenantId: user.tenantId, action: 'ANALYZER_HL7_INGESTED' },
        orderBy: { createdAt: 'desc' },
        take: 20,
      }),
    ]);

    return {
      analyzers: ANALYZER_PROFILES,
      recentSamples,
      ingestionLogs: logs,
    };
  }

  @Post('analyzers/ingest')
  async ingestAnalyzerTransmission(
    @CurrentUser() user: AuthUser,
    @Body()
    body: {
      protocol: 'HL7' | 'ASTM';
      analyzerName: string;
      sampleBarcode: string;
      rawPayload: string;
    },
  ) {
    await this.assertFeatureEnabled(user.tenantId, 'analyzerInterface');

    const parsedItems = parseAnalyzerPayload(body.protocol, body.rawPayload);
    if (parsedItems.length === 0) {
      throw new BadRequestException('لم يتم العثور على سطور نتائج صالحة (OBX| لـ HL7 أو R| لـ ASTM)');
    }

    const sample = await this.prisma.sample.findFirst({
      where: { tenantId: user.tenantId, barcode: body.sampleBarcode.trim() },
      include: {
        visit: { include: { patient: true } },
        orders: {
          include: {
            test: { include: { parameters: { include: { referenceRanges: true } } } },
          },
        },
      },
    });
    if (!sample) throw new NotFoundException(`لم يتم العثور على عينة بالباركود ${body.sampleBarcode}`);

    const ageDays = calculateExactAge(sample.visit.patient.dateOfBirth, sample.visit.createdAt).totalDays;
    const saved: Array<{ parameterCode: string; rawValue: string; flag: string; orderId: string }> = [];

    for (const order of sample.orders) {
      for (const param of order.test.parameters) {
        const match = parsedItems.find((pi) => pi.code === param.code.toUpperCase());
        if (!match) continue;

        const numericValue = Number(match.value);
        const isNum = Number.isFinite(numericValue);
        const matchedRange = matchReferenceRange(param.referenceRanges as any, {
          gender: sample.visit.patient.gender as 'MALE' | 'FEMALE',
          ageInDays: ageDays,
          physiologicalState: sample.visit.physiologicalState as any,
        });
        const evaluated = isNum ? evaluateNumericFlag(numericValue, matchedRange) : { flag: 'NORMAL', rangeSnapshot: '' };
        const flag = evaluated.flag;
        const rangeSnapshot =
          evaluated.rangeSnapshot ||
          matchedRange?.displayText ||
          (matchedRange?.lowNormal != null && matchedRange?.highNormal != null
            ? `${matchedRange.lowNormal} - ${matchedRange.highNormal}`
            : null);

        await this.prisma.resultValue.upsert({
          where: { visitOrderId_parameterId: { visitOrderId: order.id, parameterId: param.id } },
          create: {
            id: generateUuidV7(),
            tenantId: user.tenantId,
            visitOrderId: order.id,
            parameterId: param.id,
            rawValue: match.value,
            numericValue: isNum ? numericValue : null,
            flag,
            unitSnapshot: match.unit ?? param.unit,
            rangeSnapshot,
            comment: `Auto-imported via ${body.protocol} (${body.analyzerName})`,
            enteredById: user.userId,
          },
          update: {
            rawValue: match.value,
            numericValue: isNum ? numericValue : null,
            flag,
            unitSnapshot: match.unit ?? param.unit,
            rangeSnapshot,
            comment: `Auto-imported via ${body.protocol} (${body.analyzerName})`,
            enteredById: user.userId,
          },
        });

        await this.prisma.visitOrder.update({
          where: { id: order.id },
          data: { workflowStatus: 'RESULT_ENTERED' },
        });

        saved.push({ parameterCode: param.code, rawValue: match.value, flag, orderId: order.id });
      }
    }

    await this.prisma.recordAudit({
      tenantId: user.tenantId,
      actorUserId: user.userId,
      actorName: `${body.analyzerName} (${body.protocol})`,
      action: 'ANALYZER_HL7_INGESTED',
      entityType: 'SAMPLE',
      entityId: sample.id,
      afterData: { barcode: sample.barcode, protocol: body.protocol, analyzerName: body.analyzerName, saved },
    });

    this.realtime.emit({
      tenantId: user.tenantId,
      type: 'ANALYZER_RESULTS_IMPORTED',
      channel: 'WEB',
      summaryAr: `استيراد تلقائي (${body.protocol}) لعدد ${saved.length} نتيجة من جهاز ${body.analyzerName} للعينة ${sample.barcode}`,
      entityType: 'SAMPLE',
      entityId: sample.id,
    });

    return {
      protocol: body.protocol,
      analyzerName: body.analyzerName,
      sampleBarcode: sample.barcode,
      parsedCount: parsedItems.length,
      matchedAndSavedCount: saved.length,
      saved,
    };
  }

  // ======================== 4. WHATSAPP CLOUD API + ONLINE PAYMENTS ========================

  @Get('online-payments/overview')
  async getOnlinePaymentsOverview(@CurrentUser() user: AuthUser) {
    await this.assertFeatureEnabled(user.tenantId, 'whatsappCloudAndPayments');

    const [tenant, visits] = await Promise.all([
      this.prisma.tenant.findUnique({ where: { id: user.tenantId } }),
      this.prisma.visit.findMany({
        where: { tenantId: user.tenantId },
        include: {
          patient: { select: { fullNameAr: true, phone: true, whatsappPhone: true } },
          payments: { orderBy: { createdAt: 'desc' } },
          reportReleases: { take: 1, orderBy: { releaseVersion: 'desc' } },
        },
        orderBy: { createdAt: 'desc' },
        take: 40,
      }),
    ]);

    const branding = (tenant?.brandingConfig ?? {}) as Record<string, any>;
    const config = branding.onlinePaymentsConfig ?? {
      paymobEnabled: true,
      fawryEnabled: true,
      instapayEnabled: true,
      instapayHandle: 'alnoorlab@instapay',
      whatsappCloudAutoSend: true,
      whatsappPhoneNumberId: 'WA-CLOUD-DEMO-01',
    };

    return {
      config,
      visits: visits.map((v) => {
        const remainingDue = Math.max(0, Number((v.patientShare - v.paidAmount).toFixed(2)));
        return {
          id: v.id,
          visitNumber: v.visitNumber,
          createdAt: v.createdAt,
          patientNameAr: v.patient.fullNameAr,
          phone: v.patient.whatsappPhone ?? v.patient.phone,
          patientShare: v.patientShare,
          paidAmount: v.paidAmount,
          remainingDue,
          isUnlocked: remainingDue <= 0.01,
          qrToken: v.reportReleases[0]?.verificationToken ?? null,
        };
      }),
    };
  }

  @Roles('LAB_OWNER', 'SUPER_ADMIN', 'ACCOUNTANT')
  @Patch('online-payments/config')
  async updateOnlinePaymentsConfig(
    @CurrentUser() user: AuthUser,
    @Body()
    body: {
      paymobEnabled?: boolean;
      fawryEnabled?: boolean;
      instapayEnabled?: boolean;
      instapayHandle?: string;
      whatsappCloudAutoSend?: boolean;
      whatsappPhoneNumberId?: string;
    },
  ) {
    await this.assertFeatureEnabled(user.tenantId, 'whatsappCloudAndPayments');
    const tenant = await this.prisma.tenant.findUnique({ where: { id: user.tenantId } });
    const existing = (tenant?.brandingConfig ?? {}) as Record<string, any>;
    const nextConfig = { ...(existing.onlinePaymentsConfig ?? {}), ...body };

    await this.prisma.tenant.update({
      where: { id: user.tenantId },
      data: { brandingConfig: { ...existing, onlinePaymentsConfig: nextConfig } as any },
    });

    return { saved: true, config: nextConfig };
  }

  @Post('online-payments/settle/:visitId')
  async settleOnlinePaymentAndAutoDeliver(
    @CurrentUser() user: AuthUser,
    @Param('visitId') visitId: string,
    @Body() body: { provider: 'PAYMOB' | 'FAWRY' | 'INSTAPAY'; referenceNo?: string },
  ) {
    await this.assertFeatureEnabled(user.tenantId, 'whatsappCloudAndPayments');

    const visit = await this.prisma.visit.findFirst({
      where: { id: visitId, tenantId: user.tenantId },
      include: { patient: true, tenant: true, reportReleases: { take: 1, orderBy: { releaseVersion: 'desc' } } },
    });
    if (!visit) throw new NotFoundException('Visit not found');

    const remainingDue = Math.max(0, Number((visit.patientShare - visit.paidAmount).toFixed(2)));
    const paymentRef = body.referenceNo || `${body.provider}-${Date.now().toString().slice(-6)}`;

    if (remainingDue > 0.01) {
      await this.prisma.payment.create({
        data: {
          id: generateUuidV7(),
          tenantId: user.tenantId,
          visitId: visit.id,
          paymentType: 'ONLINE_SETTLEMENT',
          paymentMethod: body.provider,
          amount: remainingDue,
          referenceNo: paymentRef,
          createdById: user.userId,
        },
      });
      await this.prisma.visit.update({
        where: { id: visit.id },
        data: { paidAmount: visit.patientShare },
      });
    }

    // Unlock Cloud QR Report immediately upon online payment settlement
    await this.prisma.reportRelease.updateMany({
      where: { visitId: visit.id },
      data: { isFinancialUnlocked: true },
    });

    // Auto-dispatch WhatsApp Business Cloud notification
    const recipient = visit.patient.whatsappPhone ?? visit.patient.phone;
    const messageBody = `✅ تم استلام سدادك الإلكتروني عبر ${body.provider} بمبلغ ${remainingDue.toFixed(2)} ج.م (مرجع: ${paymentRef}) — تم فتح تحميل تقريرك الطبي المعتمد من ${visit.tenant.nameAr} فوراً! كود البوابة: ${visit.portalAccessCode}`;

    const notif = await this.prisma.notificationLog.create({
      data: {
        id: generateUuidV7(),
        tenantId: user.tenantId,
        visitId: visit.id,
        channel: 'WHATSAPP',
        recipient,
        messageBody,
        status: 'SENT',
        sentAt: new Date(),
      },
    });

    this.realtime.emit({
      tenantId: user.tenantId,
      type: 'ONLINE_PAYMENT_SETTLED',
      channel: 'WEB',
      summaryAr: `تم السداد الإلكتروني (${body.provider}) للزيارة ${visit.visitNumber} وفتح التقرير وإرساله عبر واتساب تلقائياً!`,
      entityType: 'VISIT',
      entityId: visit.id,
    });

    return {
      settled: true,
      provider: body.provider,
      amountSettled: remainingDue,
      referenceNo: paymentRef,
      isFinancialUnlocked: true,
      notificationLog: notif,
    };
  }
}
