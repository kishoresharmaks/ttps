import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  InternalServerErrorException,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import {
  AdminFinancePaymentsQuery,
  AdminFinancePayoutsQuery,
  AdminFinanceReceivablesQuery,
  AdminFinanceRefundsQuery,
  AdminFinanceSearchPageQuery,
  AdminPartnerFinanceDetailQuery,
  AdminPlatformRevenueQuery,
  CreateManualRefundRequest,
  CreatePayoutRequest,
  DelegateAdminPermissionRequest,
  OwnerRevenueQuery,
  ProcessRefundRequest,
  ReconcileOfflinePaymentRequest,
  RequestOwnerPayoutRequest,
  SettleCommissionReceivableRequest,
  UpdateCommercialConfigRequest,
  UpdatePayoutStatusRequest,
  UpdatePlatformFeatureConfigRequest,
  UpsertPartnerCommercialOverrideRequest,
  UpsertUserPayoutProfileRequest,
  formatPayoutDestinationSummary,
  maskAccountNumber,
  todayInIndia,
} from '@ttps/shared';
import { JsonNull } from '@prisma/client/runtime/client';
import type { Prisma, PrismaClient } from '../../generated/prisma/client';
import { RequestMeta } from '../auth/auth.service';
import { AuthenticatedUser } from '../auth/auth.types';
import { isSandboxPaymentsEnabled } from '../config/env';
import { paginateDateIdKeyset, paginateNumberIdInMemory } from '../common/cursor-pagination';
import { PrismaService } from '../prisma/prisma.service';
import { SmsService } from '../notifications/sms.adapter';
import { escapeAnalyticsCsvCell } from '../public/analytics-csv';
import { BookingsService } from './bookings.service';
import { GatewayRefundResult, PaymentGatewayRegistry } from './payment-gateway';

const ALLOWED_PAYOUT_TRANSITIONS: Record<string, readonly string[]> = {
  PENDING: ['APPROVED', 'HELD', 'FAILED'],
  HELD: ['APPROVED', 'FAILED'],
  APPROVED: ['PAID', 'HELD', 'FAILED'],
  PAID: [],
  FAILED: [],
};

