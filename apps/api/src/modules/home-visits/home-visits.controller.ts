import { Body, Controller, Get, Inject, NotFoundException, Param, Patch, Post } from '@nestjs/common';
import { generateUuidV7 } from '@lims/clinical-engine';
import { PrismaService } from '../../common/prisma.service';
import { RealtimeService } from '../../common/realtime.service';
import { AuthUser, CurrentUser } from '../../common/auth.guard';

@Controller('api/v1/home-visits')
export class HomeVisitsController {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(RealtimeService) private readonly realtime: RealtimeService,
  ) {}

  @Get()
  async listHomeVisits(@CurrentUser() user: AuthUser) {
    return this.prisma.homeVisit.findMany({
      where: { tenantId: user.tenantId },
      orderBy: [{ scheduledDate: 'desc' }, { createdAt: 'desc' }],
      take: 60,
    });
  }

  @Post()
  async createHomeVisit(
    @CurrentUser() user: AuthUser,
    @Body()
    body: {
      patientNameAr: string;
      phone: string;
      address: string;
      gpsLink?: string;
      scheduledDate: string;
      timeSlot: string;
      requestedTestCodes: string[];
      visitFee?: number;
      assignedPhlebName?: string;
      notes?: string;
      channel?: string;
    },
  ) {
    const created = await this.prisma.homeVisit.create({
      data: {
        id: generateUuidV7(),
        tenantId: user.tenantId,
        patientNameAr: body.patientNameAr,
        phone: body.phone,
        address: body.address,
        gpsLink: body.gpsLink ?? null,
        scheduledDate: new Date(body.scheduledDate),
        timeSlot: body.timeSlot,
        requestedTestCodes: body.requestedTestCodes as any,
        visitFee: Number(body.visitFee) || 150,
        assignedPhlebName: body.assignedPhlebName ?? 'أ. كريم سامي (فني سحب)',
        status: 'SCHEDULED',
        notes: body.notes ?? null,
      },
    });

    this.realtime.emit({
      tenantId: user.tenantId,
      type: 'HOME_VISIT_CREATED',
      channel: body.channel ?? 'WEB',
      summaryAr: `حجز زيارة منزلية جديدة: ${created.patientNameAr} (${created.timeSlot})`,
      entityType: 'HOME_VISIT',
      entityId: created.id,
    });

    return created;
  }

  @Patch(':id/status')
  async updateHomeVisitStatus(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() body: { status: string; assignedPhlebName?: string; channel?: string },
  ) {
    const existing = await this.prisma.homeVisit.findFirst({ where: { id, tenantId: user.tenantId } });
    if (!existing) throw new NotFoundException('Home visit not found');

    const updated = await this.prisma.homeVisit.update({
      where: { id },
      data: {
        status: body.status,
        assignedPhlebName: body.assignedPhlebName ?? existing.assignedPhlebName,
      },
    });

    this.realtime.emit({
      tenantId: user.tenantId,
      type: 'HOME_VISIT_UPDATED',
      channel: body.channel ?? 'WEB',
      summaryAr: `تحديث حالة الزيارة المنزلية (${updated.patientNameAr}) ← ${updated.status}`,
      entityType: 'HOME_VISIT',
      entityId: id,
    });

    return updated;
  }
}
