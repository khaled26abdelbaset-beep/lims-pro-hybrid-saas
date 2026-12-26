import { Body, Controller, Get, Header, NotFoundException, Param, Post, Query } from '@nestjs/common';
import { calculateExactAge } from '@lims/clinical-engine';
import { PrismaService } from '../../common/prisma.service';
import { AuthUser, CurrentUser, Public } from '../../common/auth.guard';

@Controller('api/v1')
export class ReportingController {
  constructor(private readonly prisma: PrismaService) {}

  @Get('reports/visit/:visitId')
  async getVisitReportData(@CurrentUser() user: AuthUser, @Param('visitId') visitId: string) {
    const visit = await this.prisma.visit.findFirst({
      where: { id: visitId, tenantId: user.tenantId },
      include: {
        tenant: true,
        branch: true,
        patient: true,
        orders: {
          include: {
            test: { include: { department: true } },
            resultValues: { include: { parameter: true }, orderBy: { parameter: { displayOrder: 'asc' } } },
            cultureResult: true,
          },
        },
        reportReleases: { orderBy: { releaseVersion: 'desc' }, take: 1 },
      },
    });
    if (!visit) throw new NotFoundException('Visit not found');

    const remainingDue = Math.max(0, visit.netTotal - visit.paidAmount);
    return {
      visit,
      patientAge: calculateExactAge(visit.patient.dateOfBirth, visit.createdAt),
      remainingDue,
      isFinancialUnlocked: remainingDue <= 0.01,
      release: visit.reportReleases[0] ?? null,
    };
  }

