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
  CreateAvailabilitySlotRequest,
  CreateBulkAvailabilitySlotsRequest,
  CreateExperienceRequest,
  UpdateAvailabilitySlotRequest,
  UpdateExperienceRequest,
  UpdateSlotStatusRequest,
  todayInIndia,
} from '@ttps/shared';
import { PrismaClient } from '../../generated/prisma/client';
import { RequestMeta } from '../auth/auth.service';
import { isSandboxPaymentsEnabled } from '../config/env';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class ExperienceSlotsService {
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

  async requireOwnedFarm(prisma: PrismaClient, farmId: string, ownerUserId: string) {
    const farm = await prisma.farm.findUnique({
      where: { id: farmId },
      include: { district: { select: { id: true, state: true } } },
    });
    if (!farm) {
      throw new NotFoundException({ code: 'FARM_NOT_FOUND', message: 'Farm not found' });
    }
    if (farm.farmerUserId !== ownerUserId) {
      throw new ForbiddenException({
        code: 'FARM_OWNERSHIP_FORBIDDEN',
        message: 'You do not have access to manage this farm',
      });
    }
    return farm;
  }

  async listOwnExperiences(ownerUserId: string, farmId: string) {
    const prisma = this.requireDb();
    await this.requireOwnedFarm(prisma, farmId, ownerUserId);
    return prisma.experience.findMany({
      where: { farmId },
      orderBy: { createdAt: 'desc' },
      include: { _count: { select: { slots: true, bookings: true } } },
    });
  }

  async createExperience(
    ownerUserId: string,
    farmId: string,
    dto: CreateExperienceRequest,
    meta: RequestMeta
  ) {
    const prisma = this.requireDb();
    const farm = await this.requireOwnedFarm(prisma, farmId, ownerUserId);
    if (farm.status !== 'APPROVED' && farm.status !== 'PUBLISHED') {
      throw new ConflictException({
        code: 'FARM_NOT_ELIGIBLE',
        message: `Experiences can only be created once the farm is APPROVED or PUBLISHED (current status: ${farm.status})`,
      });
    }

    return prisma.$transaction(async (tx) => {
      const exp = await tx.experience.create({
        data: {
          farmId,
          titleEn: dto.titleEn,
          titleTa: dto.titleTa ?? null,
          descriptionEn: dto.descriptionEn ?? null,
          descriptionTa: dto.descriptionTa ?? null,
          pricePerPersonPaise: dto.pricePerPersonPaise,
          durationMinutes: dto.durationMinutes,
          minGuests: dto.minGuests,
          maxGuests: dto.maxGuests,
          category: dto.category,
          durationDays: dto.durationDays,
          validFrom: dto.validFrom ? new Date(`${dto.validFrom}T00:00:00.000Z`) : null,
          validTo: dto.validTo ? new Date(`${dto.validTo}T00:00:00.000Z`) : null,
          seasonalNotes: dto.seasonalNotes ?? null,
          isActive: true,
        },
      });

      await tx.auditLog.create({
        data: {
          actorUserId: ownerUserId,
          action: 'EXPERIENCE_CREATED',
          targetType: 'Experience',
          targetId: exp.id,
          newState: { farmId, titleEn: exp.titleEn, pricePerPersonPaise: exp.pricePerPersonPaise },
          ipAddress: meta.ipAddress ?? null,
        },
      });
      return exp;
    });
  }

  async updateExperience(
    ownerUserId: string,
    experienceId: string,
    dto: UpdateExperienceRequest,
    meta: RequestMeta
  ) {
    const prisma = this.requireDb();
    const existing = await prisma.experience.findUnique({
      where: { id: experienceId },
      include: { farm: { select: { farmerUserId: true } } },
    });
    if (!existing) {
      throw new NotFoundException({ code: 'EXPERIENCE_NOT_FOUND', message: 'Experience not found' });
    }
    if (existing.farm.farmerUserId !== ownerUserId) {
      throw new ForbiddenException({
        code: 'EXPERIENCE_OWNERSHIP_FORBIDDEN',
        message: 'You do not own this experience',
      });
    }

    const nextMin = dto.minGuests ?? existing.minGuests;
    const nextMax = dto.maxGuests ?? existing.maxGuests;
    if (nextMax < nextMin) {
      throw new BadRequestException({
        code: 'INVALID_GUEST_RANGE',
        message: 'maxGuests must be greater than or equal to minGuests',
      });
    }

    return prisma.$transaction(async (tx) => {
      const updated = await tx.experience.update({
        where: { id: experienceId },
        data: {
          ...(dto.titleEn !== undefined ? { titleEn: dto.titleEn } : {}),
          ...(dto.titleTa !== undefined ? { titleTa: dto.titleTa } : {}),
          ...(dto.descriptionEn !== undefined ? { descriptionEn: dto.descriptionEn } : {}),
          ...(dto.descriptionTa !== undefined ? { descriptionTa: dto.descriptionTa } : {}),
          ...(dto.pricePerPersonPaise !== undefined
            ? { pricePerPersonPaise: dto.pricePerPersonPaise }
            : {}),
          ...(dto.durationMinutes !== undefined ? { durationMinutes: dto.durationMinutes } : {}),
          ...(dto.minGuests !== undefined ? { minGuests: dto.minGuests } : {}),
          ...(dto.maxGuests !== undefined ? { maxGuests: dto.maxGuests } : {}),
          ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
          ...(dto.category !== undefined ? { category: dto.category } : {}),
          ...(dto.durationDays !== undefined ? { durationDays: dto.durationDays } : {}),
          ...(dto.validFrom !== undefined ? { validFrom: dto.validFrom ? new Date(`${dto.validFrom}T00:00:00.000Z`) : null } : {}),
          ...(dto.validTo !== undefined ? { validTo: dto.validTo ? new Date(`${dto.validTo}T00:00:00.000Z`) : null } : {}),
          ...(dto.seasonalNotes !== undefined ? { seasonalNotes: dto.seasonalNotes } : {}),
        },
      });

      await tx.auditLog.create({
        data: {
          actorUserId: ownerUserId,
          action: 'EXPERIENCE_UPDATED',
          targetType: 'Experience',
          targetId: experienceId,
          oldState: {
            pricePerPersonPaise: existing.pricePerPersonPaise,
            minGuests: existing.minGuests,
            maxGuests: existing.maxGuests,
            isActive: existing.isActive,
          },
          newState: {
            pricePerPersonPaise: updated.pricePerPersonPaise,
            minGuests: updated.minGuests,
            maxGuests: updated.maxGuests,
            isActive: updated.isActive,
          },
          ipAddress: meta.ipAddress ?? null,
        },
      });

      return updated;
    });
  }

  async listOwnSlots(ownerUserId: string, farmId: string) {
    const prisma = this.requireDb();
    await this.requireOwnedFarm(prisma, farmId, ownerUserId);
    const now = new Date();
    const [slots, activeBookings] = await Promise.all([
      prisma.availabilitySlot.findMany({
        where: { farmId },
        orderBy: [{ slotDate: 'asc' }, { startTime: 'asc' }],
        include: {
          experience: { select: { id: true, titleEn: true, titleTa: true, pricePerPersonPaise: true } },
        },
      }),
      prisma.booking.findMany({
        where: {
          farmId,
          OR: [
            { status: { in: ['ARRIVAL_RESERVED', 'CONFIRMED', 'CHECKED_IN', 'COMPLETED'] } },
            { status: 'PENDING_PAYMENT', expiresAt: { gt: now } },
          ],
        },
        select: { id: true, slotId: true, slotDate: true, bookingCode: true, status: true },
      }),
    ]);

    const activeCountBySlot = new Map<string, number>();
    const completedCountBySlot = new Map<string, number>();
    const activeBookingByDate = new Map<string, { slotId: string; bookingCode: string }>();
    for (const booking of activeBookings) {
      if (booking.status === 'COMPLETED') {
        completedCountBySlot.set(booking.slotId, (completedCountBySlot.get(booking.slotId) ?? 0) + 1);
      } else {
        activeCountBySlot.set(booking.slotId, (activeCountBySlot.get(booking.slotId) ?? 0) + 1);
      }
      const dateIso = booking.slotDate.toISOString().slice(0, 10);
      if (!activeBookingByDate.has(dateIso)) {
        activeBookingByDate.set(dateIso, { slotId: booking.slotId, bookingCode: booking.bookingCode });
      }
    }

    return slots.map((slot) => {
      const dateIso = slot.slotDate.toISOString().slice(0, 10);
      const dateLock = activeBookingByDate.get(dateIso);
      const blockedByOtherSlot = Boolean(dateLock && dateLock.slotId !== slot.id);
      return {
        ...slot,
        activeBookingCount: activeCountBySlot.get(slot.id) ?? 0,
        completedBookingCount: completedCountBySlot.get(slot.id) ?? 0,
        dateReservedByOtherExperience: blockedByOtherSlot,
        dateReservedBookingCode: blockedByOtherSlot ? dateLock!.bookingCode : null,
      };
    });
  }

  async createSlot(
    ownerUserId: string,
    farmId: string,
    dto: CreateAvailabilitySlotRequest,
    meta: RequestMeta
  ) {
    const prisma = this.requireDb();
    const farm = await this.requireOwnedFarm(prisma, farmId, ownerUserId);
    if (farm.status !== 'PUBLISHED') {
      throw new ConflictException({
        code: 'FARM_NOT_ELIGIBLE',
        message: `Availability slots can only be opened on PUBLISHED farms (current status: ${farm.status})`,
      });
    }

    if (dto.slotDate < todayInIndia()) {
      throw new BadRequestException({
        code: 'SLOT_DATE_IN_PAST',
        message: 'Availability slots cannot be created for past dates',
      });
    }

    const exp = await prisma.experience.findUnique({ where: { id: dto.experienceId } });
    if (!exp || exp.farmId !== farmId || !exp.isActive) {
      throw new BadRequestException({
        code: 'EXPERIENCE_FARM_MISMATCH',
        message: 'Selected experience must be active and belong to this farm',
      });
    }

    if (dto.totalCapacity < exp.minGuests) {
      throw new BadRequestException({
        code: 'SLOT_CAPACITY_BELOW_MIN_GUESTS',
        message: `Slot capacity (${dto.totalCapacity}) must accommodate at least minGuests (${exp.minGuests})`,
      });
    }

    return prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`farm-slots:${farmId}`}))`;
      const duplicate = await tx.availabilitySlot.findFirst({ where: { farmId, experienceId: dto.experienceId, slotDate: new Date(`${dto.slotDate}T00:00:00.000Z`), startTime: dto.startTime, endTime: dto.endTime } });
      if (duplicate) throw new ConflictException({ code: 'SLOT_ALREADY_EXISTS', message: 'An availability slot already exists for this experience, date, and time' });
      const slot = await tx.availabilitySlot.create({
        data: {
          farmId,
          experienceId: dto.experienceId,
          slotDate: new Date(`${dto.slotDate}T00:00:00.000Z`),
          startTime: dto.startTime,
          endTime: dto.endTime,
          totalCapacity: dto.totalCapacity,
          bookedSeats: 0,
          status: 'OPEN',
        },
      });

      await tx.auditLog.create({
        data: {
          actorUserId: ownerUserId,
          action: 'AVAILABILITY_SLOT_CREATED',
          targetType: 'AvailabilitySlot',
          targetId: slot.id,
          newState: {
            farmId,
            experienceId: dto.experienceId,
            slotDate: dto.slotDate,
            totalCapacity: dto.totalCapacity,
          },
          ipAddress: meta.ipAddress ?? null,
        },
      });

      return slot;
    });
  }

  async createBulkSlots(ownerUserId: string, farmId: string, dto: CreateBulkAvailabilitySlotsRequest, meta: RequestMeta) {
    const prisma = this.requireDb();
    const farm = await this.requireOwnedFarm(prisma, farmId, ownerUserId);
    if (farm.status !== 'PUBLISHED') throw new ConflictException({ code: 'FARM_NOT_ELIGIBLE', message: 'Bulk slots require a published farm' });
    const experience = await prisma.experience.findFirst({ where: { id: dto.experienceId, farmId, isActive: true } });
    if (!experience) throw new BadRequestException({ code: 'EXPERIENCE_NOT_BOOKABLE', message: 'Selected experience is not active on this farm' });
    const from = new Date(`${dto.fromDate}T00:00:00.000Z`);
    const to = new Date(`${dto.toDate}T00:00:00.000Z`);
    if (dto.fromDate < todayInIndia()) throw new BadRequestException({ code: 'SLOT_DATE_PASSED', message: 'Bulk slots cannot include past dates' });
    const weekdays = new Set(dto.daysOfWeek);
    const slots: Array<{ farmId: string; experienceId: string; slotDate: Date; startTime: string; endTime: string; totalCapacity: number; status: 'OPEN' }> = [];
    for (const date = new Date(from); date <= to; date.setUTCDate(date.getUTCDate() + 1)) {
      if (weekdays.has(date.getUTCDay())) slots.push({ farmId, experienceId: experience.id, slotDate: new Date(date), startTime: dto.startTime, endTime: dto.endTime, totalCapacity: dto.totalCapacity, status: 'OPEN' });
    }
    if (!slots.length) throw new BadRequestException({ code: 'NO_SLOTS_MATCHED', message: 'No dates in this range match the selected weekdays' });
    return prisma.$transaction(async tx => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`farm-slots:${farmId}`}))`;
      const existing = await tx.availabilitySlot.findMany({ where: { farmId, experienceId: dto.experienceId, slotDate: { gte: from, lte: to }, startTime: dto.startTime, endTime: dto.endTime }, select: { slotDate: true } });
      const existingDates = new Set(existing.map(s => s.slotDate.toISOString().slice(0, 10)));
      const additions = slots.filter(s => !existingDates.has(s.slotDate.toISOString().slice(0, 10)));
      const result = await tx.availabilitySlot.createMany({ data: additions });
      await tx.auditLog.create({ data: { actorUserId: ownerUserId, actorRole: 'FARM_OWNER', action: 'AVAILABILITY_SLOTS_BULK_CREATED', targetType: 'Farm', targetId: farmId, newState: { requested: slots.length, created: result.count, fromDate: dto.fromDate, toDate: dto.toDate, daysOfWeek: dto.daysOfWeek }, ipAddress: meta.ipAddress ?? null } });
      return { requested: slots.length, created: result.count, skippedDuplicates: slots.length - result.count };
    });
  }

  async updateSlotStatus(
    ownerUserId: string,
    slotId: string,
    dto: UpdateSlotStatusRequest,
    meta: RequestMeta
  ) {
    const prisma = this.requireDb();
    const slot = await prisma.availabilitySlot.findUnique({
      where: { id: slotId },
      include: { farm: { select: { farmerUserId: true } } },
    });
    if (!slot) {
      throw new NotFoundException({ code: 'SLOT_NOT_FOUND', message: 'Availability slot not found' });
    }
    if (slot.farm.farmerUserId !== ownerUserId) {
      throw new ForbiddenException({
        code: 'SLOT_OWNERSHIP_FORBIDDEN',
        message: 'You do not own this availability slot',
      });
    }

    if (slot.status === 'CANCELLED') {
      throw new ConflictException({
        code: 'SLOT_CANCELLED_TERMINAL',
        message: 'Cancelled availability slots cannot be reopened or modified',
      });
    }

    if (dto.status === 'OPEN' && slot.bookedSeats >= slot.totalCapacity) {
      throw new ConflictException({
        code: 'SLOT_ALREADY_FULL',
        message: 'Slot is already at full capacity',
      });
    }

    return prisma.$transaction(async (tx) => {
      const slotDateIso = slot.slotDate.toISOString().slice(0, 10);
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`farmdate:${slot.farmId}:${slotDateIso}`}))`;

      if (dto.status === 'CANCELLED') {
        const activeBookings = await tx.booking.count({
          where: {
            slotId,
            status: { in: ['PENDING_PAYMENT', 'ARRIVAL_RESERVED', 'CONFIRMED', 'CHECKED_IN', 'COMPLETED'] },
          },
        });
        if (activeBookings > 0) {
          throw new ConflictException({
            code: 'SLOT_HAS_ACTIVE_BOOKINGS',
            message: 'Cancel active bookings in this slot before cancelling the slot itself',
          });
        }
      }

      const updated = await tx.availabilitySlot.update({
        where: { id: slotId },
        data: { status: dto.status },
      });

      await tx.auditLog.create({
        data: {
          actorUserId: ownerUserId,
          action: 'AVAILABILITY_SLOT_STATUS_UPDATED',
          targetType: 'AvailabilitySlot',
          targetId: slotId,
          oldState: { status: slot.status },
          newState: { status: updated.status },
          ipAddress: meta.ipAddress ?? null,
        },
      });

      return updated;
    });
  }

  async updateSlot(
    ownerUserId: string,
    slotId: string,
    dto: UpdateAvailabilitySlotRequest,
    meta: RequestMeta
  ) {
    const prisma = this.requireDb();
    const slot = await prisma.availabilitySlot.findUnique({
      where: { id: slotId },
      include: {
        farm: { select: { id: true, farmerUserId: true } },
        experience: { select: { id: true, farmId: true, minGuests: true, isActive: true } },
      },
    });
    if (!slot) {
      throw new NotFoundException({ code: 'SLOT_NOT_FOUND', message: 'Availability slot not found' });
    }
    if (slot.farm.farmerUserId !== ownerUserId) {
      throw new ForbiddenException({
        code: 'SLOT_OWNERSHIP_FORBIDDEN',
        message: 'You do not own this availability slot',
      });
    }
    if (slot.status === 'CANCELLED') {
      throw new ConflictException({
        code: 'SLOT_CANCELLED_TERMINAL',
        message: 'Cancelled availability slots cannot be edited',
      });
    }

    return prisma.$transaction(async (tx) => {
      const oldDateIso = slot.slotDate.toISOString().slice(0, 10);
      const lockDates = Array.from(new Set([oldDateIso, ...(dto.slotDate ? [dto.slotDate] : [])])).sort();
      for (const lockDate of lockDates) {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`farmdate:${slot.farmId}:${lockDate}`}))`;
      }
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`farm-slots:${slot.farmId}`}))`;
      const now = new Date();
      const [activeCount, completedCount] = await Promise.all([
        tx.booking.count({
          where: {
            slotId,
            OR: [
              { status: { in: ['ARRIVAL_RESERVED', 'CONFIRMED', 'CHECKED_IN'] } },
              { status: 'PENDING_PAYMENT', expiresAt: { gt: now } },
            ],
          },
        }),
        tx.booking.count({
          where: { slotId, status: 'COMPLETED' },
        }),
      ]);

      if (completedCount > 0) {
        throw new ConflictException({
          code: 'SLOT_COMPLETED_LOCKED',
          message: 'Completed visit slots cannot be edited',
        });
      }

      const currentDateIso = slot.slotDate.toISOString().slice(0, 10);
      const scheduleChanged =
        (dto.experienceId !== undefined && dto.experienceId !== slot.experienceId) ||
        (dto.slotDate !== undefined && dto.slotDate !== currentDateIso) ||
        (dto.startTime !== undefined && dto.startTime !== slot.startTime) ||
        (dto.endTime !== undefined && dto.endTime !== slot.endTime);

      if (activeCount > 0 && scheduleChanged) {
        throw new ConflictException({
          code: 'SLOT_HAS_ACTIVE_BOOKINGS',
          message:
            'Schedule date, time, and experience cannot be changed while active bookings exist; only total capacity can be updated.',
        });
      }

      const nextExperienceId = dto.experienceId ?? slot.experienceId;
      const nextDateIso = dto.slotDate ?? currentDateIso;
      const nextStartTime = dto.startTime ?? slot.startTime;
      const nextEndTime = dto.endTime ?? slot.endTime;
      const nextTotalCapacity = dto.totalCapacity ?? slot.totalCapacity;

      if (nextEndTime <= nextStartTime) {
        throw new BadRequestException({
          code: 'INVALID_SLOT_TIME_RANGE',
          message: 'Slot end time must be after start time',
        });
      }

      if (dto.slotDate !== undefined && dto.slotDate !== currentDateIso && nextDateIso < todayInIndia()) {
        throw new BadRequestException({
          code: 'SLOT_DATE_IN_PAST',
          message: 'Availability slot date cannot be moved to a past date',
        });
      }

      const targetExp =
        nextExperienceId === slot.experienceId
          ? slot.experience
          : await tx.experience.findUnique({
              where: { id: nextExperienceId },
              select: { id: true, farmId: true, minGuests: true, isActive: true },
            });
      if (!targetExp || targetExp.farmId !== slot.farmId || !targetExp.isActive) {
        throw new BadRequestException({
          code: 'EXPERIENCE_FARM_MISMATCH',
          message: 'Selected experience must be active and belong to this farm',
        });
      }

      if (nextTotalCapacity < targetExp.minGuests) {
        throw new BadRequestException({
          code: 'SLOT_CAPACITY_BELOW_MIN_GUESTS',
          message: `Slot capacity (${nextTotalCapacity}) must accommodate at least minGuests (${targetExp.minGuests})`,
        });
      }

      if (nextTotalCapacity < slot.bookedSeats) {
        throw new BadRequestException({
          code: 'SLOT_CAPACITY_BELOW_BOOKED_SEATS',
          message: `Slot capacity (${nextTotalCapacity}) cannot be less than already booked seats (${slot.bookedSeats})`,
        });
      }

      const nextSlotDate = new Date(`${nextDateIso}T00:00:00.000Z`);
      const duplicate = await tx.availabilitySlot.findFirst({
        where: {
          id: { not: slotId },
          farmId: slot.farmId,
          experienceId: nextExperienceId,
          slotDate: nextSlotDate,
          startTime: nextStartTime,
          endTime: nextEndTime,
        },
        select: { id: true },
      });
      if (duplicate) {
        throw new ConflictException({
          code: 'SLOT_ALREADY_EXISTS',
          message: 'Another availability slot already exists for this experience, date, and time',
        });
      }

      let nextStatus = slot.status;
      if (slot.status !== 'PAUSED') {
        nextStatus = slot.bookedSeats > 0 && nextTotalCapacity <= slot.bookedSeats ? 'FULL' : 'OPEN';
      }

      const updated = await tx.availabilitySlot.update({
        where: { id: slotId },
        data: {
          experienceId: nextExperienceId,
          slotDate: nextSlotDate,
          startTime: nextStartTime,
          endTime: nextEndTime,
          totalCapacity: nextTotalCapacity,
          status: nextStatus,
        },
        include: {
          experience: { select: { id: true, titleEn: true, titleTa: true, pricePerPersonPaise: true } },
        },
      });

      await tx.auditLog.create({
        data: {
          actorUserId: ownerUserId,
          action: 'AVAILABILITY_SLOT_UPDATED',
          targetType: 'AvailabilitySlot',
          targetId: slotId,
          oldState: {
            experienceId: slot.experienceId,
            slotDate: currentDateIso,
            startTime: slot.startTime,
            endTime: slot.endTime,
            totalCapacity: slot.totalCapacity,
            status: slot.status,
          },
          newState: {
            experienceId: updated.experienceId,
            slotDate: nextDateIso,
            startTime: updated.startTime,
            endTime: updated.endTime,
            totalCapacity: updated.totalCapacity,
            status: updated.status,
          },
          ipAddress: meta.ipAddress ?? null,
        },
      });

      return updated;
    });
  }

  async listPublicFarmAvailability(slug: string) {
    const prisma = this.requireDb();
    const todayIso = todayInIndia();
    const todayDate = new Date(`${todayIso}T00:00:00.000Z`);
    const now = new Date();

    const [farm, config] = await Promise.all([
      prisma.farm.findFirst({
        where: {
          slug,
          status: 'PUBLISHED',
          district: { state: 'LIVE' },
        },
        select: {
          id: true,
          slug: true,
          farmerUserId: true,
          approvedCapacity: true,
          experiences: {
            where: { isActive: true, AND: [
              { OR: [{ validFrom: null }, { validFrom: { lte: todayDate } }] },
              { OR: [{ validTo: null }, { validTo: { gte: todayDate } }] },
            ] },
            orderBy: { pricePerPersonPaise: 'asc' },
            select: {
              id: true,
              titleEn: true,
              titleTa: true,
              descriptionEn: true,
              descriptionTa: true,
              pricePerPersonPaise: true,
              durationMinutes: true,
              minGuests: true,
              maxGuests: true,
              category: true,
              durationDays: true,
              validFrom: true,
              validTo: true,
              seasonalNotes: true,
            },
          },
          availabilitySlots: {
            where: {
              status: { in: ['OPEN', 'FULL'] },
              slotDate: { gte: todayDate },
            },
            orderBy: [{ slotDate: 'asc' }, { startTime: 'asc' }],
            select: {
              id: true,
              experienceId: true,
              slotDate: true,
              startTime: true,
              endTime: true,
              totalCapacity: true,
              bookedSeats: true,
              status: true,
            },
          },
          bookings: {
            where: {
              OR: [
                { slotDate: { gte: todayDate } },
                { endSlotDate: { gte: todayDate } },
              ],
              AND: [
                {
                  OR: [
                    { status: { in: ['ARRIVAL_RESERVED', 'CONFIRMED', 'CHECKED_IN', 'COMPLETED'] } },
                    { status: 'PENDING_PAYMENT', expiresAt: { gt: now } },
                  ],
                },
              ],
            },
            select: {
              slotDate: true,
              status: true,
              bookingSlots: {
                select: { slotDate: true },
              },
            },
          },
        },
      }),
      prisma.platformCommercialConfig.findUnique({ where: { id: 'default' } }),
    ]);

    if (!farm) {
      throw new NotFoundException({
        code: 'PUBLIC_FARM_NOT_FOUND',
        message: 'Published farm not found in a live district',
      });
    }

    const override = await prisma.partnerCommercialOverride.findUnique({
      where: { partnerUserId: farm.farmerUserId },
    });

    const bookedDateSet = new Set<string>();
    const completedDateSet = new Set<string>();
    for (const b of farm.bookings) {
      const dates =
        b.bookingSlots.length > 0
          ? b.bookingSlots.map((bs) => bs.slotDate.toISOString().slice(0, 10))
          : [b.slotDate.toISOString().slice(0, 10)];
      for (const d of dates) {
        bookedDateSet.add(d);
        if (b.status === 'COMPLETED') completedDateSet.add(d);
      }
    }

    const rzpKey = process.env['RAZORPAY_KEY_ID'] ?? '';
    const rzpSecret = process.env['RAZORPAY_KEY_SECRET'] ?? '';
    const razorpayConfigured = Boolean(
      rzpKey &&
      rzpSecret &&
      !rzpKey.toUpperCase().includes('REPLACE_WITH') &&
      !rzpSecret.toUpperCase().includes('REPLACE_WITH')
    );

    return {
      farmId: farm.id,
      slug: farm.slug,
      approvedCapacity: farm.approvedCapacity,
      bookedDates: Array.from(bookedDateSet).sort(),
      paymentOptions: {
        razorpayEnabled: razorpayConfigured,
        sandboxEnabled: isSandboxPaymentsEnabled(),
        offlineEnabled: config?.payOnArrivalEnabled ?? false,
      },
      commercialTerms: {
        platformFeePaise: override?.platformFeePaise ?? config?.defaultPlatformFeePaise ?? 0,
        fullRefundNoticeHours: config?.fullRefundNoticeHours ?? 24,
        partialRefundNoticeHours: config?.partialRefundNoticeHours ?? 6,
        partialRefundBps: config?.partialRefundBps ?? 5000,
      },
      experiences: farm.experiences,
      slots: farm.availabilitySlots.map((s) => {
        const slotDateIso = s.slotDate.toISOString().slice(0, 10);
        const bookedOnDate = bookedDateSet.has(slotDateIso);
        const completedOnDate = completedDateSet.has(slotDateIso);
        const remainingSeats = bookedOnDate ? 0 : Math.max(0, s.totalCapacity - s.bookedSeats);
        const bookable = !bookedOnDate && s.status === 'OPEN' && remainingSeats > 0;
        return {
          ...s,
          bookedOnDate,
          completedOnDate,
          bookable,
          remainingSeats,
        };
      }),
    };
  }
}
