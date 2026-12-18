import crypto from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
} from '@nestjs/common';
import {
  FarmStatus,
  LifecycleActorKind,
  ReplaceFarmActivitiesRequest,
  ReplaceFarmFacilitiesRequest,
  ReplaceFarmFoodItemsRequest,
  validateFarmTransition,
} from '@ttps/shared';
import type { Farm, Prisma, PrismaClient } from '../../generated/prisma/client';
import type { RequestMeta } from '../auth/auth.service';

export const OFFERINGS_EDITABLE_STATUSES: readonly FarmStatus[] = [
  'DRAFT',
  'CORRECTION_REQUESTED',
  'PUBLISHED',
];

export function assertOwnerFarmTransition(
  fromStatus: FarmStatus,
  toStatus: FarmStatus,
  actorUserId: string,
  pausedByUserId?: string | null,
  actorKind: LifecycleActorKind = 'FARMER'
): void {
  const check = validateFarmTransition({
    fromStatus,
    toStatus,
    actorKind,
    actorUserId,
    pausedByUserId,
  });
  if (!check.ok) {
    if (check.httpStatus === 403) {
      throw new ForbiddenException({ code: check.code, message: check.message });
    }
    throw new ConflictException({ code: check.code, message: check.message });
  }
}

export async function executeOwnerPauseFarm(
  prisma: PrismaClient,
  params: {
    farm: Pick<Farm, 'id' | 'status' | 'pausedByUserId'>;
    actorUserId: string;
    actorRole: 'FARMER' | 'FRANCHISE_PARTNER' | 'INDEPENDENT_PARTNER';
    reason: string;
    meta: RequestMeta;
  }
) {
  const { farm, actorUserId, actorRole, reason, meta } = params;
  assertOwnerFarmTransition(
    farm.status as FarmStatus,
    'PAUSED',
    actorUserId,
    farm.pausedByUserId
  );

  return prisma.$transaction(async (tx) => {
    const updated = await tx.farm.update({
      where: { id: farm.id },
      data: {
        status: 'PAUSED',
        pausedByUserId: actorUserId,
      },
    });

    await tx.verificationReview.create({
      data: {
        farmId: farm.id,
        reviewerId: actorUserId,
        fromStatus: farm.status,
        toStatus: 'PAUSED',
        reason,
      },
    });

    await tx.auditLog.create({
      data: {
        actorUserId,
        actorRole,
        action: 'FARM_PAUSED',
        targetType: 'Farm',
        targetId: farm.id,
        oldState: { status: farm.status },
        newState: { status: 'PAUSED' },
        ipAddress: meta.ipAddress ?? null,
      },
    });

    return updated;
  });
}

export async function executeOwnerResumeFarm(
  prisma: PrismaClient,
  params: {
    farm: Pick<Farm, 'id' | 'status' | 'pausedByUserId'>;
    actorUserId: string;
    actorRole: 'FARMER' | 'FRANCHISE_PARTNER' | 'INDEPENDENT_PARTNER';
    reason: string;
    meta: RequestMeta;
  }
) {
  const { farm, actorUserId, actorRole, reason, meta } = params;
  assertOwnerFarmTransition(
    farm.status as FarmStatus,
    'PUBLISHED',
    actorUserId,
    farm.pausedByUserId
  );

  return prisma.$transaction(async (tx) => {
    const updated = await tx.farm.update({
      where: { id: farm.id },
      data: {
        status: 'PUBLISHED',
        pausedByUserId: null,
      },
    });

    await tx.verificationReview.create({
      data: {
        farmId: farm.id,
        reviewerId: actorUserId,
        fromStatus: farm.status,
        toStatus: 'PUBLISHED',
        reason,
      },
    });

    await tx.auditLog.create({
      data: {
        actorUserId,
        actorRole,
        action: 'FARM_RESUMED',
        targetType: 'Farm',
        targetId: farm.id,
        oldState: { status: farm.status },
        newState: { status: 'PUBLISHED' },
        ipAddress: meta.ipAddress ?? null,
      },
    });

    return updated;
  });
}

