import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  InternalServerErrorException,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { FarmerRegisterRequest, UpdateFarmerProfileRequest } from '@ttps/shared';
import { PrismaClient } from '../../generated/prisma/client';
import { AuthService, AuthTokenResponse, RequestMeta } from '../auth/auth.service';
import {
  generateOpaqueToken,
  hashOpaqueToken,
  hashPassword,
  normalizeEmail,
  normalizePhone,
} from '../auth/crypto';
import { EmailService } from '../notifications/email.adapter';
import { PrismaService } from '../prisma/prisma.service';

export interface FarmerProfileView {
  user: {
    id: string;
    email: string | null;
    phone: string | null;
    fullName: string | null;
    preferredLocale: 'en' | 'ta';
    emailVerified: boolean;
    phoneVerified: boolean;
    status: string;
  };
  profile: {
    displayName: string;
    bio: string | null;
    termsAcceptedAt: Date | null;
    termsVersion: string | null;
  };
  farmSummary: {
    total: number;
    draft: number;
    submittedOrInReview: number;
    published: number;
  };
}

@Injectable()
export class FarmerService {
  constructor(
    @Inject(PrismaService) private readonly prismaService: PrismaService,
    @Inject(AuthService) private readonly authService: AuthService,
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

  async registerFarmer(
    dto: FarmerRegisterRequest,
    meta: RequestMeta
  ): Promise<AuthTokenResponse & { profile: FarmerProfileView['profile'] }> {
    const prisma = this.requireDb();
    const email = dto.email ? normalizeEmail(dto.email) : null;
    const phone = dto.phone ? normalizePhone(dto.phone) : null;

    if (!email && !phone) {
      throw new BadRequestException({
        code: 'IDENTIFIER_REQUIRED',
        message: 'Either phone or email is required',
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

    const farmerRole = await prisma.role.findUnique({ where: { code: 'FARMER' } });
    if (!farmerRole) {
      throw new InternalServerErrorException({
        code: 'ROLE_SEED_MISSING',
        message: 'Role FARMER is not seeded in database',
      });
    }

    const passwordHash = await hashPassword(dto.password);
    const termsAcceptedAt = new Date();
    const shouldDispatchVerification = Boolean(email && this.emailService.isConfigured());
    const verifyToken = shouldDispatchVerification ? generateOpaqueToken() : null;
    const verifyTokenHash = verifyToken ? hashOpaqueToken(verifyToken) : null;

    const { user, profile, emailTokenId } = await prisma.$transaction(async (tx) => {
      const createdUser = await tx.user.create({
        data: {
          email,
          phone,
          passwordHash,
          fullName: dto.fullName ?? null,
          preferredLocale: dto.preferredLocale,
          status: 'ACTIVE',
        },
      });

      await tx.userRole.create({
        data: {
          userId: createdUser.id,
          roleId: farmerRole.id,
        },
      });

      const createdProfile = await tx.farmerProfile.create({
        data: {
          userId: createdUser.id,
          displayName: dto.displayName,
          bio: dto.bio ?? null,
          termsAcceptedAt,
          termsVersion: dto.termsVersion,
        },
      });

      let createdEmailTokenId: string | null = null;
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
        createdEmailTokenId = tokenRow.id;
      }

      await tx.auditLog.create({
        data: {
          actorUserId: createdUser.id,
          actorRole: 'FARMER',
          action: 'FARMER_REGISTERED',
          targetType: 'User',
          targetId: createdUser.id,
          newState: {
            displayName: createdProfile.displayName,
            termsVersion: createdProfile.termsVersion,
            hasEmail: Boolean(email),
            hasPhone: Boolean(phone),
          },
          ipAddress: meta.ipAddress ?? null,
        },
      });

      return { user: createdUser, profile: createdProfile, emailTokenId: createdEmailTokenId };
    });

    if (email && verifyToken && emailTokenId) {
      try {
        await this.emailService.sendVerificationEmail({
          toEmail: email,
          toName: user.fullName ?? profile.displayName,
          token: verifyToken,
          locale: dto.preferredLocale,
          targetApp: 'portal',
        });
      } catch {
        await prisma.emailActionToken.deleteMany({ where: { id: emailTokenId } }).catch(() => {});
      }
    }

    const tokens = await this.authService.issueSessionTokens(
      prisma,
      user,
      ['FARMER'],
      false,
      meta
    );

    return {
      ...tokens,
      profile: {
        displayName: profile.displayName,
        bio: profile.bio,
        termsAcceptedAt: profile.termsAcceptedAt,
        termsVersion: profile.termsVersion,
      },
    };
  }

  async getProfile(userId: string): Promise<FarmerProfileView> {
    const prisma = this.requireDb();
    const user = await prisma.user.findUnique({
      where: { id: userId },
      include: { farmerProfile: true },
    });
    if (!user) {
      throw new NotFoundException({ code: 'USER_NOT_FOUND', message: 'Farmer account not found' });
    }

    const groupedFarms = await prisma.farm.groupBy({
      by: ['status'],
      where: { farmerUserId: userId },
      _count: { _all: true },
    });

    let total = 0;
    let draft = 0;
    let submittedOrInReview = 0;
    let published = 0;

    for (const row of groupedFarms) {
      const count = row._count._all;
      total += count;
      if (row.status === 'DRAFT' || row.status === 'CORRECTION_REQUESTED') {
        draft += count;
      } else if (row.status === 'SUBMITTED' || row.status === 'UNDER_REVIEW') {
        submittedOrInReview += count;
      } else if (row.status === 'PUBLISHED') {
        published += count;
      }
    }

    return {
      user: {
        id: user.id,
        email: user.email,
        phone: user.phone,
        fullName: user.fullName,
        preferredLocale: user.preferredLocale === 'ta' ? 'ta' : 'en',
        emailVerified: Boolean(user.emailVerifiedAt),
        phoneVerified: Boolean(user.phoneVerifiedAt),
        status: user.status,
      },
      profile: {
        displayName: user.farmerProfile?.displayName ?? user.fullName ?? 'TTPS Farmer',
        bio: user.farmerProfile?.bio ?? null,
        termsAcceptedAt: user.farmerProfile?.termsAcceptedAt ?? null,
        termsVersion: user.farmerProfile?.termsVersion ?? null,
      },
      farmSummary: {
        total,
        draft,
        submittedOrInReview,
        published,
      },
    };
  }

  async updateProfile(
    userId: string,
    dto: UpdateFarmerProfileRequest,
    meta: RequestMeta
  ): Promise<FarmerProfileView> {
    const prisma = this.requireDb();
    const existing = await prisma.user.findUnique({
      where: { id: userId },
      include: { farmerProfile: true },
    });
    if (!existing) {
      throw new NotFoundException({ code: 'USER_NOT_FOUND', message: 'Farmer account not found' });
    }

    const nextEmail =
      dto.email === undefined ? existing.email : dto.email ? normalizeEmail(dto.email) : null;
    const nextPhone =
      dto.phone === undefined ? existing.phone : dto.phone ? normalizePhone(dto.phone) : null;

    if (!nextEmail && !nextPhone && !existing.googleId) {
      throw new BadRequestException({
        code: 'IDENTIFIER_REQUIRED',
        message: 'Account must retain at least an email, phone, or linked Google account',
      });
    }

    if (nextEmail && nextEmail !== existing.email) {
      const conflictEmail = await prisma.user.findUnique({ where: { email: nextEmail } });
      if (conflictEmail && conflictEmail.id !== userId) {
        throw new ConflictException({
          code: 'EMAIL_ALREADY_EXISTS',
          message: 'An account with this email already exists',
        });
      }
    }

    if (nextPhone && nextPhone !== existing.phone) {
      const conflictPhone = await prisma.user.findUnique({ where: { phone: nextPhone } });
      if (conflictPhone && conflictPhone.id !== userId) {
        throw new ConflictException({
          code: 'PHONE_ALREADY_EXISTS',
          message: 'An account with this phone number already exists',
        });
      }
    }

    const emailChanged = dto.email !== undefined && nextEmail !== existing.email;
    const phoneChanged = dto.phone !== undefined && nextPhone !== existing.phone;

    await prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: userId },
        data: {
          email: nextEmail,
          phone: nextPhone,
          fullName: dto.fullName !== undefined ? dto.fullName : existing.fullName,
          preferredLocale: dto.preferredLocale ?? existing.preferredLocale,
          emailVerifiedAt: emailChanged ? null : existing.emailVerifiedAt,
          phoneVerifiedAt: phoneChanged ? null : existing.phoneVerifiedAt,
        },
      });

      if (emailChanged) {
        await tx.emailActionToken.updateMany({
          where: { userId, purpose: 'VERIFY_EMAIL', usedAt: null },
          data: { usedAt: new Date() },
        });
      }

      await tx.farmerProfile.upsert({
        where: { userId },
        update: {
          ...(dto.displayName !== undefined ? { displayName: dto.displayName } : {}),
          ...(dto.bio !== undefined ? { bio: dto.bio } : {}),
        },
        create: {
          userId,
          displayName: dto.displayName ?? existing.fullName ?? 'TTPS Farmer',
          bio: dto.bio ?? null,
        },
      });

      await tx.auditLog.create({
        data: {
          actorUserId: userId,
          actorRole: 'FARMER',
          action: 'FARMER_PROFILE_UPDATED',
          targetType: 'User',
          targetId: userId,
          oldState: {
            displayName: existing.farmerProfile?.displayName ?? null,
            preferredLocale: existing.preferredLocale,
            hasEmail: Boolean(existing.email),
            hasPhone: Boolean(existing.phone),
          },
          newState: {
            displayName: dto.displayName ?? existing.farmerProfile?.displayName ?? null,
            preferredLocale: dto.preferredLocale ?? existing.preferredLocale,
            hasEmail: Boolean(nextEmail),
            hasPhone: Boolean(nextPhone),
          },
          ipAddress: meta.ipAddress ?? null,
        },
      });
    });

    return this.getProfile(userId);
  }
}
