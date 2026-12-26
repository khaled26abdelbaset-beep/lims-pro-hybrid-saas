import { Body, Controller, Get, Inject, NotFoundException, Param, Post } from '@nestjs/common';
import { generateUuidV7 } from '@lims/clinical-engine';
import { PrismaService } from '../../common/prisma.service';
import { RealtimeService } from '../../common/realtime.service';
import { AuthUser, CurrentUser, Roles } from '../../common/auth.guard';

@Controller('api/v1')
export class ContractsDoctorsOutsourceController {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(RealtimeService) private readonly realtime: RealtimeService,
  ) {}

  // ======================== CONTRACTS & INSURANCE CLAIMS ========================

  @Get('contracts')
  async listContracts(@CurrentUser() user: AuthUser) {
    const contracts = await this.prisma.contractEntity.findMany({
      where: { tenantId: user.tenantId },
      include: {
        visits: { select: { id: true, netTotal: true, patientShare: true, contractShare: true, createdAt: true } },
      },
      orderBy: { createdAt: 'desc' },
    });

    return contracts.map((c) => ({
      ...c,
      visitsCount: c.visits.length,
      totalClaimAmount: c.visits.reduce((acc, v) => acc + v.contractShare, 0),
    }));
  }

  @Roles('LAB_OWNER', 'ACCOUNTANT')
  @Post('contracts')
  async createContract(
    @CurrentUser() user: AuthUser,
    @Body()
    body: {
      code: string;
      nameAr: string;
      nameEn?: string;
      entityType: string;
      discountPct: number;
      patientCopayPct: number;
      creditLimit?: number;
      contactPhone?: string;
      channel?: string;
    },
  ) {
    const created = await this.prisma.contractEntity.create({
      data: {
        id: generateUuidV7(),
        tenantId: user.tenantId,
        code: body.code.toUpperCase(),
        nameAr: body.nameAr,
        nameEn: body.nameEn ?? body.nameAr,
        entityType: body.entityType,
        discountPct: Number(body.discountPct) || 0,
        patientCopayPct: Number(body.patientCopayPct) || 0,
        creditLimit: Number(body.creditLimit) || 100000,
        contactPhone: body.contactPhone ?? null,
      },
    });

    this.realtime.emit({
      tenantId: user.tenantId,
      type: 'CONTRACT_CREATED',
      channel: body.channel ?? 'WEB',
      summaryAr: `تم إضافة جهة تعاقد جديدة: ${created.nameAr}`,
      entityType: 'CONTRACT',
      entityId: created.id,
    });

    return created;
  }

  @Get('contracts/:id/claim')
  async getMonthlyClaim(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    const contract = await this.prisma.contractEntity.findFirst({
      where: { id, tenantId: user.tenantId },
      include: {
        visits: {
          orderBy: { createdAt: 'desc' },
          include: {
            patient: { select: { fullNameAr: true, mrn: true, phone: true } },
            orders: { include: { test: { select: { code: true, nameAr: true } } } },
          },
        },
      },
    });
    if (!contract) throw new NotFoundException('Contract not found');

    const totalSubtotal = contract.visits.reduce((a, v) => a + v.subtotal, 0);
    const totalPatientShare = contract.visits.reduce((a, v) => a + v.patientShare, 0);
    const totalContractClaim = contract.visits.reduce((a, v) => a + v.contractShare, 0);

    return {
      contract,
      summary: {
        visitsCount: contract.visits.length,
        totalSubtotal,
        totalPatientShare,
        totalContractClaim,
      },
    };
  }

  // ======================== REFERRING DOCTORS ========================

  @Get('doctors')
  async listDoctors(@CurrentUser() user: AuthUser) {
    const doctors = await this.prisma.referringDoctor.findMany({
      where: { tenantId: user.tenantId },
      include: { visits: { select: { id: true, netTotal: true } } },
      orderBy: { createdAt: 'desc' },
    });

    return doctors.map((d) => {
      const referredRevenue = d.visits.reduce((acc, v) => acc + v.netTotal, 0);
      return {
        ...d,
        referralsCount: d.visits.length,
        referredRevenue,
        estimatedCommission: Number(((referredRevenue * d.commissionPct) / 100).toFixed(2)),
      };
    });
  }

  @Roles('LAB_OWNER', 'ACCOUNTANT', 'RECEPTIONIST')
  @Post('doctors')
  async createDoctor(
    @CurrentUser() user: AuthUser,
    @Body()
    body: {
      nameAr: string;
      nameEn?: string;
      specialtyAr: string;
      clinicAddress?: string;
      phone?: string;
      commissionPct?: number;
    },
  ) {
    return this.prisma.referringDoctor.create({
      data: {
        id: generateUuidV7(),
        tenantId: user.tenantId,
        nameAr: body.nameAr,
        nameEn: body.nameEn ?? null,
        specialtyAr: body.specialtyAr,
        clinicAddress: body.clinicAddress ?? null,
        phone: body.phone ?? null,
        commissionPct: Number(body.commissionPct) || 0,
      },
    });
  }

  // ======================== OUTSOURCE / LAB-TO-LAB ========================

  @Get('outsource/labs')
  async listOutsourceLabs(@CurrentUser() user: AuthUser) {
    return this.prisma.outsourceLab.findMany({
      where: { tenantId: user.tenantId },
      include: {
        orders: {
          orderBy: { dispatchedAt: 'desc' },
          include: {
            visitOrder: {
              include: {
                test: { select: { code: true, nameAr: true } },
                visit: { include: { patient: { select: { fullNameAr: true } } } },
              },
            },
          },
        },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  @Roles('LAB_OWNER', 'MEDICAL_DIRECTOR', 'CHEMIST')
  @Post('outsource/dispatch')
  async dispatchOutsource(
    @CurrentUser() user: AuthUser,
    @Body() body: { outsourceLabId: string; visitOrderId: string; costAmount?: number; notes?: string },
  ) {
    const lab = await this.prisma.outsourceLab.findFirst({ where: { id: body.outsourceLabId, tenantId: user.tenantId } });
    if (!lab) throw new NotFoundException('Outsource lab not found');

    const created = await this.prisma.outsourceOrder.create({
      data: {
        id: generateUuidV7(),
        tenantId: user.tenantId,
        outsourceLabId: lab.id,
        visitOrderId: body.visitOrderId,
        costAmount: body.costAmount ?? lab.defaultCost,
        status: 'DISPATCHED',
        externalNotes: body.notes ?? null,
      },
    });

    await this.prisma.recordAudit({
      tenantId: user.tenantId,
      actorUserId: user.userId,
      actorName: user.fullNameAr,
      action: 'OUTSOURCE_DISPATCHED',
      entityType: 'OUTSOURCE_ORDER',
      entityId: created.id,
      afterData: { lab: lab.nameAr, costAmount: created.costAmount },
    });

    return created;
  }

  @Roles('LAB_OWNER', 'MEDICAL_DIRECTOR', 'CHEMIST')
  @Post('outsource/orders/:id/receive')
  async receiveOutsource(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() body?: { notes?: string }) {
    return this.prisma.outsourceOrder.update({
      where: { id },
      data: { status: 'RECEIVED', receivedAt: new Date(), externalNotes: body?.notes ?? undefined },
    });
  }
}
