import { Inject, Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { Prisma, PrismaClient } from '../../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';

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
      Prisma.sql`"status" = 'PENDING_PAYMENT'::"BookingStatus"`,
      Prisma.sql`"expires_at" IS NOT NULL`,
      Prisma.sql`"expires_at" <= ${now}`,
    ];
    if (filter.bookingId) {
      conditions.push(Prisma.sql`"id" = ${filter.bookingId}::uuid`);
    }
    if (filter.farmId) {
      conditions.push(Prisma.sql`"farm_id" = ${filter.farmId}::uuid`);
    }
    if (filter.slotDate) {
      const slotDateIso = filter.slotDate.toISOString().slice(0, 10);
      conditions.push(Prisma.sql`"slot_date" = ${slotDateIso}::date`);
    }
    if (filter.customerUserId) {
      conditions.push(Prisma.sql`"customer_user_id" = ${filter.customerUserId}::uuid`);
    }

    const whereClause = Prisma.join(conditions, ' AND ');
    const expiredRows = await tx.$queryRaw<ExpiredBookingRow[]>(Prisma.sql`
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
        b."booking_code"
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
    for (const row of expiredRows) {
      seatsBySlot.set(row.slot_id, (seatsBySlot.get(row.slot_id) ?? 0) + row.guest_count);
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
      include: { slot: true },
      orderBy: [{ slotDate: 'asc' }, { createdAt: 'asc' }],
      take: 200,
    });
    const now = Date.now();
    let expired = 0;
    for (const booking of candidates) {
      const day = booking.slotDate.toISOString().slice(0, 10);
      const deadline = new Date(`${day}T${booking.slot.endTime}:00+05:30`).getTime() + graceHours * 60 * 60_000;
      if (now < deadline) continue;
      const claimed = await tx.booking.updateMany({ where: { id: booking.id, status: 'ARRIVAL_RESERVED' }, data: { status: 'EXPIRED' } });
      if (!claimed.count) continue;
      await tx.payment.updateMany({ where: { bookingId: booking.id, status: 'CREATED' }, data: { status: 'FAILED' } });
      await tx.qrVisitPass.updateMany({ where: { bookingId: booking.id, status: 'ISSUED' }, data: { status: 'REVOKED' } });
      await tx.$executeRaw`UPDATE "availability_slots" SET "booked_seats" = GREATEST(0, "booked_seats" - ${booking.guestCount}), "status" = CASE WHEN "status" = 'FULL'::"SlotStatus" AND GREATEST(0, "booked_seats" - ${booking.guestCount}) < "total_capacity" THEN 'OPEN'::"SlotStatus" ELSE "status" END, "updated_at" = NOW() WHERE "id" = ${booking.slotId}::uuid`;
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
