import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  InternalServerErrorException,
  NotFoundException,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import {
  AcceptInviteRequest,
  AccountStatusCode,
  AdminUsersQuery,
  ChangePasswordRequest,
  CreateInviteRequest,
  DeleteAccountRequest,
  DisableMfaRequest,
  EmailVerificationConfirmRequest,
  EmailVerificationRequest,
  GoogleLoginRequest,
  LoginRequest,
  PasswordResetConfirmRequest,
  PasswordResetRequest,
  RefreshTokenRequest,
  RegisterRequest,
  RoleCode,
} from '@ttps/shared';
import { Prisma, PrismaClient, RoleCode as PrismaRoleCode } from '../../generated/prisma/client';
import { loadApiEnv } from '../config/env';
import { EmailService } from '../notifications/email.adapter';
import { paginateDateIdKeyset } from '../common/cursor-pagination';
import { PrismaService } from '../prisma/prisma.service';
import { AuthenticatedUser, JwtAccessPayload } from './auth.types';
import {
  decryptSecretAtRest,
  encryptSecretAtRest,
  generateOpaqueToken,
  hashOpaqueToken,
  hashPassword,
  normalizeEmail,
  normalizePhone,
  verifyPassword,
} from './crypto';
import { GoogleTokenVerifier } from './google-token.verifier';
import { buildOtpAuthUri, generateTotpSecret, verifyTotpCode } from './totp';

export interface RequestMeta {
  ipAddress?: string;
  userAgent?: string;
}

export interface AuthTokenResponse {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
  emailVerificationStatus?: 'SENT' | 'ALREADY_VERIFIED' | 'FAILED_DELIVERY' | 'UNCONFIGURED';
  user: {
    id: string;
    email: string | null;
    phone: string | null;
    fullName: string | null;
    emailVerified: boolean;
    roles: RoleCode[];
    mfaEnabled: boolean;
    mfaVerified: boolean;
  };
}

@Injectable()
export class AuthService {
  constructor(
    @Inject(PrismaService) private readonly prismaService: PrismaService,
    @Inject(JwtService) private readonly jwtService: JwtService,
    @Inject(GoogleTokenVerifier) private readonly googleVerifier: GoogleTokenVerifier,
    @Inject(EmailService) private readonly emailService: EmailService
  ) {}

  private requireDb(): PrismaClient {
    if (!this.prismaService.client) {
      throw new ServiceUnavailableException({
        code: 'DATABASE_UNAVAILABLE',
        message: 'Database connection is not configured',
      });
    }
    return this.prismaService.client;
  }

  async register(dto: RegisterRequest, meta: RequestMeta): Promise<AuthTokenResponse> {
    const prisma = this.requireDb();
    const email = dto.email ? normalizeEmail(dto.email) : null;
    const phone = dto.phone ? normalizePhone(dto.phone) : null;

    if (!email && !phone) {
      throw new BadRequestException({
        code: 'IDENTIFIER_REQUIRED',
        message: 'Either email or phone is required',
      });
    }

    if (email) {
      const existingEmail = await prisma.user.findUnique({ where: { email } });
      if (existingEmail) {
        throw new ConflictException({
          code: 'EMAIL_ALREADY_EXISTS',
          message: 'An account with this email already exists',
        });
      }
    }

    if (phone) {
      const existingPhone = await prisma.user.findUnique({ where: { phone } });
      if (existingPhone) {
        throw new ConflictException({
          code: 'PHONE_ALREADY_EXISTS',
          message: 'An account with this phone number already exists',
        });
      }
    }

    const roleRecord = await prisma.role.findUnique({
      where: { code: dto.role as PrismaRoleCode },
    });
    if (!roleRecord) {
      throw new InternalServerErrorException({
        code: 'ROLE_SEED_MISSING',
        message: `Role ${dto.role} is not seeded in database`,
      });
    }

    const passwordHash = await hashPassword(dto.password);
    const refreshToken = generateOpaqueToken();
    const refreshTokenHash = hashOpaqueToken(refreshToken);
    const env = loadApiEnv();
    const sessionExpiry = new Date(Date.now() + env.REFRESH_TOKEN_TTL_DAYS * 86_400_000);
    const shouldDispatchVerification = Boolean(email && this.emailService.isConfigured());
    const verifyToken = shouldDispatchVerification ? generateOpaqueToken() : null;
    const verifyTokenHash = verifyToken ? hashOpaqueToken(verifyToken) : null;

    const { user, session, emailTokenId } = await prisma.$transaction(async (tx) => {
      const createdUser = await tx.user.create({
        data: {
          email,
          phone,
          passwordHash,
          fullName: dto.fullName ?? null,
          status: 'ACTIVE',
        },
      });

      await tx.userRole.create({
        data: {
          userId: createdUser.id,
          roleId: roleRecord.id,
        },
      });

      if (dto.role === 'FARMER') {
        await tx.farmerProfile.create({
          data: {
            userId: createdUser.id,
            displayName: dto.displayName ?? dto.fullName ?? 'TTPS Farmer',
          },
        });
      }

      let createdTokenId: string | null = null;
      if (verifyTokenHash) {
        const tokenRow = await tx.emailActionToken.create({
          data: {
            userId: createdUser.id,
            purpose: 'VERIFY_EMAIL',
            targetEmail: email,
            tokenHash: verifyTokenHash,
            expiresAt: new Date(Date.now() + 24 * 3_600_000),
          },
        });
        createdTokenId = tokenRow.id;
      }

      const createdSession = await tx.session.create({
        data: {
          userId: createdUser.id,
          refreshTokenHash,
          mfaVerified: false,
          ipAddress: meta.ipAddress ?? null,
          userAgent: meta.userAgent ?? null,
          expiresAt: sessionExpiry,
        },
      });

      return { user: createdUser, session: createdSession, emailTokenId: createdTokenId };
    });

    let emailVerificationStatus: AuthTokenResponse['emailVerificationStatus'] = email
      ? 'UNCONFIGURED'
      : undefined;
    if (email && verifyToken && emailTokenId) {
      try {
        await this.emailService.sendVerificationEmail({
          toEmail: email,
          toName: user.fullName,
          token: verifyToken,
          locale: user.preferredLocale === 'ta' ? 'ta' : 'en',
          targetApp: dto.role === 'FARMER' ? 'portal' : 'web',
        });
        emailVerificationStatus = 'SENT';
      } catch {
        // Do not leave undeliverable token active if email transport failed
        await prisma.emailActionToken.deleteMany({ where: { id: emailTokenId } }).catch(() => {});
        emailVerificationStatus = 'FAILED_DELIVERY';
      }
    }

    const roles: RoleCode[] = [dto.role];
    const accessToken = await this.signAccessToken(user.id, session.id);

    return {
      accessToken,
      refreshToken,
      expiresIn: env.JWT_ACCESS_TTL_SECONDS,
      ...(emailVerificationStatus ? { emailVerificationStatus } : {}),
      user: {
        id: user.id,
        email: user.email,
        phone: user.phone,
        fullName: user.fullName,
        emailVerified: Boolean(user.emailVerifiedAt),
        roles,
        mfaEnabled: user.mfaEnabled,
        mfaVerified: session.mfaVerified,
      },
    };
  }

