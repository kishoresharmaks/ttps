import { BadRequestException, ConflictException } from '@nestjs/common';
import { calculateBookingAmounts, createBookingSchema } from '@ttps/shared';
import { describe, expect, it, vi } from 'vitest';
import { BookingExpiryService } from './booking-expiry.service';
import { BookingsService } from './bookings.service';

const FARM_ID = '11111111-1111-4111-8111-111111111111';
const EXP_ID = '22222222-2222-4222-8222-222222222222';
const CUST_ID = '33333333-3333-4333-8333-333333333333';
const SLOT_1 = '44444444-4444-4444-8444-444444444441';
const SLOT_2 = '44444444-4444-4444-8444-444444444442';
const SLOT_3 = '44444444-4444-4444-8444-444444444443';

function futureIsoDate(daysAhead: number): Date {
  const d = new Date(Date.now() + daysAhead * 86_400_000);
  return new Date(`${d.toISOString().slice(0, 10)}T00:00:00.000Z`);
}

function buildMockBookingService(overrides: {
  slots: Array<{
    id: string;
    farmId: string;
    experienceId: string;
    slotDate: Date;
    startTime: string;
    endTime: string;
    totalCapacity: number;
    bookedSeats: number;
    status: string;
  }>;
  minGuests?: number;
  maxGuests?: number | null;
  activeOverlapBooking?: Record<string, unknown> | null;
  slotUpdateFailOnId?: string;
}) {
  const releasedSlots: string[] = [];
  const reservedSlots: string[] = [];

  const tx = {
    $executeRaw: vi.fn(async (strings: TemplateStringsArray, ...vals: unknown[]) => {
      const sql = strings.join('?');
      if (sql.includes('UPDATE "availability_slots"')) {
        releasedSlots.push(String(vals[vals.length - 1] ?? ''));
      }
      return 1;
    }),
    $queryRaw: vi.fn(async (strings: TemplateStringsArray, ...vals: unknown[]) => {
      const sql = strings.join('?');
      if (sql.includes('UPDATE "availability_slots"')) {
        const slotId = String(vals[2] ?? '');
        if (overrides.slotUpdateFailOnId && slotId === overrides.slotUpdateFailOnId) {
          return [];
        }
        reservedSlots.push(slotId);
        return [{ id: slotId }];
      }
      return [];
    }),
    booking: {
      findUnique: vi.fn(async () => null),
      findFirst: vi.fn(async ({ where }: { where: Record<string, unknown> }) => {
        if ('AND' in where) return overrides.activeOverlapBooking ?? null;
        return null;
      }),
      count: vi.fn(async () => 0),
      create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => ({
        id: 'bk-new-1',
        ...data,
        farm: { id: FARM_ID, name: 'Test Farm', nameTa: null, slug: 'test-farm' },
        experience: { id: EXP_ID, titleEn: 'Farm Stay', titleTa: null },
        slot: overrides.slots[0],
      })),
    },
    groupProgramSlot: {
      findFirst: vi.fn(async () => null),
    },
    payment: {
      create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => ({ id: 'pay-1', ...data })),
    },
    qrVisitPass: {
      create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => ({ id: 'qr-1', ...data })),
    },
    auditLog: {
      create: vi.fn(async () => ({})),
    },
  };

  const prisma = {
    booking: { findUnique: vi.fn(async () => null) },
    farm: {
      findUnique: vi.fn(async () => ({
        id: FARM_ID,
        farmerUserId: 'farmer-1',
        name: 'Test Farm',
        status: 'PUBLISHED',
        district: { id: 'dist-1', state: 'LIVE' },
      })),
    },
    experience: {
      findUnique: vi.fn(async () => ({
        id: EXP_ID,
        farmId: FARM_ID,
        isActive: true,
        minGuests: overrides.minGuests ?? 2,
        maxGuests: overrides.maxGuests === undefined ? 4 : overrides.maxGuests,
        pricePerPersonPaise: 50_000,
      })),
    },
    availabilitySlot: {
      findMany: vi.fn(async () => overrides.slots),
    },
    platformCommercialConfig: {
      findUnique: vi.fn(async () => ({
        defaultCommissionBps: 1000,
        defaultPayoutTaxBps: 0,
        defaultPlatformFeePaise: 2500,
        fullRefundNoticeHours: 24,
        partialRefundNoticeHours: 6,
        partialRefundBps: 5000,
        payOnArrivalEnabled: true,
        smsOtpEnabled: false,
      })),
    },
    user: {
      findUnique: vi.fn(async () => ({
        emailVerifiedAt: new Date(),
        phoneVerifiedAt: new Date(),
      })),
    },
    partnerCommercialOverride: { findUnique: vi.fn(async () => null) },
    $transaction: vi.fn(async (cb: (client: typeof tx) => unknown) => cb(tx)),
  };

  const expiryService = {
    runExpiry: vi.fn(async () => 0),
    expireStalePendingBookingsInTx: vi.fn(async () => 0),
    expireNoShowArrivalReservationsInTx: vi.fn(async () => 0),
  };

  const gateway = {
    createOrder: vi.fn(async () => ({
      providerOrderId: 'order_sbx_123',
      checkoutPayload: { mode: 'SANDBOX' },
    })),
  };

  const service = new BookingsService(
    { client: prisma } as never,
    gateway as never,
    expiryService as never,
    {} as never
  );

  return { service, reservedSlots, releasedSlots, tx };
}

