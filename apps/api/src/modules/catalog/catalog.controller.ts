import { Body, Controller, Get, NotFoundException, Param, Patch, Post, Query } from '@nestjs/common';
import { compactSearchKey, generateUuidV7, normalizeBilingualText, trigramSimilarity } from '@lims/clinical-engine';
import { PrismaService } from '../../common/prisma.service';
import { AuthUser, CurrentUser, Roles } from '../../common/auth.guard';

@Controller('api/v1/catalog')
export class CatalogController {
  constructor(private readonly prisma: PrismaService) {}

  @Get('departments')
  async listDepartments(@CurrentUser() user: AuthUser) {
    const departments = await this.prisma.labDepartment.findMany({
      where: { tenantId: user.tenantId },
      include: { _count: { select: { tests: true } } },
      orderBy: { displayOrder: 'asc' },
    });
    return departments;
  }

  /**
   * Sub-20ms Bilingual Arabic / English / Colloquial / Abbreviation Test Search
   * with Clinical Disambiguation Badges and exact-code priority ranking.
   */
  @Get('search')
  async searchTests(
    @CurrentUser() user: AuthUser,
    @Query('q') q?: string,
    @Query('departmentId') departmentId?: string,
    @Query('includeInactive') includeInactive?: string,
  ) {
    const startMs = performance.now();
    const tests = await this.prisma.testDefinition.findMany({
      where: {
        tenantId: user.tenantId,
        ...(departmentId ? { departmentId } : {}),
        ...(includeInactive === 'true' ? {} : { isActive: true }),
      },
      include: {
        department: { select: { id: true, code: true, nameAr: true, nameEn: true } },
        aliases: true,
        parameters: {
          orderBy: { displayOrder: 'asc' },
          include: { referenceRanges: true },
        },
      },
      orderBy: [{ department: { displayOrder: 'asc' } }, { code: 'asc' }],
    });

    const rawQ = (q ?? '').trim();
    if (!rawQ) {
      return {
        latencyMs: Number((performance.now() - startMs).toFixed(2)),
        total: tests.length,
        items: tests,
      };
    }

    const normQ = normalizeBilingualText(rawQ);
    const compactQ = compactSearchKey(rawQ);

    const scored = tests
      .map((t) => {
        let score = 0;
        let matchedAlias: string | null = null;

        const codeCompact = compactSearchKey(t.code);
        if (codeCompact === compactQ) {
          score = 120;
          matchedAlias = t.code;
        } else if (codeCompact.startsWith(compactQ)) {
          score = 95;
          matchedAlias = t.code;
        }

        for (const a of t.aliases) {
          if (a.aliasCompact === compactQ || a.aliasNormalized === normQ) {
            const candidateScore = 110 + a.priorityWeight * 0.1;
            if (candidateScore > score) {
              score = candidateScore;
              matchedAlias = a.aliasText;
            }
          } else if (a.aliasCompact.startsWith(compactQ) || a.aliasNormalized.startsWith(normQ)) {
            const candidateScore = 85 + a.priorityWeight * 0.1;
            if (candidateScore > score) {
              score = candidateScore;
              matchedAlias = a.aliasText;
            }
          } else if (a.aliasNormalized.includes(normQ) || a.aliasCompact.includes(compactQ)) {
            const candidateScore = 60 + a.priorityWeight * 0.1;
            if (candidateScore > score) {
              score = candidateScore;
              matchedAlias = a.aliasText;
            }
          } else {
            const sim = trigramSimilarity(a.aliasNormalized, normQ);
            if (sim >= 0.32 && sim * 55 > score) {
              score = sim * 55;
              matchedAlias = a.aliasText;
            }
          }
        }

        if (t.nameNormalized.includes(normQ) && score < 55) {
          score = 55;
        }

        return { test: t, score, matchedAlias };
      })
      .filter((entry) => entry.score > 0)
      .sort((a, b) => b.score - a.score);

    return {
      latencyMs: Number((performance.now() - startMs).toFixed(2)),
      total: scored.length,
      items: scored.map((s) => ({ ...s.test, matchedAlias: s.matchedAlias, searchScore: Math.round(s.score) })),
    };
  }

