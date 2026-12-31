import crypto from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import {
  AdminVerificationDecisionRequest,
  AdminVerificationsQuery,
  AmendInspectionRequest,
  CreateDistrictDddpAssignmentRequest,
  DddpVerificationQueueQuery,
  FarmerResubmitCorrectionRequest,
  FarmVerificationStatus,
  InspectionChecklistItemInput,
  SaveInspectionDraftRequest,
  ScheduleInspectionRequest,
  STANDARD_INSPECTION_CHECKLIST_TEMPLATE,
  SubmitDddpVerificationRequest,
  UpdateDistrictDddpAssignmentRequest,
  validateVerificationTransition,
  VERIFICATION_TO_FARM_STATUS_MAP,
  VerificationActorRole,
  VerificationEvidenceMetaRequest,
} from '@ttps/shared';
import { Prisma, PrismaClient } from '../../generated/prisma/client';
import { RequestMeta } from '../auth/auth.service';
import { AuthenticatedUser } from '../auth/auth.types';
import { validateFarmPhotoBuffer } from '../media/image-validator';
import { MEDIA_STORAGE, type MediaStorage } from '../media/media-storage.interface';
import { PrismaService } from '../prisma/prisma.service';
import { DistrictAllocationService } from './district-allocation.service';
import { FarmVerificationNotificationsService } from './farm-verification-notifications.service';

