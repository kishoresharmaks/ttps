import {
  CanActivate,
  ExecutionContext,
  Inject,
  Injectable,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { RoleCode } from '@ttps/shared';
import { PrismaService } from '../../prisma/prisma.service';
import { AuthenticatedUser, JwtAccessPayload } from '../auth.types';
import { IS_PUBLIC_KEY } from '../decorators';

interface RequestWithAuth {
  headers: { authorization?: string };
  user?: AuthenticatedUser;
}

@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    @Inject(Reflector) private readonly reflector: Reflector,
    @Inject(JwtService) private readonly jwtService: JwtService,
    @Inject(PrismaService) private readonly prismaService: PrismaService
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) {
      return true;
    }

    const request = context.switchToHttp().getRequest<RequestWithAuth>();
    const token = this.extractBearerToken(request.headers.authorization);
    if (!token) {
      throw new UnauthorizedException({
        code: 'UNAUTHENTICATED',
        message: 'Authentication token is required',
      });
    }

    let payload: JwtAccessPayload;
    try {
      payload = await this.jwtService.verifyAsync<JwtAccessPayload>(token, {
        algorithms: ['HS256'],
      });
    } catch {
      throw new UnauthorizedException({
        code: 'INVALID_TOKEN',
        message: 'Invalid or expired authentication token',
      });
    }

    if (!payload.sub || !payload.sid) {
      throw new UnauthorizedException({
        code: 'INVALID_TOKEN',
        message: 'Invalid token claims',
      });
    }

    const prisma = this.prismaService.client;
    if (!prisma) {
      throw new ServiceUnavailableException({
        code: 'DATABASE_UNAVAILABLE',
        message: 'Database connection is not configured',
      });
    }

    const session = await prisma.session.findUnique({
      where: { id: payload.sid },
      include: {
        user: {
          include: {
            userRoles: {
              include: {
                role: {
                  include: {
                    rolePermissions: {
                      include: { permission: true },
                    },
                  },
                },
              },
            },
            userPermissions: {
              include: { permission: true },
            },
            staffDistrictScopes: {
              select: { districtId: true },
            },
          },
        },
      },
    });

    if (
      !session ||
      session.userId !== payload.sub ||
      session.revokedAt !== null ||
      session.expiresAt <= new Date() ||
      session.user.status !== 'ACTIVE'
    ) {
      throw new UnauthorizedException({
        code: 'SESSION_INVALID',
        message: 'Session is expired, revoked, or account is inactive',
      });
    }

    const roles = session.user.userRoles.map((ur) => ur.role.code as RoleCode);
    const permissionSet = new Set<string>();
    for (const userRole of session.user.userRoles) {
      for (const rp of userRole.role.rolePermissions) {
        permissionSet.add(rp.permission.key);
      }
    }
    for (const up of session.user.userPermissions) {
      permissionSet.add(up.permission.key);
    }

    request.user = {
      userId: session.user.id,
      sessionId: session.id,
      email: session.user.email,
      phone: session.user.phone,
      fullName: session.user.fullName,
      preferredLocale: session.user.preferredLocale === 'ta' ? 'ta' : 'en',
      roles,
      permissions: [...permissionSet],
      districtScopes: session.user.staffDistrictScopes.map((scope) => scope.districtId),
      mfaEnabled: session.user.mfaEnabled,
      mfaVerified: session.mfaVerified,
    };

    return true;
  }

  private extractBearerToken(header?: string): string | null {
    if (!header) return null;
    const [scheme, token] = header.split(' ');
    if (scheme?.toLowerCase() !== 'bearer' || !token) {
      return null;
    }
    return token;
  }
}
