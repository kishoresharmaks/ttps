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
  CatalogueCategoryCode,
  CreateGovernanceTicketRequest,
  GovernanceTicketsQuery,
  UpdateCatalogueItemRequest,
  UpdateGovernanceTicketStatusRequest,
  UpsertCatalogueItemRequest,
  UpsertFranchiseComplianceRequest,
} from '@ttps/shared';
import { JsonNull } from '@prisma/client/runtime/client';
import type { Prisma, PrismaClient } from '../../generated/prisma/client';
import { RequestMeta } from '../auth/auth.service';
import { AuthenticatedUser } from '../auth/auth.types';
import { paginateDateIdKeyset } from '../common/cursor-pagination';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class AdminGovernanceService {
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
    return actor.roles.includes('STAFF') && !actor.roles.includes('ADMIN');
  }

  async listCatalogues(options?: {
    activeOnly?: boolean;
    category?: CatalogueCategoryCode;
    includeUsage?: boolean;
  }) {
    const prisma = this.requireDb();
    const items = await prisma.referenceCatalogueItem.findMany({
      where: {
        ...(options?.activeOnly ? { isActive: true } : {}),
        ...(options?.category ? { category: options.category } : {}),
      },
      orderBy: [{ category: 'asc' }, { sortOrder: 'asc' }, { labelEn: 'asc' }],
    });
    if (!options?.includeUsage) {
      return items;
    }

    const categoryCodes = items
      .filter((i) => i.category === 'FARM_CATEGORY')
      .map((i) => i.code);
    const usageCounts =
      categoryCodes.length > 0
        ? await prisma.farm.groupBy({
            by: ['categoryCode'],
            where: { categoryCode: { in: categoryCodes } },
            _count: { _all: true },
          })
        : [];
    const usageMap = new Map<string, number>();
    for (const row of usageCounts) {
      if (row.categoryCode) {
        usageMap.set(row.categoryCode, row._count._all);
      }
    }
    return items.map((item) => ({
      ...item,
      usageCount: item.category === 'FARM_CATEGORY' ? (usageMap.get(item.code) ?? 0) : 0,
    }));
  }

  async createCatalogueItem(
    actor: AuthenticatedUser,
    dto: UpsertCatalogueItemRequest,
    meta: RequestMeta
  ) {
    const prisma = this.requireDb();
    const existing = await prisma.referenceCatalogueItem.findUnique({
      where: { category_code: { category: dto.category, code: dto.code } },
    });
    if (existing) {
      throw new ConflictException({
        code: 'CATALOGUE_ITEM_EXISTS',
        message: `Catalogue item ${dto.category}:${dto.code} already exists`,
      });
    }

    return prisma.$transaction(async (tx) => {
      const created = await tx.referenceCatalogueItem.create({
        data: {
          category: dto.category,
          code: dto.code,
          labelEn: dto.labelEn,
          labelTa: dto.labelTa ?? null,
          imageUrl: dto.imageUrl ?? null,
          sortOrder: dto.sortOrder,
          isActive: true,
        },
      });
      await tx.auditLog.create({
        data: {
          actorUserId: actor.userId,
          actorRole: actor.roles.join(','),
          action: 'CATALOGUE_ITEM_CREATED',
          targetType: 'ReferenceCatalogueItem',
          targetId: created.id,
          newState: dto,
          ipAddress: meta.ipAddress ?? null,
        },
      });
      return created;
    });
  }

  async updateCatalogueItem(
    actor: AuthenticatedUser,
    itemId: string,
    dto: UpdateCatalogueItemRequest,
    meta: RequestMeta
  ) {
    const prisma = this.requireDb();
    const existing = await prisma.referenceCatalogueItem.findUnique({ where: { id: itemId } });
    if (!existing) {
      throw new NotFoundException({
        code: 'CATALOGUE_ITEM_NOT_FOUND',
        message: 'Reference catalogue item not found',
      });
    }

    if (dto.code !== undefined && dto.code !== existing.code) {
      const dup = await prisma.referenceCatalogueItem.findUnique({
        where: { category_code: { category: existing.category, code: dto.code } },
      });
      if (dup && dup.id !== itemId) {
        throw new ConflictException({
          code: 'CATALOGUE_ITEM_EXISTS',
          message: `Catalogue item ${existing.category}:${dto.code} already exists`,
        });
      }
      if (existing.category === 'FARM_CATEGORY') {
        const farmRefs = await prisma.farm.count({ where: { categoryCode: existing.code } });
        if (farmRefs > 0) {
          throw new ConflictException({
            code: 'CATALOGUE_CODE_IN_USE',
            message: `Cannot change code '${existing.code}' because ${farmRefs} farm(s) already reference it. Edit its English/Tamil labels or sort order instead.`,
          });
        }
      }
    }

    return prisma.$transaction(async (tx) => {
      const updated = await tx.referenceCatalogueItem.update({
        where: { id: itemId },
        data: {
          ...(dto.code !== undefined ? { code: dto.code } : {}),
          ...(dto.labelEn !== undefined ? { labelEn: dto.labelEn } : {}),
          ...(dto.labelTa !== undefined ? { labelTa: dto.labelTa ? dto.labelTa : null } : {}),
          ...(dto.imageUrl !== undefined ? { imageUrl: dto.imageUrl ? dto.imageUrl : null } : {}),
          ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
          ...(dto.sortOrder !== undefined ? { sortOrder: dto.sortOrder } : {}),
        },
      });
      await tx.auditLog.create({
        data: {
          actorUserId: actor.userId,
          actorRole: actor.roles.join(','),
          action: 'CATALOGUE_ITEM_UPDATED',
          targetType: 'ReferenceCatalogueItem',
          targetId: itemId,
          oldState: {
            code: existing.code,
            labelEn: existing.labelEn,
            labelTa: existing.labelTa,
            isActive: existing.isActive,
            sortOrder: existing.sortOrder,
          },
          newState: dto,
          ipAddress: meta.ipAddress ?? null,
        },
      });
      return updated;
    });
  }

  async deleteCatalogueItem(actor: AuthenticatedUser, itemId: string, meta: RequestMeta) {
    const prisma = this.requireDb();
    const existing = await prisma.referenceCatalogueItem.findUnique({ where: { id: itemId } });
    if (!existing) {
      throw new NotFoundException({
        code: 'CATALOGUE_ITEM_NOT_FOUND',
        message: 'Reference catalogue item not found',
      });
    }

    if (existing.category === 'FARM_CATEGORY') {
      const farmRefs = await prisma.farm.count({ where: { categoryCode: existing.code } });
      if (farmRefs > 0) {
        throw new ConflictException({
          code: 'CATALOGUE_ITEM_IN_USE',
          message: `Cannot delete farm category '${existing.labelEn}' because ${farmRefs} farm(s) still use it. Deactivate it instead.`,
        });
      }
    }

    return prisma.$transaction(async (tx) => {
      await tx.referenceCatalogueItem.delete({ where: { id: itemId } });
      await tx.auditLog.create({
        data: {
          actorUserId: actor.userId,
          actorRole: actor.roles.join(','),
          action: 'CATALOGUE_ITEM_DELETED',
          targetType: 'ReferenceCatalogueItem',
          targetId: itemId,
          oldState: {
            category: existing.category,
            code: existing.code,
            labelEn: existing.labelEn,
            labelTa: existing.labelTa,
            isActive: existing.isActive,
            sortOrder: existing.sortOrder,
          },
          ipAddress: meta.ipAddress ?? null,
        },
      });
      return { deleted: true, id: itemId };
    });
  }

  async createGovernanceTicket(
    actor: AuthenticatedUser,
    dto: CreateGovernanceTicketRequest,
    meta: RequestMeta
  ) {
    const isOps = actor.roles.includes('STAFF') || actor.roles.includes('ADMIN');
    if (isOps && !actor.mfaVerified) {
      throw new ForbiddenException({
        code: 'MFA_REQUIRED',
        message: 'Staff and Admin accounts must verify MFA before logging governance tickets',
      });
    }

    const prisma = this.requireDb();
    if (dto.farmId) {
      const farm = await prisma.farm.findUnique({
        where: { id: dto.farmId },
        select: { id: true, farmerUserId: true, districtId: true },
      });
      if (!farm) {
        throw new NotFoundException({ code: 'FARM_NOT_FOUND', message: 'Farm not found' });
      }
      if (this.isStaffOnly(actor) && !actor.districtScopes.includes(farm.districtId)) {
        throw new ForbiddenException({
          code: 'DISTRICT_SCOPE_FORBIDDEN',
          message: 'Farm lies outside your assigned staff district scope',
        });
      }
      if (
        dto.kind === 'MODERATION_APPEAL' &&
        !actor.roles.includes('ADMIN') &&
        !actor.roles.includes('STAFF') &&
        farm.farmerUserId !== actor.userId
      ) {
        throw new ForbiddenException({
          code: 'FARM_APPEAL_FORBIDDEN',
          message: 'Only the farm owner or staff/admin may submit a moderation appeal for this farm',
        });
      }
    }

    return prisma.$transaction(async (tx) => {
      const ticket = await tx.governanceTicket.create({
        data: {
          kind: dto.kind,
          priority: dto.priority,
          subject: dto.subject,
          description: dto.description,
          farmId: dto.farmId ?? null,
          reporterUserId: actor.userId,
          status: 'OPEN',
        },
        include: {
          farm: { select: { id: true, name: true, districtId: true } },
          reporter: { select: { id: true, fullName: true, email: true } },
        },
      });
      await tx.auditLog.create({
        data: {
          actorUserId: actor.userId,
          actorRole: actor.roles.join(','),
          action: 'GOVERNANCE_TICKET_CREATED',
          targetType: 'GovernanceTicket',
          targetId: ticket.id,
          newState: {
            kind: dto.kind,
            priority: dto.priority,
            farmId: dto.farmId ?? null,
          },
          ipAddress: meta.ipAddress ?? null,
        },
      });
      return ticket;
    });
  }

  async listMyTickets(actor: AuthenticatedUser) {
    const isOps = actor.roles.includes('STAFF') || actor.roles.includes('ADMIN');
    if (isOps && !actor.mfaVerified) {
      throw new ForbiddenException({
        code: 'MFA_REQUIRED',
        message: 'Staff and Admin accounts must verify MFA before reading governance tickets',
      });
    }
    const prisma = this.requireDb();
    return prisma.governanceTicket.findMany({
      where: { reporterUserId: actor.userId },
      orderBy: { createdAt: 'desc' },
      take: 50,
      include: {
        farm: { select: { id: true, name: true, nameTa: true, status: true } },
      },
    });
  }

  async listOpsTickets(actor: AuthenticatedUser, query: GovernanceTicketsQuery) {
    const prisma = this.requireDb();
    const where: Prisma.GovernanceTicketWhereInput = {};
    if (query.kind) where.kind = query.kind;
    if (query.status) where.status = query.status;
    if (query.priority) where.priority = query.priority;
    if (this.isStaffOnly(actor)) {
      where.farm = {
        districtId: {
          in:
            actor.districtScopes.length > 0
              ? actor.districtScopes
              : ['00000000-0000-0000-0000-000000000000'],
        },
      };
    }

    const staffOnly = this.isStaffOnly(actor);
    return paginateDateIdKeyset({
      cursor: query.cursor,
      direction: query.direction,
      page: query.page,
      limit: query.limit,
      sortOrder: 'desc',
      field: 'createdAt',
      baseWhere: where as Record<string, unknown>,
      findMany: ({ where: w, orderBy, take, skip }) =>
        prisma.governanceTicket.findMany({
          where: w as Prisma.GovernanceTicketWhereInput,
          orderBy: orderBy as Prisma.GovernanceTicketOrderByWithRelationInput[],
          take,
          skip,
          include: {
            farm: {
              select: {
                id: true,
                name: true,
                nameTa: true,
                status: true,
                districtId: true,
                district: { select: { id: true, nameEn: true, nameTa: true } },
              },
            },
            reporter: {
              select: staffOnly
                ? { id: true, fullName: true }
                : { id: true, fullName: true, email: true, phone: true },
            },
            resolvedBy: {
              select: staffOnly
                ? { id: true, fullName: true }
                : { id: true, fullName: true, email: true },
            },
          },
        }),
      findFirst: ({ where: w }) =>
        prisma.governanceTicket.findFirst({
          where: w as Prisma.GovernanceTicketWhereInput,
          select: { id: true },
        }),
      count: ({ where: w }) =>
        prisma.governanceTicket.count({ where: w as Prisma.GovernanceTicketWhereInput }),
    });
  }

  async updateTicketStatus(
    actor: AuthenticatedUser,
    ticketId: string,
    dto: UpdateGovernanceTicketStatusRequest,
    meta: RequestMeta
  ) {
    const prisma = this.requireDb();
    const ticket = await prisma.governanceTicket.findUnique({
      where: { id: ticketId },
      include: { farm: { select: { districtId: true } } },
    });
    if (!ticket) {
      throw new NotFoundException({
        code: 'TICKET_NOT_FOUND',
        message: 'Governance ticket not found',
      });
    }
    if (
      this.isStaffOnly(actor) &&
      (!ticket.farm || !actor.districtScopes.includes(ticket.farm.districtId))
    ) {
      throw new ForbiddenException({
        code: 'DISTRICT_SCOPE_FORBIDDEN',
        message: 'Ticket is outside your assigned district scope',
      });
    }

    const isTerminal = dto.status === 'RESOLVED' || dto.status === 'DISMISSED';

    return prisma.$transaction(async (tx) => {
      const updated = await tx.governanceTicket.update({
        where: { id: ticketId },
        data: {
          status: dto.status,
          resolutionNotes: dto.resolutionNotes ?? ticket.resolutionNotes,
          resolvedById: isTerminal ? actor.userId : null,
          resolvedAt: isTerminal ? new Date() : null,
        },
      });
      await tx.auditLog.create({
        data: {
          actorUserId: actor.userId,
          actorRole: actor.roles.join(','),
          action: 'GOVERNANCE_TICKET_UPDATED',
          targetType: 'GovernanceTicket',
          targetId: ticketId,
          oldState: { status: ticket.status },
          newState: { status: dto.status },
          reason: dto.resolutionNotes ?? null,
          ipAddress: meta.ipAddress ?? null,
        },
      });
      return updated;
    });
  }

  async upsertFranchiseCompliance(
    actor: AuthenticatedUser,
    partnerUserId: string,
    dto: UpsertFranchiseComplianceRequest,
    meta: RequestMeta
  ) {
    const prisma = this.requireDb();
    const target = await prisma.user.findUnique({
      where: { id: partnerUserId },
      include: {
        userRoles: { include: { role: true } },
        partnerProfile: { select: { partnerType: true } },
      },
    });
    if (!target) {
      throw new NotFoundException({ code: 'USER_NOT_FOUND', message: 'Partner user not found' });
    }

    const roles = target.userRoles.map((ur) => ur.role.code);
    if (!roles.includes('FRANCHISE_PARTNER') || roles.includes('INDEPENDENT_PARTNER') || roles.includes('DDDP')) {
      throw new BadRequestException({
        code: 'FRANCHISE_PARTNER_REQUIRED',
        message:
          'Franchise compliance applies only to Franchise Partner accounts (never Independent Partners or DDDPs)',
      });
    }

    const now = new Date();
    const signedAt = dto.agreementStatus === 'SIGNED' ? now : null;
    const trainingAt = dto.trainingStatus === 'COMPLETED' ? now : null;
    const inspectedAt = dto.inspectionOutcome !== 'NOT_INSPECTED' ? now : null;

    return prisma.$transaction(async (tx) => {
      const existing = await tx.franchiseComplianceRecord.findUnique({ where: { partnerUserId } });
      const saved = await tx.franchiseComplianceRecord.upsert({
        where: { partnerUserId },
        update: {
          territoryNotes: dto.territoryNotes ?? null,
          agreementCode: dto.agreementCode ?? null,
          agreementStatus: dto.agreementStatus,
          agreementSignedAt: signedAt,
          trainingStatus: dto.trainingStatus,
          trainingCompletedAt: trainingAt,
          inspectionOutcome: dto.inspectionOutcome,
          lastInspectedAt: inspectedAt,
          correctiveActionNotes: dto.correctiveActionNotes ?? null,
          feeRecordNotes: dto.feeRecordNotes ?? null,
          updatedById: actor.userId,
        },
        create: {
          partnerUserId,
          territoryNotes: dto.territoryNotes ?? null,
          agreementCode: dto.agreementCode ?? null,
          agreementStatus: dto.agreementStatus,
          agreementSignedAt: signedAt,
          trainingStatus: dto.trainingStatus,
          trainingCompletedAt: trainingAt,
          inspectionOutcome: dto.inspectionOutcome,
          lastInspectedAt: inspectedAt,
          correctiveActionNotes: dto.correctiveActionNotes ?? null,
          feeRecordNotes: dto.feeRecordNotes ?? null,
          updatedById: actor.userId,
        },
      });
      await tx.auditLog.create({
        data: {
          actorUserId: actor.userId,
          actorRole: actor.roles.join(','),
          action: 'FRANCHISE_COMPLIANCE_UPDATED',
          targetType: 'FranchiseComplianceRecord',
          targetId: saved.id,
          oldState: existing
            ? {
                agreementStatus: existing.agreementStatus,
                trainingStatus: existing.trainingStatus,
                inspectionOutcome: existing.inspectionOutcome,
              }
            : JsonNull,
          newState: { partnerUserId, ...dto },
          reason: dto.correctiveActionNotes ?? dto.territoryNotes ?? 'Franchise compliance record updated',
          ipAddress: meta.ipAddress ?? null,
        },
      });
      return saved;
    });
  }
}