export async function executeOwnerCloneRejectedFarm(
  prisma: PrismaClient,
  params: {
    farmId: string;
    actorUserId: string;
    actorRole: 'FARMER' | 'FRANCHISE_PARTNER' | 'INDEPENDENT_PARTNER';
    resetPublicContactConsent: boolean;
    meta: RequestMeta;
  }
) {
  const { farmId, actorUserId, actorRole, resetPublicContactConsent, meta } = params;
  const source = await prisma.farm.findUniqueOrThrow({
    where: { id: farmId },
    include: {
      district: { select: { state: true } },
      activities: true,
      facilities: true,
      foodItems: true,
    },
  });

  if (source.status !== 'REJECTED') {
    throw new ConflictException({
      code: 'INVALID_STATUS_TRANSITION',
      message: 'Only REJECTED farms can be cloned into a new DRAFT copy',
    });
  }

  if (source.district.state === 'CLOSED') {
    throw new BadRequestException({
      code: 'DISTRICT_CLOSED',
      message: 'Cannot create a new draft in a closed district',
    });
  }

  const baseSlug = source.name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  const slug = `${baseSlug || 'farm'}-${crypto.randomBytes(3).toString('hex')}`;

  return prisma.$transaction(async (tx) => {
    const cloned = await tx.farm.create({
      data: {
        slug,
        farmerUserId: actorUserId,
        districtId: source.districtId,
        partnerType: source.partnerType,
        partnerBrandName: source.partnerBrandName,
        categoryCode: source.categoryCode,
        name: source.name,
        nameTa: source.nameTa,
        story: source.story,
        storyTa: source.storyTa,
        description: source.description,
        descriptionTa: source.descriptionTa,
        ownerRelationship: source.ownerRelationship,
        address: source.address,
        villageArea: source.villageArea,
        city: source.city,
        taluk: source.taluk,
        pincode: source.pincode,
        latitude: source.latitude,
        longitude: source.longitude,
        areaAcres: source.areaAcres,
        hasWell: source.hasWell,
        hasPumpSet: source.hasPumpSet,
        hasFencing: source.hasFencing,
        parkingInfo: source.parkingInfo,
        vehicleCapacity: source.vehicleCapacity,
        diningAreaInfo: source.diningAreaInfo,
        bathroomCount: source.bathroomCount,
        toiletCount: source.toiletCount,
        restingRoomCount: source.restingRoomCount,
        roadAccessInfo: source.roadAccessInfo,
        carAccess: source.carAccess,
        vanAccess: source.vanAccess,
        busAccess: source.busAccess,
        groupVisitSuitable: source.groupVisitSuitable,
        hasDining: source.hasDining,
        hasFarmStay: source.hasFarmStay,
        farmStaySummary: source.farmStaySummary,
        suggestedCapacity: source.suggestedCapacity,
        publicContactPhone: source.publicContactPhone,
        publicContactWhatsapp: source.publicContactWhatsapp,
        publicContactConsent: resetPublicContactConsent ? false : source.publicContactConsent,
        publicContactConsentAt: resetPublicContactConsent ? null : source.publicContactConsentAt,
        sourceRejectedFarmId: source.id,
        status: 'DRAFT',
      },
    });

    if (source.activities.length > 0) {
      await tx.farmActivity.createMany({
        data: source.activities.map((a) => ({
          farmId: cloned.id,
          nameEn: a.nameEn,
          nameTa: a.nameTa,
          descriptionEn: a.descriptionEn,
          descriptionTa: a.descriptionTa,
        })),
      });
    }
    if (source.facilities.length > 0) {
      await tx.farmFacility.createMany({
        data: source.facilities.map((f) => ({
          farmId: cloned.id,
          nameEn: f.nameEn,
          nameTa: f.nameTa,
          descriptionEn: f.descriptionEn,
          descriptionTa: f.descriptionTa,
        })),
      });
    }
    if (source.foodItems.length > 0) {
      await tx.farmFoodItem.createMany({
        data: source.foodItems.map((m) => ({
          farmId: cloned.id,
          nameEn: m.nameEn,
          nameTa: m.nameTa,
          descriptionEn: m.descriptionEn,
          descriptionTa: m.descriptionTa,
          mealType: m.mealType,
        })),
      });
    }

    await tx.auditLog.create({
      data: {
        actorUserId,
        actorRole,
        action: 'FARM_DRAFT_CLONED_FROM_REJECTED',
        targetType: 'Farm',
        targetId: cloned.id,
        newState: { sourceRejectedFarmId: source.id, status: 'DRAFT' },
        ipAddress: meta.ipAddress ?? null,
      },
    });

    return cloned;
  });
}

