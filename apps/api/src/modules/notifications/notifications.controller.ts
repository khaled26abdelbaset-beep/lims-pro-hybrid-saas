import { Body, Controller, Get, Inject, NotFoundException, Param, Post } from '@nestjs/common';
import { generateUuidV7 } from '@lims/clinical-engine';
import { PrismaService } from '../../common/prisma.service';
import { RealtimeService } from '../../common/realtime.service';
import { AuthUser, CurrentUser } from '../../common/auth.guard';

function normalizeWhatsAppPhone(phone: string): string {
  const digits = (phone || '').replace(/[^0-9]/g, '');
  if (!digits) return '';
  if (digits.startsWith('00')) return digits.slice(2);
  if (digits.startsWith('01') && digits.length === 11) return `2${digits}`; // Egypt +20
  if (digits.startsWith('0')) return `2${digits}`;
  return digits;
}

function interpolateTemplate(template: string, vars: Record<string, string>): string {
  return template.replace(/\{\{(\w+)\}\}/g, (_, key) => vars[key] ?? '');
}

const DEFAULT_INVOICE_TEMPLATE =
  'مرحباً أ/ {{patientName}} 🏥\nشكراً لتشريفك *{{labName}}*\n\n🧾 *بيانات الفاتورة والحجز:*\n• رقم الزيارة: {{visitNumber}}\n• التحاليل المطلوبة: {{testsList}}\n• الإجمالي: {{netTotal}} ج.م | المدفوع: {{paidAmount}} ج.م | المتبقي: {{remainingDue}} ج.م\n• كود متابعة النتيجة أونلاين: *{{portalCode}}*\n{{prepNote}}\nنتمنى لك دوام الصحة والعافية 🌿';

const DEFAULT_RESULT_TEMPLATE =
  'مرحباً أ/ {{patientName}} 🌿\nيسعدنا إبلاغك بأن نتائج تحاليلك المعتمدة من *{{labName}}* أصبحت جاهزة الآن ✅\n\n📄 *تفاصيل التقرير الطبي:*\n• رقم الزيارة: {{visitNumber}}\n• الطبيب المعالج: {{doctorName}}\n• كود الدخول لبوابة النتائج: *{{portalCode}}*\n• رمز التحقق الأصلي (QR): {{qrToken}}\n• رابط التقرير المباشر: {{reportUrl}}\n\nمع تمنياتنا لك بدوام الصحة والعافية — {{labOwnerName}}';

const CHRONIC_RECALL_RULES: Record<string, { days: number; reasonAr: string }> = {
  HBA1C: { days: 90, reasonAr: 'متابعة السكر التراكمي الدورية (كل 3 شهور وفق إرشادات ADA)' },
  VIT_D: { days: 90, reasonAr: 'إعادة قياس فيتامين د بعد الكورس التعويضي (كل 3 شهور)' },
  TSH: { days: 60, reasonAr: 'متابعة ضبط هرمون الغدة الدرقية TSH (كل شهرين)' },
  THYROID: { days: 60, reasonAr: 'متابعة وظائف الغدة الدرقية الشاملة' },
  LIPID: { days: 90, reasonAr: 'متابعة الدهون والكوليسترول الضار LDL' },
  FERRITIN: { days: 60, reasonAr: 'متابعة مخزون الحديد وتحسن الأنيميا' },
  CBC: { days: 60, reasonAr: 'متابعة صورة الدم الكاملة' },
  KFT: { days: 90, reasonAr: 'متابعة وظائف الكلى والكرياتينين' },
  LFT: { days: 90, reasonAr: 'متابعة وظائف وإنزيمات الكبد' },
  PSA_T: { days: 180, reasonAr: 'فحص دوري وقائي لدلالة البروستاتا PSA' },
  BETA_HCG: { days: 14, reasonAr: 'متابعة تطوّر الحمل المبكر' },
};

