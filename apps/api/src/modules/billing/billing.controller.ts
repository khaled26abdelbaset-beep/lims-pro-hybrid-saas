import { Body, Controller, Get, Inject, NotFoundException, Param, Post } from '@nestjs/common';
import { generateUuidV7 } from '@lims/clinical-engine';
import { PrismaService } from '../../common/prisma.service';
import { RealtimeService } from '../../common/realtime.service';
import { AuthUser, CurrentUser, Roles } from '../../common/auth.guard';

@Controller('api/v1/billing')
export class BillingController {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(RealtimeService) private readonly realtime: RealtimeService,
  ) {}

  /**
   * Real-time Executive & Operational Dashboard KPIs (consumed by BOTH Web Dashboard & Mobile Admin App).
   */
  @Get('dashboard')
  async getDashboard(@CurrentUser() user: AuthUser) {
    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);

    const [
      todayVisitsCount,
      totalVisitsCount,
      pendingSamplesCount,
      pendingApprovalCount,
      todayPayments,
      openShifts,
      pendingApprovals,
      pendingSyncCount,
      branches,
      testsCount,
    ] = await Promise.all([
      this.prisma.visit.count({ where: { tenantId: user.tenantId, createdAt: { gte: startOfToday } } }),
      this.prisma.visit.count({ where: { tenantId: user.tenantId } }),
      this.prisma.sample.count({ where: { tenantId: user.tenantId, status: { in: ['PENDING_COLLECTION', 'COLLECTED'] } } }),
      this.prisma.visitOrder.count({ where: { tenantId: user.tenantId, workflowStatus: { in: ['DRAFT', 'TECH_VERIFIED'] } } }),
      this.prisma.payment.findMany({ where: { tenantId: user.tenantId, createdAt: { gte: startOfToday } } }),
      this.prisma.cashShift.findMany({
        where: { tenantId: user.tenantId, status: 'OPEN' },
        include: { cashier: { select: { fullNameAr: true } }, branch: { select: { nameAr: true } } },
      }),
      this.prisma.approvalRequest.findMany({
        where: { tenantId: user.tenantId, status: 'PENDING' },
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.syncOutbox.count({ where: { tenantId: user.tenantId, syncStatus: 'PENDING' } }),
      this.prisma.branch.findMany({ where: { tenantId: user.tenantId } }),
      this.prisma.testDefinition.count({ where: { tenantId: user.tenantId, isActive: true } }),
    ]);

    const todayRevenue = todayPayments
      .filter((p) => p.paymentType === 'COLLECTION')
      .reduce((acc, p) => acc + p.amount, 0);

    const totalRevenueAll = await this.prisma.payment.aggregate({
      where: { tenantId: user.tenantId, paymentType: 'COLLECTION' },
      _sum: { amount: true },
    });

    const unpaidVisits = await this.prisma.visit.findMany({
      where: { tenantId: user.tenantId },
      select: { netTotal: true, paidAmount: true },
    });
    const totalDueBalance = unpaidVisits.reduce((acc, v) => acc + Math.max(0, v.netTotal - v.paidAmount), 0);

    return {
      kpis: {
        todayVisitsCount,
        totalVisitsCount,
        todayRevenue,
        totalRevenue: totalRevenueAll._sum.amount ?? 0,
        totalDueBalance,
        pendingSamplesCount,
        pendingApprovalCount,
        activeTestsCount: testsCount,
        pendingSyncCount,
      },
      openShifts,
      pendingApprovals,
      edgeNodes: branches.map((b) => ({
        branchId: b.id,
        code: b.code,
        nameAr: b.nameAr,
        edgeNodeId: b.edgeNodeId,
        lastSyncAt: b.lastSyncAt,
        online: true,
      })),
    };
  }

  @Get('shifts')
  async listShifts(@CurrentUser() user: AuthUser) {
    return this.prisma.cashShift.findMany({
      where: { tenantId: user.tenantId },
      include: {
        cashier: { select: { fullNameAr: true, username: true } },
        branch: { select: { nameAr: true, code: true } },
        _count: { select: { payments: true, expenses: true } },
      },
      orderBy: { openedAt: 'desc' },
      take: 25,
    });
  }

  @Post('shifts/open')
  async openShift(@CurrentUser() user: AuthUser, @Body() body: { openingBalance?: number }) {
    const branch = await this.prisma.branch.findFirst({ where: { tenantId: user.tenantId } });
    const opening = Math.max(0, body.openingBalance ?? 0);
    return this.prisma.cashShift.create({
      data: {
        id: generateUuidV7(),
        tenantId: user.tenantId,
        branchId: branch!.id,
        cashierId: user.userId,
        openingBalance: opening,
        expectedCash: opening,
        status: 'OPEN',
      },
    });
  }

  @Post('shifts/:id/close')
  async closeShift(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() body: { countedCash: number },
  ) {
    const shift = await this.prisma.cashShift.findFirst({ where: { id, tenantId: user.tenantId } });
    if (!shift) throw new NotFoundException('Cash shift not found');

    const variance = body.countedCash - shift.expectedCash;
    const closed = await this.prisma.cashShift.update({
      where: { id },
      data: {
        countedCash: body.countedCash,
        variance,
        status: 'CLOSED',
        closedAt: new Date(),
      },
    });

    await this.prisma.recordAudit({
      tenantId: user.tenantId,
      actorUserId: user.userId,
      actorName: user.fullNameAr,
      action: 'CASH_SHIFT_CLOSED',
      entityType: 'CASH_SHIFT',
      entityId: id,
      afterData: { expectedCash: shift.expectedCash, countedCash: body.countedCash, variance },
    });

    return closed;
  }

  @Post('expenses')
  async addExpense(
    @CurrentUser() user: AuthUser,
    @Body() body: { category: string; description: string; amount: number },
  ) {
    const openShift = await this.prisma.cashShift.findFirst({
      where: { tenantId: user.tenantId, status: 'OPEN' },
      orderBy: { openedAt: 'desc' },
    });
    const exp = await this.prisma.expense.create({
      data: {
        id: generateUuidV7(),
        tenantId: user.tenantId,
        shiftId: openShift?.id ?? null,
        category: body.category,
        description: body.description,
        amount: body.amount,
        createdById: user.userId,
      },
    });
    if (openShift) {
      await this.prisma.cashShift.update({
        where: { id: openShift.id },
        data: { expectedCash: { decrement: body.amount } },
      });
    }
    return exp;
  }

  @Get('approvals')
  async listApprovals(@CurrentUser() user: AuthUser) {
    return this.prisma.approvalRequest.findMany({
      where: { tenantId: user.tenantId },
      orderBy: { createdAt: 'desc' },
      take: 40,
    });
  }

  /**
   * One-Tap Approval from Lab Owner Mobile App or Web Control Panel.
   */
  @Roles('LAB_OWNER', 'ACCOUNTANT')
  @Post('approvals/:id/decide')
  async decideApproval(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() body: { decision: 'APPROVED' | 'REJECTED'; note?: string; channel?: string },
  ) {
    const req = await this.prisma.approvalRequest.findFirst({ where: { id, tenantId: user.tenantId } });
    if (!req) throw new NotFoundException('Approval request not found');

    const updated = await this.prisma.approvalRequest.update({
      where: { id },
      data: {
        status: body.decision,
        decidedById: user.userId,
        decidedVia: body.channel ?? 'MOBILE_ADMIN_APP',
        decisionNote: body.note ?? null,
        decidedAt: new Date(),
      },
    });

    await this.prisma.recordAudit({
      tenantId: user.tenantId,
      actorUserId: user.userId,
      actorName: user.fullNameAr,
      channel: body.channel ?? 'MOBILE_ADMIN_APP',
      action: `APPROVAL_${body.decision}`,
      entityType: 'APPROVAL_REQUEST',
      entityId: id,
      afterData: { decision: body.decision, note: body.note },
    });

    this.realtime.emit({
      tenantId: user.tenantId,
      type: `APPROVAL_${body.decision}`,
      channel: body.channel ?? 'MOBILE_ADMIN_APP',
      summaryAr: `${body.decision === 'APPROVED' ? '✓ تمت الموافقة' : '✕ تم الرفض'}: ${req.titleAr}`,
      entityType: 'APPROVAL_REQUEST',
      entityId: id,
    });

    return updated;
  }
}