describe('Multi-date booking shared contracts', () => {
  it('computes subtotal * guestCount * daysCount for multi-day experiences', () => {
    const single = calculateBookingAmounts({
      unitPricePaise: 50_000,
      guestCount: 2,
      commissionBps: 1000,
      platformFeePaise: 2_500,
    });
    expect(single.daysCount).toBe(1);
    expect(single.subtotalPaise).toBe(100_000);
    expect(single.totalPayablePaise).toBe(102_500);

    const multi = calculateBookingAmounts({
      unitPricePaise: 50_000,
      guestCount: 2,
      daysCount: 3,
      commissionBps: 1000,
      platformFeePaise: 2_500,
    });
    expect(multi.daysCount).toBe(3);
    expect(multi.subtotalPaise).toBe(300_000);
    expect(multi.platformCommissionPaise).toBe(30_000);
    expect(multi.farmerNetPaise).toBe(270_000);
    expect(multi.totalPayablePaise).toBe(302_500);
  });

  it('accepts optional slotIds array while keeping slotId backwards-compatible', () => {
    const parsedSingle = createBookingSchema.parse({
      farmId: FARM_ID,
      experienceId: EXP_ID,
      slotId: SLOT_1,
      guestCount: 4,
      idempotencyKey: 'idem-single-001',
    });
    expect(parsedSingle.slotIds).toBeUndefined();

    const parsedMulti = createBookingSchema.parse({
      farmId: FARM_ID,
      experienceId: EXP_ID,
      slotId: SLOT_1,
      slotIds: [SLOT_1, SLOT_2],
      guestCount: 4,
      idempotencyKey: 'idem-multi-001',
    });
    expect(parsedMulti.slotIds).toHaveLength(2);
  });
});