@Injectable()
export class FarmVerificationService {
  constructor(
    @Inject(PrismaService) private readonly prismaService: PrismaService,
    @Inject(MEDIA_STORAGE) private readonly storage: MediaStorage,
    @Inject(DistrictAllocationService) private readonly allocation: DistrictAllocationService,
    @Inject(FarmVerificationNotificationsService)
    private readonly notifications: FarmVerificationNotificationsService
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

  private assertTransition(
    fromStatus: FarmVerificationStatus,
    toStatus: FarmVerificationStatus,
    actorRole: VerificationActorRole,
    remarks?: string | null
  ): void {
    const check = validateVerificationTransition({
      fromStatus,
      toStatus,
      actorRole,
      remarks,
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
  }

  private async ensureVerificationRecord(
    tx: Prisma.TransactionClient,
    farmId: string,
    districtId: string
  ) {
    const existing = await tx.farmVerification.findUnique({ where: { farmId } });
    if (existing) return existing;

    return tx.farmVerification.create({
      data: {
        farmId,
        districtId,
        status: 'DRAFT',
      },
    });
  }

  private async requireDddpFarmAccess(
    prisma: PrismaClient,
    userId: string,
    farmId: string
  ) {
    const auth = await this.allocation.getDddpAuthorizedDistrictIds(prisma, userId);
    if (!auth.dddpProfileId || !auth.isActive) {
      throw new ForbiddenException({
        code: 'DDDP_PROFILE_INACTIVE',
        message: 'An active DDDP profile is required to access farm verification',
      });
    }

    const farm = await prisma.farm.findUnique({
      where: { id: farmId },
      include: {
        district: { select: { id: true, code: true, nameEn: true, nameTa: true, state: true, stateName: true } },
        farmerUser: {
          select: {
            id: true,
            fullName: true,
            phone: true,
            farmerProfile: { select: { displayName: true, bio: true } },
          },
        },
        media: { orderBy: { sortOrder: 'asc' } },
        activities: { orderBy: { createdAt: 'asc' } },
        facilities: { orderBy: { createdAt: 'asc' } },
        foodItems: { orderBy: { createdAt: 'asc' } },
        verification: {
          include: {
            assignedDddpProfile: {
              select: { id: true, dddpCode: true, user: { select: { id: true, fullName: true } } },
            },
            dddpDecidedBy: { select: { id: true, fullName: true } },
            adminDecidedBy: { select: { id: true, fullName: true } },
            publishedBy: { select: { id: true, fullName: true } },
            inspections: {
              orderBy: { createdAt: 'desc' },
              include: {
                inspectorUser: { select: { id: true, fullName: true } },
                checklistItems: { orderBy: [{ category: 'asc' }, { sortOrder: 'asc' }] },
                evidence: { orderBy: { createdAt: 'desc' } },
              },
            },
            history: {
              orderBy: { createdAt: 'desc' },
              include: { actorUser: { select: { id: true, fullName: true } } },
            },
            remarks: {
              orderBy: { createdAt: 'desc' },
              include: { authorUser: { select: { id: true, fullName: true } } },
            },
          },
        },
      },
    });

    if (!farm) {
      throw new NotFoundException({ code: 'FARM_NOT_FOUND', message: 'Farm not found' });
    }

    if (!auth.districtIds.includes(farm.districtId)) {
      throw new ForbiddenException({
        code: 'DDDP_DISTRICT_FORBIDDEN',
        message: 'You are only authorized to inspect farms within your assigned district(s)',
      });
    }

    return {
      dddpProfileId: auth.dddpProfileId,
      districtIds: auth.districtIds,
      farm,
    };
  }

  private buildInitialChecklistItems(farm: {
    facilities: Array<{ id: string; nameEn: string; nameTa: string | null }>;
    activities: Array<{ id: string; nameEn: string; nameTa: string | null }>;
    foodItems: Array<{ id: string; nameEn: string; nameTa: string | null }>;
  }) {
    const items: Array<{
      category:
        | 'IDENTITY_BASIC'
        | 'INFRASTRUCTURE'
        | 'ENVIRONMENT_SURROUNDINGS'
        | 'ACTIVITIES_EXPERIENCES'
        | 'FACILITIES_AMENITIES';
      itemKey: string;
      label: string;
      sourceEntityType: 'SYSTEM' | 'FACILITY' | 'ACTIVITY' | 'FOOD';
      sourceEntityId: string | null;
      sortOrder: number;
    }> = STANDARD_INSPECTION_CHECKLIST_TEMPLATE.map((t) => ({
      category: t.category,
      itemKey: t.itemKey,
      label: t.label,
      sourceEntityType: 'SYSTEM',
      sourceEntityId: null,
      sortOrder: t.sortOrder,
    }));

    let order = 500;
    for (const fac of farm.facilities) {
      items.push({
        category: 'FACILITIES_AMENITIES',
        itemKey: `facility_${fac.id}`,
        label: `Facility: ${fac.nameEn || fac.nameTa || 'Unnamed'}`,
        sourceEntityType: 'FACILITY',
        sourceEntityId: fac.id,
        sortOrder: order++,
      });
    }

    for (const act of farm.activities) {
      items.push({
        category: 'ACTIVITIES_EXPERIENCES',
        itemKey: `activity_${act.id}`,
        label: `Activity: ${act.nameEn || act.nameTa || 'Unnamed'}`,
        sourceEntityType: 'ACTIVITY',
        sourceEntityId: act.id,
        sortOrder: order++,
      });
    }

    for (const food of farm.foodItems) {
      items.push({
        category: 'FACILITIES_AMENITIES',
        itemKey: `food_${food.id}`,
        label: `Food / Dining Item: ${food.nameEn || food.nameTa || 'Unnamed'}`,
        sourceEntityType: 'FOOD',
        sourceEntityId: food.id,
        sortOrder: order++,
      });
    }

    return items;
  }

  private async upsertChecklistItems(
    tx: Prisma.TransactionClient,
    inspectionId: string,
    items: InspectionChecklistItemInput[]
  ) {
    for (const item of items) {
      await tx.farmInspectionChecklist.upsert({
        where: {
          inspectionId_itemKey: {
            inspectionId,
            itemKey: item.itemKey,
          },
        },
        create: {
          inspectionId,
          category: item.category,
          itemKey: item.itemKey,
          label: item.label,
          sourceEntityType: item.sourceEntityType ?? 'SYSTEM',
          sourceEntityId: item.sourceEntityId ?? null,
          result: item.result ?? null,
          comments: item.comments ?? null,
          sortOrder: item.sortOrder ?? 999,
        },
        update: {
          label: item.label,
          result: item.result ?? null,
          comments: item.comments ?? null,
        },
      });
    }
  }

  // ---------------------------------------------------------------------------
  // 1. Farmer Verification Flows
  // ---------------------------------------------------------------------------

  async handleFarmSubmitted(
    farmId: string,
    farmerUserId: string,
    meta: RequestMeta,
    existingTx?: Prisma.TransactionClient
  ) {
    const run = async (tx: Prisma.TransactionClient) => {
      const farm = await tx.farm.findUnique({
        where: { id: farmId },
        select: { id: true, name: true, districtId: true, farmerUserId: true },
      });
      if (!farm) {
        throw new NotFoundException({ code: 'FARM_NOT_FOUND', message: 'Farm not found' });
      }

      const result = await this.allocation.syncFarmVerificationAssignment(tx, {
        farmId: farm.id,
        districtId: farm.districtId,
        actorUserId: farmerUserId,
        actorRole: 'FARMER',
        reason: 'Submitted by farmer for DDDP physical inspection and Admin approval',
      });

      const adminIds = await this.notifications.getActiveAdminUserIds(tx);
      const recipientIds = [...adminIds];
      if (result.resolved) {
        recipientIds.push(result.resolved.dddpUserId);
      }

      await this.notifications.notify(
        {
          userIds: recipientIds,
          eventType: result.resolved ? 'FARM_SUBMITTED' : 'FARM_UNASSIGNED_DDDP',
          title: result.resolved
            ? `New farm submitted: ${farm.name}`
            : `Unassigned DDDP farm submitted: ${farm.name}`,
          body: result.resolved
            ? `${farm.name} has been submitted and automatically assigned to your district verification queue.`
            : `${farm.name} was submitted, but no active DDDP is mapped to its district. Action required in Admin Unassigned queue.`,
          targetType: 'Farm',
          targetId: farm.id,
          actionUrl: result.resolved
            ? `/dddp/verifications/${farm.id}`
            : `/admin/verifications/${farm.id}`,
        },
        tx
      );

      await tx.auditLog.create({
        data: {
          actorUserId: farmerUserId,
          actorRole: 'FARMER',
          action: 'FARM_VERIFICATION_SUBMITTED',
          targetType: 'FarmVerification',
          targetId: result.verification.id,
          newState: {
            status: result.status,
            assignedDddpProfileId: result.resolved?.dddpProfileId ?? null,
          },
          ipAddress: meta.ipAddress ?? null,
        },
      });

      return result;
    };

    if (existingTx) {
      return run(existingTx);
    }
    return this.requireDb().$transaction(run);
  }

  async resubmitAfterCorrections(
    farmerUserId: string,
    farmId: string,
    dto: FarmerResubmitCorrectionRequest,
    meta: RequestMeta
  ) {
    const prisma = this.requireDb();
    const farm = await prisma.farm.findUnique({
      where: { id: farmId },
      include: { verification: true },
    });
    if (!farm) {
      throw new NotFoundException({ code: 'FARM_NOT_FOUND', message: 'Farm not found' });
    }
    if (farm.farmerUserId !== farmerUserId) {
      throw new ForbiddenException({
        code: 'FARM_OWNERSHIP_REQUIRED',
        message: 'You can only resubmit your own farms',
      });
    }

    const currentStatus = (farm.verification?.status ?? 'DRAFT') as FarmVerificationStatus;
    this.assertTransition(currentStatus, 'PENDING_DDDP_VERIFICATION', 'FARMER');

    const result = await prisma.$transaction(async (tx) => {
      const verification = await this.ensureVerificationRecord(tx, farm.id, farm.districtId);

      if (dto.resolvedRemarkIds && dto.resolvedRemarkIds.length > 0) {
        await tx.farmVerificationRemarks.updateMany({
          where: {
            id: { in: dto.resolvedRemarkIds },
            verificationId: verification.id,
          },
          data: { isResolved: true, resolvedAt: new Date() },
        });
      }

      if (dto.farmerResponse?.trim()) {
        await tx.farmVerificationRemarks.create({
          data: {
            verificationId: verification.id,
            farmId: farm.id,
            authorUserId: farmerUserId,
            authorRole: 'FARMER',
            kind: 'FARMER_RESPONSE',
            targetSection: 'CORRECTIONS',
            message: dto.farmerResponse.trim(),
            isResolved: true,
            resolvedAt: new Date(),
          },
        });
      }

      const allocated = await this.allocation.syncFarmVerificationAssignment(tx, {
        farmId: farm.id,
        districtId: farm.districtId,
        actorUserId: farmerUserId,
        actorRole: 'FARMER',
        isReinspection: currentStatus === 'FARMER_CORRECTION_REQUIRED' || currentStatus === 'ADMIN_CHANGES_REQUIRED',
        reason: dto.farmerResponse?.trim() || 'Farmer resubmitted farm after addressing requested changes',
      });

      await tx.farm.update({
        where: { id: farm.id },
        data: {
          status: VERIFICATION_TO_FARM_STATUS_MAP[allocated.status],
          submittedAt: new Date(),
        },
      });

      await tx.auditLog.create({
        data: {
          actorUserId: farmerUserId,
          actorRole: 'FARMER',
          action: 'FARM_CORRECTIONS_RESUBMITTED',
          targetType: 'FarmVerification',
          targetId: allocated.verification.id,
          oldState: { status: currentStatus },
          newState: { status: allocated.status },
          ipAddress: meta.ipAddress ?? null,
        },
      });

      const adminIds = await this.notifications.getActiveAdminUserIds(tx);
      const notifyIds = [...adminIds];
      if (allocated.resolved) notifyIds.push(allocated.resolved.dddpUserId);

      await this.notifications.notify(
        {
          userIds: notifyIds,
          eventType: 'FARM_SUBMITTED',
          title: `Farm resubmitted after corrections: ${farm.name}`,
          body: `${farm.name} has been updated and resubmitted for verification.`,
          targetType: 'Farm',
          targetId: farm.id,
          actionUrl: allocated.resolved
            ? `/dddp/verifications/${farm.id}`
            : `/admin/verifications/${farm.id}`,
        },
        tx
      );

      return allocated;
    });

    return result;
  }

  async getFarmerVerificationDetail(farmerUserId: string, farmId: string) {
    const prisma = this.requireDb();
    const farm = await prisma.farm.findUnique({
      where: { id: farmId },
      select: {
        id: true,
        name: true,
        nameTa: true,
        status: true,
        farmerUserId: true,
        district: { select: { id: true, nameEn: true, nameTa: true, stateName: true } },
        verification: {
          include: {
            assignedDddpProfile: {
              select: {
                id: true,
                dddpCode: true,
                user: { select: { fullName: true } },
              },
            },
            history: {
              orderBy: { createdAt: 'asc' },
              select: {
                id: true,
                fromStatus: true,
                toStatus: true,
                actorRole: true,
                action: true,
                remarks: true,
                createdAt: true,
              },
            },
            remarks: {
              orderBy: { createdAt: 'desc' },
              select: {
                id: true,
                kind: true,
                targetSection: true,
                message: true,
                authorRole: true,
                isResolved: true,
                resolvedAt: true,
                createdAt: true,
              },
            },
            inspections: {
              orderBy: { createdAt: 'desc' },
              take: 3,
              select: {
                id: true,
                status: true,
                scheduledDate: true,
                inspectedAt: true,
                submittedAt: true,
                overallResult: true,
                dddpAction: true,
                rejectionReason: true,
              },
            },
          },
        },
      },
    });

    if (!farm) {
      throw new NotFoundException({ code: 'FARM_NOT_FOUND', message: 'Farm not found' });
    }
    if (farm.farmerUserId !== farmerUserId) {
      throw new ForbiddenException({
        code: 'FARM_OWNERSHIP_REQUIRED',
        message: 'You can only view verification status for your own farms',
      });
    }

    return farm;
  }

  // ---------------------------------------------------------------------------
  // 2. DDDP District Queue & Physical Inspection Flows
  // ---------------------------------------------------------------------------

  async listDddpDistrictFarms(userId: string, query: DddpVerificationQueueQuery) {
    const prisma = this.requireDb();
    const auth = await this.allocation.getDddpAuthorizedDistrictIds(prisma, userId);
    if (!auth.dddpProfileId || !auth.isActive) {
      throw new ForbiddenException({
        code: 'DDDP_PROFILE_INACTIVE',
        message: 'Active DDDP profile required',
      });
    }

    const where: Prisma.FarmWhereInput = {
      districtId: { in: auth.districtIds },
      OR: [
        { verification: { isNot: null } },
        { status: { not: 'DRAFT' } },
      ],
    };

    if (query.status) {
      where.verification = { status: query.status };
    }

    if (query.search?.trim()) {
      const s = query.search.trim();
      where.AND = [
        {
          OR: [
            { name: { contains: s, mode: 'insensitive' } },
            { city: { contains: s, mode: 'insensitive' } },
            { farmerUser: { fullName: { contains: s, mode: 'insensitive' } } },
          ],
        },
      ];
    }

    const [farms, statusCounts] = await Promise.all([
      prisma.farm.findMany({
        where,
        orderBy: { updatedAt: 'desc' },
        include: {
          district: { select: { id: true, code: true, nameEn: true, nameTa: true, stateName: true } },
          farmerUser: {
            select: {
              id: true,
              fullName: true,
              phone: true,
              farmerProfile: { select: { displayName: true } },
            },
          },
          media: { select: { id: true, url: true, isCover: true }, take: 2 },
          _count: { select: { facilities: true, activities: true, foodItems: true } },
          verification: {
            include: {
              inspections: {
                orderBy: { createdAt: 'desc' },
                take: 1,
                select: {
                  id: true,
                  status: true,
                  scheduledDate: true,
                  inspectedAt: true,
                  overallResult: true,
                  dddpAction: true,
                },
              },
            },
          },
        },
      }),
      prisma.farmVerification.groupBy({
        by: ['status'],
        where: { districtId: { in: auth.districtIds } },
        _count: { _all: true },
      }),
    ]);

    return {
      districtIds: auth.districtIds,
      summary: statusCounts.reduce<Record<string, number>>((acc, row) => {
        acc[row.status] = row._count._all;
        return acc;
      }, {}),
      items: farms.map((f) => ({
        id: f.id,
        name: f.name,
        nameTa: f.nameTa,
        city: f.city,
        villageArea: f.villageArea,
        status: f.status,
        verificationStatus: f.verification?.status ?? 'PENDING_DDDP_VERIFICATION',
        submittedAt: f.verification?.submittedAt ?? f.submittedAt,
        updatedAt: f.updatedAt,
        district: f.district,
        farmerName: f.farmerUser.farmerProfile?.displayName || f.farmerUser.fullName || 'Farmer',
        coverUrl: f.media.find((m) => m.isCover)?.url ?? f.media[0]?.url ?? null,
        counts: f._count,
        latestInspection: f.verification?.inspections[0] ?? null,
        verificationId: f.verification?.id ?? null,
      })),
    };
  }

  async getDddpFarmVerificationDetail(userId: string, farmId: string) {
    const prisma = this.requireDb();
    const { farm, dddpProfileId } = await this.requireDddpFarmAccess(prisma, userId, farmId);
    return { dddpProfileId, farm };
  }

  async scheduleInspection(
    userId: string,
    farmId: string,
    dto: ScheduleInspectionRequest,
    meta: RequestMeta
  ) {
    const prisma = this.requireDb();
    const { farm, dddpProfileId } = await this.requireDddpFarmAccess(prisma, userId, farmId);
    const currentStatus = (farm.verification?.status ?? 'PENDING_DDDP_VERIFICATION') as FarmVerificationStatus;

    this.assertTransition(currentStatus, 'INSPECTION_SCHEDULED', 'DDDP');

    return prisma.$transaction(async (tx) => {
      const verification = await this.ensureVerificationRecord(tx, farm.id, farm.districtId);

      const inspection = await tx.farmInspection.create({
        data: {
          farmId: farm.id,
          verificationId: verification.id,
          inspectorUserId: userId,
          inspectorDddpProfileId: dddpProfileId,
          status: 'SCHEDULED',
          scheduledDate: new Date(dto.scheduledDate),
          inspectionNotes: dto.notes ?? null,
        },
      });

      const checklistSeed = this.buildInitialChecklistItems(farm);
      await tx.farmInspectionChecklist.createMany({
        data: checklistSeed.map((item) => ({
          inspectionId: inspection.id,
          ...item,
        })),
        skipDuplicates: true,
      });

      await tx.farmVerification.update({
        where: { id: verification.id },
        data: {
          status: 'INSPECTION_SCHEDULED',
          latestInspectionId: inspection.id,
          assignedDddpProfileId: dddpProfileId,
          assignedDddpUserId: userId,
          assignedAt: verification.assignedAt ?? new Date(),
        },
      });

      await tx.farm.update({
        where: { id: farm.id },
        data: { status: VERIFICATION_TO_FARM_STATUS_MAP.INSPECTION_SCHEDULED },
      });

      await tx.farmVerificationHistory.create({
        data: {
          verificationId: verification.id,
          farmId: farm.id,
          fromStatus: currentStatus,
          toStatus: 'INSPECTION_SCHEDULED',
          actorUserId: userId,
          actorRole: 'DDDP',
          action: 'INSPECTION_SCHEDULED',
          remarks: dto.notes ?? `Physical inspection scheduled for ${dto.scheduledDate}`,
        },
      });

      await this.notifications.notify(
        {
          userIds: [farm.farmerUser.id],
          eventType: 'INSPECTION_SCHEDULED',
          title: `Inspection scheduled for ${farm.name}`,
          body: `Your district DDDP scheduled a physical inspection on ${new Date(dto.scheduledDate).toLocaleDateString('en-IN')}.`,
          targetType: 'Farm',
          targetId: farm.id,
          actionUrl: `/farmer/farms/${farm.id}`,
        },
        tx
      );

      await tx.auditLog.create({
        data: {
          actorUserId: userId,
          actorRole: 'DDDP',
          action: 'FARM_INSPECTION_SCHEDULED',
          targetType: 'FarmInspection',
          targetId: inspection.id,
          newState: { farmId: farm.id, scheduledDate: dto.scheduledDate },
          ipAddress: meta.ipAddress ?? null,
        },
      });

      return inspection;
    });
  }

  async startOrGetInspection(userId: string, farmId: string, meta: RequestMeta) {
    const prisma = this.requireDb();
    const { farm, dddpProfileId } = await this.requireDddpFarmAccess(prisma, userId, farmId);
    const currentStatus = (farm.verification?.status ?? 'PENDING_DDDP_VERIFICATION') as FarmVerificationStatus;

    // Return existing unlocked active inspection if one exists
    const existingActive = farm.verification?.inspections.find((i) => !i.isLocked);
    if (existingActive) {
      return prisma.$transaction(async (tx) => {
        if (existingActive.status === 'SCHEDULED' || existingActive.status === 'DRAFT') {
          await tx.farmInspection.update({
            where: { id: existingActive.id },
            data: { status: 'IN_PROGRESS', startedAt: existingActive.startedAt ?? new Date() },
          });
        }

        // Sync any newly added facilities/activities/food items into the checklist
        const seed = this.buildInitialChecklistItems(farm);
        await tx.farmInspectionChecklist.createMany({
          data: seed.map((item) => ({
            inspectionId: existingActive.id,
            ...item,
          })),
          skipDuplicates: true,
        });

        if (
          currentStatus === 'PENDING_DDDP_VERIFICATION' ||
          currentStatus === 'INSPECTION_SCHEDULED' ||
          currentStatus === 'PENDING_REINSPECTION'
        ) {
          await tx.farmVerification.update({
            where: { id: farm.verification!.id },
            data: {
              status: 'INSPECTION_IN_PROGRESS',
              latestInspectionId: existingActive.id,
            },
          });
          await tx.farm.update({
            where: { id: farm.id },
            data: { status: VERIFICATION_TO_FARM_STATUS_MAP.INSPECTION_IN_PROGRESS },
          });
          await tx.farmVerificationHistory.create({
            data: {
              verificationId: farm.verification!.id,
              farmId: farm.id,
              fromStatus: currentStatus,
              toStatus: 'INSPECTION_IN_PROGRESS',
              actorUserId: userId,
              actorRole: 'DDDP',
              action: 'INSPECTION_STARTED',
              remarks: 'DDDP started physical inspection on site',
            },
          });
        }

        return tx.farmInspection.findUniqueOrThrow({
          where: { id: existingActive.id },
          include: {
            checklistItems: { orderBy: [{ category: 'asc' }, { sortOrder: 'asc' }] },
            evidence: { orderBy: { createdAt: 'desc' } },
          },
        });
      });
    }

    this.assertTransition(currentStatus, 'INSPECTION_IN_PROGRESS', 'DDDP');

    return prisma.$transaction(async (tx) => {
      const verification = await this.ensureVerificationRecord(tx, farm.id, farm.districtId);

      const inspection = await tx.farmInspection.create({
        data: {
          farmId: farm.id,
          verificationId: verification.id,
          inspectorUserId: userId,
          inspectorDddpProfileId: dddpProfileId,
          status: 'IN_PROGRESS',
          startedAt: new Date(),
        },
      });

      const seed = this.buildInitialChecklistItems(farm);
      await tx.farmInspectionChecklist.createMany({
        data: seed.map((item) => ({
          inspectionId: inspection.id,
          ...item,
        })),
        skipDuplicates: true,
      });

      await tx.farmVerification.update({
        where: { id: verification.id },
        data: {
          status: 'INSPECTION_IN_PROGRESS',
          latestInspectionId: inspection.id,
          assignedDddpProfileId: dddpProfileId,
          assignedDddpUserId: userId,
          assignedAt: verification.assignedAt ?? new Date(),
        },
      });

      await tx.farm.update({
        where: { id: farm.id },
        data: { status: VERIFICATION_TO_FARM_STATUS_MAP.INSPECTION_IN_PROGRESS },
      });

      await tx.farmVerificationHistory.create({
        data: {
          verificationId: verification.id,
          farmId: farm.id,
          fromStatus: currentStatus,
          toStatus: 'INSPECTION_IN_PROGRESS',
          actorUserId: userId,
          actorRole: 'DDDP',
          action: 'INSPECTION_STARTED',
          remarks: 'DDDP started physical inspection',
        },
      });

      const adminIds = await this.notifications.getActiveAdminUserIds(tx);
      await this.notifications.notify(
        {
          userIds: [farm.farmerUser.id, ...adminIds],
          eventType: 'INSPECTION_STARTED',
          title: `Inspection started: ${farm.name}`,
          body: `The district DDDP has started the physical inspection for ${farm.name}.`,
          targetType: 'Farm',
          targetId: farm.id,
          actionUrl: `/farmer/farms/${farm.id}`,
        },
        tx
      );

      await tx.auditLog.create({
        data: {
          actorUserId: userId,
          actorRole: 'DDDP',
          action: 'FARM_INSPECTION_STARTED',
          targetType: 'FarmInspection',
          targetId: inspection.id,
          newState: { farmId: farm.id },
          ipAddress: meta.ipAddress ?? null,
        },
      });

      return tx.farmInspection.findUniqueOrThrow({
        where: { id: inspection.id },
        include: {
          checklistItems: { orderBy: [{ category: 'asc' }, { sortOrder: 'asc' }] },
          evidence: { orderBy: { createdAt: 'desc' } },
        },
      });
    });
  }

  async saveInspectionDraft(
    userId: string,
    farmId: string,
    inspectionId: string,
    dto: SaveInspectionDraftRequest
  ) {
    const prisma = this.requireDb();
    await this.requireDddpFarmAccess(prisma, userId, farmId);

    const inspection = await prisma.farmInspection.findUnique({ where: { id: inspectionId } });
    if (!inspection || inspection.farmId !== farmId) {
      throw new NotFoundException({ code: 'INSPECTION_NOT_FOUND', message: 'Inspection not found' });
    }
    if (inspection.isLocked) {
      throw new ConflictException({
        code: 'INSPECTION_LOCKED',
        message: 'Submitted inspection reports are locked and cannot be modified. Request an audited amendment if needed.',
      });
    }

    return prisma.$transaction(async (tx) => {
      await tx.farmInspection.update({
        where: { id: inspectionId },
        data: {
          ...(dto.inspectionLatitude !== undefined ? { inspectionLatitude: dto.inspectionLatitude } : {}),
          ...(dto.inspectionLongitude !== undefined ? { inspectionLongitude: dto.inspectionLongitude } : {}),
          ...(dto.gpsAccuracyMeters !== undefined ? { gpsAccuracyMeters: dto.gpsAccuracyMeters } : {}),
          ...(dto.gpsMatchesFarm !== undefined ? { gpsMatchesFarm: dto.gpsMatchesFarm } : {}),
          ...(dto.inspectedAt !== undefined
            ? { inspectedAt: dto.inspectedAt ? new Date(dto.inspectedAt) : null }
            : {}),
          ...(dto.overallResult !== undefined ? { overallResult: dto.overallResult } : {}),
          ...(dto.inspectionNotes !== undefined ? { inspectionNotes: dto.inspectionNotes } : {}),
          ...(dto.recommendations !== undefined ? { recommendations: dto.recommendations } : {}),
          status: 'IN_PROGRESS',
        },
      });

      if (dto.checklistItems && dto.checklistItems.length > 0) {
        await this.upsertChecklistItems(tx, inspectionId, dto.checklistItems);
      }

      return tx.farmInspection.findUniqueOrThrow({
        where: { id: inspectionId },
        include: {
          checklistItems: { orderBy: [{ category: 'asc' }, { sortOrder: 'asc' }] },
          evidence: { orderBy: { createdAt: 'desc' } },
        },
      });
    });
  }

  async uploadInspectionEvidence(
    userId: string,
    farmId: string,
    inspectionId: string,
    fileBuffer: Buffer,
    metaInput: VerificationEvidenceMetaRequest,
    meta: RequestMeta
  ) {
    const prisma = this.requireDb();
    await this.requireDddpFarmAccess(prisma, userId, farmId);

    const inspection = await prisma.farmInspection.findUnique({ where: { id: inspectionId } });
    if (!inspection || inspection.farmId !== farmId) {
      throw new NotFoundException({ code: 'INSPECTION_NOT_FOUND', message: 'Inspection not found' });
    }
    if (inspection.isLocked) {
      throw new ConflictException({
        code: 'INSPECTION_LOCKED',
        message: 'Cannot upload evidence to a locked submitted inspection report',
      });
    }

    const validated = validateFarmPhotoBuffer(fileBuffer);
    const key = `inspections/${farmId}/${inspectionId}/${crypto.randomUUID()}.${validated.extension}`;
    const stored = await this.storage.putObject({
      key,
      buffer: fileBuffer,
      contentType: validated.mimeType,
    });

    try {
      return await prisma.$transaction(async (tx) => {
        const evidence = await tx.farmInspectionEvidence.create({
          data: {
            inspectionId,
            farmId,
            uploadedById: userId,
            storageKey: stored.key,
            url: stored.url,
            mimeType: validated.mimeType,
            sizeBytes: validated.sizeBytes,
            caption: metaInput.caption ?? null,
            category: metaInput.category ?? null,
            latitude: metaInput.latitude ?? null,
            longitude: metaInput.longitude ?? null,
            capturedAt: metaInput.capturedAt ? new Date(metaInput.capturedAt) : new Date(),
          },
        });

        await tx.auditLog.create({
          data: {
            actorUserId: userId,
            actorRole: 'DDDP',
            action: 'INSPECTION_EVIDENCE_UPLOADED',
            targetType: 'FarmInspectionEvidence',
            targetId: evidence.id,
            newState: { farmId, inspectionId, category: evidence.category },
            ipAddress: meta.ipAddress ?? null,
          },
        });

        return evidence;
      });
    } catch (err) {
      await this.storage.deleteObject(stored.key).catch(() => {});
      throw err;
    }
  }

  async submitDddpVerification(
    userId: string,
    farmId: string,
    inspectionId: string,
    dto: SubmitDddpVerificationRequest,
    meta: RequestMeta
  ) {
    const prisma = this.requireDb();
    const { farm, dddpProfileId } = await this.requireDddpFarmAccess(prisma, userId, farmId);
    const inspection = await prisma.farmInspection.findUnique({ where: { id: inspectionId } });
    if (!inspection || inspection.farmId !== farmId) {
      throw new NotFoundException({ code: 'INSPECTION_NOT_FOUND', message: 'Inspection not found' });
    }
    if (inspection.isLocked) {
      throw new ConflictException({
        code: 'INSPECTION_LOCKED',
        message: 'This inspection report has already been submitted and locked',
      });
    }

    const actionToStatusMap: Record<typeof dto.action, FarmVerificationStatus> = {
      APPROVE_RECOMMEND: 'DDDP_APPROVED_PENDING_ADMIN',
      REJECT_RECOMMEND: 'DDDP_REJECTED',
      REQUEST_CORRECTIONS: 'FARMER_CORRECTION_REQUIRED',
      RECOMMEND_REINSPECTION: 'PENDING_REINSPECTION',
    };
    const toStatus = actionToStatusMap[dto.action];
    const currentStatus = (farm.verification?.status ?? 'INSPECTION_IN_PROGRESS') as FarmVerificationStatus;
    const remarksText =
      dto.rejectionReason?.trim() || dto.remarks?.trim() || dto.inspectionNotes?.trim() || null;

    this.assertTransition(currentStatus, toStatus, 'DDDP', remarksText);

    return prisma.$transaction(async (tx) => {
      const verification = await this.ensureVerificationRecord(tx, farm.id, farm.districtId);

      if (dto.checklistItems && dto.checklistItems.length > 0) {
        await this.upsertChecklistItems(tx, inspectionId, dto.checklistItems);
      }

      const now = new Date();
      const updatedInspection = await tx.farmInspection.update({
        where: { id: inspectionId },
        data: {
          status: 'SUBMITTED',
          isLocked: true,
          submittedAt: now,
          inspectedAt: dto.inspectedAt ? new Date(dto.inspectedAt) : inspection.inspectedAt ?? now,
          ...(dto.inspectionLatitude !== undefined ? { inspectionLatitude: dto.inspectionLatitude } : {}),
          ...(dto.inspectionLongitude !== undefined ? { inspectionLongitude: dto.inspectionLongitude } : {}),
          ...(dto.gpsAccuracyMeters !== undefined ? { gpsAccuracyMeters: dto.gpsAccuracyMeters } : {}),
          ...(dto.gpsMatchesFarm !== undefined ? { gpsMatchesFarm: dto.gpsMatchesFarm } : {}),
          overallResult: dto.overallResult ?? inspection.overallResult ?? 'SATISFACTORY',
          dddpAction: dto.action,
          inspectionNotes: dto.inspectionNotes ?? inspection.inspectionNotes,
          recommendations: dto.recommendations ?? inspection.recommendations,
          rejectionReason: dto.action === 'REJECT_RECOMMEND' ? remarksText : null,
        },
        include: {
          checklistItems: { orderBy: [{ category: 'asc' }, { sortOrder: 'asc' }] },
          evidence: true,
        },
      });

      const updatedVerification = await tx.farmVerification.update({
        where: { id: verification.id },
        data: {
          status: toStatus,
          dddpDecision: dto.action,
          dddpDecidedAt: now,
          dddpDecidedById: userId,
          assignedDddpProfileId: dddpProfileId,
          assignedDddpUserId: userId,
          dddpRemarks: remarksText,
          dddpRecommendations: dto.recommendations ?? null,
          latestInspectionId: inspectionId,
          ...(dto.action === 'REQUEST_CORRECTIONS' ? { correctionCount: { increment: 1 } } : {}),
          ...(dto.action === 'RECOMMEND_REINSPECTION' ? { reinspectionCount: { increment: 1 } } : {}),
        },
      });

      // CRITICAL INVARIANT: Farm.status NEVER becomes APPROVED or PUBLISHED here.
      await tx.farm.update({
        where: { id: farm.id },
        data: { status: VERIFICATION_TO_FARM_STATUS_MAP[toStatus] },
      });

      if (dto.correctionItems && dto.correctionItems.length > 0) {
        await tx.farmVerificationRemarks.createMany({
          data: dto.correctionItems.map((item) => ({
            verificationId: verification.id,
            farmId: farm.id,
            authorUserId: userId,
            authorRole: 'DDDP',
            kind: 'CORRECTION_ITEM',
            targetSection: item.targetSection,
            message: item.message,
          })),
        });
      }

      if (remarksText) {
        await tx.farmVerificationRemarks.create({
          data: {
            verificationId: verification.id,
            farmId: farm.id,
            authorUserId: userId,
            authorRole: 'DDDP',
            kind:
              dto.action === 'REJECT_RECOMMEND'
                ? 'REJECTION_REASON'
                : dto.action === 'REQUEST_CORRECTIONS'
                  ? 'CORRECTION_ITEM'
                  : 'DDDP_OBSERVATION',
            targetSection: 'OVERALL_INSPECTION',
            message: remarksText,
          },
        });
      }

      await tx.farmVerificationHistory.create({
        data: {
          verificationId: verification.id,
          farmId: farm.id,
          fromStatus: currentStatus,
          toStatus,
          actorUserId: userId,
          actorRole: 'DDDP',
          action: `DDDP_${dto.action}`,
          remarks: remarksText,
          metadata: { inspectionId, overallResult: updatedInspection.overallResult },
        },
      });

      await tx.auditLog.create({
        data: {
          actorUserId: userId,
          actorRole: 'DDDP',
          action: `FARM_DDDP_${dto.action}`,
          targetType: 'FarmVerification',
          targetId: verification.id,
          oldState: { status: currentStatus },
          newState: { status: toStatus, inspectionId },
          reason: remarksText,
          ipAddress: meta.ipAddress ?? null,
        },
      });

      const adminIds = await this.notifications.getActiveAdminUserIds(tx);
      if (dto.action === 'APPROVE_RECOMMEND') {
        await this.notifications.notify(
          {
            userIds: [...adminIds, farm.farmerUser.id],
            eventType: 'DDDP_APPROVED',
            title: `DDDP approved & recommended: ${farm.name}`,
            body: `${farm.name} passed DDDP physical inspection and is now pending final Admin approval.`,
            targetType: 'Farm',
            targetId: farm.id,
            actionUrl: `/admin/verifications/${farm.id}`,
          },
          tx
        );
      } else if (dto.action === 'REJECT_RECOMMEND') {
        await this.notifications.notify(
          {
            userIds: [...adminIds, farm.farmerUser.id],
            eventType: 'DDDP_REJECTED',
            title: `DDDP rejected recommendation: ${farm.name}`,
            body: `DDDP flagged ${farm.name}: ${remarksText ?? 'See inspection report.'}`,
            targetType: 'Farm',
            targetId: farm.id,
            actionUrl: `/admin/verifications/${farm.id}`,
          },
          tx
        );
      } else if (dto.action === 'REQUEST_CORRECTIONS') {
        await this.notifications.notify(
          {
            userIds: [farm.farmerUser.id],
            eventType: 'CORRECTION_REQUESTED',
            title: `Corrections requested for ${farm.name}`,
            body: `Please review the DDDP correction checklist and resubmit ${farm.name}.`,
            targetType: 'Farm',
            targetId: farm.id,
            actionUrl: `/farmer/farms/${farm.id}`,
          },
          tx
        );
      } else {
        await this.notifications.notify(
          {
            userIds: [farm.farmerUser.id, ...adminIds],
            eventType: 'REINSPECTION_REQUESTED',
            title: `Reinspection required: ${farm.name}`,
            body: `The DDDP recommended a follow-up reinspection for ${farm.name}.`,
            targetType: 'Farm',
            targetId: farm.id,
            actionUrl: `/admin/verifications/${farm.id}`,
          },
          tx
        );
      }

      return { verification: updatedVerification, inspection: updatedInspection };
    });
  }

  // ---------------------------------------------------------------------------
  // 3. Admin Final Review, Publication & District Mapping Flows
  // ---------------------------------------------------------------------------

  async listAdminVerifications(query: AdminVerificationsQuery) {
    const prisma = this.requireDb();
    const where: Prisma.FarmWhereInput = {};
    const verificationWhere: Prisma.FarmVerificationWhereInput = {};

    if (query.status) {
      verificationWhere.status = query.status;
    }
    if (query.dddpProfileId) {
      verificationWhere.assignedDddpProfileId = query.dddpProfileId;
    }
    if (query.submittedFrom || query.submittedTo) {
      verificationWhere.submittedAt = {
        ...(query.submittedFrom ? { gte: new Date(`${query.submittedFrom}T00:00:00.000Z`) } : {}),
        ...(query.submittedTo ? { lte: new Date(`${query.submittedTo}T23:59:59.999Z`) } : {}),
      };
    }

    if (Object.keys(verificationWhere).length > 0) {
      where.verification = verificationWhere;
    }

    if (query.districtId) where.districtId = query.districtId;
    if (query.stateName) where.district = { stateName: { equals: query.stateName, mode: 'insensitive' } };
    if (query.farmerUserId) where.farmerUserId = query.farmerUserId;
    if (query.search?.trim()) {
      const s = query.search.trim();
      where.OR = [
        { name: { contains: s, mode: 'insensitive' } },
        { city: { contains: s, mode: 'insensitive' } },
        { farmerUser: { fullName: { contains: s, mode: 'insensitive' } } },
      ];
    }

    const skip = (query.page - 1) * query.limit;

    const [items, total, statusGroups] = await Promise.all([
      prisma.farm.findMany({
        where,
        orderBy: { updatedAt: 'desc' },
        skip,
        take: query.limit,
        include: {
          district: { select: { id: true, code: true, nameEn: true, nameTa: true, stateName: true, state: true } },
          farmerUser: {
            select: {
              id: true,
              fullName: true,
              email: true,
              phone: true,
              farmerProfile: { select: { displayName: true } },
            },
          },
          media: { select: { id: true, url: true, isCover: true }, take: 1 },
          verification: {
            include: {
              assignedDddpProfile: {
                select: {
                  id: true,
                  dddpCode: true,
                  user: { select: { id: true, fullName: true } },
                },
              },
              inspections: {
                orderBy: { createdAt: 'desc' },
                take: 1,
                select: {
                  id: true,
                  status: true,
                  overallResult: true,
                  dddpAction: true,
                  submittedAt: true,
                },
              },
            },
          },
        },
      }),
      prisma.farm.count({ where }),
      prisma.farmVerification.groupBy({
        by: ['status'],
        _count: { _all: true },
      }),
    ]);

    return {
      pagination: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / query.limit)),
      },
      summary: statusGroups.reduce<Record<string, number>>((acc, row) => {
        acc[row.status] = row._count._all;
        return acc;
      }, {}),
      items,
    };
  }

