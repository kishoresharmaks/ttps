import crypto from 'node:crypto';
import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { MAX_FARM_PHOTOS_PER_FARM } from '@ttps/shared';
import { PrismaClient } from '../../generated/prisma/client';
import { RequestMeta } from '../auth/auth.service';
import { validateFarmPhotoBuffer } from '../media/image-validator';
import { MEDIA_STORAGE, type MediaStorage } from '../media/media-storage.interface';
import { PrismaService } from '../prisma/prisma.service';
import { FarmerFarmsService } from './farmer-farms.service';

@Injectable()
export class FarmerMediaService {
  constructor(
    @Inject(PrismaService) private readonly prismaService: PrismaService,
    @Inject(FarmerFarmsService) private readonly farmsService: FarmerFarmsService,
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

  async uploadPhoto(
    farmerUserId: string,
    farmId: string,
    fileBuffer: Buffer,
    setAsCover: boolean,
    meta: RequestMeta
  ) {
    const prisma = this.requireDb();
    const farm = await this.farmsService.requireOwnedFarm(prisma, farmId, farmerUserId);

    if (farm.status !== 'PUBLISHED') {
      this.farmsService.assertEditableStatus(farm.status);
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
      const created = await prisma.$transaction(async (tx) => {
        const currentCount = await tx.farmMedia.count({ where: { farmId } });
        if (currentCount >= MAX_FARM_PHOTOS_PER_FARM) {
          throw new BadRequestException({
            code: 'MAX_FARM_PHOTOS_EXCEEDED',
            message: `A farm can have at most ${MAX_FARM_PHOTOS_PER_FARM} photos`,
          });
        }

        const shouldBeCover = currentCount === 0 || (setAsCover && farm.status !== 'PUBLISHED');
        if (shouldBeCover) {
          await tx.farmMedia.updateMany({
            where: { farmId, isCover: true },
            data: { isCover: false },
          });
        }

        const media = await tx.farmMedia.create({
          data: {
            farmId,
            storageKey: stored.key,
            url: stored.url,
            mimeType: validated.mimeType,
            sizeBytes: validated.sizeBytes,
            isCover: shouldBeCover,
            sortOrder: currentCount,
            moderationStatus: 'PENDING',
          },
        });

        if (farm.status === 'PUBLISHED') {
          await tx.farmRevision.create({
            data: {
              farmId,
              submittedById: farmerUserId,
              payload: { addedMediaId: media.id, url: media.url },
              status: 'PENDING',
            },
          });
        }

        await tx.auditLog.create({
          data: {
            actorUserId: farmerUserId,
            actorRole: 'FARMER',
            action: 'FARM_MEDIA_UPLOADED',
            targetType: 'FarmMedia',
            targetId: media.id,
            newState: {
              farmId,
              mimeType: validated.mimeType,
              sizeBytes: validated.sizeBytes,
              isCover: shouldBeCover,
            },
            ipAddress: meta.ipAddress ?? null,
          },
        });

        return media;
      });

      return created;
    } catch (error) {
      await this.storage.deleteObject(stored.key);
      throw error;
    }
  }

  async setCoverPhoto(
    farmerUserId: string,
    farmId: string,
    mediaId: string,
    meta: RequestMeta
  ) {
    const prisma = this.requireDb();
    const farm = await this.farmsService.requireOwnedFarm(prisma, farmId, farmerUserId);
    this.farmsService.assertEditableStatus(farm.status);

    const target = await prisma.farmMedia.findUnique({ where: { id: mediaId } });
    if (!target || target.farmId !== farmId) {
      throw new NotFoundException({ code: 'MEDIA_NOT_FOUND', message: 'Farm photo not found' });
    }

    return prisma.$transaction(async (tx) => {
      await tx.farmMedia.updateMany({
        where: { farmId, isCover: true },
        data: { isCover: false },
      });

      const updated = await tx.farmMedia.update({
        where: { id: mediaId },
        data: { isCover: true },
      });

      await tx.auditLog.create({
        data: {
          actorUserId: farmerUserId,
          actorRole: 'FARMER',
          action: 'FARM_MEDIA_COVER_UPDATED',
          targetType: 'FarmMedia',
          targetId: mediaId,
          newState: { farmId, isCover: true },
          ipAddress: meta.ipAddress ?? null,
        },
      });

      return updated;
    });
  }

  async deletePhoto(
    farmerUserId: string,
    farmId: string,
    mediaId: string,
    meta: RequestMeta
  ): Promise<{ deleted: true; mediaId: string }> {
    const prisma = this.requireDb();
    const farm = await this.farmsService.requireOwnedFarm(prisma, farmId, farmerUserId);
    this.farmsService.assertEditableStatus(farm.status);

    const target = await prisma.farmMedia.findUnique({ where: { id: mediaId } });
    if (!target || target.farmId !== farmId) {
      throw new NotFoundException({ code: 'MEDIA_NOT_FOUND', message: 'Farm photo not found' });
    }

    await prisma.$transaction(async (tx) => {
      await tx.farmMedia.delete({ where: { id: mediaId } });

      if (target.isCover) {
        const nextPhoto = await tx.farmMedia.findFirst({
          where: { farmId },
          orderBy: { sortOrder: 'asc' },
        });
        if (nextPhoto) {
          await tx.farmMedia.update({
            where: { id: nextPhoto.id },
            data: { isCover: true },
          });
        }
      }

      await tx.auditLog.create({
        data: {
          actorUserId: farmerUserId,
          actorRole: 'FARMER',
          action: 'FARM_MEDIA_DELETED',
          targetType: 'FarmMedia',
          targetId: mediaId,
          oldState: { farmId, storageKey: target.storageKey },
          ipAddress: meta.ipAddress ?? null,
        },
      });
    });

    await this.storage.deleteObject(target.storageKey);
    return { deleted: true, mediaId };
  }
}
