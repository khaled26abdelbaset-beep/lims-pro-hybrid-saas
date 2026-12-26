import { Body, Controller, Get, Inject, Param, Patch, Post } from '@nestjs/common';
import bcrypt from 'bcryptjs';
import { generateUuidV7 } from '@lims/clinical-engine';
import { seedTenantMasterCatalog } from '@lims/db';
import { generateLicenseKeyPair, signLicenseToken, verifyLicenseToken } from '@lims/license-crypto';
import { PrismaService } from '../../common/prisma.service';
import { RealtimeService } from '../../common/realtime.service';
import { AuthUser, CurrentUser, Roles } from '../../common/auth.guard';
import { DEFAULT_LAB_FEATURES, FeatureKey, LAB_FEATURE_CATALOG } from '../addons/addons.controller';

@Controller('api/v1/tenants')
export class TenantsController {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(RealtimeService) private readonly realtime: RealtimeService,
  ) {}

  @Get('current')
  async getCurrentTenant(@CurrentUser() user: AuthUser) {
    return this.prisma.tenant.findUnique({
      where: { id: user.tenantId },
      include: { branches: true },
    });
  }

  /**
   * Returns all toggleable Lab Control Panel feature flags (Enabled / Disabled)
   * alongside Arabic/English catalog metadata for both Web & Mobile Admin App.
   */
  @Get('features')
  async getLabFeatures(@CurrentUser() user: AuthUser) {
    const sub = await this.prisma.subscription.findFirst({
      where: { tenantId: user.tenantId },
      orderBy: { createdAt: 'desc' },
    });
    const stored = (sub?.featureFlags ?? {}) as Record<string, boolean>;
    const flags: Record<FeatureKey, boolean> = {
      chronicRecallEngine: stored.chronicRecallEngine ?? DEFAULT_LAB_FEATURES.chronicRecallEngine,
      customSignatureStampUpload: stored.customSignatureStampUpload ?? DEFAULT_LAB_FEATURES.customSignatureStampUpload,
      doctorPortal: stored.doctorPortal ?? DEFAULT_LAB_FEATURES.doctorPortal,
      familyWallet: stored.familyWallet ?? DEFAULT_LAB_FEATURES.familyWallet,
      analyzerInterface: stored.analyzerInterface ?? DEFAULT_LAB_FEATURES.analyzerInterface,
      whatsappCloudAndPayments: stored.whatsappCloudAndPayments ?? DEFAULT_LAB_FEATURES.whatsappCloudAndPayments,
    };
    return {
      flags,
      catalog: LAB_FEATURE_CATALOG.map((item) => ({
        ...item,
        enabled: flags[item.key],
      })),
    };
  }

  /**
   * Enables or Disables any optional Lab Module from the Control Panel (Web or Mobile Admin App)
   * and broadcasts FEATURES_UPDATED live via SSE so sidebars & UI update instantaneously!
   */
  @Roles('LAB_OWNER', 'SUPER_ADMIN')
  @Patch('features')
  async updateLabFeatures(
    @CurrentUser() user: AuthUser,
    @Body() body: { flags: Partial<Record<FeatureKey, boolean>>; channel?: string },
  ) {
    const sub = await this.prisma.subscription.findFirst({
      where: { tenantId: user.tenantId },
      orderBy: { createdAt: 'desc' },
    });
    if (!sub) {
      throw new Error('No subscription record found for tenant');
    }

    const prevFlags = (sub.featureFlags ?? {}) as Record<string, boolean>;
    const nextFlags = { ...DEFAULT_LAB_FEATURES, ...prevFlags, ...(body.flags ?? {}) };

    await this.prisma.subscription.update({
      where: { id: sub.id },
      data: { featureFlags: nextFlags as any },
    });

    await this.prisma.recordAudit({
      tenantId: user.tenantId,
      actorUserId: user.userId,
      actorName: user.fullNameAr,
      channel: body.channel ?? 'WEB',
      action: 'FEATURES_UPDATED',
      entityType: 'TENANT_SUBSCRIPTION',
      entityId: sub.id,
      beforeData: prevFlags,
      afterData: nextFlags,
    });

    const changedKeys = Object.entries(body.flags ?? {})
      .map(([k, v]) => `${k}: ${v ? 'مُفعّل' : 'غير مُفعّل'}`)
      .join('، ');

    this.realtime.emit({
      tenantId: user.tenantId,
      type: 'FEATURES_UPDATED',
      channel: (body.channel as 'WEB' | 'MOBILE_ADMIN') ?? 'WEB',
      summaryAr: `تم تحديث ميزات لوحة التحكم (${changedKeys}) بواسطة ${user.fullNameAr}`,
      entityType: 'TENANT_SUBSCRIPTION',
      entityId: sub.id,
    });

    return {
      flags: nextFlags,
      catalog: LAB_FEATURE_CATALOG.map((item) => ({
        ...item,
        enabled: Boolean((nextFlags as Record<string, boolean>)[item.key]),
      })),
    };
  }

  @Roles('SUPER_ADMIN', 'LAB_OWNER')
  @Get()
  async listTenants() {
    const tenants = await this.prisma.tenant.findMany({
      include: {
        subscriptions: { orderBy: { createdAt: 'desc' }, take: 1 },
        branches: true,
        _count: { select: { users: true, tests: true, visits: true, patients: true } },
      },
      orderBy: { createdAt: 'desc' },
    });

    return tenants.map((t) => {
      const sub = t.subscriptions[0];
      const licenseCheck = sub
        ? verifyLicenseToken(sub.signedLicenseJwt, sub.publicKeyPem, {
            lastCloudSyncAt: sub.lastCloudSyncAt ?? undefined,
          })
        : null;
      return {
        id: t.id,
        slug: t.slug,
        nameAr: t.nameAr,
        nameEn: t.nameEn,
        subdomain: t.subdomain,
        status: t.status,
        brandingConfig: t.brandingConfig,
        planCode: sub?.planCode ?? 'STARTER',
        expiresAt: sub?.expiresAt ?? null,
        licenseMode: licenseCheck?.mode ?? 'INVALID',
        daysRemaining: licenseCheck?.daysRemaining ?? 0,
        branches: t.branches,
        counts: t._count,
      };
    });
  }

  /**
   * One-Click SaaS Lab Provisioning: creates tenant + branch + owner user +
   * Ed25519 signed offline license + full 16-department Master Medical Catalog!
   */
  @Roles('SUPER_ADMIN')
  @Post()
  async createTenant(
    @CurrentUser() actor: AuthUser,
    @Body()
    body: {
      slug: string;
      nameAr: string;
      nameEn: string;
      subdomain: string;
      planCode?: 'STARTER' | 'PRO' | 'ENTERPRISE';
      ownerUsername?: string;
      ownerPassword?: string;
    },
  ) {
    const tenantId = generateUuidV7();
    const planCode = body.planCode ?? 'PRO';
    const expiresAt = new Date(Date.now() + 365 * 86_400_000);
    const keys = generateLicenseKeyPair();

    const signedLicenseJwt = signLicenseToken(
      {
        tenantId,
        tenantSlug: body.slug,
        planCode,
        maxBranches: planCode === 'ENTERPRISE' ? 20 : planCode === 'PRO' ? 5 : 1,
        maxUsers: planCode === 'ENTERPRISE' ? 100 : planCode === 'PRO' ? 25 : 5,
        features: ['CORE_LIMS', 'HYBRID_SYNC', 'MOBILE_ADMIN', 'ARCHIVE_SEARCH', 'REPRICING_STUDIO'],
        issuedAt: new Date().toISOString(),
        expiresAt: expiresAt.toISOString(),
        offlineGraceDays: 14,
      },
      keys.privateKeyPem,
    );

    const branchId = generateUuidV7();
    const passwordHash = await bcrypt.hash(body.ownerPassword ?? 'Admin@123', 10);

    const tenant = await this.prisma.tenant.create({
      data: {
        id: tenantId,
        slug: body.slug,
        nameAr: body.nameAr,
        nameEn: body.nameEn,
        subdomain: body.subdomain,
        brandingConfig: { primaryColor: '#0F766E', accentColor: '#0369A1' },
        subscriptions: {
          create: {
            id: generateUuidV7(),
            planCode,
            featureFlags: { mobileAdmin: true, hybridSync: true, bulkRepricing: true },
            quotas: { maxBranches: planCode === 'ENTERPRISE' ? 20 : 5 },
            signedLicenseJwt,
            publicKeyPem: keys.publicKeyPem,
            expiresAt,
            lastCloudSyncAt: new Date(),
          },
        },
        branches: {
          create: {
            id: branchId,
            code: 'B01',
            nameAr: 'الفرع الرئيسي',
            nameEn: 'Main Branch',
            isCentralLab: true,
            edgeNodeId: `edge-${body.slug}-01`,
            lastSyncAt: new Date(),
          },
        },
        users: {
          create: {
            id: generateUuidV7(),
            defaultBranchId: branchId,
            username: body.ownerUsername ?? 'owner',
            passwordHash,
            roleCode: 'LAB_OWNER',
            fullNameAr: `مدير ${body.nameAr}`,
            fullNameEn: `${body.nameEn} Director`,
            maxDiscountPct: 100,
          },
        },
      },
    });

    const seedStats = await seedTenantMasterCatalog(this.prisma, tenantId);

    await this.prisma.recordAudit({
      tenantId: actor.tenantId,
      actorUserId: actor.userId,
      actorName: actor.fullNameAr,
      action: 'TENANT_PROVISIONED',
      entityType: 'TENANT',
      entityId: tenantId,
      afterData: { slug: body.slug, planCode, seedStats },
    });

    return { tenant, seedStats, licenseIssued: true };
  }

  @Roles('LAB_OWNER', 'SUPER_ADMIN')
  @Patch('branding')
  async updateBranding(
    @CurrentUser() user: AuthUser,
    @Body() body: { nameAr?: string; nameEn?: string; brandingConfig?: Record<string, unknown>; channel?: string },
  ) {
    const existing = await this.prisma.tenant.findUnique({ where: { id: user.tenantId } });
    const updated = await this.prisma.tenant.update({
      where: { id: user.tenantId },
      data: {
        nameAr: body.nameAr ?? existing?.nameAr,
        nameEn: body.nameEn ?? existing?.nameEn,
        brandingConfig: body.brandingConfig
          ? ({ ...(existing?.brandingConfig as object), ...body.brandingConfig } as any)
          : undefined,
      },
    });

    await this.prisma.recordAudit({
      tenantId: user.tenantId,
      actorUserId: user.userId,
      actorName: user.fullNameAr,
      channel: body.channel ?? 'WEB',
      action: 'BRANDING_UPDATED',
      entityType: 'TENANT',
      entityId: user.tenantId,
      afterData: updated.brandingConfig,
    });

    this.realtime.emit({
      tenantId: user.tenantId,
      type: 'BRANDING_UPDATED',
      channel: (body.channel as 'WEB' | 'MOBILE_ADMIN') ?? 'WEB',
      summaryAr: `تم تحديث تصميم التقرير والفاتورة وهوية المعمل بواسطة ${user.fullNameAr}`,
      entityType: 'TENANT',
      entityId: user.tenantId,
    });

    return updated;
  }
}
