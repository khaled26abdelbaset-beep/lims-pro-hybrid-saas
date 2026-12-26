import { Body, Controller, Get, Inject, NotFoundException, Param, Post } from '@nestjs/common';
import { generateUuidV7 } from '@lims/clinical-engine';
import { PrismaService } from '../../common/prisma.service';
import { RealtimeService } from '../../common/realtime.service';
import { AuthUser, CurrentUser } from '../../common/auth.guard';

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
      take: 60,
    });
  }

  @Post('notifications/send-result/:visitId')
  async sendResultNotification(
    @CurrentUser() user: AuthUser,
    @Param('visitId') visitId: string,
    @Body() body: { channel?: 'WHATSAPP' | 'SMS' | 'EMAIL' },
  ) {
    const visit = await this.prisma.visit.findFirst({
      where: { id: visitId, tenantId: user.tenantId },
      include: { patient: true, tenant: true, reportReleases: { take: 1, orderBy: { releaseVersion: 'desc' } } },
    });
    if (!visit) throw new NotFoundException('Visit not found');

    const channel = body.channel ?? 'WHATSAPP';
    const recipient = visit.patient.whatsappPhone ?? visit.patient.phone;
    const qrToken = visit.reportReleases[0]?.verificationToken ?? visit.visitNumber;
    const messageBody = `مرحباً ${visit.patient.fullNameAr} — نتائج تحاليلك المعتمدة من ${visit.tenant.nameAr} جاهزة للتحميل. رقم الزيارة: ${visit.visitNumber} | كود البوابة: ${visit.portalAccessCode} | رمز التحقق QR: ${qrToken}`;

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

    const cleanPhone = recipient.replace(/[^0-9]/g, '');
    const intlPhone = cleanPhone.startsWith('0') ? `2${cleanPhone}` : cleanPhone;
    const whatsappDeepLink = `https://wa.me/${intlPhone}?text=${encodeURIComponent(messageBody)}`;

    this.realtime.emit({
      tenantId: user.tenantId,
      type: 'NOTIFICATION_SENT',
      channel: 'WEB',
      summaryAr: `تم إرسال النتيجة عبر ${channel} للمريض ${visit.patient.fullNameAr}`,
      entityType: 'NOTIFICATION',
      entityId: log.id,
    });

    return { log, whatsappDeepLink };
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