export async function replaceFarmBilingualOfferings(
  prisma: PrismaClient,
  params: {
    farmId: string;
    actorUserId: string;
    actorRole: 'FARMER' | 'FRANCHISE_PARTNER' | 'INDEPENDENT_PARTNER';
    kind: 'activities' | 'facilities';
    items: ReplaceFarmActivitiesRequest['items'] | ReplaceFarmFacilitiesRequest['items'];
    meta: RequestMeta;
  }
) {
  const { farmId, actorUserId, actorRole, kind, items, meta } = params;
  const action = kind === 'activities' ? 'FARM_ACTIVITIES_UPDATED' : 'FARM_FACILITIES_UPDATED';

  return prisma.$transaction(async (tx) => {
    if (kind === 'activities') {
      await tx.farmActivity.deleteMany({ where: { farmId } });
      if (items.length > 0) {
        await tx.farmActivity.createMany({
          data: items.map((item) => ({
            farmId,
            nameEn: item.nameEn ?? item.nameTa ?? '',
            nameTa: item.nameTa ?? null,
            descriptionEn: item.descriptionEn ?? null,
            descriptionTa: item.descriptionTa ?? null,
          })),
        });
      }
    } else {
      await tx.farmFacility.deleteMany({ where: { farmId } });
      if (items.length > 0) {
        await tx.farmFacility.createMany({
          data: items.map((item) => ({
            farmId,
            nameEn: item.nameEn ?? item.nameTa ?? '',
            nameTa: item.nameTa ?? null,
            descriptionEn: item.descriptionEn ?? null,
            descriptionTa: item.descriptionTa ?? null,
          })),
        });
      }
    }

    await tx.auditLog.create({
      data: {
        actorUserId,
        actorRole,
        action,
        targetType: 'Farm',
        targetId: farmId,
        newState: { count: items.length } as Prisma.InputJsonValue,
        ipAddress: meta.ipAddress ?? null,
      },
    });

    return kind === 'activities'
      ? tx.farmActivity.findMany({ where: { farmId }, orderBy: { createdAt: 'asc' } })
      : tx.farmFacility.findMany({ where: { farmId }, orderBy: { createdAt: 'asc' } });
  });
}

export async function replaceFarmFoodMenuItems(
  prisma: PrismaClient,
  params: {
    farmId: string;
    actorUserId: string;
    actorRole: 'FARMER' | 'FRANCHISE_PARTNER' | 'INDEPENDENT_PARTNER';
    items: ReplaceFarmFoodItemsRequest['items'];
    meta: RequestMeta;
  }
) {
  const { farmId, actorUserId, actorRole, items, meta } = params;

  return prisma.$transaction(async (tx) => {
    await tx.farmFoodItem.deleteMany({ where: { farmId } });
    if (items.length > 0) {
      await tx.farmFoodItem.createMany({
        data: items.map((item) => ({
          farmId,
          nameEn: item.nameEn ?? item.nameTa ?? '',
          nameTa: item.nameTa ?? null,
          descriptionEn: item.descriptionEn ?? null,
          descriptionTa: item.descriptionTa ?? null,
          mealType: item.mealType ?? null,
        })),
      });
    }

    await tx.auditLog.create({
      data: {
        actorUserId,
        actorRole,
        action: 'FARM_FOOD_ITEMS_UPDATED',
        targetType: 'Farm',
        targetId: farmId,
        newState: { count: items.length } as Prisma.InputJsonValue,
        ipAddress: meta.ipAddress ?? null,
      },
    });

    return tx.farmFoodItem.findMany({ where: { farmId }, orderBy: { createdAt: 'asc' } });
  });
}