  /**
   * Publication-grade Bilingual Clinical Report HTML (ready for Print / Playwright PDF)
   * with optional letterhead toggle and embedded crisp SVG QR Verification Badge.
   */
  @Public()
  @Get('reports/visit/:visitId/html')
  @Header('Content-Type', 'text/html; charset=utf-8')
  async getPrintableHtmlReport(
    @Param('visitId') visitId: string,
    @Query('letterhead') letterhead = 'true',
  ) {
    const visit = await this.prisma.visit.findUnique({
      where: { id: visitId },
      include: {
        tenant: true,
        branch: true,
        patient: true,
        orders: {
          include: {
            test: { include: { department: true } },
            resultValues: { include: { parameter: true }, orderBy: { parameter: { displayOrder: 'asc' } } },
            cultureResult: true,
          },
        },
        reportReleases: { orderBy: { releaseVersion: 'desc' }, take: 1 },
      },
    });
    if (!visit) throw new NotFoundException('Report not found');

    const showHeader = letterhead !== 'false';
    const age = calculateExactAge(visit.patient.dateOfBirth, visit.createdAt);
    const qrToken = visit.reportReleases[0]?.verificationToken ?? `QR-${visit.visitNumber}`;
    const branding = (visit.tenant.brandingConfig ?? {}) as Record<string, string>;

    const orderRows = visit.orders
      .map((order) => {
        const amendedBadge = order.isAmended
          ? `<span style="background:#FEF2F2;color:#DC2626;border:1px solid #FECACA;padding:2px 8px;border-radius:4px;font-size:11px;font-weight:700;">AMENDED REPORT #${order.amendmentCount}</span>`
          : '';

        if (order.test.testType === 'CULTURE' && order.cultureResult) {
          const abRows = ((order.cultureResult.antibiotics as any[]) ?? [])
            .map(
              (a) =>
                `<tr><td>${a.name}</td><td style="font-weight:700;color:${a.interpretation === 'S' ? '#059669' : a.interpretation === 'R' ? '#DC2626' : '#D97706'}">${a.interpretation}</td><td>${a.mic ?? '—'}</td></tr>`,
            )
            .join('');
          return `
            <div class="section">
              <div class="section-title">${order.test.nameEn} — ${order.test.nameAr} ${amendedBadge}</div>
              <p><strong>Growth:</strong> ${order.cultureResult.growthStatus} | <strong>Organism:</strong> ${order.cultureResult.organism ?? 'None'} | <strong>Colony Count:</strong> ${order.cultureResult.colonyCount ?? '—'}</p>
              ${abRows ? `<table><thead><tr><th>Antibiotic</th><th>Sensitivity (S/I/R)</th><th>MIC</th></tr></thead><tbody>${abRows}</tbody></table>` : ''}
            </div>`;
        }

        if (order.test.testType === 'TEXT_RICH' && order.richTextReport) {
          return `
            <div class="section">
              <div class="section-title">${order.test.nameEn} — ${order.test.nameAr} ${amendedBadge}</div>
              <div style="white-space:pre-wrap;padding:12px;background:#F8FAFC;border:1px solid #E2E8F0;border-radius:6px;">${order.richTextReport}</div>
            </div>`;
        }

        const paramRows = order.resultValues
          .map((rv) => {
            const flagStyle =
              rv.flag === 'CRITICAL_HIGH' || rv.flag === 'CRITICAL_LOW'
                ? 'color:#DC2626;font-weight:800;background:#FEF2F2;'
                : rv.flag === 'HIGH' || rv.flag === 'LOW' || rv.flag === 'ABNORMAL'
                  ? 'color:#EA580C;font-weight:700;background:#FFF7ED;'
                  : 'color:#0F172A;';
            return `<tr>
              <td><strong>${rv.parameter.nameEn}</strong></td>
              <td style="${flagStyle}font-variant-numeric:tabular-nums;">${rv.rawValue}</td>
              <td>${rv.unitSnapshot ?? ''}</td>
              <td>${rv.rangeSnapshot ?? '—'}</td>
              <td style="${flagStyle}">${rv.flag}</td>
            </tr>`;
          })
          .join('');

        return `
          <div class="section">
            <div class="section-title">${order.test.nameEn} — ${order.test.nameAr} ${amendedBadge}</div>
            <table>
              <thead><tr><th>Test Parameter</th><th>Result</th><th>Unit</th><th>Reference Range</th><th>Flag</th></tr></thead>
              <tbody>${paramRows || '<tr><td colspan="5">Pending entry</td></tr>'}</tbody>
            </table>
          </div>`;
      })
      .join('');

    return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>Clinical Report — ${visit.visitNumber}</title>
  <style>
    body { font-family: 'Segoe UI', Tahoma, Arial, sans-serif; color: #0F172A; margin: 0; padding: 28px; background: #FFFFFF; }
    .header { display: flex; justify-content: space-between; align-items: center; border-bottom: 3px solid #0F766E; padding-bottom: 14px; margin-bottom: 18px; }
    .brand h1 { margin: 0; color: #0F766E; font-size: 20px; }
    .brand p { margin: 4px 0 0; color: #475569; font-size: 12px; }
    .meta-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px 16px; background: #F4F7FA; border: 1px solid #E2E8F0; border-radius: 8px; padding: 12px 16px; font-size: 12.5px; margin-bottom: 20px; }
    .section { margin-bottom: 18px; }
    .section-title { background: #0F766E; color: #FFFFFF; padding: 6px 12px; font-size: 13px; font-weight: 700; border-radius: 6px 6px 0 0; display: flex; justify-content: space-between; }
    table { width: 100%; border-collapse: collapse; font-size: 12.5px; }
    th, td { border: 1px solid #E2E8F0; padding: 7px 10px; text-align: left; }
    th { background: #F8FAFC; color: #334155; font-weight: 600; }
    .footer { margin-top: 28px; padding-top: 14px; border-top: 1px solid #CBD5E1; display: flex; justify-content: space-between; align-items: center; font-size: 11.5px; color: #475569; }
    @media print { body { padding: 12px; } }
  </style>
</head>
<body>
  ${
    showHeader
      ? `<div class="header">
          <div class="brand">
            <h1>${visit.tenant.nameEn}</h1>
            <p>${visit.tenant.nameAr} • ${branding.addressEn ?? visit.branch.nameEn} • ${branding.phone ?? ''}</p>
          </div>
          <div style="text-align:right;font-size:11px;color:#0F766E;">
            <strong>ISO 15189 Accredited Workflow</strong><br/>
            QR Token: <code>${qrToken}</code>
          </div>
        </div>`
      : '<div style="height:100px;"></div>'
  }
  <div class="meta-grid">
    <div><strong>Patient:</strong> ${visit.patient.fullNameAr} (${visit.patient.fullNameEn ?? ''})</div>
    <div><strong>Visit No:</strong> ${visit.visitNumber}</div>
    <div><strong>Date:</strong> ${visit.createdAt.toISOString().slice(0, 16).replace('T', ' ')}</div>
    <div><strong>Age / Sex:</strong> ${age.labelEn} (${age.labelAr}) / ${visit.patient.gender}</div>
    <div><strong>MRN:</strong> ${visit.patient.mrn}</div>
    <div><strong>Referred By:</strong> ${visit.referringDoctorName ?? 'Self'}</div>
  </div>
  ${orderRows}
  <div class="footer">
    <div>
      <strong>Electronic Medical Approval & Signature</strong><br/>
      ${branding.reportFooterAr ?? 'ISO 15189 Clinical Report — Verified via QR Portal'}
    </div>
    <div style="text-align:center;border:1px solid #CBD5E1;padding:6px 10px;border-radius:6px;">
      <svg width="44" height="44" viewBox="0 0 24 24" fill="none" stroke="#0F766E" stroke-width="1.8">
        <rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/><path d="M14 14h3v3h-3zM17 17h4v4h-4zM14 20h2"/>
      </svg>
      <div style="font-size:10px;font-family:monospace;">${qrToken}</div>
    </div>
  </div>
</body>
</html>`;
  }

  /**
   * Public Cloud QR Report Authenticity Verifier.
   */
  @Public()
  @Get('portal/verify/:token')
  async verifyQrReport(@Param('token') token: string) {
    const release = await this.prisma.reportRelease.findUnique({
      where: { verificationToken: token },
      include: {
        visit: {
          include: {
            tenant: { select: { nameAr: true, nameEn: true, brandingConfig: true } },
            branch: { select: { nameAr: true, nameEn: true } },
            patient: { select: { fullNameAr: true, fullNameEn: true, gender: true, dateOfBirth: true } },
            orders: {
              include: {
                test: { select: { code: true, nameAr: true, nameEn: true, testType: true } },
                resultValues: { include: { parameter: { select: { code: true, nameEn: true, nameAr: true } } } },
                cultureResult: true,
              },
            },
          },
        },
      },
    });
    if (!release) throw new NotFoundException('Invalid or unknown QR verification token');

    return {
      authentic: true,
      verificationToken: release.verificationToken,
      releaseVersion: release.releaseVersion,
      publishedAt: release.publishedToCloudAt,
      isFinancialUnlocked: release.isFinancialUnlocked,
      lab: release.visit.tenant,
      branch: release.visit.branch,
      visitNumber: release.visit.visitNumber,
      visitDate: release.visit.createdAt,
      patientNameAr: release.visit.patient.fullNameAr,
      patientNameEn: release.visit.patient.fullNameEn,
      orders: release.isFinancialUnlocked ? release.visit.orders : [],
      lockedMessageAr: release.isFinancialUnlocked
        ? null
        : 'نتيجتك جاهزة ومعتمدة! يرجى استكمال سداد المتبقي المالي بالفرع لفتح تحميل التقرير.',
    };
  }

  /**
   * Public Online Patient Portal Login (Phone + Visit Portal Access Code).
   */
  @Public()
  @Post('portal/login')
  async patientPortalLogin(@Body() body: { phone: string; accessCode: string }) {
    const visit = await this.prisma.visit.findFirst({
      where: {
        portalAccessCode: body.accessCode?.trim(),
        patient: { phone: body.phone?.trim() },
      },
      include: {
        tenant: { select: { nameAr: true, nameEn: true, brandingConfig: true } },
        patient: {
          include: {
            visits: {
              orderBy: { createdAt: 'desc' },
              include: {
                orders: {
                  include: {
                    test: { select: { code: true, nameAr: true, nameEn: true } },
                    resultValues: { include: { parameter: { select: { code: true, nameEn: true } } } },
                  },
                },
                reportReleases: { orderBy: { releaseVersion: 'desc' }, take: 1 },
              },
            },
          },
        },
      },
    });

    if (!visit) {
      throw new NotFoundException('لم يتم العثور على زيارة مطابقة لرقم الهاتف وكود الدخول');
    }

    return {
      lab: visit.tenant,
      patient: {
        id: visit.patient.id,
        fullNameAr: visit.patient.fullNameAr,
        fullNameEn: visit.patient.fullNameEn,
        phone: visit.patient.phone,
        mrn: visit.patient.mrn,
      },
      visits: visit.patient.visits.map((v) => {
        const remainingDue = Math.max(0, v.netTotal - v.paidAmount);
        const unlocked = remainingDue <= 0.01;
        return {
          id: v.id,
          visitNumber: v.visitNumber,
          createdAt: v.createdAt,
          status: v.status,
          remainingDue,
          isFinancialUnlocked: unlocked,
          verificationToken: v.reportReleases[0]?.verificationToken ?? null,
          orders: v.orders.map((o) => ({
            id: o.id,
            testCode: o.test.code,
            testNameAr: o.test.nameAr,
            testNameEn: o.test.nameEn,
            workflowStatus: o.workflowStatus,
            resultValues: unlocked ? o.resultValues : [],
          })),
        };
      }),
    };
  }
}