  async getAdminVerificationDetail(farmId: string) {
    const prisma = this.requireDb();
    const farm = await prisma.farm.findUnique({
      where: { id: farmId },
      include: {
        district: { select: { id: true, code: true, nameEn: true, nameTa: true, state: true, stateName: true } },
        farmerUser: {
          select: {
            id: true,
            fullName: true,
            email: true,
            phone: true,
            farmerProfile: { select: { displayName: true, bio: true } },
          },
        },
        media: { orderBy: { sortOrder: 'asc' } },
        activities: { orderBy: { createdAt: 'asc' } },
        facilities: { orderBy: { createdAt: 'asc' } },
        foodItems: { orderBy: { createdAt: 'asc' } },
        verification: {
          include: {
            assignedDddpProfile: {
              select: {
                id: true,
                dddpCode: true,
                user: { select: { id: true, fullName: true, email: true, phone: true } },
              },
            },
            dddpDecidedBy: { select: { id: true, fullName: true } },
            adminDecidedBy: { select: { id: true, fullName: true } },
            publishedBy: { select: { id: true, fullName: true } },
            inspections: {
              orderBy: { createdAt: 'desc' },
              include: {
                inspectorUser: { select: { id: true, fullName: true } },
                checklistItems: { orderBy: [{ category: 'asc' }, { sortOrder: 'asc' }] },
                evidence: { orderBy: { createdAt: 'desc' } },
              },
            },
            history: {
              orderBy: { createdAt: 'desc' },
              include: { actorUser: { select: { id: true, fullName: true } } },
            },
            remarks: {
              orderBy: { createdAt: 'desc' },
              include: { authorUser: { select: { id: true, fullName: true } } },
            },
          },
        },
      },
    });

    if (!farm) {
      throw new NotFoundException({ code: 'FARM_NOT_FOUND', message: 'Farm not found' });
    }
    return farm;
  }

