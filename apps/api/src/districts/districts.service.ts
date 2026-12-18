import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import {
  AssignStaffDistrictsRequest,
  CreateDistrictRequest,
  DeleteDistrictRequest,
  UpdateDistrictRequest,
  UpdateDistrictStateRequest,
} from '@ttps/shared';
import { DistrictState, PrismaClient } from '../../generated/prisma/client';
import { AuthenticatedUser } from '../auth/auth.types';
import { RequestMeta } from '../auth/auth.service';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class DistrictsService {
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

  async listPublicLiveDistricts() {
    const prisma = this.requireDb();
    return prisma.district.findMany({
      where: { state: 'LIVE' },
      orderBy: { nameEn: 'asc' },
      select: {
        id: true,
        code: true,
        nameEn: true,
        nameTa: true,
        state: true,
      },
    });
  }

  async listOnboardingDistricts() {
    const prisma = this.requireDb();
    return prisma.district.findMany({
      where: { state: { in: ['ONBOARDING', 'LIVE'] } },
      orderBy: { nameEn: 'asc' },
      select: {
        id: true,
        code: true,
        nameEn: true,
        nameTa: true,
        state: true,
      },
    });
  }

  async listAllDistrictsForAdmin() {
    const prisma = this.requireDb();
    return prisma.district.findMany({
      orderBy: { nameEn: 'asc' },
      include: {
        _count: {
          select: {
            farms: true,
            dddpProfiles: true,
            dddpAssignments: true,
            staffScopes: true,
          },
        },
      },
    });
  }

  async listStaffScopedDistricts(districtScopes: string[]) {
    const prisma = this.requireDb();
    if (districtScopes.length === 0) {
      return [];
    }
    return prisma.district.findMany({
      where: { id: { in: districtScopes } },
      orderBy: { nameEn: 'asc' },
      select: {
        id: true,
        code: true,
        nameEn: true,
        nameTa: true,
        state: true,
      },
    });
  }

  async createDistrict(actor: AuthenticatedUser, dto: CreateDistrictRequest, meta: RequestMeta) {
    const prisma = this.requireDb();
    const existing = await prisma.district.findUnique({ where: { code: dto.code } });
    if (existing) {
      throw new ConflictException({
        code: 'DISTRICT_CODE_EXISTS',
        message: `District with code '${dto.code}' already exists`,
      });
    }

    return prisma.$transaction(async (tx) => {
      const created = await tx.district.create({
        data: {
          code: dto.code,
          nameEn: dto.nameEn,
          nameTa: dto.nameTa,
          state: dto.state as DistrictState,
        },
      });

      await tx.auditLog.create({
        data: {
          actorUserId: actor.userId,
          actorRole: actor.roles.join(','),
          action: 'DISTRICT_CREATED',
          targetType: 'District',
          targetId: created.id,
          newState: {
            code: created.code,
            nameEn: created.nameEn,
            nameTa: created.nameTa,
            state: created.state,
          },
          ipAddress: meta.ipAddress ?? null,
        },
      });

      return created;
    });
  }

  async updateDistrictState(
    actor: AuthenticatedUser,
    districtId: string,
    dto: UpdateDistrictStateRequest,
    meta: RequestMeta
  ) {
    const prisma = this.requireDb();
    const existing = await prisma.district.findUnique({ where: { id: districtId } });
    if (!existing) {
      throw new NotFoundException({
        code: 'DISTRICT_NOT_FOUND',
        message: 'District not found',
      });
    }

    if (existing.state === dto.state) {
      return existing;
    }

    // Moving out of LIVE hides listings via district state queries without deleting farm records.
    return prisma.$transaction(async (tx) => {
      const updated = await tx.district.update({
        where: { id: districtId },
        data: { state: dto.state as DistrictState },
      });

      await tx.auditLog.create({
        data: {
          actorUserId: actor.userId,
          actorRole: actor.roles.join(','),
          action: 'DISTRICT_STATE_CHANGED',
          targetType: 'District',
          targetId: districtId,
          oldState: { state: existing.state },
          newState: { state: updated.state },
          reason: dto.reason,
          ipAddress: meta.ipAddress ?? null,
        },
      });

      return updated;
    });
  }

  async updateDistrict(
    actor: AuthenticatedUser,
    districtId: string,
    dto: UpdateDistrictRequest,
    meta: RequestMeta
  ) {
    const prisma = this.requireDb();
    const existing = await prisma.district.findUnique({ where: { id: districtId } });
    if (!existing) {
      throw new NotFoundException({
        code: 'DISTRICT_NOT_FOUND',
        message: 'District not found',
      });
    }

    if (dto.code && dto.code !== existing.code) {
      const duplicate = await prisma.district.findUnique({ where: { code: dto.code } });
      if (duplicate) {
        throw new ConflictException({
          code: 'DISTRICT_CODE_EXISTS',
          message: `District with code '${dto.code}' already exists`,
        });
      }
    }

    return prisma.$transaction(async (tx) => {
      const updated = await tx.district.update({
        where: { id: districtId },
        data: {
          ...(dto.code !== undefined ? { code: dto.code } : {}),
          ...(dto.nameEn !== undefined ? { nameEn: dto.nameEn } : {}),
          ...(dto.nameTa !== undefined ? { nameTa: dto.nameTa } : {}),
        },
      });

      await tx.auditLog.create({
        data: {
          actorUserId: actor.userId,
          actorRole: actor.roles.join(','),
          action: 'DISTRICT_UPDATED',
          targetType: 'District',
          targetId: districtId,
          oldState: {
            code: existing.code,
            nameEn: existing.nameEn,
            nameTa: existing.nameTa,
          },
          newState: {
            code: updated.code,
            nameEn: updated.nameEn,
            nameTa: updated.nameTa,
          },
          reason: dto.reason,
          ipAddress: meta.ipAddress ?? null,
        },
      });

      return updated;
    });
  }

  async deleteDistrict(
    actor: AuthenticatedUser,
    districtId: string,
    dto: DeleteDistrictRequest,
    meta: RequestMeta
  ) {
    const prisma = this.requireDb();
    const existing = await prisma.district.findUnique({
      where: { id: districtId },
      include: {
        _count: {
          select: {
            farms: true,
            dddpProfiles: true,
            dddpAssignments: true,
            staffScopes: true,
          },
        },
      },
    });
    if (!existing) {
      throw new NotFoundException({
        code: 'DISTRICT_NOT_FOUND',
        message: 'District not found',
      });
    }

    const blockers: string[] = [];
    if (existing._count.farms > 0) blockers.push(`${existing._count.farms} farm(s)`);
    if (existing._count.dddpProfiles > 0) blockers.push(`${existing._count.dddpProfiles} DDDP profile(s)`);
    if (existing._count.dddpAssignments > 0) {
      blockers.push(`${existing._count.dddpAssignments} DDDP assignment record(s)`);
    }
    if (existing._count.staffScopes > 0) {
      blockers.push(`${existing._count.staffScopes} staff district scope(s)`);
    }

    if (blockers.length > 0) {
      throw new ConflictException({
        code: 'DISTRICT_IN_USE',
        message: `Cannot delete district '${existing.nameEn}' because it is linked to ${blockers.join(', ')}. Set its rollout state to CLOSED instead.`,
      });
    }

    return prisma.$transaction(async (tx) => {
      await tx.district.delete({ where: { id: districtId } });
      await tx.auditLog.create({
        data: {
          actorUserId: actor.userId,
          actorRole: actor.roles.join(','),
          action: 'DISTRICT_DELETED',
          targetType: 'District',
          targetId: districtId,
          oldState: {
            code: existing.code,
            nameEn: existing.nameEn,
            nameTa: existing.nameTa,
            state: existing.state,
          },
          reason: dto.reason,
          ipAddress: meta.ipAddress ?? null,
        },
      });
      return { deleted: true, id: districtId };
    });
  }

  async assignStaffDistricts(
    actor: AuthenticatedUser,
    staffUserId: string,
    dto: AssignStaffDistrictsRequest,
    meta: RequestMeta
  ) {
    const prisma = this.requireDb();
    const uniqueDistrictIds = [...new Set(dto.districtIds)];

    const staffUser = await prisma.user.findUnique({
      where: { id: staffUserId },
      include: {
        userRoles: { include: { role: true } },
        staffDistrictScopes: { select: { districtId: true } },
      },
    });

    if (!staffUser) {
      throw new NotFoundException({ code: 'USER_NOT_FOUND', message: 'User not found' });
    }

    const isStaff = staffUser.userRoles.some((ur) => ur.role.code === 'STAFF');
    if (!isStaff) {
      throw new BadRequestException({
        code: 'TARGET_NOT_STAFF',
        message: 'District scoping applies only to STAFF users',
      });
    }

    if (uniqueDistrictIds.length > 0) {
      const count = await prisma.district.count({
        where: { id: { in: uniqueDistrictIds } },
      });
      if (count !== uniqueDistrictIds.length) {
        throw new BadRequestException({
          code: 'INVALID_DISTRICT_ID',
          message: 'One or more district IDs do not exist',
        });
      }
    }

    const previousIds = staffUser.staffDistrictScopes.map((s) => s.districtId).sort();

    await prisma.$transaction(async (tx) => {
      await tx.staffProfile.upsert({
        where: { userId: staffUserId },
        update: {},
        create: { userId: staffUserId, isActive: true },
      });

      await tx.staffDistrictScope.deleteMany({ where: { userId: staffUserId } });

      if (uniqueDistrictIds.length > 0) {
        await tx.staffDistrictScope.createMany({
          data: uniqueDistrictIds.map((districtId) => ({
            userId: staffUserId,
            districtId,
            assignedById: actor.userId,
          })),
        });
      }

      await tx.auditLog.create({
        data: {
          actorUserId: actor.userId,
          actorRole: actor.roles.join(','),
          action: 'STAFF_DISTRICT_SCOPES_UPDATED',
          targetType: 'User',
          targetId: staffUserId,
          oldState: { districtIds: previousIds },
          newState: { districtIds: [...uniqueDistrictIds].sort() },
          ipAddress: meta.ipAddress ?? null,
        },
      });
    });

    return {
      userId: staffUserId,
      districtIds: uniqueDistrictIds,
    };
  }
}
