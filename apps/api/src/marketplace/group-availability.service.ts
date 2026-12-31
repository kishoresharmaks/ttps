import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
} from '@nestjs/common';
import { computeGroupQuoteExpiry, enumerateDatesInRange } from '@ttps/shared';
import { Prisma } from '../../generated/prisma/client';
import { BookingExpiryService } from './booking-expiry.service';
import { releaseGroupSlotsTx } from './group-slot-release.helper';

export interface ValidateGroupSlotsInput {
  farmId: string;
  preferredStartDate: Date | string;
  preferredEndDate: Date | string;
  estimatedGuests: number;
  slotIds: string[];
}

export interface ValidatedGroupSlot {
  slotId: string;
  experienceId: string;
  farmId: string;
  slotDate: Date;
  slotDateIso: string;
  totalCapacity: number;
  bookedSeats: number;
}

export interface ReserveGroupSlotsInput {
  groupProgramRequestId: string;
  farmId: string;
  preferredStartDate: Date | string;
  preferredEndDate: Date | string;
  estimatedGuests: number;
}

function toIsoDate(value: Date | string): string {
  if (typeof value === 'string') {
    const trimmed = value.trim().slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
      throw new BadRequestException(`Invalid date format: ${value}`);
    }
    return trimmed;
  }
  return value.toISOString().slice(0, 10);
}

@Injectable()
export class GroupAvailabilityService {
  constructor(
    @Inject(BookingExpiryService)
    private readonly expiryService: BookingExpiryService,
  ) {}

  computeQuoteExpiresAt(issuedAt = new Date()): Date {
    return computeGroupQuoteExpiry(issuedAt);
  }