  async submitAdminDecision(
    actor: AuthenticatedUser,
    farmId: string,
    dto: AdminVerificationDecisionRequest,
    meta: RequestMeta
  ) {
    if (!actor.roles.includes('ADMIN')) {
      throw new ForbiddenException({
        code: 'ADMIN_ROLE_REQUIRED',
        message: 'Only authorized Admin users can make final farm approval or publication decisions',
      });
    }

    const prisma = this.requireDb();
    const farm = await prisma.farm.findUnique({
      where: { id: farmId },
      include: { verification: true },
    });
    if (!farm) {
      throw new NotFoundException({ code: 'FARM_NOT_FOUND', message: 'Farm not found' });
    }

    const currentStatus = (farm.verification?.status ?? 'PENDING_DDDP_VERIFICATION') as FarmVerificationStatus;
    const actionTargetMap: Record<typeof dto.action, FarmVerificationStatus> = {
      APPROVE: 'APPROVED',
      APPROVE_AND_PUBLISH: 'PUBLISHED',
      PUBLISH: 'PUBLISHED',
      REJECT: 'ADMIN_REJECTED',
      REQUEST_CHANGES: 'ADMIN_CHANGES_REQUIRED',
      REQUIRE_REINSPECTION: 'PENDING_REINSPECTION',
    };
    const toStatus = actionTargetMap[dto.action];

    this.assertTransition(currentStatus, toStatus, 'ADMIN', dto.remarks);

    return prisma.$transaction(async (tx) => {
      const verification = await this.ensureVerificationRecord(tx, farm.id, farm.districtId);
      const now = new Date();

      const updatedVerification = await tx.farmVerification.update({
        where: { id: verification.id },
        data: {
          status: toStatus,
          adminDecision: dto.action,
          adminDecidedAt: now,
          adminDecidedById: actor.userId,
          adminRemarks: dto.remarks?.trim() || null,
          ...(toStatus === 'PUBLISHED'
            ? { publishedAt: now, publishedById: actor.userId }
            : {}),
          ...(dto.action === 'REQUIRE_REINSPECTION'
            ? { reinspectionCount: { increment: 1 } }
            : {}),
          ...(dto.action === 'REQUEST_CHANGES'
            ? { correctionCount: { increment: 1 } }
            : {}),
        },
      });

      const farmUpdate: Prisma.FarmUpdateInput = {
        status: VERIFICATION_TO_FARM_STATUS_MAP[toStatus],
      };
      if (toStatus === 'APPROVED' || toStatus === 'PUBLISHED') {
        farmUpdate.approvedAt = farm.approvedAt ?? now;
      }
      if (toStatus === 'PUBLISHED') {
        farmUpdate.publishedAt = now;
      }
      if (dto.approvedCapacity !== undefined) {
        farmUpdate.approvedCapacity = dto.approvedCapacity;
      }

      await tx.farm.update({
        where: { id: farm.id },
        data: farmUpdate,
      });

      if (dto.changeItems && dto.changeItems.length > 0) {
        await tx.farmVerificationRemarks.createMany({
          data: dto.changeItems.map((item) => ({
            verificationId: verification.id,
            farmId: farm.id,
            authorUserId: actor.userId,
            authorRole: 'ADMIN',
            kind: 'ADMIN_CHANGE_REQUEST',
            targetSection: item.targetSection,
            message: item.message,
          })),
        });
      }

      if (dto.remarks?.trim()) {
        await tx.farmVerificationRemarks.create({
          data: {
            verificationId: verification.id,
            farmId: farm.id,
            authorUserId: actor.userId,
            authorRole: 'ADMIN',
            kind:
              dto.action === 'REJECT'
                ? 'REJECTION_REASON'
                : dto.action === 'REQUEST_CHANGES'
                  ? 'ADMIN_CHANGE_REQUEST'
                  : 'ADMIN_REVIEW_NOTE',
            targetSection: 'ADMIN_DECISION',
            message: dto.remarks.trim(),
          },
        });
      }

      await tx.farmVerificationHistory.create({
        data: {
          verificationId: verification.id,
          farmId: farm.id,
          fromStatus: currentStatus,
          toStatus,
          actorUserId: actor.userId,
          actorRole: 'ADMIN',
          action: `ADMIN_${dto.action}`,
          remarks: dto.remarks?.trim() || null,
          metadata: dto.approvedCapacity ? { approvedCapacity: dto.approvedCapacity } : undefined,
        },
      });

      await tx.auditLog.create({
        data: {
          actorUserId: actor.userId,
          actorRole: 'ADMIN',
          action: `FARM_ADMIN_${dto.action}`,
          targetType: 'FarmVerification',
          targetId: verification.id,
          oldState: { status: currentStatus },
          newState: { status: toStatus, farmStatus: VERIFICATION_TO_FARM_STATUS_MAP[toStatus] },
          reason: dto.remarks?.trim() || null,
          ipAddress: meta.ipAddress ?? null,
        },
      });

      const dddpUserId = verification.assignedDddpUserId;
      if (toStatus === 'APPROVED') {
        await this.notifications.notify(
          {
            userIds: [farm.farmerUserId, ...(dddpUserId ? [dddpUserId] : [])],
            eventType: 'ADMIN_APPROVED',
            title: `Farm approved by Admin: ${farm.name}`,
            body: `${farm.name} received final Admin approval and is ready for publication.`,
            targetType: 'Farm',
            targetId: farm.id,
            actionUrl: `/farmer/farms/${farm.id}`,
          },
          tx
        );
      } else if (toStatus === 'PUBLISHED') {
        await this.notifications.notify(
          {
            userIds: [farm.farmerUserId, ...(dddpUserId ? [dddpUserId] : [])],
            eventType: 'FARM_PUBLISHED',
            title: `Farm is now LIVE: ${farm.name}`,
            body: `Congratulations! ${farm.name} has been approved by Admin and published for customer discovery.`,
            targetType: 'Farm',
            targetId: farm.id,
            actionUrl: `/farmer/farms/${farm.id}`,
          },
          tx
        );
      } else if (toStatus === 'ADMIN_REJECTED') {
        await this.notifications.notify(
          {
            userIds: [farm.farmerUserId, ...(dddpUserId ? [dddpUserId] : [])],
            eventType: 'ADMIN_REJECTED',
            title: `Farm rejected by Admin: ${farm.name}`,
            body: `Admin decision on ${farm.name}: ${dto.remarks ?? 'See portal for details.'}`,
            targetType: 'Farm',
            targetId: farm.id,
            actionUrl: `/farmer/farms/${farm.id}`,
          },
          tx
        );
      } else if (toStatus === 'ADMIN_CHANGES_REQUIRED') {
        await this.notifications.notify(
          {
            userIds: [farm.farmerUserId, ...(dddpUserId ? [dddpUserId] : [])],
            eventType: 'ADMIN_CHANGES_REQUIRED',
            title: `Changes requested by Admin: ${farm.name}`,
            body: `Please update ${farm.name} based on Admin feedback and resubmit.`,
            targetType: 'Farm',
            targetId: farm.id,
            actionUrl: `/farmer/farms/${farm.id}`,
          },
          tx
        );
      }

      return updatedVerification;
    });
  }

