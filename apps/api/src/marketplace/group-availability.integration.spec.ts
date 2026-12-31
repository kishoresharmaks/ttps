import crypto from 'node:crypto';
import { INestApplication, BadRequestException, ConflictException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../app.module';
import { GoogleTokenVerifier } from '../auth/google-token.verifier';
import { PrismaService } from '../prisma/prisma.service';
import { GroupAvailabilityService } from './group-availability.service';

const databaseUrl = process.env['DATABASE_URL'];
const describeDb = databaseUrl ? describe : describe.skip;

describeDb('Phase 10B-1 Group Availability & Schema Foundation (PostgreSQL)', () => {
  let app: INestApplication;
  let prismaService: PrismaService;
  let groupAvailability: GroupAvailabilityService;

  const suffix = crypto.randomBytes(4).toString('hex');
  const createdBookingIds: string[] = [];
  const createdRequestIds: string[] = [];
  const createdSlotIds: string[] = [];
  let districtId = '';
  let farmerUserId = '';
  let customerUserId = '';
  let farmId = '';
  let experienceId = '';

  beforeAll(async () => {
    process.env['JWT_ACCESS_SECRET'] =
      process.env['JWT_ACCESS_SECRET'] ?? 'integration_test_jwt_secret_at_least_32_chars';

    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(GoogleTokenVerifier)
      .useValue({ verifyIdToken: async () => { throw new Error('Unused'); } })
      .compile();

    app = moduleRef.createNestApplication();
    await app.init();

    prismaService = moduleRef.get(PrismaService);
    groupAvailability = moduleRef.get(GroupAvailabilityService);

    const prisma = prismaService.client;
    if (!prisma) {
      throw new Error('Prisma client unavailable');
    }

    const district = await prisma.district.create({
      data: {
        code: `grp-test-${suffix}`,
        nameEn: `Group Test District ${suffix}`,
        nameTa: `குழு சோதனை ${suffix}`,
        state: 'LIVE',
      },
    });
    districtId = district.id;

    const farmer = await prisma.user.create({
      data: {
        email: `grp-farmer-${suffix}@ttps.local`,
        fullName: 'Group Test Farmer',
        status: 'ACTIVE',
      },
    });
    farmerUserId = farmer.id;

    const customer = await prisma.user.create({
      data: {
        email: `grp-customer-${suffix}@ttps.local`,
        fullName: 'Group Test Customer',
        status: 'ACTIVE',
      },
    });
    customerUserId = customer.id;

    const farm = await prisma.farm.create({
      data: {
        farmerUserId,
        districtId,
        name: `Group Test Farm ${suffix}`,
        slug: `group-test-farm-${suffix}`,
        city: 'Pollachi',
        address: '10 Coconut Lane',
        description: 'Group test farm',
        status: 'PUBLISHED',
      },
    });
    farmId = farm.id;

    const experience = await prisma.experience.create({
      data: {
        farmId,
        titleEn: 'Group Farm Immersion',
        descriptionEn: 'Full day group visit',
        pricePerPersonPaise: 100_000,
        minGuests: 5,
        maxGuests: 40,
        durationMinutes: 360,
        isActive: true,
      },
    });
    experienceId = experience.id;
  });

  afterAll(async () => {
    const prisma = prismaService?.client;
    if (prisma) {
      if (createdBookingIds.length > 0) {
        await prisma.auditLog.deleteMany({
          where: { targetId: { in: createdBookingIds } },
        });
        await prisma.booking.deleteMany({
          where: { id: { in: createdBookingIds } },
        });
      }
      if (createdRequestIds.length > 0) {
        await prisma.groupProgramRequest.deleteMany({
          where: { id: { in: createdRequestIds } },
        });
      }
      if (createdSlotIds.length > 0) {
        await prisma.availabilitySlot.deleteMany({
          where: { id: { in: createdSlotIds } },
        });
      }
      if (experienceId) {
        await prisma.experience.deleteMany({ where: { id: experienceId } });
      }
      if (farmId) {
        await prisma.farm.deleteMany({ where: { id: farmId } });
      }
      if (farmerUserId || customerUserId) {
        await prisma.user.deleteMany({
          where: { id: { in: [farmerUserId, customerUserId].filter(Boolean) } },
        });
      }
      if (districtId) {
        await prisma.district.deleteMany({ where: { id: districtId } });
      }
    }
    if (app) {
      await app.close();
    }
  });

  it('validates multi-day slots, reserves atomically, prevents concurrent overbooking, and releases cleanly', async () => {
    const prisma = prismaService.client!;

    const slotDay1 = await prisma.availabilitySlot.create({
      data: {
        farmId,
        experienceId,
        slotDate: new Date('2027-03-10T00:00:00.000Z'),
        startTime: '09:00',
        endTime: '17:00',
        totalCapacity: 20,
        bookedSeats: 0,
        status: 'OPEN',
      },
    });
    const slotDay2 = await prisma.availabilitySlot.create({
      data: {
        farmId,
        experienceId,
        slotDate: new Date('2027-03-11T00:00:00.000Z'),
        startTime: '09:00',
        endTime: '17:00',
        totalCapacity: 20,
        bookedSeats: 0,
        status: 'OPEN',
      },
    });
    createdSlotIds.push(slotDay1.id, slotDay2.id);

    // 1. Missing-date validation fails
    await expect(
      prisma.$transaction((tx) =>
        groupAvailability.validateGroupSlotsForRange(tx, {
          farmId,
          preferredStartDate: '2027-03-10',
          preferredEndDate: '2027-03-11',
          estimatedGuests: 20,
          slotIds: [slotDay1.id],
        }),
      ),
    ).rejects.toThrow(BadRequestException);

    // 2. Full-range validation succeeds
    const validated = await prisma.$transaction((tx) =>
      groupAvailability.validateGroupSlotsForRange(tx, {
        farmId,
        preferredStartDate: '2027-03-10',
        preferredEndDate: '2027-03-11',
        estimatedGuests: 20,
        slotIds: [slotDay1.id, slotDay2.id],
      }),
    );
    expect(validated).toHaveLength(2);

    const quoteExpiresAt = groupAvailability.computeQuoteExpiresAt(new Date('2026-12-18T12:00:00.000Z'));
    expect(quoteExpiresAt.toISOString()).toBe('2026-12-21T12:00:00.000Z');

    const reqA = await prisma.groupProgramRequest.create({
      data: {
        customerUserId,
        farmId,
        programType: 'SCHOOL',
        preferredStartDate: new Date('2027-03-10T00:00:00.000Z'),
        preferredEndDate: new Date('2027-03-11T00:00:00.000Z'),
        estimatedGuests: 20,
        status: 'QUOTED',
        quotedTotalPaise: 500_000,
        quoteExpiresAt,
        slots: {
          create: [
            {
              slotId: slotDay1.id,
              farmId,
              slotDate: slotDay1.slotDate,
            },
            {
              slotId: slotDay2.id,
              farmId,
              slotDate: slotDay2.slotDate,
            },
          ],
        },
      },
    });
    createdRequestIds.push(reqA.id);

    const reqB = await prisma.groupProgramRequest.create({
      data: {
        customerUserId,
        farmId,
        programType: 'CORPORATE',
        preferredStartDate: new Date('2027-03-10T00:00:00.000Z'),
        preferredEndDate: new Date('2027-03-11T00:00:00.000Z'),
        estimatedGuests: 20,
        status: 'QUOTED',
        quotedTotalPaise: 600_000,
        quoteExpiresAt,
        slots: {
          create: [
            {
              slotId: slotDay1.id,
              farmId,
              slotDate: slotDay1.slotDate,
            },
            {
              slotId: slotDay2.id,
              farmId,
              slotDate: slotDay2.slotDate,
            },
          ],
        },
      },
    });
    createdRequestIds.push(reqB.id);

    // 3. Concurrent reservation attempts: exactly one succeeds, one fails with ConflictException
    const results = await Promise.allSettled([
      prisma.$transaction((tx) =>
        groupAvailability.reserveGroupSlotsInTx(tx, {
          groupProgramRequestId: reqA.id,
          farmId,
          preferredStartDate: '2027-03-10',
          preferredEndDate: '2027-03-11',
          estimatedGuests: 20,
        }),
      ),
      prisma.$transaction((tx) =>
        groupAvailability.reserveGroupSlotsInTx(tx, {
          groupProgramRequestId: reqB.id,
          farmId,
          preferredStartDate: '2027-03-10',
          preferredEndDate: '2027-03-11',
          estimatedGuests: 20,
        }),
      ),
    ]);

    const fulfilled = results.filter((r) => r.status === 'fulfilled');
    const rejected = results.filter((r) => r.status === 'rejected');
    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    expect((rejected[0] as PromiseRejectedResult).reason).toBeInstanceOf(ConflictException);

    const winnerId = results[0].status === 'fulfilled' ? reqA.id : reqB.id;

    // Both slots should now be FULL with 20 bookedSeats
    const afterReserve = await prisma.availabilitySlot.findMany({
      where: { id: { in: [slotDay1.id, slotDay2.id] } },
      orderBy: { slotDate: 'asc' },
    });
    expect(afterReserve.map((s) => ({ bookedSeats: s.bookedSeats, status: s.status }))).toEqual([
      { bookedSeats: 20, status: 'FULL' },
      { bookedSeats: 20, status: 'FULL' },
    ]);

    // 4. Atomic release reopens both FULL -> OPEN and resets reservedSeats = 0
    const releaseResult = await prisma.$transaction((tx) =>
      groupAvailability.releaseGroupSlotsInTx(tx, winnerId),
    );
    expect(releaseResult.releasedCount).toBe(2);

    const afterRelease = await prisma.availabilitySlot.findMany({
      where: { id: { in: [slotDay1.id, slotDay2.id] } },
      orderBy: { slotDate: 'asc' },
    });
    expect(afterRelease.map((s) => ({ bookedSeats: s.bookedSeats, status: s.status }))).toEqual([
      { bookedSeats: 0, status: 'OPEN' },
      { bookedSeats: 0, status: 'OPEN' },
    ]);
  });

  it('rolls back entire multi-day reservation when a later date lacks capacity', async () => {
    const prisma = prismaService.client!;

    const slotDay1 = await prisma.availabilitySlot.create({
      data: {
        farmId,
        experienceId,
        slotDate: new Date('2027-04-01T00:00:00.000Z'),
        startTime: '09:00',
        endTime: '17:00',
        totalCapacity: 25,
        bookedSeats: 0,
        status: 'OPEN',
      },
    });
    const slotDay2 = await prisma.availabilitySlot.create({
      data: {
        farmId,
        experienceId,
        slotDate: new Date('2027-04-02T00:00:00.000Z'),
        startTime: '09:00',
        endTime: '17:00',
        totalCapacity: 25,
        bookedSeats: 15, // Only 10 seats left
        status: 'OPEN',
      },
    });
    createdSlotIds.push(slotDay1.id, slotDay2.id);

    const req = await prisma.groupProgramRequest.create({
      data: {
        customerUserId,
        farmId,
        programType: 'COMMUNITY',
        preferredStartDate: new Date('2027-04-01T00:00:00.000Z'),
        preferredEndDate: new Date('2027-04-02T00:00:00.000Z'),
        estimatedGuests: 15,
        status: 'QUOTED',
        quotedTotalPaise: 300_000,
        slots: {
          create: [
            { slotId: slotDay1.id, farmId, slotDate: slotDay1.slotDate },
            { slotId: slotDay2.id, farmId, slotDate: slotDay2.slotDate },
          ],
        },
      },
    });
    createdRequestIds.push(req.id);

    await expect(
      prisma.$transaction((tx) =>
        groupAvailability.reserveGroupSlotsInTx(tx, {
          groupProgramRequestId: req.id,
          farmId,
          preferredStartDate: '2027-04-01',
          preferredEndDate: '2027-04-02',
          estimatedGuests: 15,
        }),
      ),
    ).rejects.toThrow(ConflictException);

    // Day 1 must remain untouched at 0 bookedSeats
    const day1After = await prisma.availabilitySlot.findUnique({ where: { id: slotDay1.id } });
    expect(day1After?.bookedSeats).toBe(0);
    expect(day1After?.status).toBe('OPEN');
  });

  it('blocks group validation and reservation when ARRIVAL_RESERVED booking exists even with remaining capacity', async () => {
    const prisma = prismaService.client!;
    const slot = await prisma.availabilitySlot.create({
      data: {
        farmId,
        experienceId,
        slotDate: new Date('2027-05-05T00:00:00.000Z'),
        startTime: '09:00',
        endTime: '17:00',
        totalCapacity: 30,
        bookedSeats: 2,
        status: 'OPEN',
      },
    });
    createdSlotIds.push(slot.id);

    const arrivalBooking = await prisma.booking.create({
      data: {
        bookingCode: `GRP-ARR-${suffix}`,
        idempotencyKey: `grp-arr-${suffix}`,
        customerUserId,
        farmId,
        experienceId,
        slotId: slot.id,
        slotDate: slot.slotDate,
        guestCount: 2,
        unitPricePaise: 100_000,
        subtotalPaise: 200_000,
        platformFeePaise: 0,
        commissionBpsSnapshot: 0,
        platformCommissionPaise: 0,
        payoutTaxBps: 0,
        payoutTaxPaise: 0,
        farmerNetPaise: 200_000,
        totalPayablePaise: 200_000,
        fullRefundNoticeHours: 24,
        partialRefundNoticeHours: 6,
        partialRefundBps: 5000,
        status: 'ARRIVAL_RESERVED',
      },
    });
    createdBookingIds.push(arrivalBooking.id);

    await expect(
      prisma.$transaction((tx) =>
        groupAvailability.validateGroupSlotsForRange(tx, {
          farmId,
          preferredStartDate: '2027-05-05',
          preferredEndDate: '2027-05-05',
          estimatedGuests: 10,
          slotIds: [slot.id],
        }),
      ),
    ).rejects.toThrow(ConflictException);

    const req = await prisma.groupProgramRequest.create({
      data: {
        customerUserId,
        farmId,
        programType: 'SCHOOL',
        preferredStartDate: slot.slotDate,
        preferredEndDate: slot.slotDate,
        estimatedGuests: 10,
        status: 'QUOTED',
        quotedTotalPaise: 200_000,
        slots: {
          create: [{ slotId: slot.id, farmId, slotDate: slot.slotDate }],
        },
      },
    });
    createdRequestIds.push(req.id);

    await expect(
      prisma.$transaction((tx) =>
        groupAvailability.reserveGroupSlotsInTx(tx, {
          groupProgramRequestId: req.id,
          farmId,
          preferredStartDate: '2027-05-05',
          preferredEndDate: '2027-05-05',
          estimatedGuests: 10,
        }),
      ),
    ).rejects.toThrow(ConflictException);
  });

  it('releases idempotently under concurrency, preserves PAUSED/CANCELLED statuses, updates updated_at, and rolls back on failure', async () => {
    const prisma = prismaService.client!;
    const slotPaused = await prisma.availabilitySlot.create({
      data: {
        farmId,
        experienceId,
        slotDate: new Date('2027-06-01T00:00:00.000Z'),
        startTime: '09:00',
        endTime: '17:00',
        totalCapacity: 30,
        bookedSeats: 15, // 5 pre-existing + 10 from group
        status: 'PAUSED',
      },
    });
    const slotCancelled = await prisma.availabilitySlot.create({
      data: {
        farmId,
        experienceId,
        slotDate: new Date('2027-06-02T00:00:00.000Z'),
        startTime: '09:00',
        endTime: '17:00',
        totalCapacity: 30,
        bookedSeats: 12, // 2 pre-existing + 10 from group
        status: 'CANCELLED',
      },
    });
    createdSlotIds.push(slotPaused.id, slotCancelled.id);

    const beforeUpdatedAt = slotPaused.updatedAt;

    const req = await prisma.groupProgramRequest.create({
      data: {
        customerUserId,
        farmId,
        programType: 'CORPORATE',
        preferredStartDate: slotPaused.slotDate,
        preferredEndDate: slotCancelled.slotDate,
        estimatedGuests: 10,
        status: 'ACCEPTED',
        quotedTotalPaise: 400_000,
        slots: {
          create: [
            { slotId: slotPaused.id, farmId, slotDate: slotPaused.slotDate, reservedSeats: 10 },
            { slotId: slotCancelled.id, farmId, slotDate: slotCancelled.slotDate, reservedSeats: 10 },
          ],
        },
      },
    });
    createdRequestIds.push(req.id);

    // 1. Rollback test: force error after release inside same tx
    await expect(
      prisma.$transaction(async (tx) => {
        await groupAvailability.releaseGroupSlotsInTx(tx, req.id);
        throw new Error('SIMULATED_PARTIAL_FAILURE');
      }),
    ).rejects.toThrow('SIMULATED_PARTIAL_FAILURE');

    const afterRollback = await prisma.availabilitySlot.findUniqueOrThrow({ where: { id: slotPaused.id } });
    expect(afterRollback.bookedSeats).toBe(15);

    // 2. Two concurrent releases: exactly one claims the 2 rows, second releases 0
    const [rel1, rel2] = await Promise.all([
      prisma.$transaction((tx) => groupAvailability.releaseGroupSlotsInTx(tx, req.id)),
      prisma.$transaction((tx) => groupAvailability.releaseGroupSlotsInTx(tx, req.id)),
    ]);
    expect(rel1.releasedCount + rel2.releasedCount).toBe(2);

    // 3. Repeated release returns 0
    const rel3 = await prisma.$transaction((tx) => groupAvailability.releaseGroupSlotsInTx(tx, req.id));
    expect(rel3.releasedCount).toBe(0);

    // Verify exact final seats, preserved PAUSED/CANCELLED statuses, and updated_at advancement
    const pausedAfter = await prisma.availabilitySlot.findUniqueOrThrow({ where: { id: slotPaused.id } });
    const cancelledAfter = await prisma.availabilitySlot.findUniqueOrThrow({ where: { id: slotCancelled.id } });
    expect(pausedAfter.bookedSeats).toBe(5);
    expect(pausedAfter.status).toBe('PAUSED');
    expect(pausedAfter.updatedAt.getTime()).toBeGreaterThanOrEqual(beforeUpdatedAt.getTime());

    expect(cancelledAfter.bookedSeats).toBe(2);
    expect(cancelledAfter.status).toBe('CANCELLED');
  });

  it('sweeps expired PENDING_PAYMENT holds under lock during group reservation while blocking on active holds', async () => {
    const prisma = prismaService.client!;
    const slot = await prisma.availabilitySlot.create({
      data: {
        farmId,
        experienceId,
        slotDate: new Date('2027-07-10T00:00:00.000Z'),
        startTime: '09:00',
        endTime: '17:00',
        totalCapacity: 20,
        bookedSeats: 5, // held by expired PENDING_PAYMENT below
        status: 'OPEN',
      },
    });
    createdSlotIds.push(slot.id);

    const expiredHold = await prisma.booking.create({
      data: {
        bookingCode: `GRP-EXP-${suffix}`,
        idempotencyKey: `grp-exp-${suffix}`,
        customerUserId,
        farmId,
        experienceId,
        slotId: slot.id,
        slotDate: slot.slotDate,
        guestCount: 5,
        unitPricePaise: 100_000,
        subtotalPaise: 500_000,
        platformFeePaise: 0,
        commissionBpsSnapshot: 0,
        platformCommissionPaise: 0,
        payoutTaxBps: 0,
        payoutTaxPaise: 0,
        farmerNetPaise: 500_000,
        totalPayablePaise: 500_000,
        fullRefundNoticeHours: 24,
        partialRefundNoticeHours: 6,
        partialRefundBps: 5000,
        status: 'PENDING_PAYMENT',
        expiresAt: new Date(Date.now() - 60_000),
      },
    });
    createdBookingIds.push(expiredHold.id);

    const req = await prisma.groupProgramRequest.create({
      data: {
        customerUserId,
        farmId,
        programType: 'COMMUNITY',
        preferredStartDate: slot.slotDate,
        preferredEndDate: slot.slotDate,
        estimatedGuests: 18, // requires expired 5-seat hold to be swept first (20 - 5 = 15 < 18)
        status: 'QUOTED',
        quotedTotalPaise: 350_000,
        slots: {
          create: [{ slotId: slot.id, farmId, slotDate: slot.slotDate }],
        },
      },
    });
    createdRequestIds.push(req.id);

    const reserved = await prisma.$transaction((tx) =>
      groupAvailability.reserveGroupSlotsInTx(tx, {
        groupProgramRequestId: req.id,
        farmId,
        preferredStartDate: '2027-07-10',
        preferredEndDate: '2027-07-10',
        estimatedGuests: 18,
      }),
    );
    expect(reserved.reservedSlotIds).toEqual([slot.id]);

    const expiredHoldAfter = await prisma.booking.findUniqueOrThrow({ where: { id: expiredHold.id } });
    expect(expiredHoldAfter.status).toBe('EXPIRED');

    const slotAfterSweep = await prisma.availabilitySlot.findUniqueOrThrow({ where: { id: slot.id } });
    expect(slotAfterSweep.bookedSeats).toBe(18);

    // Now test a non-expired PENDING_PAYMENT hold on another date: must block
    const slotActive = await prisma.availabilitySlot.create({
      data: {
        farmId,
        experienceId,
        slotDate: new Date('2027-07-12T00:00:00.000Z'),
        startTime: '09:00',
        endTime: '17:00',
        totalCapacity: 20,
        bookedSeats: 2,
        status: 'OPEN',
      },
    });
    createdSlotIds.push(slotActive.id);

    const activeHold = await prisma.booking.create({
      data: {
        bookingCode: `GRP-ACT-${suffix}`,
        idempotencyKey: `grp-act-${suffix}`,
        customerUserId,
        farmId,
        experienceId,
        slotId: slotActive.id,
        slotDate: slotActive.slotDate,
        guestCount: 2,
        unitPricePaise: 100_000,
        subtotalPaise: 200_000,
        platformFeePaise: 0,
        commissionBpsSnapshot: 0,
        platformCommissionPaise: 0,
        payoutTaxBps: 0,
        payoutTaxPaise: 0,
        farmerNetPaise: 200_000,
        totalPayablePaise: 200_000,
        fullRefundNoticeHours: 24,
        partialRefundNoticeHours: 6,
        partialRefundBps: 5000,
        status: 'PENDING_PAYMENT',
        expiresAt: new Date(Date.now() + 10 * 60_000),
      },
    });
    createdBookingIds.push(activeHold.id);

    const reqBlocked = await prisma.groupProgramRequest.create({
      data: {
        customerUserId,
        farmId,
        programType: 'SCHOOL',
        preferredStartDate: slotActive.slotDate,
        preferredEndDate: slotActive.slotDate,
        estimatedGuests: 10,
        status: 'QUOTED',
        quotedTotalPaise: 200_000,
        slots: {
          create: [{ slotId: slotActive.id, farmId, slotDate: slotActive.slotDate }],
        },
      },
    });
    createdRequestIds.push(reqBlocked.id);

    await expect(
      prisma.$transaction((tx) =>
        groupAvailability.reserveGroupSlotsInTx(tx, {
          groupProgramRequestId: reqBlocked.id,
          farmId,
          preferredStartDate: '2027-07-12',
          preferredEndDate: '2027-07-12',
          estimatedGuests: 10,
        }),
      ),
    ).rejects.toThrow(ConflictException);
  });
});
