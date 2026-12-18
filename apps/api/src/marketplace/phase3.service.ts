import { BadRequestException, ConflictException, ForbiddenException, Inject, Injectable, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { AddCustomerTripStopRequest, CreateCustomerTripRequest, CreateGroupProgramRequest, RespondGroupProgramRequest } from '@ttps/shared';
import { PrismaClient } from '../../generated/prisma/client';
import { AuthenticatedUser } from '../auth/auth.types';
import { RequestMeta } from '../auth/auth.service';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class Phase3Service {
  constructor(@Inject(PrismaService) private readonly prismaService: PrismaService) {}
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

  async listCustomerGroupRequests(userId: string) { return this.db().groupProgramRequest.findMany({ where: { customerUserId: userId }, orderBy: { createdAt: 'desc' } }); }

  async listOwnerGroupRequests(actor: AuthenticatedUser, farmId: string) {
    const farm = await this.db().farm.findUnique({ where: { id: farmId }, select: { farmerUserId: true } });
    if (!farm) throw new NotFoundException({ code: 'FARM_NOT_FOUND', message: 'Farm not found' });
    if (farm.farmerUserId !== actor.userId && !actor.roles.includes('ADMIN')) throw new ForbiddenException({ code: 'FARM_OWNERSHIP_FORBIDDEN', message: 'You do not own this farm' });
    return this.db().groupProgramRequest.findMany({ where: { farmId }, orderBy: { createdAt: 'desc' } });
  }

  async respondGroupRequest(actor: AuthenticatedUser, requestId: string, dto: RespondGroupProgramRequest, meta: RequestMeta) {
    const prisma = this.db();
    return prisma.$transaction(async tx => {
      const request = await tx.groupProgramRequest.findUnique({ where: { id: requestId }, include: { farm: true } });
      if (!request) throw new NotFoundException({ code: 'GROUP_REQUEST_NOT_FOUND', message: 'Group request not found' });
      if (request.farm.farmerUserId !== actor.userId && !actor.roles.includes('ADMIN')) throw new ForbiddenException({ code: 'FARM_OWNERSHIP_FORBIDDEN', message: 'You do not own this farm' });
      if (request.status !== 'REQUESTED') throw new ConflictException({ code: 'GROUP_REQUEST_ALREADY_HANDLED', message: 'This request has already been handled' });
      const data = dto.decision === 'QUOTE' ? { status: 'QUOTED' as const, quotedTotalPaise: dto.quotedTotalPaise, hostNotes: dto.hostNotes } : { status: 'DECLINED' as const, hostNotes: dto.hostNotes };
      const claimed = await tx.groupProgramRequest.updateMany({ where: { id: requestId, status: 'REQUESTED' }, data });
      if (claimed.count !== 1) throw new ConflictException({ code: 'GROUP_REQUEST_ALREADY_HANDLED', message: 'This request has already been handled' });
      const updated = await tx.groupProgramRequest.findUniqueOrThrow({ where: { id: requestId } });
      await tx.auditLog.create({ data: { actorUserId: actor.userId, actorRole: actor.roles.join(','), action: 'GROUP_PROGRAM_REQUEST_RESPONDED', targetType: 'GroupProgramRequest', targetId: requestId, oldState: { status: request.status }, newState: { status: updated.status, quotedTotalPaise: updated.quotedTotalPaise }, reason: dto.hostNotes ?? null, ipAddress: meta.ipAddress ?? null } });
      return updated;
    });
  }

  async acceptGroupQuote(userId: string, requestId: string) {
    return this.db().$transaction(async tx => {
      const result = await tx.groupProgramRequest.updateMany({ where: { id: requestId, customerUserId: userId, status: 'QUOTED' }, data: { status: 'ACCEPTED' } });
      if (!result.count) throw new ConflictException({ code: 'GROUP_QUOTE_UNAVAILABLE', message: 'Quote not found, not owned by you, or no longer available' });
      await tx.auditLog.create({ data: { actorUserId: userId, actorRole: 'CUSTOMER', action: 'GROUP_PROGRAM_QUOTE_ACCEPTED', targetType: 'GroupProgramRequest', targetId: requestId, newState: { status: 'ACCEPTED' } } });
      return tx.groupProgramRequest.findUniqueOrThrow({ where: { id: requestId } });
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