  async amendInspection(
    actor: AuthenticatedUser,
    farmId: string,
    inspectionId: string,
    dto: AmendInspectionRequest,
    meta: RequestMeta
  ) {
    const prisma = this.requireDb();
    const original = await prisma.farmInspection.findUnique({
      where: { id: inspectionId },
      include: { checklistItems: true },
    });
    if (!original || original.farmId !== farmId) {
      throw new NotFoundException({ code: 'INSPECTION_NOT_FOUND', message: 'Inspection not found' });
    }

    return prisma.$transaction(async (tx) => {
      await tx.farmInspection.update({
        where: { id: inspectionId },
        data: { status: 'AMENDED' },
      });

      const amended = await tx.farmInspection.create({
        data: {
          farmId: original.farmId,
          verificationId: original.verificationId,
          inspectorUserId: original.inspectorUserId,
          inspectorDddpProfileId: original.inspectorDddpProfileId,
          status: 'IN_PROGRESS',
          isLocked: false,
          amendmentOfId: original.id,
          amendmentReason: dto.amendmentReason,
          inspectionLatitude: original.inspectionLatitude,
          inspectionLongitude: original.inspectionLongitude,
          gpsAccuracyMeters: original.gpsAccuracyMeters,
          gpsMatchesFarm: original.gpsMatchesFarm,
          inspectionNotes: original.inspectionNotes,
          recommendations: original.recommendations,
        },
      });

      if (original.checklistItems.length > 0) {
        await tx.farmInspectionChecklist.createMany({
          data: original.checklistItems.map((item) => ({
            inspectionId: amended.id,
            category: item.category,
            itemKey: item.itemKey,
            label: item.label,
            sourceEntityType: item.sourceEntityType,
            sourceEntityId: item.sourceEntityId,
            result: item.result,
            comments: item.comments,
            sortOrder: item.sortOrder,
          })),
        });
      }

      await tx.farmVerificationHistory.create({
        data: {
          verificationId: original.verificationId,
          farmId,
          fromStatus: 'DDDP_APPROVED_PENDING_ADMIN',
          toStatus: 'PENDING_REINSPECTION',
          actorUserId: actor.userId,
          actorRole: actor.roles.join(','),
          action: 'INSPECTION_AMENDED',
          remarks: dto.amendmentReason,
        },
      });

      await tx.farmVerification.update({
        where: { id: original.verificationId },
        data: { status: 'PENDING_REINSPECTION', latestInspectionId: amended.id },
      });

      await tx.auditLog.create({
        data: {
          actorUserId: actor.userId,
          actorRole: actor.roles.join(','),
          action: 'FARM_INSPECTION_AMENDED',
          targetType: 'FarmInspection',
          targetId: amended.id,
          oldState: { originalInspectionId: original.id },
          newState: { amendmentReason: dto.amendmentReason },
          ipAddress: meta.ipAddress ?? null,
        },
      });

      return amended;
    });
  }