  async login(dto: LoginRequest, meta: RequestMeta): Promise<AuthTokenResponse> {
    const prisma = this.requireDb();
    const isEmail = dto.identifier.includes('@');
    const normalized = isEmail ? normalizeEmail(dto.identifier) : normalizePhone(dto.identifier);

    const user = await prisma.user.findUnique({
      where: isEmail ? { email: normalized } : { phone: normalized },
      include: {
        userRoles: { include: { role: true } },
      },
    });

    if (!user || !user.passwordHash) {
      throw new UnauthorizedException({
        code: 'INVALID_CREDENTIALS',
        message: 'Invalid credentials',
      });
    }

    const passwordValid = await verifyPassword(user.passwordHash, dto.password);
    if (!passwordValid) {
      throw new UnauthorizedException({
        code: 'INVALID_CREDENTIALS',
        message: 'Invalid credentials',
      });
    }

    if (user.status !== 'ACTIVE') {
      throw new ForbiddenException({
        code: 'ACCOUNT_INACTIVE',
        message: 'Account is suspended or inactive',
      });
    }

    let mfaVerified = false;
    if (user.mfaEnabled) {
      if (!dto.totpCode) {
        throw new UnauthorizedException({
          code: 'MFA_CODE_REQUIRED',
          message: 'Multi-factor authentication code is required',
        });
      }
      const env = loadApiEnv();
      const plainSecret = user.mfaSecret
        ? decryptSecretAtRest(user.mfaSecret, env.MFA_ENCRYPTION_KEY ?? env.JWT_ACCESS_SECRET)
        : null;
      if (!plainSecret || !verifyTotpCode(plainSecret, dto.totpCode)) {
        throw new UnauthorizedException({
          code: 'INVALID_MFA_CODE',
          message: 'Invalid multi-factor authentication code',
        });
      }
      mfaVerified = true;
    }

    return this.issueSessionTokens(
      prisma,
      user,
      user.userRoles.map((ur) => ur.role.code as RoleCode),
      mfaVerified,
      meta
    );
  }

  async googleLogin(dto: GoogleLoginRequest, meta: RequestMeta): Promise<AuthTokenResponse> {
    const prisma = this.requireDb();
    const profile = await this.googleVerifier.verifyIdToken(dto.idToken);

    let user = await prisma.user.findUnique({
      where: { googleId: profile.googleId },
      include: { userRoles: { include: { role: true } } },
    });

    if (!user) {
      const existingByEmail = await prisma.user.findUnique({
        where: { email: profile.email },
        include: { userRoles: { include: { role: true } } },
      });

      if (existingByEmail) {
        // AUTHENTICATION_AND_AUTHORIZATION.md: Never auto-link unless verified on both sides.
        if (!profile.emailVerified || !existingByEmail.emailVerifiedAt) {
          throw new ConflictException({
            code: 'ACCOUNT_LINK_REQUIRES_VERIFIED_EMAIL',
            message:
              'Cannot auto-link Google account to an existing account without verified email on both sides',
          });
        }

        user = await prisma.user.update({
          where: { id: existingByEmail.id },
          data: { googleId: profile.googleId },
          include: { userRoles: { include: { role: true } } },
        });
      } else {
        const roleRecord = await prisma.role.findUnique({
          where: { code: dto.role as PrismaRoleCode },
        });
        if (!roleRecord) {
          throw new InternalServerErrorException({
            code: 'ROLE_SEED_MISSING',
            message: `Role ${dto.role} is not seeded in database`,
          });
        }

        user = await prisma.$transaction(async (tx) => {
          const created = await tx.user.create({
            data: {
              email: profile.email,
              googleId: profile.googleId,
              fullName: profile.fullName,
              emailVerifiedAt: profile.emailVerified ? new Date() : null,
              status: 'ACTIVE',
            },
          });

          await tx.userRole.create({
            data: { userId: created.id, roleId: roleRecord.id },
          });

          if (dto.role === 'FARMER') {
            await tx.farmerProfile.create({
              data: {
                userId: created.id,
                displayName: profile.fullName ?? 'TTPS Farmer',
              },
            });
          }

          return tx.user.findUniqueOrThrow({
            where: { id: created.id },
            include: { userRoles: { include: { role: true } } },
          });
        });
      }
    }

    if (user.status !== 'ACTIVE') {
      throw new ForbiddenException({
        code: 'ACCOUNT_INACTIVE',
        message: 'Account is suspended or inactive',
      });
    }

    let mfaVerified = false;
    if (user.mfaEnabled) {
      if (!dto.totpCode) {
        throw new UnauthorizedException({
          code: 'MFA_CODE_REQUIRED',
          message: 'Multi-factor authentication code is required',
        });
      }
      const env = loadApiEnv();
      const plainSecret = user.mfaSecret
        ? decryptSecretAtRest(user.mfaSecret, env.MFA_ENCRYPTION_KEY ?? env.JWT_ACCESS_SECRET)
        : null;
      if (!plainSecret || !verifyTotpCode(plainSecret, dto.totpCode)) {
        throw new UnauthorizedException({
          code: 'INVALID_MFA_CODE',
          message: 'Invalid multi-factor authentication code',
        });
      }
      mfaVerified = true;
    }

    return this.issueSessionTokens(
      prisma,
      user,
      user.userRoles.map((ur) => ur.role.code as RoleCode),
      mfaVerified,
      meta
    );
  }

