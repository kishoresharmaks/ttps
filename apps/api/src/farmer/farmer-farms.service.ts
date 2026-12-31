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
  CreateFarmDraftRequest,
  ReplaceFarmActivitiesRequest,
  ReplaceFarmFacilitiesRequest,
  ReplaceFarmFoodItemsRequest,
  RespondToFarmRevisionRequest,
  UpdateFarmDetailsRequest,
} from '@ttps/shared';
import { FarmStatus, Prisma, PrismaClient } from '../../generated/prisma/client';
import { normalizePhone } from '../auth/crypto';
import { RequestMeta } from '../auth/auth.service';
import { PrismaService } from '../prisma/prisma.service';
import { buildSafeRevisionFarmUpdate } from './farm-revision.util';
import { OFFERINGS_EDITABLE_STATUSES } from './farm-lifecycle-ops.util';

const DIRECTLY_EDITABLE_STATUSES: readonly FarmStatus[] = ['DRAFT', 'CORRECTION_REQUESTED'];

@Injectable()
export class FarmerFarmsService {
  constructor(@Inject(PrismaService) private readonly prismaService: PrismaService) {}

  private requireDb(): PrismaClient {
    if (!this.prismaService.client) {
      throw new ServiceUnavailableException({
        code: 'DATABASE_UNAVAILABLE',
        message: 'Database connection is not configured',
      });
    }
    return this.prismaService.client;
  }

  async requireOwnedFarm(prisma: PrismaClient, farmId: string, farmerUserId: string) {
    const farm = await prisma.farm.findUnique({ where: { id: farmId } });
    if (!farm) {
      throw new NotFoundException({ code: 'FARM_NOT_FOUND', message: 'Farm not found' });
    }
    if (farm.farmerUserId !== farmerUserId) {
      throw new ForbiddenException({
        code: 'FARM_ACCESS_DENIED',
        message: 'You do not have permission to access or modify this farm',
      });
    }
    return farm;
  }

  assertEditableStatus(status: FarmStatus): void {
    if (!DIRECTLY_EDITABLE_STATUSES.includes(status)) {
      throw new ConflictException({
        code: 'FARM_NOT_EDITABLE_IN_STATUS',
        message: `Farm cannot be edited directly while in ${status} status`,
      });
    }
  }

  assertOfferingsEditableStatus(status: FarmStatus): void {
    if (!OFFERINGS_EDITABLE_STATUSES.includes(status)) {
      throw new ConflictException({
        code: 'FARM_NOT_EDITABLE_IN_STATUS',
        message: `Offerings cannot be edited directly while farm is in ${status} status`,
      });
    }
  }