describe('Hard booking workflow regression suite', () => {
  it('rejects non-consecutive multi-date ranges (Day 1 + Day 3)', async () => {
    const { service } = buildMockBookingService({
      slots: [
        { id: SLOT_1, farmId: FARM_ID, experienceId: EXP_ID, slotDate: futureIsoDate(5), startTime: '09:00', endTime: '17:00', totalCapacity: 10, bookedSeats: 0, status: 'OPEN' },
        { id: SLOT_3, farmId: FARM_ID, experienceId: EXP_ID, slotDate: futureIsoDate(7), startTime: '09:00', endTime: '17:00', totalCapacity: 10, bookedSeats: 0, status: 'OPEN' },
      ],
    });

    await expect(
      service.createBooking(CUST_ID, {
        farmId: FARM_ID,
        experienceId: EXP_ID,
        slotId: SLOT_1,
        slotIds: [SLOT_1, SLOT_3],
        guestCount: 2,
        idempotencyKey: 'idem-gap-001',
        provider: 'SANDBOX',
      }, {})
    ).rejects.toThrow(BadRequestException);
  });

  it('rejects duplicate slots on the same calendar date', async () => {
    const sameDay = futureIsoDate(5);
    const { service } = buildMockBookingService({
      slots: [
        { id: SLOT_1, farmId: FARM_ID, experienceId: EXP_ID, slotDate: sameDay, startTime: '09:00', endTime: '12:00', totalCapacity: 10, bookedSeats: 0, status: 'OPEN' },
        { id: SLOT_2, farmId: FARM_ID, experienceId: EXP_ID, slotDate: sameDay, startTime: '13:00', endTime: '17:00', totalCapacity: 10, bookedSeats: 0, status: 'OPEN' },
      ],
    });

    await expect(
      service.createBooking(CUST_ID, {
        farmId: FARM_ID,
        experienceId: EXP_ID,
        slotId: SLOT_1,
        slotIds: [SLOT_1, SLOT_2],
        guestCount: 2,
        idempotencyKey: 'idem-dupday-001',
        provider: 'SANDBOX',
      }, {})
    ).rejects.toThrow(BadRequestException);
  });

  it('rejects past dates', async () => {
    const { service } = buildMockBookingService({
      slots: [
        { id: SLOT_1, farmId: FARM_ID, experienceId: EXP_ID, slotDate: futureIsoDate(-2), startTime: '09:00', endTime: '17:00', totalCapacity: 10, bookedSeats: 0, status: 'OPEN' },
      ],
    });

    await expect(
      service.createBooking(CUST_ID, {
        farmId: FARM_ID,
        experienceId: EXP_ID,
        slotId: SLOT_1,
        guestCount: 2,
        idempotencyKey: 'idem-past-001',
        provider: 'SANDBOX',
      }, {})
    ).rejects.toThrow(BadRequestException);
  });

  it('enforces experience.maxGuests even when slot.totalCapacity is higher', async () => {
    const { service } = buildMockBookingService({
      minGuests: 2,
      maxGuests: 4,
      slots: [
        { id: SLOT_1, farmId: FARM_ID, experienceId: EXP_ID, slotDate: futureIsoDate(5), startTime: '09:00', endTime: '17:00', totalCapacity: 20, bookedSeats: 0, status: 'OPEN' },
      ],
    });

    await expect(
      service.createBooking(CUST_ID, {
        farmId: FARM_ID,
        experienceId: EXP_ID,
        slotId: SLOT_1,
        guestCount: 5, // > experience.maxGuests (4) despite slot.totalCapacity (20)
        idempotencyKey: 'idem-maxg-001',
        provider: 'SANDBOX',
      }, {})
    ).rejects.toThrow(BadRequestException);

    await expect(
      service.createBooking(CUST_ID, {
        farmId: FARM_ID,
        experienceId: EXP_ID,
        slotId: SLOT_1,
        guestCount: 1, // < experience.minGuests (2)
        idempotencyKey: 'idem-ming-001',
        provider: 'SANDBOX',
      }, {})
    ).rejects.toThrow(BadRequestException);
  });

  it('caps guest count by the tightest slot capacity across a multi-date range', async () => {
    const { service } = buildMockBookingService({
      minGuests: 1,
      maxGuests: 10,
      slots: [
        { id: SLOT_1, farmId: FARM_ID, experienceId: EXP_ID, slotDate: futureIsoDate(5), startTime: '09:00', endTime: '17:00', totalCapacity: 10, bookedSeats: 0, status: 'OPEN' },
        { id: SLOT_2, farmId: FARM_ID, experienceId: EXP_ID, slotDate: futureIsoDate(6), startTime: '09:00', endTime: '17:00', totalCapacity: 3, bookedSeats: 0, status: 'OPEN' },
      ],
    });

    await expect(
      service.createBooking(CUST_ID, {
        farmId: FARM_ID,
        experienceId: EXP_ID,
        slotId: SLOT_1,
        slotIds: [SLOT_1, SLOT_2],
        guestCount: 4, // fits day 1 (10) but exceeds day 2 (3)
        idempotencyKey: 'idem-tight-001',
        provider: 'SANDBOX',
      }, {})
    ).rejects.toThrow(BadRequestException);
  });

  it('blocks overlapping multi-date booking when another booking holds a day in the range', async () => {
    const { service } = buildMockBookingService({
      slots: [
        { id: SLOT_1, farmId: FARM_ID, experienceId: EXP_ID, slotDate: futureIsoDate(5), startTime: '09:00', endTime: '17:00', totalCapacity: 10, bookedSeats: 0, status: 'OPEN' },
        { id: SLOT_2, farmId: FARM_ID, experienceId: EXP_ID, slotDate: futureIsoDate(6), startTime: '09:00', endTime: '17:00', totalCapacity: 10, bookedSeats: 0, status: 'OPEN' },
      ],
      activeOverlapBooking: {
        id: 'other-bk',
        bookingCode: 'TTPS-OTHER1',
        customerUserId: 'another-customer',
        status: 'CONFIRMED',
        expiresAt: null,
        totalPayablePaise: 100_000,
      },
    });

    await expect(
      service.createBooking(CUST_ID, {
        farmId: FARM_ID,
        experienceId: EXP_ID,
        slotId: SLOT_1,
        slotIds: [SLOT_1, SLOT_2],
        guestCount: 2,
        idempotencyKey: 'idem-overlap-001',
        provider: 'SANDBOX',
      }, {})
    ).rejects.toThrow(ConflictException);
  });

  it('creates a valid 3-day booking and reserves every slot in order', async () => {
    const { service, reservedSlots } = buildMockBookingService({
      slots: [
        { id: SLOT_1, farmId: FARM_ID, experienceId: EXP_ID, slotDate: futureIsoDate(5), startTime: '09:00', endTime: '17:00', totalCapacity: 10, bookedSeats: 0, status: 'OPEN' },
        { id: SLOT_2, farmId: FARM_ID, experienceId: EXP_ID, slotDate: futureIsoDate(6), startTime: '09:00', endTime: '17:00', totalCapacity: 10, bookedSeats: 0, status: 'OPEN' },
        { id: SLOT_3, farmId: FARM_ID, experienceId: EXP_ID, slotDate: futureIsoDate(7), startTime: '09:00', endTime: '17:00', totalCapacity: 10, bookedSeats: 0, status: 'OPEN' },
      ],
    });

    const result = await service.createBooking(CUST_ID, {
      farmId: FARM_ID,
      experienceId: EXP_ID,
      slotId: SLOT_1,
      slotIds: [SLOT_3, SLOT_1, SLOT_2], // intentionally unsorted!
      guestCount: 3,
      idempotencyKey: 'idem-3day-001',
      provider: 'SANDBOX',
    }, {});

    expect(reservedSlots).toEqual([SLOT_1, SLOT_2, SLOT_3]);
    const booking = result.booking as {
      daysCount: number;
      subtotalPaise: number;
      totalPayablePaise: number;
    };
    expect(booking.daysCount).toBe(3);
    expect(booking.subtotalPaise).toBe(50_000 * 3 * 3); // ₹500 * 3 guests * 3 days
    expect(booking.totalPayablePaise).toBe(50_000 * 3 * 3 + 2500);
  });

  it('releases ALL 3 slots on unpaid hold expiry in BookingExpiryService', async () => {
    const releasedSlotIds: string[] = [];
    const tx = {
      $queryRaw: vi.fn(async () => [
        {
          id: 'bk-exp-1',
          slot_id: SLOT_1,
          guest_count: 3,
          customer_user_id: CUST_ID,
          farm_id: FARM_ID,
          slot_date: futureIsoDate(5),
          booking_code: 'TTPS-EXP1',
          booking_type: 'STANDARD',
          group_program_request_id: null,
        },
      ]),
      payment: { updateMany: vi.fn(async () => ({ count: 1 })) },
      bookingSlot: {
        findMany: vi.fn(async () => [
          { bookingId: 'bk-exp-1', slotId: SLOT_1 },
          { bookingId: 'bk-exp-1', slotId: SLOT_2 },
          { bookingId: 'bk-exp-1', slotId: SLOT_3 },
        ]),
      },
      $executeRaw: vi.fn(async (_strings: TemplateStringsArray, ...vals: unknown[]) => {
        releasedSlotIds.push(String(vals[vals.length - 1]));
        return 1;
      }),
      auditLog: { createMany: vi.fn(async () => ({ count: 1 })) },
    };

    const expiryService = new BookingExpiryService({ client: null } as never);
    const expired = await expiryService.expireStalePendingBookingsInTx(tx as never, {});
    expect(expired).toBe(1);
    expect(releasedSlotIds).toEqual([SLOT_1, SLOT_2, SLOT_3]);
  });

  it('does NOT prematurely expire a multi-day ARRIVAL_RESERVED booking after Day 1', async () => {
    const updatedBookings: string[] = [];
    const tx = {
      platformCommercialConfig: {
        findUnique: vi.fn(async () => ({ payOnArrivalNoShowGraceHours: 2 })),
      },
      booking: {
        findMany: vi.fn(async () => [
          {
            id: 'bk-arr-1',
            slotId: SLOT_1,
            slotDate: futureIsoDate(-1), // Day 1 was yesterday
            endSlotDate: futureIsoDate(2), // Last day is 2 days from now!
            guestCount: 2,
            bookingType: 'STANDARD',
            groupProgramRequestId: null,
            slot: { endTime: '17:00' },
            bookingSlots: [{ slotId: SLOT_1 }, { slotId: SLOT_2 }, { slotId: SLOT_3 }],
          },
        ]),
        updateMany: vi.fn(async ({ where }: { where: { id: string } }) => {
          updatedBookings.push(where.id);
          return { count: 1 };
        }),
      },
    };

    const expiryService = new BookingExpiryService({ client: null } as never);
    const expired = await expiryService.expireNoShowArrivalReservationsInTx(tx as never, {});
    expect(expired).toBe(0);
    expect(updatedBookings).toHaveLength(0);
  });
});
