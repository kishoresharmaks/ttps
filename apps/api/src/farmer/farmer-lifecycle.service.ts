import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import {
  evaluateFarmReadiness,
  FarmerCapacityRequest,
  FarmerDddpRequest,
  FarmStatus,
  validateFarmTransition,
} from '@ttps/shared';
import { PrismaClientKnownRequestError } from '@prisma/client/runtime/client';
import type { PrismaClient } from '../../generated/prisma/client';
import { RequestMeta } from '../auth/auth.service';
import { FarmVerificationService } from '../farm-verification/farm-verification.service';
import { PrismaService } from '../prisma/prisma.service';
import {
  executeOwnerCloneRejectedFarm,
  executeOwnerPauseFarm,
  executeOwnerResumeFarm,
} from './farm-lifecycle-ops.util';
import { FarmerFarmsService } from './farmer-farms.service';

@Injectable()
export class FarmerLifecycleService {
  constructor(
    @Inject(PrismaService) private readonly prismaService: PrismaService,
    @Inject(FarmerFarmsService) private readonly farmsService: FarmerFarmsService,
    @Inject(FarmVerificationService) private readonly verificationService: FarmVerificationService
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
    fromStatus: FarmStatus,
    toStatus: FarmStatus,
    actorUserId: string,
    pausedByUserId?: string | null
  ): void {
    const check = validateFarmTransition({
      fromStatus,
      toStatus,
      actorKind: 'FARMER',
      actorUserId,
      pausedByUserId,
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

  private evaluateReadiness(farm: {
    name: string;
    nameTa: string | null;
    address: string | null;
    villageArea: string | null;
    city: string | null;
    district: { state: string };
    media: Array<unknown>;
  }) {
    return evaluateFarmReadiness(farm);
  }

  async getPreview(farmerUserId: string, farmId: string) {
    const prisma = this.requireDb();
    await this.farmsService.requireOwnedFarm(prisma, farmId, farmerUserId);

    const farm = await prisma.farm.findUniqueOrThrow({
      where: { id: farmId },
      include: {
        district: { select: { id: true, code: true, nameEn: true, nameTa: true, state: true } },
        activities: { orderBy: { createdAt: 'asc' } },
        facilities: { orderBy: { createdAt: 'asc' } },
        foodItems: { orderBy: { createdAt: 'asc' } },
        media: { orderBy: { sortOrder: 'asc' } },
      },
    });

    const readiness = this.evaluateReadiness(farm);

    return {
      farmId: farm.id,
      slug: farm.slug,
      status: farm.status,
      readiness,
      preview: {
        name: farm.name,
        nameTa: farm.nameTa,
        story: farm.story,
        storyTa: farm.storyTa,
        description: farm.description,
        descriptionTa: farm.descriptionTa,
        district: farm.district,
        address: farm.address,
        villageArea: farm.villageArea,
        city: farm.city,
        taluk: farm.taluk,
        pincode: farm.pincode,
        areaAcres: farm.areaAcres,
        carAccess: farm.carAccess,
        vanAccess: farm.vanAccess,
        busAccess: farm.busAccess,
        groupVisitSuitable: farm.groupVisitSuitable,
        hasDining: farm.hasDining,
        hasFarmStay: farm.hasFarmStay,
        farmStaySummary: farm.farmStaySummary,
        suggestedCapacity: farm.suggestedCapacity,
        approvedCapacity: farm.approvedCapacity,
        publicContactPhone: farm.publicContactConsent ? farm.publicContactPhone : null,
        publicContactWhatsapp: farm.publicContactConsent ? farm.publicContactWhatsapp : null,
        activities: farm.activities,
        facilities: farm.facilities,
        foodItems: farm.foodItems,
        media: farm.media,
      },
    };
  }

  async submitFarm(farmerUserId: string, farmId: string, meta: RequestMeta) {
    const prisma = this.requireDb();
    await this.farmsService.requireOwnedFarm(prisma, farmId, farmerUserId);

    const farm = await prisma.farm.findUniqueOrThrow({
      where: { id: farmId },
      include: {
        district: { select: { state: true } },
        media: { select: { id: true } },
      },
    });

    this.assertTransition(farm.status as FarmStatus, 'SUBMITTED', farmerUserId);

    if (farm.district.state === 'CLOSED') {
      throw new BadRequestException({
        code: 'DISTRICT_CLOSED',
        message: 'Cannot submit a farm in a closed district',
      });
    }

    const readiness = this.evaluateReadiness(farm);
    if (!readiness.ready) {
      throw new BadRequestException({
        code: 'FARM_INCOMPLETE_FOR_SUBMISSION',
        message: 'Complete required farm name, location, and at least one photo before submitting',
        missing: readiness.missing,
      });
    }

    return prisma.$transaction(async (tx) => {
      const updated = await tx.farm.update({
        where: { id: farmId },
        data: {
          status: 'SUBMITTED',
          submittedAt: new Date(),
        },
      });

      await tx.verificationReview.create({
        data: {
          farmId,
          reviewerId: farmerUserId,
          fromStatus: farm.status,
          toStatus: 'SUBMITTED',
          reason: 'Submitted by farmer for TTPS verification',
        },
      });

      await tx.auditLog.create({
        data: {
          actorUserId: farmerUserId,
          actorRole: 'FARMER',
          action: 'FARM_SUBMITTED',
          targetType: 'Farm',
          targetId: farmId,
          oldState: { status: farm.status },
          newState: { status: 'SUBMITTED' },
          ipAddress: meta.ipAddress ?? null,
        },
      });

      await this.verificationService.handleFarmSubmitted(farmId, farmerUserId, meta, tx);

      return updated;
    });
  }

  async getFarmStatus(farmerUserId: string, farmId: string) {
    const prisma = this.requireDb();
    await this.farmsService.requireOwnedFarm(prisma, farmId, farmerUserId);

    const farm = await prisma.farm.findUniqueOrThrow({
      where: { id: farmId },
      select: {
        id: true,
        farmerUserId: true,
        status: true,
        submittedAt: true,
        approvedAt: true,
        publishedAt: true,
        pausedByUserId: true,
        suggestedCapacity: true,
        approvedCapacity: true,
        verificationReviews: {
          orderBy: { createdAt: 'desc' },
          select: {
            id: true,
            fromStatus: true,
            toStatus: true,
            reason: true,
            createdAt: true,
          },
        },
        capacityReviews: {
          orderBy: { createdAt: 'desc' },
          select: {
            id: true,
            suggestedCapacity: true,
            approvedCapacity: true,
            status: true,
            reason: true,
            createdAt: true,
            reviewedAt: true,
          },
        },
        revisions: {
          orderBy: { createdAt: 'desc' },
          take: 15,
          select: {
            id: true,
            submittedById: true,
            payload: true,
            status: true,
            reviewReason: true,
            reviewedAt: true,
            createdAt: true,
            submittedBy: {
              select: { id: true, fullName: true },
            },
          },
        },
        dddpSupportRequests: {
          orderBy: { createdAt: 'desc' },
          select: {
            id: true,
            status: true,
            notes: true,
            createdAt: true,
          },
        },
        dddpAssignments: {
          where: { isActive: true },
          take: 1,
          select: {
            id: true,
            assignedAt: true,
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

    return {
      ...farm,
      canFarmerResume: farm.status === 'PAUSED' && farm.pausedByUserId === farmerUserId,
    };
  }

  async pauseFarm(farmerUserId: string, farmId: string, meta: RequestMeta) {
    const prisma = this.requireDb();
    const farm = await this.farmsService.requireOwnedFarm(prisma, farmId, farmerUserId);
    return executeOwnerPauseFarm(prisma, {
      farm,
      actorUserId: farmerUserId,
      actorRole: 'FARMER',
      reason: 'Paused by farmer',
      meta,
    });
  }

  async resumeFarm(farmerUserId: string, farmId: string, meta: RequestMeta) {
    const prisma = this.requireDb();
    const farm = await this.farmsService.requireOwnedFarm(prisma, farmId, farmerUserId);
    return executeOwnerResumeFarm(prisma, {
      farm,
      actorUserId: farmerUserId,
      actorRole: 'FARMER',
      reason: 'Resumed by farmer',
      meta,
    });
  }

  async cloneRejectedToDraft(farmerUserId: string, farmId: string, meta: RequestMeta) {
    const prisma = this.requireDb();
    await this.farmsService.requireOwnedFarm(prisma, farmId, farmerUserId);
    return executeOwnerCloneRejectedFarm(prisma, {
      farmId,
      actorUserId: farmerUserId,
      actorRole: 'FARMER',
      resetPublicContactConsent: false,
      meta,
    });
  }

  async requestCapacity(
    farmerUserId: string,
    farmId: string,
    dto: FarmerCapacityRequest,
    meta: RequestMeta
  ) {
    const prisma = this.requireDb();
    const farm = await this.farmsService.requireOwnedFarm(prisma, farmId, farmerUserId);
    if (farm.status === 'REJECTED' || farm.status === 'SUSPENDED') {
      throw new ConflictException({
        code: 'CAPACITY_REQUEST_DISALLOWED_IN_STATUS',
        message: `Cannot request capacity changes when farm is ${farm.status}`,
      });
    }

    return prisma.$transaction(async (tx) => {
      await tx.capacityReview.updateMany({
        where: { farmId, status: 'PENDING' },
        data: {
          status: 'REJECTED',
          reason: 'Superseded by newer capacity request',
          reviewedAt: new Date(),
        },
      });

      const updatedFarm = await tx.farm.update({
        where: { id: farmId },
        data: { suggestedCapacity: dto.suggestedCapacity },
      });

      const review = await tx.capacityReview.create({
        data: {
          farmId,
          requestedById: farmerUserId,
          suggestedCapacity: dto.suggestedCapacity,
          status: 'PENDING',
          reason: dto.reason ?? null,
        },
      });

      await tx.auditLog.create({
        data: {
          actorUserId: farmerUserId,
          actorRole: 'FARMER',
          action: 'FARM_CAPACITY_REQUESTED',
          targetType: 'Farm',
          targetId: farmId,
          oldState: {
            suggestedCapacity: farm.suggestedCapacity,
            approvedCapacity: farm.approvedCapacity,
          },
          newState: {
            suggestedCapacity: dto.suggestedCapacity,
            approvedCapacity: farm.approvedCapacity,
            capacityReviewId: review.id,
          },
          ipAddress: meta.ipAddress ?? null,
        },
      });

      return {
        farm: updatedFarm,
        capacityReview: review,
      };
    });
  }

  async requestDddpSupport(
    farmerUserId: string,
    farmId: string,
    dto: FarmerDddpRequest,
    meta: RequestMeta
  ) {
    const prisma = this.requireDb();
    const farm = await this.farmsService.requireOwnedFarm(prisma, farmId, farmerUserId);
    if (farm.status === 'REJECTED' || farm.status === 'SUSPENDED') {
      throw new ConflictException({
        code: 'DDDP_REQUEST_DISALLOWED_IN_STATUS',
        message: `Cannot request DDDP support when farm is ${farm.status}`,
      });
    }

    try {
      return await prisma.$transaction(async (tx) => {
        const existingPending = await tx.dDDPSupportRequest.findFirst({
          where: { farmId, status: 'PENDING' },
        });
        if (existingPending) {
          throw new ConflictException({
            code: 'DDDP_REQUEST_ALREADY_PENDING',
            message: 'A DDDP support request is already pending for this farm',
          });
        }

        const created = await tx.dDDPSupportRequest.create({
          data: {
            farmId,
            requestedById: farmerUserId,
            notes: dto.notes ?? null,
            status: 'PENDING',
          },
        });

        await tx.auditLog.create({
          data: {
            actorUserId: farmerUserId,
            actorRole: 'FARMER',
            action: 'FARM_DDDP_REQUESTED',
            targetType: 'Farm',
            targetId: farmId,
            newState: {
              requestId: created.id,
              districtId: farm.districtId,
              notes: created.notes,
            },
            ipAddress: meta.ipAddress ?? null,
          },
        });

        return created;
      });
    } catch (error) {
      if (error instanceof PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException({
          code: 'DDDP_REQUEST_ALREADY_PENDING',
          message: 'A DDDP support request is already pending for this farm',
        });
      }
      throw error;
    }
  }
}