  async refresh(
    dto: RefreshTokenRequest,
    meta: RequestMeta
  ): Promise<{ accessToken: string; refreshToken: string; expiresIn: number }> {
    const prisma = this.requireDb();
    const tokenHash = hashOpaqueToken(dto.refreshToken);
    const session = await prisma.session.findUnique({
      where: { refreshTokenHash: tokenHash },
      include: { user: true },
    });

    if (
      !session ||
      session.revokedAt !== null ||
      session.expiresAt <= new Date() ||
      session.user.status !== 'ACTIVE'
    ) {
      throw new UnauthorizedException({
        code: 'INVALID_REFRESH_TOKEN',
        message: 'Refresh token is invalid, expired, or revoked',
      });
    }

    const env = loadApiEnv();
    const nextRefreshToken = generateOpaqueToken();
    const nextRefreshHash = hashOpaqueToken(nextRefreshToken);
    const nextExpiry = new Date(Date.now() + env.REFRESH_TOKEN_TTL_DAYS * 86_400_000);

    const rotated = await prisma.session.updateMany({
      where: {
        id: session.id,
        refreshTokenHash: tokenHash,
        revokedAt: null,
      },
      data: {
        refreshTokenHash: nextRefreshHash,
        expiresAt: nextExpiry,
        ipAddress: meta.ipAddress ?? session.ipAddress,
        userAgent: meta.userAgent ?? session.userAgent,
      },
    });

    if (rotated.count !== 1) {
      // Concurrent replay or token reuse detected: revoke entire session family cleanly.
      await prisma.session.updateMany({
        where: { id: session.id, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      throw new UnauthorizedException({
        code: 'INVALID_REFRESH_TOKEN',
        message: 'Refresh token has already been used or revoked',
      });
    }

    const accessToken = await this.signAccessToken(session.userId, session.id);
    return {
      accessToken,
      refreshToken: nextRefreshToken,
      expiresIn: env.JWT_ACCESS_TTL_SECONDS,
    };
  }

  async logout(sessionId: string): Promise<{ loggedOut: true }> {
    const prisma = this.requireDb();
    await prisma.session.updateMany({
      where: { id: sessionId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    return { loggedOut: true };
  }

  async logoutAll(
    userId: string,
    meta: RequestMeta
  ): Promise<{ loggedOutAll: true; revokedCount: number }> {
    const prisma = this.requireDb();
    const res = await prisma.$transaction(async (tx) => {
      const updated = await tx.session.updateMany({
        where: { userId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      await tx.auditLog.create({
        data: {
          actorUserId: userId,
          action: 'ALL_SESSIONS_REVOKED',
          targetType: 'User',
          targetId: userId,
          newState: { revokedCount: updated.count },
          ipAddress: meta.ipAddress ?? null,
        },
      });
      return updated.count;
    });
    return { loggedOutAll: true, revokedCount: res };
  }

  async changePassword(
    actor: AuthenticatedUser,
    dto: ChangePasswordRequest,
    meta: RequestMeta
  ): Promise<{ changed: true; otherSessionsRevoked: number }> {
    const prisma = this.requireDb();
    const user = await prisma.user.findUnique({ where: { id: actor.userId } });
    if (!user) {
      throw new NotFoundException({ code: 'USER_NOT_FOUND', message: 'User account not found' });
    }
    if (!user.passwordHash) {
      throw new BadRequestException({
        code: 'PASSWORD_NOT_SET',
        message: 'This account uses Google sign-in and does not have a local password yet. Use password reset to set one.',
      });
    }

    const valid = await verifyPassword(user.passwordHash, dto.currentPassword);
    if (!valid) {
      throw new UnauthorizedException({
        code: 'INVALID_CURRENT_PASSWORD',
        message: 'Current password is incorrect',
      });
    }

    const nextHash = await hashPassword(dto.newPassword);
    const otherSessionsRevoked = await prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: actor.userId },
        data: { passwordHash: nextHash },
      });
      const revoked = await tx.session.updateMany({
        where: {
          userId: actor.userId,
          id: { not: actor.sessionId },
          revokedAt: null,
        },
        data: { revokedAt: new Date() },
      });
      await tx.auditLog.create({
        data: {
          actorUserId: actor.userId,
          actorRole: actor.roles.join(','),
          action: 'PASSWORD_CHANGED',
          targetType: 'User',
          targetId: actor.userId,
          newState: { otherSessionsRevoked: revoked.count },
          ipAddress: meta.ipAddress ?? null,
        },
      });
      return revoked.count;
    });

    return { changed: true, otherSessionsRevoked };
  }

  async updatePreferredLocale(
    userId: string,
    locale: 'en' | 'ta'
  ): Promise<{ preferredLocale: 'en' | 'ta' }> {
    const prisma = this.requireDb();
    await prisma.user.update({
      where: { id: userId },
      data: { preferredLocale: locale },
    });
    return { preferredLocale: locale };
  }

  async setupMfa(actor: AuthenticatedUser): Promise<{ secret: string; otpauthUri: string }> {
    const prisma = this.requireDb();
    const user = await prisma.user.findUnique({ where: { id: actor.userId } });
    if (!user) {
      throw new NotFoundException({ code: 'USER_NOT_FOUND', message: 'User not found' });
    }
    if (user.mfaEnabled && !actor.mfaVerified) {
      throw new ForbiddenException({
        code: 'MFA_REQUIRED',
        message: 'Verify existing multi-factor authentication before resetting MFA',
      });
    }

    const secret = generateTotpSecret();
    const env = loadApiEnv();
    const encKey = env.MFA_ENCRYPTION_KEY ?? env.JWT_ACCESS_SECRET;
    await prisma.user.update({
      where: { id: actor.userId },
      data: { pendingMfaSecret: encryptSecretAtRest(secret, encKey) },
    });

    const label = user.email ?? user.phone ?? user.id;
    return {
      secret,
      otpauthUri: buildOtpAuthUri(env.MFA_ISSUER, label, secret),
    };
  }

  async enableMfa(
    userId: string,
    sessionId: string,
    code: string,
    meta: RequestMeta
  ): Promise<{ mfaEnabled: true; mfaVerified: true }> {
    const prisma = this.requireDb();
    const user = await prisma.user.findUnique({ where: { id: userId } });
    const env = loadApiEnv();
    const encKey = env.MFA_ENCRYPTION_KEY ?? env.JWT_ACCESS_SECRET;
    const secretToVerify = user?.pendingMfaSecret ?? user?.mfaSecret ?? null;
    if (!user || !secretToVerify) {
      throw new BadRequestException({
        code: 'MFA_NOT_INITIALIZED',
        message: 'Call MFA setup before enabling MFA',
      });
    }

    const plainSecret = decryptSecretAtRest(secretToVerify, encKey);
    if (!verifyTotpCode(plainSecret, code)) {
      throw new UnauthorizedException({
        code: 'INVALID_MFA_CODE',
        message: 'Invalid verification code',
      });
    }

    const now = new Date();
    await prisma.$transaction([
      prisma.user.update({
        where: { id: userId },
        data: {
          mfaEnabled: true,
          mfaSecret: encryptSecretAtRest(plainSecret, encKey),
          pendingMfaSecret: null,
        },
      }),
      prisma.session.update({
        where: { id: sessionId },
        data: { mfaVerified: true },
      }),
      ...(user.mfaEnabled
        ? [
            prisma.session.updateMany({
              where: {
                userId,
                id: { not: sessionId },
                revokedAt: null,
              },
              data: { revokedAt: now },
            }),
          ]
        : []),
      prisma.auditLog.create({
        data: {
          actorUserId: userId,
          action: 'MFA_ENABLED',
          targetType: 'User',
          targetId: userId,
          ipAddress: meta.ipAddress ?? null,
        },
      }),
    ]);

    return { mfaEnabled: true, mfaVerified: true };
  }

  async createInvite(
    actor: AuthenticatedUser,
    dto: CreateInviteRequest,
    meta: RequestMeta
  ): Promise<{
    inviteId: string;
    email: string;
    roleCode: RoleCode;
    expiresAt: Date;
    inviteToken: string;
  }> {
    const prisma = this.requireDb();
    const email = normalizeEmail(dto.email);

    if (dto.roleCode === 'ADMIN' && !actor.permissions.includes('role.manage')) {
      throw new ForbiddenException({
        code: 'ROLE_MANAGE_REQUIRED',
        message: 'role.manage permission is required to invite an ADMIN user',
      });
    }

    const uniqueDistrictIds = Array.from(new Set(dto.districtIds));
    if (uniqueDistrictIds.length > 0 && dto.roleCode !== 'STAFF') {
      throw new BadRequestException({
        code: 'DISTRICT_SCOPES_STAFF_ONLY',
        message: 'Initial district scopes are applicable only for STAFF invites',
      });
    }
    if (uniqueDistrictIds.length > 0) {
      const foundDistricts = await prisma.district.findMany({
        where: { id: { in: uniqueDistrictIds } },
        select: { id: true },
      });
      if (foundDistricts.length !== uniqueDistrictIds.length) {
        throw new BadRequestException({
          code: 'INVALID_DISTRICT_IDS',
          message: 'One or more specified districtIds do not exist',
        });
      }
    }

    const existingUser = await prisma.user.findUnique({ where: { email } });
    if (existingUser) {
      throw new ConflictException({
        code: 'EMAIL_ALREADY_EXISTS',
        message: 'A user with this email already exists',
      });
    }

    const inviteToken = generateOpaqueToken();
    const tokenHash = hashOpaqueToken(inviteToken);
    const expiresAt = new Date(Date.now() + 72 * 3_600_000);

    const invite = await prisma.$transaction(async (tx) => {
      // Invalidate any prior unaccepted invites for this email
      await tx.userInvite.updateMany({
        where: { email, acceptedAt: null, expiresAt: { gt: new Date() } },
        data: { expiresAt: new Date() },
      });

      const created = await tx.userInvite.create({
        data: {
          email,
          roleCode: dto.roleCode as PrismaRoleCode,
          tokenHash,
          districtIds: uniqueDistrictIds,
          invitedById: actor.userId,
          expiresAt,
        },
      });

      await tx.auditLog.create({
        data: {
          actorUserId: actor.userId,
          actorRole: actor.roles.join(','),
          action: 'USER_INVITE_CREATED',
          targetType: 'UserInvite',
          targetId: created.id,
          newState: { email, roleCode: dto.roleCode, districtIds: uniqueDistrictIds },
          ipAddress: meta.ipAddress ?? null,
        },
      });

      return created;
    });

    return {
      inviteId: invite.id,
      email: invite.email,
      roleCode: invite.roleCode as RoleCode,
      expiresAt: invite.expiresAt,
      inviteToken,
    };
  }

  async revokeInvite(actor: AuthenticatedUser, inviteId: string, meta: RequestMeta) {
    const prisma = this.requireDb();
    const existing = await prisma.userInvite.findUnique({ where: { id: inviteId } });
    if (!existing) {
      throw new NotFoundException({ code: 'INVITE_NOT_FOUND', message: 'Invite not found' });
    }
    if (existing.acceptedAt !== null) {
      throw new ConflictException({
        code: 'INVITE_ALREADY_ACCEPTED',
        message: 'Accepted invites cannot be revoked',
      });
    }

    const now = new Date();
    const updated = await prisma.$transaction(async (tx) => {
      const revoked = await tx.userInvite.update({
        where: { id: inviteId },
        data: { expiresAt: existing.expiresAt > now ? now : existing.expiresAt },
      });
      await tx.auditLog.create({
        data: {
          actorUserId: actor.userId,
          actorRole: actor.roles.join(','),
          action: 'USER_INVITE_REVOKED',
          targetType: 'UserInvite',
          targetId: inviteId,
          oldState: { email: existing.email, roleCode: existing.roleCode, expiresAt: existing.expiresAt },
          newState: { expiresAt: revoked.expiresAt },
          ipAddress: meta.ipAddress ?? null,
        },
      });
      return revoked;
    });

    return { inviteId: updated.id, email: updated.email, roleCode: updated.roleCode, revoked: true };
  }

  async acceptInvite(dto: AcceptInviteRequest, meta: RequestMeta): Promise<AuthTokenResponse> {
    const prisma = this.requireDb();
    const tokenHash = hashOpaqueToken(dto.token);
    const invite = await prisma.userInvite.findUnique({ where: { tokenHash } });

    if (!invite || invite.acceptedAt !== null || invite.expiresAt <= new Date()) {
      throw new UnauthorizedException({
        code: 'INVALID_INVITE_TOKEN',
        message: 'Invite token is invalid or expired',
      });
    }

    const roleRecord = await prisma.role.findUnique({ where: { code: invite.roleCode } });
    if (!roleRecord) {
      throw new InternalServerErrorException({
        code: 'ROLE_SEED_MISSING',
        message: `Role ${invite.roleCode} is not seeded in database`,
      });
    }

    const passwordHash = await hashPassword(dto.password);

    const user = await prisma.$transaction(async (tx) => {
      const createdUser = await tx.user.create({
        data: {
          email: invite.email,
          passwordHash,
          fullName: dto.fullName ?? null,
          emailVerifiedAt: new Date(),
          status: 'ACTIVE',
        },
      });

      await tx.userRole.create({
        data: {
          userId: createdUser.id,
          roleId: roleRecord.id,
          assignedById: invite.invitedById,
        },
      });

      if (invite.roleCode === 'STAFF') {
        await tx.staffProfile.create({
          data: { userId: createdUser.id, isActive: true },
        });
        if (invite.districtIds.length > 0) {
          await tx.staffDistrictScope.createMany({
            data: invite.districtIds.map((districtId) => ({
              userId: createdUser.id,
              districtId,
              assignedById: invite.invitedById,
            })),
            skipDuplicates: true,
          });
        }
      }

      await tx.userInvite.update({
        where: { id: invite.id },
        data: { acceptedAt: new Date() },
      });

      await tx.auditLog.create({
        data: {
          actorUserId: createdUser.id,
          actorRole: invite.roleCode,
          action: 'USER_INVITE_ACCEPTED',
          targetType: 'User',
          targetId: createdUser.id,
          newState: { email: invite.email, roleCode: invite.roleCode },
          ipAddress: meta.ipAddress ?? null,
        },
      });

      return createdUser;
    });

    return this.issueSessionTokens(prisma, user, [invite.roleCode as RoleCode], false, meta);
  }

  async listUsersForAdmin(query: AdminUsersQuery) {
    const prisma = this.requireDb();
    const where: Prisma.UserWhereInput = {};
    if (query.status) {
      where.status = query.status;
    }
    if (query.role) {
      where.userRoles = {
        some: { role: { code: query.role as PrismaRoleCode } },
      };
    }
    if (query.search) {
      where.OR = [
        { email: { contains: query.search, mode: 'insensitive' } },
        { phone: { contains: query.search, mode: 'insensitive' } },
        { fullName: { contains: query.search, mode: 'insensitive' } },
      ];
    }

    const now = new Date();
    const [usersPage, pendingInvites] = await Promise.all([
      paginateDateIdKeyset({
        cursor: query.cursor,
        direction: query.direction,
        page: query.page,
        limit: query.limit,
        sortOrder: 'desc',
        field: 'createdAt',
        baseWhere: where as Record<string, unknown>,
        findMany: ({ where: w, orderBy, take, skip }) =>
          prisma.user.findMany({
            where: w as Prisma.UserWhereInput,
            orderBy: orderBy as Prisma.UserOrderByWithRelationInput[],
            take,
            skip,
            select: {
              id: true,
              email: true,
              phone: true,
              fullName: true,
              status: true,
              mfaEnabled: true,
              createdAt: true,
              userRoles: {
                select: { role: { select: { code: true, name: true } } },
              },
              _count: {
                select: {
                  ownedFarms: true,
                  sessions: { where: { revokedAt: null, expiresAt: { gt: now } } },
                },
              },
            },
          }),
        findFirst: ({ where: w }) =>
          prisma.user.findFirst({ where: w as Prisma.UserWhereInput, select: { id: true } }),
        count: ({ where: w }) => prisma.user.count({ where: w as Prisma.UserWhereInput }),
      }),
      prisma.userInvite.findMany({
        where: { acceptedAt: null, expiresAt: { gt: now } },
        orderBy: { createdAt: 'desc' },
        take: 25,
        select: {
          id: true,
          email: true,
          roleCode: true,
          districtIds: true,
          expiresAt: true,
          createdAt: true,
          invitedBy: { select: { id: true, email: true, fullName: true } },
        },
      }),
    ]);

    return {
      items: usersPage.items.map((u) => ({
        id: u.id,
        email: u.email,
        phone: u.phone,
        fullName: u.fullName,
        status: u.status,
        mfaEnabled: u.mfaEnabled,
        createdAt: u.createdAt,
        roles: u.userRoles.map((ur) => ur.role.code),
        ownedFarmsCount: u._count.ownedFarms,
        activeSessionsCount: u._count.sessions,
      })),
      pendingInvites,
      pagination: usersPage.pagination,
    };
  }

  async updateUserStatus(
    actor: AuthenticatedUser,
    targetUserId: string,
    status: AccountStatusCode,
    reason: string,
    meta: RequestMeta
  ): Promise<{ userId: string; status: AccountStatusCode }> {
    const prisma = this.requireDb();
    if (actor.userId === targetUserId && status !== 'ACTIVE') {
      throw new BadRequestException({
        code: 'SELF_SUSPEND_FORBIDDEN',
        message: 'Cannot suspend or deactivate your own account',
      });
    }

    const target = await prisma.user.findUnique({
      where: { id: targetUserId },
      select: { id: true, status: true },
    });

    if (!target) {
      throw new NotFoundException({ code: 'USER_NOT_FOUND', message: 'User not found' });
    }

    const actionMap: Record<AccountStatusCode, string> = {
      ACTIVE: 'USER_REACTIVATED',
      SUSPENDED: 'USER_SUSPENDED',
      INACTIVE: 'USER_DEACTIVATED',
    };

    await prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: targetUserId },
        data: { status },
      });

      if (status !== 'ACTIVE') {
        await tx.session.updateMany({
          where: { userId: targetUserId, revokedAt: null },
          data: { revokedAt: new Date() },
        });
      }

      await tx.auditLog.create({
        data: {
          actorUserId: actor.userId,
          actorRole: actor.roles.join(','),
          action: actionMap[status],
          targetType: 'User',
          targetId: targetUserId,
          oldState: { status: target.status },
          newState: { status },
          reason,
          ipAddress: meta.ipAddress ?? null,
        },
      });
    });

