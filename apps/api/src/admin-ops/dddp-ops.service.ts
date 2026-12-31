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
  AssignFarmDddpRequest,
  CreateDddpProfileRequest,
  DDDP_CODE_PREFIX,
  OpsDddpRequestsQuery,
  OpsDddpsQuery,
  RejectDddpRequest,
  UnassignFarmDddpRequest,
  UpdateDddpDistrictRequest,
  UpdateDddpStatusRequest,
  formatDddpCode,
} from '@ttps/shared';
import { PrismaClientKnownRequestError } from '@prisma/client/runtime/client';
import type { Prisma, PrismaClient } from '../../generated/prisma/client';
import { RequestMeta } from '../auth/auth.service';
import { AuthenticatedUser } from '../auth/auth.types';
import { paginateDateIdKeyset } from '../common/cursor-pagination';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class DddpOpsService {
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

  private isStaffOnly(actor: AuthenticatedUser): boolean {
    return !actor.roles.includes('ADMIN');
  }

  private assertStaffDistrictScope(actor: AuthenticatedUser, districtId: string): void {
    if (this.isStaffOnly(actor) && !actor.districtScopes.includes(districtId)) {
      throw new ForbiddenException({
        code: 'DISTRICT_SCOPE_FORBIDDEN',
        message: 'You do not have access to this district',
      });
    }
  }

  async listDddpProfiles(actor: AuthenticatedUser, filters: OpsDddpsQuery) {
    const prisma = this.requireDb();
    const staffOnly = this.isStaffOnly(actor);
    if (staffOnly && filters.districtId && !actor.districtScopes.includes(filters.districtId)) {
      throw new ForbiddenException({
        code: 'DISTRICT_SCOPE_FORBIDDEN',
        message: 'Requested district is outside your staff scope',
      });
    }

    const where: Prisma.DDDPProfileWhereInput = {};
    if (filters.status) where.status = filters.status;
    if (staffOnly) {
      where.districtId = filters.districtId
        ? filters.districtId
        : { in: actor.districtScopes.length > 0 ? actor.districtScopes : ['00000000-0000-0000-0000-000000000000'] };
    } else if (filters.districtId) {
      where.districtId = filters.districtId;
    }

    const pageResult = await paginateDateIdKeyset({
      cursor: filters.cursor,
      direction: filters.direction,
      page: filters.page,
      limit: filters.limit,
      sortOrder: 'desc',
      field: 'createdAt',
      baseWhere: where as Record<string, unknown>,
      findMany: ({ where: w, orderBy, take, skip }) =>
        prisma.dDDPProfile.findMany({
          where: w as Prisma.DDDPProfileWhereInput,
          orderBy: orderBy as Prisma.DDDPProfileOrderByWithRelationInput[],
          take,
          skip,
          include: {
            user: {
              select: staffOnly
                ? { id: true, fullName: true, status: true }
                : { id: true, fullName: true, email: true, phone: true, status: true },
            },
            district: { select: { id: true, code: true, nameEn: true, nameTa: true, state: true } },
            _count: { select: { assignments: { where: { isActive: true } } } },
          },
        }),
      findFirst: ({ where: w }) =>
        prisma.dDDPProfile.findFirst({ where: w as Prisma.DDDPProfileWhereInput, select: { id: true } }),
      count: ({ where: w }) => prisma.dDDPProfile.count({ where: w as Prisma.DDDPProfileWhereInput }),
    });

    if (pageResult.items.length === 0) {
      return { items: [], pagination: pageResult.pagination };
    }
    const totalByProfile = await prisma.farmDDDPAssignment.groupBy({
      by: ['dddpProfileId'],
      where: { dddpProfileId: { in: pageResult.items.map((p) => p.id) } },
      _count: { _all: true },
    });
    const totalMap = new Map(totalByProfile.map((row) => [row.dddpProfileId, row._count._all]));

    return {
      items: pageResult.items.map((p) => ({
        ...p,
        canChangeDistrict: (totalMap.get(p.id) ?? 0) === 0,
      })),
      pagination: pageResult.pagination,
    };
  }

  async listDddpUsersForSetup() {
    const prisma = this.requireDb();
    return prisma.user.findMany({
      where: {
        userRoles: { some: { role: { code: 'DDDP' } } },
      },
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        email: true,
        phone: true,
        fullName: true,
        status: true,
        dddpProfile: {
          select: { id: true, dddpCode: true, districtId: true, status: true },
        },
      },
    });
  }

  private async allocateNextDddpCode(tx: Prisma.TransactionClient): Promise<string> {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(770304)`;
    const existing = await tx.dDDPProfile.findMany({
      where: { dddpCode: { startsWith: DDDP_CODE_PREFIX } },
      select: { dddpCode: true },
    });
    let maxSeq = 0;
    for (const row of existing) {
      const match = /^TTPS-DDDP-(\d+)$/.exec(row.dddpCode);
      const digits = match?.[1];
      if (!digits) continue;
      const num = Number.parseInt(digits, 10);
      if (Number.isFinite(num) && num > maxSeq) maxSeq = num;
    }
    return formatDddpCode(maxSeq + 1);
  }

  async createDddpProfile(actor: AuthenticatedUser, dto: CreateDddpProfileRequest, meta: RequestMeta) {
    const prisma = this.requireDb();
    const requestedCode = dto.dddpCode?.trim() || undefined;

    const [user, district, existingCode] = await Promise.all([
      prisma.user.findUnique({
        where: { id: dto.userId },
        include: {
          userRoles: { include: { role: true } },
          dddpProfile: true,
        },
      }),
      prisma.district.findUnique({ where: { id: dto.districtId } }),
      requestedCode
        ? prisma.dDDPProfile.findUnique({ where: { dddpCode: requestedCode } })
        : Promise.resolve(null),
    ]);

    if (!user) {
      throw new NotFoundException({ code: 'USER_NOT_FOUND', message: 'User not found' });
    }
    if (!district) {
      throw new NotFoundException({ code: 'DISTRICT_NOT_FOUND', message: 'District not found' });
    }

    const roleCodes = user.userRoles.map((ur) => ur.role.code);
    if (roleCodes.includes('FRANCHISE_PARTNER') || roleCodes.includes('INDEPENDENT_PARTNER')) {
      throw new ConflictException({
        code: 'PARTNER_CANNOT_BE_DDDP',
        message: 'A DDDP cannot be a Franchise Partner or Independent Network Partner',
      });
    }
    if (!roleCodes.includes('DDDP')) {
      throw new BadRequestException({
        code: 'USER_NOT_DDDP',
        message: 'Target user must hold the DDDP role before creating a DDDP profile',
      });
    }
    if (user.dddpProfile) {
      throw new ConflictException({
        code: 'DDDP_PROFILE_EXISTS',
        message: 'This user already has a DDDP profile',
      });
    }
    if (existingCode && requestedCode) {
      throw new ConflictException({
        code: 'DDDP_CODE_EXISTS',
        message: `DDDP code '${requestedCode}' is already in use`,
      });
    }

    return prisma.$transaction(async (tx) => {
      const assignedCode = requestedCode ?? (await this.allocateNextDddpCode(tx));
      const profile = await tx.dDDPProfile.create({
        data: {
          userId: dto.userId,
          dddpCode: assignedCode,
          districtId: dto.districtId,
          status: 'ACTIVE',
        },
        include: {
          user: { select: { id: true, fullName: true, email: true } },
          district: { select: { id: true, code: true, nameEn: true, nameTa: true } },
        },
      });

      await tx.auditLog.create({
        data: {
          actorUserId: actor.userId,
          actorRole: actor.roles.join(','),
          action: 'DDDP_PROFILE_CREATED',
          targetType: 'DDDPProfile',
          targetId: profile.id,
          newState: {
            userId: profile.userId,
            dddpCode: profile.dddpCode,
            districtId: profile.districtId,
            status: profile.status,
          },
          ipAddress: meta.ipAddress ?? null,
        },
      });

      return profile;
    });
  }

  async updateDddpStatus(
    actor: AuthenticatedUser,
    dddpProfileId: string,
    dto: UpdateDddpStatusRequest,
    meta: RequestMeta
  ) {
    const prisma = this.requireDb();
    const existing = await prisma.dDDPProfile.findUnique({ where: { id: dddpProfileId } });
    if (!existing) {
      throw new NotFoundException({ code: 'DDDP_NOT_FOUND', message: 'DDDP profile not found' });
    }

    return prisma.$transaction(async (tx) => {
      const updated = await tx.dDDPProfile.update({
        where: { id: dddpProfileId },
        data: { status: dto.status },
      });

      let closedAssignments = 0;
      if (dto.status !== 'ACTIVE') {
        const res = await tx.farmDDDPAssignment.updateMany({
          where: { dddpProfileId, isActive: true },
          data: {
            isActive: false,
            endedAt: new Date(),
            endedById: actor.userId,
            endReason: dto.reason ?? `DDDP status changed to ${dto.status}`,
          },
        });
        closedAssignments = res.count;
      }

      await tx.auditLog.create({
        data: {
          actorUserId: actor.userId,
          actorRole: actor.roles.join(','),
          action: 'DDDP_STATUS_UPDATED',
          targetType: 'DDDPProfile',
          targetId: dddpProfileId,
          oldState: { status: existing.status },
          newState: { status: updated.status, closedAssignments },
          reason: dto.reason ?? null,
          ipAddress: meta.ipAddress ?? null,
        },
      });

      return updated;
    });
  }

  async updateDddpDistrict(
    actor: AuthenticatedUser,
    dddpProfileId: string,
    dto: UpdateDddpDistrictRequest,
    meta: RequestMeta
  ) {
    const prisma = this.requireDb();
    const [existing, district, totalAssignmentCount] = await Promise.all([
      prisma.dDDPProfile.findUnique({ where: { id: dddpProfileId } }),
      prisma.district.findUnique({ where: { id: dto.districtId } }),
      prisma.farmDDDPAssignment.count({ where: { dddpProfileId } }),
    ]);
    if (!existing) {
      throw new NotFoundException({ code: 'DDDP_NOT_FOUND', message: 'DDDP profile not found' });
    }
    if (!district) {
      throw new NotFoundException({ code: 'DISTRICT_NOT_FOUND', message: 'District not found' });
    }
    if (existing.districtId === dto.districtId) {
      return existing;
    }
    if (totalAssignmentCount > 0) {
      throw new ConflictException({
        code: 'DDDP_DISTRICT_LOCKED_BY_ASSIGNMENTS',
        message: 'Cannot change district once this DDDP has active or historical farm assignments',
      });
    }

    return prisma.$transaction(async (tx) => {
      const updated = await tx.dDDPProfile.update({
        where: { id: dddpProfileId },
        data: { districtId: dto.districtId },
        include: {
          district: { select: { id: true, code: true, nameEn: true, nameTa: true, state: true } },
        },
      });

      await tx.auditLog.create({
        data: {
          actorUserId: actor.userId,
          actorRole: actor.roles.join(','),
          action: 'DDDP_DISTRICT_UPDATED',
          targetType: 'DDDPProfile',
          targetId: dddpProfileId,
          oldState: { districtId: existing.districtId },
          newState: { districtId: updated.districtId },
          reason: dto.reason,
          ipAddress: meta.ipAddress ?? null,
        },
      });

      return updated;
    });
  }

  async rejectDddpRequest(
    actor: AuthenticatedUser,
    requestId: string,
    dto: RejectDddpRequest,
    meta: RequestMeta
  ) {
    const prisma = this.requireDb();
    const reqRecord = await prisma.dDDPSupportRequest.findUnique({
      where: { id: requestId },
      include: { farm: { select: { id: true, districtId: true } } },
    });
    if (!reqRecord) {
      throw new NotFoundException({
        code: 'DDDP_REQUEST_NOT_FOUND',
        message: 'DDDP support request not found',
      });
    }
    this.assertStaffDistrictScope(actor, reqRecord.farm.districtId);

    if (reqRecord.status !== 'PENDING') {
      throw new ConflictException({
        code: 'DDDP_REQUEST_NOT_PENDING',
        message: `Cannot reject DDDP request in status ${reqRecord.status}`,
      });
    }

    return prisma.$transaction(async (tx) => {
      const updated = await tx.dDDPSupportRequest.update({
        where: { id: requestId },
        data: { status: 'REJECTED' },
      });

      await tx.auditLog.create({
        data: {
          actorUserId: actor.userId,
          actorRole: actor.roles.join(','),
          action: 'DDDP_SUPPORT_REQUEST_REJECTED',
          targetType: 'DDDPSupportRequest',
          targetId: requestId,
          oldState: { status: reqRecord.status, farmId: reqRecord.farmId },
          newState: { status: 'REJECTED', farmId: reqRecord.farmId },
          reason: dto.reason,
          ipAddress: meta.ipAddress ?? null,
        },
      });

      return updated;
    });
  }

  async assignFarmDddp(
    actor: AuthenticatedUser,
    farmId: string,
    dto: AssignFarmDddpRequest,
    meta: RequestMeta
  ) {
    const prisma = this.requireDb();
    const [farm, dddp] = await Promise.all([
      prisma.farm.findUnique({ where: { id: farmId } }),
      prisma.dDDPProfile.findUnique({ where: { id: dto.dddpProfileId } }),
    ]);

    if (!farm) {
      throw new NotFoundException({ code: 'FARM_NOT_FOUND', message: 'Farm not found' });
    }
    this.assertStaffDistrictScope(actor, farm.districtId);

    if (!dddp) {
      throw new NotFoundException({ code: 'DDDP_NOT_FOUND', message: 'DDDP profile not found' });
    }
    if (farm.status === 'SUSPENDED' || farm.status === 'REJECTED') {
      throw new ConflictException({
        code: 'FARM_NOT_ELIGIBLE_FOR_DDDP',
        message: `Cannot assign a DDDP when farm status is ${farm.status}`,
      });
    }
    if (dddp.status !== 'ACTIVE') {
      throw new ConflictException({
        code: 'DDDP_NOT_ACTIVE',
        message: `Cannot assign DDDP because profile status is ${dddp.status}`,
      });
    }
    if (farm.districtId !== dddp.districtId) {
      throw new BadRequestException({
        code: 'DDDP_DISTRICT_MISMATCH',
        message: 'Farm and DDDP must be in the same district',
      });
    }

    try {
      return await prisma.$transaction(async (tx) => {
        const activeAssignment = await tx.farmDDDPAssignment.findFirst({
          where: { farmId, isActive: true },
        });

        if (activeAssignment) {
          if (activeAssignment.dddpProfileId === dddp.id) {
            await tx.dDDPSupportRequest.updateMany({
              where: { farmId, status: 'PENDING' },
              data: { status: 'ASSIGNED' },
            });
            return activeAssignment;
          }
          if (!actor.permissions.includes('dddp.reassign')) {
            throw new ForbiddenException({
              code: 'REASSIGN_FORBIDDEN',
              message: 'You do not have permission to reassign an existing DDDP assignment',
            });
          }
        }

        const now = new Date();
        if (activeAssignment) {
          await tx.farmDDDPAssignment.update({
            where: { id: activeAssignment.id },
            data: {
              isActive: false,
              endedAt: now,
              endedById: actor.userId,
              endReason: dto.reason?.trim() || 'Reassigned to another DDDP',
            },
          });
        }

        const assignment = await tx.farmDDDPAssignment.create({
          data: {
            farmId,
            dddpProfileId: dddp.id,
            districtId: farm.districtId,
            assignedById: actor.userId,
            isActive: true,
          },
          include: {
            dddpProfile: {
              select: {
                id: true,
                dddpCode: true,
                status: true,
                user: { select: { id: true, fullName: true } },
              },
            },
          },
        });

        await tx.dDDPSupportRequest.updateMany({
          where: { farmId, status: 'PENDING' },
          data: { status: 'ASSIGNED' },
        });

        await tx.auditLog.create({
          data: {
            actorUserId: actor.userId,
            actorRole: actor.roles.join(','),
            action: activeAssignment ? 'FARM_DDDP_REASSIGNED' : 'FARM_DDDP_ASSIGNED',
            targetType: 'Farm',
            targetId: farmId,
            oldState: activeAssignment
              ? {
                  assignmentId: activeAssignment.id,
                  dddpProfileId: activeAssignment.dddpProfileId,
                }
              : undefined,
            newState: {
              assignmentId: assignment.id,
              dddpProfileId: assignment.dddpProfileId,
              districtId: farm.districtId,
            },
            reason: dto.reason ?? null,
            ipAddress: meta.ipAddress ?? null,
          },
        });

        return assignment;
      });
    } catch (error) {
      if (error instanceof PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException({
          code: 'DDDP_ASSIGNMENT_CONFLICT',
          message: 'Concurrent active DDDP assignment conflict. Refresh and retry.',
        });
      }
      throw error;
    }
  }

  async unassignFarmDddp(
    actor: AuthenticatedUser,
    farmId: string,
    dto: UnassignFarmDddpRequest,
    meta: RequestMeta
  ) {
    const prisma = this.requireDb();
    const farm = await prisma.farm.findUnique({ where: { id: farmId } });
    if (!farm) {
      throw new NotFoundException({ code: 'FARM_NOT_FOUND', message: 'Farm not found' });
    }
    this.assertStaffDistrictScope(actor, farm.districtId);

    const activeAssignment = await prisma.farmDDDPAssignment.findFirst({
      where: { farmId, isActive: true },
    });
    if (!activeAssignment) {
      throw new NotFoundException({
        code: 'NO_ACTIVE_DDDP_ASSIGNMENT',
        message: 'No active DDDP assignment found for this farm',
      });
    }

    return prisma.$transaction(async (tx) => {
      const updated = await tx.farmDDDPAssignment.update({
        where: { id: activeAssignment.id },
        data: {
          isActive: false,
          endedAt: new Date(),
          endedById: actor.userId,
          endReason: dto.reason,
        },
      });

      await tx.auditLog.create({
        data: {
          actorUserId: actor.userId,
          actorRole: actor.roles.join(','),
          action: 'FARM_DDDP_UNASSIGNED',
          targetType: 'Farm',
          targetId: farmId,
          oldState: {
            assignmentId: activeAssignment.id,
            dddpProfileId: activeAssignment.dddpProfileId,
          },
          newState: { isActive: false },
          reason: dto.reason,
          ipAddress: meta.ipAddress ?? null,
        },
      });

      return updated;
    });
  }

  async listDddpRequestsAndActiveAssignments(
    actor: AuthenticatedUser,
    query: OpsDddpRequestsQuery
  ) {
    const prisma = this.requireDb();
    const staffOnly = this.isStaffOnly(actor);
    const scopeFilter =
      staffOnly && actor.districtScopes.length > 0
        ? { in: actor.districtScopes }
        : staffOnly
          ? { in: ['00000000-0000-0000-0000-000000000000'] }
          : undefined;

    const reqWhere: Prisma.DDDPSupportRequestWhereInput = {
      ...(query.status ? { status: query.status } : {}),
      ...(scopeFilter ? { farm: { districtId: scopeFilter } } : {}),
    };

    const [requestsPage, activeAssignments, assignmentHistory, pendingCount, assignedCount, rejectedCount] =
      await Promise.all([
        paginateDateIdKeyset({
          cursor: query.cursor,
          direction: query.direction,
          page: query.page,
          limit: query.limit,
          sortOrder: 'desc',
          field: 'createdAt',
          baseWhere: reqWhere as Record<string, unknown>,
          findMany: ({ where: w, orderBy, take, skip }) =>
            prisma.dDDPSupportRequest.findMany({
              where: w as Prisma.DDDPSupportRequestWhereInput,
              orderBy: orderBy as Prisma.DDDPSupportRequestOrderByWithRelationInput[],
              take,
              skip,
              include: {
                farm: {
                  select: {
                    id: true,
                    name: true,
                    nameTa: true,
                    city: true,
                    status: true,
                    districtId: true,
                    district: { select: { id: true, nameEn: true, nameTa: true, state: true } },
                    dddpAssignments: {
                      where: { isActive: true },
                      take: 1,
                      include: {
                        dddpProfile: {
                          select: {
                            id: true,
                            dddpCode: true,
                            user: { select: staffOnly ? { fullName: true } : { fullName: true, email: true } },
                          },
                        },
                      },
                    },
                  },
                },
                requestedBy: {
                  select: staffOnly
                    ? { id: true, fullName: true }
                    : { id: true, fullName: true, email: true, phone: true },
                },
              },
            }),
          findFirst: ({ where: w }) =>
            prisma.dDDPSupportRequest.findFirst({
              where: w as Prisma.DDDPSupportRequestWhereInput,
              select: { id: true },
            }),
          count: ({ where: w }) =>
            prisma.dDDPSupportRequest.count({ where: w as Prisma.DDDPSupportRequestWhereInput }),
        }),
        prisma.farmDDDPAssignment.findMany({
          where: {
            isActive: true,
            ...(scopeFilter ? { districtId: scopeFilter } : {}),
          },
          orderBy: { assignedAt: 'desc' },
          take: 100,
          include: {
            farm: {
              select: {
                id: true,
                name: true,
                nameTa: true,
                status: true,
                district: { select: { id: true, nameEn: true, nameTa: true } },
              },
            },
            dddpProfile: {
              select: {
                id: true,
                dddpCode: true,
                status: true,
                user: { select: staffOnly ? { id: true, fullName: true } : { id: true, fullName: true, email: true } },
              },
            },
          },
        }),
        prisma.farmDDDPAssignment.findMany({
          where: {
            isActive: false,
            ...(scopeFilter ? { districtId: scopeFilter } : {}),
          },
          orderBy: [{ endedAt: 'desc' }, { assignedAt: 'desc' }],
          take: 50,
          include: {
            farm: {
              select: {
                id: true,
                name: true,
                nameTa: true,
                district: { select: { id: true, nameEn: true, nameTa: true } },
              },
            },
            dddpProfile: {
              select: {
                id: true,
                dddpCode: true,
                user: { select: staffOnly ? { id: true, fullName: true } : { id: true, fullName: true, email: true } },
              },
            },
            endedBy: {
              select: { fullName: true },
            },
          },
        }),
        prisma.dDDPSupportRequest.count({
          where: { status: 'PENDING', ...(scopeFilter ? { farm: { districtId: scopeFilter } } : {}) },
        }),
        prisma.dDDPSupportRequest.count({
          where: { status: 'ASSIGNED', ...(scopeFilter ? { farm: { districtId: scopeFilter } } : {}) },
        }),
        prisma.dDDPSupportRequest.count({
          where: { status: 'REJECTED', ...(scopeFilter ? { farm: { districtId: scopeFilter } } : {}) },
        }),
      ]);

    return {
      requests: requestsPage.items,
      pagination: requestsPage.pagination,
      activeAssignments,
      assignmentHistory,
      requestCounts: {
        pending: pendingCount,
        assigned: assignedCount,
        rejected: rejectedCount,
      },
    };
  }
}