  @Get('packages')
  async listPackages(@CurrentUser() user: AuthUser) {
    return this.prisma.testPackage.findMany({
      where: { tenantId: user.tenantId, isActive: true },
      include: {
        items: {
          include: {
            test: { select: { id: true, code: true, nameAr: true, nameEn: true, basePrice: true, tubeColor: true } },
          },
        },
      },
    });
  }

  @Roles('LAB_OWNER', 'MEDICAL_DIRECTOR')
  @Patch('tests/:id')
  async updateTestOverride(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body()
    body: {
      nameAr?: string;
      nameEn?: string;
      isActive?: boolean;
      tatMinutes?: number;
      prepInstructionsAr?: string;
      prepInstructionsEn?: string;
      newAliasText?: string;
      newAliasType?: string;
      channel?: string;
    },
  ) {
    const existing = await this.prisma.testDefinition.findFirst({ where: { id, tenantId: user.tenantId } });
    if (!existing) throw new NotFoundException('Test not found');

    const nameAr = body.nameAr ?? existing.nameAr;
    const nameEn = body.nameEn ?? existing.nameEn;

    const updated = await this.prisma.testDefinition.update({
      where: { id },
      data: {
        nameAr,
        nameEn,
        nameNormalized: normalizeBilingualText(`${existing.code} ${nameEn} ${nameAr}`),
        isActive: body.isActive ?? existing.isActive,
        tatMinutes: body.tatMinutes ?? existing.tatMinutes,
        prepInstructionsAr: body.prepInstructionsAr ?? existing.prepInstructionsAr,
        prepInstructionsEn: body.prepInstructionsEn ?? existing.prepInstructionsEn,
        version: { increment: 1 },
      },
      include: { aliases: true, department: true },
    });

    if (body.newAliasText && body.newAliasText.trim().length > 0) {
      await this.prisma.testAlias.create({
        data: {
          id: generateUuidV7(),
          tenantId: user.tenantId,
          testId: id,
          aliasText: body.newAliasText.trim(),
          aliasNormalized: normalizeBilingualText(body.newAliasText),
          aliasCompact: compactSearchKey(body.newAliasText),
          aliasType: body.newAliasType ?? 'AR_COLLOQUIAL',
          priorityWeight: 95,
        },
      });
    }

    await this.prisma.enqueueSyncEvent({
      tenantId: user.tenantId,
      entityType: 'TEST_DEFINITION',
      entityId: id,
      operation: 'UPSERT',
      payload: { code: updated.code, isActive: updated.isActive, version: updated.version },
    });

    await this.prisma.recordAudit({
      tenantId: user.tenantId,
      actorUserId: user.userId,
      actorName: user.fullNameAr,
      channel: body.channel ?? 'WEB',
      action: 'CATALOG_TEST_UPDATED',
      entityType: 'TEST_DEFINITION',
      entityId: id,
      beforeData: { nameAr: existing.nameAr, isActive: existing.isActive, tatMinutes: existing.tatMinutes },
      afterData: { nameAr: updated.nameAr, isActive: updated.isActive, tatMinutes: updated.tatMinutes },
    });

    return updated;
  }

  @Roles('LAB_OWNER', 'MEDICAL_DIRECTOR')
  @Post('tests/:id/aliases')
  async addAlias(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() body: { aliasText: string; aliasType?: string },
  ) {
    const existing = await this.prisma.testDefinition.findFirst({ where: { id, tenantId: user.tenantId } });
    if (!existing) throw new NotFoundException('Test not found');

    return this.prisma.testAlias.create({
      data: {
        id: generateUuidV7(),
        tenantId: user.tenantId,
        testId: id,
        aliasText: body.aliasText.trim(),
        aliasNormalized: normalizeBilingualText(body.aliasText),
        aliasCompact: compactSearchKey(body.aliasText),
        aliasType: body.aliasType ?? 'EN_ABBR',
        priorityWeight: 95,
      },
    });
  }
}