@Controller('api/v1')
export class NotificationsAndBiController {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(RealtimeService) private readonly realtime: RealtimeService,
  ) {}

  // ======================== WHATSAPP / SMS DELIVERY CENTER ========================

  @Get('notifications')
  async listNotifications(@CurrentUser() user: AuthUser) {
    return this.prisma.notificationLog.findMany({
      where: { tenantId: user.tenantId },
      orderBy: { createdAt: 'desc' },
      take: 80,
    });
  }

  /**
   * Sends a professional formatted WhatsApp Booking Invoice & Prep Instructions
   * directly to the patient's mobile phone number immediately after reception registration.
   */
  @Post('notifications/send-invoice/:visitId')
  async sendInvoiceNotification(
    @CurrentUser() user: AuthUser,
    @Param('visitId') visitId: string,
    @Body() body: { channel?: 'WHATSAPP' | 'SMS'; publicBaseUrl?: string },
  ) {
    const visit = await this.prisma.visit.findFirst({
      where: { id: visitId, tenantId: user.tenantId },
      include: {
        patient: true,
        tenant: true,
        referringDoctor: true,
        orders: { include: { test: true } },
      },
    });
    if (!visit) throw new NotFoundException('Visit not found');

    const channel = body.channel ?? 'WHATSAPP';
    const recipient = visit.patient.whatsappPhone ?? visit.patient.phone;
    const branding = (visit.tenant.brandingConfig ?? {}) as Record<string, string>;
    const template = branding.whatsappInvoiceTemplate || DEFAULT_INVOICE_TEMPLATE;
    const remainingDue = Math.max(0, Number((visit.patientShare - visit.paidAmount).toFixed(2)));
    const prepList = Array.from(
      new Set(visit.orders.map((o) => o.test.prepInstructionsAr).filter((p): p is string => Boolean(p))),
    );
    const prepNote = prepList.length > 0 ? `• ⚠️ تعليمات التحضير: ${prepList.join(' | ')}\n` : '';
    const testsList = visit.orders.map((o) => `${o.test.nameAr} (${o.test.code})`).join('، ');

    const messageBody = interpolateTemplate(template, {
      patientName: visit.patient.fullNameAr,
      labName: visit.tenant.nameAr,
      visitNumber: visit.visitNumber,
      testsList,
      netTotal: visit.patientShare.toFixed(2),
      paidAmount: visit.paidAmount.toFixed(2),
      remainingDue: remainingDue.toFixed(2),
      portalCode: visit.portalAccessCode,
      prepNote,
      doctorName: visit.referringDoctor?.nameAr ?? visit.referringDoctorName ?? 'مراجع مباشر',
      labOwnerName: branding.labOwnerNameAr || visit.tenant.nameAr,
    });

    const log = await this.prisma.notificationLog.create({
      data: {
        id: generateUuidV7(),
        tenantId: user.tenantId,
        visitId: visit.id,
        channel,
        recipient,
        messageBody,
        status: 'SENT',
        sentAt: new Date(),
      },
    });

    const intlPhone = normalizeWhatsAppPhone(recipient);
    const whatsappDeepLink = `https://wa.me/${intlPhone}?text=${encodeURIComponent(messageBody)}`;

    this.realtime.emit({
      tenantId: user.tenantId,
      type: 'NOTIFICATION_SENT',
      channel: 'WEB',
      summaryAr: `تم إرسال فاتورة الحجز عبر ${channel} للمريض ${visit.patient.fullNameAr}`,
      entityType: 'NOTIFICATION',
      entityId: log.id,
    });

    return { log, whatsappDeepLink, messageBody };
  }

  /**
   * Sends a professional formatted WhatsApp Approved Clinical Report link + QR + Portal Access Code.
   */
  @Post('notifications/send-result/:visitId')
  async sendResultNotification(
    @CurrentUser() user: AuthUser,
    @Param('visitId') visitId: string,
    @Body() body: { channel?: 'WHATSAPP' | 'SMS' | 'EMAIL'; publicBaseUrl?: string },
  ) {
    const visit = await this.prisma.visit.findFirst({
      where: { id: visitId, tenantId: user.tenantId },
      include: {
        patient: true,
        tenant: true,
        referringDoctor: true,
        reportReleases: { take: 1, orderBy: { releaseVersion: 'desc' } },
      },
    });
    if (!visit) throw new NotFoundException('Visit not found');

    const channel = body.channel ?? 'WHATSAPP';
    const recipient = visit.patient.whatsappPhone ?? visit.patient.phone;
    const qrToken = visit.reportReleases[0]?.verificationToken ?? `QR-${visit.visitNumber}`;
    const branding = (visit.tenant.brandingConfig ?? {}) as Record<string, string>;
    const template = branding.whatsappResultTemplate || DEFAULT_RESULT_TEMPLATE;
    const baseUrl = body.publicBaseUrl || process.env.PUBLIC_API_URL || 'https://portal.limspro.com';
    const reportUrl = `${baseUrl}/api/v1/reports/visit/${visit.id}/html`;

    const messageBody = interpolateTemplate(template, {
      patientName: visit.patient.fullNameAr,
      labName: visit.tenant.nameAr,
      visitNumber: visit.visitNumber,
      doctorName: visit.referringDoctor?.nameAr ?? visit.referringDoctorName ?? 'مراجع مباشر',
      portalCode: visit.portalAccessCode,
      qrToken,
      reportUrl,
      labOwnerName: branding.labOwnerNameAr || visit.tenant.nameAr,
    });

    const log = await this.prisma.notificationLog.create({
      data: {
        id: generateUuidV7(),
        tenantId: user.tenantId,
        visitId: visit.id,
        channel,
        recipient,
        messageBody,
        status: 'SENT',
        sentAt: new Date(),
      },
    });

    const intlPhone = normalizeWhatsAppPhone(recipient);
    const whatsappDeepLink = `https://wa.me/${intlPhone}?text=${encodeURIComponent(messageBody)}`;

    this.realtime.emit({
      tenantId: user.tenantId,
      type: 'NOTIFICATION_SENT',
      channel: 'WEB',
      summaryAr: `تم إرسال التقرير الطبي عبر ${channel} للمريض ${visit.patient.fullNameAr}`,
      entityType: 'NOTIFICATION',
      entityId: log.id,
    });

    return { log, whatsappDeepLink, messageBody };
  }

  // ======================== INNOVATIVE CHRONIC PATIENT RECALL ENGINE ========================

  /**
   * Smart Chronic Patient Follow-Up & Recall Engine:
   * Automatically identifies patients with chronic/preventive tests (HbA1c, Vitamin D, TSH, Lipid, Ferritin, etc.),
   * flags high-priority abnormal cases, calculates next due follow-up date, and prepares ready WhatsApp reminder links
   * to maximize patient care continuity and recurring lab revenue.
   */
  @Get('analytics/recalls')
  async getChronicPatientRecalls(@CurrentUser() user: AuthUser) {
    const sub = await this.prisma.subscription.findFirst({
      where: { tenantId: user.tenantId },
      orderBy: { createdAt: 'desc' },
    });
    const flags = (sub?.featureFlags ?? {}) as Record<string, boolean>;
    if (flags.chronicRecallEngine === false) {
      return [];
    }

    const tenant = await this.prisma.tenant.findUnique({ where: { id: user.tenantId } });
    const orders = await this.prisma.visitOrder.findMany({
      where: {
        tenantId: user.tenantId,
        test: { code: { in: Object.keys(CHRONIC_RECALL_RULES) } },
      },
      include: {
        test: true,
        resultValues: true,
        visit: { include: { patient: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });

    const seenPatientTest = new Set<string>();
    const recalls: Array<{
      id: string;
      patientId: string;
      patientNameAr: string;
      phone: string;
      testCode: string;
      testNameAr: string;
      lastVisitDate: Date;
      recommendedFollowUpDate: Date;
      daysUntilDue: number;
      priority: 'HIGH_ABNORMAL' | 'ROUTINE';
      reasonAr: string;
      lastSummary: string;
      whatsappRecallLink: string;
    }> = [];

    const now = Date.now();
    for (const o of orders) {
      const key = `${o.visit.patientId}::${o.test.code}`;
      if (seenPatientTest.has(key)) continue;
      seenPatientTest.add(key);

      const rule = CHRONIC_RECALL_RULES[o.test.code];
      if (!rule) continue;

      const hasAbnormal = o.resultValues.some((rv) => rv.flag !== 'NORMAL');
      const recommendedDate = new Date(o.visit.createdAt.getTime() + rule.days * 86_400_000);
      const daysUntilDue = Math.round((recommendedDate.getTime() - now) / 86_400_000);
      const lastVal = o.resultValues[0]
        ? `${o.resultValues[0].rawValue} ${o.resultValues[0].unitSnapshot ?? ''} (${o.resultValues[0].flag})`
        : 'معتمد';
      const phone = o.visit.patient.whatsappPhone ?? o.visit.patient.phone;
      const intlPhone = normalizeWhatsAppPhone(phone);

      const recallMsg = `مرحباً أ/ ${o.visit.patient.fullNameAr} 🌿\nمن *${tenant?.nameAr ?? 'المعمل'}* — حرصاً منا على متابعة صحتك، نذكّرك بموعد إعادة فحص *${o.test.nameAr}* الدوري (${rule.reasonAr}).\n\n🎁 يسعدنا حجز موعدك بالفرع أو خدمة السحب المنزلي بخصم متابعة خاص 10% — فقط رد على هذه الرسالة لتأكيد الموعد!`;

      recalls.push({
        id: `${o.id}-recall`,
        patientId: o.visit.patientId,
        patientNameAr: o.visit.patient.fullNameAr,
        phone,
        testCode: o.test.code,
        testNameAr: o.test.nameAr,
        lastVisitDate: o.visit.createdAt,
        recommendedFollowUpDate: recommendedDate,
        daysUntilDue,
        priority: hasAbnormal ? 'HIGH_ABNORMAL' : 'ROUTINE',
        reasonAr: rule.reasonAr,
        lastSummary: lastVal,
        whatsappRecallLink: `https://wa.me/${intlPhone}?text=${encodeURIComponent(recallMsg)}`,
      });
    }

    return recalls.sort((a, b) => (a.priority === 'HIGH_ABNORMAL' ? -1 : 1) - (b.priority === 'HIGH_ABNORMAL' ? -1 : 1) || a.daysUntilDue - b.daysUntilDue);
  }

  // ======================== EXECUTIVE BI & FINANCIAL ANALYTICS ========================

  @Get('analytics/bi')
  async getExecutiveBi(@CurrentUser() user: AuthUser) {
    const [orders, samples, visits, inventoryItems, doctors, contracts, criticalAlerts] = await Promise.all([
      this.prisma.visitOrder.findMany({
        where: { tenantId: user.tenantId, workflowStatus: { not: 'CANCELLED' } },
        include: { test: { include: { department: true, reagentBoms: { include: { inventoryItem: true } } } } },
      }),
      this.prisma.sample.findMany({ where: { tenantId: user.tenantId }, select: { status: true, rejectionReason: true } }),
      this.prisma.visit.findMany({
        where: { tenantId: user.tenantId },
        include: { contract: { select: { nameAr: true } }, referringDoctor: { select: { nameAr: true } } },
      }),
      this.prisma.inventoryItem.findMany({ where: { tenantId: user.tenantId } }),
      this.prisma.referringDoctor.count({ where: { tenantId: user.tenantId } }),
      this.prisma.contractEntity.count({ where: { tenantId: user.tenantId } }),
      this.prisma.criticalValueAlert.count({ where: { tenantId: user.tenantId, status: 'PENDING_READBACK' } }),
    ]);

    const deptMap = new Map<string, { nameAr: string; ordersCount: number; revenue: number; reagentCost: number }>();
    for (const o of orders) {
      const key = o.test.department.code;
      const bomCost = o.test.reagentBoms.reduce((acc, b) => acc + b.qtyPerTest * b.inventoryItem.unitCost, 0);
      const curr = deptMap.get(key) ?? { nameAr: o.test.department.nameAr, ordersCount: 0, revenue: 0, reagentCost: 0 };
      curr.ordersCount += 1;
      curr.revenue += o.priceCharged;
      curr.reagentCost += bomCost;
      deptMap.set(key, curr);
    }

    const totalSamples = samples.length;
    const rejectedSamples = samples.filter((s) => s.status === 'REJECTED').length;
    const rejectionRatePct = totalSamples > 0 ? Number(((rejectedSamples / totalSamples) * 100).toFixed(1)) : 0;

    const totalRevenue = visits.reduce((a, v) => a + v.netTotal, 0);
    const totalContractShare = visits.reduce((a, v) => a + v.contractShare, 0);
    const totalCashShare = totalRevenue - totalContractShare;
    const lowStockCount = inventoryItems.filter((i) => i.stockQty <= i.reorderLevel).length;
    const totalEstimatedReagentCost = Array.from(deptMap.values()).reduce((a, d) => a + d.reagentCost, 0);

    return {
      summary: {
        totalRevenue,
        totalCashShare,
        totalContractShare,
        totalEstimatedReagentCost,
        grossMarginEgp: Number((totalRevenue - totalEstimatedReagentCost).toFixed(2)),
        totalOrders: orders.length,
        totalSamples,
        rejectedSamples,
        rejectionRatePct,
        lowStockCount,
        activeDoctors: doctors,
        activeContracts: contracts,
        pendingCriticalReadbacks: criticalAlerts,
      },
      revenueByDepartment: Array.from(deptMap.values()).sort((a, b) => b.revenue - a.revenue),
    };
  }
}
