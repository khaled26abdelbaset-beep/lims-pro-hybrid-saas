import {
  CanActivate,
  createParamDecorator,
  ExecutionContext,
  ForbiddenException,
  Inject,
  Injectable,
  SetMetadata,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import jwt from 'jsonwebtoken';
import { RoleCode } from '@lims/shared-types';

export interface AuthUser {
  userId: string;
  tenantId: string;
  branchId: string | null;
  username: string;
  roleCode: RoleCode;
  fullNameAr: string;
  maxDiscountPct: number;
}

export const ROLES_KEY = 'lims_roles';
export const Roles = (...roles: RoleCode[]) => SetMetadata(ROLES_KEY, roles);

export const PUBLIC_KEY = 'lims_public';
export const Public = () => SetMetadata(PUBLIC_KEY, true);

export const CurrentUser = createParamDecorator((_data: unknown, ctx: ExecutionContext): AuthUser => {
  const req = ctx.switchToHttp().getRequest();
  return req.user as AuthUser;
});

export function getJwtSecret(): string {
  return process.env.JWT_SECRET ?? 'lims-enterprise-jwt-secret-2026-change-in-prod';
}

export function signAuthToken(user: AuthUser): string {
  return jwt.sign(user, getJwtSecret(), { expiresIn: '24h' });
}

@Injectable()
export class JwtRbacGuard implements CanActivate {
  constructor(@Inject(Reflector) private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const isPublic = this.reflector.getAllAndOverride<boolean>(PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;

    const req = context.switchToHttp().getRequest();
    const authHeader: string | undefined = req.headers?.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      throw new UnauthorizedException('Authentication token required');
    }

    const token = authHeader.slice(7);
    let user: AuthUser;
    try {
      user = jwt.verify(token, getJwtSecret()) as AuthUser;
    } catch {
      throw new UnauthorizedException('Invalid or expired session token');
    }

    req.user = user;

    const requiredRoles = this.reflector.getAllAndOverride<RoleCode[]>(ROLES_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!requiredRoles || requiredRoles.length === 0) return true;

    if (user.roleCode === 'SUPER_ADMIN' || requiredRoles.includes(user.roleCode)) {
      return true;
    }

    throw new ForbiddenException(`Role ${user.roleCode} is not permitted for this operation`);
  }
}
