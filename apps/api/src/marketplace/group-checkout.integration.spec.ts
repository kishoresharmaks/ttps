import crypto from 'node:crypto';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { todayInIndia } from '@ttps/shared';
import { AppModule } from '../app.module';
import { hashPassword } from '../auth/crypto';
import { GoogleTokenVerifier } from '../auth/google-token.verifier';
import { PrismaService } from '../prisma/prisma.service';
import { BookingExpiryService } from './booking-expiry.service';
import { PaymentGatewayRegistry } from './payment-gateway';

const databaseUrl = process.env['DATABASE_URL'];
const describeDb = databaseUrl ? describe : describe.skip;

describeDb('Phase 10B-2A Group Quotation Checkout Foundation (PostgreSQL)', () => {
  let app: INestApplication;
  let prismaService: PrismaService;
  let bookingExpiryService: BookingExpiryService;
  let gatewayRegistry: PaymentGatewayRegistry;

  const suffix = crypto.randomBytes(4).toString('hex');
  const createdUserIds: string[] = [];
  const createdRequestIds: string[] = [];
  const createdSlotIds: string[] = [];
  const createdWebhookEventIds: string[] = [];
  let districtId = '';
  let farmerUserId = '';
  let customerUserId = '';
  let otherCustomerUserId = '';
  let customerToken = '';
  let otherCustomerToken = '';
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

    app = moduleRef.createNestApplication({ rawBody: true });
    await app.init();

    prismaService = moduleRef.get(PrismaService);
    bookingExpiryService = moduleRef.get(BookingExpiryService);
    gatewayRegistry = moduleRef.get(PaymentGatewayRegistry);
    const prisma = prismaService.client!;
    const server = app.getHttpServer();

    const [customerRole, farmerRole] = await Promise.all([
      prisma.role.findUniqueOrThrow({ where: { code: 'CUSTOMER' } }),
      prisma.role.findUniqueOrThrow({ where: { code: 'FARMER' } }),
    ]);

    const district = await prisma.district.create({
      data: {
        code: `chk-dist-${suffix}`,
        nameEn: `Checkout District ${suffix}`,
        nameTa: `சோதனை மாவட்டம் ${suffix}`,
        state: 'LIVE',
      },
    });
    districtId = district.id;

    const passwordHash = await hashPassword('CustPass!123');
    const [farmer, customer, otherCustomer] = await Promise.all([
      prisma.user.create({
        data: {
          email: `chk-farmer-${suffix}@ttps.local`,
          fullName: 'Checkout Farmer',
          passwordHash,
          emailVerifiedAt: new Date(),
          status: 'ACTIVE',
        },
      }),
      prisma.user.create({
        data: {
          email: `chk-cust-${suffix}@ttps.local`,
          fullName: 'Checkout Customer',
          passwordHash,
          emailVerifiedAt: new Date(),
          status: 'ACTIVE',
        },
      }),
      prisma.user.create({
        data: {
          email: `chk-other-${suffix}@ttps.local`,
          fullName: 'Other Customer',
          passwordHash,
          emailVerifiedAt: new Date(),
          status: 'ACTIVE',
        },
      }),
    ]);

    farmerUserId = farmer.id;
    customerUserId = customer.id;
    otherCustomerUserId = otherCustomer.id;
    createdUserIds.push(farmerUserId, customerUserId, otherCustomerUserId);

    await prisma.userRole.createMany({
      data: [
        { userId: farmerUserId, roleId: farmerRole.id },
        { userId: customerUserId, roleId: customerRole.id },
        { userId: otherCustomerUserId, roleId: customerRole.id },
      ],
    });

    const [login1, login2] = await Promise.all([
      request(server)
        .post('/auth/login')
        .send({ identifier: `chk-cust-${suffix}@ttps.local`, password: 'CustPass!123' })
        .expect(200),
      request(server)
        .post('/auth/login')
        .send({ identifier: `chk-other-${suffix}@ttps.local`, password: 'CustPass!123' })
        .expect(200),
    ]);
    customerToken = login1.body.accessToken as string;
    otherCustomerToken = login2.body.accessToken as string;

    const farm = await prisma.farm.create({
      data: {
        farmerUserId,
        districtId,
        name: `Checkout Farm ${suffix}`,
        slug: `checkout-farm-${suffix}`,
        city: 'Pollachi',
        address: '42 Farm Road',
        description: 'Group checkout test farm',
        status: 'PUBLISHED',
      },
    });
    farmId = farm.id;

    const experience = await prisma.experience.create({
      data: {
        farmId,
        titleEn: '2-Day School Agri Camp',
        descriptionEn: 'Multi-day farm immersion',
        pricePerPersonPaise: 100_000,
        minGuests: 5,
        maxGuests: 50,
        durationMinutes: 480,
        isActive: true,
      },
    });
    experienceId = experience.id;

    // Configure non-zero partnerCommercialOverride to prove all-inclusive group quote adds NO second fee
    await prisma.partnerCommercialOverride.create({
      data: {
        partnerUserId: farmerUserId,
        commissionBps: 1000,
        platformFeePaise: 5000,
      },
    });
  });

  afterAll(async () => {
    const prisma = prismaService?.client;
    if (prisma) {
      if (farmerUserId) {
        await prisma.partnerCommercialOverride.deleteMany({ where: { partnerUserId: farmerUserId } });
      }

      if (createdWebhookEventIds.length > 0) {
        await prisma.paymentWebhookEvent.deleteMany({
          where: { eventId: { in: createdWebhookEventIds } },
        });
      }

      const bookingIds = (
        await prisma.booking.findMany({
          where: { farmId },
          select: { id: true },
        })
      ).map((b) => b.id);

      if (bookingIds.length > 0) {
        await prisma.partnerEarning.deleteMany({ where: { bookingId: { in: bookingIds } } });
        await prisma.refund.deleteMany({ where: { bookingId: { in: bookingIds } } });
        await prisma.qrVisitPass.deleteMany({ where: { bookingId: { in: bookingIds } } });
        await prisma.payment.deleteMany({ where: { bookingId: { in: bookingIds } } });
        await prisma.auditLog.deleteMany({ where: { targetId: { in: bookingIds } } });
        await prisma.booking.deleteMany({ where: { id: { in: bookingIds } } });
      }
      if (createdRequestIds.length > 0) {
        await prisma.groupProgramRequest.deleteMany({ where: { id: { in: createdRequestIds } } });
      }
      if (createdSlotIds.length > 0) {
        await prisma.availabilitySlot.deleteMany({ where: { id: { in: createdSlotIds } } });
      }
      if (experienceId) {
        await prisma.experience.deleteMany({ where: { id: experienceId } });
      }
      if (farmId) {
        await prisma.farm.deleteMany({ where: { id: farmId } });
      }
      if (createdUserIds.length > 0) {
        await prisma.session.deleteMany({ where: { userId: { in: createdUserIds } } });
        await prisma.auditLog.deleteMany({ where: { actorUserId: { in: createdUserIds } } });
        await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } });
      }
      if (districtId) {
        await prisma.district.deleteMany({ where: { id: districtId } });
      }
    }
    if (app) {
      await app.close();
    }
  });

  it('completes accepted multi-day checkout with all-inclusive pricing, idempotency, concurrency safety, pending reuse, and expired hold retry', async () => {
    const prisma = prismaService.client!;
    const server = app.getHttpServer();

    const slotDay1 = await prisma.availabilitySlot.create({
      data: {
        farmId,
        experienceId,
        slotDate: new Date('2027-08-10T00:00:00.000Z'),
        startTime: '09:00',
        endTime: '17:00',
        totalCapacity: 30,
        bookedSeats: 0,
        status: 'OPEN',
      },
    });
    const slotDay2 = await prisma.availabilitySlot.create({
      data: {
        farmId,
        experienceId,
        slotDate: new Date('2027-08-11T00:00:00.000Z'),
        startTime: '09:00',
        endTime: '17:00',
        totalCapacity: 30,
        bookedSeats: 0,
        status: 'OPEN',
      },
    });
    createdSlotIds.push(slotDay1.id, slotDay2.id);

    const groupReq = await prisma.groupProgramRequest.create({
      data: {
        customerUserId,
        farmId,
        programType: 'SCHOOL',
        preferredStartDate: slotDay1.slotDate,
        preferredEndDate: slotDay2.slotDate,
        estimatedGuests: 25,
        status: 'ACCEPTED',
        quotedTotalPaise: 2_500_000,
        quoteExpiresAt: new Date(Date.now() + 72 * 3_600_000),
        slots: {
          create: [
            { slotId: slotDay1.id, farmId, slotDate: slotDay1.slotDate },
            { slotId: slotDay2.id, farmId, slotDate: slotDay2.slotDate },
          ],
        },
      },
    });
    createdRequestIds.push(groupReq.id);

    // 1. Non-owner customer is rejected (403)
    await request(server)
      .post(`/customer/group-program-requests/${groupReq.id}/checkout`)
      .set('Authorization', `Bearer ${otherCustomerToken}`)
      .send({ idempotencyKey: `nonowner-${suffix}`, provider: 'SANDBOX' })
      .expect(403);

    // 2. Concurrent checkout attempts with distinct keys: only 1 booking created, 2nd reuses active pending hold
    const [res1, res2] = await Promise.all([
      request(server)
        .post(`/customer/group-program-requests/${groupReq.id}/checkout`)
        .set('Authorization', `Bearer ${customerToken}`)
        .send({ idempotencyKey: `chk-conc-a-${suffix}`, provider: 'SANDBOX' }),
      request(server)
        .post(`/customer/group-program-requests/${groupReq.id}/checkout`)
        .set('Authorization', `Bearer ${customerToken}`)
        .send({ idempotencyKey: `chk-conc-b-${suffix}`, provider: 'SANDBOX' }),
    ]);

    expect(res1.status).toBe(201);
    expect(res2.status).toBe(201);
    expect(res1.body.booking.id).toBe(res2.body.booking.id);

    const createdBookingId = res1.body.booking.id as string;
    expect(res1.body.booking.bookingType).toBe('GROUP_QUOTED');
    expect(res1.body.booking.groupProgramRequestId).toBe(groupReq.id);
    expect(res1.body.booking.status).toBe('PENDING_PAYMENT');
    expect(res1.body.booking.totalPayablePaise).toBe(2_500_000);
    expect(res1.body.booking.platformFeePaise).toBe(0);
    expect(res1.body.booking.platformCommissionPaise).toBe(250_000);
    expect(res1.body.booking.farmerNetPaise).toBe(
      2_500_000 - res1.body.booking.platformCommissionPaise - res1.body.booking.payoutTaxPaise,
    );
    expect(res1.body.payment.amountPaise).toBe(2_500_000);
    expect(res1.body.payment.status).toBe('CREATED');

    // Request must remain ACCEPTED (not prematurely CONVERTED)
    const reqAfterCheckout = await prisma.groupProgramRequest.findUniqueOrThrow({ where: { id: groupReq.id } });
    expect(reqAfterCheckout.status).toBe('ACCEPTED');
    expect(reqAfterCheckout.convertedBookingId).toBeNull();

    // Both Day 1 and Day 2 slots must have 25 bookedSeats (reserved exactly once)
    const slotsAfter = await prisma.availabilitySlot.findMany({
      where: { id: { in: [slotDay1.id, slotDay2.id] } },
      orderBy: { slotDate: 'asc' },
    });
    expect(slotsAfter.map((s) => s.bookedSeats)).toEqual([25, 25]);

    // 3. Repeated idempotent checkout with same key returns idempotentReplay: true
    const winningKey =
      res1.body.idempotentReplay === false ? `chk-conc-a-${suffix}` : `chk-conc-b-${suffix}`;
    const replayRes = await request(server)
      .post(`/customer/group-program-requests/${groupReq.id}/checkout`)
      .set('Authorization', `Bearer ${customerToken}`)
      .send({ idempotencyKey: winningKey, provider: 'SANDBOX' })
      .expect(201);
    expect(replayRes.body.idempotentReplay).toBe(true);
    expect(replayRes.body.booking.id).toBe(createdBookingId);

    // 4. Different key while active pending hold exists reuses active pending checkout
    const reuseRes = await request(server)
      .post(`/customer/group-program-requests/${groupReq.id}/checkout`)
      .set('Authorization', `Bearer ${customerToken}`)
      .send({ idempotencyKey: `chk-reuse-${suffix}`, provider: 'SANDBOX' })
      .expect(201);
    expect(reuseRes.body.reusedPendingCheckout).toBe(true);
    expect(reuseRes.body.booking.id).toBe(createdBookingId);

    // 5. Expire the unpaid hold and verify BookingExpiryService releases BOTH Day 1 & Day 2, allowing retry!
    await prisma.booking.update({
      where: { id: createdBookingId },
      data: { expiresAt: new Date(Date.now() - 60_000) },
    });
    const swept = await bookingExpiryService.runExpiry({ bookingId: createdBookingId }, prisma);
    expect(swept).toBe(1);

    const slotsAfterExpiry = await prisma.availabilitySlot.findMany({
      where: { id: { in: [slotDay1.id, slotDay2.id] } },
      orderBy: { slotDate: 'asc' },
    });
    expect(slotsAfterExpiry.map((s) => s.bookedSeats)).toEqual([0, 0]);

    // Retry checkout with a new idempotencyKey succeeds
    const retryRes = await request(server)
      .post(`/customer/group-program-requests/${groupReq.id}/checkout`)
      .set('Authorization', `Bearer ${customerToken}`)
      .send({ idempotencyKey: `chk-retry-${suffix}`, provider: 'SANDBOX' })
      .expect(201);
    expect(retryRes.body.idempotentReplay).toBe(false);
    expect(retryRes.body.booking.id).not.toBe(createdBookingId);
    expect(retryRes.body.booking.status).toBe('PENDING_PAYMENT');
  });

  it('rejects non-accepted, expired-quote, missing-date, unavailable-slot, multi-day capacity failure (with rollback), and already-confirmed requests', async () => {
    const prisma = prismaService.client!;
    const server = app.getHttpServer();

    const slot1 = await prisma.availabilitySlot.create({
      data: {
        farmId,
        experienceId,
        slotDate: new Date('2027-09-01T00:00:00.000Z'),
        startTime: '09:00',
        endTime: '17:00',
        totalCapacity: 30,
        bookedSeats: 0,
        status: 'OPEN',
      },
    });
    const slot2LowCap = await prisma.availabilitySlot.create({
      data: {
        farmId,
        experienceId,
        slotDate: new Date('2027-09-02T00:00:00.000Z'),
        startTime: '09:00',
        endTime: '17:00',
        totalCapacity: 30,
        bookedSeats: 20, // only 10 left
        status: 'OPEN',
      },
    });
    const slotPaused = await prisma.availabilitySlot.create({
      data: {
        farmId,
        experienceId,
        slotDate: new Date('2027-09-05T00:00:00.000Z'),
        startTime: '09:00',
        endTime: '17:00',
        totalCapacity: 30,
        bookedSeats: 0,
        status: 'PAUSED',
      },
    });
    createdSlotIds.push(slot1.id, slot2LowCap.id, slotPaused.id);

    // 1. Non-accepted (QUOTED)
    const quotedReq = await prisma.groupProgramRequest.create({
      data: {
        customerUserId,
        farmId,
        programType: 'CORPORATE',
        preferredStartDate: slot1.slotDate,
        preferredEndDate: slot1.slotDate,
        estimatedGuests: 10,
        status: 'QUOTED',
        quotedTotalPaise: 100_000,
        quoteExpiresAt: new Date(Date.now() + 3_600_000),
      },
    });
    createdRequestIds.push(quotedReq.id);
    await request(server)
      .post(`/customer/group-program-requests/${quotedReq.id}/checkout`)
      .set('Authorization', `Bearer ${customerToken}`)
      .send({ idempotencyKey: `nonacc-${suffix}`, provider: 'SANDBOX' })
      .expect(409);

    // 2. Expired quotation
    const expiredQuoteReq = await prisma.groupProgramRequest.create({
      data: {
        customerUserId,
        farmId,
        programType: 'CORPORATE',
        preferredStartDate: slot1.slotDate,
        preferredEndDate: slot1.slotDate,
        estimatedGuests: 10,
        status: 'ACCEPTED',
        quotedTotalPaise: 100_000,
        quoteExpiresAt: new Date(Date.now() - 60_000),
      },
    });
    createdRequestIds.push(expiredQuoteReq.id);
    await request(server)
      .post(`/customer/group-program-requests/${expiredQuoteReq.id}/checkout`)
      .set('Authorization', `Bearer ${customerToken}`)
      .send({ idempotencyKey: `expq-${suffix}`, provider: 'SANDBOX' })
      .expect(409);

    // 3. Missing date coverage (2-day range with only 1 day slot)
    const missingDateReq = await prisma.groupProgramRequest.create({
      data: {
        customerUserId,
        farmId,
        programType: 'COMMUNITY',
        preferredStartDate: slot1.slotDate,
        preferredEndDate: slot2LowCap.slotDate,
        estimatedGuests: 10,
        status: 'ACCEPTED',
        quotedTotalPaise: 200_000,
        quoteExpiresAt: new Date(Date.now() + 3_600_000),
        slots: { create: [{ slotId: slot1.id, farmId, slotDate: slot1.slotDate }] },
      },
    });
    createdRequestIds.push(missingDateReq.id);
    await request(server)
      .post(`/customer/group-program-requests/${missingDateReq.id}/checkout`)
      .set('Authorization', `Bearer ${customerToken}`)
      .send({ idempotencyKey: `missd-${suffix}`, provider: 'SANDBOX' })
      .expect(400);

    // 4. Multi-day capacity failure (Day 2 has only 10 seats, need 15) -> complete rollback on Day 1
    const capFailReq = await prisma.groupProgramRequest.create({
      data: {
        customerUserId,
        farmId,
        programType: 'COMMUNITY',
        preferredStartDate: slot1.slotDate,
        preferredEndDate: slot2LowCap.slotDate,
        estimatedGuests: 15,
        status: 'ACCEPTED',
        quotedTotalPaise: 300_000,
        quoteExpiresAt: new Date(Date.now() + 3_600_000),
        slots: {
          create: [
            { slotId: slot1.id, farmId, slotDate: slot1.slotDate },
            { slotId: slot2LowCap.id, farmId, slotDate: slot2LowCap.slotDate },
          ],
        },
      },
    });
    createdRequestIds.push(capFailReq.id);
    await request(server)
      .post(`/customer/group-program-requests/${capFailReq.id}/checkout`)
      .set('Authorization', `Bearer ${customerToken}`)
      .send({ idempotencyKey: `capf-${suffix}`, provider: 'SANDBOX' })
      .expect(409);

    const slot1AfterRollback = await prisma.availabilitySlot.findUniqueOrThrow({ where: { id: slot1.id } });
    expect(slot1AfterRollback.bookedSeats).toBe(0);

    // 5. Unavailable PAUSED slot
    const pausedReq = await prisma.groupProgramRequest.create({
      data: {
        customerUserId,
        farmId,
        programType: 'SCHOOL',
        preferredStartDate: slotPaused.slotDate,
        preferredEndDate: slotPaused.slotDate,
        estimatedGuests: 10,
        status: 'ACCEPTED',
        quotedTotalPaise: 150_000,
        quoteExpiresAt: new Date(Date.now() + 3_600_000),
        slots: { create: [{ slotId: slotPaused.id, farmId, slotDate: slotPaused.slotDate }] },
      },
    });
    createdRequestIds.push(pausedReq.id);
    await request(server)
      .post(`/customer/group-program-requests/${pausedReq.id}/checkout`)
      .set('Authorization', `Bearer ${customerToken}`)
      .send({ idempotencyKey: `paus-${suffix}`, provider: 'SANDBOX' })
      .expect(409);

    // 6. Prevention of multiple active bookings when request already has a CONFIRMED booking
    const confirmedReq = await prisma.groupProgramRequest.create({
      data: {
        customerUserId,
        farmId,
        programType: 'SCHOOL',
        preferredStartDate: slot1.slotDate,
        preferredEndDate: slot1.slotDate,
        estimatedGuests: 10,
        status: 'ACCEPTED',
        quotedTotalPaise: 150_000,
        quoteExpiresAt: new Date(Date.now() + 3_600_000),
        slots: { create: [{ slotId: slot1.id, farmId, slotDate: slot1.slotDate }] },
      },
    });
    createdRequestIds.push(confirmedReq.id);
    await prisma.booking.create({
      data: {
        bookingCode: `TTPS-CONF-${suffix}`,
        idempotencyKey: `conf-pre-${suffix}`,
        customerUserId,
        farmId,
        experienceId,
        slotId: slot1.id,
        slotDate: slot1.slotDate,
        guestCount: 10,
        unitPricePaise: 15_000,
        subtotalPaise: 150_000,
        platformFeePaise: 0,
        commissionBpsSnapshot: 0,
        platformCommissionPaise: 0,
        payoutTaxBps: 0,
        payoutTaxPaise: 0,
        farmerNetPaise: 150_000,
        totalPayablePaise: 150_000,
        status: 'CONFIRMED',
        bookingType: 'GROUP_QUOTED',
        groupProgramRequestId: confirmedReq.id,
      },
    });
    await request(server)
      .post(`/customer/group-program-requests/${confirmedReq.id}/checkout`)
      .set('Authorization', `Bearer ${customerToken}`)
      .send({ idempotencyKey: `dupconf-${suffix}`, provider: 'SANDBOX' })
      .expect(409);
  });

  it('H-3: blocks standard bookings across Day 1..N of an active group reservation and allows outside/released dates', async () => {
    const prisma = prismaService.client!;
    const server = app.getHttpServer();

    const [d1, d2, d3, d4] = await Promise.all([
      prisma.availabilitySlot.create({
        data: {
          farmId,
          experienceId,
          slotDate: new Date('2027-10-01T00:00:00.000Z'),
          startTime: '09:00',
          endTime: '17:00',
          totalCapacity: 30,
          bookedSeats: 0,
          status: 'OPEN',
        },
      }),
      prisma.availabilitySlot.create({
        data: {
          farmId,
          experienceId,
          slotDate: new Date('2027-10-02T00:00:00.000Z'),
          startTime: '09:00',
          endTime: '17:00',
          totalCapacity: 30,
          bookedSeats: 0,
          status: 'OPEN',
        },
      }),
      prisma.availabilitySlot.create({
        data: {
          farmId,
          experienceId,
          slotDate: new Date('2027-10-03T00:00:00.000Z'),
          startTime: '09:00',
          endTime: '17:00',
          totalCapacity: 30,
          bookedSeats: 0,
          status: 'OPEN',
        },
      }),
      prisma.availabilitySlot.create({
        data: {
          farmId,
          experienceId,
          slotDate: new Date('2027-10-04T00:00:00.000Z'),
          startTime: '09:00',
          endTime: '17:00',
          totalCapacity: 30,
          bookedSeats: 0,
          status: 'OPEN',
        },
      }),
    ]);
    createdSlotIds.push(d1.id, d2.id, d3.id, d4.id);

    const groupReq = await prisma.groupProgramRequest.create({
      data: {
        customerUserId,
        farmId,
        programType: 'SCHOOL',
        preferredStartDate: d1.slotDate,
        preferredEndDate: d3.slotDate,
        estimatedGuests: 10, // Partial capacity (20 seats still open on each slot)
        status: 'ACCEPTED',
        quotedTotalPaise: 1_200_000,
        quoteExpiresAt: new Date(Date.now() + 72 * 3_600_000),
        slots: {
          create: [
            { slotId: d1.id, farmId, slotDate: d1.slotDate },
            { slotId: d2.id, farmId, slotDate: d2.slotDate },
            { slotId: d3.id, farmId, slotDate: d3.slotDate },
          ],
        },
      },
    });
    createdRequestIds.push(groupReq.id);

    const chk = await request(server)
      .post(`/customer/group-program-requests/${groupReq.id}/checkout`)
      .set('Authorization', `Bearer ${customerToken}`)
      .send({ idempotencyKey: `h3-grp-${suffix}`, provider: 'SANDBOX' })
      .expect(201);
    const groupBookingId = chk.body.booking.id as string;

    // Standard booking blocked on Day 1, Day 2, and Day 3
    for (const [label, slotId] of [
      ['d1', d1.id],
      ['d2', d2.id],
      ['d3', d3.id],
    ] as const) {
      const blocked = await request(server)
        .post('/customer/bookings')
        .set('Authorization', `Bearer ${otherCustomerToken}`)
        .send({
          farmId,
          experienceId,
          slotId,
          guestCount: 5,
          idempotencyKey: `h3-std-${label}-${suffix}`,
          provider: 'SANDBOX',
        });
      expect(blocked.status).toBe(409);
      expect(blocked.body.code).toBe('FARM_DATE_ALREADY_BOOKED');
    }

    // Standard booking outside range (Day 4) succeeds
    await request(server)
      .post('/customer/bookings')
      .set('Authorization', `Bearer ${otherCustomerToken}`)
      .send({
        farmId,
        experienceId,
        slotId: d4.id,
        guestCount: 5,
        idempotencyKey: `h3-std-d4-${suffix}`,
        provider: 'SANDBOX',
      })
      .expect(201);

    // Cancel group booking -> Day 2 becomes bookable for standard customers
    await request(server)
      .post(`/customer/bookings/${groupBookingId}/cancel`)
      .set('Authorization', `Bearer ${customerToken}`)
      .send({ reason: 'Testing multi-day release' })
      .expect(200);

    await request(server)
      .post('/customer/bookings')
      .set('Authorization', `Bearer ${otherCustomerToken}`)
      .send({
        farmId,
        experienceId,
        slotId: d2.id,
        guestCount: 5,
        idempotencyKey: `h3-std-d2-after-${suffix}`,
        provider: 'SANDBOX',
      })
      .expect(201);
  });

  it('Part B: integrates Razorpay order, verification, settlement -> CONVERTED + QR pass, webhook idempotency, failure release, and late-capture refund', async () => {
    const prisma = prismaService.client!;
    const server = app.getHttpServer();

    const prevKeyId = process.env['RAZORPAY_KEY_ID'];
    const prevKeySecret = process.env['RAZORPAY_KEY_SECRET'];
    const prevWebhookSecret = process.env['RAZORPAY_WEBHOOK_SECRET'];
    process.env['RAZORPAY_KEY_ID'] = 'rzp_test_group_key';
    process.env['RAZORPAY_KEY_SECRET'] = 'rzp_test_group_secret_12345';
    process.env['RAZORPAY_WEBHOOK_SECRET'] = 'rzp_test_group_wh_secret_12345';

    const createOrderSpy = vi
      .spyOn(gatewayRegistry, 'createOrder')
      .mockImplementation(async (_provider, input) => {
        const orderId = `order_rzp_grp_${crypto.randomBytes(4).toString('hex')}`;
        return {
          providerOrderId: orderId,
          checkoutPayload: {
            mode: 'RAZORPAY',
            keyId: process.env['RAZORPAY_KEY_ID'],
            orderId,
            amountPaise: input.amountPaise,
            currency: input.currency,
          },
        };
      });

    const fetchPaymentSpy = vi
      .spyOn(gatewayRegistry, 'fetchRazorpayPayment')
      .mockImplementation(async (paymentId) => ({
        id: paymentId,
        order_id: 'PLACEHOLDER',
        amount: 0,
        currency: 'INR',
        status: 'captured',
      }));

    try {
      const [s1, s2] = await Promise.all([
        prisma.availabilitySlot.create({
          data: {
            farmId,
            experienceId,
            slotDate: new Date('2027-11-01T00:00:00.000Z'),
            startTime: '09:00',
            endTime: '17:00',
            totalCapacity: 30,
            bookedSeats: 0,
            status: 'OPEN',
          },
        }),
        prisma.availabilitySlot.create({
          data: {
            farmId,
            experienceId,
            slotDate: new Date('2027-11-02T00:00:00.000Z'),
            startTime: '09:00',
            endTime: '17:00',
            totalCapacity: 30,
            bookedSeats: 0,
            status: 'OPEN',
          },
        }),
      ]);
      createdSlotIds.push(s1.id, s2.id);

      const reqSuccess = await prisma.groupProgramRequest.create({
        data: {
          customerUserId,
          farmId,
          programType: 'CORPORATE',
          preferredStartDate: s1.slotDate,
          preferredEndDate: s2.slotDate,
          estimatedGuests: 25,
          status: 'ACCEPTED',
          quotedTotalPaise: 2_500_000,
          quoteExpiresAt: new Date(Date.now() + 72 * 3_600_000),
          slots: {
            create: [
              { slotId: s1.id, farmId, slotDate: s1.slotDate },
              { slotId: s2.id, farmId, slotDate: s2.slotDate },
            ],
          },
        },
      });
      createdRequestIds.push(reqSuccess.id);

      const chkRes = await request(server)
        .post(`/customer/group-program-requests/${reqSuccess.id}/checkout`)
        .set('Authorization', `Bearer ${customerToken}`)
        .send({ idempotencyKey: `rzp-grp-ok-${suffix}`, provider: 'RAZORPAY' })
        .expect(201);

      const bookingId = chkRes.body.booking.id as string;
      const orderId = chkRes.body.payment.providerOrderId as string;
      expect(chkRes.body.payment.provider).toBe('RAZORPAY');
      expect(chkRes.body.payment.amountPaise).toBe(2_500_000);
      expect(chkRes.body.checkout.orderId).toBe(orderId);

      // Wrong order ID -> 400
      await request(server)
        .post(`/customer/bookings/${bookingId}/razorpay/verify`)
        .set('Authorization', `Bearer ${customerToken}`)
        .send({
          razorpayOrderId: 'order_wrong_123',
          razorpayPaymentId: 'pay_wrong_123',
          razorpaySignature: 'bad_sig',
        })
        .expect(400);

      // Invalid signature -> 403
      await request(server)
        .post(`/customer/bookings/${bookingId}/razorpay/verify`)
        .set('Authorization', `Bearer ${customerToken}`)
        .send({
          razorpayOrderId: orderId,
          razorpayPaymentId: 'pay_bad_sig_123',
          razorpaySignature: '0'.repeat(64),
        })
        .expect(403);

      const rzpPayId = `pay_rzp_ok_${suffix}`;
      const validSig = crypto
        .createHmac('sha256', process.env['RAZORPAY_KEY_SECRET']!)
        .update(`${orderId}|${rzpPayId}`)
        .digest('hex');

      // Wrong amount from Razorpay fetch -> 409
      fetchPaymentSpy.mockResolvedValueOnce({
        id: rzpPayId,
        order_id: orderId,
        amount: 100,
        currency: 'INR',
        status: 'captured',
      });
      await request(server)
        .post(`/customer/bookings/${bookingId}/razorpay/verify`)
        .set('Authorization', `Bearer ${customerToken}`)
        .send({
          razorpayOrderId: orderId,
          razorpayPaymentId: rzpPayId,
          razorpaySignature: validSig,
        })
        .expect(409);

      // Valid verification -> CONFIRMED + CONVERTED + QR pass + retained multi-day slots
      fetchPaymentSpy.mockResolvedValueOnce({
        id: rzpPayId,
        order_id: orderId,
        amount: 2_500_000,
        currency: 'INR',
        status: 'captured',
      });
      const verifyRes = await request(server)
        .post(`/customer/bookings/${bookingId}/razorpay/verify`)
        .set('Authorization', `Bearer ${customerToken}`)
        .send({
          razorpayOrderId: orderId,
          razorpayPaymentId: rzpPayId,
          razorpaySignature: validSig,
        })
        .expect(200);

      expect(verifyRes.body.booking.status).toBe('CONFIRMED');
      expect(verifyRes.body.payment.status).toBe('CAPTURED');
      expect(verifyRes.body.qrPass.status).toBe('ISSUED');

      const convertedReq = await prisma.groupProgramRequest.findUniqueOrThrow({ where: { id: reqSuccess.id } });
      expect(convertedReq.status).toBe('CONVERTED');
      expect(convertedReq.convertedBookingId).toBe(bookingId);

      // Duplicate verification + duplicate captured webhook -> idempotent, 1 QR pass only
      const dupVerify = await request(server)
        .post(`/customer/bookings/${bookingId}/razorpay/verify`)
        .set('Authorization', `Bearer ${customerToken}`)
        .send({
          razorpayOrderId: orderId,
          razorpayPaymentId: rzpPayId,
          razorpaySignature: validSig,
        })
        .expect(200);
      expect(dupVerify.body.alreadySettled).toBe(true);

      const whCapturedId = `evt_cap_${suffix}`;
      createdWebhookEventIds.push(whCapturedId);
      const whCapturedBody = JSON.stringify({
        event: 'payment.captured',
        payload: {
          payment: {
            entity: {
              id: rzpPayId,
              order_id: orderId,
              status: 'captured',
              amount: 2_500_000,
              currency: 'INR',
            },
          },
        },
      });
      const whCapturedSig = crypto
        .createHmac('sha256', process.env['RAZORPAY_WEBHOOK_SECRET']!)
        .update(whCapturedBody)
        .digest('hex');

      await request(server)
        .post('/public/webhooks/payments/razorpay')
        .set('Content-Type', 'application/json')
        .set('x-razorpay-event-id', whCapturedId)
        .set('x-razorpay-signature', whCapturedSig)
        .send(whCapturedBody)
        .expect(200);

      expect(await prisma.qrVisitPass.count({ where: { bookingId } })).toBe(1);

      // F-2a: Out-of-order payment.failed webhook arriving AFTER payment.captured must NOT downgrade or release slots
      const whOutOfOrderId = `evt_ooo_fail_${suffix}`;
      createdWebhookEventIds.push(whOutOfOrderId);
      const whOutOfOrderBody = JSON.stringify({
        event: 'payment.failed',
        payload: {
          payment: {
            entity: {
              id: rzpPayId,
              order_id: orderId,
              status: 'failed',
              amount: 2_500_000,
              currency: 'INR',
            },
          },
        },
      });
      const whOutOfOrderSig = crypto
        .createHmac('sha256', process.env['RAZORPAY_WEBHOOK_SECRET']!)
        .update(whOutOfOrderBody)
        .digest('hex');

      await request(server)
        .post('/public/webhooks/payments/razorpay')
        .set('Content-Type', 'application/json')
        .set('x-razorpay-event-id', whOutOfOrderId)
        .set('x-razorpay-signature', whOutOfOrderSig)
        .send(whOutOfOrderBody)
        .expect(200);

      const bookingAfterOoo = await prisma.booking.findUniqueOrThrow({ where: { id: bookingId } });
      expect(bookingAfterOoo.status).toBe('CONFIRMED');
      const slotsAfterOoo = await prisma.availabilitySlot.findMany({
        where: { id: { in: [s1.id, s2.id] } },
        orderBy: { slotDate: 'asc' },
      });
      expect(slotsAfterOoo.map((s) => s.bookedSeats)).toEqual([25, 25]);

      // F-2b: Gate check-in & check-out on GROUP_QUOTED booking creates exactly 1 PartnerEarning (BOOKING_CREDIT)
      const farmerLoginRes = await request(server)
        .post('/auth/login')
        .send({ identifier: `chk-farmer-${suffix}@ttps.local`, password: 'CustPass!123' })
        .expect(200);
      const farmerGateToken = farmerLoginRes.body.accessToken as string;
      const todayDate = new Date(`${todayInIndia()}T00:00:00.000Z`);
      await prisma.availabilitySlot.update({ where: { id: s1.id }, data: { slotDate: todayDate } });
      await prisma.booking.update({ where: { id: bookingId }, data: { slotDate: todayDate } });

      await request(server)
        .post(`/ops/qr/bookings/${bookingId}/check-in`)
        .set('Authorization', `Bearer ${farmerGateToken}`)
        .expect(200);
      await request(server)
        .post(`/ops/qr/bookings/${bookingId}/check-out`)
        .set('Authorization', `Bearer ${farmerGateToken}`)
        .expect(200);
      await request(server)
        .post(`/ops/qr/bookings/${bookingId}/check-out`)
        .set('Authorization', `Bearer ${farmerGateToken}`)
        .expect(409);

      const groupEarnings = await prisma.partnerEarning.findMany({
        where: { bookingId, entryType: 'BOOKING_CREDIT' },
      });
      expect(groupEarnings).toHaveLength(1);
      expect(groupEarnings[0]?.amountPaise).toBe(bookingAfterOoo.farmerNetPaise);

      // Failed payment webhook releases BOTH Day 1 and Day 2
      const [f1, f2] = await Promise.all([
        prisma.availabilitySlot.create({
          data: {
            farmId,
            experienceId,
            slotDate: new Date('2027-11-10T00:00:00.000Z'),
            startTime: '09:00',
            endTime: '17:00',
            totalCapacity: 30,
            bookedSeats: 0,
            status: 'OPEN',
          },
        }),
        prisma.availabilitySlot.create({
          data: {
            farmId,
            experienceId,
            slotDate: new Date('2027-11-11T00:00:00.000Z'),
            startTime: '09:00',
            endTime: '17:00',
            totalCapacity: 30,
            bookedSeats: 0,
            status: 'OPEN',
          },
        }),
      ]);
      createdSlotIds.push(f1.id, f2.id);

      const reqFail = await prisma.groupProgramRequest.create({
        data: {
          customerUserId,
          farmId,
          programType: 'SCHOOL',
          preferredStartDate: f1.slotDate,
          preferredEndDate: f2.slotDate,
          estimatedGuests: 20,
          status: 'ACCEPTED',
          quotedTotalPaise: 800_000,
          quoteExpiresAt: new Date(Date.now() + 72 * 3_600_000),
          slots: {
            create: [
              { slotId: f1.id, farmId, slotDate: f1.slotDate },
              { slotId: f2.id, farmId, slotDate: f2.slotDate },
            ],
          },
        },
      });
      createdRequestIds.push(reqFail.id);

      const failChk = await request(server)
        .post(`/customer/group-program-requests/${reqFail.id}/checkout`)
        .set('Authorization', `Bearer ${customerToken}`)
        .send({ idempotencyKey: `rzp-grp-fail-${suffix}`, provider: 'RAZORPAY' })
        .expect(201);
      const failOrderId = failChk.body.payment.providerOrderId as string;

      const whFailId = `evt_fail_${suffix}`;
      createdWebhookEventIds.push(whFailId);
      const whFailBody = JSON.stringify({
        event: 'payment.failed',
        payload: {
          payment: {
            entity: {
              id: `pay_fail_${suffix}`,
              order_id: failOrderId,
              status: 'failed',
              amount: 800_000,
              currency: 'INR',
            },
          },
        },
      });
      const whFailSig = crypto
        .createHmac('sha256', process.env['RAZORPAY_WEBHOOK_SECRET']!)
        .update(whFailBody)
        .digest('hex');

      await request(server)
        .post('/public/webhooks/payments/razorpay')
        .set('Content-Type', 'application/json')
        .set('x-razorpay-event-id', whFailId)
        .set('x-razorpay-signature', whFailSig)
        .send(whFailBody)
        .expect(200);

      const failSlotsAfter = await prisma.availabilitySlot.findMany({
        where: { id: { in: [f1.id, f2.id] } },
        orderBy: { slotDate: 'asc' },
      });
      expect(failSlotsAfter.map((s) => s.bookedSeats)).toEqual([0, 0]);

      // Late payment webhook after expiry -> booking remains EXPIRED + automatic refund queued
      const lateChk = await request(server)
        .post(`/customer/group-program-requests/${reqFail.id}/checkout`)
        .set('Authorization', `Bearer ${customerToken}`)
        .send({ idempotencyKey: `rzp-grp-late-${suffix}`, provider: 'RAZORPAY' })
        .expect(201);
      const lateBookingId = lateChk.body.booking.id as string;
      const lateOrderId = lateChk.body.payment.providerOrderId as string;

      await prisma.booking.update({
        where: { id: lateBookingId },
        data: { expiresAt: new Date(Date.now() - 60_000) },
      });
      await bookingExpiryService.runExpiry({ bookingId: lateBookingId }, prisma);

      const whLateId = `evt_late_${suffix}`;
      createdWebhookEventIds.push(whLateId);
      const whLateBody = JSON.stringify({
        event: 'payment.captured',
        payload: {
          payment: {
            entity: {
              id: `pay_late_${suffix}`,
              order_id: lateOrderId,
              status: 'captured',
              amount: 800_000,
              currency: 'INR',
            },
          },
        },
      });
      const whLateSig = crypto
        .createHmac('sha256', process.env['RAZORPAY_WEBHOOK_SECRET']!)
        .update(whLateBody)
        .digest('hex');

      await request(server)
        .post('/public/webhooks/payments/razorpay')
        .set('Content-Type', 'application/json')
        .set('x-razorpay-event-id', whLateId)
        .set('x-razorpay-signature', whLateSig)
        .send(whLateBody)
        .expect(200);

      const lateBookingAfter = await prisma.booking.findUniqueOrThrow({ where: { id: lateBookingId } });
      expect(lateBookingAfter.status).toBe('EXPIRED');
      expect(await prisma.refund.count({ where: { bookingId: lateBookingId, status: 'REQUESTED' } })).toBe(1);
    } finally {
      createOrderSpy.mockRestore();
      fetchPaymentSpy.mockRestore();
      if (prevKeyId === undefined) delete process.env['RAZORPAY_KEY_ID'];
      else process.env['RAZORPAY_KEY_ID'] = prevKeyId;
      if (prevKeySecret === undefined) delete process.env['RAZORPAY_KEY_SECRET'];
      else process.env['RAZORPAY_KEY_SECRET'] = prevKeySecret;
      if (prevWebhookSecret === undefined) delete process.env['RAZORPAY_WEBHOOK_SECRET'];
      else process.env['RAZORPAY_WEBHOOK_SECRET'] = prevWebhookSecret;
    }
  });

  it('H-1 & H-4: enforces OFFLINE active cap, issues QR pass, converts request, and releases all Day 1..N slots on no-show expiry', async () => {
    const prisma = prismaService.client!;
    const server = app.getHttpServer();

    await prisma.platformCommercialConfig.upsert({
      where: { id: 'default' },
      update: {
        payOnArrivalEnabled: true,
        payOnArrivalMaxActivePerCustomer: 1,
        payOnArrivalNoShowGraceHours: 2,
      },
      create: {
        id: 'default',
        payOnArrivalEnabled: true,
        payOnArrivalMaxActivePerCustomer: 1,
        payOnArrivalNoShowGraceHours: 2,
      },
    });

    const [o1, o2, o3] = await Promise.all([
      prisma.availabilitySlot.create({
        data: {
          farmId,
          experienceId,
          slotDate: new Date('2027-12-01T00:00:00.000Z'),
          startTime: '09:00',
          endTime: '17:00',
          totalCapacity: 30,
          bookedSeats: 0,
          status: 'OPEN',
        },
      }),
      prisma.availabilitySlot.create({
        data: {
          farmId,
          experienceId,
          slotDate: new Date('2027-12-02T00:00:00.000Z'),
          startTime: '09:00',
          endTime: '17:00',
          totalCapacity: 30,
          bookedSeats: 0,
          status: 'OPEN',
        },
      }),
      prisma.availabilitySlot.create({
        data: {
          farmId,
          experienceId,
          slotDate: new Date('2027-12-05T00:00:00.000Z'),
          startTime: '09:00',
          endTime: '17:00',
          totalCapacity: 30,
          bookedSeats: 0,
          status: 'OPEN',
        },
      }),
    ]);
    createdSlotIds.push(o1.id, o2.id, o3.id);

    const req1 = await prisma.groupProgramRequest.create({
      data: {
        customerUserId,
        farmId,
        programType: 'COMMUNITY',
        preferredStartDate: o1.slotDate,
        preferredEndDate: o2.slotDate,
        estimatedGuests: 15,
        status: 'ACCEPTED',
        quotedTotalPaise: 450_000,
        quoteExpiresAt: new Date(Date.now() + 72 * 3_600_000),
        slots: {
          create: [
            { slotId: o1.id, farmId, slotDate: o1.slotDate },
            { slotId: o2.id, farmId, slotDate: o2.slotDate },
          ],
        },
      },
    });
    const req2 = await prisma.groupProgramRequest.create({
      data: {
        customerUserId,
        farmId,
        programType: 'COMMUNITY',
        preferredStartDate: o3.slotDate,
        preferredEndDate: o3.slotDate,
        estimatedGuests: 10,
        status: 'ACCEPTED',
        quotedTotalPaise: 250_000,
        quoteExpiresAt: new Date(Date.now() + 72 * 3_600_000),
        slots: { create: [{ slotId: o3.id, farmId, slotDate: o3.slotDate }] },
      },
    });
    createdRequestIds.push(req1.id, req2.id);

    const offRes = await request(server)
      .post(`/customer/group-program-requests/${req1.id}/checkout`)
      .set('Authorization', `Bearer ${customerToken}`)
      .send({ idempotencyKey: `off-grp-1-${suffix}`, provider: 'OFFLINE' })
      .expect(201);

    const offBookingId = offRes.body.booking.id as string;
    expect(offRes.body.booking.status).toBe('ARRIVAL_RESERVED');
    expect(offRes.body.booking.qrPass.status).toBe('ISSUED');

    const req1After = await prisma.groupProgramRequest.findUniqueOrThrow({ where: { id: req1.id } });
    expect(req1After.status).toBe('CONVERTED');
    expect(req1After.convertedBookingId).toBe(offBookingId);

    // Second OFFLINE checkout blocked by payOnArrivalMaxActivePerCustomer = 1
    await request(server)
      .post(`/customer/group-program-requests/${req2.id}/checkout`)
      .set('Authorization', `Bearer ${customerToken}`)
      .send({ idempotencyKey: `off-grp-2-${suffix}`, provider: 'OFFLINE' })
      .expect(409);

    // Simulate past slot date for no-show expiry
    const pastDate = new Date(Date.now() - 2 * 86_400_000);
    await prisma.booking.update({ where: { id: offBookingId }, data: { slotDate: pastDate } });

    const expiredCount = await bookingExpiryService.runExpiry({ bookingId: offBookingId }, prisma);
    expect(expiredCount).toBe(1);

    const offAfterExpiry = await prisma.booking.findUniqueOrThrow({
      where: { id: offBookingId },
      include: { qrPass: true },
    });
    expect(offAfterExpiry.status).toBe('EXPIRED');
    expect(offAfterExpiry.qrPass?.status).toBe('REVOKED');

    const offSlotsAfter = await prisma.availabilitySlot.findMany({
      where: { id: { in: [o1.id, o2.id] } },
      orderBy: { slotDate: 'asc' },
    });
    expect(offSlotsAfter.map((s) => s.bookedSeats)).toEqual([0, 0]);
  });

  it('Phase 10B-2C: completes owner slot-backed quotation, concurrent quote guard, expiry guard, customer decline, and checkout transition', async () => {
    const prisma = prismaService.client!;
    const server = app.getHttpServer();

    const farmerLogin = await request(server)
      .post('/auth/login')
      .send({ identifier: `chk-farmer-${suffix}@ttps.local`, password: 'CustPass!123' })
      .expect(200);
    const farmerToken = farmerLogin.body.accessToken as string;

    const [q1, q2] = await Promise.all([
      prisma.availabilitySlot.create({
        data: {
          farmId,
          experienceId,
          slotDate: new Date('2028-01-10T00:00:00.000Z'),
          startTime: '09:00',
          endTime: '17:00',
          totalCapacity: 30,
          bookedSeats: 0,
          status: 'OPEN',
        },
      }),
      prisma.availabilitySlot.create({
        data: {
          farmId,
          experienceId,
          slotDate: new Date('2028-01-11T00:00:00.000Z'),
          startTime: '09:00',
          endTime: '17:00',
          totalCapacity: 30,
          bookedSeats: 0,
          status: 'OPEN',
        },
      }),
    ]);
    createdSlotIds.push(q1.id, q2.id);

    await prisma.farm.update({
      where: { id: farmId },
      data: { groupVisitSuitable: true },
    });

    const createReqRes = await request(server)
      .post('/customer/group-program-requests')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({
        farmId,
        programType: 'SCHOOL',
        preferredStartDate: '2028-01-10',
        preferredEndDate: '2028-01-11',
        estimatedGuests: 20,
        requirements: '2-day school camp',
      })
      .expect(201);
    const reqId = createReqRes.body.id as string;
    createdRequestIds.push(reqId);

    // Non-owner cannot quote -> 403
    await request(server)
      .post(`/owner/farms/group-program-requests/${reqId}/respond`)
      .set('Authorization', `Bearer ${otherCustomerToken}`)
      .send({ decision: 'QUOTE', quotedTotalPaise: 1_000_000, slotIds: [q1.id, q2.id] })
      .expect(403);

    // Missing date coverage (only q1) -> 400 and request stays REQUESTED
    await request(server)
      .post(`/owner/farms/group-program-requests/${reqId}/respond`)
      .set('Authorization', `Bearer ${farmerToken}`)
      .send({ decision: 'QUOTE', quotedTotalPaise: 1_000_000, slotIds: [q1.id] })
      .expect(400);

    // Duplicate slotIds -> 400
    await request(server)
      .post(`/owner/farms/group-program-requests/${reqId}/respond`)
      .set('Authorization', `Bearer ${farmerToken}`)
      .send({ decision: 'QUOTE', quotedTotalPaise: 1_000_000, slotIds: [q1.id, q1.id, q2.id] })
      .expect(400);

    // Concurrent quote submissions: exactly 1 succeeds (201), 1 fails (409)
    const [qr1, qr2] = await Promise.all([
      request(server)
        .post(`/owner/farms/group-program-requests/${reqId}/respond`)
        .set('Authorization', `Bearer ${farmerToken}`)
        .send({ decision: 'QUOTE', quotedTotalPaise: 1_000_000, slotIds: [q1.id, q2.id], hostNotes: 'All meals included' }),
      request(server)
        .post(`/owner/farms/group-program-requests/${reqId}/respond`)
        .set('Authorization', `Bearer ${farmerToken}`)
        .send({ decision: 'QUOTE', quotedTotalPaise: 1_200_000, slotIds: [q1.id, q2.id] }),
    ]);
    expect([qr1.status, qr2.status].sort()).toEqual([201, 409]);

    const quotedBody = qr1.status === 201 ? qr1.body : qr2.body;
    expect(quotedBody.status).toBe('QUOTED');
    expect(quotedBody.quoteExpiresAt).toBeTruthy();
    expect(quotedBody.slots).toHaveLength(2);

    // Customer list includes farm & slots
    const listRes = await request(server)
      .get('/customer/group-program-requests')
      .set('Authorization', `Bearer ${customerToken}`)
      .expect(200);
    const listed = listRes.body.find((r: { id: string }) => r.id === reqId);
    expect(listed.farm.id).toBe(farmId);
    expect(listed.slots).toHaveLength(2);

    // Customer can decline a QUOTED request, and declined request cannot enter checkout
    const declineReq = await prisma.groupProgramRequest.create({
      data: {
        customerUserId,
        farmId,
        programType: 'COMMUNITY',
        preferredStartDate: q1.slotDate,
        preferredEndDate: q1.slotDate,
        estimatedGuests: 10,
        status: 'QUOTED',
        quotedTotalPaise: 300_000,
        quoteExpiresAt: new Date(Date.now() + 72 * 3_600_000),
        slots: { create: [{ slotId: q1.id, farmId, slotDate: q1.slotDate }] },
      },
    });
    createdRequestIds.push(declineReq.id);

    const declinedRes = await request(server)
      .post(`/customer/group-program-requests/${declineReq.id}/decline`)
      .set('Authorization', `Bearer ${customerToken}`)
      .send({ reason: 'Dates changed' })
      .expect(201);
    expect(declinedRes.body.status).toBe('DECLINED');

    await request(server)
      .post(`/customer/group-program-requests/${declineReq.id}/checkout`)
      .set('Authorization', `Bearer ${customerToken}`)
      .send({ idempotencyKey: `decl-chk-${suffix}`, provider: 'SANDBOX' })
      .expect(409);

    // Expired quote cannot be accepted -> 409
    const expiredAcceptReq = await prisma.groupProgramRequest.create({
      data: {
        customerUserId,
        farmId,
        programType: 'CORPORATE',
        preferredStartDate: q1.slotDate,
        preferredEndDate: q1.slotDate,
        estimatedGuests: 10,
        status: 'QUOTED',
        quotedTotalPaise: 300_000,
        quoteExpiresAt: new Date(Date.now() - 60_000),
        slots: { create: [{ slotId: q1.id, farmId, slotDate: q1.slotDate }] },
      },
    });
    createdRequestIds.push(expiredAcceptReq.id);
    await request(server)
      .post(`/customer/group-program-requests/${expiredAcceptReq.id}/accept`)
      .set('Authorization', `Bearer ${customerToken}`)
      .expect(409);

    // Customer accepts valid quote and initiates checkout (duplicate checkout reuses same booking)
    const acceptedRes = await request(server)
      .post(`/customer/group-program-requests/${reqId}/accept`)
      .set('Authorization', `Bearer ${customerToken}`)
      .expect(201);
    expect(acceptedRes.body.status).toBe('ACCEPTED');

    const chk1 = await request(server)
      .post(`/customer/group-program-requests/${reqId}/checkout`)
      .set('Authorization', `Bearer ${customerToken}`)
      .send({ idempotencyKey: `2c-chk-1-${suffix}`, provider: 'SANDBOX' })
      .expect(201);
    const chk2 = await request(server)
      .post(`/customer/group-program-requests/${reqId}/checkout`)
      .set('Authorization', `Bearer ${customerToken}`)
      .send({ idempotencyKey: `2c-chk-2-${suffix}`, provider: 'SANDBOX' })
      .expect(201);
    expect(chk2.body.booking.id).toBe(chk1.body.booking.id);
    expect(chk2.body.reusedPendingCheckout).toBe(true);
  });
});