    return { userId: targetUserId, status };
  }

  async suspendUser(
    actor: AuthenticatedUser,
    targetUserId: string,
    reason: string,
    meta: RequestMeta
  ): Promise<{ userId: string; status: 'SUSPENDED' }> {
    await this.updateUserStatus(actor, targetUserId, 'SUSPENDED', reason, meta);
    return { userId: targetUserId, status: 'SUSPENDED' };
  }

  async adminIssuePasswordReset(
    actor: AuthenticatedUser,
    targetUserId: string,
    reason: string,
    meta: RequestMeta
  ): Promise<{ userId: string; email: string; deliveryStatus: 'SENT'; expiresAt: Date }> {
    const prisma = this.requireDb();
    if (actor.userId === targetUserId) {
      throw new BadRequestException({
        code: 'SELF_RESET_FORBIDDEN',
        message: 'Use account password reset for your own credentials',
      });
    }
    if (!this.emailService.isConfigured()) {
      throw new ServiceUnavailableException({
        code: 'EMAIL_DELIVERY_UNAVAILABLE',
        message: 'Transactional email delivery is not configured to deliver reset instructions',
      });
    }

    const target = await prisma.user.findUnique({
      where: { id: targetUserId },
      include: { userRoles: { include: { role: true } } },
    });
    if (!target) {
      throw new NotFoundException({ code: 'USER_NOT_FOUND', message: 'User not found' });
    }
    if (target.status !== 'ACTIVE') {
      throw new ConflictException({
        code: 'USER_NOT_ACTIVE',
        message: 'Cannot issue a password reset for a suspended or inactive account',
      });
    }
    if (!target.email) {
      throw new BadRequestException({
        code: 'USER_HAS_NO_EMAIL',
        message: 'Target account does not have an email address for password reset delivery',
      });
    }

    const resetToken = generateOpaqueToken();
    const tokenHash = hashOpaqueToken(resetToken);
    const expiresAt = new Date(Date.now() + 3_600_000);
    const now = new Date();

    const { tokenId } = await prisma.$transaction(async (tx) => {
      await tx.emailActionToken.updateMany({
        where: { userId: target.id, purpose: 'RESET_PASSWORD', usedAt: null },
        data: { usedAt: now },
      });

      const activeSessionsRevoked = await tx.session.updateMany({
        where: { userId: target.id, revokedAt: null },
        data: { revokedAt: now },
      });

      const createdToken = await tx.emailActionToken.create({
        data: {
          userId: target.id,
          purpose: 'RESET_PASSWORD',
          tokenHash,
          expiresAt,
        },
      });

      await tx.auditLog.create({
        data: {
          actorUserId: actor.userId,
          actorRole: actor.roles.join(','),
          action: 'ADMIN_PASSWORD_RESET_ISSUED',
          targetType: 'User',
          targetId: target.id,
          oldState: { activeSessionCountRevoked: activeSessionsRevoked.count },
          newState: { deliveryStatus: 'PENDING_SEND', expiresAt: expiresAt.toISOString() },
          reason,
          ipAddress: meta.ipAddress ?? null,
        },
      });

      return { tokenId: createdToken.id };
    });

    const roles = target.userRoles.map((ur) => ur.role.code as RoleCode);
    const portalRolePrefix = roles.includes('FARMER')
      ? '/farmer'
      : roles.includes('DDDP')
        ? '/dddp'
        : undefined;
    const targetApp: 'web' | 'portal' =
      roles.includes('CUSTOMER') && roles.length === 1 ? 'web' : 'portal';

    try {
      await this.emailService.sendPasswordResetEmail({
        toEmail: target.email,
        toName: target.fullName,
        token: resetToken,
        locale: target.preferredLocale === 'ta' ? 'ta' : 'en',
        targetApp,
        portalPrefix: portalRolePrefix,
        issuedByAdmin: true,
      });
    } catch (error) {
      await prisma.emailActionToken
        .updateMany({ where: { id: tokenId, usedAt: null }, data: { usedAt: new Date() } })
        .catch(() => {});
      throw error;
    }

    return {
      userId: target.id,
      email: target.email,
      deliveryStatus: 'SENT',
      expiresAt,
    };
  }

  async requestEmailVerification(
    input: { userId?: string; dto?: EmailVerificationRequest; meta: RequestMeta }
  ): Promise<{ accepted: true; alreadyVerified?: boolean }> {
    if (!this.emailService.isConfigured()) {
      throw new ServiceUnavailableException({
        code: 'EMAIL_DELIVERY_UNAVAILABLE',
        message: 'Transactional email delivery is not configured',
      });
    }
    const prisma = this.requireDb();
    let user = null;
    if (input.userId) {
      user = await prisma.user.findUnique({
        where: { id: input.userId },
        include: { userRoles: { include: { role: true } } },
      });
    } else if (input.dto?.email) {
      const normalized = normalizeEmail(input.dto.email);
      user = await prisma.user.findUnique({
        where: { email: normalized },
        include: { userRoles: { include: { role: true } } },
      });
    }

    if (!user || user.status !== 'ACTIVE' || !user.email) {
      return { accepted: true };
    }
    if (user.emailVerifiedAt !== null) {
      return input.userId ? { accepted: true, alreadyVerified: true } : { accepted: true };
    }

    const rawToken = generateOpaqueToken();
    const tokenHash = hashOpaqueToken(rawToken);
    const expiresAt = new Date(Date.now() + 24 * 3_600_000);
    const now = new Date();

    const created = await prisma.emailActionToken.create({
      data: {
        userId: user.id,
        purpose: 'VERIFY_EMAIL',
        targetEmail: user.email,
        tokenHash,
        expiresAt,
      },
    });

    const roles = user.userRoles.map((ur) => ur.role.code as RoleCode);
    const targetApp: 'web' | 'portal' = roles.includes('CUSTOMER') ? 'web' : 'portal';

    try {
      await this.emailService.sendVerificationEmail({
        toEmail: user.email,
        toName: user.fullName,
        token: rawToken,
        locale: user.preferredLocale === 'ta' ? 'ta' : 'en',
        targetApp,
      });
    } catch (error) {
      await prisma.emailActionToken.deleteMany({ where: { id: created.id } }).catch(() => {});
      throw error;
    }

    await prisma.emailActionToken.updateMany({
      where: { userId: user.id, purpose: 'VERIFY_EMAIL', id: { not: created.id }, usedAt: null },
      data: { usedAt: now },
    });

    return { accepted: true };
  }

  async confirmEmailVerification(
    dto: EmailVerificationConfirmRequest,
    meta: RequestMeta
  ): Promise<{ verified: true }> {
    const prisma = this.requireDb();
    const tokenHash = hashOpaqueToken(dto.token);

    await prisma.$transaction(async (tx) => {
      const txNow = new Date();
      const claimed = await tx.$queryRaw<
        Array<{ id: string; user_id: string; target_email: string | null }>
      >`
        UPDATE "email_action_tokens"
        SET "used_at" = ${txNow}
        WHERE "token_hash" = ${tokenHash}
          AND "purpose" = 'VERIFY_EMAIL'::"EmailActionPurpose"
          AND "used_at" IS NULL
          AND "expires_at" > ${txNow}
        RETURNING "id", "user_id", "target_email"
      `;
      if (claimed.length === 0) {
        throw new UnauthorizedException({
          code: 'INVALID_VERIFICATION_TOKEN',
          message: 'Email verification link is invalid or has expired',
        });
      }

      const userId = claimed[0]!.user_id;
      const tokenTargetEmail = claimed[0]!.target_email;
      const targetUser = await tx.user.findUnique({
        where: { id: userId },
        include: { userRoles: { include: { role: true } } },
      });
      if (!targetUser || targetUser.status !== 'ACTIVE') {
        throw new ForbiddenException({
          code: 'ACCOUNT_INACTIVE',
          message: 'Account is suspended or inactive',
        });
      }
      if (
        !targetUser.email ||
        (tokenTargetEmail && normalizeEmail(targetUser.email) !== normalizeEmail(tokenTargetEmail))
      ) {
        throw new UnauthorizedException({
          code: 'INVALID_VERIFICATION_TOKEN',
          message: 'Email verification link does not match your current email address',
        });
      }

      await tx.user.update({
        where: { id: userId },
        data: { emailVerifiedAt: targetUser.emailVerifiedAt ?? new Date() },
      });
      await tx.emailActionToken.updateMany({
        where: { userId, purpose: 'VERIFY_EMAIL', usedAt: null },
        data: { usedAt: new Date() },
      });
      await tx.auditLog.create({
        data: {
          actorUserId: userId,
          actorRole: targetUser.userRoles.map((ur) => ur.role.code).join(','),
          action: 'EMAIL_VERIFIED',
          targetType: 'User',
          targetId: userId,
          oldState: { emailVerified: Boolean(targetUser.emailVerifiedAt) },
          newState: { emailVerified: true },
          ipAddress: meta.ipAddress ?? null,
        },
      });
    });

    return { verified: true };
  }

  async requestPasswordReset(dto: PasswordResetRequest): Promise<{ accepted: true }> {
    if (!this.emailService.isConfigured()) {
      throw new ServiceUnavailableException({
        code: 'EMAIL_DELIVERY_UNAVAILABLE',
        message: 'Transactional email delivery is not configured',
      });
    }
    const prisma = this.requireDb();
    const email = normalizeEmail(dto.email);
    const user = await prisma.user.findUnique({
      where: { email },
      include: { userRoles: { include: { role: true } } },
    });

    if (user && user.status === 'ACTIVE' && user.email) {
      const rawToken = generateOpaqueToken();
      const tokenHash = hashOpaqueToken(rawToken);
      const now = new Date();
      const created = await prisma.$transaction(async (tx) => {
        await tx.emailActionToken.updateMany({
          where: { userId: user.id, purpose: 'RESET_PASSWORD', usedAt: null },
          data: { usedAt: now },
        });
        return tx.emailActionToken.create({
          data: {
            userId: user.id,
            purpose: 'RESET_PASSWORD',
            tokenHash,
            expiresAt: new Date(Date.now() + 3_600_000),
          },
        });
      });

      const roles = user.userRoles.map((ur) => ur.role.code as RoleCode);
      const targetApp: 'web' | 'portal' = roles.includes('CUSTOMER') ? 'web' : 'portal';
      const portalPrefix = roles.includes('FARMER')
        ? '/farmer'
        : roles.includes('DDDP')
          ? '/dddp'
          : undefined;

      try {
        await this.emailService.sendPasswordResetEmail({
          toEmail: user.email,
          toName: user.fullName,
          token: rawToken,
          locale: user.preferredLocale === 'ta' ? 'ta' : 'en',
          targetApp,
          portalPrefix,
        });
      } catch (error) {
        await prisma.emailActionToken
          .updateMany({ where: { id: created.id, usedAt: null }, data: { usedAt: new Date() } })
          .catch(() => {});
        throw error;
      }
    }

    // Never reveal whether the email exists.
    return { accepted: true };
  }

  async confirmPasswordReset(
    dto: PasswordResetConfirmRequest,
    meta: RequestMeta
  ): Promise<{ reset: true }> {
    const prisma = this.requireDb();
    const tokenHash = hashOpaqueToken(dto.token);
    const passwordHash = await hashPassword(dto.newPassword);

    await prisma.$transaction(async (tx) => {
      const txNow = new Date();
      const claimed = await tx.$queryRaw<Array<{ id: string; user_id: string }>>`
        UPDATE "email_action_tokens"
        SET "used_at" = ${txNow}
        WHERE "token_hash" = ${tokenHash}
          AND "purpose" = 'RESET_PASSWORD'::"EmailActionPurpose"
          AND "used_at" IS NULL
          AND "expires_at" > ${txNow}
        RETURNING "id", "user_id"
      `;

      if (claimed.length === 0) {
        throw new UnauthorizedException({
          code: 'INVALID_RESET_TOKEN',
          message: 'Password reset token is invalid or expired',
        });
      }

      const userId = claimed[0]!.user_id;
      const targetUser = await tx.user.findUnique({
        where: { id: userId },
        include: { userRoles: { include: { role: true } } },
      });
      if (!targetUser || targetUser.status !== 'ACTIVE') {
        throw new ForbiddenException({
          code: 'ACCOUNT_INACTIVE',
          message: 'Account is suspended or inactive',
        });
      }

      await tx.user.update({
        where: { id: userId },
        data: { passwordHash },
      });
      await tx.emailActionToken.updateMany({
        where: { userId, purpose: 'RESET_PASSWORD', usedAt: null },
        data: { usedAt: new Date() },
      });
      await tx.session.updateMany({
        where: { userId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      await tx.auditLog.create({
        data: {
          actorUserId: userId,
          actorRole: targetUser.userRoles.map((ur) => ur.role.code).join(','),
          action: 'PASSWORD_RESET_COMPLETED',
          targetType: 'User',
          targetId: userId,
          ipAddress: meta.ipAddress ?? null,
        },
      });
    });

    return { reset: true };
  }

  async issueSessionTokens(
    prisma: PrismaClient,
    user: {
      id: string;
      email: string | null;
      phone: string | null;
      fullName: string | null;
      emailVerifiedAt?: Date | null;
      mfaEnabled: boolean;
    },
    roles: RoleCode[],
    mfaVerified: boolean,
    meta: RequestMeta
  ): Promise<AuthTokenResponse> {
    const env = loadApiEnv();
    const refreshToken = generateOpaqueToken();
    const refreshTokenHash = hashOpaqueToken(refreshToken);
    const sessionExpiry = new Date(Date.now() + env.REFRESH_TOKEN_TTL_DAYS * 86_400_000);

    const session = await prisma.session.create({
      data: {
        userId: user.id,
        refreshTokenHash,
        mfaVerified,
        ipAddress: meta.ipAddress ?? null,
        userAgent: meta.userAgent ?? null,
        expiresAt: sessionExpiry,
      },
    });

    const accessToken = await this.signAccessToken(user.id, session.id);

    return {
      accessToken,
      refreshToken,
      expiresIn: env.JWT_ACCESS_TTL_SECONDS,
      user: {
        id: user.id,
        email: user.email,
        phone: user.phone,
        fullName: user.fullName,
        emailVerified: Boolean(user.emailVerifiedAt),
        roles,
        mfaEnabled: user.mfaEnabled,
        mfaVerified: session.mfaVerified,
      },
    };
  }

  async deleteOwnAccount(
    actor: AuthenticatedUser,
    dto: DeleteAccountRequest,
    meta: RequestMeta
  ): Promise<{ deleted: true }> {
    const prisma = this.requireDb();
    const user = await prisma.user.findUnique({
      where: { id: actor.userId },
      select: {
        id: true,
        status: true,
        passwordHash: true,
        email: true,
      },
    });
    if (!user || user.status !== 'ACTIVE') {
      throw new UnauthorizedException({
        code: 'ACCOUNT_NOT_ACTIVE',
        message: 'Account is not active',
      });
    }

    if (user.passwordHash) {
      if (!dto.password) {
        throw new BadRequestException({
          code: 'PASSWORD_REQUIRED',
          message: 'Enter your current password to delete your account',
        });
      }
      const valid = await verifyPassword(user.passwordHash, dto.password);
      if (!valid) {
        throw new UnauthorizedException({
          code: 'INVALID_PASSWORD',
          message: 'Current password is incorrect',
        });
      }
    }

    const now = new Date();
    const anonymizedEmail = `deleted+${user.id}@deleted.ttps.invalid`;
    await prisma.$transaction([
      prisma.user.update({
        where: { id: user.id },
        data: {
          email: anonymizedEmail,
          phone: null,
          fullName: 'Deleted User',
          passwordHash: null,
          googleId: null,
          mfaEnabled: false,
          mfaSecret: null,
          pendingMfaSecret: null,
          emailVerifiedAt: null,
          phoneVerifiedAt: null,
          status: 'INACTIVE',
        },
      }),
      prisma.session.updateMany({
        where: { userId: user.id, revokedAt: null },
        data: { revokedAt: now },
      }),
      prisma.auditLog.create({
        data: {
          actorUserId: user.id,
          actorRole: actor.roles.join(','),
          action: 'ACCOUNT_DELETED_BY_USER',
          targetType: 'User',
          targetId: user.id,
          reason: 'User-initiated account deletion (anonymized)',
          ipAddress: meta.ipAddress ?? null,
        },
      }),
    ]);

    return { deleted: true };
  }

  async disableMfa(
    actor: AuthenticatedUser,
    dto: DisableMfaRequest,
    meta: RequestMeta
  ): Promise<{ mfaEnabled: false; mfaVerified: false }> {
    const prisma = this.requireDb();
    const user = await prisma.user.findUnique({ where: { id: actor.userId } });
    if (!user || !user.mfaEnabled || !user.mfaSecret) {
      throw new BadRequestException({
        code: 'MFA_NOT_ENABLED',
        message: 'Multi-factor authentication is not currently enabled',
      });
    }
    if (!user.passwordHash) {
      throw new BadRequestException({
        code: 'PASSWORD_NOT_SET',
        message: 'A password is required to disable multi-factor authentication',
      });
    }
    const passwordValid = await verifyPassword(user.passwordHash, dto.password);
    if (!passwordValid) {
      throw new UnauthorizedException({
        code: 'INVALID_PASSWORD',
        message: 'Current password is incorrect',
      });
    }
    const env = loadApiEnv();
    const encKey = env.MFA_ENCRYPTION_KEY ?? env.JWT_ACCESS_SECRET;
    const plainSecret = decryptSecretAtRest(user.mfaSecret, encKey);
    if (!verifyTotpCode(plainSecret, dto.code)) {
      throw new UnauthorizedException({
        code: 'INVALID_MFA_CODE',
        message: 'Invalid multi-factor authentication code',
      });
    }

    await prisma.$transaction([
      prisma.user.update({
        where: { id: actor.userId },
        data: {
          mfaEnabled: false,
          mfaSecret: null,
          pendingMfaSecret: null,
        },
      }),
      prisma.session.updateMany({
        where: { userId: actor.userId, revokedAt: null },
        data: { mfaVerified: false },
      }),
      prisma.auditLog.create({
        data: {
          actorUserId: actor.userId,
          actorRole: actor.roles.join(','),
          action: 'MFA_DISABLED',
          targetType: 'User',
          targetId: actor.userId,
          reason: 'User disabled personal TOTP MFA after password + TOTP verification',
          ipAddress: meta.ipAddress ?? null,
        },
      }),
    ]);

    return { mfaEnabled: false, mfaVerified: false };
  }

  private async signAccessToken(userId: string, sessionId: string): Promise<string> {
    const env = loadApiEnv();
    if (!env.JWT_ACCESS_SECRET) {
      throw new InternalServerErrorException({
        code: 'JWT_SECRET_MISSING',
        message: 'JWT_ACCESS_SECRET must be configured',
      });
    }

    const payload: JwtAccessPayload = { sub: userId, sid: sessionId };
    return this.jwtService.signAsync(payload, {
      secret: env.JWT_ACCESS_SECRET,
      expiresIn: env.JWT_ACCESS_TTL_SECONDS,
    });
  }
}
