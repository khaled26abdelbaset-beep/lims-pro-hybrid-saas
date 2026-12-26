import { BadRequestException, Body, Controller, Get, NotFoundException, Param, Post, Query } from '@nestjs/common';
import { calculateExactAge, consolidateSpecimenTubes, generateUuidV7 } from '@lims/clinical-engine';
import { CreateVisitSchema } from '@lims/shared-types';
import { PrismaService } from '../../common/prisma.service';
import { AuthUser, CurrentUser } from '../../common/auth.guard';

@Controller('api/v1/visits')
export class VisitsController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  async listVisits(@CurrentUser() user: AuthUser, @Query('status') status?: string) {
    const visits = await this.prisma.visit.findMany({
      where: {
        tenantId: user.tenantId,
        ...(status ? { status } : {}),
      },
      include: {
        patient: true,
        branch: { select: { code: true, nameAr: true } },
        samples: true,
        orders: {
          include: {
            test: { select: { id: true, code: true, nameAr: true, nameEn: true, testType: true, tubeColor: true, tatMinutes: true } },
          },
        },
        reportReleases: { orderBy: { createdAt: 'desc' }, take: 1 },
      },
      orderBy: { createdAt: 'desc' },
      take: 60,
    });
    return visits;
  }

  /**
   * Fast Reception Visit Registration:
   * - Expands packages + individual tests with immutable price snapshot (priceCharged)
   * - Runs Smart Tube Consolidation to minimize specimen tubes & generate barcodes
   * - Records initial Payment inside open CashShift
   * - Auto-triggers Mobile Push Approval Request if discount exceeds cashier's role ceiling
   * - Writes Transactional Outbox event for Hybrid Sync
   */
  @Post()
  async createVisit(@CurrentUser() user: AuthUser, @Body() rawBody: unknown) {
    const parsed = CreateVisitSchema.safeParse(rawBody);
    if (!parsed.success) throw new BadRequestException(parsed.error.flatten());
    const body = parsed.data;

    const patient = await this.prisma.patient.findFirst({
      where: { id: body.patientId, tenantId: user.tenantId },
    });
    if (!patient) throw new NotFoundException('Patient not found');

    const branch = await this.prisma.branch.findFirst({
      where: { tenantId: user.tenantId, ...(body.branchId ? { id: body.branchId } : {}) },
    });
    if (!branch) throw new BadRequestException('No active branch found');

    // Resolve tests from direct selection + expanded packages
    const resolvedTestIds = new Set<string>(body.testIds);
    let packageDiscountSavings = 0;

    if (body.packageIds.length > 0) {
      const pkgs = await this.prisma.testPackage.findMany({
        where: { tenantId: user.tenantId, id: { in: body.packageIds } },
        include: { items: { include: { test: true } } },
      });
      for (const pkg of pkgs) {
        const sumIndividual = pkg.items.reduce((acc, it) => acc + it.test.basePrice, 0);
        packageDiscountSavings += Math.max(0, sumIndividual - pkg.packagePrice);
        for (const it of pkg.items) resolvedTestIds.add(it.testId);
      }
    }

    if (resolvedTestIds.size === 0) {
      throw new BadRequestException('At least one test or package must be selected');
    }

    const tests = await this.prisma.testDefinition.findMany({
      where: { tenantId: user.tenantId, id: { in: Array.from(resolvedTestIds) } },
    });

    const subtotal = tests.reduce((acc, t) => acc + t.basePrice, 0);
    const totalDiscount = Math.min(subtotal, body.discountAmount + packageDiscountSavings);
    const manualDiscountPct = subtotal > 0 ? (body.discountAmount / subtotal) * 100 : 0;
    const netTotal = Math.max(0, subtotal - totalDiscount);
    const paidAmount = Math.min(netTotal, body.paidAmount);

    // Generate branch-prefixed sequential visit number
    const todayStr = new Date().toISOString().slice(2, 10).replace(/-/g, '');
    const seq = (await this.prisma.visit.count({ where: { tenantId: user.tenantId } })) + 1;
    const visitNumber = `${branch.code}-${todayStr}-${String(seq).padStart(4, '0')}`;
    const portalAccessCode = String(100000 + Math.floor(Math.random() * 900000));
    const age = calculateExactAge(patient.dateOfBirth);

    // Smart Tube Consolidation
    const consolidated = consolidateSpecimenTubes(
      tests.map((t) => ({
        testId: t.id,
        testCode: t.code,
        sampleType: t.sampleType,
        tubeColor: t.tubeColor,
      })),
    );

    const openShift = await this.prisma.cashShift.findFirst({
      where: { tenantId: user.tenantId, status: 'OPEN' },
      orderBy: { openedAt: 'desc' },
    });

    const visitId = generateUuidV7();

    const createdVisit = await this.prisma.$transaction(async (tx) => {
      const visit = await tx.visit.create({
        data: {
          id: visitId,
          tenantId: user.tenantId,
          branchId: branch.id,
          patientId: patient.id,
          visitNumber,
          ageAtVisitDays: age.totalDays,
          physiologicalState: body.physiologicalState,
          priority: body.priority,
          referringDoctorName: body.referringDoctorName ?? null,
          subtotal,
          discountAmount: totalDiscount,
          discountReason: body.discountReason ?? (packageDiscountSavings > 0 ? 'باقة عروض' : null),
          netTotal,
          paidAmount,
          status: 'REGISTERED',
          portalAccessCode,
          createdById: user.userId,
        },
      });

      const testToSampleMap = new Map<string, string>();
      const samplesCreated = [];
      let tubeIdx = 1;
      for (const tube of consolidated) {
        const sampleId = generateUuidV7();
        const barcode = `SMP-${todayStr}-${String(seq).padStart(4, '0')}-${tubeIdx++}`;
        const smp = await tx.sample.create({
          data: {
            id: sampleId,
            tenantId: user.tenantId,
            visitId: visit.id,
            barcode,
            sampleType: tube.sampleType,
            tubeColor: tube.tubeColor,
            status: 'PENDING_COLLECTION',
          },
        });
        samplesCreated.push(smp);
        for (const tid of tube.testIds) testToSampleMap.set(tid, sampleId);
      }

      for (const t of tests) {
        await tx.visitOrder.create({
          data: {
            id: generateUuidV7(),
            tenantId: user.tenantId,
            visitId: visit.id,
            testId: t.id,
            sampleId: testToSampleMap.get(t.id) ?? null,
            priceCharged: t.basePrice,
            workflowStatus: 'PENDING',
          },
        });
      }

      if (paidAmount > 0) {
        await tx.payment.create({
          data: {
            id: generateUuidV7(),
            tenantId: user.tenantId,
            visitId: visit.id,
            shiftId: openShift?.id ?? null,
            paymentType: 'COLLECTION',
            paymentMethod: body.paymentMethod,
            amount: paidAmount,
            createdById: user.userId,
          },
        });

        if (openShift && body.paymentMethod === 'CASH') {
          await tx.cashShift.update({
            where: { id: openShift.id },
            data: { expectedCash: { increment: paidAmount } },
          });
        }
      }

      // If manual discount exceeds cashier limit, queue an instant Mobile Push Approval Request
      if (manualDiscountPct > user.maxDiscountPct) {
        await tx.approvalRequest.create({
          data: {
            id: generateUuidV7(),
            tenantId: user.tenantId,
            requestType: 'DISCOUNT_OVERRIDE',
            entityId: visit.id,
            titleAr: `طلب موافقة خصم ${manualDiscountPct.toFixed(1)}% — زيارة ${visitNumber}`,
            details: {
              visitNumber,
              patientNameAr: patient.fullNameAr,
              requestedPct: Number(manualDiscountPct.toFixed(1)),
              maxAllowedPct: user.maxDiscountPct,
              discountAmount: body.discountAmount,
              reason: body.discountReason ?? 'طلب خصم استثنائي',
            },
            requestedById: user.userId,
            status: 'PENDING',
          },
        });
      }

      return tx.visit.findUnique({
        where: { id: visit.id },
        include: {
          patient: true,
          samples: true,
          orders: { include: { test: true } },
          payments: true,
        },
      });
    });

    await this.prisma.enqueueSyncEvent({
      tenantId: user.tenantId,
      entityType: 'VISIT',
      entityId: visitId,
      operation: 'UPSERT',
      payload: { visitNumber, netTotal, paidAmount, tubesCount: consolidated.length },
    });

    await this.prisma.recordAudit({
      tenantId: user.tenantId,
      actorUserId: user.userId,
      actorName: user.fullNameAr,
      action: 'VISIT_REGISTERED',
      entityType: 'VISIT',
      entityId: visitId,
      afterData: { visitNumber, testsCount: tests.length, tubesCount: consolidated.length, netTotal, paidAmount },
    });

    return {
      visit: createdVisit,
      smartTubeConsolidation: {
        orderedTestsCount: tests.length,
        consolidatedTubesCount: consolidated.length,
        tubesSaved: Math.max(0, tests.length - consolidated.length),
      },
      requiresManagerApproval: manualDiscountPct > user.maxDiscountPct,
    };
  }

  /**
   * Collects remaining due balance and automatically unlocks online Patient Portal download!
   */
  @Post(':id/pay')
  async collectDuePayment(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() body: { amount: number; paymentMethod?: string },
  ) {
    const visit = await this.prisma.visit.findFirst({ where: { id, tenantId: user.tenantId } });
    if (!visit) throw new NotFoundException('Visit not found');

    const due = Math.max(0, visit.netTotal - visit.paidAmount);
    const payAmount = Math.min(due, Math.max(0, body.amount));
    if (payAmount <= 0) throw new BadRequestException('No remaining due balance');

    const openShift = await this.prisma.cashShift.findFirst({
      where: { tenantId: user.tenantId, status: 'OPEN' },
      orderBy: { openedAt: 'desc' },
    });

    const newPaid = visit.paidAmount + payAmount;
    const isFullyPaid = newPaid >= visit.netTotal - 0.01;

    const updated = await this.prisma.$transaction(async (tx) => {
      await tx.payment.create({
        data: {
          id: generateUuidV7(),
          tenantId: user.tenantId,
          visitId: id,
          shiftId: openShift?.id ?? null,
          paymentType: 'COLLECTION',
          paymentMethod: body.paymentMethod ?? 'CASH',
          amount: payAmount,
          createdById: user.userId,
        },
      });

      if (openShift && (body.paymentMethod ?? 'CASH') === 'CASH') {
        await tx.cashShift.update({
          where: { id: openShift.id },
          data: { expectedCash: { increment: payAmount } },
        });
      }

      if (isFullyPaid) {
        await tx.reportRelease.updateMany({
          where: { visitId: id, tenantId: user.tenantId },
          data: { isFinancialUnlocked: true },
        });
      }

      return tx.visit.update({
        where: { id },
        data: { paidAmount: newPaid },
      });
    });

    await this.prisma.enqueueSyncEvent({
      tenantId: user.tenantId,
      entityType: 'VISIT_PAYMENT',
      entityId: id,
      operation: 'PAYMENT_SETTLED',
      payload: { visitId: id, paidAmount: newPaid, isFinancialUnlocked: isFullyPaid },
    });

    return { visit: updated, isFinancialUnlocked: isFullyPaid, remainingDue: Math.max(0, updated.netTotal - updated.paidAmount) };
  }
}
