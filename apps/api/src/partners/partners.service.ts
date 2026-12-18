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
  evaluateFarmReadiness,
  FarmStatus,
  MAX_FARM_PHOTOS_PER_FARM,
  ReplaceFarmActivitiesRequest,
  ReplaceFarmFacilitiesRequest,
  ReplaceFarmFoodItemsRequest,
  UpdateFarmDetailsRequest,
  UpsertPartnerProfileRequest,
  validateFarmTransition,
} from '@ttps/shared';
import { PartnerType, Prisma, PrismaClient } from '../../generated/prisma/client';
import { normalizePhone } from '../auth/crypto';
import { RequestMeta } from '../auth/auth.service';
import {
  OFFERINGS_EDITABLE_STATUSES,
  executeOwnerCloneRejectedFarm,
  executeOwnerPauseFarm,
  executeOwnerResumeFarm,
  replaceFarmBilingualOfferings,
  replaceFarmFoodMenuItems,
} from '../farmer/farm-lifecycle-ops.util';
import { validateFarmPhotoBuffer } from '../media/image-validator';
import { MEDIA_STORAGE, type MediaStorage } from '../media/media-storage.interface';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class PartnersService {
  constructor(
    @Inject(PrismaService) private readonly prismaService: PrismaService,
    @Inject(MEDIA_STORAGE) private readonly storage: MediaStorage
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

  private async assertNotDddpUser(prisma: PrismaClient, userId: string): Promise<void> {
    const hasDddp = await prisma.dDDPProfile.findUnique({
      where: { userId },
      select: { id: true },
    });
    if (hasDddp) {
      throw new ConflictException({
        code: 'PARTNER_CANNOT_BE_DDDP',
        message: 'A DDDP user cannot operate as a Franchise or Independent Network Partner',
      });
    }
  }

  private generateUniqueSlug(name: string): string {
    const base = name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 48);
    return `${base || 'farm'}-${crypto.randomBytes(3).toString('hex')}`;
  }

  private async requireOwnedPartnerFarm(
    prisma: PrismaClient,
    userId: string,
    partnerType: Extract<PartnerType, 'FRANCHISE' | 'INDEPENDENT'>,
    farmId: string
  ) {
    const farm = await prisma.farm.findUnique({ where: { id: farmId } });
    if (!farm) {
      throw new NotFoundException({ code: 'FARM_NOT_FOUND', message: 'Farm not found' });
    }
    if (farm.farmerUserId !== userId || farm.partnerType !== partnerType) {
      throw new ForbiddenException({
        code: 'PARTNER_FARM_FORBIDDEN',
        message: 'You do not have access to this partner farm',
      });
    }
    return farm;
  }

  async getProfile(
    userId: string,
    partnerType: Extract<PartnerType, 'FRANCHISE' | 'INDEPENDENT'>
  ) {
    const prisma = this.requireDb();
    await this.assertNotDddpUser(prisma, userId);

    const [existing, franchiseCompliance] = await Promise.all([
      prisma.partnerProfile.findUnique({ where: { userId } }),
      partnerType === 'FRANCHISE'
        ? prisma.franchiseComplianceRecord.findUnique({ where: { partnerUserId: userId } })
        : Promise.resolve(null),
    ]);
    if (existing && existing.partnerType !== partnerType) {
      throw new ForbiddenException({
        code: 'PARTNER_TYPE_MISMATCH',
        message: 'Account partner type does not match this portal',
      });
    }
    if (existing) {
      return {
        ...existing,
        franchiseCompliance,
      };
    }

    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { fullName: true, email: true, phone: true },
    });

    return {
      id: null,
      userId,
      partnerType,
      businessBrandName: user?.fullName || (partnerType === 'INDEPENDENT' ? 'My Network Brand' : 'TTPS Franchise Partner'),
      contactEmail: user?.email ?? null,
      contactPhone: user?.phone ?? null,
      websiteUrl: null,
      description: null,
      franchiseCompliance,
    };
  }

  async upsertProfile(
    userId: string,
    partnerType: Extract<PartnerType, 'FRANCHISE' | 'INDEPENDENT'>,
    dto: UpsertPartnerProfileRequest,
    meta: RequestMeta
  ) {
    const prisma = this.requireDb();
    await this.assertNotDddpUser(prisma, userId);

    const existing = await prisma.partnerProfile.findUnique({ where: { userId } });
    if (existing && existing.partnerType !== partnerType) {
      throw new ForbiddenException({
        code: 'PARTNER_TYPE_MISMATCH',
        message: 'Account partner type does not match this portal',
      });
    }

    return prisma.$transaction(async (tx) => {
      const saved = await tx.partnerProfile.upsert({
        where: { userId },
        update: {
          businessBrandName: dto.businessBrandName,
          contactEmail: dto.contactEmail === undefined ? undefined : dto.contactEmail,
          contactPhone: dto.contactPhone === undefined ? undefined : dto.contactPhone,
          websiteUrl: dto.websiteUrl === undefined ? undefined : dto.websiteUrl,
          description: dto.description === undefined ? undefined : dto.description,
        },
        create: {
          userId,
          partnerType,
          businessBrandName: dto.businessBrandName,
          contactEmail: dto.contactEmail ?? null,
          contactPhone: dto.contactPhone ?? null,
          websiteUrl: dto.websiteUrl ?? null,
          description: dto.description ?? null,
        },
      });

      // Keep partner farm brand identity synchronized on owned farms of this partner type
      await tx.farm.updateMany({
        where: { farmerUserId: userId, partnerType },
        data: { partnerBrandName: dto.businessBrandName },
      });

      await tx.auditLog.create({
        data: {
          actorUserId: userId,
          actorRole: partnerType === 'FRANCHISE' ? 'FRANCHISE_PARTNER' : 'INDEPENDENT_PARTNER',
          action: 'PARTNER_PROFILE_UPSERTED',
          targetType: 'PartnerProfile',
          targetId: saved.id,
          newState: {
            partnerType,
            businessBrandName: saved.businessBrandName,
          },
          ipAddress: meta.ipAddress ?? null,
        },
      });

      return saved;
    });
  }

  async listFarms(
    userId: string,
    partnerType: Extract<PartnerType, 'FRANCHISE' | 'INDEPENDENT'>
  ) {
    const prisma = this.requireDb();
    return prisma.farm.findMany({
      where: { farmerUserId: userId, partnerType },
      orderBy: { updatedAt: 'desc' },
      include: {
        district: { select: { id: true, code: true, nameEn: true, nameTa: true, state: true } },
        media: { orderBy: { sortOrder: 'asc' }, take: 3 },
        _count: { select: { media: true, verificationReviews: true } },
      },
    });
  }

  async createFarmDraft(
    userId: string,
    partnerType: Extract<PartnerType, 'FRANCHISE' | 'INDEPENDENT'>,
    dto: CreateFarmDraftRequest,
    meta: RequestMeta
  ) {
    const prisma = this.requireDb();
    await this.assertNotDddpUser(prisma, userId);

    const [district, profile, user] = await Promise.all([
      prisma.district.findUnique({ where: { id: dto.districtId } }),
      prisma.partnerProfile.findUnique({ where: { userId } }),
      prisma.user.findUnique({ where: { id: userId }, select: { fullName: true } }),
    ]);

    if (!district) {
      throw new BadRequestException({ code: 'DISTRICT_NOT_FOUND', message: 'District not found' });
    }
    if (district.state === 'CLOSED') {
      throw new BadRequestException({
        code: 'DISTRICT_CLOSED',
        message: 'Selected district is currently closed',
      });
    }

    const brandName =
      profile?.businessBrandName ||
      user?.fullName ||
      (partnerType === 'INDEPENDENT' ? 'Independent Partner' : 'Franchise Partner');

    const primaryName = dto.name?.trim() || dto.nameTa?.trim() || 'Partner Farm';
    const slug = this.generateUniqueSlug(primaryName);

    return prisma.$transaction(async (tx) => {
      const created = await tx.farm.create({
        data: {
          slug,
          farmerUserId: userId,
          districtId: dto.districtId,
          partnerType,
          partnerBrandName: brandName,
          name: primaryName,
          nameTa: dto.nameTa?.trim() || null,
          story: dto.story ?? null,
          storyTa: dto.storyTa ?? null,
          description: dto.description ?? null,
          descriptionTa: dto.descriptionTa ?? null,
          ownerRelationship: dto.ownerRelationship ?? null,
          address: dto.address ?? null,
          villageArea: dto.villageArea ?? null,
          city: dto.city ?? null,
          taluk: dto.taluk ?? null,
          pincode: dto.pincode ?? null,
          latitude: dto.latitude ?? null,
          longitude: dto.longitude ?? null,
          suggestedCapacity: dto.suggestedCapacity ?? null,
          status: 'DRAFT',
        },
        include: {
          district: { select: { id: true, code: true, nameEn: true, nameTa: true, state: true } },
        },
      });

      await tx.auditLog.create({
        data: {
          actorUserId: userId,
          actorRole: partnerType === 'FRANCHISE' ? 'FRANCHISE_PARTNER' : 'INDEPENDENT_PARTNER',
          action: 'PARTNER_FARM_DRAFT_CREATED',
          targetType: 'Farm',
          targetId: created.id,
          newState: {
            partnerType,
            partnerBrandName: created.partnerBrandName,
            districtId: created.districtId,
          },
          ipAddress: meta.ipAddress ?? null,
        },
      });

      return created;
    });
  }

  async getFarmDetail(
    userId: string,
    partnerType: Extract<PartnerType, 'FRANCHISE' | 'INDEPENDENT'>,
    farmId: string
  ) {
    const prisma = this.requireDb();
    await this.requireOwnedPartnerFarm(prisma, userId, partnerType, farmId);
    const farm = await prisma.farm.findUniqueOrThrow({
      where: { id: farmId },
      include: {
        district: { select: { id: true, code: true, nameEn: true, nameTa: true, state: true } },
        activities: { orderBy: { createdAt: 'asc' } },
        facilities: { orderBy: { createdAt: 'asc' } },
        foodItems: { orderBy: { createdAt: 'asc' } },
        media: { orderBy: { sortOrder: 'asc' } },
        verificationReviews: { orderBy: { createdAt: 'desc' } },
        revisions: { orderBy: { createdAt: 'desc' } },
      },
    });
    return {
      ...farm,
      canPartnerResume: farm.status === 'PAUSED' && farm.pausedByUserId === userId,
      readiness: evaluateFarmReadiness(farm),
    };
  }

  async updateFarmDetails(
    userId: string,
    partnerType: Extract<PartnerType, 'FRANCHISE' | 'INDEPENDENT'>,
    farmId: string,
    dto: UpdateFarmDetailsRequest,
    meta: RequestMeta
  ) {
    const prisma = this.requireDb();
    const existing = await this.requireOwnedPartnerFarm(prisma, userId, partnerType, farmId);

    if (existing.status === 'PUBLISHED') {
      const revision = await prisma.$transaction(async (tx) => {
        const createdRev = await tx.farmRevision.create({
          data: {
            farmId,
            submittedById: userId,
            payload: dto as Prisma.InputJsonValue,
            status: 'PENDING',
          },
        });
        await tx.auditLog.create({
          data: {
            actorUserId: userId,
            actorRole: partnerType === 'FRANCHISE' ? 'FRANCHISE_PARTNER' : 'INDEPENDENT_PARTNER',
            action: 'FARM_REVISION_SUBMITTED',
            targetType: 'Farm',
            targetId: farmId,
            newState: { revisionId: createdRev.id },
            ipAddress: meta.ipAddress ?? null,
          },
        });
        return createdRev;
      });
      return { revisionCreated: true, revision };
    }

    if (existing.status !== 'DRAFT' && existing.status !== 'CORRECTION_REQUESTED') {
      throw new ConflictException({
        code: 'FARM_READ_ONLY',
        message: `Partner farm cannot be edited while in status ${existing.status}`,
      });
    }

    if (dto.districtId && dto.districtId !== existing.districtId) {
      const assignmentCount = await prisma.farmDDDPAssignment.count({ where: { farmId } });
      if (assignmentCount > 0) {
        throw new ConflictException({
          code: 'FARM_DISTRICT_LOCKED_BY_DDDP',
          message: 'Cannot change district once a DDDP has been assigned to this farm',
        });
      }
      const targetDistrict = await prisma.district.findUnique({ where: { id: dto.districtId } });
      if (!targetDistrict) {
        throw new BadRequestException({ code: 'DISTRICT_NOT_FOUND', message: 'District not found' });
      }
      if (targetDistrict.state === 'CLOSED') {
        throw new BadRequestException({
          code: 'DISTRICT_CLOSED',
          message: 'Selected district is currently closed',
        });
      }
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

    const updated = await prisma.$transaction(async (tx) => {
      const saved = await tx.farm.update({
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
          actorUserId: userId,
          actorRole: partnerType === 'FRANCHISE' ? 'FRANCHISE_PARTNER' : 'INDEPENDENT_PARTNER',
          action: 'PARTNER_FARM_DETAILS_UPDATED',
          targetType: 'Farm',
          targetId: farmId,
          oldState: { status: existing.status, name: existing.name, districtId: existing.districtId },
          newState: { status: saved.status, name: saved.name, districtId: saved.districtId },
          ipAddress: meta.ipAddress ?? null,
        },
      });

      return saved;
    });
    return { revisionCreated: false, farm: updated };
  }

  async uploadFarmPhoto(
    userId: string,
    partnerType: Extract<PartnerType, 'FRANCHISE' | 'INDEPENDENT'>,
    farmId: string,
    fileBuffer: Buffer,
    meta: RequestMeta
  ) {
    const prisma = this.requireDb();
    const farm = await this.requireOwnedPartnerFarm(prisma, userId, partnerType, farmId);
    if (farm.status !== 'DRAFT' && farm.status !== 'CORRECTION_REQUESTED') {
      throw new ConflictException({
        code: 'FARM_READ_ONLY',
        message: `Photos cannot be uploaded directly while farm status is ${farm.status}`,
      });
    }

    const existingCount = await prisma.farmMedia.count({ where: { farmId } });
    if (existingCount >= MAX_FARM_PHOTOS_PER_FARM) {
      throw new BadRequestException({
        code: 'MAX_FARM_PHOTOS_EXCEEDED',
        message: `A farm can have at most ${MAX_FARM_PHOTOS_PER_FARM} photos`,
      });
    }

    const validated = validateFarmPhotoBuffer(fileBuffer);
    const key = `farms/${farmId}/${crypto.randomUUID()}.${validated.extension}`;
    const stored = await this.storage.putObject({
      key,
      buffer: fileBuffer,
      contentType: validated.mimeType,
    });

    try {
      return await prisma.$transaction(async (tx) => {
        const currentCount = await tx.farmMedia.count({ where: { farmId } });
        if (currentCount >= MAX_FARM_PHOTOS_PER_FARM) {
          throw new BadRequestException({
            code: 'MAX_FARM_PHOTOS_EXCEEDED',
            message: `A farm can have at most ${MAX_FARM_PHOTOS_PER_FARM} photos`,
          });
        }

        const media = await tx.farmMedia.create({
          data: {
            farmId,
            storageKey: stored.key,
            url: stored.url,
            mimeType: validated.mimeType,
            sizeBytes: validated.sizeBytes,
            isCover: currentCount === 0,
            sortOrder: currentCount,
            moderationStatus: 'PENDING',
          },
        });
        await tx.auditLog.create({
          data: {
            actorUserId: userId,
            actorRole: partnerType === 'FRANCHISE' ? 'FRANCHISE_PARTNER' : 'INDEPENDENT_PARTNER',
            action: 'PARTNER_FARM_PHOTO_UPLOADED',
            targetType: 'Farm',
            targetId: farmId,
            newState: { mediaId: media.id },
            ipAddress: meta.ipAddress ?? null,
          },
        });
        return media;
      });
    } catch (err) {
      await this.storage.deleteObject(stored.key).catch(() => {});
      throw err;
    }
  }

  async submitFarm(
    userId: string,
    partnerType: Extract<PartnerType, 'FRANCHISE' | 'INDEPENDENT'>,
    farmId: string,
    meta: RequestMeta
  ) {
    const prisma = this.requireDb();
    const existing = await this.requireOwnedPartnerFarm(prisma, userId, partnerType, farmId);

    const check = validateFarmTransition({
      fromStatus: existing.status as FarmStatus,
      toStatus: 'SUBMITTED',
      actorKind: 'FARMER',
      actorUserId: userId,
    });
    if (!check.ok) {
      throw new ConflictException({ code: check.code, message: check.message });
    }

    const full = await prisma.farm.findUniqueOrThrow({
      where: { id: farmId },
      include: {
        district: { select: { state: true } },
        media: { select: { id: true } },
      },
    });
    const readiness = evaluateFarmReadiness(full);
    if (!readiness.ready) {
      throw new BadRequestException({
        code: 'FARM_NOT_READY_TO_SUBMIT',
        message: 'Complete required farm details before submitting for verification',
        details: readiness,
      });
    }

    return prisma.$transaction(async (tx) => {
      const updated = await tx.farm.update({
        where: { id: farmId },
        data: { status: 'SUBMITTED', submittedAt: new Date() },
      });
      await tx.verificationReview.create({
        data: {
          farmId,
          reviewerId: userId,
          fromStatus: existing.status,
          toStatus: 'SUBMITTED',
          reason: 'Submitted by partner for TTPS verification',
        },
      });
      await tx.auditLog.create({
        data: {
          actorUserId: userId,
          actorRole: partnerType === 'FRANCHISE' ? 'FRANCHISE_PARTNER' : 'INDEPENDENT_PARTNER',
          action: 'FARM_SUBMITTED',
          targetType: 'Farm',
          targetId: farmId,
          oldState: { status: existing.status },
          newState: { status: 'SUBMITTED', partnerType },
          ipAddress: meta.ipAddress ?? null,
        },
      });
      return updated;
    });
  }

  private partnerActorRole(partnerType: Extract<PartnerType, 'FRANCHISE' | 'INDEPENDENT'>) {
    return partnerType === 'FRANCHISE' ? ('FRANCHISE_PARTNER' as const) : ('INDEPENDENT_PARTNER' as const);
  }

  async replaceActivities(
    userId: string,
    partnerType: Extract<PartnerType, 'FRANCHISE' | 'INDEPENDENT'>,
    farmId: string,
    dto: ReplaceFarmActivitiesRequest,
    meta: RequestMeta
  ) {
    const prisma = this.requireDb();
    const existing = await this.requireOwnedPartnerFarm(prisma, userId, partnerType, farmId);
    if (!OFFERINGS_EDITABLE_STATUSES.includes(existing.status)) {
      throw new ConflictException({
        code: 'FARM_READ_ONLY',
        message: `Partner offerings cannot be edited while farm is ${existing.status}`,
      });
    }
    return replaceFarmBilingualOfferings(prisma, {
      farmId,
      actorUserId: userId,
      actorRole: this.partnerActorRole(partnerType),
      kind: 'activities',
      items: dto.items,
      meta,
    });
  }

  async replaceFacilities(
    userId: string,
    partnerType: Extract<PartnerType, 'FRANCHISE' | 'INDEPENDENT'>,
    farmId: string,
    dto: ReplaceFarmFacilitiesRequest,
    meta: RequestMeta
  ) {
    const prisma = this.requireDb();
    const existing = await this.requireOwnedPartnerFarm(prisma, userId, partnerType, farmId);
    if (!OFFERINGS_EDITABLE_STATUSES.includes(existing.status)) {
      throw new ConflictException({
        code: 'FARM_READ_ONLY',
        message: `Partner offerings cannot be edited while farm is ${existing.status}`,
      });
    }
    return replaceFarmBilingualOfferings(prisma, {
      farmId,
      actorUserId: userId,
      actorRole: this.partnerActorRole(partnerType),
      kind: 'facilities',
      items: dto.items,
      meta,
    });
  }

  async replaceFoodItems(
    userId: string,
    partnerType: Extract<PartnerType, 'FRANCHISE' | 'INDEPENDENT'>,
    farmId: string,
    dto: ReplaceFarmFoodItemsRequest,
    meta: RequestMeta
  ) {
    const prisma = this.requireDb();
    const existing = await this.requireOwnedPartnerFarm(prisma, userId, partnerType, farmId);
    if (!OFFERINGS_EDITABLE_STATUSES.includes(existing.status)) {
      throw new ConflictException({
        code: 'FARM_READ_ONLY',
        message: `Partner food menu cannot be edited while farm is ${existing.status}`,
      });
    }
    return replaceFarmFoodMenuItems(prisma, {
      farmId,
      actorUserId: userId,
      actorRole: this.partnerActorRole(partnerType),
      items: dto.items,
      meta,
    });
  }

  async pauseFarm(
    userId: string,
    partnerType: Extract<PartnerType, 'FRANCHISE' | 'INDEPENDENT'>,
    farmId: string,
    meta: RequestMeta
  ) {
    const prisma = this.requireDb();
    const farm = await this.requireOwnedPartnerFarm(prisma, userId, partnerType, farmId);
    return executeOwnerPauseFarm(prisma, {
      farm,
      actorUserId: userId,
      actorRole: this.partnerActorRole(partnerType),
      reason: `Paused by ${partnerType === 'FRANCHISE' ? 'franchise' : 'independent'} partner`,
      meta,
    });
  }

  async resumeFarm(
    userId: string,
    partnerType: Extract<PartnerType, 'FRANCHISE' | 'INDEPENDENT'>,
    farmId: string,
    meta: RequestMeta
  ) {
    const prisma = this.requireDb();
    const farm = await this.requireOwnedPartnerFarm(prisma, userId, partnerType, farmId);
    return executeOwnerResumeFarm(prisma, {
      farm,
      actorUserId: userId,
      actorRole: this.partnerActorRole(partnerType),
      reason: `Resumed by ${partnerType === 'FRANCHISE' ? 'franchise' : 'independent'} partner`,
      meta,
    });
  }

  async cloneRejectedToDraft(
    userId: string,
    partnerType: Extract<PartnerType, 'FRANCHISE' | 'INDEPENDENT'>,
    farmId: string,
    meta: RequestMeta
  ) {
    const prisma = this.requireDb();
    await this.requireOwnedPartnerFarm(prisma, userId, partnerType, farmId);
    return executeOwnerCloneRejectedFarm(prisma, {
      farmId,
      actorUserId: userId,
      actorRole: this.partnerActorRole(partnerType),
      resetPublicContactConsent: true,
      meta,
    });
  }

  async getPartnerAnalytics(
    userId: string,
    partnerType: Extract<PartnerType, 'FRANCHISE' | 'INDEPENDENT'>
  ) {
    const prisma = this.requireDb();
    const farms = await prisma.farm.findMany({
      where: { farmerUserId: userId, partnerType },
      select: { id: true, name: true, nameTa: true, slug: true, status: true },
    });

    const farmIds = farms.map((f) => f.id);
    if (farmIds.length === 0) {
      return {
        contactClicksRepresentIntentOnly: true,
        totalsByEventType: [],
        farms: [],
      };
    }

    const grouped = await prisma.analyticsEvent.groupBy({
      by: ['farmId', 'eventType'],
      where: { farmId: { in: farmIds } },
      _count: { id: true },
    });

    const totalsMap = new Map<string, number>();
    const perFarmMap = new Map<string, Record<string, number>>();
    for (const row of grouped) {
      totalsMap.set(row.eventType, (totalsMap.get(row.eventType) ?? 0) + row._count.id);
      if (row.farmId) {
        const entry = perFarmMap.get(row.farmId) ?? {};
        entry[row.eventType] = row._count.id;
        perFarmMap.set(row.farmId, entry);
      }
    }

    return {
      contactClicksRepresentIntentOnly: true,
      totalsByEventType: Array.from(totalsMap.entries()).map(([eventType, count]) => ({
        eventType,
        count,
      })),
      farms: farms.map((f) => ({
        ...f,
        eventCounts: perFarmMap.get(f.id) ?? {},
      })),
    };
  }

  async getPartnerEarnings(
    userId: string,
    partnerType: Extract<PartnerType, 'FRANCHISE' | 'INDEPENDENT'>
  ) {
    const prisma = this.requireDb();
    await this.assertNotDddpUser(prisma, userId);

    const [earningsRows, paidOut, recentPayouts] = await Promise.all([
      prisma.partnerEarning.findMany({
        where: { partnerUserId: userId, farm: { partnerType } },
        select: { entryType: true, amountPaise: true, payoutId: true },
      }),
      prisma.payout.aggregate({
        where: { partnerUserId: userId, status: 'PAID' },
        _sum: { amountPaise: true },
      }),
      prisma.payout.findMany({
        where: { partnerUserId: userId },
        orderBy: { createdAt: 'desc' },
        take: 10,
        select: {
          id: true,
          amountPaise: true,
          status: true,
          referenceNote: true,
          paidAt: true,
          createdAt: true,
        },
      }),
    ]);

    const sumNet = (rows: typeof earningsRows) =>
      rows.reduce(
        (sum, row) =>
          row.entryType === 'BOOKING_CREDIT' ? sum + row.amountPaise : sum - row.amountPaise,
        0
      );

    return {
      totalCreditedPaise: Math.max(0, sumNet(earningsRows)),
      totalPaidOutPaise: paidOut._sum?.amountPaise ?? 0,
      unsettledPaise: Math.max(0, sumNet(earningsRows.filter((row) => row.payoutId === null))),
      recentPayouts,
    };
  }
}