  // ---------------------------------------------------------------------------
  // 4. District-to-DDDP Automatic Allocation Mappings (Admin)
  // ---------------------------------------------------------------------------

  async listDistrictDddpMappings() {
    const prisma = this.requireDb();
    return prisma.districtDDDPAssignment.findMany({
      orderBy: [{ stateName: 'asc' }, { district: { nameEn: 'asc' } }, { status: 'asc' }],
      include: {
        district: { select: { id: true, code: true, nameEn: true, nameTa: true, stateName: true, state: true } },
        dddpProfile: {
          select: {
            id: true,
            dddpCode: true,
            status: true,
            user: { select: { id: true, fullName: true, email: true, phone: true } },
          },
        },
      },
    });
  }

  async createDistrictDddpMapping(
    actor: AuthenticatedUser,
    dto: CreateDistrictDddpAssignmentRequest,
    meta: RequestMeta
  ) {
    const prisma = this.requireDb();
    const [district, profile] = await Promise.all([
      prisma.district.findUnique({ where: { id: dto.districtId } }),
      prisma.dDDPProfile.findUnique({ where: { id: dto.dddpProfileId } }),
    ]);
    if (!district) {
      throw new NotFoundException({ code: 'DISTRICT_NOT_FOUND', message: 'District not found' });
    }
    if (!profile) {
      throw new NotFoundException({ code: 'DDDP_NOT_FOUND', message: 'DDDP profile not found' });
    }

    return prisma.$transaction(async (tx) => {
      const mapping = await tx.districtDDDPAssignment.create({
        data: {
          stateName: dto.stateName || district.stateName || 'Tamil Nadu',
          districtId: dto.districtId,
          dddpProfileId: dto.dddpProfileId,
          dddpUserId: profile.userId,
          status: 'ACTIVE',
          effectiveFrom: dto.effectiveFrom ? new Date(dto.effectiveFrom) : new Date(),
          effectiveTo: dto.effectiveTo ? new Date(dto.effectiveTo) : null,
          assignedById: actor.userId,
        },
        include: {
          district: { select: { id: true, code: true, nameEn: true, nameTa: true, stateName: true } },
          dddpProfile: {
            select: {
              id: true,
              dddpCode: true,
              user: { select: { id: true, fullName: true } },
            },
          },
        },
      });

      const reconciled = await this.allocation.reconcileDistrictVerifications(
        tx,
        dto.districtId,
        actor.userId,
        'ADMIN'
      );

      await tx.auditLog.create({
        data: {
          actorUserId: actor.userId,
          actorRole: 'ADMIN',
          action: 'DISTRICT_DDDP_MAPPING_CREATED',
          targetType: 'DistrictDDDPAssignment',
          targetId: mapping.id,
          newState: {
            districtId: dto.districtId,
            dddpProfileId: dto.dddpProfileId,
            reconciled,
          },
          ipAddress: meta.ipAddress ?? null,
        },
      });

      return { mapping, reconciled };
    });
  }

