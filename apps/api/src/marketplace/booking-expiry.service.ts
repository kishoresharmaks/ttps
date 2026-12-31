import { Inject, Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { join, sqltag } from '@prisma/client/runtime/client';
import type { Prisma, PrismaClient } from '../../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { releaseGroupSlotsTx } from './group-slot-release.helper';

export interface ExpiryFilter {
  bookingId?: string;
  farmId?: string;
  slotDate?: Date;
  customerUserId?: string;
}

interface ExpiredBookingRow {
  id: string;
  slot_id: string;
  guest_count: number;
  customer_user_id: string;
  farm_id: string;
  slot_date: Date;
  booking_code: string;
  booking_type: string;
  group_program_request_id: string | null;
}

@Injectable()
export class BookingExpiryService {
  private readonly logger = new Logger(BookingExpiryService.name);

  constructor(@Inject(PrismaService) private readonly prismaService: PrismaService) {}

  async expireStalePendingBookingsInTx(
    tx: Prisma.TransactionClient,
    filter: ExpiryFilter = {}
  ): Promise<number> {
    const now = new Date();
    const conditions: Prisma.Sql[] = [
      sqltag`"status" = 'PENDING_PAYMENT'::"BookingStatus"`,
      sqltag`"expires_at" IS NOT NULL`,
      sqltag`"expires_at" <= ${now}`,
    ];
    if (filter.bookingId) {
      conditions.push(sqltag`"id" = ${filter.bookingId}::uuid`);
    }
    if (filter.farmId) {
      conditions.push(sqltag`"farm_id" = ${filter.farmId}::uuid`);
    }
    if (filter.slotDate) {
      const slotDateIso = filter.slotDate.toISOString().slice(0, 10);
      conditions.push(sqltag`"slot_date" = ${slotDateIso}::date`);
    }
    if (filter.customerUserId) {
      conditions.push(sqltag`"customer_user_id" = ${filter.customerUserId}::uuid`);
    }

    const whereClause = join(conditions, ' AND ');
    const expiredRows = await tx.$queryRaw<ExpiredBookingRow[]>(sqltag`
      WITH target AS (
        SELECT "id"
        FROM "bookings"
        WHERE ${whereClause}
        ORDER BY "expires_at" ASC
        LIMIT 200
        FOR UPDATE SKIP LOCKED
      )
      UPDATE "bookings" b
      SET
        "status" = 'EXPIRED'::"BookingStatus",
        "updated_at" = ${now}
      FROM target
      WHERE b."id" = target."id"
      RETURNING
        b."id",
        b."slot_id",
        b."guest_count",
        b."customer_user_id",
        b."farm_id",
        b."slot_date",
        b."booking_code",
        b."booking_type"::text AS "booking_type",
        b."group_program_request_id"
    `);

    if (expiredRows.length === 0) {
      return 0;
    }

    const expiredIds = expiredRows.map((row) => row.id);
    await tx.payment.updateMany({
      where: {
        bookingId: { in: expiredIds },
        status: 'CREATED',
      },
      data: { status: 'FAILED' },
    });

    const seatsBySlot = new Map<string, number>();
    const groupRequestIdsToRelease = new Set<string>();
    const standardExpiredIds = expiredRows
      .filter((row) => !(row.booking_type === 'GROUP_QUOTED' && row.group_program_request_id))
      .map((row) => row.id);
    const bookingSlotsByBooking = new Map<string, string[]>();
    if (standardExpiredIds.length > 0) {
      const bsRows = await tx.bookingSlot.findMany({
        where: { bookingId: { in: standardExpiredIds } },
        select: { bookingId: true, slotId: true },
      });
      for (const bs of bsRows) {
        const arr = bookingSlotsByBooking.get(bs.bookingId) ?? [];
        arr.push(bs.slotId);
        bookingSlotsByBooking.set(bs.bookingId, arr);
      }
    }
    for (const row of expiredRows) {
      if (row.booking_type === 'GROUP_QUOTED' && row.group_program_request_id) {
        groupRequestIdsToRelease.add(row.group_program_request_id);
      } else {
        const slotIds = bookingSlotsByBooking.get(row.id) ?? [row.slot_id];
        for (const sid of slotIds) {
          seatsBySlot.set(sid, (seatsBySlot.get(sid) ?? 0) + row.guest_count);
        }
      }
    }

    for (const groupRequestId of groupRequestIdsToRelease) {
      await releaseGroupSlotsTx(tx, groupRequestId);
    }

    for (const [slotId, seatsToRelease] of seatsBySlot.entries()) {
      await tx.$executeRaw`
        UPDATE "availability_slots"
        SET
          "booked_seats" = GREATEST(0, "booked_seats" - ${seatsToRelease}),
          "status" = CASE
            WHEN "status" = 'FULL'::"SlotStatus" AND GREATEST(0, "booked_seats" - ${seatsToRelease}) < "total_capacity"
              THEN 'OPEN'::"SlotStatus"
            ELSE "status"
          END,
          "updated_at" = NOW()
        WHERE "id" = ${slotId}::uuid
      `;
    }

    await tx.auditLog.createMany({
      data: expiredRows.map((row) => ({
        actorRole: 'SYSTEM',
        action: 'BOOKING_HOLD_EXPIRED',
        targetType: 'Booking',
        targetId: row.id,
        oldState: { status: 'PENDING_PAYMENT' },
        newState: {
          status: 'EXPIRED',
          bookingCode: row.booking_code,
          farmId: row.farm_id,
          slotDate: row.slot_date.toISOString().slice(0, 10),
        },
      })),
    });

    return expiredRows.length;
  }

  async expireNoShowArrivalReservationsInTx(tx: Prisma.TransactionClient, filter: ExpiryFilter = {}): Promise<number> {
    const config = await tx.platformCommercialConfig.findUnique({ where: { id: 'default' }, select: { payOnArrivalNoShowGraceHours: true } });
    const graceHours = config?.payOnArrivalNoShowGraceHours ?? 2;
    const candidates = await tx.booking.findMany({
      where: {
        status: 'ARRIVAL_RESERVED',
        ...(filter.bookingId ? { id: filter.bookingId } : {}),
        ...(filter.farmId ? { farmId: filter.farmId } : {}),
        ...(filter.slotDate ? { slotDate: filter.slotDate } : {}),
        ...(filter.customerUserId ? { customerUserId: filter.customerUserId } : {}),
      },
      include: { slot: true, bookingSlots: { select: { slotId: true } } },
      orderBy: [{ slotDate: 'asc' }, { createdAt: 'asc' }],
      take: 200,
    });
    const now = Date.now();
    let expired = 0;
    for (const booking of candidates) {
      const day = (booking.endSlotDate ?? booking.slotDate).toISOString().slice(0, 10);
      const deadline = new Date(`${day}T${booking.slot.endTime}:00+05:30`).getTime() + graceHours * 60 * 60_000;
      if (now < deadline) continue;
      const claimed = await tx.booking.updateMany({ where: { id: booking.id, status: 'ARRIVAL_RESERVED' }, data: { status: 'EXPIRED' } });
      if (!claimed.count) continue;
      await tx.payment.updateMany({ where: { bookingId: booking.id, status: 'CREATED' }, data: { status: 'FAILED' } });
      await tx.qrVisitPass.updateMany({ where: { bookingId: booking.id, status: 'ISSUED' }, data: { status: 'REVOKED' } });
      if (booking.bookingType === 'GROUP_QUOTED' && booking.groupProgramRequestId) {
        await releaseGroupSlotsTx(tx, booking.groupProgramRequestId);
      } else {
        const slotIds =
          booking.bookingSlots.length > 0
            ? booking.bookingSlots.map((bs) => bs.slotId)
            : [booking.slotId];
        for (const sid of slotIds) {
          await tx.$executeRaw`UPDATE "availability_slots" SET "booked_seats" = GREATEST(0, "booked_seats" - ${booking.guestCount}), "status" = CASE WHEN "status" = 'FULL'::"SlotStatus" AND GREATEST(0, "booked_seats" - ${booking.guestCount}) < "total_capacity" THEN 'OPEN'::"SlotStatus" ELSE "status" END, "updated_at" = NOW() WHERE "id" = ${sid}::uuid`;
        }
      }
      await tx.auditLog.create({ data: { actorRole: 'SYSTEM', action: 'ARRIVAL_RESERVATION_NO_SHOW_EXPIRED', targetType: 'Booking', targetId: booking.id, oldState: { status: 'ARRIVAL_RESERVED' }, newState: { status: 'EXPIRED', graceHours } } });
      expired += 1;
    }
    return expired;
  }

  async runExpiry(filter: ExpiryFilter = {}, prismaOverride?: PrismaClient): Promise<number> {
    const prisma = prismaOverride ?? this.prismaService.client;
    if (!prisma) {
      return 0;
    }
    return prisma.$transaction(async (tx) => {
      const pending = await this.expireStalePendingBookingsInTx(tx, filter);
      const noShows = await this.expireNoShowArrivalReservationsInTx(tx, filter);
      return pending + noShows;
    });
  }

  @Cron(CronExpression.EVERY_MINUTE)
  async sweepExpiredHolds(): Promise<void> {
    const prisma = this.prismaService.client;
    if (!prisma) {
      return;
    }
    try {
      const expiredCount = await prisma.$transaction(async (tx) => {
        const lockRows = await tx.$queryRaw<Array<{ locked: boolean }>>`
          SELECT pg_try_advisory_xact_lock(hashtext('ttps:booking-expiry-cron')) AS locked
        `;
        if (!lockRows[0]?.locked) {
          return 0;
        }
        const pending = await this.expireStalePendingBookingsInTx(tx, {});
        const noShows = await this.expireNoShowArrivalReservationsInTx(tx, {});
        return pending + noShows;
      });
      if (expiredCount > 0) {
        this.logger.log(`Released ${expiredCount} expired unpaid booking hold(s)`);
      }
    } catch (error) {
      this.logger.error('Failed to sweep expired booking holds', error);
    }
  }
}