@Injectable()
export class FinanceService {
  constructor(
    @Inject(PrismaService) private readonly prismaService: PrismaService,
    @Inject(PaymentGatewayRegistry) private readonly gatewayRegistry: PaymentGatewayRegistry,
    @Inject(BookingsService) private readonly bookingsService: BookingsService,
    @Inject(SmsService) private readonly smsService: SmsService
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

  async getFeatureSettings() {
    const prisma = this.requireDb();
    const config = await prisma.platformCommercialConfig.upsert({ where: { id: 'default' }, update: {}, create: { id: 'default', defaultCommissionBps: 0, defaultPlatformFeePaise: 0, fullRefundNoticeHours: 24, partialRefundNoticeHours: 6, partialRefundBps: 5000 } });
    const sms = await this.smsService.getDiagnostics();
    return {
      config: { smsOtpEnabled: config.smsOtpEnabled, payOnArrivalEnabled: config.payOnArrivalEnabled, payOnArrivalMaxActivePerCustomer: config.payOnArrivalMaxActivePerCustomer, payOnArrivalNoShowGraceHours: config.payOnArrivalNoShowGraceHours, loyaltyPointsPer100Inr: config.loyaltyPointsPer100Inr },
      channels: { sms, email: { provider: process.env['EMAIL_PROVIDER'] ?? (process.env['BREVO_API_KEY'] ? 'brevo' : 'disabled'), configured: Boolean(process.env['BREVO_API_KEY']) }, razorpay: { configured: Boolean(process.env['RAZORPAY_KEY_ID'] && process.env['RAZORPAY_KEY_SECRET']) } },
    };
  }

  async listCommissionReceivables(query?: AdminFinanceReceivablesQuery) {
    const prisma = this.requireDb();
    const limit = query?.limit ?? 20;
    const where: Prisma.CommissionReceivableWhereInput = {};
    if (query?.status) {
      where.status = query.status;
    }
    if (query?.search) {
      where.OR = [
        { booking: { bookingCode: { contains: query.search, mode: 'insensitive' } } },
        { farm: { name: { contains: query.search, mode: 'insensitive' } } },
        { partner: { fullName: { contains: query.search, mode: 'insensitive' } } },
        { settlementReference: { contains: query.search, mode: 'insensitive' } },
      ];
    }
    return paginateDateIdKeyset({
      cursor: query?.cursor,
      direction: query?.direction,
      page: query?.page,
      limit,
      sortOrder: 'desc',
      field: 'createdAt',
      baseWhere: where as Record<string, unknown>,
      findMany: ({ where: w, orderBy, take, skip }) =>
        prisma.commissionReceivable.findMany({
          where: w as Prisma.CommissionReceivableWhereInput,
          orderBy: orderBy as Prisma.CommissionReceivableOrderByWithRelationInput[],
          take,
          skip,
          include: {
            booking: { select: { bookingCode: true, totalPayablePaise: true, status: true } },
            farm: { select: { id: true, name: true } },
            partner: { select: { id: true, fullName: true } },
          },
        }),
      findFirst: ({ where: w }) =>
        prisma.commissionReceivable.findFirst({
          where: w as Prisma.CommissionReceivableWhereInput,
          select: { id: true },
        }),
      count: ({ where: w }) =>
        prisma.commissionReceivable.count({ where: w as Prisma.CommissionReceivableWhereInput }),
    });
  }

  async settleCommissionReceivable(actor: AuthenticatedUser, id: string, dto: SettleCommissionReceivableRequest, meta: RequestMeta) {
    const prisma = this.requireDb();
    return prisma.$transaction(async tx => {
      const current = await tx.commissionReceivable.findUnique({ where: { id } });
      if (!current) throw new NotFoundException({ code: 'COMMISSION_RECEIVABLE_NOT_FOUND', message: 'Commission receivable not found' });
      const updated = await tx.commissionReceivable.updateMany({ where: { id, status: 'OUTSTANDING' }, data: { status: 'SETTLED', settlementReference: dto.settlementReference, settledAt: new Date(), settledById: actor.userId } });
      if (!updated.count) throw new ConflictException({ code: 'COMMISSION_ALREADY_SETTLED', message: 'Commission receivable has already been settled' });
      await tx.auditLog.create({ data: { actorUserId: actor.userId, actorRole: actor.roles.join(','), action: 'POA_COMMISSION_RECEIVABLE_SETTLED', targetType: 'CommissionReceivable', targetId: id, oldState: { status: current.status, amountPaise: current.amountPaise }, newState: { status: 'SETTLED', settlementReference: dto.settlementReference }, reason: dto.reason, ipAddress: meta.ipAddress ?? null } });
      return tx.commissionReceivable.findUniqueOrThrow({ where: { id } });
    });
  }

  async updateFeatureSettings(actor: AuthenticatedUser, dto: UpdatePlatformFeatureConfigRequest, meta: RequestMeta) {
    const prisma = this.requireDb();
    if (dto.smsOtpEnabled) {
      const sms = await this.smsService.getDiagnostics();
      if (!sms.configured || (process.env['NODE_ENV'] === 'production' && sms.provider !== 'webhook')) throw new ConflictException({ code: 'SMS_GATEWAY_NOT_CONFIGURED', message: 'Configure a real SMS gateway before enabling OTP delivery' });
    }
    await prisma.$transaction(async (tx) => {
      const before = await tx.platformCommercialConfig.findUnique({ where: { id: 'default' } });
      const { reason, ...changes } = dto;
      const after = await tx.platformCommercialConfig.upsert({ where: { id: 'default' }, update: { ...changes, updatedById: actor.userId }, create: { id: 'default', defaultCommissionBps: 0, defaultPlatformFeePaise: 0, fullRefundNoticeHours: 24, partialRefundNoticeHours: 6, partialRefundBps: 5000, ...changes, updatedById: actor.userId } });
      await tx.auditLog.create({ data: { actorUserId: actor.userId, actorRole: actor.roles.join(','), action: 'PLATFORM_FEATURE_SETTINGS_UPDATED', targetType: 'PlatformCommercialConfig', targetId: 'default', oldState: before ? { smsOtpEnabled: before.smsOtpEnabled, payOnArrivalEnabled: before.payOnArrivalEnabled, payOnArrivalMaxActivePerCustomer: before.payOnArrivalMaxActivePerCustomer, loyaltyPointsPer100Inr: before.loyaltyPointsPer100Inr } : JsonNull, newState: changes, reason, ipAddress: meta.ipAddress ?? null } });
      return after;
    });
    return this.getFeatureSettings();
  }

  async getCommercialConfig() {
    const prisma = this.requireDb();
    const config = await prisma.platformCommercialConfig.upsert({
      where: { id: 'default' },
      update: {},
      create: {
        id: 'default',
        defaultCommissionBps: 0,
        defaultPlatformFeePaise: 0,
        fullRefundNoticeHours: 24,
        partialRefundNoticeHours: 6,
        partialRefundBps: 5000,
      },
    });
    const overrides = await prisma.partnerCommercialOverride.findMany({
      include: {
        partnerUser: {
          select: {
            id: true,
            fullName: true,
            email: true,
            userRoles: { select: { role: { select: { code: true } } } },
          },
        },
      },
      orderBy: { updatedAt: 'desc' },
    });
    const eligibleTargets = await prisma.user.findMany({
      where: {
        status: 'ACTIVE',
        userRoles: {
          some: { role: { code: { in: ['FARMER', 'FRANCHISE_PARTNER', 'INDEPENDENT_PARTNER'] } } },
        },
      },
      orderBy: { createdAt: 'desc' },
      take: 100,
      select: {
        id: true,
        fullName: true,
        email: true,
        userRoles: { select: { role: { select: { code: true } } } },
        partnerProfile: { select: { partnerType: true, businessBrandName: true } },
        farmerProfile: { select: { displayName: true } },
      },
    });

    return { config, overrides, eligibleTargets };
  }

  async updateCommercialConfig(
    actor: AuthenticatedUser,
    dto: UpdateCommercialConfigRequest,
    meta: RequestMeta
  ) {
    const prisma = this.requireDb();
    return prisma.$transaction(async (tx) => {
      const existing = await tx.platformCommercialConfig.findUnique({ where: { id: 'default' } });
      const updated = await tx.platformCommercialConfig.upsert({
        where: { id: 'default' },
        update: {
          defaultCommissionBps: dto.defaultCommissionBps,
          defaultPlatformFeePaise: dto.defaultPlatformFeePaise,
          defaultPayoutTaxBps: dto.defaultPayoutTaxBps ?? 0,
          fullRefundNoticeHours: dto.fullRefundNoticeHours,
          partialRefundNoticeHours: dto.partialRefundNoticeHours,
          partialRefundBps: dto.partialRefundBps,
          updatedById: actor.userId,
        },
        create: {
          id: 'default',
          defaultCommissionBps: dto.defaultCommissionBps,
          defaultPlatformFeePaise: dto.defaultPlatformFeePaise,
          defaultPayoutTaxBps: dto.defaultPayoutTaxBps ?? 0,
          fullRefundNoticeHours: dto.fullRefundNoticeHours,
          partialRefundNoticeHours: dto.partialRefundNoticeHours,
          partialRefundBps: dto.partialRefundBps,
          updatedById: actor.userId,
        },
      });
      await tx.auditLog.create({
        data: {
          actorUserId: actor.userId,
          actorRole: actor.roles.join(','),
          action: 'COMMERCIAL_CONFIG_UPDATED',
          targetType: 'PlatformCommercialConfig',
          targetId: 'default',
          oldState: existing
            ? {
                defaultCommissionBps: existing.defaultCommissionBps,
                defaultPlatformFeePaise: existing.defaultPlatformFeePaise,
                defaultPayoutTaxBps: existing.defaultPayoutTaxBps,
                fullRefundNoticeHours: existing.fullRefundNoticeHours,
                partialRefundNoticeHours: existing.partialRefundNoticeHours,
                partialRefundBps: existing.partialRefundBps,
              }
            : JsonNull,
          newState: {
            defaultCommissionBps: updated.defaultCommissionBps,
            defaultPlatformFeePaise: updated.defaultPlatformFeePaise,
            defaultPayoutTaxBps: updated.defaultPayoutTaxBps,
            fullRefundNoticeHours: updated.fullRefundNoticeHours,
            partialRefundNoticeHours: updated.partialRefundNoticeHours,
            partialRefundBps: updated.partialRefundBps,
          },
          reason: dto.reason,
          ipAddress: meta.ipAddress ?? null,
        },
      });
      return updated;
    });
  }

  async upsertPartnerOverride(
    actor: AuthenticatedUser,
    partnerUserId: string,
    dto: UpsertPartnerCommercialOverrideRequest,
    meta: RequestMeta
  ) {
    const prisma = this.requireDb();
    const user = await prisma.user.findUnique({
      where: { id: partnerUserId },
      include: {
        userRoles: { include: { role: true } },
        partnerProfile: true,
        farmerProfile: true,
      },
    });
    if (!user) {
      throw new NotFoundException({ code: 'USER_NOT_FOUND', message: 'Target user not found' });
    }
    if (user.status !== 'ACTIVE') {
      throw new ConflictException({
        code: 'INELIGIBLE_OVERRIDE_TARGET',
        message: 'Commercial overrides require an ACTIVE farmer or partner account',
      });
    }

    const roleCodes = user.userRoles.map((ur) => ur.role.code);
    const isPartnerOrFarmer = roleCodes.some(
      (r) => r === 'FARMER' || r === 'FRANCHISE_PARTNER' || r === 'INDEPENDENT_PARTNER'
    );
    if (!isPartnerOrFarmer) {
      throw new BadRequestException({
        code: 'INELIGIBLE_OVERRIDE_TARGET',
        message:
          'Commercial overrides can only target FARMER, FRANCHISE_PARTNER, or INDEPENDENT_PARTNER accounts',
      });
    }
    if (
      (roleCodes.includes('FRANCHISE_PARTNER') || roleCodes.includes('INDEPENDENT_PARTNER')) &&
      !user.partnerProfile
    ) {
      throw new BadRequestException({
        code: 'PARTNER_PROFILE_REQUIRED',
        message: 'Partner account must have an active partner profile before setting a commercial override',
      });
    }
    if (roleCodes.includes('FARMER') && !user.farmerProfile && !user.partnerProfile) {
      throw new BadRequestException({
        code: 'FARMER_PROFILE_REQUIRED',
        message: 'Farmer account must complete farmer profile onboarding before setting an override',
      });
    }

    return prisma.$transaction(async (tx) => {
      const existing = await tx.partnerCommercialOverride.findUnique({ where: { partnerUserId } });
      const saved = await tx.partnerCommercialOverride.upsert({
        where: { partnerUserId },
        update: {
          commissionBps: dto.commissionBps,
          platformFeePaise: dto.platformFeePaise,
          notes: dto.notes ?? null,
          updatedById: actor.userId,
        },
        create: {
          partnerUserId,
          commissionBps: dto.commissionBps,
          platformFeePaise: dto.platformFeePaise,
          notes: dto.notes ?? null,
          updatedById: actor.userId,
        },
      });
      await tx.auditLog.create({
        data: {
          actorUserId: actor.userId,
          actorRole: actor.roles.join(','),
          action: 'PARTNER_COMMERCIAL_OVERRIDE_UPDATED',
          targetType: 'PartnerCommercialOverride',
          targetId: saved.id,
          oldState: existing
            ? {
                commissionBps: existing.commissionBps,
                platformFeePaise: existing.platformFeePaise,
                notes: existing.notes,
              }
            : JsonNull,
          newState: {
            partnerUserId,
            targetRoles: roleCodes,
            commissionBps: dto.commissionBps,
            platformFeePaise: dto.platformFeePaise,
            notes: dto.notes ?? null,
          },
          reason: dto.reason,
          ipAddress: meta.ipAddress ?? null,
        },
      });
      return saved;
    });
  }

  async deletePartnerOverride(
    actor: AuthenticatedUser,
    partnerUserId: string,
    reason: string,
    meta: RequestMeta
  ) {
    const prisma = this.requireDb();
    const existing = await prisma.partnerCommercialOverride.findUnique({ where: { partnerUserId } });
    if (!existing) {
      throw new NotFoundException({
        code: 'COMMERCIAL_OVERRIDE_NOT_FOUND',
        message: 'Partner commercial override does not exist',
      });
    }

    await prisma.$transaction(async (tx) => {
      await tx.partnerCommercialOverride.delete({ where: { partnerUserId } });
      await tx.auditLog.create({
        data: {
          actorUserId: actor.userId,
          actorRole: actor.roles.join(','),
          action: 'PARTNER_COMMERCIAL_OVERRIDE_REMOVED',
          targetType: 'PartnerCommercialOverride',
          targetId: existing.id,
          oldState: {
            partnerUserId,
            commissionBps: existing.commissionBps,
            platformFeePaise: existing.platformFeePaise,
            notes: existing.notes,
          },
          newState: { partnerUserId, resetToPlatformDefault: true },
          reason,
          ipAddress: meta.ipAddress ?? null,
        },
      });
    });

    return { partnerUserId, removed: true };
  }

  async listCommercialTargets(query: AdminFinanceSearchPageQuery) {
    const prisma = this.requireDb();
    const where: Prisma.UserWhereInput = {
      status: 'ACTIVE',
      userRoles: {
        some: { role: { code: { in: ['FARMER', 'FRANCHISE_PARTNER', 'INDEPENDENT_PARTNER'] } } },
      },
      ...(query.search
        ? {
            OR: [
              { fullName: { contains: query.search, mode: 'insensitive' } },
              { email: { contains: query.search, mode: 'insensitive' } },
              { partnerProfile: { businessBrandName: { contains: query.search, mode: 'insensitive' } } },
              { farmerProfile: { displayName: { contains: query.search, mode: 'insensitive' } } },
            ],
          }
        : {}),
    };

    const usersPage = await paginateDateIdKeyset({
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
            createdAt: true,
            fullName: true,
            email: true,
            userRoles: { select: { role: { select: { code: true } } } },
            partnerProfile: { select: { partnerType: true, businessBrandName: true } },
            farmerProfile: { select: { displayName: true } },
            commercialOverrides: {
              take: 1,
              select: { commissionBps: true, platformFeePaise: true, notes: true, updatedAt: true },
            },
          },
        }),
      findFirst: ({ where: w }) =>
        prisma.user.findFirst({ where: w as Prisma.UserWhereInput, select: { id: true } }),
      count: ({ where: w }) => prisma.user.count({ where: w as Prisma.UserWhereInput }),
    });

    return {
      items: usersPage.items.map((u) => ({
        userId: u.id,
        displayName:
          u.partnerProfile?.businessBrandName || u.farmerProfile?.displayName || u.fullName || u.email || u.id,
        email: u.email,
        roles: u.userRoles.map((r) => r.role.code),
        partnerType: u.partnerProfile?.partnerType ?? null,
        override: u.commercialOverrides[0] ?? null,
      })),
      pagination: usersPage.pagination,
    };
  }

  async listCommercialOverrides(query: AdminFinanceSearchPageQuery) {
    const prisma = this.requireDb();
    const where: Prisma.PartnerCommercialOverrideWhereInput = query.search
      ? {
          partnerUser: {
            OR: [
              { fullName: { contains: query.search, mode: 'insensitive' } },
              { email: { contains: query.search, mode: 'insensitive' } },
              { partnerProfile: { businessBrandName: { contains: query.search, mode: 'insensitive' } } },
              { farmerProfile: { displayName: { contains: query.search, mode: 'insensitive' } } },
            ],
          },
        }
      : {};

    const overridesPage = await paginateDateIdKeyset({
      cursor: query.cursor,
      direction: query.direction,
      page: query.page,
      limit: query.limit,
      sortOrder: 'desc',
      field: 'updatedAt',
      baseWhere: where as Record<string, unknown>,
      findMany: ({ where: w, orderBy, take, skip }) =>
        prisma.partnerCommercialOverride.findMany({
          where: w as Prisma.PartnerCommercialOverrideWhereInput,
          orderBy: orderBy as Prisma.PartnerCommercialOverrideOrderByWithRelationInput[],
          take,
          skip,
          include: {
            partnerUser: {
              select: {
                id: true,
                fullName: true,
                email: true,
                userRoles: { select: { role: { select: { code: true } } } },
                partnerProfile: { select: { businessBrandName: true, partnerType: true } },
                farmerProfile: { select: { displayName: true } },
              },
            },
          },
        }),
      findFirst: ({ where: w }) =>
        prisma.partnerCommercialOverride.findFirst({
          where: w as Prisma.PartnerCommercialOverrideWhereInput,
          select: { id: true },
        }),
      count: ({ where: w }) =>
        prisma.partnerCommercialOverride.count({ where: w as Prisma.PartnerCommercialOverrideWhereInput }),
    });

    return {
      items: overridesPage.items.map((row) => ({
        id: row.id,
        partnerUserId: row.partnerUserId,
        displayName:
          row.partnerUser.partnerProfile?.businessBrandName ||
          row.partnerUser.farmerProfile?.displayName ||
          row.partnerUser.fullName ||
          row.partnerUser.email ||
          row.partnerUserId,
        email: row.partnerUser.email,
        roles: row.partnerUser.userRoles.map((r) => r.role.code),
        commissionBps: row.commissionBps,
        platformFeePaise: row.platformFeePaise,
        notes: row.notes,
        updatedAt: row.updatedAt,
      })),
      pagination: overridesPage.pagination,
    };
  }

  async listFinanceAdmins() {
    const prisma = this.requireDb();
    const admins = await prisma.user.findMany({
      where: {
        userRoles: { some: { role: { code: 'ADMIN' } } },
      },
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        email: true,
        fullName: true,
        status: true,
        userPermissions: {
          where: {
            permission: {
              key: { in: ['finance.read', 'finance.refund', 'finance.payout', 'commercial.manage'] },
            },
          },
          include: { permission: { select: { key: true } } },
        },
      },
    });
    return admins.map((a) => ({
      id: a.id,
      email: a.email,
      fullName: a.fullName,
      status: a.status,
      financePermissions: a.userPermissions.map((up) => up.permission.key),
    }));
  }

  async delegateAdminFinancePermission(
    actor: AuthenticatedUser,
    targetUserId: string,
    dto: DelegateAdminPermissionRequest,
    meta: RequestMeta
  ) {
    const prisma = this.requireDb();
    const target = await prisma.user.findUnique({
      where: { id: targetUserId },
      include: { userRoles: { include: { role: true } } },
    });
    if (!target) {
      throw new NotFoundException({ code: 'USER_NOT_FOUND', message: 'User not found' });
    }
    const roleCodes = target.userRoles.map((ur) => ur.role.code);
    if (!roleCodes.includes('ADMIN')) {
      throw new BadRequestException({
        code: 'TARGET_NOT_ADMIN',
        message: 'Finance permissions may only be delegated to ADMIN accounts (not regular STAFF)',
      });
    }

    const permission = await prisma.permission.findUnique({ where: { key: dto.permissionKey } });
    if (!permission) {
      throw new InternalServerErrorException({
        code: 'PERMISSION_SEED_MISSING',
        message: `${dto.permissionKey} permission is not seeded`,
      });
    }

    await prisma.$transaction(async (tx) => {
      const prev = await tx.userPermission.findUnique({
        where: { userId_permissionId: { userId: targetUserId, permissionId: permission.id } },
      });
      if (dto.enabled) {
        await tx.userPermission.upsert({
          where: { userId_permissionId: { userId: targetUserId, permissionId: permission.id } },
          update: { grantedById: actor.userId, grantedAt: new Date() },
          create: { userId: targetUserId, permissionId: permission.id, grantedById: actor.userId },
        });
      } else {
        await tx.userPermission.deleteMany({
          where: { userId: targetUserId, permissionId: permission.id },
        });
      }

      await tx.auditLog.create({
        data: {
          actorUserId: actor.userId,
          actorRole: actor.roles.join(','),
          action: dto.enabled ? 'ADMIN_FINANCE_PERMISSION_GRANTED' : 'ADMIN_FINANCE_PERMISSION_REVOKED',
          targetType: 'User',
          targetId: targetUserId,
          oldState: { permissionKey: dto.permissionKey, enabled: Boolean(prev) },
          newState: { permissionKey: dto.permissionKey, enabled: dto.enabled },
          reason: dto.reason,
          ipAddress: meta.ipAddress ?? null,
        },
      });
    });

    return { userId: targetUserId, permission: dto.permissionKey, enabled: dto.enabled };
  }

  async getFinanceSummary() {
    const prisma = this.requireDb();
    const [refundGroups, receivableGroups, paymentGroups, payoutGroups, unsettledEarningGroups] =
      await Promise.all([
        prisma.refund.groupBy({
          by: ['status'],
          _count: { _all: true },
          _sum: { amountPaise: true },
        }),
        prisma.commissionReceivable.groupBy({
          by: ['status'],
          _count: { _all: true },
          _sum: { amountPaise: true },
        }),
        prisma.payment.groupBy({
          by: ['status'],
          _count: { _all: true },
          _sum: { amountPaise: true },
        }),
        prisma.payout.groupBy({
          by: ['status'],
          _count: { _all: true },
          _sum: { amountPaise: true },
        }),
        prisma.partnerEarning.groupBy({
          by: ['partnerUserId', 'entryType'],
          where: { payoutId: null },
          _sum: { amountPaise: true },
          _count: { _all: true },
        }),
      ]);

    let waitingCount = 0;
    let waitingPaise = 0;
    let processedCount = 0;
    let processedPaise = 0;
    let totalRefunds = 0;
    for (const row of refundGroups) {
      const count = row._count._all;
      const sum = row._sum.amountPaise ?? 0;
      totalRefunds += count;
      if (row.status === 'REQUESTED' || row.status === 'APPROVED' || row.status === 'FAILED') {
        waitingCount += count;
        waitingPaise += sum;
      } else if (row.status === 'PROCESSED') {
        processedCount += count;
        processedPaise += sum;
      }
    }

    let outstandingReceivableCount = 0;
    let outstandingReceivablePaise = 0;
    let settledReceivableCount = 0;
    let settledReceivablePaise = 0;
    for (const row of receivableGroups) {
      const count = row._count._all;
      const sum = row._sum.amountPaise ?? 0;
      if (row.status === 'OUTSTANDING') {
        outstandingReceivableCount += count;
        outstandingReceivablePaise += sum;
      } else if (row.status === 'SETTLED') {
        settledReceivableCount += count;
        settledReceivablePaise += sum;
      }
    }

    let capturedCount = 0;
    let capturedPaise = 0;
    let pendingPaymentCount = 0;
    let pendingPaymentPaise = 0;
    let totalPayments = 0;
    for (const row of paymentGroups) {
      const count = row._count._all;
      const sum = row._sum.amountPaise ?? 0;
      totalPayments += count;
      if (row.status === 'CAPTURED') {
        capturedCount += count;
        capturedPaise += sum;
      } else if (row.status === 'CREATED' || row.status === 'AUTHORIZED') {
        pendingPaymentCount += count;
        pendingPaymentPaise += sum;
      }
    }

    const partnerNet = new Map<string, number>();
    for (const row of unsettledEarningGroups) {
      const prev = partnerNet.get(row.partnerUserId) ?? 0;
      const delta = row.entryType === 'BOOKING_CREDIT' ? (row._sum.amountPaise ?? 0) : -(row._sum.amountPaise ?? 0);
      partnerNet.set(row.partnerUserId, prev + delta);
    }
    let readyPartnersCount = 0;
    let totalNetReadyPaise = 0;
    for (const net of partnerNet.values()) {
      if (net > 0) {
        readyPartnersCount += 1;
        totalNetReadyPaise += net;
      }
    }

    const payoutStats: Record<'PENDING' | 'APPROVED' | 'HELD' | 'FAILED' | 'PAID', { count: number; amountPaise: number }> = {
      PENDING: { count: 0, amountPaise: 0 },
      APPROVED: { count: 0, amountPaise: 0 },
      HELD: { count: 0, amountPaise: 0 },
      FAILED: { count: 0, amountPaise: 0 },
      PAID: { count: 0, amountPaise: 0 },
    };
    for (const row of payoutGroups) {
      payoutStats[row.status] = {
        count: row._count._all,
        amountPaise: row._sum.amountPaise ?? 0,
      };
    }

    return {
      refunds: { waitingCount, waitingPaise, processedCount, processedPaise, totalCount: totalRefunds },
      arrivalCommissions: {
        outstandingCount: outstandingReceivableCount,
        outstandingPaise: outstandingReceivablePaise,
        settledCount: settledReceivableCount,
        settledPaise: settledReceivablePaise,
      },
      unsettledEarnings: { readyPartnersCount, totalNetReadyPaise },
      payments: {
        capturedCount,
        capturedPaise,
        pendingCount: pendingPaymentCount,
        pendingPaise: pendingPaymentPaise,
        totalCount: totalPayments,
      },
      payouts: payoutStats,
    };
  }

  async listPaymentsPaginated(query: AdminFinancePaymentsQuery) {
    const prisma = this.requireDb();
    const where: Prisma.PaymentWhereInput = {};
    if (query.provider) where.provider = query.provider;
    if (query.paymentStatus) where.status = query.paymentStatus;
    if (query.bookingStatus) where.booking = { is: { status: query.bookingStatus } };
    if (query.search) {
      where.OR = [
        { booking: { bookingCode: { contains: query.search, mode: 'insensitive' } } },
        { booking: { farm: { name: { contains: query.search, mode: 'insensitive' } } } },
        { receiptReference: { contains: query.search, mode: 'insensitive' } },
        { providerOrderId: { contains: query.search, mode: 'insensitive' } },
      ];
    }

    return paginateDateIdKeyset({
      cursor: query.cursor,
      direction: query.direction,
      page: query.page,
      limit: query.limit,
      sortOrder: 'desc',
      field: 'createdAt',
      baseWhere: where as Record<string, unknown>,
      findMany: ({ where: w, orderBy, take, skip }) =>
        prisma.payment.findMany({
          where: w as Prisma.PaymentWhereInput,
          orderBy: orderBy as Prisma.PaymentOrderByWithRelationInput[],
          take,
          skip,
          include: {
            booking: {
              select: {
                id: true,
                bookingCode: true,
                status: true,
                farm: { select: { id: true, name: true } },
              },
            },
          },
        }),
      findFirst: ({ where: w }) =>
        prisma.payment.findFirst({ where: w as Prisma.PaymentWhereInput, select: { id: true } }),
      count: ({ where: w }) => prisma.payment.count({ where: w as Prisma.PaymentWhereInput }),
    });
  }

  async listRefundsPaginated(query: AdminFinanceRefundsQuery) {
    const prisma = this.requireDb();
    const where: Prisma.RefundWhereInput = {};
    if (query.status) where.status = query.status;
    if (query.search) {
      where.OR = [
        { booking: { bookingCode: { contains: query.search, mode: 'insensitive' } } },
        { reason: { contains: query.search, mode: 'insensitive' } },
        { providerRefundId: { contains: query.search, mode: 'insensitive' } },
      ];
    }

    return paginateDateIdKeyset({
      cursor: query.cursor,
      direction: query.direction,
      page: query.page,
      limit: query.limit,
      sortOrder: 'desc',
      field: 'createdAt',
      baseWhere: where as Record<string, unknown>,
      findMany: ({ where: w, orderBy, take, skip }) =>
        prisma.refund.findMany({
          where: w as Prisma.RefundWhereInput,
          orderBy: orderBy as Prisma.RefundOrderByWithRelationInput[],
          take,
          skip,
          include: {
            booking: { select: { id: true, bookingCode: true, status: true } },
            payment: { select: { id: true, provider: true, amountPaise: true, status: true } },
          },
        }),
      findFirst: ({ where: w }) =>
        prisma.refund.findFirst({ where: w as Prisma.RefundWhereInput, select: { id: true } }),
      count: ({ where: w }) => prisma.refund.count({ where: w as Prisma.RefundWhereInput }),
    });
  }

  async listPayoutsPaginated(query: AdminFinancePayoutsQuery) {
    const prisma = this.requireDb();
    const where: Prisma.PayoutWhereInput = {};
    if (query.status) where.status = query.status;
    if (query.search) {
      where.OR = [
        { partnerUser: { fullName: { contains: query.search, mode: 'insensitive' } } },
        { partnerUser: { email: { contains: query.search, mode: 'insensitive' } } },
        { settlementReference: { contains: query.search, mode: 'insensitive' } },
        { referenceNote: { contains: query.search, mode: 'insensitive' } },
      ];
    }

    return paginateDateIdKeyset({
      cursor: query.cursor,
      direction: query.direction,
      page: query.page,
      limit: query.limit,
      sortOrder: 'desc',
      field: 'createdAt',
      baseWhere: where as Record<string, unknown>,
      findMany: ({ where: w, orderBy, take, skip }) =>
        prisma.payout.findMany({
          where: w as Prisma.PayoutWhereInput,
          orderBy: orderBy as Prisma.PayoutOrderByWithRelationInput[],
          take,
          skip,
          include: {
            partnerUser: {
              select: {
                id: true,
                fullName: true,
                email: true,
                userRoles: { select: { role: { select: { code: true } } } },
                partnerProfile: { select: { businessBrandName: true, partnerType: true } },
                farmerProfile: { select: { displayName: true } },
              },
            },
          },
        }),
      findFirst: ({ where: w }) =>
        prisma.payout.findFirst({ where: w as Prisma.PayoutWhereInput, select: { id: true } }),
      count: ({ where: w }) => prisma.payout.count({ where: w as Prisma.PayoutWhereInput }),
    });
  }

  async listPayoutReadyPartners(query: AdminFinanceSearchPageQuery) {
    const prisma = this.requireDb();
    const grouped = await prisma.partnerEarning.groupBy({
      by: ['partnerUserId', 'entryType'],
      where: { payoutId: null },
      _sum: { amountPaise: true },
      _count: { _all: true },
    });

    const summaryByUser = new Map<string, { netPaise: number; earningCount: number }>();
    for (const row of grouped) {
      const current = summaryByUser.get(row.partnerUserId) ?? { netPaise: 0, earningCount: 0 };
      const sum = row._sum.amountPaise ?? 0;
      current.netPaise += row.entryType === 'BOOKING_CREDIT' ? sum : -sum;
      current.earningCount += row._count._all;
      summaryByUser.set(row.partnerUserId, current);
    }

    const positiveIds = Array.from(summaryByUser.entries())
      .filter(([, val]) => val.netPaise > 0)
      .map(([id]) => id);

    if (positiveIds.length === 0) {
      return {
        items: [],
        pagination: {
          limit: query.limit,
          hasNext: false,
          hasPrev: false,
          nextCursor: null,
          prevCursor: null,
          total: 0,
          page: 1,
          totalPages: 1,
        },
      };
    }

    const userWhere: Prisma.UserWhereInput = {
      id: { in: positiveIds },
      userRoles: {
        some: { role: { code: { in: ['FARMER', 'FRANCHISE_PARTNER', 'INDEPENDENT_PARTNER'] } } },
      },
      ...(query.search
        ? {
            OR: [
              { fullName: { contains: query.search, mode: 'insensitive' } },
              { email: { contains: query.search, mode: 'insensitive' } },
              { partnerProfile: { businessBrandName: { contains: query.search, mode: 'insensitive' } } },
              { farmerProfile: { displayName: { contains: query.search, mode: 'insensitive' } } },
            ],
          }
        : {}),
    };

    const matchingUsers = await prisma.user.findMany({
      where: userWhere,
      select: {
        id: true,
        fullName: true,
        email: true,
        userRoles: { select: { role: { select: { code: true } } } },
        partnerProfile: { select: { businessBrandName: true, partnerType: true } },
        farmerProfile: { select: { displayName: true } },
        payoutProfile: {
          select: {
            preferredMethod: true,
            accountHolderName: true,
            bankName: true,
            accountNumber: true,
            ifscCode: true,
            upiId: true,
          },
        },
      },
    });

    const ranked = matchingUsers
      .map((u) => {
        const stats = summaryByUser.get(u.id)!;
        return {
          partnerUserId: u.id,
          displayName:
            u.partnerProfile?.businessBrandName || u.farmerProfile?.displayName || u.fullName || u.email || u.id,
          email: u.email,
          roles: u.userRoles.map((r) => r.role.code),
          unsettledPaise: stats.netPaise,
          earningCount: stats.earningCount,
          hasPayoutProfile: Boolean(u.payoutProfile),
          payoutDestinationSummary: u.payoutProfile ? formatPayoutDestinationSummary(u.payoutProfile) : null,
        };
      })
      .sort((a, b) => b.unsettledPaise - a.unsettledPaise || a.partnerUserId.localeCompare(b.partnerUserId));

    return paginateNumberIdInMemory({
      sortedItems: ranked,
      cursor: query.cursor,
      direction: query.direction,
      page: query.page,
      limit: query.limit,
      extractNumber: (r) => r.unsettledPaise,
      extractId: (r) => r.partnerUserId,
    });
  }

  async getLedgerOverview() {
    const prisma = this.requireDb();
    const [payments, refunds, earnings, payouts] = await Promise.all([
      prisma.payment.findMany({
        orderBy: { createdAt: 'desc' },
        take: 50,
        include: {
          booking: {
            select: {
              id: true,
              bookingCode: true,
              status: true,
              farm: { select: { id: true, name: true } },
            },
          },
        },
      }),
      prisma.refund.findMany({
        orderBy: { createdAt: 'desc' },
        take: 50,
        include: {
          booking: { select: { id: true, bookingCode: true, status: true } },
          payment: { select: { id: true, provider: true, amountPaise: true, status: true } },
        },
      }),
      prisma.partnerEarning.findMany({
        orderBy: { createdAt: 'desc' },
        take: 100,
        include: {
          partnerUser: { select: { id: true, fullName: true, email: true } },
          farm: { select: { id: true, name: true } },
        },
      }),
      prisma.payout.findMany({
        orderBy: { createdAt: 'desc' },
        take: 50,
        include: {
          partnerUser: { select: { id: true, fullName: true, email: true } },
        },
      }),
    ]);

    return { payments, refunds, earnings, payouts };
  }

  async reconcileOfflinePayment(
    actor: AuthenticatedUser,
    paymentId: string,
    dto: ReconcileOfflinePaymentRequest,
    meta: RequestMeta
  ) {
    const prisma = this.requireDb();
    const settled = await prisma.$transaction(async (tx) => {
      const payment = await tx.payment.findUnique({
        where: { id: paymentId },
        include: {
          booking: {
            include: { farm: { select: { farmerUserId: true } } },
          },
        },
      });
      if (!payment) {
        throw new NotFoundException({ code: 'PAYMENT_NOT_FOUND', message: 'Payment record not found' });
      }
      if (payment.provider !== 'OFFLINE') {
        throw new BadRequestException({
          code: 'OFFLINE_PAYMENT_REQUIRED',
          message: 'Manual settlement verification is permitted only for OFFLINE payments',
        });
      }
      if (payment.status === 'CAPTURED' || payment.status === 'REFUNDED') {
        throw new ConflictException({
          code: 'PAYMENT_ALREADY_RECONCILED',
          message: `Offline payment has already been reconciled (${payment.status})`,
        });
      }
      if (payment.amountPaise !== dto.amountPaise || payment.currency !== dto.currency) {
        throw new BadRequestException({
          code: 'OFFLINE_AMOUNT_MISMATCH',
          message: `Reconciled amount (${dto.amountPaise} ${dto.currency}) must match expected booking total (${payment.amountPaise} ${payment.currency})`,
        });
      }
      if (payment.booking.status !== 'PENDING_PAYMENT' && payment.booking.status !== 'ARRIVAL_RESERVED') {
        throw new ConflictException({
          code: 'BOOKING_NOT_PENDING_PAYMENT',
          message: `Cannot manually confirm booking in status ${payment.booking.status}`,
        });
      }
      const visitDateIso = payment.booking.slotDate.toISOString().slice(0, 10);
      if (visitDateIso < todayInIndia()) {
        throw new ConflictException({
          code: 'VISIT_DATE_PASSED',
          message: 'Cannot settle offline payment after the scheduled visit date has passed',
        });
      }

      const txNow = new Date();
      const claimedBooking = await tx.$queryRaw<Array<{ id: string }>>`
        UPDATE "bookings"
        SET
          "status" = 'CONFIRMED'::"BookingStatus",
          "confirmed_at" = COALESCE("confirmed_at", ${txNow}),
          "updated_at" = ${txNow}
        WHERE "id" = ${payment.bookingId}::uuid
          AND "status" IN ('PENDING_PAYMENT'::"BookingStatus", 'ARRIVAL_RESERVED'::"BookingStatus")
        RETURNING "id"
      `;
      if (claimedBooking.length === 0) {
        throw new ConflictException({
          code: 'BOOKING_NOT_PENDING_PAYMENT',
          message: 'Booking was modified concurrently and cannot be settled offline',
        });
      }

      const claimedPayment = await tx.$queryRaw<Array<{ id: string }>>`
        UPDATE "payments"
        SET
          "status" = 'CAPTURED'::"PaymentStatus",
          "provider_payment_id" = ${`off_${dto.receiptReference}`},
          "receipt_reference" = ${dto.receiptReference},
          "received_at" = ${new Date(dto.receivedAt)},
          "reconciled_by_id" = ${actor.userId}::uuid,
          "reconciled_reason" = ${dto.reason},
          "verified_at" = ${txNow},
          "updated_at" = ${txNow}
        WHERE "id" = ${payment.id}::uuid
          AND "status" IN ('CREATED'::"PaymentStatus", 'AUTHORIZED'::"PaymentStatus")
        RETURNING "id"
      `;
      if (claimedPayment.length === 0) {
        throw new ConflictException({
          code: 'PAYMENT_ALREADY_RECONCILED',
          message: 'Offline payment was already settled concurrently',
        });
      }

      const settlement = await this.bookingsService.finalizeConfirmedBookingArtifactsInTx(
        tx,
        payment.bookingId,
        payment.id,
        `off_${dto.receiptReference}`,
        actor
      );

      if (payment.provider === 'OFFLINE' && payment.booking.platformCommissionPaise > 0) {
        await tx.commissionReceivable.upsert({
          where: { bookingId: payment.bookingId },
          update: {},
          create: {
            bookingId: payment.bookingId,
            farmId: payment.booking.farmId,
            partnerUserId: payment.booking.farm.farmerUserId,
            amountPaise: payment.booking.platformCommissionPaise,
            status: 'OUTSTANDING',
          },
        });
      }

      await tx.auditLog.create({
        data: {
          actorUserId: actor.userId,
          actorRole: actor.roles.join(','),
          action: 'OFFLINE_PAYMENT_RECONCILED',
          targetType: 'Payment',
          targetId: payment.id,
          oldState: { status: payment.status, bookingStatus: payment.booking.status },
          newState: {
            status: 'CAPTURED',
            bookingStatus: 'CONFIRMED',
            receiptReference: dto.receiptReference,
            amountPaise: dto.amountPaise,
            receivedAt: dto.receivedAt,
          },
          reason: dto.reason,
          ipAddress: meta.ipAddress ?? null,
        },
      });

      const updatedPayment = await tx.payment.findUniqueOrThrow({ where: { id: payment.id } });
      return {
        payment: updatedPayment,
        booking: settlement.booking,
        qrPass: settlement.qrPass,
      };
    });

    return settled;
  }

  async createManualRefund(
    actor: AuthenticatedUser,
    bookingId: string,
    dto: CreateManualRefundRequest,
    meta: RequestMeta
  ) {
    const prisma = this.requireDb();
    return prisma.$transaction(async (tx) => {
      const booking = await tx.booking.findUnique({
        where: { id: bookingId },
        include: {
          payments: { where: { status: { in: ['CAPTURED', 'REFUNDED'] } }, take: 1 },
          refunds: {
            where: { status: { in: ['REQUESTED', 'APPROVED', 'PROCESSED'] } },
            select: { amountPaise: true },
          },
        },
      });
      if (!booking) {
        throw new NotFoundException({ code: 'BOOKING_NOT_FOUND', message: 'Booking not found' });
      }
      const capturedPayment = booking.payments[0];
      if (!capturedPayment) {
        throw new ConflictException({
          code: 'PAYMENT_NOT_CAPTURED',
          message: 'Cannot request a refund without a captured payment',
        });
      }

      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`payment-refund:${capturedPayment.id}`}))`;
      const freshRefunds = await tx.refund.findMany({
        where: { bookingId, status: { in: ['REQUESTED', 'APPROVED', 'PROCESSED'] } },
        select: { amountPaise: true },
      });
      const committedPaise = freshRefunds.reduce((sum, r) => sum + r.amountPaise, 0);
      if (committedPaise + dto.amountPaise > capturedPayment.amountPaise) {
        throw new BadRequestException({
          code: 'REFUND_EXCEEDS_PAYMENT',
          message: `Requested refund (${dto.amountPaise}) plus existing refunds (${committedPaise}) exceeds captured payment (${capturedPayment.amountPaise})`,
        });
      }

      const refund = await tx.refund.create({
        data: {
          bookingId,
          paymentId: capturedPayment.id,
          amountPaise: dto.amountPaise,
          status: 'REQUESTED',
          reason: dto.reason,
          requestedById: actor.userId,
        },
      });

      await tx.auditLog.create({
        data: {
          actorUserId: actor.userId,
          actorRole: actor.roles.join(','),
          action: 'REFUND_MANUALLY_REQUESTED',
          targetType: 'Refund',
          targetId: refund.id,
          newState: { bookingId, amountPaise: dto.amountPaise, status: 'REQUESTED' },
          reason: dto.reason,
          ipAddress: meta.ipAddress ?? null,
        },
      });

      return refund;
    });
  }

  async processRefund(
    actor: AuthenticatedUser,
    refundId: string,
    dto: ProcessRefundRequest,
    meta: RequestMeta
  ) {
    const prisma = this.requireDb();
    const initial = await prisma.refund.findUnique({
      where: { id: refundId },
      include: {
        booking: { include: { farm: { select: { farmerUserId: true } } } },
        payment: true,
      },
    });
    if (!initial) {
      throw new NotFoundException({ code: 'REFUND_NOT_FOUND', message: 'Refund record not found' });
    }
    if (initial.status !== 'REQUESTED' && initial.status !== 'FAILED') {
      throw new ConflictException({
        code: 'REFUND_ALREADY_FINALIZED',
        message: `Refund is already ${initial.status}`,
      });
    }

    if (dto.decision === 'REJECTED') {
      return prisma.$transaction(async (tx) => {
        const txNow = new Date();
        const claimed = await tx.$queryRaw<Array<{ id: string }>>`
          UPDATE "refunds"
          SET "status" = 'REJECTED'::"RefundStatus", "processed_by_id" = ${actor.userId}::uuid, "processed_at" = ${txNow}, "updated_at" = ${txNow}
          WHERE "id" = ${refundId}::uuid AND "status" IN ('REQUESTED'::"RefundStatus", 'FAILED'::"RefundStatus")
          RETURNING "id"
        `;
        if (claimed.length === 0) {
          throw new ConflictException({
            code: 'REFUND_ALREADY_FINALIZED',
            message: 'Refund was updated concurrently',
          });
        }
        const updated = await tx.refund.findUniqueOrThrow({ where: { id: refundId } });
        await tx.auditLog.create({
          data: {
            actorUserId: actor.userId,
            actorRole: actor.roles.join(','),
            action: 'REFUND_REJECTED',
            targetType: 'Refund',
            targetId: refundId,
            oldState: { status: initial.status },
            newState: { status: 'REJECTED' },
            reason: dto.reason ?? initial.reason,
            ipAddress: meta.ipAddress ?? null,
          },
        });
        return updated;
      });
    }

    const payment = initial.payment;
    if (!payment || (payment.status !== 'CAPTURED' && payment.status !== 'REFUNDED')) {
      throw new ConflictException({
        code: 'PAYMENT_NOT_CAPTURED',
        message: 'Cannot process a refund without an underlying CAPTURED payment',
      });
    }

    const targetAmountPaise = dto.amountPaise ?? initial.amountPaise;
    if (targetAmountPaise > initial.amountPaise) {
      throw new BadRequestException({
        code: 'REFUND_EXCEEDS_REQUESTED_AMOUNT',
        message: `Processed amount (${targetAmountPaise}) cannot exceed requested refund (${initial.amountPaise})`,
      });
    }

    // Validate provider prerequisites BEFORE mutating state to APPROVED
    if (payment.provider === 'SANDBOX' && !isSandboxPaymentsEnabled()) {
      throw new ConflictException({
        code: 'SANDBOX_PAYMENTS_DISABLED',
        message: 'Sandbox refunds cannot be processed when sandbox mode is disabled',
      });
    }
    if (payment.provider === 'OFFLINE' && !dto.manualRefundReference) {
      throw new BadRequestException({
        code: 'MANUAL_REFUND_REFERENCE_REQUIRED',
        message: 'Provide manualRefundReference evidence when recording an offline refund settlement',
      });
    }
    if (payment.provider === 'RAZORPAY' && !payment.providerPaymentId) {
      throw new ConflictException({
        code: 'RAZORPAY_PAYMENT_ID_MISSING',
        message: 'Payment is missing Razorpay providerPaymentId and cannot be refunded via gateway',
      });
    }

    // Step 1: Claim refund cleanly inside DB transaction before external HTTP call
    await prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`payment-refund:${payment.id}`}))`;
      const siblingCommitted = await tx.refund.aggregate({
        where: {
          paymentId: payment.id,
          id: { not: refundId },
          status: { in: ['APPROVED', 'PROCESSED'] },
        },
        _sum: { amountPaise: true },
      });
      const alreadyCommitted = siblingCommitted._sum?.amountPaise ?? 0;
      if (alreadyCommitted + targetAmountPaise > payment.amountPaise) {
        throw new BadRequestException({
          code: 'REFUND_EXCEEDS_PAYMENT',
          message: `Refund (${targetAmountPaise}) plus existing refunds (${alreadyCommitted}) exceeds captured payment (${payment.amountPaise})`,
        });
      }

      const txNow = new Date();
      const claimed = await tx.$queryRaw<Array<{ id: string }>>`
        UPDATE "refunds"
        SET
          "status" = 'APPROVED'::"RefundStatus",
          "amount_paise" = ${targetAmountPaise},
          "processed_by_id" = ${actor.userId}::uuid,
          "failure_reason" = NULL,
          "updated_at" = ${txNow}
        WHERE "id" = ${refundId}::uuid
          AND "status" IN ('REQUESTED'::"RefundStatus", 'FAILED'::"RefundStatus")
        RETURNING "id"
      `;
      if (claimed.length === 0) {
        throw new ConflictException({
          code: 'REFUND_ALREADY_FINALIZED',
          message: 'Refund is already being processed or finalized concurrently',
        });
      }
    });

    // Step 2: Execute external provider call outside transaction
    let gatewayResult: GatewayRefundResult;
    try {
      if (payment.provider === 'SANDBOX') {
        gatewayResult = await this.gatewayRegistry.createSandboxRefund({
          providerPaymentId: payment.providerPaymentId ?? payment.providerOrderId,
          amountPaise: targetAmountPaise,
          refundId,
        });
      } else if (payment.provider === 'OFFLINE') {
        gatewayResult = {
          providerRefundId: `rfnd_off_${dto.manualRefundReference!}`,
          status: 'processed',
          raw: {
            mode: 'OFFLINE_MANUAL',
            manualRefundReference: dto.manualRefundReference,
          },
        };
      } else {
        gatewayResult = await this.gatewayRegistry.createRazorpayRefund({
          providerPaymentId: payment.providerPaymentId!,
          amountPaise: targetAmountPaise,
          refundId,
          reason: dto.reason ?? initial.reason,
        });
      }
    } catch (error) {
      const failureMsg = error instanceof Error ? error.message : 'Provider refund request failed';
      await prisma.$transaction(async (tx) => {
        await tx.refund.update({
          where: { id: refundId },
          data: {
            status: 'FAILED',
            providerStatus: 'failed',
            failureReason: failureMsg,
          },
        });
        await tx.auditLog.create({
          data: {
            actorUserId: actor.userId,
            actorRole: actor.roles.join(','),
            action: 'REFUND_PROVIDER_FAILED',
            targetType: 'Refund',
            targetId: refundId,
            oldState: { status: initial.status },
            newState: { status: 'FAILED', failureReason: failureMsg },
            reason: dto.reason ?? initial.reason,
            ipAddress: meta.ipAddress ?? null,
          },
        });
      });
      throw error;
    }

    // Step 3: Persist provider outcome atomically
    return this.bookingsService.applyRefundGatewayOutcome(refundId, {
      gatewayResult,
      actor,
      manualRefundReference: dto.manualRefundReference,
      reason: dto.reason ?? initial.reason,
      ipAddress: meta.ipAddress,
    });
  }

  async syncRefundStatus(actor: AuthenticatedUser, refundId: string, meta: RequestMeta) {
    const prisma = this.requireDb();
    const refund = await prisma.refund.findUnique({
      where: { id: refundId },
      include: { payment: true },
    });
    if (!refund) {
      throw new NotFoundException({ code: 'REFUND_NOT_FOUND', message: 'Refund not found' });
    }
    if (refund.payment?.provider !== 'RAZORPAY' || !refund.providerRefundId) {
      throw new BadRequestException({
        code: 'REFUND_SYNC_NOT_APPLICABLE',
        message: 'Only Razorpay refunds with a providerRefundId can be synced',
      });
    }
    const statusResult = await this.gatewayRegistry.fetchRazorpayRefund(refund.providerRefundId);
    return this.bookingsService.applyRefundGatewayOutcome(refundId, {
      gatewayResult: statusResult,
      actor,
      reason: 'Synced refund status from Razorpay API',
      ipAddress: meta.ipAddress,
    });
  }

  async createPayout(actor: AuthenticatedUser, dto: CreatePayoutRequest, meta: RequestMeta) {
    const prisma = this.requireDb();

    return prisma.$transaction(async (tx) => {
      // Serialize concurrent payout creation per recipient partner
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`payout:${dto.partnerUserId}`}))`;

      const partnerUser = await tx.user.findUnique({
        where: { id: dto.partnerUserId },
        include: { userRoles: { include: { role: true } }, payoutProfile: true },
      });
      if (!partnerUser) {
        throw new NotFoundException({ code: 'USER_NOT_FOUND', message: 'Partner user not found' });
      }
      const roles = partnerUser.userRoles.map((ur) => ur.role.code);
      if (
        !roles.some(
          (r) => r === 'FARMER' || r === 'FRANCHISE_PARTNER' || r === 'INDEPENDENT_PARTNER'
        )
      ) {
        throw new BadRequestException({
          code: 'INELIGIBLE_PAYOUT_RECIPIENT',
          message: 'Payouts can only be issued to FARMER, FRANCHISE_PARTNER, or INDEPENDENT_PARTNER accounts',
        });
      }

      const unsettled = await tx.partnerEarning.findMany({
        where: { partnerUserId: dto.partnerUserId, payoutId: null },
      });
      if (unsettled.length === 0) {
        throw new BadRequestException({
          code: 'NO_UNSETTLED_EARNINGS',
          message: 'Partner has no unsettled earnings ready for payout',
        });
      }

      const netPaise = unsettled.reduce(
        (sum, row) =>
          row.entryType === 'BOOKING_CREDIT' ? sum + row.amountPaise : sum - row.amountPaise,
        0
      );
      if (netPaise <= 0) {
        throw new BadRequestException({
          code: 'NON_POSITIVE_PAYOUT_BALANCE',
          message: `Unsettled net balance (${netPaise} paise) must be positive to issue a payout`,
        });
      }

      const payout = await tx.payout.create({
        data: {
          partnerUserId: dto.partnerUserId,
          grossAmountPaise: netPaise,
          deductionPaise: 0,
          amountPaise: netPaise,
          status: 'PENDING',
          referenceNote: dto.referenceNote ?? null,
          payoutDestinationSummary: partnerUser.payoutProfile
            ? formatPayoutDestinationSummary(partnerUser.payoutProfile)
            : null,
        },
      });

      const earningIds = unsettled.map((u) => u.id);
      const claimed = await tx.partnerEarning.updateMany({
        where: { id: { in: earningIds }, payoutId: null },
        data: { payoutId: payout.id },
      });
      if (claimed.count !== earningIds.length) {
        throw new ConflictException({
          code: 'EARNINGS_CONCURRENTLY_CLAIMED',
          message: 'Unsettled earnings were concurrently claimed by another payout',
        });
      }

      await tx.auditLog.create({
        data: {
          actorUserId: actor.userId,
          actorRole: actor.roles.join(','),
          action: 'PAYOUT_CREATED',
          targetType: 'Payout',
          targetId: payout.id,
          newState: {
            partnerUserId: dto.partnerUserId,
            amountPaise: netPaise,
            earningCount: unsettled.length,
          },
          reason: dto.referenceNote ?? 'Partner payout batch created',
          ipAddress: meta.ipAddress ?? null,
        },
      });

      return payout;
    });
  }

  async updatePayoutStatus(
    actor: AuthenticatedUser,
    payoutId: string,
    dto: UpdatePayoutStatusRequest,
    meta: RequestMeta
  ) {
    const prisma = this.requireDb();
    if (dto.status === 'PAID' && dto.settlementMethod === 'TEST_SANDBOX' && !isSandboxPaymentsEnabled()) {
      throw new BadRequestException({
        code: 'TEST_SETTLEMENT_FORBIDDEN',
        message: 'TEST_SANDBOX settlement method cannot be used when sandbox payments are disabled',
      });
    }

    return prisma.$transaction(async (tx) => {
      const payout = await tx.payout.findUnique({ where: { id: payoutId } });
      if (!payout) {
        throw new NotFoundException({ code: 'PAYOUT_NOT_FOUND', message: 'Payout not found' });
      }

      const allowedNext = ALLOWED_PAYOUT_TRANSITIONS[payout.status] ?? [];
      if (!allowedNext.includes(dto.status)) {
        throw new ConflictException({
          code: 'INVALID_PAYOUT_TRANSITION',
          message: `Payout cannot transition from ${payout.status} to ${dto.status} (${allowedNext.join(', ') || 'terminal'})`,
        });
      }

      const uniqueOffsetIds = Array.from(new Set(dto.offsetReceivableIds ?? []));
      const hasDeductionInput = dto.deductionPaise !== undefined || uniqueOffsetIds.length > 0;
      if (hasDeductionInput && dto.status !== 'APPROVED' && dto.status !== 'PAID') {
        throw new BadRequestException({
          code: 'INVALID_DEDUCTION_STATE',
          message: 'Deductions and commission offsets can only be applied when approving or settling a payout',
        });
      }
      if (uniqueOffsetIds.length > 0 && dto.status !== 'PAID') {
        throw new BadRequestException({
          code: 'OFFSET_REQUIRES_PAID',
          message: 'Pay-on-Arrival commission receivables can only be offset when recording a PAID settlement',
        });
      }

      const now = new Date();
      let offsetPaise = 0;
      let offsetCount = 0;
      if (uniqueOffsetIds.length > 0) {
        const receivables = await tx.commissionReceivable.findMany({
          where: {
            id: { in: uniqueOffsetIds },
            partnerUserId: payout.partnerUserId,
            status: 'OUTSTANDING',
          },
        });
        if (receivables.length !== uniqueOffsetIds.length) {
          throw new ConflictException({
            code: 'RECEIVABLE_NOT_OUTSTANDING',
            message: 'One or more selected commission receivables are not outstanding for this partner',
          });
        }
        offsetPaise = receivables.reduce((sum, row) => sum + row.amountPaise, 0);
        offsetCount = receivables.length;
        const settledReceivables = await tx.commissionReceivable.updateMany({
          where: {
            id: { in: uniqueOffsetIds },
            partnerUserId: payout.partnerUserId,
            status: 'OUTSTANDING',
          },
          data: {
            status: 'SETTLED',
            settledAt: now,
            settledById: actor.userId,
            settlementReference: `PAYOUT_OFFSET:${payout.id.slice(0, 8)}:${dto.settlementReference ?? 'SETTLED'}`,
          },
        });
        if (settledReceivables.count !== uniqueOffsetIds.length) {
          throw new ConflictException({
            code: 'RECEIVABLE_CONCURRENT_SETTLEMENT',
            message: 'Commission receivables changed concurrently; please refresh and retry',
          });
        }
      }

      const baseGrossPaise = payout.grossAmountPaise ?? payout.amountPaise;
      const nextManualDeduction =
        dto.deductionPaise !== undefined
          ? payout.status === 'APPROVED' && dto.status === 'PAID'
            ? payout.deductionPaise + dto.deductionPaise
            : payout.settledReceivableCount === 0
              ? dto.deductionPaise
              : payout.deductionPaise + dto.deductionPaise
          : payout.deductionPaise;
      const totalDeductionPaise = nextManualDeduction + offsetPaise;
      const netAmountPaise = baseGrossPaise - totalDeductionPaise;
      if (netAmountPaise < 0) {
        throw new BadRequestException({
          code: 'DEDUCTION_EXCEEDS_PAYOUT',
          message: `Total deductions (${totalDeductionPaise} paise) cannot exceed gross payout (${baseGrossPaise} paise)`,
        });
      }

      const nextDeductionReason = dto.deductionReason
        ? payout.deductionReason && dto.status === 'PAID' && payout.deductionPaise > 0
          ? `${payout.deductionReason}; ${dto.deductionReason}`
          : dto.deductionReason
        : payout.deductionReason;

      const claimed = await tx.payout.updateMany({
        where: { id: payoutId, status: payout.status },
        data: {
          status: dto.status,
          grossAmountPaise: baseGrossPaise,
          deductionPaise: totalDeductionPaise,
          deductionReason: nextDeductionReason,
          settledReceivableCount: payout.settledReceivableCount + offsetCount,
          amountPaise: netAmountPaise,
          referenceNote: dto.referenceNote ?? payout.referenceNote,
          approvedById: dto.status === 'APPROVED' ? actor.userId : payout.approvedById,
          paidById: dto.status === 'PAID' ? actor.userId : payout.paidById,
          paidAt: dto.status === 'PAID' ? now : payout.paidAt,
          settlementMethod: dto.status === 'PAID' ? dto.settlementMethod ?? null : payout.settlementMethod,
          settlementReference:
            dto.status === 'PAID' ? dto.settlementReference ?? null : payout.settlementReference,
        },
      });
      if (claimed.count !== 1) {
        throw new ConflictException({
          code: 'PAYOUT_CONCURRENT_MODIFICATION',
          message: 'Payout status changed concurrently; please refresh and retry',
        });
      }

      if (dto.status === 'FAILED') {
        await tx.partnerEarning.updateMany({
          where: { payoutId },
          data: { payoutId: null },
        });
      }

      const updated = await tx.payout.findUniqueOrThrow({ where: { id: payoutId } });
      await tx.auditLog.create({
        data: {
          actorUserId: actor.userId,
          actorRole: actor.roles.join(','),
          action: `PAYOUT_${dto.status}`,
          targetType: 'Payout',
          targetId: payoutId,
          oldState: {
            status: payout.status,
            amountPaise: payout.amountPaise,
            deductionPaise: payout.deductionPaise,
          },
          newState: {
            status: dto.status,
            grossAmountPaise: updated.grossAmountPaise,
            deductionPaise: updated.deductionPaise,
            deductionReason: updated.deductionReason,
            settledReceivableCount: updated.settledReceivableCount,
            amountPaise: updated.amountPaise,
            settlementMethod: updated.settlementMethod,
            settlementReference: updated.settlementReference,
          },
          reason:
            dto.deductionReason ??
            dto.referenceNote ??
            dto.settlementReference ??
            `Payout transitioned to ${dto.status}`,
          ipAddress: meta.ipAddress ?? null,
        },
      });

      return updated;
    });
  }

  private toOwnerPayoutProfileView(
    profile: {
      id: string;
      preferredMethod: string;
      accountHolderName: string;
      bankName: string | null;
      accountNumber: string | null;
      ifscCode: string | null;
      upiId: string | null;
      panNumber: string | null;
      updatedAt: Date;
    } | null,
    includeSensitive = false
  ) {
    if (!profile) {
      return {
        configured: false,
        destinationSummary: null,
        profile: null,
      };
    }
    return {
      configured: true,
      destinationSummary: formatPayoutDestinationSummary(profile),
      profile: {
        id: profile.id,
        preferredMethod: profile.preferredMethod,
        accountHolderName: profile.accountHolderName,
        bankName: profile.bankName,
        accountNumber: includeSensitive ? profile.accountNumber : null,
        accountNumberMasked: maskAccountNumber(profile.accountNumber),
        ifscCode: profile.ifscCode,
        upiId: profile.upiId,
        panNumber: includeSensitive ? profile.panNumber : null,
        panMasked: profile.panNumber ? `•••••${profile.panNumber.slice(-4)}` : null,
        updatedAt: profile.updatedAt,
      },
    };
  }

  async getOwnerPayoutProfile(actor: AuthenticatedUser) {
    const prisma = this.requireDb();
    const profile = await prisma.userPayoutProfile.findUnique({
      where: { userId: actor.userId },
    });
    return this.toOwnerPayoutProfileView(profile, true);
  }

  async upsertOwnerPayoutProfile(
    actor: AuthenticatedUser,
    dto: UpsertUserPayoutProfileRequest,
    meta: RequestMeta
  ) {
    const prisma = this.requireDb();
    if (
      !actor.roles.some(
        (r) => r === 'FARMER' || r === 'FRANCHISE_PARTNER' || r === 'INDEPENDENT_PARTNER'
      )
    ) {
      throw new BadRequestException({
        code: 'INELIGIBLE_PAYOUT_RECIPIENT',
        message: 'Only farmer and partner accounts can manage host payout details',
      });
    }

    return prisma.$transaction(async (tx) => {
      const existing = await tx.userPayoutProfile.findUnique({
        where: { userId: actor.userId },
      });
      const updated = await tx.userPayoutProfile.upsert({
        where: { userId: actor.userId },
        update: {
          preferredMethod: dto.preferredMethod,
          accountHolderName: dto.accountHolderName,
          bankName: dto.bankName ?? null,
          accountNumber: dto.accountNumber ?? null,
          ifscCode: dto.ifscCode ?? null,
          upiId: dto.upiId ?? null,
          panNumber: dto.panNumber ?? null,
        },
        create: {
          userId: actor.userId,
          preferredMethod: dto.preferredMethod,
          accountHolderName: dto.accountHolderName,
          bankName: dto.bankName ?? null,
          accountNumber: dto.accountNumber ?? null,
          ifscCode: dto.ifscCode ?? null,
          upiId: dto.upiId ?? null,
          panNumber: dto.panNumber ?? null,
        },
      });

      await tx.auditLog.create({
        data: {
          actorUserId: actor.userId,
          actorRole: actor.roles.join(','),
          action: 'PAYOUT_PROFILE_UPDATED',
          targetType: 'UserPayoutProfile',
          targetId: updated.id,
          oldState: existing
            ? {
                preferredMethod: existing.preferredMethod,
                destinationSummary: formatPayoutDestinationSummary(existing),
                hasPan: Boolean(existing.panNumber),
              }
            : JsonNull,
          newState: {
            preferredMethod: updated.preferredMethod,
            destinationSummary: formatPayoutDestinationSummary(updated),
            hasPan: Boolean(updated.panNumber),
          },
          reason: 'Host updated payout bank/UPI profile',
          ipAddress: meta.ipAddress ?? null,
        },
      });

      return this.toOwnerPayoutProfileView(updated);
    });
  }

  async requestOwnerPayout(
    actor: AuthenticatedUser,
    dto: RequestOwnerPayoutRequest,
    meta: RequestMeta
  ) {
    const prisma = this.requireDb();
    return prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`payout-claim:${actor.userId}`}))`;

      const user = await tx.user.findUnique({
        where: { id: actor.userId },
        include: {
          userRoles: { include: { role: true } },
          payoutProfile: true,
        },
      });
      if (!user) {
        throw new NotFoundException({ code: 'USER_NOT_FOUND', message: 'User account not found' });
      }
      const roles = user.userRoles.map((ur) => ur.role.code);
      if (
        !roles.some(
          (r) => r === 'FARMER' || r === 'FRANCHISE_PARTNER' || r === 'INDEPENDENT_PARTNER'
        )
      ) {
        throw new BadRequestException({
          code: 'INELIGIBLE_PAYOUT_RECIPIENT',
          message: 'Only farmer and partner accounts can request payouts',
        });
      }
      if (!user.payoutProfile) {
        throw new BadRequestException({
          code: 'PAYOUT_DETAILS_REQUIRED',
          message: 'Save your bank account or UPI payout details in your Profile before requesting a payout',
        });
      }

      const openPayout = await tx.payout.findFirst({
        where: {
          partnerUserId: actor.userId,
          status: { in: ['PENDING', 'APPROVED', 'HELD'] },
        },
        select: { id: true, status: true, amountPaise: true },
      });
      if (openPayout) {
        throw new ConflictException({
          code: 'OPEN_PAYOUT_REQUEST_EXISTS',
          message: `You already have an open payout batch (${openPayout.status}) awaiting completion`,
          details: openPayout,
        });
      }

      const unsettled = await tx.partnerEarning.findMany({
        where: { partnerUserId: actor.userId, payoutId: null },
      });
      if (unsettled.length === 0) {
        throw new BadRequestException({
          code: 'NO_AVAILABLE_PAYOUT_BALANCE',
          message: 'No completed online visit earnings are currently unlocked for payout',
        });
      }

      const netPaise = unsettled.reduce(
        (sum, row) =>
          row.entryType === 'BOOKING_CREDIT' ? sum + row.amountPaise : sum - row.amountPaise,
        0
      );
      if (netPaise <= 0) {
        throw new BadRequestException({
          code: 'NO_AVAILABLE_PAYOUT_BALANCE',
          message: `Available unlocked payout balance (${netPaise} paise) must be positive`,
        });
      }

      const destinationSummary = formatPayoutDestinationSummary(user.payoutProfile);
      const payout = await tx.payout.create({
        data: {
          partnerUserId: actor.userId,
          requestedByUserId: actor.userId,
          grossAmountPaise: netPaise,
          deductionPaise: 0,
          amountPaise: netPaise,
          status: 'PENDING',
          referenceNote: dto.referenceNote ?? 'Host payout request',
          payoutDestinationSummary: destinationSummary,
        },
      });

      const earningIds = unsettled.map((u) => u.id);
      const claimed = await tx.partnerEarning.updateMany({
        where: { id: { in: earningIds }, payoutId: null },
        data: { payoutId: payout.id },
      });
      if (claimed.count !== earningIds.length) {
        throw new ConflictException({
          code: 'EARNINGS_CONCURRENTLY_CLAIMED',
          message: 'Unsettled earnings were concurrently claimed by another payout',
        });
      }

      await tx.auditLog.create({
        data: {
          actorUserId: actor.userId,
          actorRole: actor.roles.join(','),
          action: 'PAYOUT_REQUESTED_BY_OWNER',
          targetType: 'Payout',
          targetId: payout.id,
          newState: {
            partnerUserId: actor.userId,
            grossAmountPaise: netPaise,
            amountPaise: netPaise,
            earningCount: unsettled.length,
            payoutDestinationSummary: destinationSummary,
          },
          reason: dto.referenceNote ?? 'Host requested payout of unlocked earnings',
          ipAddress: meta.ipAddress ?? null,
        },
      });

      return { payout, earningCount: unsettled.length };
    });
  }

  private async buildUserFinanceSnapshot(
    userId: string,
    filters: {
      fromDate?: string;
      toDate?: string;
      farmId?: string;
      partnerType?: 'FRANCHISE' | 'INDEPENDENT';
      cursor?: string;
      direction?: 'next' | 'prev';
      page?: number;
      limit?: number;
    }
  ) {
    const prisma = this.requireDb();
    const farms = await prisma.farm.findMany({
      where: {
        farmerUserId: userId,
        ...(filters.partnerType ? { partnerType: filters.partnerType } : {}),
      },
      orderBy: { name: 'asc' },
      select: {
        id: true,
        name: true,
        partnerType: true,
        status: true,
        district: { select: { nameEn: true } },
      },
    });

    const slotDateFilter: Prisma.DateTimeFilter = {};
    if (filters.fromDate) {
      slotDateFilter.gte = new Date(`${filters.fromDate}T00:00:00.000Z`);
    }
    if (filters.toDate) {
      slotDateFilter.lte = new Date(`${filters.toDate}T00:00:00.000Z`);
    }

    const scopedBookingWhere: Prisma.BookingWhereInput = {
      farm: {
        farmerUserId: userId,
        ...(filters.partnerType ? { partnerType: filters.partnerType } : {}),
      },
      ...(filters.farmId ? { farmId: filters.farmId } : {}),
      ...(filters.fromDate || filters.toDate ? { slotDate: slotDateFilter } : {}),
    };

    const [
      unsettledGrouped,
      pendingOnlineHoldAgg,
      openPayoutAgg,
      paidPayoutAgg,
      outstandingReceivablesAgg,
      scopedCommittedBookings,
      recentPayouts,
      outstandingReceivables,
      bookingsPage,
    ] = await Promise.all([
      prisma.partnerEarning.groupBy({
        by: ['entryType'],
        where: { partnerUserId: userId, payoutId: null },
        _sum: { amountPaise: true },
        _count: { _all: true },
      }),
      prisma.booking.aggregate({
        where: {
          farm: { farmerUserId: userId },
          status: { in: ['CONFIRMED', 'CHECKED_IN'] },
          payments: { some: { status: 'CAPTURED', provider: { not: 'OFFLINE' } } },
        },
        _sum: { farmerNetPaise: true, subtotalPaise: true },
        _count: { id: true },
      }),
      prisma.payout.aggregate({
        where: {
          partnerUserId: userId,
          status: { in: ['PENDING', 'APPROVED', 'HELD'] },
        },
        _sum: { amountPaise: true, grossAmountPaise: true },
        _count: { id: true },
      }),
      prisma.payout.aggregate({
        where: {
          partnerUserId: userId,
          status: 'PAID',
        },
        _sum: { amountPaise: true, deductionPaise: true },
        _count: { id: true },
      }),
      prisma.commissionReceivable.aggregate({
        where: {
          partnerUserId: userId,
          status: 'OUTSTANDING',
        },
        _sum: { amountPaise: true },
        _count: { id: true },
      }),
      prisma.booking.findMany({
        where: {
          ...scopedBookingWhere,
          status: { in: ['CONFIRMED', 'CHECKED_IN', 'COMPLETED'] },
        },
        select: {
          status: true,
          subtotalPaise: true,
          platformCommissionPaise: true,
          payoutTaxPaise: true,
          farmerNetPaise: true,
          payments: {
            select: { provider: true, status: true },
            orderBy: { createdAt: 'desc' },
            take: 1,
          },
        },
      }),
      prisma.payout.findMany({
        where: { partnerUserId: userId },
        orderBy: { createdAt: 'desc' },
        take: 25,
      }),
      prisma.commissionReceivable.findMany({
        where: { partnerUserId: userId, status: 'OUTSTANDING' },
        orderBy: { createdAt: 'desc' },
        take: 50,
        include: {
          booking: { select: { bookingCode: true, slotDate: true } },
          farm: { select: { name: true } },
        },
      }),
      paginateDateIdKeyset({
        cursor: filters.cursor,
        direction: filters.direction,
        page: filters.page,
        limit: filters.limit ?? 20,
        sortOrder: 'desc',
        field: 'createdAt',
        baseWhere: {
          ...scopedBookingWhere,
          status: { in: ['CONFIRMED', 'CHECKED_IN', 'COMPLETED', 'CANCELLED'] },
        } as Record<string, unknown>,
        findMany: ({ where: w, orderBy, take, skip }) =>
          prisma.booking.findMany({
            where: w as Prisma.BookingWhereInput,
            orderBy: orderBy as Prisma.BookingOrderByWithRelationInput[],
            take,
            skip,
            select: {
              id: true,
              bookingCode: true,
              slotDate: true,
              guestCount: true,
              status: true,
              subtotalPaise: true,
              commissionBpsSnapshot: true,
              platformCommissionPaise: true,
              payoutTaxBps: true,
              payoutTaxPaise: true,
              farmerNetPaise: true,
              totalPayablePaise: true,
              createdAt: true,
              farm: { select: { id: true, name: true, partnerType: true } },
              experience: { select: { id: true, titleEn: true } },
              slot: { select: { startTime: true, endTime: true } },
              payments: {
                select: { provider: true, status: true, verifiedAt: true, receivedAt: true },
                orderBy: { createdAt: 'desc' },
                take: 1,
              },
              earnings: {
                select: { id: true, entryType: true, amountPaise: true, payoutId: true },
              },
              commissionReceivable: {
                select: { id: true, status: true, amountPaise: true },
              },
            },
          }),
        findFirst: ({ where: w }) =>
          prisma.booking.findFirst({ where: w as Prisma.BookingWhereInput, select: { id: true } }),
        count: ({ where: w }) => prisma.booking.count({ where: w as Prisma.BookingWhereInput }),
      }),
    ]);

    let rawUnsettledNetPaise = 0;
    let unlockedEarningCount = 0;
    for (const row of unsettledGrouped) {
      const sum = row._sum.amountPaise ?? 0;
      rawUnsettledNetPaise += row.entryType === 'BOOKING_CREDIT' ? sum : -sum;
      unlockedEarningCount += row._count._all;
    }

    const walletSummary = {
      availableForPayoutPaise: Math.max(0, rawUnsettledNetPaise),
      rawUnsettledNetPaise,
      unlockedEarningCount,
      pendingVisitHoldPaise: pendingOnlineHoldAgg._sum?.farmerNetPaise ?? 0,
      pendingVisitHoldGrossPaise: pendingOnlineHoldAgg._sum?.subtotalPaise ?? 0,
      pendingVisitHoldCount: pendingOnlineHoldAgg._count?.id ?? 0,
      inProgressPayoutPaise: openPayoutAgg._sum?.amountPaise ?? 0,
      inProgressPayoutCount: openPayoutAgg._count?.id ?? 0,
      lifetimePaidPaise: paidPayoutAgg._sum?.amountPaise ?? 0,
      lifetimePaidCount: paidPayoutAgg._count?.id ?? 0,
      lifetimeDeductionPaise: paidPayoutAgg._sum?.deductionPaise ?? 0,
      outstandingCommissionReceivablePaise: outstandingReceivablesAgg._sum?.amountPaise ?? 0,
      outstandingCommissionReceivableCount: outstandingReceivablesAgg._count?.id ?? 0,
    };

    const timeframeSummary = {
      totalBookingCount: scopedCommittedBookings.length,
      completedVisitCount: 0,
      upcomingVisitCount: 0,
      grossBookingPaise: 0,
      onlineGrossPaise: 0,
      onlineCommissionPaise: 0,
      onlineTaxPaise: 0,
      onlineNetEarningsPaise: 0,
      onlineUnlockedNetPaise: 0,
      onlinePendingHoldNetPaise: 0,
      payOnArrivalCollectedPaise: 0,
      payOnArrivalPendingPaise: 0,
      payOnArrivalCommissionPaise: 0,
    };

    for (const row of scopedCommittedBookings) {
      const latestPayment = row.payments[0];
      const isOffline = latestPayment?.provider === 'OFFLINE';
      timeframeSummary.grossBookingPaise += row.subtotalPaise;
      if (row.status === 'COMPLETED') timeframeSummary.completedVisitCount += 1;
      else timeframeSummary.upcomingVisitCount += 1;

      if (isOffline) {
        if (latestPayment?.status === 'CAPTURED') {
          timeframeSummary.payOnArrivalCollectedPaise += row.subtotalPaise;
        } else {
          timeframeSummary.payOnArrivalPendingPaise += row.subtotalPaise;
        }
        timeframeSummary.payOnArrivalCommissionPaise += row.platformCommissionPaise;
      } else {
        timeframeSummary.onlineGrossPaise += row.subtotalPaise;
        timeframeSummary.onlineCommissionPaise += row.platformCommissionPaise;
        timeframeSummary.onlineTaxPaise += row.payoutTaxPaise;
        timeframeSummary.onlineNetEarningsPaise += row.farmerNetPaise;
        if (row.status === 'COMPLETED') {
          timeframeSummary.onlineUnlockedNetPaise += row.farmerNetPaise;
        } else {
          timeframeSummary.onlinePendingHoldNetPaise += row.farmerNetPaise;
        }
      }
    }

    const mappedBookings = {
      ...bookingsPage,
      items: bookingsPage.items.map((row) => {
        const latestPayment = row.payments[0] ?? null;
        const isOffline = latestPayment?.provider === 'OFFLINE';
        const creditEarning = row.earnings.find((e) => e.entryType === 'BOOKING_CREDIT');
        let payoutUnlockState:
          | 'DIRECT_AT_GATE'
          | 'CANCELLED'
          | 'INCLUDED_IN_PAYOUT'
          | 'UNLOCKED_FOR_PAYOUT'
          | 'LOCKED_UNTIL_CHECKOUT' = 'LOCKED_UNTIL_CHECKOUT';
        if (isOffline) {
          payoutUnlockState = 'DIRECT_AT_GATE';
        } else if (row.status === 'CANCELLED') {
          payoutUnlockState = 'CANCELLED';
        } else if (creditEarning?.payoutId) {
          payoutUnlockState = 'INCLUDED_IN_PAYOUT';
        } else if (row.status === 'COMPLETED' && creditEarning) {
          payoutUnlockState = 'UNLOCKED_FOR_PAYOUT';
        }

        return {
          id: row.id,
          bookingCode: row.bookingCode,
          slotDate: row.slotDate,
          guestCount: row.guestCount,
          status: row.status,
          subtotalPaise: row.subtotalPaise,
          commissionBps: row.commissionBpsSnapshot,
          platformCommissionPaise: row.platformCommissionPaise,
          payoutTaxBps: row.payoutTaxBps,
          payoutTaxPaise: row.payoutTaxPaise,
          farmerNetPaise: row.farmerNetPaise,
          totalPayablePaise: row.totalPayablePaise,
          createdAt: row.createdAt,
          farm: row.farm,
          experience: row.experience,
          slot: row.slot,
          paymentProvider: latestPayment?.provider ?? null,
          paymentStatus: latestPayment?.status ?? null,
          paidAt: latestPayment?.verifiedAt ?? latestPayment?.receivedAt ?? null,
          commissionReceivable: row.commissionReceivable,
          payoutUnlockState,
        };
      }),
    };

    return {
      farms,
      walletSummary,
      timeframeSummary,
      bookingsPage: mappedBookings,
      payouts: recentPayouts,
      outstandingReceivables,
    };
  }

  async getOwnerRevenueDashboard(actor: AuthenticatedUser, query: OwnerRevenueQuery) {
    const prisma = this.requireDb();
    if (query.farmId) {
      const farm = await prisma.farm.findUnique({
        where: { id: query.farmId },
        select: { id: true, farmerUserId: true },
      });
      if (!farm || farm.farmerUserId !== actor.userId) {
        throw new NotFoundException({ code: 'FARM_NOT_FOUND', message: 'Farm not found for your account' });
      }
    }

    const [profile, snapshot] = await Promise.all([
      prisma.userPayoutProfile.findUnique({ where: { userId: actor.userId } }),
      this.buildUserFinanceSnapshot(actor.userId, query),
    ]);

    return {
      payoutProfile: {
        configured: Boolean(profile),
        preferredMethod: profile?.preferredMethod ?? null,
        destinationSummary: profile ? formatPayoutDestinationSummary(profile) : null,
      },
      ...snapshot,
    };
  }

  async getAdminPartnerFinanceDetails(
    partnerUserId: string,
    query: AdminPartnerFinanceDetailQuery,
    actor?: AuthenticatedUser
  ) {
    const prisma = this.requireDb();
    const user = await prisma.user.findUnique({
      where: { id: partnerUserId },
      select: {
        id: true,
        fullName: true,
        email: true,
        phone: true,
        status: true,
        userRoles: { select: { role: { select: { code: true } } } },
        partnerProfile: {
          select: {
            partnerType: true,
            businessBrandName: true,
          },
        },
        farmerProfile: { select: { displayName: true } },
        payoutProfile: true,
      },
    });
    if (!user) {
      throw new NotFoundException({ code: 'USER_NOT_FOUND', message: 'Partner user not found' });
    }
    const roles = user.userRoles.map((r) => r.role.code);
    if (
      !roles.some(
        (r) => r === 'FARMER' || r === 'FRANCHISE_PARTNER' || r === 'INDEPENDENT_PARTNER'
      )
    ) {
      throw new BadRequestException({
        code: 'INELIGIBLE_PAYOUT_RECIPIENT',
        message: 'Finance details are only available for FARMER, FRANCHISE_PARTNER, or INDEPENDENT_PARTNER accounts',
      });
    }

    const [override, commercialConfig, snapshot] = await Promise.all([
      prisma.partnerCommercialOverride.findUnique({
        where: { partnerUserId },
      }),
      prisma.platformCommercialConfig.findUnique({ where: { id: 'default' } }),
      this.buildUserFinanceSnapshot(partnerUserId, query),
    ]);

    return {
      recipient: {
        userId: user.id,
        fullName: user.fullName,
        email: user.email,
        phone: user.phone,
        status: user.status,
        roles,
        displayName:
          user.partnerProfile?.businessBrandName ||
          user.farmerProfile?.displayName ||
          user.fullName ||
          user.email ||
          user.id,
        partnerProfile: user.partnerProfile,
        farmerProfile: user.farmerProfile,
      },
      commercialTerms: {
        effectiveCommissionBps: override?.commissionBps ?? commercialConfig?.defaultCommissionBps ?? 0,
        effectivePlatformFeePaise:
          override?.platformFeePaise ?? commercialConfig?.defaultPlatformFeePaise ?? 0,
        effectivePayoutTaxBps: commercialConfig?.defaultPayoutTaxBps ?? 0,
        hasOverride: Boolean(override),
      },
      payoutProfile: this.toOwnerPayoutProfileView(
        user.payoutProfile,
        Boolean(actor?.permissions.includes('finance.payout'))
      ),
      ...snapshot,
    };
  }

  private buildAdminPlatformRevenueWhere(
    query: AdminPlatformRevenueQuery
  ): Prisma.BookingWhereInput {
    const farmFilter: Prisma.FarmWhereInput = {};
    if (query.districtId) farmFilter.districtId = query.districtId;
    if (query.partnerType) farmFilter.partnerType = query.partnerType;

    const where: Prisma.BookingWhereInput = {};
    if (Object.keys(farmFilter).length > 0) {
      where.farm = farmFilter;
    }

    if (query.fromDate || query.toDate) {
      if (query.dateField === 'VISIT_DATE') {
        const slotDateFilter: Prisma.DateTimeFilter = {};
        if (query.fromDate) slotDateFilter.gte = new Date(`${query.fromDate}T00:00:00.000Z`);
        if (query.toDate) slotDateFilter.lte = new Date(`${query.toDate}T00:00:00.000Z`);
        where.slotDate = slotDateFilter;
      } else {
        const createdAtFilter: Prisma.DateTimeFilter = {};
        if (query.fromDate) createdAtFilter.gte = new Date(`${query.fromDate}T00:00:00.000+05:30`);
        if (query.toDate) createdAtFilter.lte = new Date(`${query.toDate}T23:59:59.999+05:30`);
        where.createdAt = createdAtFilter;
      }
    }

    if (query.provider) {
      where.payments = { some: { provider: query.provider } };
    }

    if (query.search) {
      where.OR = [
        { bookingCode: { contains: query.search, mode: 'insensitive' } },
        { farm: { name: { contains: query.search, mode: 'insensitive' } } },
        { farm: { farmerUser: { fullName: { contains: query.search, mode: 'insensitive' } } } },
        {
          farm: {
            farmerUser: {
              partnerProfile: { businessBrandName: { contains: query.search, mode: 'insensitive' } },
            },
          },
        },
        {
          farm: {
            farmerUser: {
              farmerProfile: { displayName: { contains: query.search, mode: 'insensitive' } },
            },
          },
        },
      ];
    }

    return where;
  }

  private resolveHostDisplayName(farmerUser: {
    id: string;
    fullName: string | null;
    partnerProfile: { businessBrandName: string; partnerType: string } | null;
    farmerProfile: { displayName: string } | null;
  }): string {
    return (
      farmerUser.partnerProfile?.businessBrandName ||
      farmerUser.farmerProfile?.displayName ||
      farmerUser.fullName ||
      farmerUser.id.slice(0, 8)
    );
  }

  async getAdminPlatformRevenue(query: AdminPlatformRevenueQuery) {
    const prisma = this.requireDb();
    const kpiWhere = this.buildAdminPlatformRevenueWhere(query);
    const ledgerWhere: Prisma.BookingWhereInput = query.status
      ? { ...kpiWhere, status: query.status }
      : kpiWhere;

    const [allScopedBookings, openPayouts, districts, bookingsPage] = await Promise.all([
      prisma.booking.findMany({
        where: kpiWhere,
        select: {
          id: true,
          status: true,
          slotDate: true,
          createdAt: true,
          subtotalPaise: true,
          platformFeePaise: true,
          platformCommissionPaise: true,
          payoutTaxPaise: true,
          farmerNetPaise: true,
          totalPayablePaise: true,
          farm: {
            select: {
              id: true,
              name: true,
              partnerType: true,
              farmerUserId: true,
              farmerUser: {
                select: {
                  id: true,
                  fullName: true,
                  userRoles: { select: { role: { select: { code: true } } } },
                  partnerProfile: { select: { businessBrandName: true, partnerType: true } },
                  farmerProfile: { select: { displayName: true } },
                },
              },
            },
          },
          payments: {
            select: { provider: true, status: true },
            orderBy: { createdAt: 'desc' },
            take: 1,
          },
          commissionReceivable: {
            select: { id: true, status: true, amountPaise: true },
          },
          refunds: {
            where: { status: 'PROCESSED' },
            select: { amountPaise: true },
          },
          earnings: {
            select: {
              entryType: true,
              amountPaise: true,
              payout: { select: { status: true } },
            },
          },
        },
      }),
      prisma.payout.findMany({
        where: { status: { in: ['PENDING', 'APPROVED', 'HELD'] } },
        select: { partnerUserId: true },
      }),
      prisma.district.findMany({
        orderBy: { nameEn: 'asc' },
        select: { id: true, nameEn: true, nameTa: true, state: true },
      }),
      paginateDateIdKeyset({
        cursor: query.cursor,
        direction: query.direction,
        page: query.page,
        limit: query.limit,
        sortOrder: 'desc',
        field: 'createdAt',
        baseWhere: ledgerWhere as Record<string, unknown>,
        findMany: ({ where: w, orderBy, take, skip }) =>
          prisma.booking.findMany({
            where: w as Prisma.BookingWhereInput,
            orderBy: orderBy as Prisma.BookingOrderByWithRelationInput[],
            take,
            skip,
            select: {
              id: true,
              bookingCode: true,
              slotDate: true,
              guestCount: true,
              status: true,
              subtotalPaise: true,
              platformFeePaise: true,
              commissionBpsSnapshot: true,
              platformCommissionPaise: true,
              payoutTaxBps: true,
              payoutTaxPaise: true,
              farmerNetPaise: true,
              totalPayablePaise: true,
              createdAt: true,
              farm: {
                select: {
                  id: true,
                  name: true,
                  partnerType: true,
                  farmerUserId: true,
                  district: { select: { id: true, nameEn: true } },
                  farmerUser: {
                    select: {
                      id: true,
                      fullName: true,
                      userRoles: { select: { role: { select: { code: true } } } },
                      partnerProfile: { select: { businessBrandName: true, partnerType: true } },
                      farmerProfile: { select: { displayName: true } },
                    },
                  },
                },
              },
              experience: { select: { id: true, titleEn: true } },
              slot: { select: { startTime: true, endTime: true } },
              payments: {
                select: { provider: true, status: true, verifiedAt: true, receivedAt: true },
                orderBy: { createdAt: 'desc' },
                take: 1,
              },
              commissionReceivable: {
                select: { id: true, status: true, amountPaise: true },
              },
              refunds: {
                where: { status: 'PROCESSED' },
                select: { amountPaise: true },
              },
            },
          }),
        findFirst: ({ where: w }) =>
          prisma.booking.findFirst({ where: w as Prisma.BookingWhereInput, select: { id: true } }),
        count: ({ where: w }) => prisma.booking.count({ where: w as Prisma.BookingWhereInput }),
      }),
    ]);

    const openPayoutUsers = new Set(openPayouts.map((p) => p.partnerUserId));

    const summary = {
      committedBookingsCount: 0,
      committedGrossPaise: 0,
      committedGuestPayablePaise: 0,
      pendingPaymentHoldsCount: 0,
      cancelledOrExpiredCount: 0,
      totalPaidCount: 0,
      totalPaidPaise: 0,
      totalPaidSubtotalPaise: 0,
      onlinePaidCount: 0,
      onlinePaidPaise: 0,
      poaCollectedCount: 0,
      poaCollectedPaise: 0,
      awaitingArrivalCount: 0,
      awaitingArrivalPaise: 0,
      realizedPlatformEarnedPaise: 0,
      onlineCommissionPaise: 0,
      onlineServiceFeePaise: 0,
      poaSettledCommissionPaise: 0,
      poaOutstandingReceivableCount: 0,
      poaOutstandingReceivablePaise: 0,
      hostNetTotalPaise: 0,
      hostPendingVisitHoldPaise: 0,
      hostUnlockedUnsettledPaise: 0,
      hostAwaitingPayoutBatchPaise: 0,
      hostPaidOutPaise: 0,
      taxWithheldPaise: 0,
      refundedCount: 0,
      refundedPaise: 0,
    };

    const dailyMap = new Map<
      string,
      {
        date: string;
        bookingCount: number;
        grossPaidPaise: number;
        platformEarnedPaise: number;
        poaPendingPaise: number;
        hostNetPaise: number;
      }
    >();

    const hostMap = new Map<
      string,
      {
        userId: string;
        displayName: string;
        roles: string[];
        partnerType: string;
        farmIds: Set<string>;
        bookingCount: number;
        grossPaidPaise: number;
        platformEarnedPaise: number;
        hostNetPaise: number;
        poaOutstandingPaise: number;
        outstandingReceivableCount: number;
        firstOutstandingReceivableId: string | null;
        hasOpenPayout: boolean;
      }
    >();

    for (const row of allScopedBookings) {
      const latestPayment = row.payments[0] ?? null;
      const isOffline = latestPayment?.provider === 'OFFLINE';
      const isPaid = latestPayment?.status === 'CAPTURED';
      const isCommitted =
        row.status === 'ARRIVAL_RESERVED' ||
        row.status === 'CONFIRMED' ||
        row.status === 'CHECKED_IN' ||
        row.status === 'COMPLETED';
      const isCancelledOrExpired = row.status === 'CANCELLED' || row.status === 'EXPIRED';
      const refundSum = row.refunds.reduce((s, r) => s + r.amountPaise, 0);

      if (row.status === 'PENDING_PAYMENT') {
        summary.pendingPaymentHoldsCount += 1;
      } else if (isCancelledOrExpired) {
        summary.cancelledOrExpiredCount += 1;
        summary.refundedPaise += refundSum;
        summary.refundedCount += row.refunds.length;
      } else if (isCommitted) {
        summary.committedBookingsCount += 1;
        summary.committedGrossPaise += row.subtotalPaise;
        summary.committedGuestPayablePaise += row.totalPayablePaise;
      }

      if (row.status === 'ARRIVAL_RESERVED') {
        summary.awaitingArrivalCount += 1;
        summary.awaitingArrivalPaise += row.totalPayablePaise;
      }

      let rowPlatformEarned = 0;
      let rowPoaPending = 0;
      let rowGrossPaid = 0;
      let rowHostNet = 0;

      if (isCommitted && !isCancelledOrExpired && isPaid) {
        summary.totalPaidCount += 1;
        summary.totalPaidPaise += row.totalPayablePaise;
        summary.totalPaidSubtotalPaise += row.subtotalPaise;
        rowGrossPaid = row.totalPayablePaise;

        if (isOffline) {
          summary.poaCollectedCount += 1;
          summary.poaCollectedPaise += row.totalPayablePaise;
          if (row.commissionReceivable?.status === 'SETTLED') {
            rowPlatformEarned = row.commissionReceivable.amountPaise;
            summary.poaSettledCommissionPaise += row.commissionReceivable.amountPaise;
          } else if (row.commissionReceivable?.status === 'OUTSTANDING') {
            rowPoaPending = row.commissionReceivable.amountPaise;
            summary.poaOutstandingReceivableCount += 1;
            summary.poaOutstandingReceivablePaise += row.commissionReceivable.amountPaise;
          }
        } else {
          summary.onlinePaidCount += 1;
          summary.onlinePaidPaise += row.totalPayablePaise;
          summary.onlineCommissionPaise += row.platformCommissionPaise;
          summary.onlineServiceFeePaise += row.platformFeePaise;
          rowPlatformEarned = row.platformCommissionPaise + row.platformFeePaise;

          summary.taxWithheldPaise += row.payoutTaxPaise;
          summary.hostNetTotalPaise += row.farmerNetPaise;
          rowHostNet = row.farmerNetPaise;

          if (row.status === 'CONFIRMED' || row.status === 'CHECKED_IN') {
            summary.hostPendingVisitHoldPaise += row.farmerNetPaise;
          } else if (row.status === 'COMPLETED') {
            const creditEarning = row.earnings.find((e) => e.entryType === 'BOOKING_CREDIT');
            if (creditEarning) {
              if (!creditEarning.payout) {
                summary.hostUnlockedUnsettledPaise += creditEarning.amountPaise;
              } else if (creditEarning.payout.status === 'PAID') {
                summary.hostPaidOutPaise += creditEarning.amountPaise;
              } else {
                summary.hostAwaitingPayoutBatchPaise += creditEarning.amountPaise;
              }
            }
          }
        }

        summary.realizedPlatformEarnedPaise += rowPlatformEarned;
      }

      if (isCommitted) {
        const dateKey =
          query.dateField === 'VISIT_DATE'
            ? row.slotDate.toISOString().slice(0, 10)
            : todayInIndia(row.createdAt);

        const dayBucket = dailyMap.get(dateKey) ?? {
          date: dateKey,
          bookingCount: 0,
          grossPaidPaise: 0,
          platformEarnedPaise: 0,
          poaPendingPaise: 0,
          hostNetPaise: 0,
        };
        dayBucket.bookingCount += 1;
        dayBucket.grossPaidPaise += rowGrossPaid;
        dayBucket.platformEarnedPaise += rowPlatformEarned;
        dayBucket.poaPendingPaise += rowPoaPending;
        dayBucket.hostNetPaise += rowHostNet;
        dailyMap.set(dateKey, dayBucket);

        const hostUser = row.farm.farmerUser;
        const hostEntry = hostMap.get(hostUser.id) ?? {
          userId: hostUser.id,
          displayName: this.resolveHostDisplayName(hostUser),
          roles: hostUser.userRoles.map((ur) => ur.role.code),
          partnerType: row.farm.partnerType,
          farmIds: new Set<string>(),
          bookingCount: 0,
          grossPaidPaise: 0,
          platformEarnedPaise: 0,
          hostNetPaise: 0,
          poaOutstandingPaise: 0,
          outstandingReceivableCount: 0,
          firstOutstandingReceivableId: null,
          hasOpenPayout: openPayoutUsers.has(hostUser.id),
        };
        hostEntry.farmIds.add(row.farm.id);
        hostEntry.bookingCount += 1;
        hostEntry.grossPaidPaise += rowGrossPaid;
        hostEntry.platformEarnedPaise += rowPlatformEarned;
        hostEntry.hostNetPaise += rowHostNet;
        if (row.commissionReceivable?.status === 'OUTSTANDING') {
          hostEntry.poaOutstandingPaise += row.commissionReceivable.amountPaise;
          hostEntry.outstandingReceivableCount += 1;
          if (!hostEntry.firstOutstandingReceivableId) {
            hostEntry.firstOutstandingReceivableId = row.commissionReceivable.id;
          }
        }
        hostMap.set(hostUser.id, hostEntry);
      }
    }

    const dailySeries = Array.from(dailyMap.values()).sort((a, b) => a.date.localeCompare(b.date));
    const hostBreakdown = Array.from(hostMap.values())
      .map(({ farmIds, ...rest }) => ({
        ...rest,
        farmCount: farmIds.size,
      }))
      .sort(
        (a, b) =>
          b.grossPaidPaise - a.grossPaidPaise ||
          b.platformEarnedPaise - a.platformEarnedPaise ||
          a.displayName.localeCompare(b.displayName)
      );

    const mappedBookings = {
      ...bookingsPage,
      items: bookingsPage.items.map((row) => {
        const latestPayment = row.payments[0] ?? null;
        const isOffline = latestPayment?.provider === 'OFFLINE';
        const isPaid = latestPayment?.status === 'CAPTURED';
        const isLive = row.status === 'CONFIRMED' || row.status === 'CHECKED_IN' || row.status === 'COMPLETED';
        let platformEarnedPaise = 0;
        if (isLive && isPaid) {
          if (isOffline) {
            platformEarnedPaise =
              row.commissionReceivable?.status === 'SETTLED'
                ? row.commissionReceivable.amountPaise
                : 0;
          } else {
            platformEarnedPaise = row.platformCommissionPaise + row.platformFeePaise;
          }
        }
        return {
          id: row.id,
          bookingCode: row.bookingCode,
          createdAt: row.createdAt,
          slotDate: row.slotDate,
          guestCount: row.guestCount,
          status: row.status,
          subtotalPaise: row.subtotalPaise,
          platformFeePaise: row.platformFeePaise,
          commissionBps: row.commissionBpsSnapshot,
          platformCommissionPaise: row.platformCommissionPaise,
          payoutTaxBps: row.payoutTaxBps,
          payoutTaxPaise: row.payoutTaxPaise,
          farmerNetPaise: row.farmerNetPaise,
          totalPayablePaise: row.totalPayablePaise,
          platformEarnedPaise,
          farm: {
            id: row.farm.id,
            name: row.farm.name,
            partnerType: row.farm.partnerType,
            district: row.farm.district,
          },
          host: {
            userId: row.farm.farmerUserId,
            displayName: this.resolveHostDisplayName(row.farm.farmerUser),
            roles: row.farm.farmerUser.userRoles.map((r) => r.role.code),
          },
          experience: row.experience,
          slot: row.slot,
          paymentProvider: latestPayment?.provider ?? null,
          paymentStatus: latestPayment?.status ?? null,
          paidAt: latestPayment?.verifiedAt ?? latestPayment?.receivedAt ?? null,
          commissionReceivable: row.commissionReceivable,
          refundedPaise: row.refunds.reduce((s, r) => s + r.amountPaise, 0),
        };
      }),
    };

    return {
      generatedAt: new Date().toISOString(),
      filters: {
        dateField: query.dateField,
        fromDate: query.fromDate ?? null,
        toDate: query.toDate ?? null,
        districtId: query.districtId ?? null,
        partnerType: query.partnerType ?? null,
        provider: query.provider ?? null,
        status: query.status ?? null,
        search: query.search ?? null,
      },
      summary,
      dailySeries,
      hostBreakdown,
      districts,
      bookingsPage: mappedBookings,
    };
  }

  async exportAdminPlatformRevenueCsv(query: AdminPlatformRevenueQuery): Promise<string> {
    const prisma = this.requireDb();
    const where = this.buildAdminPlatformRevenueWhere(query);
    const scopedWhere: Prisma.BookingWhereInput = query.status
      ? { ...where, status: query.status }
      : where;

    const rows = await prisma.booking.findMany({
      where: scopedWhere,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: 5000,
      select: {
        bookingCode: true,
        createdAt: true,
        slotDate: true,
        status: true,
        guestCount: true,
        subtotalPaise: true,
        platformFeePaise: true,
        platformCommissionPaise: true,
        payoutTaxPaise: true,
        farmerNetPaise: true,
        totalPayablePaise: true,
        farm: {
          select: {
            name: true,
            partnerType: true,
            district: { select: { nameEn: true } },
            farmerUser: {
              select: {
                id: true,
                fullName: true,
                partnerProfile: { select: { businessBrandName: true, partnerType: true } },
                farmerProfile: { select: { displayName: true } },
              },
            },
          },
        },
        payments: {
          select: { provider: true, status: true },
          orderBy: { createdAt: 'desc' },
          take: 1,
        },
        commissionReceivable: {
          select: { status: true, amountPaise: true },
        },
        refunds: {
          where: { status: 'PROCESSED' },
          select: { amountPaise: true },
        },
      },
    });

    const formatInrRaw = (paise: number) => (paise / 100).toFixed(2);
    const csvRows: unknown[][] = [
      ['TTPS Admin Platform Revenue Export'],
      ['Exported At (IST)', todayInIndia(), 'Date Axis', query.dateField],
      ['From Date', query.fromDate ?? 'All', 'To Date', query.toDate ?? 'All'],
      [],
      [
        'Booking Code',
        'Booked Date (IST)',
        'Visit Date',
        'Booking Status',
        'District',
        'Farm Name',
        'Host / Partner',
        'Host Type',
        'Guests',
        'Payment Provider',
        'Payment Status',
        'Guest Paid (INR)',
        'Booking Subtotal (INR)',
        'Customer Fee (INR)',
        'TTPS Commission (INR)',
        'Tax / TDS Withheld (INR)',
        'Host Net (INR)',
        'Realized Platform Earned (INR)',
        'POA Receivable Status',
        'Processed Refund (INR)',
      ],
    ];

    for (const row of rows) {
      const latestPayment = row.payments[0] ?? null;
      const isOffline = latestPayment?.provider === 'OFFLINE';
      const isPaid = latestPayment?.status === 'CAPTURED';
      const isLive = row.status === 'CONFIRMED' || row.status === 'CHECKED_IN' || row.status === 'COMPLETED';
      let platformEarned = 0;
      if (isLive && isPaid) {
        if (isOffline) {
          platformEarned =
            row.commissionReceivable?.status === 'SETTLED' ? row.commissionReceivable.amountPaise : 0;
        } else {
          platformEarned = row.platformCommissionPaise + row.platformFeePaise;
        }
      }
      const refundSum = row.refunds.reduce((s, r) => s + r.amountPaise, 0);

      csvRows.push([
        row.bookingCode,
        todayInIndia(row.createdAt),
        row.slotDate.toISOString().slice(0, 10),
        row.status,
        row.farm.district.nameEn,
        row.farm.name,
        this.resolveHostDisplayName(row.farm.farmerUser),
        row.farm.partnerType,
        row.guestCount,
        latestPayment?.provider ?? 'NONE',
        latestPayment?.status ?? 'NONE',
        formatInrRaw(row.totalPayablePaise),
        formatInrRaw(row.subtotalPaise),
        formatInrRaw(row.platformFeePaise),
        formatInrRaw(row.platformCommissionPaise),
        formatInrRaw(row.payoutTaxPaise),
        formatInrRaw(row.farmerNetPaise),
        formatInrRaw(platformEarned),
        row.commissionReceivable?.status ?? 'NONE',
        formatInrRaw(refundSum),
      ]);
    }

    return csvRows.map((cells) => cells.map(escapeAnalyticsCsvCell).join(',')).join('\r\n');
  }
}