  async updateDistrictDddpMapping(
    actor: AuthenticatedUser,
    mappingId: string,
    dto: UpdateDistrictDddpAssignmentRequest,
    meta: RequestMeta
  ) {
    const prisma = this.requireDb();
    const existing = await prisma.districtDDDPAssignment.findUnique({ where: { id: mappingId } });
    if (!existing) {
      throw new NotFoundException({ code: 'MAPPING_NOT_FOUND', message: 'District DDDP mapping not found' });
    }

    return prisma.$transaction(async (tx) => {
      const updated = await tx.districtDDDPAssignment.update({
        where: { id: mappingId },
        data: {
          status: dto.status,
          effectiveTo: dto.effectiveTo ? new Date(dto.effectiveTo) : existing.effectiveTo,
          endReason: dto.reason ?? existing.endReason,
        },
      });

      const reconciled = await this.allocation.reconcileDistrictVerifications(
        tx,
        existing.districtId,
        actor.userId,
        'ADMIN'
      );

      await tx.auditLog.create({
        data: {
          actorUserId: actor.userId,
          actorRole: 'ADMIN',
          action: 'DISTRICT_DDDP_MAPPING_UPDATED',
          targetType: 'DistrictDDDPAssignment',
          targetId: mappingId,
          oldState: { status: existing.status },
          newState: { status: dto.status, reconciled },
          reason: dto.reason ?? null,
          ipAddress: meta.ipAddress ?? null,
        },
      });

      return { mapping: updated, reconciled };
    });
  }

