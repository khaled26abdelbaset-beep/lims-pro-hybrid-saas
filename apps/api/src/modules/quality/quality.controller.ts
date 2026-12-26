import { Body, Controller, Get, Inject, NotFoundException, Param, Post } from '@nestjs/common';
import { generateUuidV7 } from '@lims/clinical-engine';
import { PrismaService } from '../../common/prisma.service';
import { RealtimeService } from '../../common/realtime.service';
import { AuthUser, CurrentUser, Roles } from '../../common/auth.guard';

@Controller('api/v1/quality')
export class QualityController {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(RealtimeService) private readonly realtime: RealtimeService,
  ) {}

  // ======================== INTERNAL QUALITY CONTROL (IQC - LEVEY-JENNINGS & WESTGARD) ========================

  @Get('iqc')
  async listQcMaterials(@CurrentUser() user: AuthUser) {
    return this.prisma.qcMaterial.findMany({
      where: { tenantId: user.tenantId },
      include: {
        runs: { orderBy: { createdAt: 'asc' }, take: 30 },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  @Roles('LAB_OWNER', 'MEDICAL_DIRECTOR', 'CHEMIST')
  @Post('iqc/:materialId/runs')
  async logQcRun(
    @CurrentUser() user: AuthUser,
    @Param('materialId') materialId: string,
    @Body() body: { measuredValue: number; correctiveAction?: string },
  ) {
    const material = await this.prisma.qcMaterial.findFirst({
      where: { id: materialId, tenantId: user.tenantId },
      include: { runs: { orderBy: { createdAt: 'desc' }, take: 2 } },
    });
    if (!material) throw new NotFoundException('QC material not found');

    const zScore = Number(((body.measuredValue - material.targetMean) / material.targetSd).toFixed(2));
    const prevRun = material.runs[0];

    // Apply standard Westgard Rules: 1-3s (Reject), 2-2s (Reject), 1-2s (Warning)
    let westgardStatus = 'OK';
    if (Math.abs(zScore) >= 3) {
      westgardStatus = 'REJECT_1_3S';
    } else if (Math.abs(zScore) >= 2 && prevRun && Math.abs(prevRun.zScore) >= 2 && Math.sign(zScore) === Math.sign(prevRun.zScore)) {
      westgardStatus = 'REJECT_2_2S';
    } else if (Math.abs(zScore) >= 2) {
      westgardStatus = 'WARNING_1_2S';
    }

    const run = await this.prisma.qcRun.create({
      data: {
        id: generateUuidV7(),
        tenantId: user.tenantId,
        qcMaterialId: materialId,
        measuredValue: body.measuredValue,
        zScore,
        westgardStatus,
        correctiveAction: body.correctiveAction ?? null,
        enteredById: user.userId,
      },
    });

    this.realtime.emit({
      tenantId: user.tenantId,
      type: 'QC_RUN_LOGGED',
      channel: 'WEB',
      summaryAr: `تسجيل كنترول جودة (${material.parameterName}): Z=${zScore} [${westgardStatus}]`,
      entityType: 'QC_RUN',
      entityId: run.id,
    });

    return run;
  }

  // ======================== CRITICAL / PANIC VALUE READ-BACK LOG ========================

  @Get('critical-alerts')
  async listCriticalAlerts(@CurrentUser() user: AuthUser) {
    return this.prisma.criticalValueAlert.findMany({
      where: { tenantId: user.tenantId },
      orderBy: [{ status: 'asc' }, { createdAt: 'desc' }],
      take: 50,
    });
  }

  @Roles('LAB_OWNER', 'MEDICAL_DIRECTOR', 'CHEMIST')
  @Post('critical-alerts/:id/document')
  async documentCriticalReadback(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() body: { notifiedPerson: string; notifyMethod: string; readbackNotes?: string; channel?: string },
  ) {
    const alert = await this.prisma.criticalValueAlert.findFirst({ where: { id, tenantId: user.tenantId } });
    if (!alert) throw new NotFoundException('Critical value alert not found');

    const updated = await this.prisma.criticalValueAlert.update({
      where: { id },
      data: {
        status: 'DOCUMENTED',
        notifiedPerson: body.notifiedPerson,
        notifyMethod: body.notifyMethod,
        readbackNotes: body.readbackNotes ?? null,
        documentedById: user.userId,
        documentedAt: new Date(),
      },
    });

    await this.prisma.recordAudit({
      tenantId: user.tenantId,
      actorUserId: user.userId,
      actorName: user.fullNameAr,
      channel: body.channel ?? 'WEB',
      action: 'CRITICAL_VALUE_READBACK_DOCUMENTED',
      entityType: 'CRITICAL_ALERT',
      entityId: id,
      afterData: { notifiedPerson: body.notifiedPerson, notifyMethod: body.notifyMethod },
    });

    return updated;
  }

  // ======================== MULTI-BRANCH SAMPLE MANIFESTS ========================

  @Get('manifests')
  async listManifests(@CurrentUser() user: AuthUser) {
    return this.prisma.branchManifest.findMany({
      where: { tenantId: user.tenantId },
      orderBy: { dispatchedAt: 'desc' },
      take: 30,
    });
  }

  @Post('manifests')
  async createManifest(
    @CurrentUser() user: AuthUser,
    @Body() body: { fromBranchName: string; toBranchName: string; courierName?: string; sampleBarcodes: string[] },
  ) {
    const code = `MAN-${new Date().toISOString().slice(2, 10).replace(/-/g, '')}-${Math.floor(10 + Math.random() * 89)}`;
    return this.prisma.branchManifest.create({
      data: {
        id: generateUuidV7(),
        tenantId: user.tenantId,
        manifestCode: code,
        fromBranchName: body.fromBranchName,
        toBranchName: body.toBranchName,
        courierName: body.courierName ?? null,
        sampleBarcodes: body.sampleBarcodes as any,
        status: 'IN_TRANSIT',
      },
    });
  }

  @Post('manifests/:id/receive')
  async receiveManifest(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.prisma.branchManifest.update({
      where: { id },
      data: { status: 'RECEIVED', receivedAt: new Date(), receivedById: user.userId },
    });
  }
}
