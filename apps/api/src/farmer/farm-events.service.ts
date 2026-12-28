import crypto from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import {
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import {
  AdminUpdateFarmEventStatusRequest,
  CreateFarmEventRequest,
  FarmEventCategory,
  FarmEventDto,
  FarmEventStatus,
  UpdateFarmEventRequest,
} from '@ttps/shared';
import type { AuthenticatedUser } from '../auth/auth.types';
import { loadApiEnv } from '../config/env';
import { validateFarmPhotoBuffer } from '../media/image-validator';
import { PrismaService } from '../prisma/prisma.service';

type EventWithFarm = {
  id: string;
  farmId: string;
  titleEn: string;
  titleTa: string | null;
  descriptionEn: string;
  descriptionTa: string | null;
  category: string;
  eventDate: Date;
  endDate: Date | null;
  startTime: string | null;
  endTime: string | null;
  entryFeePaise: number | null;
  maxCapacity: number | null;
  highlights: string | null;
  imageUrl: string | null;
  showContact: boolean;
  status: string;
  createdAt: Date;
  updatedAt: Date;
  farm: {
    id: string;
    slug: string;
    name: string;
    nameTa: string | null;
    farmerUserId: string;
    status: string;
    publicContactConsent: boolean;
    publicContactPhone: string | null;
    publicContactWhatsapp: string | null;
    district: {
      id: string;
      code: string;
      nameEn: string;
      nameTa: string;
    };
  };
};

function mapEvent(row: EventWithFarm, isPublic: boolean): FarmEventDto {
  const allowContact =
    row.showContact && (!isPublic || row.farm.publicContactConsent);
  return {
    id: row.id,
    farmId: row.farmId,
    farmSlug: row.farm.slug,
    farmName: row.farm.name,
    farmNameTa: row.farm.nameTa,
    districtId: row.farm.district.id,
    districtCode: row.farm.district.code,
    districtNameEn: row.farm.district.nameEn,
    districtNameTa: row.farm.district.nameTa,
    titleEn: row.titleEn,
    titleTa: row.titleTa,
    descriptionEn: row.descriptionEn,
    descriptionTa: row.descriptionTa,
    category: row.category as FarmEventCategory,
    eventDate: row.eventDate.toISOString().slice(0, 10),
    endDate: row.endDate ? row.endDate.toISOString().slice(0, 10) : null,
    startTime: row.startTime,
    endTime: row.endTime,
    entryFeePaise: row.entryFeePaise,
    maxCapacity: row.maxCapacity,
    highlights: row.highlights,
    imageUrl: row.imageUrl,
    showContact: row.showContact,
    contactPhone: allowContact ? row.farm.publicContactPhone : null,
    contactWhatsapp: allowContact ? row.farm.publicContactWhatsapp : null,
    status: row.status as FarmEventStatus,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

const FARM_INCLUDE = {
  farm: {
    select: {
      id: true,
      slug: true,
      name: true,
      nameTa: true,
      farmerUserId: true,
      status: true,
      publicContactConsent: true,
      publicContactPhone: true,
      publicContactWhatsapp: true,
      district: {
        select: { id: true, code: true, nameEn: true, nameTa: true },
      },
    },
  },
} as const;

@Injectable()
export class FarmEventsService {
  constructor(@Inject(PrismaService) private readonly prismaService: PrismaService) {}

  private requireDb() {
    const prisma = this.prismaService.client;
    if (!prisma) {
      throw new ServiceUnavailableException({
        code: 'DATABASE_UNAVAILABLE',
        message: 'Database connection is not configured',
      });
    }
    return prisma;
  }

  async listPublicEvents(query: {
    districtId?: string;
    farmId?: string;
    category?: FarmEventCategory;
    limit?: number;
  }): Promise<FarmEventDto[]> {
    const prisma = this.requireDb();
    const today = new Date();
    today.setUTCHours(0, 0, 0, 0);

    const limit = Math.min(Math.max(query.limit ?? 20, 1), 50);
    const rows = await prisma.farmEvent.findMany({
      where: {
        status: 'PUBLISHED',
        eventDate: { gte: today },
        ...(query.farmId ? { farmId: query.farmId } : {}),
        farm: {
          status: 'PUBLISHED',
          district: {
            state: 'LIVE',
            ...(query.districtId ? { id: query.districtId } : {}),
          },
        },
        ...(query.category ? { category: query.category } : {}),
      },
      include: FARM_INCLUDE,
      orderBy: [{ eventDate: 'asc' }, { createdAt: 'desc' }],
      take: limit,
    });

    return rows.map((row) => mapEvent(row, true));
  }

  async listFarmerEvents(actor: AuthenticatedUser, farmId?: string): Promise<FarmEventDto[]> {
    const prisma = this.requireDb();
    const rows = await prisma.farmEvent.findMany({
      where: {
        farm: {
          farmerUserId: actor.userId,
          ...(farmId ? { id: farmId } : {}),
        },
      },
      include: FARM_INCLUDE,
      orderBy: [{ eventDate: 'desc' }, { createdAt: 'desc' }],
    });
    return rows.map((row) => mapEvent(row, false));
  }

  async createFarmerEvent(
    actor: AuthenticatedUser,
    dto: CreateFarmEventRequest,
  ): Promise<FarmEventDto> {
    const prisma = this.requireDb();
    const farm = await prisma.farm.findUnique({
      where: { id: dto.farmId },
      select: { id: true, farmerUserId: true, status: true },
    });
    if (!farm) {
      throw new NotFoundException({ code: 'FARM_NOT_FOUND', message: 'Farm not found' });
    }
    if (farm.farmerUserId !== actor.userId) {
      throw new ForbiddenException({
        code: 'FARM_OWNERSHIP_FORBIDDEN',
        message: 'You can only add events to your own farms',
      });
    }
    if (dto.status === 'PUBLISHED' && farm.status !== 'PUBLISHED') {
      throw new BadRequestException({
        code: 'FARM_NOT_PUBLISHED',
        message: 'Publish your farm before publishing events for it (you can save as Draft now).',
      });
    }

    const created = await prisma.farmEvent.create({
      data: {
        farmId: farm.id,
        titleEn: dto.titleEn,
        titleTa: dto.titleTa?.trim() || null,
        descriptionEn: dto.descriptionEn,
        descriptionTa: dto.descriptionTa?.trim() || null,
        category: dto.category,
        eventDate: new Date(`${dto.eventDate}T00:00:00.000Z`),
        endDate: dto.endDate ? new Date(`${dto.endDate}T00:00:00.000Z`) : null,
        startTime: dto.startTime ?? null,
        endTime: dto.endTime ?? null,
        entryFeePaise:
          dto.entryFeeInr !== null && dto.entryFeeInr !== undefined
            ? dto.entryFeeInr * 100
            : null,
        maxCapacity: dto.maxCapacity ?? null,
        highlights: dto.highlights?.trim() || null,
        imageUrl: dto.imageUrl ?? null,
        showContact: dto.showContact,
        status: dto.status,
      },
      include: FARM_INCLUDE,
    });

    return mapEvent(created, false);
  }

  async updateFarmerEvent(
    actor: AuthenticatedUser,
    eventId: string,
    dto: UpdateFarmEventRequest,
  ): Promise<FarmEventDto> {
    const prisma = this.requireDb();
    const existing = await prisma.farmEvent.findUnique({
      where: { id: eventId },
      include: { farm: { select: { farmerUserId: true, status: true } } },
    });
    if (!existing) {
      throw new NotFoundException({ code: 'EVENT_NOT_FOUND', message: 'Event not found' });
    }
    if (existing.farm.farmerUserId !== actor.userId) {
      throw new ForbiddenException({
        code: 'EVENT_OWNERSHIP_FORBIDDEN',
        message: 'You can only edit events on your own farms',
      });
    }
    if (dto.status === 'PUBLISHED' && existing.farm.status !== 'PUBLISHED') {
      throw new BadRequestException({
        code: 'FARM_NOT_PUBLISHED',
        message: 'Publish your farm before publishing this event.',
      });
    }

    const updated = await prisma.farmEvent.update({
      where: { id: eventId },
      data: {
        ...(dto.titleEn !== undefined ? { titleEn: dto.titleEn } : {}),
        ...(dto.titleTa !== undefined ? { titleTa: dto.titleTa?.trim() || null } : {}),
        ...(dto.descriptionEn !== undefined ? { descriptionEn: dto.descriptionEn } : {}),
        ...(dto.descriptionTa !== undefined
          ? { descriptionTa: dto.descriptionTa?.trim() || null }
          : {}),
        ...(dto.category !== undefined ? { category: dto.category } : {}),
        ...(dto.eventDate !== undefined
          ? { eventDate: new Date(`${dto.eventDate}T00:00:00.000Z`) }
          : {}),
        ...(dto.endDate !== undefined
          ? { endDate: dto.endDate ? new Date(`${dto.endDate}T00:00:00.000Z`) : null }
          : {}),
        ...(dto.startTime !== undefined ? { startTime: dto.startTime ?? null } : {}),
        ...(dto.endTime !== undefined ? { endTime: dto.endTime ?? null } : {}),
        ...(dto.entryFeeInr !== undefined
          ? {
              entryFeePaise:
                dto.entryFeeInr !== null ? dto.entryFeeInr * 100 : null,
            }
          : {}),
        ...(dto.maxCapacity !== undefined ? { maxCapacity: dto.maxCapacity ?? null } : {}),
        ...(dto.highlights !== undefined ? { highlights: dto.highlights?.trim() || null } : {}),
        ...(dto.imageUrl !== undefined ? { imageUrl: dto.imageUrl ?? null } : {}),
        ...(dto.showContact !== undefined ? { showContact: dto.showContact } : {}),
        ...(dto.status !== undefined ? { status: dto.status } : {}),
      },
      include: FARM_INCLUDE,
    });

    return mapEvent(updated, false);
  }

  async deleteFarmerEvent(actor: AuthenticatedUser, eventId: string): Promise<{ deleted: true }> {
    const prisma = this.requireDb();
    const existing = await prisma.farmEvent.findUnique({
      where: { id: eventId },
      include: { farm: { select: { farmerUserId: true } } },
    });
    if (!existing) {
      throw new NotFoundException({ code: 'EVENT_NOT_FOUND', message: 'Event not found' });
    }
    if (existing.farm.farmerUserId !== actor.userId) {
      throw new ForbiddenException({
        code: 'EVENT_OWNERSHIP_FORBIDDEN',
        message: 'You can only delete events on your own farms',
      });
    }
    await prisma.farmEvent.delete({ where: { id: eventId } });
    return { deleted: true };
  }

  async uploadEventPhoto(file?: Express.Multer.File): Promise<{ url: string; mimeType: string }> {
    if (!file || !file.buffer || file.buffer.length === 0) {
      throw new BadRequestException({
        code: 'FILE_REQUIRED',
        message: 'Upload a PNG, JPEG, or WebP image file',
      });
    }
    const validated = validateFarmPhotoBuffer(file.buffer);
    const fileName = `${crypto.randomUUID()}.${validated.extension}`;
    const env = loadApiEnv();
    const targetDir = path.resolve(env.MEDIA_LOCAL_DIR, 'events');
    await mkdir(targetDir, { recursive: true });
    await writeFile(path.join(targetDir, fileName), file.buffer);
    return {
      url: `/media/files/events/${fileName}`,
      mimeType: validated.mimeType,
    };
  }

  async listAdminEvents(): Promise<FarmEventDto[]> {
    const prisma = this.requireDb();
    const rows = await prisma.farmEvent.findMany({
      include: FARM_INCLUDE,
      orderBy: [{ createdAt: 'desc' }],
      take: 100,
    });
    return rows.map((row) => mapEvent(row, false));
  }

  async adminUpdateStatus(
    actor: AuthenticatedUser,
    eventId: string,
    dto: AdminUpdateFarmEventStatusRequest,
    ipAddress?: string,
  ): Promise<FarmEventDto> {
    const prisma = this.requireDb();
    const existing = await prisma.farmEvent.findUnique({ where: { id: eventId } });
    if (!existing) {
      throw new NotFoundException({ code: 'EVENT_NOT_FOUND', message: 'Event not found' });
    }
    const updated = await prisma.$transaction(async (tx) => {
      const row = await tx.farmEvent.update({
        where: { id: eventId },
        data: { status: dto.status },
        include: FARM_INCLUDE,
      });
      await tx.auditLog.create({
        data: {
          actorUserId: actor.userId,
          actorRole: actor.roles.join(','),
          action: 'FARM_EVENT_STATUS_CHANGED',
          targetType: 'FarmEvent',
          targetId: eventId,
          oldState: { status: existing.status },
          newState: { status: dto.status },
          reason: dto.reason ?? null,
          ipAddress: ipAddress ?? null,
        },
      });
      return row;
    });
    return mapEvent(updated, false);
  }
}
