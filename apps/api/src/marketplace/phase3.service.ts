import { BadRequestException, ConflictException, ForbiddenException, Inject, Injectable, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { AddCustomerTripStopRequest, CreateCustomerTripRequest, CreateGroupProgramRequest, DeclineGroupProgramRequest, RespondGroupProgramRequest } from '@ttps/shared';
import { PrismaClient } from '../../generated/prisma/client';
import { AuthenticatedUser } from '../auth/auth.types';
import { RequestMeta } from '../auth/auth.service';
import { PrismaService } from '../prisma/prisma.service';
import { GroupAvailabilityService } from './group-availability.service';
import { releaseGroupSlotsTx } from './group-slot-release.helper';

const GROUP_REQUEST_INCLUDE = {
  farm: { select: { id: true, name: true, nameTa: true, slug: true, city: true } },
  slots: {
    orderBy: [{ slotDate: 'asc' as const }, { slotId: 'asc' as const }],
    include: {
      slot: {
        select: {
          id: true,
          slotDate: true,
          startTime: true,
          endTime: true,
          totalCapacity: true,
          bookedSeats: true,
          status: true,
          experience: { select: { id: true, titleEn: true, titleTa: true } },
        },
      },
    },
  },
  convertedBooking: {
    select: { id: true, bookingCode: true, status: true, totalPayablePaise: true },
  },
  checkoutBookings: {
    orderBy: { createdAt: 'desc' as const },
    take: 1,
    select: {
      id: true,
      bookingCode: true,
      status: true,
      expiresAt: true,
      totalPayablePaise: true,
      payments: {
        orderBy: { createdAt: 'desc' as const },
        take: 1,
        select: { id: true, provider: true, status: true, providerOrderId: true },
      },
    },
  },
};

@Injectable()
export class Phase3Service {
  constructor(
    @Inject(PrismaService) private readonly prismaService: PrismaService,
    @Inject(GroupAvailabilityService) private readonly groupAvailability: GroupAvailabilityService,
  ) {}
  private db(): PrismaClient {
    if (!this.prismaService.client) throw new ServiceUnavailableException({ code: 'DATABASE_UNAVAILABLE', message: 'Database connection is not configured' });
    return this.prismaService.client;
  }

  async createGroupRequest(userId: string, dto: CreateGroupProgramRequest) {
    const farm = await this.db().farm.findUnique({ where: { id: dto.farmId }, include: { district: true } });
    if (!farm || farm.status !== 'PUBLISHED' || farm.district.state !== 'LIVE' || farm.groupVisitSuitable !== true) throw new BadRequestException({ code: 'GROUP_PROGRAM_UNAVAILABLE', message: 'This farm is not currently accepting group program requests' });
    return this.db().$transaction(async tx => {
      const request = await tx.groupProgramRequest.create({ data: { ...dto, preferredStartDate: new Date(`${dto.preferredStartDate}T00:00:00.000Z`), preferredEndDate: new Date(`${dto.preferredEndDate}T00:00:00.000Z`), customerUserId: userId } });
      await tx.auditLog.create({ data: { actorUserId: userId, actorRole: 'CUSTOMER', action: 'GROUP_PROGRAM_REQUEST_CREATED', targetType: 'GroupProgramRequest', targetId: request.id, newState: { farmId: farm.id, programType: dto.programType, estimatedGuests: dto.estimatedGuests } } });
      return request;
    });
  }

  async listCustomerGroupRequests(userId: string) {
    return this.db().groupProgramRequest.findMany({
      where: { customerUserId: userId },
      include: GROUP_REQUEST_INCLUDE,
      orderBy: { createdAt: 'desc' },
    });
  }

  async listOwnerGroupRequests(actor: AuthenticatedUser, farmId: string) {
    const farm = await this.db().farm.findUnique({ where: { id: farmId }, select: { farmerUserId: true } });
    if (!farm) throw new NotFoundException({ code: 'FARM_NOT_FOUND', message: 'Farm not found' });
    if (farm.farmerUserId !== actor.userId && !actor.roles.includes('ADMIN')) throw new ForbiddenException({ code: 'FARM_OWNERSHIP_FORBIDDEN', message: 'You do not own this farm' });
    return this.db().groupProgramRequest.findMany({
      where: { farmId },
      include: GROUP_REQUEST_INCLUDE,
      orderBy: { createdAt: 'desc' },
    });
  }

  async respondGroupRequest(actor: AuthenticatedUser, requestId: string, dto: RespondGroupProgramRequest, meta: RequestMeta) {
    const prisma = this.db();
    return prisma.$transaction(async tx => {
      await tx.$executeRaw`SELECT id FROM group_program_requests WHERE id = ${requestId}::uuid FOR UPDATE`;
      const request = await tx.groupProgramRequest.findUnique({ where: { id: requestId }, include: { farm: true } });
      if (!request) throw new NotFoundException({ code: 'GROUP_REQUEST_NOT_FOUND', message: 'Group request not found' });
      if (request.farm.farmerUserId !== actor.userId && !actor.roles.includes('ADMIN')) throw new ForbiddenException({ code: 'FARM_OWNERSHIP_FORBIDDEN', message: 'You do not own this farm' });

      if (dto.decision === 'QUOTE') {
        if (request.status !== 'REQUESTED') {
          throw new ConflictException({ code: 'GROUP_REQUEST_ALREADY_HANDLED', message: 'This request has already been handled' });
        }
        const validatedSlots = await this.groupAvailability.validateGroupSlotsForRange(tx, {
          farmId: request.farmId,
          preferredStartDate: request.preferredStartDate,
          preferredEndDate: request.preferredEndDate,
          estimatedGuests: request.estimatedGuests,
          slotIds: dto.slotIds ?? [],
        });

        await tx.groupProgramSlot.deleteMany({ where: { groupProgramRequestId: requestId } });
        await tx.groupProgramSlot.createMany({
          data: validatedSlots.map((slot) => ({
            groupProgramRequestId: requestId,
            slotId: slot.slotId,
            farmId: slot.farmId,
            slotDate: slot.slotDate,
            reservedSeats: 0,
          })),
        });

        const quoteExpiresAt = this.groupAvailability.computeQuoteExpiresAt(new Date());
        const claimed = await tx.groupProgramRequest.updateMany({
          where: { id: requestId, status: 'REQUESTED' },
          data: {
            status: 'QUOTED',
            quotedTotalPaise: dto.quotedTotalPaise,
            quoteExpiresAt,
            hostNotes: dto.hostNotes,
          },
        });
        if (claimed.count !== 1) throw new ConflictException({ code: 'GROUP_REQUEST_ALREADY_HANDLED', message: 'This request has already been handled' });
      } else {
        if (request.status !== 'REQUESTED' && request.status !== 'QUOTED') {
          throw new ConflictException({ code: 'GROUP_REQUEST_ALREADY_HANDLED', message: `Cannot decline request in status ${request.status}` });
        }
        await releaseGroupSlotsTx(tx, requestId);
        const claimed = await tx.groupProgramRequest.updateMany({
          where: { id: requestId, status: { in: ['REQUESTED', 'QUOTED'] } },
          data: { status: 'DECLINED', hostNotes: dto.hostNotes },
        });
        if (claimed.count !== 1) throw new ConflictException({ code: 'GROUP_REQUEST_ALREADY_HANDLED', message: 'This request has already been handled' });
      }

      const updated = await tx.groupProgramRequest.findUniqueOrThrow({
        where: { id: requestId },
        include: GROUP_REQUEST_INCLUDE,
      });
      await tx.auditLog.create({
        data: {
          actorUserId: actor.userId,
          actorRole: actor.roles.join(','),
          action: 'GROUP_PROGRAM_REQUEST_RESPONDED',
          targetType: 'GroupProgramRequest',
          targetId: requestId,
          oldState: { status: request.status },
          newState: {
            status: updated.status,
            quotedTotalPaise: updated.quotedTotalPaise,
            quoteExpiresAt: updated.quoteExpiresAt?.toISOString() ?? null,
            slotIds: dto.slotIds ?? [],
          },
          reason: dto.hostNotes ?? null,
          ipAddress: meta.ipAddress ?? null,
        },
      });
      return updated;
    });
  }

  async acceptGroupQuote(userId: string, requestId: string) {
    return this.db().$transaction(async tx => {
      await tx.$executeRaw`SELECT id FROM group_program_requests WHERE id = ${requestId}::uuid FOR UPDATE`;
      const existing = await tx.groupProgramRequest.findUnique({ where: { id: requestId } });
      if (!existing) throw new NotFoundException({ code: 'GROUP_REQUEST_NOT_FOUND', message: 'Group request not found' });
      if (existing.customerUserId !== userId) throw new ForbiddenException({ code: 'GROUP_PROGRAM_ACCESS_DENIED', message: 'You do not have access to this group request' });
      if (existing.status !== 'QUOTED') throw new ConflictException({ code: 'GROUP_QUOTE_UNAVAILABLE', message: 'Quote is not in QUOTED status' });
      const now = new Date();
      if (existing.quoteExpiresAt && existing.quoteExpiresAt.getTime() <= now.getTime()) {
        throw new ConflictException({ code: 'GROUP_QUOTE_EXPIRED', message: 'This quotation has expired and can no longer be accepted' });
      }

      const result = await tx.groupProgramRequest.updateMany({
        where: {
          id: requestId,
          customerUserId: userId,
          status: 'QUOTED',
          OR: [{ quoteExpiresAt: null }, { quoteExpiresAt: { gt: now } }],
        },
        data: { status: 'ACCEPTED' },
      });
      if (!result.count) throw new ConflictException({ code: 'GROUP_QUOTE_UNAVAILABLE', message: 'Quote not found, not owned by you, or no longer available' });
      await tx.auditLog.create({ data: { actorUserId: userId, actorRole: 'CUSTOMER', action: 'GROUP_PROGRAM_QUOTE_ACCEPTED', targetType: 'GroupProgramRequest', targetId: requestId, newState: { status: 'ACCEPTED' } } });
      return tx.groupProgramRequest.findUniqueOrThrow({ where: { id: requestId }, include: GROUP_REQUEST_INCLUDE });
    });
  }

  async declineGroupQuote(userId: string, requestId: string, dto: DeclineGroupProgramRequest, meta: RequestMeta) {
    return this.db().$transaction(async tx => {
      await tx.$executeRaw`SELECT id FROM group_program_requests WHERE id = ${requestId}::uuid FOR UPDATE`;
      const existing = await tx.groupProgramRequest.findUnique({ where: { id: requestId } });
      if (!existing) throw new NotFoundException({ code: 'GROUP_REQUEST_NOT_FOUND', message: 'Group request not found' });
      if (existing.customerUserId !== userId) throw new ForbiddenException({ code: 'GROUP_PROGRAM_ACCESS_DENIED', message: 'You do not have access to this group request' });
      if (existing.status !== 'QUOTED' && existing.status !== 'ACCEPTED') {
        throw new ConflictException({ code: 'GROUP_QUOTE_UNAVAILABLE', message: `Cannot decline request in status ${existing.status}` });
      }
      const now = new Date();
      if (existing.status === 'QUOTED' && existing.quoteExpiresAt && existing.quoteExpiresAt.getTime() <= now.getTime()) {
        throw new ConflictException({ code: 'GROUP_QUOTE_EXPIRED', message: 'This quotation has already expired' });
      }
      if (existing.status === 'ACCEPTED') {
        const activeBooking = await tx.booking.findFirst({
          where: {
            groupProgramRequestId: requestId,
            OR: [
              { status: { in: ['ARRIVAL_RESERVED', 'CONFIRMED', 'CHECKED_IN', 'COMPLETED'] } },
              { status: 'PENDING_PAYMENT', expiresAt: { gt: now } },
            ],
          },
          select: { id: true, bookingCode: true },
        });
        if (activeBooking) {
          throw new ConflictException({
            code: 'GROUP_REQUEST_HAS_ACTIVE_BOOKING',
            message: `Cancel active booking (${activeBooking.bookingCode}) before declining this quotation`,
          });
        }
      }

      await releaseGroupSlotsTx(tx, requestId);
      const result = await tx.groupProgramRequest.updateMany({
        where: { id: requestId, customerUserId: userId, status: existing.status },
        data: { status: 'DECLINED' },
      });
      if (!result.count) throw new ConflictException({ code: 'GROUP_QUOTE_UNAVAILABLE', message: 'Quote could not be declined' });
      await tx.auditLog.create({
        data: {
          actorUserId: userId,
          actorRole: 'CUSTOMER',
          action: 'GROUP_PROGRAM_QUOTE_DECLINED',
          targetType: 'GroupProgramRequest',
          targetId: requestId,
          oldState: { status: existing.status },
          newState: { status: 'DECLINED' },
          reason: dto.reason ?? null,
          ipAddress: meta.ipAddress ?? null,
        },
      });
      return tx.groupProgramRequest.findUniqueOrThrow({ where: { id: requestId }, include: GROUP_REQUEST_INCLUDE });
    });
  }

  async linkGroupBooking(userId: string, requestId: string, bookingId: string) {
    return this.db().$transaction(async tx => {
      const [request, booking] = await Promise.all([tx.groupProgramRequest.findUnique({ where: { id: requestId } }), tx.booking.findUnique({ where: { id: bookingId }, include: { payments: { where: { status: 'CAPTURED' }, take: 1 } } })]);
      if (!request || !booking || request.customerUserId !== userId || booking.customerUserId !== userId || request.farmId !== booking.farmId || booking.guestCount < request.estimatedGuests || (request.quotedTotalPaise !== null && booking.totalPayablePaise !== request.quotedTotalPaise) || !['CONFIRMED', 'CHECKED_IN', 'COMPLETED'].includes(booking.status) || !booking.payments.length) throw new BadRequestException({ code: 'GROUP_BOOKING_MISMATCH', message: 'A paid, confirmed booking for this quoted group request, guest count, and farm is required' });
      const updated = await tx.groupProgramRequest.updateMany({ where: { id: requestId, status: 'ACCEPTED', convertedBookingId: null }, data: { status: 'CONVERTED', convertedBookingId: bookingId } });
      if (!updated.count) throw new ConflictException({ code: 'GROUP_REQUEST_ALREADY_CONVERTED', message: 'This group request already has a booking' });
      await tx.auditLog.create({ data: { actorUserId: userId, actorRole: 'CUSTOMER', action: 'GROUP_PROGRAM_REQUEST_CONVERTED', targetType: 'GroupProgramRequest', targetId: requestId, newState: { status: 'CONVERTED', bookingId } } });
      return tx.groupProgramRequest.findUniqueOrThrow({ where: { id: requestId } });
    });
  }

  async createTrip(userId: string, dto: CreateCustomerTripRequest) {
    return this.db().customerTrip.create({ data: { customerUserId: userId, title: dto.title, startDate: dto.startDate ? new Date(`${dto.startDate}T00:00:00.000Z`) : null, endDate: dto.endDate ? new Date(`${dto.endDate}T00:00:00.000Z`) : null, notes: dto.notes } });
  }

  async listTrips(userId: string) { return this.db().customerTrip.findMany({ where: { customerUserId: userId }, orderBy: { updatedAt: 'desc' }, include: { stops: { orderBy: { sortOrder: 'asc' }, include: { farm: { select: { id: true, slug: true, name: true, districtId: true } }, experience: { select: { id: true, titleEn: true, category: true } } } } } }); }

  async addTripStop(userId: string, tripId: string, dto: AddCustomerTripStopRequest) {
    const trip = await this.db().customerTrip.findFirst({ where: { id: tripId, customerUserId: userId } });
    if (!trip) throw new NotFoundException({ code: 'TRIP_NOT_FOUND', message: 'Trip not found' });
    const farm = await this.db().farm.findUnique({ where: { id: dto.farmId }, include: { district: true } });
    if (!farm || farm.status !== 'PUBLISHED' || farm.district.state !== 'LIVE') throw new BadRequestException({ code: 'TRIP_FARM_UNAVAILABLE', message: 'Only published farms in LIVE districts can be added' });
    if (dto.experienceId) {
      const exp = await this.db().experience.findFirst({ where: { id: dto.experienceId, farmId: farm.id, isActive: true } });
      if (!exp) throw new BadRequestException({ code: 'TRIP_EXPERIENCE_UNAVAILABLE', message: 'Experience is not available at this farm' });
    }
    return this.db().$transaction(async tx => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`trip:${tripId}`}))`;
      const sortOrder = await tx.customerTripStop.count({ where: { tripId } });
      return tx.customerTripStop.create({ data: { tripId, farmId: farm.id, experienceId: dto.experienceId, plannedDate: dto.plannedDate ? new Date(`${dto.plannedDate}T00:00:00.000Z`) : null, sortOrder } });
    });
  }

  async reorderTripStops(userId: string, tripId: string, stopIds: string[]) {
    return this.db().$transaction(async tx => {
      const trip = await tx.customerTrip.findFirst({ where: { id: tripId, customerUserId: userId }, include: { stops: true } });
      if (!trip) throw new NotFoundException({ code: 'TRIP_NOT_FOUND', message: 'Trip not found' });
      if (new Set(stopIds).size !== stopIds.length || stopIds.length !== trip.stops.length || stopIds.some(id => !trip.stops.some(stop => stop.id === id))) throw new BadRequestException({ code: 'TRIP_STOP_ORDER_INVALID', message: 'Provide every trip stop exactly once' });
      for (const [index, id] of stopIds.entries()) await tx.customerTripStop.update({ where: { id }, data: { sortOrder: -index - 1 } });
      for (const [sortOrder, id] of stopIds.entries()) await tx.customerTripStop.update({ where: { id }, data: { sortOrder } });
      return tx.customerTrip.findUniqueOrThrow({ where: { id: tripId }, include: { stops: { orderBy: { sortOrder: 'asc' } } } });
    });
  }

  async loyaltyAccount(userId: string) {
    const account = await this.db().loyaltyAccount.findUnique({ where: { userId }, include: { entries: { orderBy: { createdAt: 'desc' }, take: 100 } } });
    return account ?? { pointsBalance: 0, lifetimePoints: 0, tier: 'EXPLORER', ledger: [] };
  }
}
