import { Body, Controller, Get, NotFoundException, Param, Post, Query } from '@nestjs/common';
import { PrismaService } from '../../common/prisma.service';
import { AuthUser, CurrentUser } from '../../common/auth.guard';

@Controller('api/v1/samples')
export class SamplesController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  async listSamples(@CurrentUser() user: AuthUser, @Query('status') status?: string) {
    return this.prisma.sample.findMany({
      where: {
        tenantId: user.tenantId,
        ...(status ? { status } : {}),
      },
      include: {
        visit: {
          include: {
            patient: { select: { fullNameAr: true, fullNameEn: true, mrn: true, gender: true } },
          },
        },
        orders: {
          include: { test: { select: { code: true, nameAr: true, nameEn: true } } },
        },
      },
      orderBy: { createdAt: 'desc' },
      take: 80,
    });
  }

  @Post(':id/collect')
  async markCollected(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    const sample = await this.prisma.sample.findFirst({ where: { id, tenantId: user.tenantId } });
    if (!sample) throw new NotFoundException('Sample not found');

    const updated = await this.prisma.sample.update({
      where: { id },
      data: {
        status: 'COLLECTED',
        collectedById: user.userId,
        collectedAt: new Date(),
        rejectionReason: null,
      },
    });

    await this.prisma.visit.update({
      where: { id: sample.visitId },
      data: { status: 'COLLECTED' },
    });

    await this.prisma.recordAudit({
      tenantId: user.tenantId,
      actorUserId: user.userId,
      actorName: user.fullNameAr,
      action: 'SAMPLE_COLLECTED',
      entityType: 'SAMPLE',
      entityId: id,
      afterData: { barcode: sample.barcode },
    });

    return updated;
  }

  @Post(':id/receive')
  async receiveInLab(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    const sample = await this.prisma.sample.findFirst({ where: { id, tenantId: user.tenantId } });
    if (!sample) throw new NotFoundException('Sample not found');

    const updated = await this.prisma.sample.update({
      where: { id },
      data: {
        status: 'RECEIVED',
        receivedById: user.userId,
        receivedAt: new Date(),
      },
    });

    await this.prisma.visit.update({
      where: { id: sample.visitId },
      data: { status: 'IN_PROCESS' },
    });

    await this.prisma.visitOrder.updateMany({
      where: { sampleId: id, workflowStatus: 'PENDING' },
      data: { workflowStatus: 'IN_PROGRESS' },
    });

    return updated;
  }

  @Post(':id/reject')
  async rejectSample(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() body: { reason: string; notes?: string },
  ) {
    const sample = await this.prisma.sample.findFirst({ where: { id, tenantId: user.tenantId } });
    if (!sample) throw new NotFoundException('Sample not found');

    const updated = await this.prisma.sample.update({
      where: { id },
      data: {
        status: 'REJECTED',
        rejectionReason: body.reason,
        rejectionNotes: body.notes ?? null,
      },
    });

    await this.prisma.recordAudit({
      tenantId: user.tenantId,
      actorUserId: user.userId,
      actorName: user.fullNameAr,
      action: 'SAMPLE_REJECTED',
      entityType: 'SAMPLE',
      entityId: id,
      afterData: { barcode: sample.barcode, reason: body.reason, notes: body.notes },
    });

    return updated;
  }
}
