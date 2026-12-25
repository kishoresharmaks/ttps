import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  InternalServerErrorException,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import {
  AdminPartnersQuery,
  AdminRevisionsQuery,
  AuditLogQuery,
  FarmStatus,
  LifecycleActorKind,
  ModerateFarmMediaRequest,
  OpsFarmQueueQuery,
  OpsOptionalReasonDecisionRequest,
  OpsReasonDecisionRequest,
  OpsStartReviewRequest,
  ReviewFarmRevisionRequest,
  STAFF_DELEGATABLE_PERMISSIONS,
  StaffDelegatablePermission,
  TTPS_PLATFORM,
  validateFarmTransition,
} from '@ttps/shared';
import { Prisma, PrismaClient } from '../../generated/prisma/client';
import { RequestMeta } from '../auth/auth.service';
import { AuthenticatedUser } from '../auth/auth.types';
import { paginateDateIdKeyset } from '../common/cursor-pagination';
import { buildSafeRevisionFarmUpdate } from '../farmer/farm-revision.util';
import { ReadinessService } from '../health/readiness.service';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class AdminOpsService {
  constructor(
    @Inject(PrismaService) private readonly prismaService: PrismaService,
    @Inject(ReadinessService) private readonly readinessService: ReadinessService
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

  private getActorKind(actor: AuthenticatedUser): LifecycleActorKind {
    if (actor.roles.includes('ADMIN')) return 'ADMIN';
    return 'STAFF';
  }

  private isStaffOnly(actor: AuthenticatedUser): boolean {
    return !actor.roles.includes('ADMIN');
  }

  private assertStaffDistrictScope(actor: AuthenticatedUser, districtId: string): void {
    if (this.isStaffOnly(actor) && !actor.districtScopes.includes(districtId)) {
      throw new ForbiddenException({
        code: 'DISTRICT_SCOPE_FORBIDDEN',
        message: 'You do not have access to farms in this district',
      });
    }
  }

  private async getFarmOrThrow(prisma: PrismaClient, farmId: string) {
    const farm = await prisma.farm.findUnique({ where: { id: farmId } });
    if (!farm) {
      throw new NotFoundException({ code: 'FARM_NOT_FOUND', message: 'Farm not found' });
    }
    return farm;
  }

  async listReviewQueue(actor: AuthenticatedUser, query: OpsFarmQueueQuery) {
    const prisma = this.requireDb();
    const staffOnly = this.isStaffOnly(actor);

    if (staffOnly && query.districtId && !actor.districtScopes.includes(query.districtId)) {
      throw new ForbiddenException({
        code: 'DISTRICT_SCOPE_FORBIDDEN',
        message: 'Requested district is outside your assigned staff scope',
      });
    }

    const where: Prisma.FarmWhereInput = {};
    if (query.status) {
      where.status = query.status;
    }
    if (staffOnly) {
      where.districtId = query.districtId
        ? query.districtId
        : { in: actor.districtScopes.length > 0 ? actor.districtScopes : ['00000000-0000-0000-0000-000000000000'] };
    } else if (query.districtId) {
      where.districtId = query.districtId;
    }

    if (query.search) {
      where.OR = [
        { name: { contains: query.search, mode: 'insensitive' } },
        { nameTa: { contains: query.search, mode: 'insensitive' } },
        { city: { contains: query.search, mode: 'insensitive' } },
      ];
    }

    return paginateDateIdKeyset({
      cursor: query.cursor,
      direction: query.direction,
      page: query.page,
      limit: query.limit,
      sortOrder: 'desc',
      field: 'updatedAt',
      baseWhere: where as Record<string, unknown>,
      findMany: ({ where: w, orderBy, take, skip }) =>
        prisma.farm.findMany({
          where: w as Prisma.FarmWhereInput,
          orderBy: orderBy as Prisma.FarmOrderByWithRelationInput[],
          take,
          skip,
          include: {
            district: { select: { id: true, code: true, nameEn: true, nameTa: true, state: true } },
            farmerUser: {
              select: {
                id: true,
                fullName: true,
                farmerProfile: { select: { displayName: true } },
              },
            },
            _count: { select: { media: true, revisions: true } },
          },
        }),
      findFirst: ({ where: w }) =>
        prisma.farm.findFirst({ where: w as Prisma.FarmWhereInput, select: { id: true } }),
      count: ({ where: w }) => prisma.farm.count({ where: w as Prisma.FarmWhereInput }),
    });
  }

  async getFarmForReview(actor: AuthenticatedUser, farmId: string) {
    const prisma = this.requireDb();
    const farm = await prisma.farm.findUnique({
      where: { id: farmId },
      include: {
        district: { select: { id: true, code: true, nameEn: true, nameTa: true, state: true } },
        farmerUser: {
          select: {
            id: true,
            fullName: true,
            email: true,
            phone: true,
            status: true,
            farmerProfile: { select: { displayName: true, bio: true, termsAcceptedAt: true } },
          },
        },
        media: { orderBy: { sortOrder: 'asc' } },
        activities: { orderBy: { createdAt: 'asc' } },
        facilities: { orderBy: { createdAt: 'asc' } },
        foodItems: { orderBy: { createdAt: 'asc' } },
        verificationReviews: {
          orderBy: { createdAt: 'desc' },
          include: {
            reviewer: { select: { id: true, fullName: true } },
          },
        },
        capacityReviews: { orderBy: { createdAt: 'desc' } },
        revisions: { orderBy: { createdAt: 'desc' } },
        dddpSupportRequests: { orderBy: { createdAt: 'desc' } },
        dddpFieldNotes: {
          orderBy: { createdAt: 'desc' },
          include: {
            authorUser: { select: { id: true, fullName: true } },
          },
        },
        dddpAssignments: {
          orderBy: { assignedAt: 'desc' },
          include: {
            dddpProfile: {
              select: {
                id: true,
                dddpCode: true,
                status: true,
                user: { select: { fullName: true } },
              },
            },
          },
        },
      },
    });

    if (!farm) {
      throw new NotFoundException({ code: 'FARM_NOT_FOUND', message: 'Farm not found' });
    }

    this.assertStaffDistrictScope(actor, farm.districtId);
    const staffOnly = this.isStaffOnly(actor);
    const riskAlerts = await this.detectFarmRiskAlerts(
      prisma,
      farm,
      staffOnly ? actor.districtScopes : undefined
    );
    return {
      ...farm,
      farmerUser: staffOnly
        ? {
            id: farm.farmerUser.id,
            fullName: farm.farmerUser.fullName,
            status: farm.farmerUser.status,
            farmerProfile: farm.farmerUser.farmerProfile,
          }
        : farm.farmerUser,
      riskAlerts,
    };
  }

  private async detectFarmRiskAlerts(
    prisma: PrismaClient,
    farm: {
      id: string;
      name: string;
      districtId: string;
      publicContactPhone: string | null;
      latitude: Prisma.Decimal | number | null;
      longitude: Prisma.Decimal | number | null;
      farmerUser: { id: string; phone: string | null };
    },
    staffDistrictScopes?: string[]
  ): Promise<
    Array<{
      code: string;
      severity: 'HIGH' | 'MEDIUM';
      message: string;
      relatedFarmId?: string;
      relatedFarmName?: string;
    }>
  > {
    const alerts: Array<{
      code: string;
      severity: 'HIGH' | 'MEDIUM';
      message: string;
      relatedFarmId?: string;
      relatedFarmName?: string;
    }> = [];

    const phones = [farm.publicContactPhone, farm.farmerUser.phone].filter(
      (v): v is string => Boolean(v && v.trim().length > 0)
    );
    if (phones.length > 0) {
      const phoneMatch = await prisma.farm.findFirst({
        where: {
          id: { not: farm.id },
          farmerUserId: { not: farm.farmerUser.id },
          ...(staffDistrictScopes ? { districtId: { in: staffDistrictScopes } } : {}),
          OR: [
            { publicContactPhone: { in: phones } },
            { farmerUser: { phone: { in: phones } } },
          ],
        },
        select: { id: true, name: true },
      });
      if (phoneMatch) {
        alerts.push({
          code: 'DUPLICATE_CONTACT_PHONE',
          severity: 'HIGH',
          message: `Matches contact or owner phone on another farmer's listing (${phoneMatch.name}). Verify claim ownership.`,
          relatedFarmId: phoneMatch.id,
          relatedFarmName: phoneMatch.name,
        });
      }
    }

    const nameMatch = await prisma.farm.findFirst({
      where: {
        id: { not: farm.id },
        districtId: farm.districtId,
        name: { equals: farm.name.trim(), mode: 'insensitive' },
      },
      select: { id: true, name: true },
    });
    if (nameMatch) {
      alerts.push({
        code: 'DUPLICATE_FARM_NAME',
        severity: 'MEDIUM',
        message: `Another farm in this district shares the exact name "${nameMatch.name}".`,
        relatedFarmId: nameMatch.id,
        relatedFarmName: nameMatch.name,
      });
    }

    if (farm.latitude !== null && farm.longitude !== null) {
      const lat = Number(farm.latitude);
      const lng = Number(farm.longitude);
      const nearby = await prisma.farm.findFirst({
        where: {
          id: { not: farm.id },
          ...(staffDistrictScopes ? { districtId: { in: staffDistrictScopes } } : {}),
          latitude: { gte: lat - 0.002, lte: lat + 0.002 },
          longitude: { gte: lng - 0.002, lte: lng + 0.002 },
        },
        select: { id: true, name: true },
      });
      if (nearby) {
        alerts.push({
          code: 'PROXIMITY_COLLISION',
          severity: 'MEDIUM',
          message: `GPS coordinates are within ~200m of another listing (${nearby.name}). Confirm whether distinct farm or duplicate claim.`,
          relatedFarmId: nearby.id,
          relatedFarmName: nearby.name,
        });
      }
    } else {
      alerts.push({
        code: 'MISSING_COORDINATES',
        severity: 'MEDIUM',
        message: 'GPS latitude/longitude not set yet; directions map will be unavailable until coordinates are added.',
      });
    }

    return alerts;
  }

  async transitionFarm(
    actor: AuthenticatedUser,
    farmId: string,
    toStatus: FarmStatus,
    auditAction: string,
    dto: OpsStartReviewRequest | OpsReasonDecisionRequest | OpsOptionalReasonDecisionRequest,
    meta: RequestMeta
  ) {
    const prisma = this.requireDb();
    const farm = await this.getFarmOrThrow(prisma, farmId);
    this.assertStaffDistrictScope(actor, farm.districtId);

    const reason = 'reason' in dto ? dto.reason : undefined;
    const evidenceNotes = dto.evidenceNotes;

    const check = validateFarmTransition({
      fromStatus: farm.status as FarmStatus,
      toStatus,
      actorKind: this.getActorKind(actor),
      actorUserId: actor.userId,
      pausedByUserId: farm.pausedByUserId,
      hasApprovePermission: actor.permissions.includes('farm.approve'),
      hasSuspendPermission: actor.permissions.includes('farm.suspend'),
      reason,
    });

    if (!check.ok) {
      if (check.httpStatus === 400) {
        throw new BadRequestException({ code: check.code, message: check.message });
      }
      if (check.httpStatus === 403) {
        throw new ForbiddenException({ code: check.code, message: check.message });
      }
      throw new ConflictException({ code: check.code, message: check.message });
    }

    const now = new Date();
    const updateData: Prisma.FarmUpdateInput = {
      status: toStatus,
    };

    if (toStatus === 'APPROVED') {
      updateData.approvedAt = now;
    } else if (toStatus === 'PUBLISHED') {
      updateData.publishedAt = farm.publishedAt ?? now;
      updateData.pausedBy = { disconnect: true };
    } else if (toStatus === 'PAUSED') {
      updateData.pausedBy = { connect: { id: actor.userId } };
    } else if (toStatus === 'SUSPENDED') {
      updateData.pausedBy = { disconnect: true };
    }

    return prisma.$transaction(async (tx) => {
      const updated = await tx.farm.update({
        where: { id: farmId },
        data: updateData,
      });

      await tx.verificationReview.create({
        data: {
          farmId,
          reviewerId: actor.userId,
          fromStatus: farm.status,
          toStatus,
          reason: reason ?? null,
          evidenceNotes: evidenceNotes ?? null,
        },
      });

      await tx.auditLog.create({
        data: {
          actorUserId: actor.userId,
          actorRole: actor.roles.join(','),
          action: auditAction,
          targetType: 'Farm',
          targetId: farmId,
          oldState: { status: farm.status },
          newState: { status: toStatus },
          reason: reason ?? null,
          ipAddress: meta.ipAddress ?? null,
        },
      });

      return updated;
    });
  }

  async moderateMedia(
    actor: AuthenticatedUser,
    farmId: string,
    mediaId: string,
    dto: ModerateFarmMediaRequest,
    meta: RequestMeta
  ) {
    const prisma = this.requireDb();
    const farm = await this.getFarmOrThrow(prisma, farmId);
    this.assertStaffDistrictScope(actor, farm.districtId);

    const media = await prisma.farmMedia.findUnique({ where: { id: mediaId } });
    if (!media || media.farmId !== farmId) {
      throw new NotFoundException({ code: 'MEDIA_NOT_FOUND', message: 'Farm media not found' });
    }

    return prisma.$transaction(async (tx) => {
      const updated = await tx.farmMedia.update({
        where: { id: mediaId },
        data: {
          moderationStatus: dto.status,
          moderatedById: actor.userId,
          moderationReason: dto.reason ?? null,
        },
      });

      await tx.auditLog.create({
        data: {
          actorUserId: actor.userId,
          actorRole: actor.roles.join(','),
          action: 'FARM_MEDIA_MODERATED',
          targetType: 'FarmMedia',
          targetId: mediaId,
          oldState: { moderationStatus: media.moderationStatus },
          newState: { moderationStatus: dto.status, farmId },
          reason: dto.reason ?? null,
          ipAddress: meta.ipAddress ?? null,
        },
      });

      return updated;
    });
  }

  async reviewRevision(
    actor: AuthenticatedUser,
    farmId: string,
    revisionId: string,
    dto: ReviewFarmRevisionRequest,
    meta: RequestMeta
  ) {
    const prisma = this.requireDb();
    const farm = await this.getFarmOrThrow(prisma, farmId);
    this.assertStaffDistrictScope(actor, farm.districtId);

    const revision = await prisma.farmRevision.findUnique({ where: { id: revisionId } });
    if (!revision || revision.farmId !== farmId) {
      throw new NotFoundException({ code: 'REVISION_NOT_FOUND', message: 'Revision not found' });
    }
    if (revision.status !== 'PENDING') {
      throw new ConflictException({
        code: 'REVISION_ALREADY_REVIEWED',
        message: 'Revision has already been reviewed',
      });
    }
    if (revision.submittedById !== farm.farmerUserId) {
      throw new ConflictException({
        code: 'REVISION_REQUIRES_FARMER_ACCEPTANCE',
        message: 'This coordinator edit recommendation must be accepted by the farm owner first',
      });
    }

    const payload = (revision.payload ?? {}) as Record<string, unknown>;
    let safeUpdate: Prisma.FarmUpdateInput = {};
    let oldValues: Record<string, unknown> = {};

    if (dto.decision === 'APPROVED') {
      const built = buildSafeRevisionFarmUpdate(farm, payload);
      safeUpdate = built.safeUpdate;
      oldValues = built.oldValues;
    }

    return prisma.$transaction(async (tx) => {
      const updatedRevision = await tx.farmRevision.update({
        where: { id: revisionId },
        data: {
          status: dto.decision,
          reviewedById: actor.userId,
          reviewReason: dto.reason ?? null,
          reviewedAt: new Date(),
        },
      });

      if (dto.decision === 'APPROVED' && Object.keys(safeUpdate).length > 0) {
        await tx.farm.update({
          where: { id: farmId },
          data: safeUpdate,
        });
      }

      await tx.auditLog.create({
        data: {
          actorUserId: actor.userId,
          actorRole: actor.roles.join(','),
          action: 'FARM_REVISION_REVIEWED',
          targetType: 'FarmRevision',
          targetId: revisionId,
          oldState: { status: revision.status, ...oldValues } as Prisma.InputJsonValue,
          newState: {
            status: dto.decision,
            farmId,
            updatedFields: Object.keys(safeUpdate),
          },
          reason: dto.reason ?? null,
          ipAddress: meta.ipAddress ?? null,
        },
      });

      return updatedRevision;
    });
  }

  async listAdminRevisions(query: AdminRevisionsQuery) {
    const prisma = this.requireDb();
    const where: Prisma.FarmRevisionWhereInput = {};
    if (query.status) {
      where.status = query.status;
    }
    const farmWhere: Prisma.FarmWhereInput = {};
    if (query.districtId) {
      farmWhere.districtId = query.districtId;
    }
    if (query.search) {
      farmWhere.OR = [
        { name: { contains: query.search, mode: 'insensitive' } },
        { nameTa: { contains: query.search, mode: 'insensitive' } },
        { city: { contains: query.search, mode: 'insensitive' } },
      ];
    }
    if (Object.keys(farmWhere).length > 0) {
      where.farm = farmWhere;
    }

    const page = await paginateDateIdKeyset({
      cursor: query.cursor,
      direction: query.direction,
      page: query.page,
      limit: query.limit,
      sortOrder: 'desc',
      field: 'createdAt',
      baseWhere: where as Record<string, unknown>,
      findMany: ({ where: w, orderBy, take, skip }) =>
        prisma.farmRevision.findMany({
          where: w as Prisma.FarmRevisionWhereInput,
          orderBy: orderBy as Prisma.FarmRevisionOrderByWithRelationInput[],
          take,
          skip,
          include: {
            farm: {
              select: {
                id: true,
                name: true,
                nameTa: true,
                status: true,
                farmerUserId: true,
                categoryCode: true,
                ownerRelationship: true,
                story: true,
                storyTa: true,
                description: true,
                descriptionTa: true,
                address: true,
                villageArea: true,
                city: true,
                taluk: true,
                pincode: true,
                roadAccessInfo: true,
                parkingInfo: true,
                diningAreaInfo: true,
                farmStaySummary: true,
                publicContactPhone: true,
                publicContactWhatsapp: true,
                publicContactConsent: true,
                suggestedCapacity: true,
                district: { select: { id: true, code: true, nameEn: true, nameTa: true } },
              },
            },
            submittedBy: { select: { id: true, fullName: true, email: true } },
            reviewedBy: { select: { id: true, fullName: true } },
          },
        }),
      findFirst: ({ where: w }) =>
        prisma.farmRevision.findFirst({
          where: w as Prisma.FarmRevisionWhereInput,
          select: { id: true },
        }),
      count: ({ where: w }) =>
        prisma.farmRevision.count({ where: w as Prisma.FarmRevisionWhereInput }),
    });

    return {
      ...page,
      items: page.items.map((rev) => ({
        ...rev,
        awaitingFarmerApproval:
          rev.status === 'PENDING' && rev.submittedById !== rev.farm.farmerUserId,
      })),
    };
  }

  async delegateStaffPermission(
    actor: AuthenticatedUser,
    staffUserId: string,
    permissionKey: StaffDelegatablePermission,
    enabled: boolean,
    meta: RequestMeta
  ) {
    const prisma = this.requireDb();
    const target = await prisma.user.findUnique({
      where: { id: staffUserId },
      include: { userRoles: { include: { role: true } } },
    });
    if (!target) {
      throw new NotFoundException({ code: 'USER_NOT_FOUND', message: 'User not found' });
    }
    if (!target.userRoles.some((ur) => ur.role.code === 'STAFF')) {
      throw new BadRequestException({
        code: 'TARGET_NOT_STAFF',
        message: `Delegated ${permissionKey} permission applies only to STAFF users`,
      });
    }

    const permission = await prisma.permission.findUnique({ where: { key: permissionKey } });
    if (!permission) {
      throw new InternalServerErrorException({
        code: 'PERMISSION_SEED_MISSING',
        message: `${permissionKey} permission is not seeded`,
      });
    }

    await prisma.$transaction(async (tx) => {
      const prior = await tx.userPermission.findUnique({
        where: { userId_permissionId: { userId: staffUserId, permissionId: permission.id } },
        select: { permissionId: true },
      });
      if (enabled) {
        await tx.userPermission.upsert({
          where: { userId_permissionId: { userId: staffUserId, permissionId: permission.id } },
          update: { grantedById: actor.userId, grantedAt: new Date() },
          create: { userId: staffUserId, permissionId: permission.id, grantedById: actor.userId },
        });
      } else {
        await tx.userPermission.deleteMany({
          where: { userId: staffUserId, permissionId: permission.id },
        });
      }

      await tx.auditLog.create({
        data: {
          actorUserId: actor.userId,
          actorRole: actor.roles.join(','),
          action: enabled ? 'STAFF_PERMISSION_GRANTED' : 'STAFF_PERMISSION_REVOKED',
          targetType: 'User',
          targetId: staffUserId,
          oldState: { permission: permissionKey, enabled: Boolean(prior) },
          newState: { permission: permissionKey, enabled },
          ipAddress: meta.ipAddress ?? null,
        },
      });
    });

    return { userId: staffUserId, permission: permissionKey, enabled };
  }

  async delegateFarmApproveToStaff(
    actor: AuthenticatedUser,
    staffUserId: string,
    enabled: boolean,
    meta: RequestMeta
  ) {
    return this.delegateStaffPermission(actor, staffUserId, 'farm.approve', enabled, meta);
  }

  async searchAuditLogs(query: AuditLogQuery) {
    const prisma = this.requireDb();
    const where: Prisma.AuditLogWhereInput = {};
    if (query.targetType) where.targetType = query.targetType;
    if (query.targetId) where.targetId = query.targetId;
    if (query.action) where.action = query.action;
    if (query.from || query.to) {
      where.createdAt = {
        ...(query.from ? { gte: new Date(`${query.from}T00:00:00+05:30`) } : {}),
        ...(query.to ? { lte: new Date(`${query.to}T23:59:59.999+05:30`) } : {}),
      };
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
        prisma.auditLog.findMany({
          where: w as Prisma.AuditLogWhereInput,
          orderBy: orderBy as Prisma.AuditLogOrderByWithRelationInput[],
          take,
          skip,
          include: {
            actorUser: { select: { id: true, fullName: true } },
          },
        }),
      findFirst: ({ where: w }) =>
        prisma.auditLog.findFirst({ where: w as Prisma.AuditLogWhereInput, select: { id: true } }),
      count: ({ where: w }) => prisma.auditLog.count({ where: w as Prisma.AuditLogWhereInput }),
    });
  }

  async listStaffDirectory() {
    const prisma = this.requireDb();
    const staffUsers = await prisma.user.findMany({
      where: {
        userRoles: {
          some: { role: { code: 'STAFF' } },
        },
      },
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        email: true,
        fullName: true,
        status: true,
        createdAt: true,
        staffDistrictScopes: {
          include: {
            district: {
              select: { id: true, code: true, nameEn: true, nameTa: true, state: true },
            },
          },
        },
        userPermissions: {
          where: { permission: { key: { in: [...STAFF_DELEGATABLE_PERMISSIONS] } } },
          include: { permission: { select: { key: true } } },
        },
      },
    });

    return staffUsers.map((u) => {
      const delegatedPermissions = u.userPermissions.map((up) => up.permission.key);
      return {
        id: u.id,
        email: u.email,
        fullName: u.fullName,
        status: u.status,
        createdAt: u.createdAt,
        districts: u.staffDistrictScopes.map((s) => s.district),
        farmApproveDelegated: delegatedPermissions.includes('farm.approve'),
        delegatedPermissions,
      };
    });
  }

  async listPartnerDirectory(query: AdminPartnersQuery) {
    const prisma = this.requireDb();
    const roleFilter =
      query.partnerType === 'FRANCHISE'
        ? (['FRANCHISE_PARTNER'] as const)
        : query.partnerType === 'INDEPENDENT'
          ? (['INDEPENDENT_PARTNER'] as const)
          : (['FRANCHISE_PARTNER', 'INDEPENDENT_PARTNER'] as const);

    const where: Prisma.UserWhereInput = {
      userRoles: { some: { role: { code: { in: [...roleFilter] } } } },
    };
    if (query.search) {
      where.OR = [
        { email: { contains: query.search, mode: 'insensitive' } },
        { fullName: { contains: query.search, mode: 'insensitive' } },
        {
          partnerProfile: {
            businessBrandName: { contains: query.search, mode: 'insensitive' },
          },
        },
      ];
    }

    const pageResult = await paginateDateIdKeyset({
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
            createdAt: true,
            userRoles: {
              select: { role: { select: { code: true } } },
            },
            partnerProfile: {
              select: {
                id: true,
                partnerType: true,
                businessBrandName: true,
                contactEmail: true,
                contactPhone: true,
                websiteUrl: true,
                description: true,
                updatedAt: true,
              },
            },
            franchiseCompliance: true,
            ownedFarms: {
              orderBy: { updatedAt: 'desc' },
              select: {
                id: true,
                name: true,
                slug: true,
                status: true,
                district: { select: { id: true, nameEn: true, nameTa: true, state: true } },
              },
            },
          },
        }),
      findFirst: ({ where: w }) =>
        prisma.user.findFirst({ where: w as Prisma.UserWhereInput, select: { id: true } }),
      count: ({ where: w }) => prisma.user.count({ where: w as Prisma.UserWhereInput }),
    });

    return {
      items: pageResult.items.map((p) => {
        const roles = p.userRoles.map((ur) => ur.role.code);
        const partnerType =
          p.partnerProfile?.partnerType ??
          (roles.includes('FRANCHISE_PARTNER') ? 'FRANCHISE' : 'INDEPENDENT');
        return {
          userId: p.id,
          email: p.email,
          phone: p.phone,
          fullName: p.fullName,
          accountStatus: p.status,
          createdAt: p.createdAt,
          roles,
          partnerType,
          profile: p.partnerProfile,
          franchiseCompliance: p.franchiseCompliance,
          farmsCount: p.ownedFarms.length,
          publishedFarmsCount: p.ownedFarms.filter((f) => f.status === 'PUBLISHED').length,
          farms: p.ownedFarms,
        };
      }),
      pagination: pageResult.pagination,
    };
  }

  async getSystemHealth() {
    const prisma = this.requireDb();
    const now = new Date();
    const [
      services,
      totalUsers,
      activeSessions,
      farmsSubmittedOrReview,
      pendingRevisions,
      pendingMedia,
      pendingDddpRequests,
      pendingRefunds,
      pendingPayouts,
    ] = await Promise.all([
      this.readinessService.checkServices(),
      prisma.user.count(),
      prisma.session.count({ where: { revokedAt: null, expiresAt: { gt: now }, user: { status: 'ACTIVE' } } }),
      prisma.farm.count({ where: { status: { in: ['SUBMITTED', 'UNDER_REVIEW'] } } }),
      prisma.farmRevision.count({ where: { status: 'PENDING' } }),
      prisma.farmMedia.count({ where: { moderationStatus: 'PENDING' } }),
      prisma.dDDPSupportRequest.count({ where: { status: 'PENDING' } }),
      prisma.refund.count({ where: { status: { in: ['REQUESTED', 'APPROVED'] } } }),
      prisma.payout.count({ where: { status: { in: ['PENDING', 'APPROVED', 'HELD'] } } }),
    ]);

    return {
      status: services.database === 'up' && services.redis !== 'down' ? 'ok' : 'degraded',
      phase: TTPS_PLATFORM.activePhase,
      uptimeSeconds: Math.round(process.uptime()),
      timestamp: now.toISOString(),
      services,
      metrics: {
        totalUsers,
        activeSessions,
        farmsPendingReview: farmsSubmittedOrReview,
        pendingRevisions,
        pendingMedia,
        pendingDddpRequests,
        pendingRefunds,
        pendingPayouts,
      },
    };
  }

  async getDashboardOverview() {
    const prisma = this.requireDb();
    const now = new Date();
    const [
      services,
      totalUsers,
      activeUsers,
      activeSessions,
      farmsByStatus,
      districtsByState,
      bookingsByStatus,
      capturedPayments,
      openTickets,
      pendingRevisions,
      pendingMedia,
      pendingDddpRequests,
      pendingRefunds,
      pendingPayouts,
    ] = await Promise.all([
      this.readinessService.checkServices(),
      prisma.user.count(),
      prisma.user.count({ where: { status: 'ACTIVE' } }),
      prisma.session.count({ where: { revokedAt: null, expiresAt: { gt: now }, user: { status: 'ACTIVE' } } }),
      prisma.farm.groupBy({ by: ['status'], _count: { id: true } }),
      prisma.district.groupBy({ by: ['state'], _count: { id: true } }),
      prisma.booking.groupBy({ by: ['status'], _count: { id: true } }),
      prisma.payment.aggregate({
        where: { status: 'CAPTURED' },
        _sum: { amountPaise: true },
        _count: { id: true },
      }),
      prisma.governanceTicket.count({ where: { status: { in: ['OPEN', 'IN_REVIEW'] } } }),
      prisma.farmRevision.count({ where: { status: 'PENDING' } }),
      prisma.farmMedia.count({ where: { moderationStatus: 'PENDING' } }),
      prisma.dDDPSupportRequest.count({ where: { status: 'PENDING' } }),
      prisma.refund.count({ where: { status: { in: ['REQUESTED', 'APPROVED'] } } }),
      prisma.payout.count({ where: { status: { in: ['PENDING', 'APPROVED', 'HELD'] } } }),
    ]);

    const farmCounts = Object.fromEntries(farmsByStatus.map((row) => [row.status, row._count.id]));
    const districtCounts = Object.fromEntries(districtsByState.map((row) => [row.state, row._count.id]));
    const bookingCounts = Object.fromEntries(bookingsByStatus.map((row) => [row.status, row._count.id]));

    return {
      status: services.database === 'up' && services.redis !== 'down' ? 'ok' : 'degraded',
      timestamp: now.toISOString(),
      services,
      users: { total: totalUsers, active: activeUsers, activeSessions },
      districts: {
        live: districtCounts['LIVE'] ?? 0,
        onboarding: districtCounts['ONBOARDING'] ?? 0,
        closed: districtCounts['CLOSED'] ?? 0,
      },
      farms: {
        total: farmsByStatus.reduce((acc, row) => acc + row._count.id, 0),
        published: farmCounts['PUBLISHED'] ?? 0,
        pendingReview: (farmCounts['SUBMITTED'] ?? 0) + (farmCounts['UNDER_REVIEW'] ?? 0),
        pausedOrSuspended: (farmCounts['PAUSED'] ?? 0) + (farmCounts['SUSPENDED'] ?? 0),
        byStatus: farmsByStatus.map((row) => ({ status: row.status, count: row._count.id })),
      },
      bookings: {
        total: bookingsByStatus.reduce((acc, row) => acc + row._count.id, 0),
        confirmed: bookingCounts['CONFIRMED'] ?? 0,
        pendingPayment: bookingCounts['PENDING_PAYMENT'] ?? 0,
        checkedIn: bookingCounts['CHECKED_IN'] ?? 0,
        completed: bookingCounts['COMPLETED'] ?? 0,
        cancelled: bookingCounts['CANCELLED'] ?? 0,
      },
      finance: {
        capturedPaymentsCount: capturedPayments._count.id,
        grossCollectedPaise: capturedPayments._sum.amountPaise ?? 0,
        pendingRefunds,
        pendingPayouts,
      },
      queues: {
        pendingRevisions,
        pendingMedia,
        pendingDddpRequests,
        openTickets,
      },
    };
  }
}
