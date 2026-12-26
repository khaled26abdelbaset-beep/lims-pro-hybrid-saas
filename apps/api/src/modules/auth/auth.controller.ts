import { Body, Controller, Get, Param, Patch, Post, UnauthorizedException } from '@nestjs/common';
import bcrypt from 'bcryptjs';
import { verifyLicenseToken } from '@lims/license-crypto';
import { RoleCode } from '@lims/shared-types';
import { PrismaService } from '../../common/prisma.service';
import { AuthUser, CurrentUser, Public, Roles, signAuthToken } from '../../common/auth.guard';

@Controller('api/v1/auth')
export class AuthController {
  constructor(private readonly prisma: PrismaService) {}

  @Public()
  @Post('login')
  async login(@Body() body: { username: string; password: string; tenantSlug?: string }) {
    const tenantSlug = body.tenantSlug ?? 'alnoor-lab';
    const tenant = await this.prisma.tenant.findUnique({
      where: { slug: tenantSlug },
      include: { subscriptions: { orderBy: { createdAt: 'desc' }, take: 1 }, branches: true },
    });
    if (!tenant) throw new UnauthorizedException('Tenant lab not found');

    const user = await this.prisma.user.findUnique({
      where: { tenantId_username: { tenantId: tenant.id, username: body.username } },
    });
    if (!user || !user.isActive) {
      throw new UnauthorizedException('Invalid credentials or account disabled');
    }

    const ok = await bcrypt.compare(body.password, user.passwordHash);
    if (!ok) throw new UnauthorizedException('Invalid credentials');

    const authUser: AuthUser = {
      userId: user.id,
      tenantId: tenant.id,
      branchId: user.defaultBranchId ?? tenant.branches[0]?.id ?? null,
      username: user.username,
      roleCode: user.roleCode as RoleCode,
      fullNameAr: user.fullNameAr,
      maxDiscountPct: user.maxDiscountPct,
    };

    const sub = tenant.subscriptions[0];
    const licenseStatus = sub
      ? verifyLicenseToken(sub.signedLicenseJwt, sub.publicKeyPem, {
          lastCloudSyncAt: sub.lastCloudSyncAt ?? undefined,
        })
      : { valid: true, mode: 'ACTIVE' as const };

    await this.prisma.recordAudit({
      tenantId: tenant.id,
      actorUserId: user.id,
      actorName: user.fullNameAr,
      action: 'LOGIN',
      entityType: 'USER',
      entityId: user.id,
    });

    return {
      accessToken: signAuthToken(authUser),
      user: {
        id: user.id,
        username: user.username,
        roleCode: user.roleCode,
        fullNameAr: user.fullNameAr,
        fullNameEn: user.fullNameEn,
        maxDiscountPct: user.maxDiscountPct,
        signatureTitle: user.signatureTitle,
      },
      tenant: {
        id: tenant.id,
        slug: tenant.slug,
        nameAr: tenant.nameAr,
        nameEn: tenant.nameEn,
        subdomain: tenant.subdomain,
        brandingConfig: tenant.brandingConfig,
      },
      branch: tenant.branches.find((b) => b.id === authUser.branchId) ?? tenant.branches[0] ?? null,
      licenseStatus,
      appMode: process.env.APP_MODE ?? 'edge',
    };
  }

  @Get('me')
  async me(@CurrentUser() user: AuthUser) {
    const dbUser = await this.prisma.user.findUnique({
      where: { id: user.userId },
      include: { tenant: { include: { subscriptions: { take: 1, orderBy: { createdAt: 'desc' } } } }, defaultBranch: true },
    });
    return {
      user: dbUser
        ? {
            id: dbUser.id,
            username: dbUser.username,
            roleCode: dbUser.roleCode,
            fullNameAr: dbUser.fullNameAr,
            fullNameEn: dbUser.fullNameEn,
            maxDiscountPct: dbUser.maxDiscountPct,
          }
        : null,
      tenant: dbUser?.tenant
        ? {
            id: dbUser.tenant.id,
            slug: dbUser.tenant.slug,
            nameAr: dbUser.tenant.nameAr,
            nameEn: dbUser.tenant.nameEn,
            brandingConfig: dbUser.tenant.brandingConfig,
          }
        : null,
      branch: dbUser?.defaultBranch ?? null,
      appMode: process.env.APP_MODE ?? 'edge',
    };
  }

  @Roles('LAB_OWNER', 'MEDICAL_DIRECTOR')
  @Get('users')
  async listUsers(@CurrentUser() user: AuthUser) {
    return this.prisma.user.findMany({
      where: { tenantId: user.tenantId },
      select: {
        id: true,
        username: true,
        roleCode: true,
        fullNameAr: true,
        fullNameEn: true,
        maxDiscountPct: true,
        signatureTitle: true,
        isActive: true,
        createdAt: true,
      },
      orderBy: { createdAt: 'asc' },
    });
  }

  @Roles('LAB_OWNER')
  @Patch('users/:id/toggle')
  async toggleUserActive(
    @CurrentUser() actor: AuthUser,
    @Param('id') id: string,
    @Body() body: { isActive: boolean; channel?: string },
  ) {
    const target = await this.prisma.user.findFirst({ where: { id, tenantId: actor.tenantId } });
    if (!target) throw new UnauthorizedException('User not found');

    const updated = await this.prisma.user.update({
      where: { id },
      data: { isActive: body.isActive },
      select: { id: true, username: true, fullNameAr: true, isActive: true, roleCode: true },
    });

    await this.prisma.recordAudit({
      tenantId: actor.tenantId,
      actorUserId: actor.userId,
      actorName: actor.fullNameAr,
      channel: body.channel ?? 'WEB',
      action: body.isActive ? 'USER_ENABLED' : 'USER_EMERGENCY_DISABLED',
      entityType: 'USER',
      entityId: id,
      beforeData: { isActive: target.isActive },
      afterData: { isActive: updated.isActive },
    });

    return updated;
  }
}