  private generateUniqueSlug(name: string): string {
    const base = name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 48);
    const suffix = crypto.randomBytes(3).toString('hex');
    return `${base || 'farm'}-${suffix}`;
  }

  private async assertEligibleDistrict(prisma: PrismaClient, districtId: string): Promise<void> {
    const district = await prisma.district.findUnique({ where: { id: districtId } });
    if (!district) {
      throw new BadRequestException({
        code: 'DISTRICT_NOT_FOUND',
        message: 'Selected district does not exist',
      });
    }
    if (district.state === 'CLOSED') {
      throw new BadRequestException({
        code: 'DISTRICT_CLOSED',
        message: 'Selected district is not open for farmer registration',
      });
    }
  }

  async listOwnFarms(farmerUserId: string) {
    const prisma = this.requireDb();
    return prisma.farm.findMany({
      where: { farmerUserId },
      orderBy: { updatedAt: 'desc' },
      include: {
        district: {
          select: { id: true, code: true, nameEn: true, nameTa: true, state: true },
        },
        _count: {
          select: { media: true, activities: true, facilities: true, foodItems: true },
        },
        revisions: {
          where: { status: 'PENDING', submittedById: { not: farmerUserId } },
          select: { id: true },
        },
      },
    });
  }

  async getOwnFarm(farmerUserId: string, farmId: string) {
    const prisma = this.requireDb();
    await this.requireOwnedFarm(prisma, farmId, farmerUserId);

    return prisma.farm.findUniqueOrThrow({
      where: { id: farmId },
      include: {
        district: {
          select: { id: true, code: true, nameEn: true, nameTa: true, state: true },
        },
        activities: { orderBy: { createdAt: 'asc' } },
        facilities: { orderBy: { createdAt: 'asc' } },
        foodItems: { orderBy: { createdAt: 'asc' } },
        media: { orderBy: { sortOrder: 'asc' } },
        revisions: {
          orderBy: { createdAt: 'desc' },
          take: 15,
          include: {
            submittedBy: { select: { id: true, fullName: true } },
          },
        },
      },
    });
  }

  async createDraft(farmerUserId: string, dto: CreateFarmDraftRequest, meta: RequestMeta) {
    const prisma = this.requireDb();
    await this.assertEligibleDistrict(prisma, dto.districtId);

    const primaryName = dto.name ?? dto.nameTa!;
    const slug = this.generateUniqueSlug(dto.name ?? 'farm');

    return prisma.$transaction(async (tx) => {
      const created = await tx.farm.create({
        data: {
          slug,
          farmerUserId,
          districtId: dto.districtId,
          name: primaryName,
          nameTa: dto.nameTa ?? null,
          story: dto.story ?? null,
          storyTa: dto.storyTa ?? null,
          description: dto.description ?? null,
          descriptionTa: dto.descriptionTa ?? null,
          ownerRelationship: dto.ownerRelationship ?? null,
          city: dto.city ?? null,
          villageArea: dto.villageArea ?? null,
          taluk: dto.taluk ?? null,
          address: dto.address ?? null,
          pincode: dto.pincode ?? null,
          latitude: dto.latitude ?? null,
          longitude: dto.longitude ?? null,
          suggestedCapacity: dto.suggestedCapacity ?? null,
          status: 'DRAFT',
        },
        include: {
          district: {
            select: { id: true, code: true, nameEn: true, nameTa: true, state: true },
          },
        },
      });

      await tx.auditLog.create({
        data: {
          actorUserId: farmerUserId,
          actorRole: 'FARMER',
          action: 'FARM_DRAFT_CREATED',
          targetType: 'Farm',
          targetId: created.id,
          newState: {
            districtId: created.districtId,
            name: created.name,
            status: created.status,
          },
          ipAddress: meta.ipAddress ?? null,
        },
      });

      return created;
    });
  }

  async updateDetails(
    farmerUserId: string,
    farmId: string,
    dto: UpdateFarmDetailsRequest,
    meta: RequestMeta
  ) {
    const prisma = this.requireDb();
    const existing = await this.requireOwnedFarm(prisma, farmId, farmerUserId);

    if (dto.districtId && dto.districtId !== existing.districtId) {
      const assignmentCount = await prisma.farmDDDPAssignment.count({ where: { farmId } });
      if (assignmentCount > 0) {
        throw new ConflictException({
          code: 'FARM_DISTRICT_LOCKED_BY_DDDP',
          message: 'Cannot change district once a DDDP has been assigned to this farm',
        });
      }
      await this.assertEligibleDistrict(prisma, dto.districtId);
    }

    if (dto.categoryCode !== undefined && dto.categoryCode !== null) {
      const categoryItem = await prisma.referenceCatalogueItem.findUnique({
        where: { category_code: { category: 'FARM_CATEGORY', code: dto.categoryCode } },
      });
      if (!categoryItem || !categoryItem.isActive) {
        throw new BadRequestException({
          code: 'INVALID_FARM_CATEGORY',
          message: 'Selected farm category does not exist or is inactive',
        });
      }
    }

    if (existing.status === 'PUBLISHED') {
      const revision = await prisma.$transaction(async (tx) => {
        const createdRev = await tx.farmRevision.create({
          data: {
            farmId,
            submittedById: farmerUserId,
            payload: dto as Prisma.InputJsonValue,
            status: 'PENDING',
          },
        });

        await tx.auditLog.create({
          data: {
            actorUserId: farmerUserId,
            actorRole: 'FARMER',
            action: 'FARM_REVISION_SUBMITTED',
            targetType: 'Farm',
            targetId: farmId,
            newState: { revisionId: createdRev.id },
            ipAddress: meta.ipAddress ?? null,
          },
        });

        return createdRev;
      });

      const farm = await this.getOwnFarm(farmerUserId, farmId);
      return { revisionCreated: true, revision, farm };
    }

    this.assertEditableStatus(existing.status);

    const nextContactPhone =
      dto.publicContactPhone === undefined
        ? existing.publicContactPhone
        : dto.publicContactPhone
          ? normalizePhone(dto.publicContactPhone)
          : null;
    const nextContactWhatsapp =
      dto.publicContactWhatsapp === undefined
        ? existing.publicContactWhatsapp
        : dto.publicContactWhatsapp
          ? normalizePhone(dto.publicContactWhatsapp)
          : null;
    const nextConsent = dto.publicContactConsent ?? existing.publicContactConsent;

    if (nextConsent && !nextContactPhone && !nextContactWhatsapp) {
      throw new BadRequestException({
        code: 'PUBLIC_CONTACT_NUMBER_REQUIRED',
        message: 'Provide a public contact phone or WhatsApp number before recording consent',
      });
    }

    const nextConsentAt =
      dto.publicContactConsent === undefined
        ? existing.publicContactConsentAt
        : dto.publicContactConsent
          ? existing.publicContactConsentAt ?? new Date()
          : null;

    await prisma.$transaction(async (tx) => {
      await tx.farm.update({
        where: { id: farmId },
        data: {
          ...(dto.districtId !== undefined ? { districtId: dto.districtId } : {}),
          ...(dto.categoryCode !== undefined ? { categoryCode: dto.categoryCode } : {}),
          ...(dto.name !== undefined ? { name: dto.name } : {}),
          ...(dto.nameTa !== undefined ? { nameTa: dto.nameTa } : {}),
          ...(dto.story !== undefined ? { story: dto.story } : {}),
          ...(dto.storyTa !== undefined ? { storyTa: dto.storyTa } : {}),
          ...(dto.description !== undefined ? { description: dto.description } : {}),
          ...(dto.descriptionTa !== undefined ? { descriptionTa: dto.descriptionTa } : {}),
          ...(dto.ownerRelationship !== undefined
            ? { ownerRelationship: dto.ownerRelationship }
            : {}),
          ...(dto.address !== undefined ? { address: dto.address } : {}),
          ...(dto.villageArea !== undefined ? { villageArea: dto.villageArea } : {}),
          ...(dto.city !== undefined ? { city: dto.city } : {}),
          ...(dto.taluk !== undefined ? { taluk: dto.taluk } : {}),
          ...(dto.pincode !== undefined ? { pincode: dto.pincode } : {}),
          ...(dto.latitude !== undefined ? { latitude: dto.latitude } : {}),
          ...(dto.longitude !== undefined ? { longitude: dto.longitude } : {}),
          ...(dto.areaAcres !== undefined ? { areaAcres: dto.areaAcres } : {}),
          ...(dto.hasWell !== undefined ? { hasWell: dto.hasWell } : {}),
          ...(dto.hasPumpSet !== undefined ? { hasPumpSet: dto.hasPumpSet } : {}),
          ...(dto.hasFencing !== undefined ? { hasFencing: dto.hasFencing } : {}),
          ...(dto.parkingInfo !== undefined ? { parkingInfo: dto.parkingInfo } : {}),
          ...(dto.vehicleCapacity !== undefined ? { vehicleCapacity: dto.vehicleCapacity } : {}),
          ...(dto.diningAreaInfo !== undefined ? { diningAreaInfo: dto.diningAreaInfo } : {}),
          ...(dto.bathroomCount !== undefined ? { bathroomCount: dto.bathroomCount } : {}),
          ...(dto.toiletCount !== undefined ? { toiletCount: dto.toiletCount } : {}),
          ...(dto.restingRoomCount !== undefined ? { restingRoomCount: dto.restingRoomCount } : {}),
          ...(dto.roadAccessInfo !== undefined ? { roadAccessInfo: dto.roadAccessInfo } : {}),
          ...(dto.carAccess !== undefined ? { carAccess: dto.carAccess } : {}),
          ...(dto.vanAccess !== undefined ? { vanAccess: dto.vanAccess } : {}),
          ...(dto.busAccess !== undefined ? { busAccess: dto.busAccess } : {}),
          ...(dto.groupVisitSuitable !== undefined
            ? { groupVisitSuitable: dto.groupVisitSuitable }
            : {}),
          ...(dto.hasDining !== undefined ? { hasDining: dto.hasDining } : {}),
          ...(dto.hasFarmStay !== undefined ? { hasFarmStay: dto.hasFarmStay } : {}),
          ...(dto.farmStaySummary !== undefined ? { farmStaySummary: dto.farmStaySummary } : {}),
          ...(dto.suggestedCapacity !== undefined
            ? { suggestedCapacity: dto.suggestedCapacity }
            : {}),
          publicContactPhone: nextContactPhone,
          publicContactWhatsapp: nextContactWhatsapp,
          publicContactConsent: nextConsent,
          publicContactConsentAt: nextConsentAt,
        },
      });

      await tx.auditLog.create({
        data: {
          actorUserId: farmerUserId,
          actorRole: 'FARMER',
          action: 'FARM_DETAILS_UPDATED',
          targetType: 'Farm',
          targetId: farmId,
          newState: { updatedFields: Object.keys(dto) },
          ipAddress: meta.ipAddress ?? null,
        },
      });
    });

    const farm = await this.getOwnFarm(farmerUserId, farmId);
    return { revisionCreated: false, farm };
  }

  async respondToRecommendedRevision(
    farmerUserId: string,
    farmId: string,
    revisionId: string,
    dto: RespondToFarmRevisionRequest,
    meta: RequestMeta
  ) {
    const prisma = this.requireDb();
    const farm = await this.requireOwnedFarm(prisma, farmId, farmerUserId);

    const revision = await prisma.farmRevision.findUnique({ where: { id: revisionId } });
    if (!revision || revision.farmId !== farmId) {
      throw new NotFoundException({ code: 'REVISION_NOT_FOUND', message: 'Edit recommendation not found' });
    }
    if (revision.submittedById === farmerUserId) {
      throw new ConflictException({
        code: 'REVISION_NOT_RECOMMENDATION',
        message: 'You submitted this edit directly; only coordinator recommendations need owner acceptance',
      });
    }
    if (revision.status !== 'PENDING') {
      throw new ConflictException({
        code: 'REVISION_ALREADY_RESPONDED',
        message: 'This edit recommendation has already been responded to',
      });
    }
    if (farm.status === 'REJECTED' || farm.status === 'SUSPENDED') {
      throw new ConflictException({
        code: 'FARM_NOT_ELIGIBLE_FOR_EDITS',
        message: `Cannot apply recommended edits while farm status is ${farm.status}`,
      });
    }

    const payload = (revision.payload ?? {}) as Record<string, unknown>;
    let safeUpdate: Prisma.FarmUpdateInput = {};
    let oldValues: Record<string, unknown> = {};

    if (dto.decision === 'ACCEPT') {
      const built = buildSafeRevisionFarmUpdate(farm, payload);
      safeUpdate = built.safeUpdate;
      oldValues = built.oldValues;
      if (typeof safeUpdate.categoryCode === 'string') {
        const categoryItem = await prisma.referenceCatalogueItem.findUnique({
          where: { category_code: { category: 'FARM_CATEGORY', code: safeUpdate.categoryCode } },
        });
        if (!categoryItem || !categoryItem.isActive) {
          throw new BadRequestException({
            code: 'INVALID_FARM_CATEGORY',
            message: 'Suggested farm category does not exist or is inactive',
          });
        }
      }
    }

    return prisma.$transaction(async (tx) => {
      const now = new Date();
      if (dto.decision === 'DECLINE') {
        const updatedRevision = await tx.farmRevision.update({
          where: { id: revisionId },
          data: {
            status: 'REJECTED',
            reviewedById: farmerUserId,
            reviewReason: dto.reason || 'Declined by farm owner',
            reviewedAt: now,
          },
        });
        await tx.auditLog.create({
          data: {
            actorUserId: farmerUserId,
            actorRole: 'FARMER',
            action: 'FARMER_REVISION_DECLINED',
            targetType: 'FarmRevision',
            targetId: revisionId,
            oldState: { status: revision.status },
            newState: { status: 'REJECTED', farmId },
            reason: dto.reason ?? null,
            ipAddress: meta.ipAddress ?? null,
          },
        });
        return {
          status: 'DECLINED' as const,
          appliedToFarm: false,
          forwardedForReview: false,
          revision: updatedRevision,
        };
      }

      const directlyEditable = DIRECTLY_EDITABLE_STATUSES.includes(farm.status);
      const updatedRevision = await tx.farmRevision.update({
        where: { id: revisionId },
        data: {
          status: 'APPROVED',
          reviewedById: farmerUserId,
          reviewReason:
            dto.reason ||
            (directlyEditable
              ? 'Accepted and applied by farm owner'
              : 'Accepted by farm owner; submitted for TTPS verification'),
          reviewedAt: now,
        },
      });

      if (directlyEditable) {
        if (Object.keys(safeUpdate).length > 0) {
          await tx.farm.update({
            where: { id: farmId },
            data: safeUpdate,
          });
        }
        await tx.auditLog.create({
          data: {
            actorUserId: farmerUserId,
            actorRole: 'FARMER',
            action: 'FARMER_REVISION_ACCEPTED',
            targetType: 'FarmRevision',
            targetId: revisionId,
            oldState: { status: revision.status, ...oldValues } as Prisma.InputJsonValue,
            newState: {
              status: 'APPROVED',
              appliedToFarm: true,
              farmId,
              updatedFields: Object.keys(safeUpdate),
            },
            reason: dto.reason ?? null,
            ipAddress: meta.ipAddress ?? null,
          },
        });
        return {
          status: 'ACCEPTED' as const,
          appliedToFarm: true,
          forwardedForReview: false,
          revision: updatedRevision,
        };
      }

      const forwardedRevision = await tx.farmRevision.create({
        data: {
          farmId,
          submittedById: farmerUserId,
          payload: revision.payload as Prisma.InputJsonValue,
          status: 'PENDING',
        },
      });

      await tx.auditLog.create({
        data: {
          actorUserId: farmerUserId,
          actorRole: 'FARMER',
          action: 'FARMER_REVISION_ACCEPTED',
          targetType: 'FarmRevision',
          targetId: revisionId,
          oldState: { status: revision.status },
          newState: {
            status: 'APPROVED',
            appliedToFarm: false,
            forwardedRevisionId: forwardedRevision.id,
            farmId,
            farmStatus: farm.status,
          },
          reason: dto.reason ?? null,
          ipAddress: meta.ipAddress ?? null,
        },
      });

      return {
        status: 'ACCEPTED' as const,
        appliedToFarm: false,
        forwardedForReview: true,
        revision: updatedRevision,
        forwardedRevision,
      };
    });
  }

  async replaceActivities(
    farmerUserId: string,
    farmId: string,
    dto: ReplaceFarmActivitiesRequest,
    meta: RequestMeta
  ) {
    return this.replaceBilingualChildItems(
      farmerUserId,
      farmId,
      'activities',
      dto.items,
      'FARM_ACTIVITIES_UPDATED',
      meta
    );
  }

  async replaceFacilities(
    farmerUserId: string,
    farmId: string,
    dto: ReplaceFarmFacilitiesRequest,
    meta: RequestMeta
  ) {
    return this.replaceBilingualChildItems(
      farmerUserId,
      farmId,
      'facilities',
      dto.items,
      'FARM_FACILITIES_UPDATED',
      meta
    );
  }

  async replaceFoodItems(
    farmerUserId: string,
    farmId: string,
    dto: ReplaceFarmFoodItemsRequest,
    meta: RequestMeta
  ) {
    const prisma = this.requireDb();
    const existing = await this.requireOwnedFarm(prisma, farmId, farmerUserId);
    this.assertOfferingsEditableStatus(existing.status);

    await prisma.$transaction(async (tx) => {
      await tx.farmFoodItem.deleteMany({ where: { farmId } });
      if (dto.items.length > 0) {
        await tx.farmFoodItem.createMany({
          data: dto.items.map((item) => ({
            farmId,
            nameEn: item.nameEn ?? item.nameTa!,
            nameTa: item.nameTa ?? null,
            descriptionEn: item.descriptionEn ?? null,
            descriptionTa: item.descriptionTa ?? null,
            mealType: item.mealType ?? null,
          })),
        });
      }
      await tx.auditLog.create({
        data: {
          actorUserId: farmerUserId,
          actorRole: 'FARMER',
          action: 'FARM_FOOD_ITEMS_UPDATED',
          targetType: 'Farm',
          targetId: farmId,
          newState: { count: dto.items.length },
          ipAddress: meta.ipAddress ?? null,
        },
      });
    });

    return prisma.farmFoodItem.findMany({ where: { farmId }, orderBy: { createdAt: 'asc' } });
  }

  private async replaceBilingualChildItems(
    farmerUserId: string,
    farmId: string,
    kind: 'activities' | 'facilities',
    items: Array<{
      nameEn?: string;
      nameTa?: string;
      descriptionEn?: string | null;
      descriptionTa?: string | null;
      imageUrl?: string | null;
    }>,
    auditAction: string,
    meta: RequestMeta
  ) {
    const prisma = this.requireDb();
    const existing = await this.requireOwnedFarm(prisma, farmId, farmerUserId);
    this.assertOfferingsEditableStatus(existing.status);

    await prisma.$transaction(async (tx) => {
      const mapped = items.map((item) => ({
        farmId,
        nameEn: item.nameEn ?? item.nameTa!,
        nameTa: item.nameTa ?? null,
        descriptionEn: item.descriptionEn ?? null,
        descriptionTa: item.descriptionTa ?? null,
      }));

      if (kind === 'activities') {
        await tx.farmActivity.deleteMany({ where: { farmId } });
        if (mapped.length > 0) {
          await tx.farmActivity.createMany({
            data: items.map((item) => ({
              farmId,
              nameEn: item.nameEn ?? item.nameTa!,
              nameTa: item.nameTa ?? null,
              descriptionEn: item.descriptionEn ?? null,
              descriptionTa: item.descriptionTa ?? null,
              imageUrl: item.imageUrl ?? null,
            })),
          });
        }
      } else {
        await tx.farmFacility.deleteMany({ where: { farmId } });
        if (mapped.length > 0) {
          await tx.farmFacility.createMany({ data: mapped });
        }
      }

      await tx.auditLog.create({
        data: {
          actorUserId: farmerUserId,
          actorRole: 'FARMER',
          action: auditAction,
          targetType: 'Farm',
          targetId: farmId,
          newState: { count: items.length },
          ipAddress: meta.ipAddress ?? null,
        },
      });
    });

    return kind === 'activities'
      ? prisma.farmActivity.findMany({ where: { farmId }, orderBy: { createdAt: 'asc' } })
      : prisma.farmFacility.findMany({ where: { farmId }, orderBy: { createdAt: 'asc' } });
  }

  async getOwnFarmsAnalytics(farmerUserId: string) {
    const prisma = this.requireDb();
    const farms = await prisma.farm.findMany({
      where: { farmerUserId },
      select: { id: true, name: true },
      orderBy: { updatedAt: 'desc' },
    });

    const farmIds = farms.map((f) => f.id);
    const grouped =
      farmIds.length > 0
        ? await prisma.analyticsEvent.groupBy({
            by: ['farmId', 'eventType'],
            where: { farmId: { in: farmIds } },
            _count: { id: true },
          })
        : [];

    const byFarm = new Map<string, Record<string, number>>();
    const totals: Record<string, number> = {
      farm_profile_viewed: 0,
      call_clicked: 0,
      whatsapp_clicked: 0,
      directions_clicked: 0,
      share_clicked: 0,
    };

    for (const row of grouped) {
      if (row.eventType in totals) {
        totals[row.eventType] = (totals[row.eventType] ?? 0) + row._count.id;
      }
      if (row.farmId) {
        const entry = byFarm.get(row.farmId) ?? {};
        entry[row.eventType] = row._count.id;
        byFarm.set(row.farmId, entry);
      }
    }

    return {
      totals,
      perFarm: farms.map((f) => {
        const stats = byFarm.get(f.id) ?? {};
        return {
          farmId: f.id,
          farmName: f.name,
          farm_profile_viewed: stats['farm_profile_viewed'] ?? 0,
          call_clicked: stats['call_clicked'] ?? 0,
          whatsapp_clicked: stats['whatsapp_clicked'] ?? 0,
          directions_clicked: stats['directions_clicked'] ?? 0,
          share_clicked: stats['share_clicked'] ?? 0,
        };
      }),
    };
  }
}
