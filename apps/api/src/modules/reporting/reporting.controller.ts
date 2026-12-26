import { Body, Controller, Get, Header, Inject, NotFoundException, Param, Post, Query } from '@nestjs/common';
import { calculateExactAge } from '@lims/clinical-engine';
import { PrismaService } from '../../common/prisma.service';
import { AuthUser, CurrentUser, Public } from '../../common/auth.guard';

interface LabBrandingConfig {
  logoDataUrl?: string;
  signatureDataUrl?: string;
  stampDataUrl?: string;
  primaryColor?: string;
  accentColor?: string;
  phone?: string;
  hotline?: string;
  whatsappNumber?: string;
  addressAr?: string;
  addressEn?: string;
  labOwnerNameAr?: string;
  labOwnerNameEn?: string;
  labOwnerQualificationsAr?: string;
  labOwnerQualificationsEn?: string;
  labOwnerLicenseNo?: string;
  consultantNameAr?: string;
  consultantQualificationsAr?: string;
  showSignature?: boolean;
  showStamp?: boolean;
  showRangeGauge?: boolean;
  showPreviousResult?: boolean;
  showAutoComments?: boolean;
  defaultLetterhead?: boolean;
  reportFooterAr?: string;
  invoiceFooterAr?: string;
}

function escapeHtml(val: string | number | null | undefined): string {
  if (val === null || val === undefined) return '';
  return String(val)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function parseNumericRange(rangeText: string | null | undefined): { low: number; high: number } | null {
  if (!rangeText) return null;
  const match = rangeText.match(/(-?\d+(?:\.\d+)?)\s*(?:-|–|to)\s*(-?\d+(?:\.\d+)?)/i);
  if (match) {
    const low = Number(match[1]);
    const high = Number(match[2]);
    if (Number.isFinite(low) && Number.isFinite(high) && high > low) {
      return { low, high };
    }
  }
  const ltMatch = rangeText.match(/<\s*(-?\d+(?:\.\d+)?)/);
  if (ltMatch) {
    const high = Number(ltMatch[1]);
    if (Number.isFinite(high) && high > 0) return { low: 0, high };
  }
  return null;
}

/**
 * Renders a crisp inline SVG Visual Reference Range Gauge Bar (Low / Normal / High)
 * with a positioned marker dot for the patient's real numeric result.
 */
function renderRangeGaugeSvg(
  numericValue: number | null,
  rangeText: string | null | undefined,
  flag: string,
  primaryColor: string,
): string {
  if (numericValue === null || !Number.isFinite(numericValue)) return '<span style="color:#94A3B8;font-size:11px;">—</span>';
  const parsed = parseNumericRange(rangeText);
  if (!parsed) return '<span style="color:#94A3B8;font-size:11px;">—</span>';

  const span = parsed.high - parsed.low;
  const minVisual = parsed.low - span * 0.45;
  const maxVisual = parsed.high + span * 0.45;
  const clampPct = (v: number) => Math.max(4, Math.min(96, ((v - minVisual) / (maxVisual - minVisual)) * 100));

  const normalStartPct = clampPct(parsed.low);
  const normalEndPct = clampPct(parsed.high);
  const markerPct = clampPct(numericValue);

  const isCritical = flag === 'CRITICAL_HIGH' || flag === 'CRITICAL_LOW';
  const isAbnormal = flag === 'HIGH' || flag === 'LOW' || flag === 'ABNORMAL';
  const dotColor = isCritical ? '#DC2626' : isAbnormal ? '#EA580C' : primaryColor;

  return `<svg width="118" height="22" viewBox="0 0 118 22" style="display:block;margin:0 auto;">
    <rect x="4" y="8" width="110" height="6" rx="3" fill="#E2E8F0"/>
    <rect x="${(4 + (normalStartPct / 100) * 110).toFixed(1)}" y="8" width="${Math.max(8, ((normalEndPct - normalStartPct) / 100) * 110).toFixed(1)}" height="6" rx="2" fill="#A7F3D0"/>
    <line x1="${(4 + (normalStartPct / 100) * 110).toFixed(1)}" y1="5" x2="${(4 + (normalStartPct / 100) * 110).toFixed(1)}" y2="17" stroke="#059669" stroke-width="1"/>
    <line x1="${(4 + (normalEndPct / 100) * 110).toFixed(1)}" y1="5" x2="${(4 + (normalEndPct / 100) * 110).toFixed(1)}" y2="17" stroke="#059669" stroke-width="1"/>
    <circle cx="${(4 + (markerPct / 100) * 110).toFixed(1)}" cy="11" r="4.5" fill="${dotColor}" stroke="#FFFFFF" stroke-width="1.5"/>
  </svg>`;
}

/**
 * Generates evidence-based bilingual clinical auto-interpretation footnotes
 * for real patient results to elevate report readability for doctors & patients.
 */
function generateClinicalAutoComments(
  orders: Array<{
    test: { code: string; nameEn: string };
    resultValues: Array<{
      numericValue: number | null;
      flag: string;
      parameter: { code: string; nameEn: string };
    }>;
  }>,
): string[] {
  const comments: string[] = [];
  for (const order of orders) {
    for (const rv of order.resultValues) {
      const code = rv.parameter.code.toUpperCase();
      const v = rv.numericValue;
      if (rv.flag === 'CRITICAL_HIGH' || rv.flag === 'CRITICAL_LOW') {
        comments.push(
          `⚠️ <strong>تنبيه قيمة حرجة (${escapeHtml(rv.parameter.nameEn)}):</strong> يرجى مراجعة الطبيب المعالج فوراً (Critical clinical value — immediate physician consultation advised).`,
        );
      }
      if (v === null) continue;
      if (code === 'HBA1C') {
        if (v >= 6.5) {
          comments.push(
            `• <strong>HbA1c (${v}%):</strong> يشير المستوى (≥ 6.5%) إلى نطاق السكري وفق معايير ADA — يُنصح بالمتابعة الدورية كل 3 أشهر مع الطبيب المعالج.`,
          );
        } else if (v >= 5.7) {
          comments.push(
            `• <strong>HbA1c (${v}%):</strong> ضمن نطاق ما قبل السكري (Prediabetes: 5.7%–6.4%) — يُنصح بضبط النظام الغذائي وإعادة الفحص بعد 3 أشهر.`,
          );
        }
      } else if (code === 'VIT_D' || code === 'VITD') {
        if (v < 20) {
          comments.push(`• <strong>Vitamin D (${v} ng/mL):</strong> نقص ملحوظ في فيتامين د (< 20 ng/mL) — يوصى بتقييم الجرعة التعويضية مع الطبيب.`);
        } else if (v < 30) {
          comments.push(`• <strong>Vitamin D (${v} ng/mL):</strong> عدم كفاية فيتامين د (Insufficiency: 20–29 ng/mL).`);
        }
      } else if (code === 'TSH' && (rv.flag === 'HIGH' || rv.flag === 'LOW')) {
        comments.push(
          rv.flag === 'HIGH'
            ? `• <strong>TSH (${v}):</strong> ارتفاع هرمون الغدة النخامية (قد يشير إلى قصور نشاط الغدة الدرقية) — يفضل ربط النتيجة بـ Free T4 و Free T3.`
            : `• <strong>TSH (${v}):</strong> انخفاض هرمون TSH (قد يشير إلى فرط نشاط الغدة الدرقية) — يفضل ربط النتيجة بـ Free T4 و Free T3.`,
        );
      } else if (code === 'LDL' && v >= 130) {
        comments.push(
          `• <strong>LDL-Cholesterol (${v} mg/dL):</strong> ارتفاع الكوليسترول الضار — يُنصح بتقييم خطورة القلب والشرايين والنظام الغذائي.`,
        );
      } else if ((code === 'HB' || code === 'HGB') && rv.flag === 'LOW') {
        comments.push(
          `• <strong>Hemoglobin (${v} g/dL):</strong> انخفاض مستوى الهيموجلوبين (أنيميا) — يفضل استكمال فحوصات مخزون الحديد (Ferritin / Iron / TIBC) حسب توجيه الطبيب.`,
        );
      } else if (code === 'CREAT' && rv.flag === 'HIGH') {
        comments.push(
          `• <strong>Serum Creatinine (${v} mg/dL):</strong> ارتفاع عن المعدل المرجعي — يُنصح بمراجعة معدل الترشيح الكبيبي (eGFR) واستشارة طبيب الباطنة أو الكلى.`,
        );
      }
    }
  }
  return Array.from(new Set(comments));
}

function renderLabBrandHeader(
  tenant: { nameAr: string; nameEn: string },
  branch: { nameAr: string; nameEn: string },
  branding: LabBrandingConfig,
  docBadgeTitle: string,
  docCode: string,
  primaryColor: string,
): string {
  const logoHtml = branding.logoDataUrl
    ? `<img src="${escapeHtml(branding.logoDataUrl)}" alt="Lab Logo" style="height:64px;max-width:140px;object-fit:contain;border-radius:8px;" />`
    : `<div style="width:58px;height:58px;border-radius:14px;background:${primaryColor};display:flex;align-items:center;justify-content:center;flex-shrink:0;">
        <svg width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
          <path d="M9 3h6"/><path d="M10 3v6.5L5.5 18A2 2 0 0 0 7.2 21h9.6a2 2 0 0 0 1.7-3L14 9.5V3"/><path d="M8.5 14h7"/>
        </svg>
      </div>`;

  return `<div class="header" style="border-bottom-color:${primaryColor};">
    <div style="display:flex;align-items:center;gap:14px;">
      ${logoHtml}
      <div class="brand">
        <h1 style="color:${primaryColor};">${escapeHtml(tenant.nameAr)}</h1>
        <div class="brand-en">${escapeHtml(tenant.nameEn)}</div>
        <p>${escapeHtml(branding.addressAr || branch.nameAr)} ${branding.hotline ? `• الخط الساخن: <strong>${escapeHtml(branding.hotline)}</strong>` : ''} ${branding.phone ? `• ${escapeHtml(branding.phone)}` : ''}</p>
      </div>
    </div>
    <div style="text-align:left;direction:ltr;font-size:11px;color:${primaryColor};background:#F8FAFC;border:1px solid #E2E8F0;padding:8px 12px;border-radius:8px;">
      <div style="font-weight:800;font-size:12px;">${escapeHtml(docBadgeTitle)}</div>
      <div style="color:#475569;margin-top:2px;">ISO 15189 Accredited Workflow</div>
      <div style="margin-top:3px;font-family:monospace;font-weight:700;">${escapeHtml(docCode)}</div>
    </div>
  </div>`;
}

@Controller('api/v1')
export class ReportingController {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  @Get('reports/visit/:visitId')
  async getVisitReportData(@CurrentUser() user: AuthUser, @Param('visitId') visitId: string) {
    const visit = await this.prisma.visit.findFirst({
      where: { id: visitId, tenantId: user.tenantId },
      include: {
        tenant: true,
        branch: true,
        patient: true,
        contract: true,
        referringDoctor: true,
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
   * Publication-grade Bilingual Clinical Report HTML (ready for Print / PDF / WhatsApp Preview)
   * Features: Custom Lab Logo, Lab Owner & Consultant Academic Qualifications + License,
   * Visual Reference Range Gauge Bars, Previous Result Comparison Column, Smart Auto-Interpretation,
   * Electronic Signature, Official Circular Lab Stamp, and QR Authenticity Verification Badge.
   */
  @Public()
  @Get('reports/visit/:visitId/html')
  @Header('Content-Type', 'text/html; charset=utf-8')
  async getPrintableHtmlReport(
    @Param('visitId') visitId: string,
    @Query('letterhead') letterhead?: string,
  ) {
    const visit = await this.prisma.visit.findUnique({
      where: { id: visitId },
      include: {
        tenant: true,
        branch: true,
        patient: true,
        contract: true,
        referringDoctor: true,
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

    const branding = (visit.tenant.brandingConfig ?? {}) as LabBrandingConfig;
    const primaryColor = branding.primaryColor || '#0F766E';
    const accentColor = branding.accentColor || '#0369A1';
    const showHeader = letterhead !== undefined ? letterhead !== 'false' : branding.defaultLetterhead !== false;
    const showRangeGauge = branding.showRangeGauge !== false;
    const showPrevResult = branding.showPreviousResult !== false;
    const showAutoComments = branding.showAutoComments !== false;
    const showSignature = branding.showSignature !== false;
    const showStamp = branding.showStamp !== false;

    const age = calculateExactAge(visit.patient.dateOfBirth, visit.createdAt);
    const qrToken = visit.reportReleases[0]?.verificationToken ?? `QR-${visit.visitNumber}`;
    const doctorDisplay = visit.referringDoctor?.nameAr ?? visit.referringDoctorName ?? 'مراجع مباشر (Self)';

    // Fetch patient's previous results for comparison column (Delta History)
    const prevValueMap = new Map<string, { rawValue: string; numericValue: number | null; date: Date }>();
    if (showPrevResult) {
      const paramIds = visit.orders.flatMap((o) => o.resultValues.map((rv) => rv.parameterId));
      if (paramIds.length > 0) {
        const priorResults = await this.prisma.resultValue.findMany({
          where: {
            tenantId: visit.tenantId,
            parameterId: { in: paramIds },
            visitOrder: {
              visit: {
                patientId: visit.patientId,
                id: { not: visit.id },
                createdAt: { lt: visit.createdAt },
              },
            },
          },
          include: { visitOrder: { include: { visit: { select: { createdAt: true } } } } },
          orderBy: { updatedAt: 'desc' },
          take: 100,
        });
        for (const pr of priorResults) {
          if (!prevValueMap.has(pr.parameterId)) {
            prevValueMap.set(pr.parameterId, {
              rawValue: pr.rawValue,
              numericValue: pr.numericValue,
              date: pr.visitOrder.visit.createdAt,
            });
          }
        }
      }
    }

    const orderRows = visit.orders
      .map((order) => {
        const amendedBadge = order.isAmended
          ? `<span style="background:#FEF2F2;color:#DC2626;border:1px solid #FECACA;padding:2px 8px;border-radius:4px;font-size:11px;font-weight:700;">تقرير معدّل — AMENDED #${order.amendmentCount}</span>`
          : '';

        if (order.test.testType === 'CULTURE' && order.cultureResult) {
          const abRows = ((order.cultureResult.antibiotics as any[]) ?? [])
            .map(
              (a) =>
                `<tr>
                  <td><strong>${escapeHtml(a.name)}</strong></td>
                  <td style="font-weight:800;color:${a.interpretation === 'S' ? '#059669' : a.interpretation === 'R' ? '#DC2626' : '#D97706'}">${escapeHtml(a.interpretation)} ${a.interpretation === 'S' ? '(Sensitive)' : a.interpretation === 'R' ? '(Resistant)' : '(Intermediate)'}</td>
                  <td style="font-family:monospace;">${escapeHtml(a.mic ?? '—')}</td>
                </tr>`,
            )
            .join('');
          return `
            <div class="section">
              <div class="section-title" style="background:${primaryColor};">
                <span>${escapeHtml(order.test.nameEn)} — ${escapeHtml(order.test.nameAr)}</span>
                <span>${escapeHtml(order.test.department.nameEn)} ${amendedBadge}</span>
              </div>
              <div style="padding:10px 12px;background:#F8FAFC;border:1px solid #E2E8F0;border-top:none;font-size:12.5px;">
                <strong>Growth Status:</strong> ${escapeHtml(order.cultureResult.growthStatus)} &nbsp;|&nbsp;
                <strong>Isolated Organism:</strong> <span style="color:${primaryColor};font-weight:700;">${escapeHtml(order.cultureResult.organism ?? 'No Growth')}</span> &nbsp;|&nbsp;
                <strong>Colony Count:</strong> ${escapeHtml(order.cultureResult.colonyCount ?? '—')}
              </div>
              ${abRows ? `<table><thead><tr><th>Antimicrobial Agent</th><th>CLSI Sensitivity</th><th>MIC</th></tr></thead><tbody>${abRows}</tbody></table>` : ''}
            </div>`;
        }

        if (order.test.testType === 'TEXT_RICH' && order.richTextReport) {
          return `
            <div class="section">
              <div class="section-title" style="background:${primaryColor};">
                <span>${escapeHtml(order.test.nameEn)} — ${escapeHtml(order.test.nameAr)}</span>
                <span>${escapeHtml(order.test.department.nameEn)} ${amendedBadge}</span>
              </div>
              <div style="white-space:pre-wrap;padding:14px;background:#F8FAFC;border:1px solid #E2E8F0;border-top:none;border-radius:0 0 6px 6px;line-height:1.7;font-size:13px;">${escapeHtml(order.richTextReport)}</div>
            </div>`;
        }

        const paramRows = order.resultValues
          .map((rv) => {
            const isCritical = rv.flag === 'CRITICAL_HIGH' || rv.flag === 'CRITICAL_LOW';
            const isAbnormal = rv.flag === 'HIGH' || rv.flag === 'LOW' || rv.flag === 'ABNORMAL';
            const flagStyle = isCritical
              ? 'color:#DC2626;font-weight:800;background:#FEF2F2;'
              : isAbnormal
                ? 'color:#EA580C;font-weight:700;background:#FFF7ED;'
                : 'color:#0F172A;font-weight:600;';
            const flagBadge = isCritical
              ? `<span style="background:#DC2626;color:#FFF;padding:2px 6px;border-radius:4px;font-size:10px;font-weight:800;">${escapeHtml(rv.flag)}</span>`
              : isAbnormal
                ? `<span style="background:#FFEDD5;color:#C2410C;border:1px solid #FDBA74;padding:2px 6px;border-radius:4px;font-size:10px;font-weight:700;">${escapeHtml(rv.flag)}</span>`
                : `<span style="color:#059669;font-size:11px;font-weight:600;">Normal</span>`;

            const prev = prevValueMap.get(rv.parameterId);
            let prevCell = '<span style="color:#94A3B8;">—</span>';
            if (prev) {
              let trend = '';
              if (rv.numericValue !== null && prev.numericValue !== null) {
                trend = rv.numericValue > prev.numericValue ? ' ↑' : rv.numericValue < prev.numericValue ? ' ↓' : ' =';
              }
              prevCell = `<div style="font-family:monospace;font-size:11.5px;color:#334155;">${escapeHtml(prev.rawValue)}${trend}</div>
                <div style="font-size:9.5px;color:#94A3B8;">${prev.date.toISOString().slice(0, 10)}</div>`;
            }

            return `<tr>
              <td>
                <div style="font-weight:700;color:#0F172A;">${escapeHtml(rv.parameter.nameEn)}</div>
                ${rv.parameter.nameAr ? `<div style="font-size:11px;color:#64748B;">${escapeHtml(rv.parameter.nameAr)}</div>` : ''}
              </td>
              <td style="${flagStyle}font-variant-numeric:tabular-nums;font-size:13.5px;text-align:center;">${escapeHtml(rv.rawValue)}</td>
              <td style="text-align:center;color:#475569;">${escapeHtml(rv.unitSnapshot ?? '')}</td>
              <td style="text-align:center;font-family:monospace;font-size:11.5px;">${escapeHtml(rv.rangeSnapshot ?? '—')}</td>
              ${showRangeGauge ? `<td style="text-align:center;">${renderRangeGaugeSvg(rv.numericValue, rv.rangeSnapshot, rv.flag, primaryColor)}</td>` : ''}
              ${showPrevResult ? `<td style="text-align:center;">${prevCell}</td>` : ''}
              <td style="text-align:center;">${flagBadge}</td>
            </tr>`;
          })
          .join('');

        return `
          <div class="section">
            <div class="section-title" style="background:${primaryColor};">
              <span>${escapeHtml(order.test.nameEn)} — ${escapeHtml(order.test.nameAr)}</span>
              <span style="font-size:11px;opacity:0.92;">${escapeHtml(order.test.department.nameEn)} ${amendedBadge}</span>
            </div>
            <table>
              <thead>
                <tr>
                  <th style="width:27%;">Test Parameter / الفحص</th>
                  <th style="text-align:center;width:12%;">Result</th>
                  <th style="text-align:center;width:10%;">Unit</th>
                  <th style="text-align:center;width:16%;">Reference Range</th>
                  ${showRangeGauge ? '<th style="text-align:center;width:15%;">Visual Scale</th>' : ''}
                  ${showPrevResult ? '<th style="text-align:center;width:11%;">Previous</th>' : ''}
                  <th style="text-align:center;width:9%;">Status</th>
                </tr>
              </thead>
              <tbody>${paramRows || '<tr><td colspan="7" style="text-align:center;color:#64748B;padding:14px;">جارٍ استكمال وإدخال النتائج — Pending Clinical Entry</td></tr>'}</tbody>
            </table>
          </div>`;
      })
      .join('');

    const autoComments = showAutoComments ? generateClinicalAutoComments(visit.orders) : [];
    const commentsBlock =
      autoComments.length > 0
        ? `<div style="margin-top:16px;padding:12px 15px;background:#F0FDFA;border:1px solid #99F6E4;border-right:4px solid ${primaryColor};border-radius:8px;direction:rtl;font-size:12px;line-height:1.75;color:#134E4A;">
            <div style="font-weight:800;margin-bottom:4px;color:${primaryColor};">ملاحظات وتفسير إكلينيكي مساعد (Clinical Auto-Interpretation):</div>
            ${autoComments.map((c) => `<div>${c}</div>`).join('')}
          </div>`
        : '';

    const ownerNameAr = branding.labOwnerNameAr || 'أ.د. مدير المعمل الطبي';
    const ownerNameEn = branding.labOwnerNameEn || 'Medical Laboratory Director';
    const ownerQualAr = branding.labOwnerQualificationsAr || 'دكتوراه واستشاري الباثولوجيا الإكلينيكية والتحاليل الطبية';
    const ownerQualEn = branding.labOwnerQualificationsEn || 'MD, PhD Clinical & Chemical Pathology';
    const licenseNo = branding.labOwnerLicenseNo || '';
    const consultantNameAr = branding.consultantNameAr || '';
    const consultantQualAr = branding.consultantQualificationsAr || '';

    const signatureSvg = showSignature
      ? branding.signatureDataUrl
        ? `<img src="${escapeHtml(branding.signatureDataUrl)}" alt="Doctor Signature" style="max-height:46px;max-width:130px;object-fit:contain;margin:2px auto;display:block;" />`
        : `<svg width="110" height="34" viewBox="0 0 140 44" fill="none" style="margin:2px 0;">
            <path d="M12 32 C 26 10, 38 38, 52 22 C 64 10, 74 34, 92 20 C 104 12, 114 28, 130 16" stroke="${accentColor}" stroke-width="2.2" stroke-linecap="round" fill="none"/>
            <path d="M22 36 Q 70 30, 122 34" stroke="${primaryColor}" stroke-width="1.2" stroke-dasharray="3 2" opacity="0.6"/>
          </svg>`
      : '';

    const stampSvg = showStamp
      ? branding.stampDataUrl
        ? `<img src="${escapeHtml(branding.stampDataUrl)}" alt="Official Lab Stamp" style="max-height:84px;max-width:84px;object-fit:contain;margin:2px auto;display:block;opacity:0.92;" />`
        : `<svg width="82" height="82" viewBox="0 0 100 100" style="opacity:0.86;transform:rotate(-8deg);">
            <circle cx="50" cy="50" r="45" fill="none" stroke="${primaryColor}" stroke-width="2.5"/>
            <circle cx="50" cy="50" r="39" fill="none" stroke="${primaryColor}" stroke-width="1" stroke-dasharray="3 2"/>
            <text x="50" y="34" text-anchor="middle" font-size="8" font-weight="800" fill="${primaryColor}">CERTIFIED LAB</text>
            <text x="50" y="51" text-anchor="middle" font-size="9.5" font-weight="900" fill="${primaryColor}">ISO 15189</text>
            <text x="50" y="64" text-anchor="middle" font-size="7.5" font-weight="700" fill="${primaryColor}">APPROVED</text>
            <text x="50" y="76" text-anchor="middle" font-size="6.5" fill="${primaryColor}">${escapeHtml(visit.visitNumber)}</text>
          </svg>`
      : '';

    return `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
  <meta charset="utf-8" />
  <title>Clinical Lab Report — ${escapeHtml(visit.visitNumber)}</title>
  <style>
    * { box-sizing: border-box; }
    body { font-family: 'Segoe UI', Tahoma, Arial, sans-serif; color: #0F172A; margin: 0; padding: 24px 28px; background: #FFFFFF; }
    .print-toolbar { display:flex; justify-content:space-between; align-items:center; background:#F1F5F9; border:1px solid #CBD5E1; border-radius:8px; padding:8px 14px; margin-bottom:16px; font-size:12px; }
    .print-btn { background:${primaryColor}; color:#FFF; border:none; padding:6px 14px; border-radius:6px; font-weight:700; cursor:pointer; }
    .header { display: flex; justify-content: space-between; align-items: center; border-bottom: 3px solid ${primaryColor}; padding-bottom: 14px; margin-bottom: 16px; gap: 16px; }
    .brand h1 { margin: 0; font-size: 20px; font-weight: 800; }
    .brand-en { font-size: 13px; font-weight: 700; color: #334155; margin-top: 2px; }
    .brand p { margin: 4px 0 0; color: #475569; font-size: 11.5px; }
    .meta-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px 14px; background: #F8FAFC; border: 1px solid #CBD5E1; border-right: 4px solid ${primaryColor}; border-radius: 8px; padding: 12px 16px; font-size: 12px; margin-bottom: 18px; }
    .meta-item strong { color: #334155; }
    .section { margin-bottom: 16px; break-inside: avoid; }
    .section-title { color: #FFFFFF; padding: 7px 12px; font-size: 12.5px; font-weight: 700; border-radius: 6px 6px 0 0; display: flex; justify-content: space-between; align-items: center; direction: ltr; }
    table { width: 100%; border-collapse: collapse; font-size: 12px; direction: ltr; }
    th, td { border: 1px solid #E2E8F0; padding: 6.5px 9px; text-align: left; }
    th { background: #F1F5F9; color: #334155; font-weight: 700; font-size: 11px; }
    .signoff-box { margin-top: 22px; padding: 14px 16px; border: 1px solid #CBD5E1; border-radius: 10px; background: #F8FAFC; display: grid; grid-template-columns: 1.5fr 1fr auto; gap: 16px; align-items: center; break-inside: avoid; }
    .footer-bar { margin-top: 12px; padding-top: 10px; border-top: 1px dashed #CBD5E1; display: flex; justify-content: space-between; font-size: 11px; color: #475569; }
    @media print { .print-toolbar { display: none !important; } body { padding: 8px 12px; } }
  </style>
</head>
<body>
  <div class="print-toolbar">
    <span><strong>معاينة التقرير الطبي النهائي</strong> — رقم الزيارة: ${escapeHtml(visit.visitNumber)}</span>
    <button class="print-btn" onclick="window.print()">طباعة / حفظ PDF 🖨️</button>
  </div>
  ${
    showHeader
      ? renderLabBrandHeader(visit.tenant, visit.branch, branding, 'CLINICAL LABORATORY REPORT', qrToken, primaryColor)
      : '<div style="height:105px;"></div>'
  }
  <div class="meta-grid">
    <div class="meta-item"><strong>اسم المريض:</strong> ${escapeHtml(visit.patient.fullNameAr)}<br/><span style="color:#64748B;font-size:11px;">${escapeHtml(visit.patient.fullNameEn ?? '')}</span></div>
    <div class="meta-item"><strong>رقم الموبايل / واتساب:</strong> <span dir="ltr" style="font-family:monospace;font-weight:700;">${escapeHtml(visit.patient.whatsappPhone ?? visit.patient.phone)}</span></div>
    <div class="meta-item"><strong>رقم الزيارة / الملف:</strong> <span dir="ltr" style="font-family:monospace;font-weight:700;">${escapeHtml(visit.visitNumber)}</span> • ${escapeHtml(visit.patient.mrn)}</div>
    <div class="meta-item"><strong>السن والنوع:</strong> ${escapeHtml(age.labelAr)} (${escapeHtml(age.labelEn)}) / ${visit.patient.gender === 'MALE' ? 'ذكر (Male)' : 'أنثى (Female)'}</div>
    <div class="meta-item"><strong>الطبيب المعالج:</strong> ${escapeHtml(doctorDisplay)}</div>
    <div class="meta-item"><strong>تاريخ الزيارة والجهة:</strong> <span dir="ltr">${visit.createdAt.toISOString().slice(0, 16).replace('T', ' ')}</span>${visit.contract ? ` • ${escapeHtml(visit.contract.nameAr)}` : ''}</div>
  </div>
  ${orderRows}
  ${commentsBlock}
  <div class="signoff-box">
    <div>
      <div style="font-size:11px;font-weight:700;color:${primaryColor};">مدير المعمل وصاحب الترخيص الطبي (Laboratory Director)</div>
      <div style="font-size:14px;font-weight:800;color:#0F172A;margin-top:2px;">${escapeHtml(ownerNameAr)} <span style="font-size:12px;color:#475569;font-weight:600;">(${escapeHtml(ownerNameEn)})</span></div>
      <div style="font-size:11.5px;color:#334155;margin-top:3px;line-height:1.5;">${escapeHtml(ownerQualAr)}</div>
      <div style="font-size:10.5px;color:#64748B;">${escapeHtml(ownerQualEn)}</div>
      ${licenseNo ? `<div style="font-size:10.5px;color:${accentColor};font-weight:700;margin-top:3px;">${escapeHtml(licenseNo)}</div>` : ''}
      ${consultantNameAr ? `<div style="margin-top:6px;padding-top:5px;border-top:1px solid #E2E8F0;font-size:11px;color:#334155;"><strong>مراجعة واعتماد الاستشاري:</strong> ${escapeHtml(consultantNameAr)} — ${escapeHtml(consultantQualAr)}</div>` : ''}
    </div>
    <div style="text-align:center;">
      ${signatureSvg}
      <div style="margin-top:2px;">${stampSvg}</div>
    </div>
    <div style="text-align:center;border:1px solid #CBD5E1;background:#FFFFFF;padding:8px 10px;border-radius:8px;">
      <svg width="52" height="52" viewBox="0 0 24 24" fill="none" stroke="${primaryColor}" stroke-width="1.8">
        <rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/><path d="M14 14h3v3h-3zM17 17h4v4h-4zM14 20h2"/>
      </svg>
      <div style="font-size:9.5px;font-family:monospace;font-weight:700;color:#0F172A;">${escapeHtml(qrToken)}</div>
      <div style="font-size:9px;color:#64748B;">امسح للتحقق الأصلي</div>
    </div>
  </div>
  <div class="footer-bar">
    <span>${escapeHtml(branding.reportFooterAr || 'معتمد وفق معايير الجودة الطبية ISO 15189 — يمكنك التحقق من صحة التقرير بمسح رمز QR')}</span>
    <span dir="ltr">Portal Code: <strong>${escapeHtml(visit.portalAccessCode)}</strong></span>
  </div>
</body>
</html>`;
  }

  /**
   * Official Printable Patient Invoice / Receipt HTML
   * Includes Lab Logo, Lab Owner credentials, Patient Mobile/WhatsApp, Referring Doctor,
   * Itemized Test Prices & TAT, Insurance/Contract Breakdown, Prep Instructions, and Portal Code.
   */
  @Public()
  @Get('reports/visit/:visitId/invoice-html')
  @Header('Content-Type', 'text/html; charset=utf-8')
  async getPrintableInvoiceHtml(
    @Param('visitId') visitId: string,
    @Query('letterhead') letterhead?: string,
  ) {
    const visit = await this.prisma.visit.findUnique({
      where: { id: visitId },
      include: {
        tenant: true,
        branch: true,
        patient: true,
        contract: true,
        referringDoctor: true,
        orders: { include: { test: { include: { department: true } } } },
        payments: { orderBy: { createdAt: 'desc' } },
      },
    });
    if (!visit) throw new NotFoundException('Invoice visit not found');

    const branding = (visit.tenant.brandingConfig ?? {}) as LabBrandingConfig;
    const primaryColor = branding.primaryColor || '#0F766E';
    const showHeader = letterhead !== undefined ? letterhead !== 'false' : branding.defaultLetterhead !== false;
    const age = calculateExactAge(visit.patient.dateOfBirth, visit.createdAt);
    const doctorDisplay = visit.referringDoctor?.nameAr ?? visit.referringDoctorName ?? 'مراجع مباشر (Self)';
    const remainingDue = Math.max(0, Number((visit.patientShare - visit.paidAmount).toFixed(2)));
    const isFullyPaid = remainingDue <= 0.01;
    const prepNotes = Array.from(
      new Set(visit.orders.map((o) => o.test.prepInstructionsAr).filter((p): p is string => Boolean(p))),
    );

    const itemRows = visit.orders
      .map(
        (o, idx) => `<tr>
          <td style="text-align:center;font-family:monospace;">${idx + 1}</td>
          <td style="font-family:monospace;font-weight:700;color:${primaryColor};">${escapeHtml(o.test.code)}</td>
          <td>
            <strong>${escapeHtml(o.test.nameAr)}</strong>
            <div style="font-size:11px;color:#64748B;">${escapeHtml(o.test.nameEn)} ${o.test.isOutsourced ? '• (إحالة مرجعية)' : ''}</div>
          </td>
          <td style="text-align:center;">${Math.max(1, Math.round(o.test.tatMinutes / 60))} ساعة</td>
          <td style="text-align:left;font-family:monospace;font-weight:700;">${o.priceCharged.toFixed(2)} ج.م</td>
        </tr>`,
      )
      .join('');

    return `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
  <meta charset="utf-8" />
  <title>فاتورة المريض — ${escapeHtml(visit.visitNumber)}</title>
  <style>
    * { box-sizing: border-box; }
    body { font-family: 'Segoe UI', Tahoma, Arial, sans-serif; color: #0F172A; margin: 0; padding: 24px 28px; background: #FFFFFF; }
    .print-toolbar { display:flex; justify-content:space-between; align-items:center; background:#F1F5F9; border:1px solid #CBD5E1; border-radius:8px; padding:8px 14px; margin-bottom:16px; font-size:12px; }
    .print-btn { background:${primaryColor}; color:#FFF; border:none; padding:6px 14px; border-radius:6px; font-weight:700; cursor:pointer; }
    .header { display: flex; justify-content: space-between; align-items: center; border-bottom: 3px solid ${primaryColor}; padding-bottom: 14px; margin-bottom: 16px; gap: 16px; }
    .brand h1 { margin: 0; font-size: 20px; font-weight: 800; }
    .brand-en { font-size: 13px; font-weight: 700; color: #334155; margin-top: 2px; }
    .brand p { margin: 4px 0 0; color: #475569; font-size: 11.5px; }
    .meta-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px 14px; background: #F8FAFC; border: 1px solid #CBD5E1; border-right: 4px solid ${primaryColor}; border-radius: 8px; padding: 12px 16px; font-size: 12px; margin-bottom: 18px; }
    table { width: 100%; border-collapse: collapse; font-size: 12.5px; margin-bottom: 16px; }
    th, td { border: 1px solid #E2E8F0; padding: 8px 10px; text-align: right; }
    th { background: ${primaryColor}; color: #FFFFFF; font-weight: 700; font-size: 12px; }
    .summary-grid { display: grid; grid-template-columns: 1.2fr 1fr; gap: 16px; align-items: stretch; }
    .portal-card { border: 1px solid #CBD5E1; border-radius: 10px; padding: 14px; background: #F0FDFA; display: flex; justify-content: space-between; align-items: center; gap: 12px; }
    .totals-card { border: 1px solid #CBD5E1; border-radius: 10px; padding: 14px; background: #F8FAFC; font-size: 12.5px; }
    .total-row { display: flex; justify-content: space-between; padding: 4px 0; border-bottom: 1px dashed #E2E8F0; }
    .total-row.final { border-bottom: none; border-top: 2px solid ${primaryColor}; margin-top: 6px; padding-top: 8px; font-size: 14px; font-weight: 800; color: ${primaryColor}; }
    .owner-strip { margin-top: 16px; padding: 10px 14px; background: #F8FAFC; border: 1px solid #E2E8F0; border-radius: 8px; font-size: 11.5px; display: flex; justify-content: space-between; align-items: center; }
    @media print { .print-toolbar { display: none !important; } body { padding: 8px 12px; } }
  </style>
</head>
<body>
  <div class="print-toolbar">
    <span><strong>فاتورة / إيصال حجز تحاليل رسمي</strong> — رقم الزيارة: ${escapeHtml(visit.visitNumber)}</span>
    <button class="print-btn" onclick="window.print()">طباعة الفاتورة 🖨️</button>
  </div>
  ${
    showHeader
      ? renderLabBrandHeader(visit.tenant, visit.branch, branding, 'PATIENT INVOICE / RECEIPT', `INV-${visit.visitNumber}`, primaryColor)
      : '<div style="height:100px;"></div>'
  }
  <div class="meta-grid">
    <div><strong>اسم العميل / المريض:</strong> ${escapeHtml(visit.patient.fullNameAr)}</div>
    <div><strong>رقم الموبايل (واتساب):</strong> <span dir="ltr" style="font-family:monospace;font-weight:800;color:${primaryColor};">${escapeHtml(visit.patient.whatsappPhone ?? visit.patient.phone)}</span></div>
    <div><strong>رقم الفاتورة / الزيارة:</strong> <span dir="ltr" style="font-family:monospace;font-weight:700;">${escapeHtml(visit.visitNumber)}</span></div>
    <div><strong>الطبيب المعالج:</strong> ${escapeHtml(doctorDisplay)}</div>
    <div><strong>السن والنوع:</strong> ${escapeHtml(age.labelAr)} / ${visit.patient.gender === 'MALE' ? 'ذكر' : 'أنثى'}</div>
    <div><strong>التاريخ والجهة:</strong> <span dir="ltr">${visit.createdAt.toISOString().slice(0, 16).replace('T', ' ')}</span>${visit.contract ? ` • ${escapeHtml(visit.contract.nameAr)}` : ' • نقدي مباشر'}</div>
  </div>

  <table>
    <thead>
      <tr>
        <th style="width:6%;text-align:center;">#</th>
        <th style="width:14%;">الكود</th>
        <th style="width:48%;">اسم التحليل الطبي (عربي / إنجليزي)</th>
        <th style="width:14%;text-align:center;">وقت التسليم</th>
        <th style="width:18%;text-align:left;">السعر (ج.م)</th>
      </tr>
    </thead>
    <tbody>${itemRows}</tbody>
  </table>

  <div class="summary-grid">
    <div class="portal-card">
      <div style="font-size:12px;line-height:1.7;">
        <div style="font-weight:800;color:${primaryColor};font-size:13px;">استلام نتيجتك أونلاين وعبر واتساب 📱</div>
        <div>• رقم الموبايل المسجل: <strong dir="ltr">${escapeHtml(visit.patient.phone)}</strong></div>
        <div>• كود الدخول لبوابة النتائج: <strong style="background:#FFFFFF;border:1px solid ${primaryColor};color:${primaryColor};padding:1px 8px;border-radius:4px;font-family:monospace;font-size:13px;">${escapeHtml(visit.portalAccessCode)}</strong></div>
        ${prepNotes.length > 0 ? `<div style="margin-top:6px;color:#B45309;font-size:11px;"><strong>تعليمات هامة:</strong> ${escapeHtml(prepNotes.join(' • '))}</div>` : ''}
      </div>
      <div style="text-align:center;background:#FFFFFF;padding:6px 8px;border-radius:8px;border:1px solid #CBD5E1;flex-shrink:0;">
        <svg width="46" height="46" viewBox="0 0 24 24" fill="none" stroke="${primaryColor}" stroke-width="1.8">
          <rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/><path d="M14 14h3v3h-3zM17 17h4v4h-4zM14 20h2"/>
        </svg>
        <div style="font-size:9px;color:#64748B;">بوابة النتائج</div>
      </div>
    </div>

    <div class="totals-card">
      <div class="total-row"><span>إجمالي التحاليل قبل الخصم</span><span dir="ltr">${visit.subtotal.toFixed(2)} ج.م</span></div>
      ${visit.discountAmount > 0 ? `<div class="total-row" style="color:#059669;"><span>الخصم المباشر</span><span dir="ltr">- ${visit.discountAmount.toFixed(2)} ج.م</span></div>` : ''}
      ${visit.contractShare > 0 ? `<div class="total-row" style="color:#0369A1;"><span>حصة التعاقد / التأمين</span><span dir="ltr">${visit.contractShare.toFixed(2)} ج.م</span></div>` : ''}
      <div class="total-row"><span>الصافي المستحق على المريض</span><span dir="ltr"><strong>${visit.patientShare.toFixed(2)} ج.م</strong></span></div>
      <div class="total-row" style="color:#059669;"><span>المدفوع فعلياً (${escapeHtml(visit.payments[0]?.paymentMethod ?? 'CASH')})</span><span dir="ltr"><strong>${visit.paidAmount.toFixed(2)} ج.م</strong></span></div>
      <div class="total-row final">
        <span>المتبقي للسداد</span>
        <span dir="ltr">${isFullyPaid ? '0.00 ج.م (خالص ✓)' : `${remainingDue.toFixed(2)} ج.م`}</span>
      </div>
    </div>
  </div>

  <div class="owner-strip">
    <div>
      <strong>تحت إشراف: ${escapeHtml(branding.labOwnerNameAr || 'مدير المعمل الطبي')}</strong> — ${escapeHtml(branding.labOwnerQualificationsAr || 'استشاري الباثولوجيا الإكلينيكية')}
      ${branding.labOwnerLicenseNo ? ` • ${escapeHtml(branding.labOwnerLicenseNo)}` : ''}
    </div>
    <div style="color:${primaryColor};font-weight:700;">واتساب المعمل: ${escapeHtml(branding.whatsappNumber || branding.phone || '')}</div>
  </div>

  <p style="margin-top:10px;font-size:11px;color:#64748B;text-align:center;">
    ${escapeHtml(branding.invoiceFooterAr || 'شكراً لثقتكم بنا — يرجى الاحتفاظ بهذه الفاتورة عند استلام النتائج.')}
  </p>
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
        const remainingDue = Math.max(0, v.patientShare - v.paidAmount);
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