  async retryDistrictAllocation(actor: AuthenticatedUser, farmId: string, meta: RequestMeta) {
    const prisma = this.requireDb();
    const farm = await prisma.farm.findUnique({ where: { id: farmId } });
    if (!farm) {
      throw new NotFoundException({ code: 'FARM_NOT_FOUND', message: 'Farm not found' });
    }

    return prisma.$transaction(async (tx) => {
      const res = await this.allocation.syncFarmVerificationAssignment(tx, {
        farmId: farm.id,
        districtId: farm.districtId,
        actorUserId: actor.userId,
        actorRole: 'ADMIN',
        reason: 'Manual retry of automatic district DDDP allocation',
      });

      await tx.auditLog.create({
        data: {
          actorUserId: actor.userId,
          actorRole: 'ADMIN',
          action: 'FARM_AUTO_ALLOCATION_RETRIED',
          targetType: 'FarmVerification',
          targetId: res.verification.id,
          newState: { status: res.status, assignedDddpProfileId: res.resolved?.dddpProfileId ?? null },
          ipAddress: meta.ipAddress ?? null,
        },
      });

      return res;
    });
  }

  // ---------------------------------------------------------------------------
  // 5. In-App Notifications
  // ---------------------------------------------------------------------------

  async listMyNotifications(userId: string) {
    const prisma = this.requireDb();
    const [items, unreadCount] = await Promise.all([
      prisma.notification.findMany({
        where: { userId },
        orderBy: { createdAt: 'desc' },
        take: 50,
      }),
      prisma.notification.count({
        where: { userId, isRead: false },
      }),
    ]);
    return { unreadCount, items };
  }

  async markNotificationRead(userId: string, notificationId: string) {
    const prisma = this.requireDb();
    return prisma.notification.updateMany({
      where: { id: notificationId, userId },
      data: { isRead: true, readAt: new Date() },
    });
  }

  async markAllNotificationsRead(userId: string) {
    const prisma = this.requireDb();
    return prisma.notification.updateMany({
      where: { userId, isRead: false },
      data: { isRead: true, readAt: new Date() },
    });
  }
}
