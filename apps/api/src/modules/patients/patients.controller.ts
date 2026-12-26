import { BadRequestException, Body, Controller, Get, Param, Post, Query } from '@nestjs/common';
import { calculateExactAge, generateUuidV7, normalizeBilingualText } from '@lims/clinical-engine';
import { CreatePatientSchema } from '@lims/shared-types';
import { PrismaService } from '../../common/prisma.service';
import { AuthUser, CurrentUser } from '../../common/auth.guard';

@Controller('api/v1/patients')
export class PatientsController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  async searchPatients(@CurrentUser() user: AuthUser, @Query('q') q?: string) {
    const norm = normalizeBilingualText(q ?? '');
    const patients = await this.prisma.patient.findMany({
      where: {
        tenantId: user.tenantId,
        deletedAt: null,
        ...(norm
          ? {
              OR: [
                { fullNameNormalized: { contains: norm } },
                { phone: { contains: q?.trim() } },
                { nationalId: { contains: q?.trim() } },
                { mrn: { contains: q?.trim(), mode: 'insensitive' } },
              ],
            }
          : {}),
      },
      include: { _count: { select: { visits: true } } },
      orderBy: { createdAt: 'desc' },
      take: 40,
    });

    return patients.map((p) => ({
      ...p,
      age: calculateExactAge(p.dateOfBirth),
    }));
  }

  @Get('check-duplicate')
  async checkDuplicate(
    @CurrentUser() user: AuthUser,
    @Query('phone') phone?: string,
    @Query('nationalId') nationalId?: string,
  ) {
    if (!phone && !nationalId) return { duplicates: [] };
    const duplicates = await this.prisma.patient.findMany({
      where: {
        tenantId: user.tenantId,
        deletedAt: null,
        OR: [
          ...(phone ? [{ phone: phone.trim() }] : []),
          ...(nationalId ? [{ nationalId: nationalId.trim() }] : []),
        ],
      },
      take: 5,
    });
    return { duplicates };
  }

  @Post()
  async createPatient(@CurrentUser() user: AuthUser, @Body() rawBody: unknown) {
    const parsed = CreatePatientSchema.safeParse(rawBody);
    if (!parsed.success) throw new BadRequestException(parsed.error.flatten());
    const body = parsed.data;

    const count = await this.prisma.patient.count({ where: { tenantId: user.tenantId } });
    const mrn = `MRN-${1001 + count}`;

    const patient = await this.prisma.patient.create({
      data: {
        id: generateUuidV7(),
        tenantId: user.tenantId,
        mrn,
        fullNameAr: body.fullNameAr.trim(),
        fullNameEn: body.fullNameEn?.trim() || null,
        fullNameNormalized: normalizeBilingualText(`${body.fullNameAr} ${body.fullNameEn ?? ''}`),
        nationalId: body.nationalId?.trim() || null,
        phone: body.phone.trim(),
        whatsappPhone: body.whatsappPhone?.trim() || body.phone.trim(),
        gender: body.gender,
        dateOfBirth: new Date(body.dateOfBirth),
        medicalNotes: (body.medicalNotes as any) ?? {},
      },
    });

    await this.prisma.enqueueSyncEvent({
      tenantId: user.tenantId,
      entityType: 'PATIENT',
      entityId: patient.id,
      operation: 'UPSERT',
      payload: { mrn: patient.mrn, fullNameAr: patient.fullNameAr, phone: patient.phone },
    });

    return { ...patient, age: calculateExactAge(patient.dateOfBirth) };
  }

  @Get(':id')
  async getPatient(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    const patient = await this.prisma.patient.findFirst({
      where: { id, tenantId: user.tenantId },
      include: {
        visits: {
          orderBy: { createdAt: 'desc' },
          include: {
            orders: { include: { test: { select: { code: true, nameAr: true, nameEn: true } } } },
          },
        },
      },
    });
    if (!patient) return null;
    return { ...patient, age: calculateExactAge(patient.dateOfBirth) };
  }
}
