import { BadRequestException, Body, Controller, Get, Inject, NotFoundException, Param, Patch, Post } from '@nestjs/common';
import { generateUuidV7 } from '@lims/clinical-engine';
import { BulkRepricingRequestSchema, SingleRepriceSchema } from '@lims/shared-types';
import { PrismaService } from '../../common/prisma.service';
import { RealtimeService } from '../../common/realtime.service';
import { AuthUser, CurrentUser, Roles } from '../../common/auth.guard';

@Controller('api/v1/pricing')
export class PricingController {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(RealtimeService) private readonly realtime: RealtimeService,
  ) {}

  /**
   * Inline single test re-pricing (shared by Web Control Panel and Lab Owner Mobile App).
   */
  @Roles('LAB_OWNER', 'ACCOUNTANT')
  @Patch('tests/:id')
  async repriceSingleTest(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() rawBody: unknown,
  ) {
    const parsed = SingleRepriceSchema.safeParse(rawBody);
    if (!parsed.success) throw new BadRequestException(parsed.error.flatten());
    const body = parsed.data;

    const existing = await this.prisma.testDefinition.findFirst({
      where: { id, tenantId: user.tenantId },
    });
    if (!existing) throw new NotFoundException('Test not found');

    const updated = await this.prisma.$transaction(async (tx) => {
      const test = await tx.testDefinition.update({
        where: { id },
        data: { basePrice: body.newPrice, version: { increment: 1 } },
      });

      const history = await tx.priceHistory.create({
        data: {
          id: generateUuidV7(),
          tenantId: user.tenantId,
          batchId: null,
          testId: id,
          oldPrice: existing.basePrice,
          newPrice: body.newPrice,
          reason: body.reason ?? 'تعديل سعر فردي',
          channel: body.channel,
          changedById: user.userId,
        },
      });

      return { test, history };
    });

    await this.prisma.enqueueSyncEvent({
      tenantId: user.tenantId,
      entityType: 'TEST_PRICE',
      entityId: id,
      operation: 'REPRICE',
      payload: { code: existing.code, oldPrice: existing.basePrice, newPrice: body.newPrice, channel: body.channel },
    });

    await this.prisma.recordAudit({
      tenantId: user.tenantId,
      actorUserId: user.userId,
      actorName: user.fullNameAr,
      channel: body.channel,
      action: 'TEST_REPRICED',
      entityType: 'TEST_DEFINITION',
      entityId: id,
      beforeData: { basePrice: existing.basePrice },
      afterData: { basePrice: body.newPrice, reason: body.reason },
    });

    this.realtime.emit({
      tenantId: user.tenantId,
      type: 'PRICE_UPDATED',
      channel: body.channel,
      summaryAr: `تعديل سعر ${existing.nameAr}: ${existing.basePrice} ← ${body.newPrice} ج.م`,
      entityType: 'TEST_DEFINITION',
      entityId: id,
    });

    return updated;
  }

  /**
   * Smart Bulk Re-Pricing Studio: supports ALL / DEPARTMENT / SELECTED,
   * PERCENTAGE or FIXED_AMOUNT, smart rounding (1/5/10), mandatory Dry-Run preview,
   * atomic PriceHistory batching, and instant downstream sync to Local Edge Nodes.
   */
  @Roles('LAB_OWNER', 'ACCOUNTANT')
  @Post('bulk')
  async bulkReprice(@CurrentUser() user: AuthUser, @Body() rawBody: unknown) {
    const parsed = BulkRepricingRequestSchema.safeParse(rawBody);
    if (!parsed.success) throw new BadRequestException(parsed.error.flatten());
    const body = parsed.data;

    const whereClause: any = { tenantId: user.tenantId };
    if (body.scope === 'DEPARTMENT') {
      if (!body.departmentId) throw new BadRequestException('departmentId is required for DEPARTMENT scope');
      whereClause.departmentId = body.departmentId;
    } else if (body.scope === 'SELECTED') {
      if (!body.testIds || body.testIds.length === 0) {
        throw new BadRequestException('testIds array is required for SELECTED scope');
      }
      whereClause.id = { in: body.testIds };
    }

    const targets = await this.prisma.testDefinition.findMany({
      where: whereClause,
      include: { department: { select: { nameAr: true, code: true } } },
      orderBy: { code: 'asc' },
    });

    const preview = targets.map((t) => {
      const rawNew =
        body.mode === 'PERCENTAGE'
          ? t.basePrice * (1 + body.value / 100)
          : t.basePrice + body.value;
      const clamped = Math.max(0, rawNew);
      const rounded = Math.round(clamped / body.roundingStep) * body.roundingStep;
      return {
        testId: t.id,
        code: t.code,
        nameAr: t.nameAr,
        nameEn: t.nameEn,
        departmentAr: t.department.nameAr,
        oldPrice: t.basePrice,
        newPrice: rounded,
        diff: rounded - t.basePrice,
      };
    });

    if (body.dryRun) {
      return {
        dryRun: true,
        affectedCount: preview.length,
        preview,
      };
    }

    const batchId = generateUuidV7();

    await this.prisma.$transaction(async (tx) => {
      for (const row of preview) {
        if (row.oldPrice === row.newPrice) continue;
        await tx.testDefinition.update({
          where: { id: row.testId },
          data: { basePrice: row.newPrice, version: { increment: 1 } },
        });
        await tx.priceHistory.create({
          data: {
            id: generateUuidV7(),
            tenantId: user.tenantId,
            batchId,
            testId: row.testId,
            oldPrice: row.oldPrice,
            newPrice: row.newPrice,
            reason: body.reason,
            channel: body.channel,
            changedById: user.userId,
          },
        });
      }
    });

    await this.prisma.enqueueSyncEvent({
      tenantId: user.tenantId,
      entityType: 'PRICE_BATCH',
      entityId: batchId,
      operation: 'REPRICE',
      payload: { batchId, affectedCount: preview.length, reason: body.reason, channel: body.channel },
    });

    await this.prisma.recordAudit({
      tenantId: user.tenantId,
      actorUserId: user.userId,
      actorName: user.fullNameAr,
      channel: body.channel,
      action: 'BULK_REPRICE_APPLIED',
      entityType: 'PRICE_BATCH',
      entityId: batchId,
      afterData: { scope: body.scope, mode: body.mode, value: body.value, affectedCount: preview.length, reason: body.reason },
    });

    this.realtime.emit({
      tenantId: user.tenantId,
      type: 'BULK_REPRICE_APPLIED',
      channel: body.channel,
      summaryAr: `إعادة تسعير جماعية (${preview.length} تحليل) عبر ${body.channel === 'MOBILE_ADMIN_APP' ? 'تطبيق الموبايل' : 'لوحة التحكم'}`,
      entityType: 'PRICE_BATCH',
      entityId: batchId,
    });

    return {
      dryRun: false,
      batchId,
      affectedCount: preview.length,
      preview,
    };
  }

  /**
   * One-Click Rollback for a bulk re-pricing batch.
   */
  @Roles('LAB_OWNER')
  @Post('rollback/:batchId')
  async rollbackBatch(
    @CurrentUser() user: AuthUser,
    @Param('batchId') batchId: string,
    @Body() body?: { channel?: string },
  ) {
    const entries = await this.prisma.priceHistory.findMany({
      where: { tenantId: user.tenantId, batchId, rolledBack: false },
    });
    if (entries.length === 0) {
      throw new NotFoundException('No active price batch found to rollback');
    }

    await this.prisma.$transaction(async (tx) => {
      for (const e of entries) {
        await tx.testDefinition.update({
          where: { id: e.testId },
          data: { basePrice: e.oldPrice, version: { increment: 1 } },
        });
        await tx.priceHistory.update({
          where: { id: e.id },
          data: { rolledBack: true },
        });
      }
    });

    await this.prisma.recordAudit({
      tenantId: user.tenantId,
      actorUserId: user.userId,
      actorName: user.fullNameAr,
      channel: body?.channel ?? 'WEB_CONTROL_PANEL',
      action: 'BULK_REPRICE_ROLLED_BACK',
      entityType: 'PRICE_BATCH',
      entityId: batchId,
      afterData: { restoredTestsCount: entries.length },
    });

    this.realtime.emit({
      tenantId: user.tenantId,
      type: 'BULK_REPRICE_ROLLED_BACK',
      channel: body?.channel ?? 'WEB_CONTROL_PANEL',
      summaryAr: `تراجع فوري عن دفعة التسعير واستعادة ${entries.length} سعر سابق`,
      entityType: 'PRICE_BATCH',
      entityId: batchId,
    });

    return { rolledBack: true, batchId, restoredTestsCount: entries.length };
  }

  @Get('history')
  async getPriceHistory(@CurrentUser() user: AuthUser) {
    return this.prisma.priceHistory.findMany({
      where: { tenantId: user.tenantId },
      include: { test: { select: { code: true, nameAr: true, nameEn: true } } },
      orderBy: { createdAt: 'desc' },
      take: 80,
    });
  }
}