  private async lockFarmDatesInOrder(
    tx: Prisma.TransactionClient,
    farmId: string,
    dateIsos: string[],
  ): Promise<void> {
    const uniqueSorted = [...new Set(dateIsos)].sort();
    for (const dateIso of uniqueSorted) {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`farmdate:${farmId}:${dateIso}`}))`;
    }
  }

  async validateGroupSlotsForRange(
    tx: Prisma.TransactionClient,
    input: ValidateGroupSlotsInput,
  ): Promise<ValidatedGroupSlot[]> {
    const startIso = toIsoDate(input.preferredStartDate);
    const endIso = toIsoDate(input.preferredEndDate);
    const requiredDates = enumerateDatesInRange(startIso, endIso);

    if (requiredDates.length === 0) {
      throw new BadRequestException('Invalid preferred date range for group program.');
    }

    if (!Number.isInteger(input.estimatedGuests) || input.estimatedGuests < 1) {
      throw new BadRequestException('Estimated guests must be at least 1.');
    }

    const uniqueSlotIds = [...new Set(input.slotIds)];
    if (uniqueSlotIds.length === 0) {
      throw new BadRequestException('At least one availability slot must be selected.');
    }
    if (uniqueSlotIds.length !== input.slotIds.length) {
      throw new BadRequestException('Duplicate availability slot IDs are not allowed.');
    }

    const slots = await tx.availabilitySlot.findMany({
      where: { id: { in: uniqueSlotIds } },
      select: {
        id: true,
        experienceId: true,
        slotDate: true,
        totalCapacity: true,
        bookedSeats: true,
        status: true,
        experience: {
          select: {
            id: true,
            farmId: true,
            isActive: true,
          },
        },
      },
      orderBy: [{ slotDate: 'asc' }, { id: 'asc' }],
    });

    if (slots.length !== uniqueSlotIds.length) {
      throw new BadRequestException('One or more selected availability slots do not exist.');
    }

    const coveredDates = new Set<string>();
    const validated: ValidatedGroupSlot[] = [];

    for (const slot of slots) {
      if (slot.experience.farmId !== input.farmId) {
        throw new BadRequestException('Selected slot does not belong to this farm.');
      }
      if (!slot.experience.isActive) {
        throw new BadRequestException('Selected slot belongs to an inactive experience.');
      }
      if (slot.status !== 'OPEN') {
        throw new ConflictException(`Slot ${slot.id} is not OPEN (status: ${slot.status}).`);
      }

      const slotDateIso = toIsoDate(slot.slotDate);
      if (slotDateIso < startIso || slotDateIso > endIso) {
        throw new BadRequestException(
          `Slot date ${slotDateIso} is outside the approved range ${startIso}..${endIso}.`,
        );
      }

      const availableSeats = slot.totalCapacity - slot.bookedSeats;
      if (availableSeats < input.estimatedGuests) {
        throw new ConflictException(
          `Slot ${slot.id} on ${slotDateIso} has only ${Math.max(0, availableSeats)} seats available, need ${input.estimatedGuests}.`,
        );
      }

      coveredDates.add(slotDateIso);
      validated.push({
        slotId: slot.id,
        experienceId: slot.experienceId,
        farmId: slot.experience.farmId,
        slotDate: slot.slotDate,
        slotDateIso,
        totalCapacity: slot.totalCapacity,
        bookedSeats: slot.bookedSeats,
      });
    }

    const missingDates = requiredDates.filter((dateIso) => !coveredDates.has(dateIso));
    if (missingDates.length > 0) {
      throw new BadRequestException(
        `Group quotation must cover all dates in range. Missing: ${missingDates.join(', ')}`,
      );
    }

    const now = new Date();
    const conflictingBooking = await tx.booking.findFirst({
      where: {
        farmId: input.farmId,
        slotDate: {
          in: requiredDates.map((d) => new Date(`${d}T00:00:00.000Z`)),
        },
        OR: [
          { status: { in: ['ARRIVAL_RESERVED', 'CONFIRMED', 'CHECKED_IN', 'COMPLETED'] } },
          { status: 'PENDING_PAYMENT', expiresAt: { gt: now } },
        ],
      },
      select: { id: true, slotDate: true, status: true },
    });

    if (conflictingBooking) {
      throw new ConflictException(
        `Farm already has an active booking on ${toIsoDate(conflictingBooking.slotDate)}.`,
      );
    }

    return validated;
  }

  async reserveGroupSlotsInTx(
    tx: Prisma.TransactionClient,
    input: ReserveGroupSlotsInput,
  ): Promise<{ reservedSlotIds: string[]; coveredDates: string[] }> {
    const startIso = toIsoDate(input.preferredStartDate);
    const endIso = toIsoDate(input.preferredEndDate);
    const requiredDates = enumerateDatesInRange(startIso, endIso);

    if (requiredDates.length === 0) {
      throw new BadRequestException('Invalid preferred date range for group reservation.');
    }

    const groupSlots = await tx.groupProgramSlot.findMany({
      where: { groupProgramRequestId: input.groupProgramRequestId },
      orderBy: [{ slotDate: 'asc' }, { slotId: 'asc' }],
    });

    if (groupSlots.length === 0) {
      throw new BadRequestException('No approved availability slots linked to this group request.');
    }

    const slotDateIsos = groupSlots.map((gs) => toIsoDate(gs.slotDate));
    await this.lockFarmDatesInOrder(tx, input.farmId, [...requiredDates, ...slotDateIsos]);

    for (const dateIso of requiredDates) {
      const slotDate = new Date(`${dateIso}T00:00:00.000Z`);
      await this.expiryService.expireStalePendingBookingsInTx(tx, {
        farmId: input.farmId,
        slotDate,
      });
      await this.expiryService.expireNoShowArrivalReservationsInTx(tx, {
        farmId: input.farmId,
        slotDate,
      });
    }

    const now = new Date();
    const conflictingBooking = await tx.booking.findFirst({
      where: {
        farmId: input.farmId,
        slotDate: {
          in: requiredDates.map((d) => new Date(`${d}T00:00:00.000Z`)),
        },
        OR: [
          { status: { in: ['ARRIVAL_RESERVED', 'CONFIRMED', 'CHECKED_IN', 'COMPLETED'] } },
          { status: 'PENDING_PAYMENT', expiresAt: { gt: now } },
        ],
      },
      select: { id: true, slotDate: true },
    });

    if (conflictingBooking) {
      throw new ConflictException(
        `Farm already has an active booking on ${toIsoDate(conflictingBooking.slotDate)}.`,
      );
    }

    const coveredDates = new Set<string>();
    const reservedSlotIds: string[] = [];

    for (const gs of groupSlots) {
      if (gs.farmId !== input.farmId) {
        throw new BadRequestException('Group slot farm mismatch.');
      }
      if (gs.reservedSeats > 0) {
        throw new ConflictException(`Group slot ${gs.slotId} is already reserved.`);
      }

      const gsDateIso = toIsoDate(gs.slotDate);
      if (gsDateIso < startIso || gsDateIso > endIso) {
        throw new BadRequestException(`Group slot ${gs.slotId} date ${gsDateIso} is out of range.`);
      }

      const updatedRows = await tx.$queryRaw<{ id: string }[]>`
        UPDATE availability_slots
        SET
          booked_seats = booked_seats + ${input.estimatedGuests},
          status = CASE
            WHEN booked_seats + ${input.estimatedGuests} >= total_capacity THEN 'FULL'::"SlotStatus"
            ELSE status
          END
        WHERE id = ${gs.slotId}::uuid
          AND status = 'OPEN'::"SlotStatus"
          AND (total_capacity - booked_seats) >= ${input.estimatedGuests}
        RETURNING id
      `;

      if (updatedRows.length === 0) {
        throw new ConflictException(
          `Insufficient capacity or slot unavailable on ${gsDateIso} for slot ${gs.slotId}.`,
        );
      }

      await tx.groupProgramSlot.update({
        where: { id: gs.id },
        data: { reservedSeats: input.estimatedGuests },
      });

      coveredDates.add(gsDateIso);
      reservedSlotIds.push(gs.slotId);
    }

    const missingDates = requiredDates.filter((dateIso) => !coveredDates.has(dateIso));
    if (missingDates.length > 0) {
      throw new BadRequestException(
        `Group reservation missing dates in range: ${missingDates.join(', ')}`,
      );
    }

    return {
      reservedSlotIds,
      coveredDates: [...coveredDates].sort(),
    };
  }

  async releaseGroupSlotsInTx(
    tx: Prisma.TransactionClient,
    groupProgramRequestId: string,
  ): Promise<{ releasedCount: number }> {
    return releaseGroupSlotsTx(tx, groupProgramRequestId);
  }
}
