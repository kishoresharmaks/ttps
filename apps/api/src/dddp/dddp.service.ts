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
  CreateDddpFieldNoteRequest,
  evaluateFarmReadiness,
  MAX_FARM_PHOTOS_PER_FARM,
  UpdateFarmDetailsRequest,
} from '@ttps/shared';
import { Prisma, PrismaClient } from '../../generated/prisma/client';
import { RequestMeta } from '../auth/auth.service';
import { validateFarmPhotoBuffer } from '../media/image-validator';
import { MEDIA_STORAGE, type MediaStorage } from '../media/media-storage.interface';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class DddpService {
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

  private async requireActiveDddpProfile(prisma: PrismaClient, userId: string) {
    const profile = await prisma.dDDPProfile.findUnique({
      where: { userId },
      include: {
        user: { select: { id: true, fullName: true, email: true, phone: true } },
        district: { select: { id: true, code: true, nameEn: true, nameTa: true, state: true } },
      },
    });
    if (!profile) {
      throw new NotFoundException({
        code: 'DDDP_PROFILE_NOT_FOUND',
        message: 'DDDP profile is not configured for this account',
      });
    }
    if (profile.status !== 'ACTIVE') {
      throw new ForbiddenException({
        code: 'DDDP_PROFILE_INACTIVE',
        message: `DDDP portal access requires ACTIVE status (current: ${profile.status})`,
      });
    }
    return profile;
  }

  private async requireAssignedFarm(prisma: PrismaClient, userId: string, farmId: string) {
    const profile = await this.requireActiveDddpProfile(prisma, userId);

    const assignment = await prisma.farmDDDPAssignment.findFirst({
      where: {
        farmId,
        dddpProfileId: profile.id,
        districtId: profile.districtId,
        isActive: true,
      },
    });
    if (!assignment) {
      throw new ForbiddenException({
        code: 'DDDP_ASSIGNMENT_REQUIRED',
        message: 'You are not actively assigned to this farm',
      });
    }

    const farm = await prisma.farm.findUnique({
      where: { id: farmId },
      include: {
        district: { select: { id: true, code: true, nameEn: true, nameTa: true, state: true } },
        farmerUser: {
          select: {
            id: true,
            fullName: true,
            farmerProfile: { select: { displayName: true, bio: true } },
          },
        },
        media: { orderBy: { sortOrder: 'asc' } },
        activities: { orderBy: { createdAt: 'asc' } },
        facilities: { orderBy: { createdAt: 'asc' } },
        foodItems: { orderBy: { createdAt: 'asc' } },
        revisions: {
          orderBy: { createdAt: 'desc' },
          select: {
            id: true,
            status: true,
            payload: true,
            reviewReason: true,
            createdAt: true,
            submittedById: true,
          },
        },
        dddpFieldNotes: {
          orderBy: { createdAt: 'desc' },
          include: {
            authorUser: { select: { id: true, fullName: true } },
          },
        },
      },
    });
    if (!farm) {
      throw new NotFoundException({ code: 'FARM_NOT_FOUND', message: 'Farm not found' });
    }

    return { profile, assignment, farm };
  }

  async getProfile(userId: string) {
    const prisma = this.requireDb();
    return this.requireActiveDddpProfile(prisma, userId);
  }

  async getDistrictDirectory(userId: string) {
    const prisma = this.requireDb();
    const profile = await this.requireActiveDddpProfile(prisma, userId);

    const [
      peers,
      statusCounts,
      publishedFarms,
      activeAssignmentsCount,
      historicalAssignmentsCount,
      pendingDistrictRequestsCount,
    ] = await Promise.all([
      prisma.dDDPProfile.findMany({
        where: { districtId: profile.districtId },
        orderBy: [{ status: 'asc' }, { dddpCode: 'asc' }],
        select: {
          id: true,
          dddpCode: true,
          status: true,
          createdAt: true,
          user: { select: { fullName: true } },
          _count: { select: { assignments: { where: { isActive: true } } } },
        },
      }),
      prisma.farm.groupBy({
        by: ['status'],
        where: { districtId: profile.districtId },
        _count: { _all: true },
      }),
      prisma.farm.findMany({
        where: { districtId: profile.districtId, status: 'PUBLISHED' },
        orderBy: { updatedAt: 'desc' },
        take: 50,
        select: {
          id: true,
          slug: true,
          name: true,
          nameTa: true,
          city: true,
          partnerType: true,
          partnerBrandName: true,
          approvedCapacity: true,
        },
      }),
      prisma.farmDDDPAssignment.count({
        where: { dddpProfileId: profile.id, isActive: true },
      }),
      prisma.farmDDDPAssignment.count({
        where: { dddpProfileId: profile.id, isActive: false },
      }),
      prisma.dDDPSupportRequest.count({
        where: { status: 'PENDING', farm: { districtId: profile.districtId } },
      }),
    ]);

    return {
      profile,
      stats: {
        activeAssignmentsCount,
        historicalAssignmentsCount,
        pendingDistrictRequestsCount,
        farmStatusBreakdown: statusCounts.map((row) => ({
          status: row.status,
          count: row._count._all,
        })),
      },
      peers: peers.map((peer) => ({
        id: peer.id,
        dddpCode: peer.dddpCode,
        status: peer.status,
        createdAt: peer.createdAt,
        fullName: peer.user.fullName,
        activeAssignmentsCount: peer._count.assignments,
        isCurrentUser: peer.id === profile.id,
      })),
      publishedFarms,
    };
  }

  async listDistrictSupportRequests(userId: string) {
    const prisma = this.requireDb();
    const profile = await this.requireActiveDddpProfile(prisma, userId);

    const requests = await prisma.dDDPSupportRequest.findMany({
      where: { farm: { districtId: profile.districtId } },
      orderBy: { createdAt: 'desc' },
      take: 50,
      include: {
        farm: {
          select: {
            id: true,
            name: true,
            nameTa: true,
            city: true,
            status: true,
            dddpAssignments: {
              where: { isActive: true },
              select: {
                dddpProfileId: true,
                dddpProfile: { select: { dddpCode: true } },
              },
            },
          },
        },
        requestedBy: {
          select: {
            fullName: true,
            farmerProfile: { select: { displayName: true } },
          },
        },
      },
    });

    return requests.map((reqRow) => {
      const activeAssignment = reqRow.farm.dddpAssignments[0] ?? null;
      return {
        id: reqRow.id,
        status: reqRow.status,
        notes: reqRow.notes,
        createdAt: reqRow.createdAt,
        updatedAt: reqRow.updatedAt,
        farm: {
          id: reqRow.farm.id,
          name: reqRow.farm.name,
          nameTa: reqRow.farm.nameTa,
          city: reqRow.farm.city,
          status: reqRow.farm.status,
        },
        requestedByName:
          reqRow.requestedBy.farmerProfile?.displayName ||
          reqRow.requestedBy.fullName ||
          'Farmer',
        assignedDddpCode: activeAssignment?.dddpProfile.dddpCode ?? null,
        assignedToMe: activeAssignment?.dddpProfileId === profile.id,
      };
    });
  }

  async getAssignmentAndActivityHistory(userId: string) {
    const prisma = this.requireDb();
    const profile = await this.requireActiveDddpProfile(prisma, userId);

    const [assignments, activities, recentNotes] = await Promise.all([
      prisma.farmDDDPAssignment.findMany({
        where: { dddpProfileId: profile.id },
        orderBy: { assignedAt: 'desc' },
        take: 50,
        include: {
          farm: {
            select: {
              id: true,
              name: true,
              nameTa: true,
              city: true,
              status: true,
            },
          },
          district: { select: { id: true, nameEn: true, nameTa: true } },
          assignedBy: { select: { fullName: true } },
          endedBy: { select: { fullName: true } },
        },
      }),
      prisma.auditLog.findMany({
        where: { actorUserId: userId, actorRole: 'DDDP' },
        orderBy: { createdAt: 'desc' },
        take: 50,
        select: {
          id: true,
          action: true,
          targetType: true,
          targetId: true,
          newState: true,
          createdAt: true,
        },
      }),
      prisma.dDDPFieldNote.findMany({
        where: { dddpProfileId: profile.id },
        orderBy: { createdAt: 'desc' },
        take: 30,
        include: {
          farm: { select: { id: true, name: true, nameTa: true } },
        },
      }),
    ]);

    const activityFarmIds = Array.from(
      new Set(
        activities
          .filter((a) => a.targetType === 'Farm' && typeof a.targetId === 'string')
          .map((a) => a.targetId as string)
      )
    );
    const activityFarms =
      activityFarmIds.length > 0
        ? await prisma.farm.findMany({
            where: { id: { in: activityFarmIds } },
            select: { id: true, name: true, nameTa: true },
          })
        : [];
    const farmNameMap = new Map(activityFarms.map((f) => [f.id, f]));

    return {
      profile,
      assignments,
      activities: activities.map((entry) => {
        const matchedFarm = entry.targetId ? farmNameMap.get(entry.targetId) : undefined;
        return {
          ...entry,
          farmName: matchedFarm?.name ?? null,
          farmNameTa: matchedFarm?.nameTa ?? null,
        };
      }),
      recentNotes,
    };
  }

  async listAssignedFarms(userId: string) {
    const prisma = this.requireDb();
    const profile = await this.requireActiveDddpProfile(prisma, userId);

    const assignments = await prisma.farmDDDPAssignment.findMany({
      where: {
        dddpProfileId: profile.id,
        districtId: profile.districtId,
        isActive: true,
      },
      orderBy: { assignedAt: 'desc' },
      include: {
        farm: {
          include: {
            district: { select: { id: true, code: true, nameEn: true, nameTa: true, state: true } },
            farmerUser: {
              select: {
                id: true,
                fullName: true,
                farmerProfile: { select: { displayName: true } },
              },
            },
            media: { select: { id: true } },
            _count: { select: { dddpFieldNotes: true, revisions: true } },
          },
        },
      },
    });

    return assignments.map((a) => ({
      assignmentId: a.id,
      assignedAt: a.assignedAt,
      readiness: evaluateFarmReadiness(a.farm),
      farm: a.farm,
    }));
  }

  async getAssignedFarmDetail(userId: string, farmId: string) {
    const prisma = this.requireDb();
    const { assignment, farm } = await this.requireAssignedFarm(prisma, userId, farmId);
    return {
      assignmentId: assignment.id,
      assignedAt: assignment.assignedAt,
      readiness: evaluateFarmReadiness(farm),
      farm,
    };
  }

  async listFieldNotes(userId: string, farmId: string) {
    const prisma = this.requireDb();
    const { farm } = await this.requireAssignedFarm(prisma, userId, farmId);
    return farm.dddpFieldNotes;
  }

  async addFieldNote(
    userId: string,
    farmId: string,
    dto: CreateDddpFieldNoteRequest,
    meta: RequestMeta
  ) {
    const prisma = this.requireDb();
    const { profile } = await this.requireAssignedFarm(prisma, userId, farmId);

    return prisma.$transaction(async (tx) => {
      const created = await tx.dDDPFieldNote.create({
        data: {
          farmId,
          dddpProfileId: profile.id,
          authorUserId: userId,
          note: dto.note,
          visitDate: dto.visitDate ? new Date(`${dto.visitDate}T00:00:00.000Z`) : null,
        },
        include: {
          authorUser: { select: { id: true, fullName: true } },
        },
      });

      await tx.auditLog.create({
        data: {
          actorUserId: userId,
          actorRole: 'DDDP',
          action: 'DDDP_FIELD_NOTE_ADDED',
          targetType: 'Farm',
          targetId: farmId,
          newState: { noteId: created.id, dddpProfileId: profile.id },
          ipAddress: meta.ipAddress ?? null,
        },
      });

      return created;
    });
  }

  async submitRecommendedEdits(
    userId: string,
    farmId: string,
    dto: UpdateFarmDetailsRequest,
    meta: RequestMeta
  ) {
    const prisma = this.requireDb();
    const { profile, farm } = await this.requireAssignedFarm(prisma, userId, farmId);

    if (farm.status === 'REJECTED' || farm.status === 'SUSPENDED') {
      throw new ConflictException({
        code: 'FARM_NOT_ELIGIBLE_FOR_EDITS',
        message: `Cannot recommend edits when farm status is ${farm.status}`,
      });
    }

    return prisma.$transaction(async (tx) => {
      const revision = await tx.farmRevision.create({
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
          actorRole: 'DDDP',
          action: 'DDDP_RECOMMENDED_EDIT_SUBMITTED',
          targetType: 'Farm',
          targetId: farmId,
          newState: {
            revisionId: revision.id,
            dddpProfileId: profile.id,
            fields: Object.keys(dto),
          },
          ipAddress: meta.ipAddress ?? null,
        },
      });

      return revision;
    });
  }

  async uploadRecommendedPhoto(
    userId: string,
    farmId: string,
    fileBuffer: Buffer,
    meta: RequestMeta
  ) {
    const prisma = this.requireDb();
    const { profile, farm } = await this.requireAssignedFarm(prisma, userId, farmId);

    if (farm.status === 'REJECTED' || farm.status === 'SUSPENDED') {
      throw new ConflictException({
        code: 'FARM_NOT_ELIGIBLE_FOR_MEDIA',
        message: `Cannot upload recommended photos when farm status is ${farm.status}`,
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
            actorRole: 'DDDP',
            action: 'DDDP_MEDIA_UPLOADED',
            targetType: 'Farm',
            targetId: farmId,
            newState: { mediaId: media.id, dddpProfileId: profile.id },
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
}
