import { BadRequestException, Body, Controller, Get, Inject, NotFoundException, Param, Post, Query } from '@nestjs/common';
import {
  evaluateClinicalFormula,
  evaluateNumericFlag,
  evaluateQualitativeFlag,
  generateUuidV7,
  matchReferenceRange,
  ReferenceRangeRule,
} from '@lims/clinical-engine';
import { Gender, PhysiologicalState, SaveOrderResultsSchema } from '@lims/shared-types';
import { PrismaService } from '../../common/prisma.service';
import { RealtimeService } from '../../common/realtime.service';
import { AuthUser, CurrentUser, Roles } from '../../common/auth.guard';

@Controller('api/v1/results')
export class ResultsController {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(RealtimeService) private readonly realtime: RealtimeService,
  ) {}

  @Get('worklist')
  async getWorklist(
    @CurrentUser() user: AuthUser,
    @Query('departmentId') departmentId?: string,
    @Query('status') status?: string,
  ) {
    const orders = await this.prisma.visitOrder.findMany({
      where: {
        tenantId: user.tenantId,
        ...(status ? { workflowStatus: status } : { workflowStatus: { not: 'CANCELLED' } }),
        ...(departmentId ? { test: { departmentId } } : {}),
      },
      include: {
        visit: {
          include: {
            patient: true,
          },
        },
        sample: true,
        test: {
          include: {
            department: true,
            parameters: {
              orderBy: { displayOrder: 'asc' },
              include: { referenceRanges: true },
            },
          },
        },
        resultValues: true,
        cultureResult: true,
      },
      orderBy: [{ visit: { priority: 'desc' } }, { createdAt: 'desc' }],
      take: 80,
    });
    return orders;
  }

  /**
   * Saves results for ANY of the 7 clinical test types:
   * - Evaluates dynamic reference ranges (exact age in days + gender + physiological state)
   * - Auto-computes FORMULA parameters via safe clinical engine (LDL Friedewald, eGFR, HOMA-IR, etc.)
   * - Stores immutable unitSnapshot & rangeSnapshot
   * - Supports Culture & Sensitivity (S/I/R) and Rich Text Pathology reports
   */
  @Roles('LAB_OWNER', 'MEDICAL_DIRECTOR', 'CHEMIST')
  @Post('orders/:orderId/save')
  async saveOrderResults(
    @CurrentUser() user: AuthUser,
    @Param('orderId') orderId: string,
    @Body() rawBody: unknown,
  ) {
    const parsed = SaveOrderResultsSchema.safeParse(rawBody);
    if (!parsed.success) throw new BadRequestException(parsed.error.flatten());
    const body = parsed.data;

    const order = await this.prisma.visitOrder.findFirst({
      where: { id: orderId, tenantId: user.tenantId },
      include: {
        visit: { include: { patient: true } },
        test: { include: { parameters: { orderBy: { displayOrder: 'asc' }, include: { referenceRanges: true } } } },
      },
    });
    if (!order) throw new NotFoundException('Visit order not found');

    if (order.workflowStatus === 'MEDICALLY_APPROVED') {
      throw new BadRequestException('Order is medically approved and locked. Use the Amend endpoint with Medical Director privileges.');
    }

    const numericVars: Record<string, number> = {};
    const inputMap = new Map<string, { rawValue: string; comment?: string }>();
    for (const item of body.values ?? []) {
      inputMap.set(item.parameterId, item);
      const param = order.test.parameters.find((p) => p.id === item.parameterId);
      if (param && param.inputType === 'NUMERIC') {
        const num = Number(item.rawValue);
        if (Number.isFinite(num)) numericVars[param.code] = num;
      }
    }

    const formulaWarnings: string[] = [];
    const savedValues = [];

    for (const param of order.test.parameters) {
      let rawValue: string | null = null;
      let numericValue: number | null = null;
      let comment: string | undefined;

      if (param.inputType === 'FORMULA' && param.formulaExpr) {
        const calc = evaluateClinicalFormula(param.formulaExpr, numericVars, param.decimalPlaces, {
          ageYears: order.visit.ageAtVisitDays / 365.25,
          gender: order.visit.patient.gender as 'MALE' | 'FEMALE',
        });
        if (calc.warning) formulaWarnings.push(`${param.code}: ${calc.warning}`);
        if (calc.value !== null) {
          numericValue = calc.value;
          rawValue = String(calc.value);
          numericVars[param.code] = calc.value;
        }
      } else {
        const entry = inputMap.get(param.id);
        if (!entry) continue;
        rawValue = entry.rawValue;
        comment = entry.comment;
        if (param.inputType === 'NUMERIC' && rawValue.trim() !== '') {
          const parsedNum = Number(rawValue);
          if (Number.isFinite(parsedNum)) numericValue = parsedNum;
        }
      }

      if (rawValue === null) continue;

      const matchedRange = matchReferenceRange(
        param.referenceRanges.map((r) => ({
          id: r.id,
          gender: r.gender as Gender,
          ageMinDays: r.ageMinDays,
          ageMaxDays: r.ageMaxDays,
          physiologicalState: r.physiologicalState as PhysiologicalState,
          lowNormal: r.lowNormal,
          highNormal: r.highNormal,
          criticalLow: r.criticalLow,
          criticalHigh: r.criticalHigh,
          displayText: r.displayText,
        })) as ReferenceRangeRule[],
        {
          ageInDays: order.visit.ageAtVisitDays,
          gender: order.visit.patient.gender as 'MALE' | 'FEMALE',
          physiologicalState: order.visit.physiologicalState as PhysiologicalState,
        },
      );

      let flag = 'NORMAL';
      let rangeSnapshot = matchedRange?.displayText ?? '—';
      let deltaAlert: string | null = null;

      if (numericValue !== null) {
        const evaluated = evaluateNumericFlag(numericValue, matchedRange);
        flag = evaluated.flag;
        rangeSnapshot = evaluated.rangeSnapshot;

        // Automatic Delta Check against patient's previous result for same parameter
        const previousVal = await this.prisma.resultValue.findFirst({
          where: {
            tenantId: user.tenantId,
            parameterId: param.id,
            visitOrder: { visit: { patientId: order.visit.patientId }, id: { not: orderId } },
            numericValue: { not: null },
          },
          orderBy: { updatedAt: 'desc' },
        });
        if (previousVal?.numericValue && previousVal.numericValue !== 0) {
          const pctChange = Math.abs(((numericValue - previousVal.numericValue) / previousVal.numericValue) * 100);
          if (pctChange >= 35) {
            deltaAlert = `Delta Check: تغيّر ${pctChange.toFixed(0)}% عن آخر نتيجة (${previousVal.numericValue})`;
          }
        }

        // Auto-create mandatory Critical / Panic Value Read-Back Alert (ISO 15189)
        if (flag === 'CRITICAL_HIGH' || flag === 'CRITICAL_LOW') {
          await this.prisma.criticalValueAlert.create({
            data: {
              id: generateUuidV7(),
              tenantId: user.tenantId,
              visitOrderId: orderId,
              patientNameAr: order.visit.patient.fullNameAr,
              parameterName: param.nameEn,
              criticalValue: `${rawValue} ${param.unit ?? ''}`.trim(),
              flag,
              status: 'PENDING_READBACK',
            },
          });
          this.realtime.emit({
            tenantId: user.tenantId,
            type: 'CRITICAL_VALUE_ALERT',
            channel: 'WEB',
            summaryAr: `⚠️ قيمة حرجة (${param.nameEn} = ${rawValue}) للمريض ${order.visit.patient.fullNameAr}`,
            entityType: 'VISIT_ORDER',
            entityId: orderId,
          });
        }
      } else {
        flag = evaluateQualitativeFlag(rawValue);
      }

      const saved = await this.prisma.resultValue.upsert({
        where: { visitOrderId_parameterId: { visitOrderId: orderId, parameterId: param.id } },
        create: {
          id: generateUuidV7(),
          tenantId: user.tenantId,
          visitOrderId: orderId,
          parameterId: param.id,
          rawValue,
          numericValue,
          flag,
          deltaAlert,
          unitSnapshot: param.unit ?? null,
          rangeSnapshot,
          comment: comment ?? null,
          enteredById: user.userId,
        },
        update: {
          rawValue,
          numericValue,
          flag,
          deltaAlert,
          unitSnapshot: param.unit ?? null,
          rangeSnapshot,
          comment: comment ?? null,
          enteredById: user.userId,
        },
      });
      savedValues.push(saved);
    }

    if (body.cultureResult) {
      await this.prisma.cultureResult.upsert({
        where: { visitOrderId: orderId },
        create: {
          id: generateUuidV7(),
          tenantId: user.tenantId,
          visitOrderId: orderId,
          growthStatus: body.cultureResult.growthStatus,
          organism: body.cultureResult.organism ?? null,
          colonyCount: body.cultureResult.colonyCount ?? null,
          gramStain: body.cultureResult.gramStain ?? null,
          antibiotics: body.cultureResult.antibiotics as any,
          notes: body.cultureResult.notes ?? null,
        },
        update: {
          growthStatus: body.cultureResult.growthStatus,
          organism: body.cultureResult.organism ?? null,
          colonyCount: body.cultureResult.colonyCount ?? null,
          gramStain: body.cultureResult.gramStain ?? null,
          antibiotics: body.cultureResult.antibiotics as any,
          notes: body.cultureResult.notes ?? null,
        },
      });
    }

    await this.prisma.visitOrder.update({
      where: { id: orderId },
      data: {
        workflowStatus: 'DRAFT',
        richTextReport: body.richTextReport ?? undefined,
      },
    });

    await this.prisma.recordAudit({
      tenantId: user.tenantId,
      actorUserId: user.userId,
      actorName: user.fullNameAr,
      action: 'RESULTS_ENTERED',
      entityType: 'VISIT_ORDER',
      entityId: orderId,
      afterData: { valuesCount: savedValues.length, hasCulture: Boolean(body.cultureResult) },
    });

    return { orderId, savedValues, formulaWarnings, workflowStatus: 'DRAFT' };
  }

  @Roles('LAB_OWNER', 'MEDICAL_DIRECTOR', 'CHEMIST')
  @Post('orders/:orderId/tech-verify')
  async techVerify(@CurrentUser() user: AuthUser, @Param('orderId') orderId: string) {
    const order = await this.prisma.visitOrder.findFirst({ where: { id: orderId, tenantId: user.tenantId } });
    if (!order) throw new NotFoundException('Order not found');

    const updated = await this.prisma.visitOrder.update({
      where: { id: orderId },
      data: {
        workflowStatus: 'TECH_VERIFIED',
        techVerifiedById: user.userId,
        techVerifiedAt: new Date(),
      },
    });

    await this.prisma.recordAudit({
      tenantId: user.tenantId,
      actorUserId: user.userId,
      actorName: user.fullNameAr,
      action: 'ORDER_TECH_VERIFIED',
      entityType: 'VISIT_ORDER',
      entityId: orderId,
    });

    return updated;
  }

  /**
   * Final Medical Approval (Web or Mobile Consultant Sign-Off):
   * - Auto-deducts linked Inventory Reagent BOM stock (Test-to-Reagent Consumption)
   * - Publishes ReportRelease with QR verification token & Financial Gate
   * - Logs automatic WhatsApp/Portal release notification + broadcasts live SSE
   */
  @Roles('LAB_OWNER', 'MEDICAL_DIRECTOR')
  @Post('orders/:orderId/medical-approve')
  async medicalApprove(
    @CurrentUser() user: AuthUser,
    @Param('orderId') orderId: string,
    @Body() body?: { channel?: string },
  ) {
    const order = await this.prisma.visitOrder.findFirst({
      where: { id: orderId, tenantId: user.tenantId },
      include: {
        visit: { include: { orders: true, patient: true } },
        test: { include: { reagentBoms: true } },
      },
    });
    if (!order) throw new NotFoundException('Order not found');

    const updated = await this.prisma.visitOrder.update({
      where: { id: orderId },
      data: {
        workflowStatus: 'MEDICALLY_APPROVED',
        medApprovedById: user.userId,
        medApprovedAt: new Date(),
      },
    });

    // Automatic Reagent BOM Deduction from Inventory
    for (const bom of order.test.reagentBoms) {
      await this.prisma.inventoryItem.update({
        where: { id: bom.inventoryItemId },
        data: { stockQty: { decrement: bom.qtyPerTest } },
      });
      await this.prisma.inventoryTransaction.create({
        data: {
          id: generateUuidV7(),
          tenantId: user.tenantId,
          inventoryItemId: bom.inventoryItemId,
          txType: 'AUTO_CONSUME',
          qtyDelta: -bom.qtyPerTest,
          referenceId: orderId,
          notes: `خصم تلقائي لتحليل ${order.test.code} — زيارة ${order.visit.visitNumber}`,
          createdById: user.userId,
        },
      });
    }

    // Check if all non-cancelled orders in this visit are approved
    const visitOrders = await this.prisma.visitOrder.findMany({
      where: { visitId: order.visitId, workflowStatus: { not: 'CANCELLED' } },
    });
    const allApproved = visitOrders.every(
      (o) => o.workflowStatus === 'MEDICALLY_APPROVED' || o.workflowStatus === 'AMENDED',
    );

    if (allApproved) {
      await this.prisma.visit.update({
        where: { id: order.visitId },
        data: { status: 'COMPLETED' },
      });
      await this.prisma.sample.updateMany({
        where: { visitId: order.visitId },
        data: { status: 'COMPLETED' },
      });
    }

    const existingRelease = await this.prisma.reportRelease.findFirst({
      where: { visitId: order.visitId, tenantId: user.tenantId },
      orderBy: { releaseVersion: 'desc' },
    });

    const isFullyPaid = order.visit.paidAmount >= (order.visit.patientShare > 0 ? order.visit.patientShare : order.visit.netTotal) - 0.01;
    let release = existingRelease;
    if (!release) {
      release = await this.prisma.reportRelease.create({
        data: {
          id: generateUuidV7(),
          tenantId: user.tenantId,
          visitId: order.visitId,
          verificationToken: `QR-${order.visit.visitNumber}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`,
          releaseVersion: 1,
          isFinancialUnlocked: isFullyPaid,
          publishedToCloudAt: new Date(),
        },
      });
    }

    await this.prisma.notificationLog.create({
      data: {
        id: generateUuidV7(),
        tenantId: user.tenantId,
        visitId: order.visitId,
        channel: 'WHATSAPP',
        recipient: order.visit.patient.whatsappPhone ?? order.visit.patient.phone,
        messageBody: `تم اعتماد نتيجة ${order.test.nameAr} للمريض ${order.visit.patient.fullNameAr} — رمز التحقق QR: ${release.verificationToken}`,
        status: 'QUEUED',
      },
    });

    await this.prisma.enqueueSyncEvent({
      tenantId: user.tenantId,
      entityType: 'REPORT_RELEASE',
      entityId: release.id,
      operation: 'APPROVE',
      payload: {
        visitId: order.visitId,
        orderId,
        verificationToken: release.verificationToken,
        isFinancialUnlocked: release.isFinancialUnlocked,
      },
    });

    await this.prisma.recordAudit({
      tenantId: user.tenantId,
      actorUserId: user.userId,
      actorName: user.fullNameAr,
      channel: body?.channel ?? 'WEB',
      action: 'ORDER_MEDICALLY_APPROVED',
      entityType: 'VISIT_ORDER',
      entityId: orderId,
      afterData: { verificationToken: release.verificationToken, allApproved },
    });

    this.realtime.emit({
      tenantId: user.tenantId,
      type: 'ORDER_APPROVED',
      channel: body?.channel ?? 'WEB',
      summaryAr: `تم الاعتماد الطبي لتحليل ${order.test.code} (${order.visit.patient.fullNameAr})`,
      entityType: 'VISIT_ORDER',
      entityId: orderId,
    });

    return { order: updated, reportRelease: release, visitCompleted: allApproved };
  }

  /**
   * Controlled ISO 15189 Post-Approval Amendment (never overwrites silently).
   */
  @Roles('LAB_OWNER', 'MEDICAL_DIRECTOR')
  @Post('orders/:orderId/amend')
  async amendApprovedOrder(
    @CurrentUser() user: AuthUser,
    @Param('orderId') orderId: string,
    @Body() body: { reason: string; parameterId: string; newRawValue: string },
  ) {
    if (!body.reason || body.reason.trim().length < 3) {
      throw new BadRequestException('Mandatory clinical amendment reason is required');
    }

    const order = await this.prisma.visitOrder.findFirst({
      where: { id: orderId, tenantId: user.tenantId },
      include: { resultValues: true },
    });
    if (!order) throw new NotFoundException('Order not found');

    const prev = order.resultValues.find((rv) => rv.parameterId === body.parameterId);
    const numVal = Number(body.newRawValue);

    await this.prisma.resultValue.updateMany({
      where: { visitOrderId: orderId, parameterId: body.parameterId },
      data: {
        rawValue: body.newRawValue,
        numericValue: Number.isFinite(numVal) ? numVal : null,
      },
    });

    const amended = await this.prisma.visitOrder.update({
      where: { id: orderId },
      data: {
        workflowStatus: 'AMENDED',
        isAmended: true,
        amendmentCount: { increment: 1 },
        amendmentReason: body.reason.trim(),
      },
    });

    await this.prisma.recordAudit({
      tenantId: user.tenantId,
      actorUserId: user.userId,
      actorName: user.fullNameAr,
      action: 'REPORT_AMENDED',
      entityType: 'VISIT_ORDER',
      entityId: orderId,
      beforeData: { rawValue: prev?.rawValue },
      afterData: { rawValue: body.newRawValue, reason: body.reason },
    });

    return amended;
  }
}
