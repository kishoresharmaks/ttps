import crypto from 'node:crypto';
import { rm } from 'node:fs/promises';
import path from 'node:path';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { AppModule } from '../app.module';
import { todayInIndia } from '@ttps/shared';
import { hashPassword } from '../auth/crypto';
import { GoogleTokenVerifier } from '../auth/google-token.verifier';
import { generateTotpCode } from '../auth/totp';
import { loadApiEnv } from '../config/env';
import { SmsService } from '../notifications/sms.adapter';
import { PrismaService } from '../prisma/prisma.service';
import { BookingExpiryService } from './booking-expiry.service';
import { PaymentGatewayRegistry } from './payment-gateway';

const databaseUrl = process.env['DATABASE_URL'];
const describeDb = databaseUrl ? describe : describe.skip;

const SAMPLE_JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46]);

describeDb('Phase 2 Marketplace, Bookings, QR Passes, Reviews & Finance Integration', () => {
  let app: INestApplication;
  let prismaService: PrismaService;
  let gatewayRegistry: PaymentGatewayRegistry;
  let bookingExpiryService: BookingExpiryService;
  let smsService: SmsService;
  const createdUserIds: string[] = [];
  const createdDistrictIds: string[] = [];
  const createdFarmIds: string[] = [];
  const createdWebhookEventIds: string[] = [];

  beforeAll(async () => {
    process.env['JWT_ACCESS_SECRET'] =
      process.env['JWT_ACCESS_SECRET'] ?? 'integration_test_jwt_secret_at_least_32_chars';
    process.env['MEDIA_STORAGE_DRIVER'] = 'local';
    process.env['MEDIA_LOCAL_DIR'] = process.env['MEDIA_LOCAL_DIR'] ?? 'uploads';

    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(GoogleTokenVerifier)
      .useValue({ verifyIdToken: async () => { throw new Error('Unused'); } })
      .compile();

    app = moduleRef.createNestApplication({ rawBody: true });
    await app.init();
    prismaService = moduleRef.get(PrismaService);
    gatewayRegistry = moduleRef.get(PaymentGatewayRegistry);
    bookingExpiryService = moduleRef.get(BookingExpiryService);
    smsService = moduleRef.get(SmsService);
  });

  afterAll(async () => {
    const prisma = prismaService.client;
    if (prisma) {
      for (const farmId of createdFarmIds) {
        await rm(path.resolve(process.env['MEDIA_LOCAL_DIR'] ?? 'uploads', 'farms', farmId), {
          recursive: true,
          force: true,
        });
      }
      if (createdWebhookEventIds.length > 0) {
        await prisma.paymentWebhookEvent.deleteMany({
          where: { eventId: { in: createdWebhookEventIds } },
        });
      }
      if (createdUserIds.length > 0) {
        await prisma.commissionReceivable.deleteMany({
          where: { partnerUserId: { in: createdUserIds } },
        });
        await prisma.partnerEarning.deleteMany({
          where: { partnerUserId: { in: createdUserIds } },
        });
        await prisma.payout.deleteMany({
          where: { partnerUserId: { in: createdUserIds } },
        });
        await prisma.booking.deleteMany({
          where: { customerUserId: { in: createdUserIds } },
        });
      await prisma.groupProgramRequest.deleteMany({ where: { customerUserId: { in: createdUserIds } } });
      await prisma.customerTrip.deleteMany({ where: { customerUserId: { in: createdUserIds } } });
        await prisma.farm.deleteMany({ where: { farmerUserId: { in: createdUserIds } } });
        await prisma.auditLog.deleteMany({ where: { actorUserId: { in: createdUserIds } } });
        await prisma.auditLog.deleteMany({ where: { targetId: { in: createdUserIds } } });
        await prisma.session.deleteMany({ where: { userId: { in: createdUserIds } } });
        await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } });
      }
      if (createdDistrictIds.length > 0) {
        await prisma.district.deleteMany({ where: { id: { in: createdDistrictIds } } });
      }
      await prisma.platformCommercialConfig.upsert({
        where: { id: 'default' },
        update: {
          defaultCommissionBps: 0,
          defaultPayoutTaxBps: 0,
          defaultPlatformFeePaise: 0,
          fullRefundNoticeHours: 24,
          partialRefundNoticeHours: 6,
          partialRefundBps: 5000,
          smsOtpEnabled: false,
          payOnArrivalEnabled: false,
          payOnArrivalMaxActivePerCustomer: 2,
          payOnArrivalNoShowGraceHours: 2,
          loyaltyPointsPer100Inr: 0,
        },
        create: { id: 'default' },
      });
    }
    await app.close();
  });

  it('enforces slots, idempotent bookings, capacity caps, webhooks, QR check-in/out, reviews, refunds, and payouts', async () => {
    const prisma = prismaService.client!;
    await prisma.platformCommercialConfig.upsert({ where: { id: 'default' }, update: { smsOtpEnabled: false, payOnArrivalEnabled: false }, create: { id: 'default' } });
    const suffix = Date.now().toString();
    const server = app.getHttpServer();

    const [adminRole, staffRole] = await Promise.all([
      prisma.role.findUniqueOrThrow({ where: { code: 'ADMIN' } }),
      prisma.role.findUniqueOrThrow({ where: { code: 'STAFF' } }),
    ]);

    const liveDistrict = await prisma.district.create({
      data: {
        code: `p2-live-${suffix}`,
        nameEn: `Coimbatore ${suffix}`,
        nameTa: `கோவை ${suffix}`,
        state: 'LIVE',
      },
    });
    createdDistrictIds.push(liveDistrict.id);

    async function createMfaUser(email: string, roleId: string) {
      const user = await prisma.user.create({
        data: {
          email,
          fullName: email.split('@')[0],
          passwordHash: await hashPassword('OpsPass!123'),
          emailVerifiedAt: new Date(),
          status: 'ACTIVE',
        },
      });
      createdUserIds.push(user.id);
      await prisma.userRole.create({ data: { userId: user.id, roleId } });
      const login = await request(server)
        .post('/auth/login')
        .send({ identifier: email, password: 'OpsPass!123' })
        .expect(200);
      const token = login.body.accessToken as string;
      const setup = await request(server)
        .post('/auth/mfa/setup')
        .set('Authorization', `Bearer ${token}`)
        .expect(201);
      await request(server)
        .post('/auth/mfa/enable')
        .set('Authorization', `Bearer ${token}`)
        .send({ code: generateTotpCode(setup.body.secret) })
        .expect(200);
      return { user, token };
    }

    const admin = await createMfaUser(`p2-admin-${suffix}@example.test`, adminRole.id);
    const staff = await createMfaUser(`p2-staff-${suffix}@example.test`, staffRole.id);

    // 1. Finance RBAC & Commercial Config
    await request(server)
      .get('/admin/finance/ledger')
      .set('Authorization', `Bearer ${staff.token}`)
      .expect(403);
    await request(server)
      .get('/admin/finance/ledger')
      .set('Authorization', `Bearer ${admin.token}`)
      .expect(200);

    // Admin cannot delegate finance permissions to STAFF
    await request(server)
      .post(`/admin/finance/admins/${staff.user.id}/permissions`)
      .set('Authorization', `Bearer ${admin.token}`)
      .send({
        permissionKey: 'finance.read',
        enabled: true,
        reason: 'Attempt finance delegation to staff',
      })
      .expect(400);

    // Admin can manage per-admin finance permission flags (reason required)
    await request(server)
      .post(`/admin/finance/admins/${admin.user.id}/permissions`)
      .set('Authorization', `Bearer ${admin.token}`)
      .send({ permissionKey: 'finance.read', enabled: true })
      .expect(400);

    for (const permissionKey of ['finance.read', 'finance.refund', 'finance.payout'] as const) {
      await request(server)
        .post(`/admin/finance/admins/${admin.user.id}/permissions`)
        .set('Authorization', `Bearer ${admin.token}`)
        .send({ permissionKey, enabled: true, reason: `Grant ${permissionKey} for test ops` })
        .expect(200);
    }

    // Commercial config requires an audit reason (400 when missing)
    await request(server)
      .put('/admin/finance/commercial-config')
      .set('Authorization', `Bearer ${admin.token}`)
      .send({
        defaultCommissionBps: 1000,
        defaultPlatformFeePaise: 2000,
        fullRefundNoticeHours: 24,
        partialRefundNoticeHours: 6,
        partialRefundBps: 5000,
      })
      .expect(400);

    // Admin sets commercial terms (10% commission = 1000 bps, Rs 20 fee = 2000 paise)
    await request(server)
      .put('/admin/finance/commercial-config')
      .set('Authorization', `Bearer ${admin.token}`)
      .send({
        defaultCommissionBps: 1000,
        defaultPlatformFeePaise: 2000,
        fullRefundNoticeHours: 24,
        partialRefundNoticeHours: 6,
        partialRefundBps: 5000,
        reason: 'Launch commercial policy 10% + Rs 20 fee',
      })
      .expect(200);

    // 2. Farmer creates, submits, Admin approves capacity=4 & publishes farm
    const farmerReg = await request(server)
      .post('/farmer/register')
      .send({
        email: `p2-farmer-${suffix}@example.test`,
        phone: `+9186000${suffix.slice(-5)}1`,
        password: 'FarmerPass!123',
        displayName: 'Siruvani Eco Farm',
        acceptedTerms: true,
      })
      .expect(201);
    const farmerId = farmerReg.body.user.id as string;
    const farmerToken = farmerReg.body.accessToken as string;
    createdUserIds.push(farmerId);

    const farmRes = await request(server)
      .post('/farmer/farms')
      .set('Authorization', `Bearer ${farmerToken}`)
      .send({ districtId: liveDistrict.id, name: `Siruvani Homestead ${suffix}`, city: 'Siruvani' })
      .expect(201);
    const farmId = farmRes.body.id as string;
    const farmSlug = farmRes.body.slug as string;
    createdFarmIds.push(farmId);

    const photo = await request(server)
      .post(`/farmer/farms/${farmId}/media`)
      .set('Authorization', `Bearer ${farmerToken}`)
      .attach('file', SAMPLE_JPEG, { filename: 'farm.jpg', contentType: 'image/jpeg' })
      .expect(201);
    await request(server)
      .post(`/farmer/farms/${farmId}/submit`)
      .set('Authorization', `Bearer ${farmerToken}`)
      .expect(200);
    await request(server)
      .post(`/ops/farms/${farmId}/start-review`)
      .set('Authorization', `Bearer ${admin.token}`)
      .send({})
      .expect(200);
    await request(server)
      .patch(`/ops/farms/${farmId}/media/${photo.body.id}/moderate`)
      .set('Authorization', `Bearer ${admin.token}`)
      .send({ status: 'APPROVED' })
      .expect(200);
    await request(server)
      .post(`/ops/farms/${farmId}/approve`)
      .set('Authorization', `Bearer ${admin.token}`)
      .send({})
      .expect(200);
    await request(server)
      .post(`/admin/farms/${farmId}/publish`)
      .set('Authorization', `Bearer ${admin.token}`)
      .send({})
      .expect(200);

    // 3. Farmer adds Experience & Availability Slots directly without Admin capacity approval
    const expRes = await request(server)
      .post(`/owner/farms/${farmId}/experiences`)
      .set('Authorization', `Bearer ${farmerToken}`)
      .send({
        titleEn: 'Morning Farm Tour & Patti Lunch',
        titleTa: 'காலை பண்ணை சுற்றுலா',
        pricePerPersonPaise: 50_000,
        durationMinutes: 180,
        minGuests: 1,
        maxGuests: 5,
      })
      .expect(201);
    const experienceId = expRes.body.id as string;

    const todayIso = todayInIndia();
    const slot1 = await request(server)
      .post(`/owner/farms/${farmId}/slots`)
      .set('Authorization', `Bearer ${farmerToken}`)
      .send({
        experienceId,
        slotDate: todayIso,
        startTime: '22:00',
        endTime: '23:59',
        totalCapacity: 4,
      })
      .expect(201);
    const slot2 = await request(server)
      .post(`/owner/farms/${farmId}/slots`)
      .set('Authorization', `Bearer ${farmerToken}`)
      .send({
        experienceId,
        slotDate: '2027-06-20',
        startTime: '10:00',
        endTime: '13:00',
        totalCapacity: 4,
      })
      .expect(201);

    // Public availability returns active experience & slots
    const availRes = await request(server)
      .get(`/public/farms/${farmSlug}/availability`)
      .expect(200);
    expect(availRes.body.experiences).toHaveLength(1);
    expect(availRes.body.slots).toHaveLength(2);

    // 4. Register two Customer accounts
    const cust1Reg = await request(server)
      .post('/auth/register')
      .send({
        role: 'CUSTOMER',
        email: `p2-cust1-${suffix}@example.test`,
        fullName: 'Asha Visitor',
        password: 'CustPass!123',
      })
      .expect(201);
    const cust2Reg = await request(server)
      .post('/auth/register')
      .send({
        role: 'CUSTOMER',
        email: `p2-cust2-${suffix}@example.test`,
        fullName: 'Vikram Visitor',
        password: 'CustPass!123',
      })
      .expect(201);
    createdUserIds.push(cust1Reg.body.user.id, cust2Reg.body.user.id);
    const cust1Token = cust1Reg.body.accessToken as string;
    const cust2Token = cust2Reg.body.accessToken as string;

    // Customer 1 creates idempotent booking for 3 guests (subtotal 150000, commission 15000, net 135000, fee 2000, total 152000)
    const idem1 = `idem-p2-one-${suffix}`;
    const book1 = await request(server)
      .post('/customer/bookings')
      .set('Authorization', `Bearer ${cust1Token}`)
      .send({
        farmId,
        experienceId,
        slotId: slot1.body.id,
        guestCount: 3,
        idempotencyKey: idem1,
        provider: 'SANDBOX',
      })
      .expect(201);
    expect(book1.body.booking.totalPayablePaise).toBe(152_000);
    expect(book1.body.booking.farmerNetPaise).toBe(135_000);

    // Replay same idempotencyKey -> returns exact same booking without consuming more seats
    const replay1 = await request(server)
      .post('/customer/bookings')
      .set('Authorization', `Bearer ${cust1Token}`)
      .send({
        farmId,
        experienceId,
        slotId: slot1.body.id,
        guestCount: 3,
        idempotencyKey: idem1,
        provider: 'SANDBOX',
      })
      .expect(201);
    expect(replay1.body.idempotentReplay).toBe(true);
    expect(replay1.body.booking.id).toBe(book1.body.booking.id);

    // Customer 2 tries booking 2 seats on same 4-seat slot -> refused (409 SLOT_CAPACITY_EXHAUSTED)
    await request(server)
      .post('/customer/bookings')
      .set('Authorization', `Bearer ${cust2Token}`)
      .send({
        farmId,
        experienceId,
        slotId: slot1.body.id,
        guestCount: 2,
        idempotencyKey: `idem-p2-over-${suffix}`,
        provider: 'SANDBOX',
      })
      .expect(409);

    // 5. Webhook signature enforcement + idempotent capture
    const webhookPayload = JSON.stringify({
      event: 'payment.captured',
      orderId: book1.body.payment.providerOrderId,
      paymentId: `pay_sbx_hook_${suffix}`,
    });
    await request(server)
      .post('/public/webhooks/payments/SANDBOX')
      .set('Content-Type', 'application/json')
      .set('x-sandbox-signature', 'bad_signature')
      .send(webhookPayload)
      .expect(403);

    const validSig = gatewayRegistry.signWebhookPayload('SANDBOX', webhookPayload);
    const captureRes = await request(server)
      .post('/public/webhooks/payments/SANDBOX')
      .set('Content-Type', 'application/json')
      .set('x-sandbox-signature', validSig)
      .send(webhookPayload)
      .expect(200);
    expect(captureRes.body.booking.status).toBe('CONFIRMED');
    expect(captureRes.body.qrPass.status).toBe('ISSUED');

    // Review blocked before COMPLETED (409)
    await request(server)
      .post(`/customer/bookings/${book1.body.booking.id}/review`)
      .set('Authorization', `Bearer ${cust1Token}`)
      .send({ rating: 5, comment: 'Too early' })
      .expect(409);

    // 6. QR Check-in & Check-out by Farm Owner -> Completed -> Review
    const qrPayload = {
      passCode: captureRes.body.qrPass.passCode,
      signature: captureRes.body.qrPass.signature,
    };
    await prisma.platformCommercialConfig.update({ where: { id: 'default' }, data: { loyaltyPointsPer100Inr: 2 } });
    await request(server)
      .post('/ops/qr/check-in')
      .set('Authorization', `Bearer ${farmerToken}`)
      .send(qrPayload)
      .expect(200);
    const loyaltyAtCheckIn = await request(server).get('/customer/loyalty').set('Authorization', `Bearer ${cust1Token}`).expect(200);
    expect(loyaltyAtCheckIn.body.pointsBalance).toBe(0);
    const checkOutRes = await request(server)
      .post('/ops/qr/check-out')
      .set('Authorization', `Bearer ${farmerToken}`)
      .send(qrPayload)
      .expect(200);
    expect(checkOutRes.body.booking.status).toBe('COMPLETED');
    const postCompleteAvail = await request(server)
      .get(`/public/farms/${farmSlug}/availability`)
      .expect(200);
    const completedPublicSlot = postCompleteAvail.body.slots.find((s: { id: string }) => s.id === slot1.body.id);
    expect(completedPublicSlot.bookedOnDate).toBe(true);
    expect(completedPublicSlot.completedOnDate).toBe(true);
    expect(completedPublicSlot.bookable).toBe(false);
    const loyaltyAfterVisit = await request(server)
      .get('/customer/loyalty')
      .set('Authorization', `Bearer ${cust1Token}`)
      .expect(200);
    expect(loyaltyAfterVisit.body.pointsBalance).toBe(30);
    await request(server).get('/customer/loyalty').set('Authorization', `Bearer ${cust1Token}`).expect(200)
      .expect((res) => expect(res.body.pointsBalance).toBe(30));
    expect(loyaltyAfterVisit.body.entries).toHaveLength(1);
    await prisma.platformCommercialConfig.update({ where: { id: 'default' }, data: { loyaltyPointsPer100Inr: 0 } });

    await request(server)
      .post(`/customer/bookings/${book1.body.booking.id}/review`)
      .set('Authorization', `Bearer ${cust1Token}`)
      .send({ rating: 5, comment: 'Authentic lunch and warm hospitality!' })
      .expect(201);

    const reviewsRes = await request(server)
      .get(`/public/farms/${farmSlug}/reviews`)
      .expect(200);
    expect(reviewsRes.body.total).toBe(1);
    expect(reviewsRes.body.averageRating).toBe(5);

    // 7. Second booking on slot2 -> Sandbox confirm -> Customer cancel -> Refund processed -> Payout settled
    const book2 = await request(server)
      .post('/customer/bookings')
      .set('Authorization', `Bearer ${cust2Token}`)
      .send({
        farmId,
        experienceId,
        slotId: slot2.body.id,
        guestCount: 2,
        idempotencyKey: `idem-p2-two-${suffix}`,
        provider: 'SANDBOX',
      })
      .expect(201);
    await request(server)
      .post(`/customer/bookings/${book2.body.booking.id}/pay-sandbox`)
      .set('Authorization', `Bearer ${cust2Token}`)
      .send({ outcome: 'CAPTURED' })
      .expect(200);

    const cancelRes = await request(server)
      .post(`/customer/bookings/${book2.body.booking.id}/cancel`)
      .set('Authorization', `Bearer ${cust2Token}`)
      .send({ reason: 'Travel plans changed well in advance' })
      .expect(200);
    expect(cancelRes.body.booking.status).toBe('CANCELLED');
    expect(cancelRes.body.refund.amountPaise).toBe(book2.body.booking.totalPayablePaise);

    // Seats released back on slot2
    const slot2After = await prisma.availabilitySlot.findUniqueOrThrow({
      where: { id: slot2.body.id },
    });
    expect(slot2After.bookedSeats).toBe(0);
    expect(slot2After.status).toBe('OPEN');

    // Finance-delegated Admin processes refund & creates/pays payout for remaining net booking1 credit (135000)
    const processedRefund = await request(server)
      .post(`/admin/finance/refunds/${cancelRes.body.refund.id}/process`)
      .set('Authorization', `Bearer ${admin.token}`)
      .send({ decision: 'PROCESSED', reason: 'Full refund within >=24h window' })
      .expect(200);
    expect(processedRefund.body.status).toBe('PROCESSED');

    // Concurrent payout creation race: two simultaneous requests claim unsettled earnings at most once
    const [raceA, raceB] = await Promise.all([
      request(server)
        .post('/admin/finance/payouts')
        .set('Authorization', `Bearer ${admin.token}`)
        .send({ partnerUserId: farmerId, referenceNote: 'Weekly settlement' }),
      request(server)
        .post('/admin/finance/payouts')
        .set('Authorization', `Bearer ${admin.token}`)
        .send({ partnerUserId: farmerId, referenceNote: 'Concurrent duplicate claim' }),
    ]);
    const payoutResults = [raceA, raceB];
    const payoutWinners = payoutResults.filter((r) => r.status === 201);
    const payoutLosers = payoutResults.filter((r) => r.status === 400 || r.status === 409);
    expect(payoutWinners).toHaveLength(1);
    expect(payoutLosers).toHaveLength(1);
    const payoutRes = payoutWinners[0]!;
    expect(payoutRes.body.amountPaise).toBe(135_000);

    // Direct PENDING -> PAID without approval is rejected (409 INVALID_PAYOUT_TRANSITION)
    await request(server)
      .patch(`/admin/finance/payouts/${payoutRes.body.id}/status`)
      .set('Authorization', `Bearer ${admin.token}`)
      .send({
        status: 'PAID',
        settlementMethod: 'MANUAL_BANK_TRANSFER',
        settlementReference: 'UTR-SKIP-APPROVE',
      })
      .expect(409);

    // Legal 2-step payout settlement: PENDING -> APPROVED -> PAID with evidence
    const approvedPayout = await request(server)
      .patch(`/admin/finance/payouts/${payoutRes.body.id}/status`)
      .set('Authorization', `Bearer ${admin.token}`)
      .send({ status: 'APPROVED', referenceNote: 'Batch approved by Finance' })
      .expect(200);
    expect(approvedPayout.body.status).toBe('APPROVED');

    const paidPayout = await request(server)
      .patch(`/admin/finance/payouts/${payoutRes.body.id}/status`)
      .set('Authorization', `Bearer ${admin.token}`)
      .send({
        status: 'PAID',
        settlementMethod: 'MANUAL_BANK_TRANSFER',
        settlementReference: `NEFT-UTR-${suffix}`,
        referenceNote: 'Bank NEFT transfer completed',
      })
      .expect(200);
    expect(paidPayout.body.status).toBe('PAID');
    expect(paidPayout.body.settlementReference).toBe(`NEFT-UTR-${suffix}`);

    // Commercial override rejects ineligible targets (CUSTOMER, STAFF) and requires audit reason
    await request(server)
      .put(`/admin/finance/partners/${cust1Reg.body.user.id}/commercial-override`)
      .set('Authorization', `Bearer ${admin.token}`)
      .send({ commissionBps: 500, platformFeePaise: 1000, reason: 'Ineligible customer target' })
      .expect(400);
    await request(server)
      .put(`/admin/finance/partners/${staff.user.id}/commercial-override`)
      .set('Authorization', `Bearer ${admin.token}`)
      .send({ commissionBps: 500, platformFeePaise: 1000, reason: 'Ineligible staff target' })
      .expect(400);

    // Missing audit reason fails (400), valid override applies to eligible farmer, and DELETE resets to default
    await request(server)
      .put(`/admin/finance/partners/${farmerReg.body.user.id}/commercial-override`)
      .set('Authorization', `Bearer ${admin.token}`)
      .send({ commissionBps: 525, platformFeePaise: 1000 })
      .expect(400);

    await request(server)
      .put(`/admin/finance/partners/${farmerReg.body.user.id}/commercial-override`)
      .set('Authorization', `Bearer ${admin.token}`)
      .send({
        commissionBps: 525,
        platformFeePaise: 1000,
        notes: 'Negotiated 5.25% partner rate',
        reason: 'Approved launch incentive for host',
      })
      .expect(200);

    const targetsRes = await request(server)
      .get(`/admin/finance/commercial-targets?search=${encodeURIComponent(farmerReg.body.user.email as string)}`)
      .set('Authorization', `Bearer ${admin.token}`)
      .expect(200);
    expect(targetsRes.body.items[0].userId).toBe(farmerReg.body.user.id);
    expect(targetsRes.body.items[0].override.commissionBps).toBe(525);
    expect(targetsRes.body.items[0].phone).toBeUndefined();

    const overridesRes = await request(server)
      .get(`/admin/finance/commercial-overrides?search=${encodeURIComponent(farmerReg.body.user.email as string)}`)
      .set('Authorization', `Bearer ${admin.token}`)
      .expect(200);
    expect(overridesRes.body.items.length).toBe(1);

    // Reset override to platform default requires reason (400 without reason), preserves existing bookings
    await request(server)
      .delete(`/admin/finance/partners/${farmerReg.body.user.id}/commercial-override`)
      .set('Authorization', `Bearer ${admin.token}`)
      .send({})
      .expect(400);
    await request(server)
      .delete(`/admin/finance/partners/${farmerReg.body.user.id}/commercial-override`)
      .set('Authorization', `Bearer ${admin.token}`)
      .send({ reason: 'Reset host back to default schedule' })
      .expect(200);

    const existingBookingSnapshot = await prisma.booking.findFirstOrThrow({
      where: { farmId },
      orderBy: { createdAt: 'asc' },
    });
    expect(existingBookingSnapshot.commissionBpsSnapshot).toBe(1000);

    // Authoritative finance summary & paginated endpoints with separate PaymentStatus vs BookingStatus filters
    const [summaryRes, payPageRes, refundPageRes, payoutPageRes, receivablesRes, readyPartnersRes] =
      await Promise.all([
        request(server)
          .get('/admin/finance/summary')
          .set('Authorization', `Bearer ${admin.token}`)
          .expect(200),
        request(server)
          .get('/admin/finance/payments?paymentStatus=CAPTURED&bookingStatus=CHECKED_IN&page=1&limit=10')
          .set('Authorization', `Bearer ${admin.token}`)
          .expect(200),
        request(server)
          .get('/admin/finance/refunds?page=1&limit=10')
          .set('Authorization', `Bearer ${admin.token}`)
          .expect(200),
        request(server)
          .get('/admin/finance/payouts?status=PAID&page=1&limit=10')
          .set('Authorization', `Bearer ${admin.token}`)
          .expect(200),
        request(server)
          .get('/admin/finance/commission-receivables?page=1&limit=10')
          .set('Authorization', `Bearer ${admin.token}`)
          .expect(200),
        request(server)
          .get('/admin/finance/payout-ready-partners?page=1&limit=10')
          .set('Authorization', `Bearer ${admin.token}`)
          .expect(200),
      ]);

    expect(summaryRes.body.payouts.PAID.count).toBeGreaterThanOrEqual(1);
    expect(summaryRes.body.payments.capturedCount).toBeGreaterThanOrEqual(1);
    expect(Array.isArray(payPageRes.body.items)).toBe(true);
    expect(payPageRes.body.pagination.limit).toBe(10);
    expect(refundPageRes.body.items.length).toBeGreaterThanOrEqual(1);
    expect(payoutPageRes.body.items.length).toBeGreaterThanOrEqual(1);
    expect(Array.isArray(receivablesRes.body.items)).toBe(true);
    expect(Array.isArray(readyPartnersRes.body.items)).toBe(true);

    const ledgerRes = await request(server)
      .get('/admin/finance/ledger')
      .set('Authorization', `Bearer ${admin.token}`)
      .expect(200);
    expect(ledgerRes.body.payouts.length).toBeGreaterThanOrEqual(1);
    expect(ledgerRes.body.refunds.length).toBeGreaterThanOrEqual(1);

    // 8. Admin Bookings Explorer & Review Moderation (Staff blocked 403)
    await request(server)
      .get('/admin/bookings')
      .set('Authorization', `Bearer ${staff.token}`)
      .expect(403);
    const adminBookingsRes = await request(server)
      .get('/admin/bookings')
      .set('Authorization', `Bearer ${admin.token}`)
      .expect(200);
    expect(adminBookingsRes.body.items.length).toBeGreaterThanOrEqual(2);

    const adminReviewsRes = await request(server)
      .get('/admin/reviews')
      .set('Authorization', `Bearer ${admin.token}`)
      .expect(200);
    expect(adminReviewsRes.body.items.length).toBeGreaterThanOrEqual(1);
    const targetReviewId = adminReviewsRes.body.items[0].id as string;

    await request(server)
      .patch(`/admin/reviews/${targetReviewId}/moderate`)
      .set('Authorization', `Bearer ${admin.token}`)
      .send({ status: 'HIDDEN', reason: 'Moderation check' })
      .expect(200);
    const hiddenPublic = await request(server)
      .get(`/public/farms/${farmSlug}/reviews`)
      .expect(200);
    expect(hiddenPublic.body.total).toBe(0);

    await request(server)
      .patch(`/admin/reviews/${targetReviewId}/moderate`)
      .set('Authorization', `Bearer ${admin.token}`)
      .send({ status: 'PUBLISHED', reason: 'Verified genuine guest review' })
      .expect(200);

    // 9. Staff district-scoped read-only Booking Search (/ops/bookings) (D-031)
    const unscopedStaffBookings = await request(server)
      .get('/ops/bookings')
      .set('Authorization', `Bearer ${staff.token}`)
      .expect(200);
    expect(unscopedStaffBookings.body.items).toHaveLength(0);

    await request(server)
      .put(`/admin/staff/${staff.user.id}/districts`)
      .set('Authorization', `Bearer ${admin.token}`)
      .send({ districtIds: [liveDistrict.id] })
      .expect(200);

    const scopedStaffBookings = await request(server)
      .get('/ops/bookings')
      .set('Authorization', `Bearer ${staff.token}`)
      .expect(200);
    expect(scopedStaffBookings.body.items.length).toBeGreaterThanOrEqual(1);
    const firstScoped = scopedStaffBookings.body.items[0] as {
      customer?: { email?: string; phone?: string };
    };
    expect(firstScoped.customer?.email).toBeUndefined();
    expect(firstScoped.customer?.phone).toBeUndefined();

    // 10. Whole-farm date exclusivity, concurrency locks, 15m expiry races, hold cap, cooldown, sandbox flag & customer profile
    // Past date guard (400 SLOT_DATE_IN_PAST)
    await request(server)
      .post(`/owner/farms/${farmId}/slots`)
      .set('Authorization', `Bearer ${farmerToken}`)
      .send({
        experienceId,
        slotDate: '2020-01-01',
        startTime: '09:00',
        endTime: '11:00',
        totalCapacity: 2,
      })
      .expect(400);

    const exp2Res = await request(server)
      .post(`/owner/farms/${farmId}/experiences`)
      .set('Authorization', `Bearer ${farmerToken}`)
      .send({
        titleEn: 'Evening Bamboo Grove Walk',
        pricePerPersonPaise: 30_000,
        durationMinutes: 120,
        minGuests: 1,
        maxGuests: 4,
      })
      .expect(201);
    const experience2Id = exp2Res.body.id as string;

    const slotDateShared = '2027-07-10';
    const [slotExp1Shared, slotExp2Shared] = await Promise.all([
      request(server)
        .post(`/owner/farms/${farmId}/slots`)
        .set('Authorization', `Bearer ${farmerToken}`)
        .send({
          experienceId,
          slotDate: slotDateShared,
          startTime: '08:30',
          endTime: '11:30',
          totalCapacity: 4,
        })
        .expect(201),
      request(server)
        .post(`/owner/farms/${farmId}/slots`)
        .set('Authorization', `Bearer ${farmerToken}`)
        .send({
          experienceId: experience2Id,
          slotDate: slotDateShared,
          startTime: '16:00',
          endTime: '18:00',
          totalCapacity: 4,
        })
        .expect(201),
    ]);

    // Concurrent booking across TWO different experiences on the SAME farm & date -> exactly ONE wins (201), other refused (409)
    const [raceRes1, raceRes2] = await Promise.all([
      request(server)
        .post('/customer/bookings')
        .set('Authorization', `Bearer ${cust1Token}`)
        .send({
          farmId,
          experienceId,
          slotId: slotExp1Shared.body.id,
          guestCount: 1,
          idempotencyKey: `idem-race-a-${suffix}`,
          provider: 'SANDBOX',
        }),
      request(server)
        .post('/customer/bookings')
        .set('Authorization', `Bearer ${cust2Token}`)
        .send({
          farmId,
          experienceId: experience2Id,
          slotId: slotExp2Shared.body.id,
          guestCount: 1,
          idempotencyKey: `idem-race-b-${suffix}`,
          provider: 'SANDBOX',
        }),
    ]);
    const statuses = [raceRes1.status, raceRes2.status].sort();
    expect(statuses).toEqual([201, 409]);
    const winnerRes = raceRes1.status === 201 ? raceRes1 : raceRes2;
    const loserRes = raceRes1.status === 409 ? raceRes1 : raceRes2;
    expect(loserRes.body.code).toBe('FARM_DATE_ALREADY_BOOKED');

    // Public availability marks ALL slots on that farm-date as bookedOnDate=true with 0 remainingSeats
    const lockedAvail = await request(server)
      .get(`/public/farms/${farmSlug}/availability`)
      .expect(200);
    expect(lockedAvail.body.bookedDates).toContain(slotDateShared);
    const sharedSlotsPublic = (
      lockedAvail.body.slots as Array<{ slotDate: string; bookedOnDate: boolean; remainingSeats: number; bookable: boolean }>
    ).filter((s) => s.slotDate.startsWith(slotDateShared));
    expect(sharedSlotsPublic).toHaveLength(2);
    expect(sharedSlotsPublic.every((s) => s.bookedOnDate && s.remainingSeats === 0 && !s.bookable)).toBe(true);

    // Winner retrying same farm-date with a new idempotencyKey gets 409 DUPLICATE_PENDING_BOOKING with existingBooking
    const winnerToken = winnerRes === raceRes1 ? cust1Token : cust2Token;
    const otherToken = winnerRes === raceRes1 ? cust2Token : cust1Token;
    const dupRes = await request(server)
      .post('/customer/bookings')
      .set('Authorization', `Bearer ${winnerToken}`)
      .send({
        farmId,
        experienceId,
        slotId: slotExp1Shared.body.id,
        guestCount: 1,
        idempotencyKey: `idem-dup-${suffix}`,
        provider: 'SANDBOX',
      })
      .expect(409);
    expect(dupRes.body.code).toBe('DUPLICATE_PENDING_BOOKING');
    expect(dupRes.body.details.existingBooking.id).toBe(winnerRes.body.booking.id);

    // Concurrent idempotent replay creates only 1 booking
    const slotReplayDate = await request(server)
      .post(`/owner/farms/${farmId}/slots`)
      .set('Authorization', `Bearer ${farmerToken}`)
      .send({
        experienceId,
        slotDate: '2027-07-12',
        startTime: '09:00',
        endTime: '12:00',
        totalCapacity: 4,
      })
      .expect(201);
    const sameIdemKey = `idem-conc-${suffix}`;
    const [idemConA, idemConB] = await Promise.all([
      request(server)
        .post('/customer/bookings')
        .set('Authorization', `Bearer ${otherToken}`)
        .send({
          farmId,
          experienceId,
          slotId: slotReplayDate.body.id,
          guestCount: 2,
          idempotencyKey: sameIdemKey,
          provider: 'SANDBOX',
        }),
      request(server)
        .post('/customer/bookings')
        .set('Authorization', `Bearer ${otherToken}`)
        .send({
          farmId,
          experienceId,
          slotId: slotReplayDate.body.id,
          guestCount: 2,
          idempotencyKey: sameIdemKey,
          provider: 'SANDBOX',
        }),
    ]);
    expect([idemConA.status, idemConB.status]).toEqual([201, 201]);
    expect(idemConA.body.booking.id).toBe(idemConB.body.booking.id);

    // Reusing same idempotencyKey with a DIFFERENT payload returns 409 IDEMPOTENCY_KEY_REUSED
    await request(server)
      .post('/customer/bookings')
      .set('Authorization', `Bearer ${otherToken}`)
      .send({
        farmId,
        experienceId,
        slotId: slotReplayDate.body.id,
        guestCount: 3,
        idempotencyKey: sameIdemKey,
        provider: 'SANDBOX',
      })
      .expect(409);

    // Sweeper racing cancellation + expiry + payment release -> seats released at most once
    await prisma.booking.update({
      where: { id: winnerRes.body.booking.id },
      data: { expiresAt: new Date(Date.now() - 60_000) },
    });
    const [sweepRes, cancelRaceRes] = await Promise.all([
      bookingExpiryService.runExpiry({ bookingId: winnerRes.body.booking.id }),
      request(server)
        .post(`/customer/bookings/${winnerRes.body.booking.id}/cancel`)
        .set('Authorization', `Bearer ${winnerToken}`)
        .send({ reason: 'Racing cancel vs expiry' }),
    ]);
    // Either sweeper expired first (cancel returns 409) or cancel won (sweeper returns 0)
    expect(sweepRes === 1 ? cancelRaceRes.status === 409 : cancelRaceRes.status === 200).toBe(true);
    const sharedSlot1After = await prisma.availabilitySlot.findUniqueOrThrow({
      where: { id: slotExp1Shared.body.id },
    });
    const sharedSlot2After = await prisma.availabilitySlot.findUniqueOrThrow({
      where: { id: slotExp2Shared.body.id },
    });
    expect(sharedSlot1After.bookedSeats).toBe(0);
    expect(sharedSlot2After.bookedSeats).toBe(0);

    // If winner hold expired, force EXPIRED check for re-hold cooldown & verify other customer can book date immediately
    if (sweepRes === 1) {
      await request(server)
        .post(`/customer/bookings/${winnerRes.body.booking.id}/pay-sandbox`)
        .set('Authorization', `Bearer ${winnerToken}`)
        .send({ outcome: 'CAPTURED' })
        .expect(409);

      const cooldownRes = await request(server)
        .post('/customer/bookings')
        .set('Authorization', `Bearer ${winnerToken}`)
        .send({
          farmId,
          experienceId,
          slotId: slotExp1Shared.body.id,
          guestCount: 1,
          idempotencyKey: `idem-cooldown-${suffix}`,
          provider: 'SANDBOX',
        })
        .expect(409);
      expect(cooldownRes.body.code).toBe('REHOLD_COOLDOWN');
    }

    // Other customer (different user) can immediately book the released shared date
    await request(server)
      .post('/customer/bookings')
      .set('Authorization', `Bearer ${otherToken}`)
      .send({
        farmId,
        experienceId: experience2Id,
        slotId: slotExp2Shared.body.id,
        guestCount: 1,
        idempotencyKey: `idem-reopen-${suffix}`,
        provider: 'SANDBOX',
      })
      .expect(201);

    // Max 3 active unpaid holds per customer (otherToken now holds slotReplayDate + slotExp2Shared = 2 holds)
    const holdSlot3 = await request(server)
      .post(`/owner/farms/${farmId}/slots`)
      .set('Authorization', `Bearer ${farmerToken}`)
      .send({
        experienceId,
        slotDate: '2027-07-14',
        startTime: '09:00',
        endTime: '11:00',
        totalCapacity: 4,
      })
      .expect(201);
    const holdSlot4 = await request(server)
      .post(`/owner/farms/${farmId}/slots`)
      .set('Authorization', `Bearer ${farmerToken}`)
      .send({
        experienceId,
        slotDate: '2027-07-16',
        startTime: '09:00',
        endTime: '11:00',
        totalCapacity: 4,
      })
      .expect(201);

    await request(server)
      .post('/customer/bookings')
      .set('Authorization', `Bearer ${otherToken}`)
      .send({
        farmId,
        experienceId,
        slotId: holdSlot3.body.id,
        guestCount: 1,
        idempotencyKey: `idem-hold3-${suffix}`,
        provider: 'SANDBOX',
      })
      .expect(201);

    const hold4Res = await request(server)
      .post('/customer/bookings')
      .set('Authorization', `Bearer ${otherToken}`)
      .send({
        farmId,
        experienceId,
        slotId: holdSlot4.body.id,
        guestCount: 1,
        idempotencyKey: `idem-hold4-${suffix}`,
        provider: 'SANDBOX',
      })
      .expect(409);
    expect(hold4Res.body.code).toBe('HOLD_LIMIT_REACHED');

    // Sandbox payment guard: disabled when PAYMENTS_SANDBOX_ENABLED=false, and forbidden in production boot
    const prevSandboxFlag = process.env['PAYMENTS_SANDBOX_ENABLED'];
    process.env['PAYMENTS_SANDBOX_ENABLED'] = 'false';
    try {
      await request(server)
        .post(`/customer/bookings/${idemConA.body.booking.id}/pay-sandbox`)
        .set('Authorization', `Bearer ${otherToken}`)
        .send({ outcome: 'CAPTURED' })
        .expect(403);
    } finally {
      if (prevSandboxFlag === undefined) {
        delete process.env['PAYMENTS_SANDBOX_ENABLED'];
      } else {
        process.env['PAYMENTS_SANDBOX_ENABLED'] = prevSandboxFlag;
      }
    }
    expect(() =>
      loadApiEnv({ ...process.env, NODE_ENV: 'production', PAYMENTS_SANDBOX_ENABLED: 'true' })
    ).toThrow(/PAYMENTS_SANDBOX_ENABLED/);

    // Customer profile GET/PATCH & RBAC isolation
    await request(server)
      .get('/customer/profile')
      .set('Authorization', `Bearer ${farmerToken}`)
      .expect(403);
    const custProfileRes = await request(server)
      .get('/customer/profile')
      .set('Authorization', `Bearer ${cust1Token}`)
      .expect(200);
    expect(custProfileRes.body.phoneEditable).toBe(false);

    const updatedProfileRes = await request(server)
      .patch('/customer/profile')
      .set('Authorization', `Bearer ${cust1Token}`)
      .send({ fullName: 'Asha Sundaram', preferredLocale: 'ta' })
      .expect(200);
    expect(updatedProfileRes.body.fullName).toBe('Asha Sundaram');
    expect(updatedProfileRes.body.preferredLocale).toBe('ta');

    // 10. Customer Phone OTP Verification (disabled vs fake adapter, wrong OTP, replay rejection)
    const prevSmsProvider = process.env['SMS_PROVIDER'];
    await prismaService.client!.platformCommercialConfig.update({ where: { id: 'default' }, data: { smsOtpEnabled: true } });
    process.env['SMS_PROVIDER'] = 'disabled';
    try {
      const disabledProfileRes = await request(server)
        .get('/customer/profile')
        .set('Authorization', `Bearer ${cust1Token}`)
        .expect(200);
      expect(disabledProfileRes.body.phoneEditable).toBe(false);
      await request(server)
        .post('/customer/profile/phone/request-otp')
        .set('Authorization', `Bearer ${cust1Token}`)
        .send({ phone: '+919876500111' })
        .expect(503);
    } finally {
      if (prevSmsProvider === undefined) delete process.env['SMS_PROVIDER'];
      else process.env['SMS_PROVIDER'] = prevSmsProvider;
    }

    process.env['SMS_PROVIDER'] = 'fake';
    const newCustomerPhone = `+9198900${suffix.slice(-5)}`;
    try {
      await request(server)
        .post('/customer/profile/phone/request-otp')
        .set('Authorization', `Bearer ${cust1Token}`)
        .send({ phone: newCustomerPhone })
        .expect(200);

      const lastSms = smsService.fakeAdapter.sentMessages[smsService.fakeAdapter.sentMessages.length - 1];
      expect(lastSms?.toE164).toBe(newCustomerPhone);
      const otpMatch = lastSms?.message.match(/\b(\d{6})\b/);
      expect(otpMatch?.[1]).toBeTruthy();
      const otpCode = otpMatch![1]!;

      // Wrong OTP rejected and phone unchanged
      await request(server)
        .post('/customer/profile/phone/verify')
        .set('Authorization', `Bearer ${cust1Token}`)
        .send({ phone: newCustomerPhone, otp: '000000' })
        .expect(400);

      // Valid OTP updates phone & sets phoneVerifiedAt
      const phoneVerifiedRes = await request(server)
        .post('/customer/profile/phone/verify')
        .set('Authorization', `Bearer ${cust1Token}`)
        .send({ phone: newCustomerPhone, otp: otpCode })
        .expect(200);
      expect(phoneVerifiedRes.body.phone).toBe(newCustomerPhone);
      expect(phoneVerifiedRes.body.phoneVerifiedAt).not.toBeNull();

      // Replaying the same OTP fails
      await request(server)
        .post('/customer/profile/phone/verify')
        .set('Authorization', `Bearer ${cust1Token}`)
        .send({ phone: newCustomerPhone, otp: otpCode })
        .expect(400);
    } finally {
      await prismaService.client!.platformCommercialConfig.update({ where: { id: 'default' }, data: { smsOtpEnabled: false } });
      if (prevSmsProvider === undefined) delete process.env['SMS_PROVIDER'];
      else process.env['SMS_PROVIDER'] = prevSmsProvider;
    }

    // Fresh customer for sections 11 & 12 (independent of section 10's MAX_ACTIVE_HOLDS=3 holds)
    const cust3Reg = await request(server)
      .post('/auth/register')
      .send({
        role: 'CUSTOMER',
        email: `p2-cust3-${suffix}@example.test`,
        fullName: 'Meera Online Visitor',
        password: 'CustPass!123',
      })
      .expect(201);
    createdUserIds.push(cust3Reg.body.user.id);
    const cust3Token = cust3Reg.body.accessToken as string;
    await prismaService.client!.user.update({ where: { id: cust3Reg.body.user.id }, data: { emailVerifiedAt: new Date() } });

    // D-042 Phase 3 customer plans, host quote, ownership isolation and trip ordering.
    await prisma.farm.update({ where: { id: farmId }, data: { groupVisitSuitable: true } });
    const tripRes = await request(server)
      .post('/customer/trips')
      .set('Authorization', `Bearer ${cust1Token}`)
      .send({ title: `School holiday route ${suffix}` })
      .expect(201);
    const tripId = tripRes.body.id as string;
    const [tripStop1, tripStop2] = await Promise.all([
      request(server).post(`/customer/trips/${tripId}/stops`).set('Authorization', `Bearer ${cust1Token}`).send({ farmId }).expect(201),
      request(server).post(`/customer/trips/${tripId}/stops`).set('Authorization', `Bearer ${cust1Token}`).send({ farmId, plannedDate: '2027-09-20' }).expect(201),
    ]);
    expect(new Set([tripStop1.body.sortOrder, tripStop2.body.sortOrder]).size).toBe(2);
    await request(server)
      .post(`/customer/trips/${tripId}/stops`)
      .set('Authorization', `Bearer ${cust2Token}`)
      .send({ farmId })
      .expect(404);
    await request(server)
      .post(`/customer/trips/${tripId}/reorder`)
      .set('Authorization', `Bearer ${cust2Token}`)
      .send({ stopIds: [tripStop2.body.id, tripStop1.body.id] })
      .expect(404);
    const reorderedTrip = await request(server)
      .post(`/customer/trips/${tripId}/reorder`)
      .set('Authorization', `Bearer ${cust1Token}`)
      .send({ stopIds: [tripStop2.body.id, tripStop1.body.id] })
      .expect(201);
    expect(reorderedTrip.body.stops.map((stop: { id: string }) => stop.id)).toEqual([tripStop2.body.id, tripStop1.body.id]);
    expect((await request(server).get('/customer/trips').set('Authorization', `Bearer ${cust2Token}`).expect(200)).body).toHaveLength(0);

    const groupRequest = await request(server)
      .post('/customer/group-program-requests')
      .set('Authorization', `Bearer ${cust1Token}`)
      .send({ farmId, programType: 'SCHOOL', preferredStartDate: '2027-09-20', preferredEndDate: '2027-09-21', estimatedGuests: 24, requirements: 'Lunch and farm learning' })
      .expect(201);
    expect((await request(server).get('/customer/group-program-requests').set('Authorization', `Bearer ${cust2Token}`).expect(200)).body).toHaveLength(0);
    await request(server)
      .get(`/owner/farms/${farmId}/group-program-requests`)
      .set('Authorization', `Bearer ${cust2Token}`)
      .expect(403);
    const hostRequests = await request(server)
      .get(`/owner/farms/${farmId}/group-program-requests`)
      .set('Authorization', `Bearer ${farmerToken}`)
      .expect(200);
    expect(hostRequests.body.some((row: { id: string }) => row.id === groupRequest.body.id)).toBe(true);
    const [grpSlot1, grpSlot2] = await Promise.all([
      request(server).post(`/owner/farms/${farmId}/slots`).set('Authorization', `Bearer ${farmerToken}`).send({ experienceId, slotDate: '2027-09-20', startTime: '09:00', endTime: '17:00', totalCapacity: 30 }).expect(201),
      request(server).post(`/owner/farms/${farmId}/slots`).set('Authorization', `Bearer ${farmerToken}`).send({ experienceId, slotDate: '2027-09-21', startTime: '09:00', endTime: '17:00', totalCapacity: 30 }).expect(201),
    ]);
    await request(server)
      .post(`/owner/farms/group-program-requests/${groupRequest.body.id}/respond`)
      .set('Authorization', `Bearer ${farmerToken}`)
      .send({ decision: 'QUOTE', quotedTotalPaise: 48_000, slotIds: [grpSlot1.body.id, grpSlot2.body.id], hostNotes: 'Includes lunch for 24 students' })
      .expect(201);
    await request(server)
      .post(`/customer/group-program-requests/${groupRequest.body.id}/accept`)
      .set('Authorization', `Bearer ${cust2Token}`)
      .expect(403);
    const acceptedGroup = await request(server)
      .post(`/customer/group-program-requests/${groupRequest.body.id}/accept`)
      .set('Authorization', `Bearer ${cust1Token}`)
      .expect(201);
    expect(acceptedGroup.body.status).toBe('ACCEPTED');

    // Pay on Arrival: two active reservations allowed, the third is refused.
    const capCustomer = await request(server).post('/auth/register').send({ role: 'CUSTOMER', email: `arrival-cap-${suffix}@example.test`, fullName: 'Cap Test', password: 'CustPass!123' }).expect(201);
    createdUserIds.push(capCustomer.body.user.id);
    await prisma.user.update({ where: { id: capCustomer.body.user.id }, data: { emailVerifiedAt: new Date() } });
    const arrivalDates = ['2027-09-01', '2027-09-03', '2027-09-05'];
    const arrivalSlots = [] as Array<{ id: string }>;
    for (const slotDate of arrivalDates) {
      const created = await request(server).post(`/owner/farms/${farmId}/slots`).set('Authorization', `Bearer ${farmerToken}`).send({ experienceId, slotDate, startTime: '09:00', endTime: '11:00', totalCapacity: 4 }).expect(201);
      arrivalSlots.push(created.body as { id: string });
    }
    await prisma.platformCommercialConfig.update({ where: { id: 'default' }, data: { payOnArrivalEnabled: true, payOnArrivalMaxActivePerCustomer: 2, payOnArrivalNoShowGraceHours: 2 } });
    try {
      const capResults = await Promise.all(arrivalSlots.map((slot, index) => request(server).post('/customer/bookings').set('Authorization', `Bearer ${capCustomer.body.accessToken}`).send({ farmId, experienceId, slotId: slot.id, guestCount: 1, idempotencyKey: `arrival-cap-${index}-${suffix}`, provider: 'OFFLINE' })));
      expect(capResults.map((result) => result.status).sort()).toEqual([201, 201, 409]);
      const capDenied = capResults.find((result) => result.status === 409);
      expect(capDenied?.body.code).toBe('PAY_ON_ARRIVAL_LIMIT_REACHED');
    } finally {
      await prisma.platformCommercialConfig.update({ where: { id: 'default' }, data: { payOnArrivalEnabled: false } });
    }

    // No-show deadline is inclusive at slot end + exactly two hours, releasing seats/payment/pass.
    const noShowCustomer = await request(server).post('/auth/register').send({ role: 'CUSTOMER', email: `arrival-noshow-${suffix}@example.test`, fullName: 'No Show Test', password: 'CustPass!123' }).expect(201);
    createdUserIds.push(noShowCustomer.body.user.id);
    await prisma.user.update({ where: { id: noShowCustomer.body.user.id }, data: { emailVerifiedAt: new Date() } });
    const noShowSlot = await request(server).post(`/owner/farms/${farmId}/slots`).set('Authorization', `Bearer ${farmerToken}`).send({ experienceId, slotDate: '2027-09-08', startTime: '09:00', endTime: '11:00', totalCapacity: 4 }).expect(201);
    await prisma.platformCommercialConfig.update({ where: { id: 'default' }, data: { payOnArrivalEnabled: true, payOnArrivalNoShowGraceHours: 2 } });
    const noShowBooking = await request(server).post('/customer/bookings').set('Authorization', `Bearer ${noShowCustomer.body.accessToken}`).send({ farmId, experienceId, slotId: noShowSlot.body.id, guestCount: 2, idempotencyKey: `arrival-noshow-${suffix}`, provider: 'OFFLINE' }).expect(201);
    const noShowDeadline = new Date(`${noShowBooking.body.booking.slotDate.slice(0, 10)}T${noShowSlot.body.endTime}:00+05:30`);
    noShowDeadline.setTime(noShowDeadline.getTime() + 2 * 60 * 60_000);
    try {
      vi.useFakeTimers();
      vi.setSystemTime(noShowDeadline.getTime() - 1);
      expect(await bookingExpiryService.runExpiry({ bookingId: noShowBooking.body.booking.id }, prisma)).toBe(0);
      vi.setSystemTime(noShowDeadline);
      expect(await bookingExpiryService.runExpiry({ bookingId: noShowBooking.body.booking.id }, prisma)).toBe(1);
      const expired = await prisma.booking.findUniqueOrThrow({ where: { id: noShowBooking.body.booking.id }, include: { payments: true, qrPass: true } });
      expect(expired.status).toBe('EXPIRED');
      expect(expired.payments[0]?.status).toBe('FAILED');
      expect(expired.qrPass?.status).toBe('REVOKED');
      expect((await prisma.availabilitySlot.findUniqueOrThrow({ where: { id: noShowSlot.body.id } })).bookedSeats).toBe(0);
    } finally {
      vi.useRealTimers();
      await prisma.platformCommercialConfig.update({ where: { id: 'default' }, data: { payOnArrivalEnabled: false, payOnArrivalNoShowGraceHours: 2 } });
    }

    // 11. Offline pending foundation + authorized receipt reconciliation (and disabled guard)
    const offlineSlot = await request(server)
      .post(`/owner/farms/${farmId}/slots`)
      .set('Authorization', `Bearer ${farmerToken}`)
      .send({
        experienceId,
        slotDate: '2027-08-05',
        startTime: '09:00',
        endTime: '11:00',
        totalCapacity: 4,
      })
      .expect(201);

    await prismaService.client!.platformCommercialConfig.update({ where: { id: 'default' }, data: { payOnArrivalEnabled: false } });
    await request(server)
      .post('/customer/bookings')
      .set('Authorization', `Bearer ${cust3Token}`)
      .send({
        farmId,
        experienceId,
        slotId: offlineSlot.body.id,
        guestCount: 1,
        idempotencyKey: `idem-off-disabled-${suffix}`,
        provider: 'OFFLINE',
      })
      .expect(403);

    await prismaService.client!.platformCommercialConfig.update({ where: { id: 'default' }, data: { payOnArrivalEnabled: true } });
    try {
      const offBook = await request(server)
        .post('/customer/bookings')
        .set('Authorization', `Bearer ${cust3Token}`)
        .send({
          farmId,
          experienceId,
          slotId: offlineSlot.body.id,
          guestCount: 1,
          idempotencyKey: `idem-off-ok-${suffix}`,
          provider: 'OFFLINE',
        })
        .expect(201);
      expect(offBook.body.booking.status).toBe('ARRIVAL_RESERVED');
      expect(offBook.body.payment.provider).toBe('OFFLINE');
      expect(offBook.body.payment.status).toBe('CREATED');

      // Scanning a future-date ARRIVAL_RESERVED pass allows advance collection only and keeps check-in locked until visit date
      const arrivalVerify = await request(server)
        .post('/ops/qr/verify')
        .set('Authorization', `Bearer ${farmerToken}`)
        .send({
          passCode: offBook.body.booking.qrPass.passCode,
          signature: offBook.body.booking.qrPass.signature,
        })
        .expect(200);
      expect(arrivalVerify.body.valid).toBe(false);
      expect(arrivalVerify.body.tooEarlyForCheckIn).toBe(true);
      expect(arrivalVerify.body.requiresArrivalPayment).toBe(true);
      expect(arrivalVerify.body.nextAction).toBe('COLLECT_ARRIVAL_ONLY');

      const arrivalEarlyCheckIn = await request(server)
        .post('/ops/qr/check-in')
        .set('Authorization', `Bearer ${farmerToken}`)
        .send({
          passCode: offBook.body.booking.qrPass.passCode,
          signature: offBook.body.booking.qrPass.signature,
        })
        .expect(409);
      expect(arrivalEarlyCheckIn.body.code).toBe('QR_PASS_NOT_YET_VALID');

      // Booking picker + details endpoints (used by QR fallback & Eye popup) omit signatures and customer contact info for owners
      const gateListRes = await request(server)
        .get('/ops/qr/bookings?scope=active')
        .set('Authorization', `Bearer ${farmerToken}`)
        .expect(200);
      const pickedItem = gateListRes.body.items.find(
        (b: { id: string }) => b.id === offBook.body.booking.id
      );
      expect(pickedItem).toBeTruthy();
      expect(pickedItem.qrPass.signature).toBeUndefined();
      expect(pickedItem.customer.email).toBeUndefined();

      const gateDetailRes = await request(server)
        .get(`/ops/qr/bookings/${offBook.body.booking.id}`)
        .set('Authorization', `Bearer ${farmerToken}`)
        .expect(200);
      expect(gateDetailRes.body.booking.customer.email).toBeUndefined();
      expect(gateDetailRes.body.gate.valid).toBe(false);
      expect(gateDetailRes.body.gate.tooEarlyForCheckIn).toBe(true);
      expect(gateDetailRes.body.gate.requiresArrivalPayment).toBe(true);
      expect(gateDetailRes.body.gate.nextAction).toBe('COLLECT_ARRIVAL_ONLY');

      // Admin receives customer contact details in modal detail; in-district Staff omits email/phone; Customers are rejected (403)
      const adminGateDetailRes = await request(server)
        .get(`/ops/qr/bookings/${offBook.body.booking.id}`)
        .set('Authorization', `Bearer ${admin.token}`)
        .expect(200);
      expect(adminGateDetailRes.body.booking.customer.email).toBeTruthy();

      const staffGateDetailRes = await request(server)
        .get(`/ops/qr/bookings/${offBook.body.booking.id}`)
        .set('Authorization', `Bearer ${staff.token}`)
        .expect(200);
      expect(staffGateDetailRes.body.booking.customer.email).toBeUndefined();
      expect(staffGateDetailRes.body.booking.customer.phone).toBeUndefined();

      // Unauthenticated and non-gate roles are rejected
      await request(server).get('/ops/qr/bookings').expect(401);
      await request(server).get(`/ops/qr/bookings/${offBook.body.booking.id}`).expect(401);

      await request(server)
        .get('/ops/qr/bookings')
        .set('Authorization', `Bearer ${cust3Token}`)
        .expect(403);

      // Other farmer cannot see Farmer 1's bookings or query their farm/booking directly
      const otherFarmerReg = await request(server)
        .post('/farmer/register')
        .send({
          email: `p2-other-farmer-${suffix}@example.test`,
          phone: `+9186000${suffix.slice(-5)}9`,
          password: 'FarmerPass!123',
          displayName: 'Other Farm Owner',
          acceptedTerms: true,
        })
        .expect(201);
      createdUserIds.push(otherFarmerReg.body.user.id as string);
      const otherFarmerToken = otherFarmerReg.body.accessToken as string;

      const otherFarmerList = await request(server)
        .get('/ops/qr/bookings?scope=active')
        .set('Authorization', `Bearer ${otherFarmerToken}`)
        .expect(200);
      expect(
        otherFarmerList.body.items.some((b: { id: string }) => b.id === offBook.body.booking.id)
      ).toBe(false);
      await request(server)
        .get(`/ops/qr/bookings?farmId=${farmId}`)
        .set('Authorization', `Bearer ${otherFarmerToken}`)
        .expect(403);
      await request(server)
        .get(`/ops/qr/bookings/${offBook.body.booking.id}`)
        .set('Authorization', `Bearer ${otherFarmerToken}`)
        .expect(403);
      await request(server)
        .post(`/ops/qr/bookings/${offBook.body.booking.id}/verify`)
        .set('Authorization', `Bearer ${otherFarmerToken}`)
        .expect(403);

      // Unified /owner/bookings and enriched /owner/farms/:id/slots honor farm ownership & whole-farm date locking
      const ownerAllBookingsRes = await request(server)
        .get('/owner/bookings')
        .set('Authorization', `Bearer ${farmerToken}`)
        .expect(200);
      expect(
        ownerAllBookingsRes.body.items.some((b: { id: string }) => b.id === offBook.body.booking.id)
      ).toBe(true);

      const otherOwnerAllRes = await request(server)
        .get('/owner/bookings')
        .set('Authorization', `Bearer ${otherFarmerToken}`)
        .expect(200);
      expect(otherOwnerAllRes.body.items).toHaveLength(0);

      await request(server)
        .get(`/owner/bookings?farmId=${farmId}`)
        .set('Authorization', `Bearer ${otherFarmerToken}`)
        .expect(403);

      // Owner booking date filtering (fromDate/toDate) and overview summary isolation
      const ownerDateMatchRes = await request(server)
        .get('/owner/bookings?fromDate=2027-08-05&toDate=2027-08-05')
        .set('Authorization', `Bearer ${farmerToken}`)
        .expect(200);
      expect(
        ownerDateMatchRes.body.items.some((b: { id: string }) => b.id === offBook.body.booking.id)
      ).toBe(true);

      const ownerDateMissRes = await request(server)
        .get('/owner/bookings?fromDate=2027-08-06&toDate=2027-08-10')
        .set('Authorization', `Bearer ${farmerToken}`)
        .expect(200);
      expect(
        ownerDateMissRes.body.items.some((b: { id: string }) => b.id === offBook.body.booking.id)
      ).toBe(false);

      await request(server)
        .get('/owner/bookings?fromDate=2027-08-10&toDate=2027-08-05')
        .set('Authorization', `Bearer ${farmerToken}`)
        .expect(400);

      const ownerSummaryRes = await request(server)
        .get('/owner/bookings/summary')
        .set('Authorization', `Bearer ${farmerToken}`)
        .expect(200);
      expect(ownerSummaryRes.body.todayDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(ownerSummaryRes.body.upcomingVisitsCount).toBeGreaterThanOrEqual(1);
      expect(ownerSummaryRes.body.arrivalDueCount).toBeGreaterThanOrEqual(1);
      const summaryVisit = ownerSummaryRes.body.nextVisits.find(
        (v: { id: string }) => v.id === offBook.body.booking.id
      );
      expect(summaryVisit).toBeTruthy();
      expect(summaryVisit.customer.email).toBeUndefined();
      expect(summaryVisit.customer.phone).toBeUndefined();

      const otherSummaryRes = await request(server)
        .get('/owner/bookings/summary')
        .set('Authorization', `Bearer ${otherFarmerToken}`)
        .expect(200);
      expect(otherSummaryRes.body.todayVisitsCount).toBe(0);
      expect(otherSummaryRes.body.upcomingVisitsCount).toBe(0);
      expect(otherSummaryRes.body.arrivalDueCount).toBe(0);
      expect(otherSummaryRes.body.completedVisitsCount).toBe(0);
      expect(otherSummaryRes.body.nextVisits).toEqual([]);

      await request(server)
        .get('/owner/bookings/summary')
        .set('Authorization', `Bearer ${cust3Token}`)
        .expect(403);

      const ownerSlotsRes = await request(server)
        .get(`/owner/farms/${farmId}/slots`)
        .set('Authorization', `Bearer ${farmerToken}`)
        .expect(200);
      const matchedOffSlot = ownerSlotsRes.body.find((s: { id: string }) => s.id === offlineSlot.body.id);
      expect(matchedOffSlot).toBeTruthy();
      expect(matchedOffSlot.activeBookingCount).toBe(1);
      expect(matchedOffSlot.dateReservedByOtherExperience).toBe(false);

      // Staff without assignment to this district cannot see or verify this district's bookings
      const unassignedStaff = await createMfaUser(
        `p2-unassigned-staff-${suffix}@example.test`,
        staffRole.id
      );
      const unassignedStaffList = await request(server)
        .get('/ops/qr/bookings?scope=active')
        .set('Authorization', `Bearer ${unassignedStaff.token}`)
        .expect(200);
      expect(
        unassignedStaffList.body.items.some((b: { id: string }) => b.id === offBook.body.booking.id)
      ).toBe(false);
      await request(server)
        .get(`/ops/qr/bookings?farmId=${farmId}`)
        .set('Authorization', `Bearer ${unassignedStaff.token}`)
        .expect(403);
      await request(server)
        .get(`/ops/qr/bookings/${offBook.body.booking.id}`)
        .set('Authorization', `Bearer ${unassignedStaff.token}`)
        .expect(403);
      await request(server)
        .post(`/ops/qr/bookings/${offBook.body.booking.id}/verify`)
        .set('Authorization', `Bearer ${unassignedStaff.token}`)
        .expect(403);

      // Wrong gate collection amount rejected (400)
      await request(server)
        .post(`/ops/qr/collect-arrival/${offBook.body.booking.id}`)
        .set('Authorization', `Bearer ${farmerToken}`)
        .send({
          method: 'CASH',
          receiptReference: `REC-BAD-${suffix}`,
          amountPaise: 100,
          reason: 'Mismatched receipt test',
        })
        .expect(400);

      // Exact gate collection captures payment, confirms booking, and preserves QR pass
      const reconciled = await request(server)
        .post(`/ops/qr/collect-arrival/${offBook.body.booking.id}`)
        .set('Authorization', `Bearer ${farmerToken}`)
        .send({
          method: 'CASH',
          receiptReference: `REC-OK-${suffix}`,
          amountPaise: offBook.body.payment.amountPaise,
          reason: 'Verified cash deposit slip',
        })
        .expect(200);
      expect(reconciled.body.booking.status).toBe('CONFIRMED');
      expect(reconciled.body.booking.payments[0].status).toBe('CAPTURED');
      expect(reconciled.body.booking.qrPass.passCode).toBeTruthy();

      // Duplicate gate collection fails cleanly
      await request(server)
        .post(`/ops/qr/collect-arrival/${offBook.body.booking.id}`)
        .set('Authorization', `Bearer ${farmerToken}`)
        .send({
          method: 'CASH',
          receiptReference: `REC-DUP-${suffix}`,
          amountPaise: offBook.body.payment.amountPaise,
          receivedAt: new Date().toISOString(),
          reason: 'Duplicate receipt attempt',
        })
        .expect(409);

      // Advance verification & early check-in before visit date stays blocked even after advance Pay on Arrival payment
      const gateVerifyById = await request(server)
        .post(`/ops/qr/bookings/${offBook.body.booking.id}/verify`)
        .set('Authorization', `Bearer ${farmerToken}`)
        .expect(200);
      expect(gateVerifyById.body.valid).toBe(false);
      expect(gateVerifyById.body.tooEarlyForCheckIn).toBe(true);
      expect(gateVerifyById.body.nextAction).toBe('NONE');

      const futureCheckInById = await request(server)
        .post(`/ops/qr/bookings/${offBook.body.booking.id}/check-in`)
        .set('Authorization', `Bearer ${farmerToken}`)
        .expect(409);
      expect(futureCheckInById.body.code).toBe('QR_PASS_NOT_YET_VALID');

      // Same-day booking-based verify, arrival-required guard, check-in, and check-out flow on a today slot
      const todayFarmRes = await request(server)
        .post('/farmer/farms')
        .set('Authorization', `Bearer ${farmerToken}`)
        .send({ districtId: liveDistrict.id, name: `SameDay Gate Farm ${suffix}`, city: 'Siruvani' })
        .expect(201);
      const todayFarmId = todayFarmRes.body.id as string;
      createdFarmIds.push(todayFarmId);
      const todayPhoto = await request(server)
        .post(`/farmer/farms/${todayFarmId}/media`)
        .set('Authorization', `Bearer ${farmerToken}`)
        .attach('file', SAMPLE_JPEG, { filename: 'today-farm.jpg', contentType: 'image/jpeg' })
        .expect(201);
      await request(server).post(`/farmer/farms/${todayFarmId}/submit`).set('Authorization', `Bearer ${farmerToken}`).expect(200);
      await request(server).post(`/ops/farms/${todayFarmId}/start-review`).set('Authorization', `Bearer ${admin.token}`).send({}).expect(200);
      await request(server).patch(`/ops/farms/${todayFarmId}/media/${todayPhoto.body.id}/moderate`).set('Authorization', `Bearer ${admin.token}`).send({ status: 'APPROVED' }).expect(200);
      await request(server).post(`/ops/farms/${todayFarmId}/approve`).set('Authorization', `Bearer ${admin.token}`).send({}).expect(200);
      await request(server).post(`/admin/farms/${todayFarmId}/publish`).set('Authorization', `Bearer ${admin.token}`).send({}).expect(200);

      const todayExpRes = await request(server)
        .post(`/owner/farms/${todayFarmId}/experiences`)
        .set('Authorization', `Bearer ${farmerToken}`)
        .send({ titleEn: 'Evening Farm Walk', pricePerPersonPaise: 40_000, durationMinutes: 90, minGuests: 1, maxGuests: 6 })
        .expect(201);
      const todayGateSlot = await request(server)
        .post(`/owner/farms/${todayFarmId}/slots`)
        .set('Authorization', `Bearer ${farmerToken}`)
        .send({
          experienceId: todayExpRes.body.id,
          slotDate: todayIso,
          startTime: '22:00',
          endTime: '23:59',
          totalCapacity: 4,
        })
        .expect(201);
      const todayGateBook = await request(server)
        .post('/customer/bookings')
        .set('Authorization', `Bearer ${cust3Token}`)
        .send({
          farmId: todayFarmId,
          experienceId: todayExpRes.body.id,
          slotId: todayGateSlot.body.id,
          guestCount: 2,
          idempotencyKey: `idem-today-gate-${suffix}`,
          provider: 'OFFLINE',
        })
        .expect(201);

      const todayArrivalNeedRes = await request(server)
        .post(`/ops/qr/bookings/${todayGateBook.body.booking.id}/check-in`)
        .set('Authorization', `Bearer ${farmerToken}`)
        .expect(409);
      expect(todayArrivalNeedRes.body.code).toBe('ARRIVAL_PAYMENT_REQUIRED');

      await request(server)
        .post(`/ops/qr/collect-arrival/${todayGateBook.body.booking.id}`)
        .set('Authorization', `Bearer ${farmerToken}`)
        .send({
          method: 'CASH',
          receiptReference: `REC-TODAY-${suffix}`,
          amountPaise: todayGateBook.body.payment.amountPaise,
          reason: 'Collected at gate counter on visit day',
        })
        .expect(200);

      const todayVerifyById = await request(server)
        .post(`/ops/qr/bookings/${todayGateBook.body.booking.id}/verify`)
        .set('Authorization', `Bearer ${farmerToken}`)
        .expect(200);
      expect(todayVerifyById.body.valid).toBe(true);
      expect(todayVerifyById.body.nextAction).toBe('CHECK_IN');

      const gateCheckInById = await request(server)
        .post(`/ops/qr/bookings/${todayGateBook.body.booking.id}/check-in`)
        .set('Authorization', `Bearer ${farmerToken}`)
        .expect(200);
      expect(gateCheckInById.body.booking.status).toBe('CHECKED_IN');

      const gateCheckOutById = await request(server)
        .post(`/ops/qr/bookings/${todayGateBook.body.booking.id}/check-out`)
        .set('Authorization', `Bearer ${farmerToken}`)
        .expect(200);
      expect(gateCheckOutById.body.booking.status).toBe('COMPLETED');

      // Completed visits move from activeBookingCount to completedBookingCount and mark gate pass completed/closed
      const postCheckoutSlotsRes = await request(server)
        .get(`/owner/farms/${todayFarmId}/slots`)
        .set('Authorization', `Bearer ${farmerToken}`)
        .expect(200);
      const completedSlot = postCheckoutSlotsRes.body.find((s: { id: string }) => s.id === todayGateSlot.body.id);
      expect(completedSlot.activeBookingCount).toBe(0);
      expect(completedSlot.completedBookingCount).toBe(1);

      const postCheckoutDetailRes = await request(server)
        .get(`/ops/qr/bookings/${todayGateBook.body.booking.id}`)
        .set('Authorization', `Bearer ${farmerToken}`)
        .expect(200);
      expect(postCheckoutDetailRes.body.gate.valid).toBe(false);
      expect(postCheckoutDetailRes.body.gate.visitCompleted).toBe(true);
      expect(postCheckoutDetailRes.body.gate.nextAction).toBe('NONE');
    } finally {
      await prismaService.client!.platformCommercialConfig.update({ where: { id: 'default' }, data: { payOnArrivalEnabled: false } });
    }

    // 12. Razorpay Order Creation, Checkout Verify, Webhook Replay & Partial/Failed Provider Refunds
    const rzpSlot = await request(server)
      .post(`/owner/farms/${farmId}/slots`)
      .set('Authorization', `Bearer ${farmerToken}`)
      .send({
        experienceId,
        slotDate: '2027-08-12',
        startTime: '09:00',
        endTime: '11:00',
        totalCapacity: 4,
      })
      .expect(201);

    const prevRzpKeyId = process.env['RAZORPAY_KEY_ID'];
    const prevRzpSecret = process.env['RAZORPAY_KEY_SECRET'];
    const prevRzpWebhookSecret = process.env['RAZORPAY_WEBHOOK_SECRET'];
    process.env['RAZORPAY_KEY_ID'] = 'rzp_test_key_id';
    process.env['RAZORPAY_KEY_SECRET'] = 'rzp_test_key_secret_for_hmac';
    process.env['RAZORPAY_WEBHOOK_SECRET'] = 'rzp_test_webhook_secret';

    const razorpayPaymentStatusMock = 'captured';
    let razorpayPaymentAmountOverride: number | null = null;
    let razorpayRefundMode: 'fail' | 'pending' | 'processed' = 'fail';
    const rzpOrderId = `order_rzp_${suffix}`;
    const rzpPaymentId = `pay_rzp_${suffix}`;
    const rzpRefundId1 = `rfnd_rzp_1_${suffix}`;
    const rzpRefundId2 = `rfnd_rzp_2_${suffix}`;
    let refundCounter = 0;

    const originalFetch = globalThis.fetch.bind(globalThis);
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (!url.startsWith('https://api.razorpay.com/')) {
        return originalFetch(input, init);
      }
      if (url === 'https://api.razorpay.com/v1/orders' && (init?.method ?? 'GET') === 'POST') {
        const parsed = JSON.parse(String(init?.body ?? '{}')) as { amount: number; currency: string };
        return new Response(
          JSON.stringify({ id: rzpOrderId, amount: parsed.amount, currency: parsed.currency }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (url === `https://api.razorpay.com/v1/payments/${rzpPaymentId}` && (init?.method ?? 'GET') === 'GET') {
        return new Response(
          JSON.stringify({
            id: rzpPaymentId,
            order_id: rzpOrderId,
            amount: razorpayPaymentAmountOverride ?? 160_000,
            currency: 'INR',
            status: razorpayPaymentStatusMock,
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (url.endsWith('/refund') && init?.method === 'POST') {
        if (razorpayRefundMode === 'fail') {
          return new Response(JSON.stringify({ error: { description: 'Gateway timeout' } }), {
            status: 502,
            headers: { 'Content-Type': 'application/json' },
          });
        }
        refundCounter += 1;
        const rfndId = refundCounter === 1 ? rzpRefundId1 : rzpRefundId2;
        return new Response(
          JSON.stringify({
            id: rfndId,
            status: razorpayRefundMode,
            amount: JSON.parse(String(init?.body ?? '{}')).amount,
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (url.startsWith('https://api.razorpay.com/v1/refunds/')) {
        return new Response(JSON.stringify({ id: rzpRefundId1, status: 'processed' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return new Response('{}', { status: 404 });
    });

    try {
      const rzpBooking = await request(server)
        .post('/customer/bookings')
        .set('Authorization', `Bearer ${cust3Token}`)
        .send({
          farmId,
          experienceId,
          slotId: rzpSlot.body.id,
          guestCount: 2,
          idempotencyKey: `idem-rzp-${suffix}`,
          provider: 'RAZORPAY',
        })
        .expect(201);
      expect(rzpBooking.body.payment.providerOrderId).toBe(rzpOrderId);

      // Valid checkout payload
      const checkoutSession = await request(server)
        .post(`/customer/bookings/${rzpBooking.body.booking.id}/razorpay/checkout`)
        .set('Authorization', `Bearer ${cust3Token}`)
        .expect(200);
      expect(checkoutSession.body.orderId).toBe(rzpOrderId);

      // Invalid checkout signature rejected (403)
      await request(server)
        .post(`/customer/bookings/${rzpBooking.body.booking.id}/razorpay/verify`)
        .set('Authorization', `Bearer ${cust3Token}`)
        .send({
          razorpayOrderId: rzpOrderId,
          razorpayPaymentId: rzpPaymentId,
          razorpaySignature: '0'.repeat(64),
        })
        .expect(403);

      // Amount mismatch rejected (409)
      const validRzpSig = crypto
        .createHmac('sha256', process.env['RAZORPAY_KEY_SECRET']!)
        .update(`${rzpOrderId}|${rzpPaymentId}`)
        .digest('hex');
      razorpayPaymentAmountOverride = 500;
      await request(server)
        .post(`/customer/bookings/${rzpBooking.body.booking.id}/razorpay/verify`)
        .set('Authorization', `Bearer ${cust3Token}`)
        .send({
          razorpayOrderId: rzpOrderId,
          razorpayPaymentId: rzpPaymentId,
          razorpaySignature: validRzpSig,
        })
        .expect(409);

      // Valid Razorpay checkout verification confirms booking
      razorpayPaymentAmountOverride = rzpBooking.body.booking.totalPayablePaise;
      const rzpVerified = await request(server)
        .post(`/customer/bookings/${rzpBooking.body.booking.id}/razorpay/verify`)
        .set('Authorization', `Bearer ${cust3Token}`)
        .send({
          razorpayOrderId: rzpOrderId,
          razorpayPaymentId: rzpPaymentId,
          razorpaySignature: validRzpSig,
        })
        .expect(200);
      expect(rzpVerified.body.booking.status).toBe('CONFIRMED');

      // Raw-body Razorpay webhook invalid signature rejected (403) and duplicate X-Razorpay-Event-Id ignored idempotently
      const rzpEventId = `evt_rzp_${suffix}_1`;
      createdWebhookEventIds.push(rzpEventId);
      const rzpWebhookBody = JSON.stringify({
        event: 'payment.captured',
        payload: { payment: { entity: { id: rzpPaymentId, order_id: rzpOrderId } } },
      });
      await request(server)
        .post('/public/webhooks/payments/razorpay')
        .set('Content-Type', 'application/json')
        .set('x-razorpay-signature', 'bad_sig')
        .set('x-razorpay-event-id', rzpEventId)
        .send(rzpWebhookBody)
        .expect(403);

      const goodRzpWebhookSig = crypto
        .createHmac('sha256', process.env['RAZORPAY_WEBHOOK_SECRET']!)
        .update(rzpWebhookBody)
        .digest('hex');
      await request(server)
        .post('/public/webhooks/payments/razorpay')
        .set('Content-Type', 'application/json')
        .set('x-razorpay-signature', goodRzpWebhookSig)
        .set('x-razorpay-event-id', rzpEventId)
        .send(rzpWebhookBody)
        .expect(200);
      const dupRzpWebhook = await request(server)
        .post('/public/webhooks/payments/razorpay')
        .set('Content-Type', 'application/json')
        .set('x-razorpay-signature', goodRzpWebhookSig)
        .set('x-razorpay-event-id', rzpEventId)
        .send(rzpWebhookBody)
        .expect(200);
      expect(dupRzpWebhook.body.duplicateEvent).toBe(true);

      // Partial Refund 1: provider failure leaves refund FAILED (never fake PROCESSED)
      const partial1 = await request(server)
        .post(`/admin/finance/bookings/${rzpBooking.body.booking.id}/refunds`)
        .set('Authorization', `Bearer ${admin.token}`)
        .send({ amountPaise: 50_000, reason: 'Partial goodwill adjustment 1' })
        .expect(201);

      razorpayRefundMode = 'fail';
      await request(server)
        .post(`/admin/finance/refunds/${partial1.body.id}/process`)
        .set('Authorization', `Bearer ${admin.token}`)
        .send({ decision: 'PROCESSED', reason: 'Attempt refund 1' })
        .expect(503);
      const failedRefundRow = await prisma.refund.findUniqueOrThrow({
        where: { id: partial1.body.id },
      });
      expect(failedRefundRow.status).toBe('FAILED');
      expect(failedRefundRow.providerRefundId).toBeNull();

      // Retry refund 1 -> provider returns pending (APPROVED), then /sync completes to PROCESSED while payment stays CAPTURED
      razorpayRefundMode = 'pending';
      const pendingRefund = await request(server)
        .post(`/admin/finance/refunds/${partial1.body.id}/process`)
        .set('Authorization', `Bearer ${admin.token}`)
        .send({ decision: 'PROCESSED', reason: 'Retry refund 1' })
        .expect(200);
      expect(pendingRefund.body.status).toBe('APPROVED');
      expect(pendingRefund.body.providerRefundId).toBe(rzpRefundId1);

      const syncedRefund = await request(server)
        .post(`/admin/finance/refunds/${partial1.body.id}/sync`)
        .set('Authorization', `Bearer ${admin.token}`)
        .expect(200);
      expect(syncedRefund.body.status).toBe('PROCESSED');

      const paymentAfterPartial = await prisma.payment.findUniqueOrThrow({
        where: { id: rzpBooking.body.payment.id },
      });
      expect(paymentAfterPartial.status).toBe('CAPTURED');

      // Attempting another refund exceeding remaining balance fails (400)
      await request(server)
        .post(`/admin/finance/bookings/${rzpBooking.body.booking.id}/refunds`)
        .set('Authorization', `Bearer ${admin.token}`)
        .send({
          amountPaise: rzpBooking.body.booking.totalPayablePaise,
          reason: 'Exceeds remaining refundable amount',
        })
        .expect(400);

      // Refunding exact remaining balance transitions payment to REFUNDED
      const remainingPaise = rzpBooking.body.booking.totalPayablePaise - 50_000;
      const partial2 = await request(server)
        .post(`/admin/finance/bookings/${rzpBooking.body.booking.id}/refunds`)
        .set('Authorization', `Bearer ${admin.token}`)
        .send({ amountPaise: remainingPaise, reason: 'Remaining full refund' })
        .expect(201);
      razorpayRefundMode = 'processed';
      const processed2 = await request(server)
        .post(`/admin/finance/refunds/${partial2.body.id}/process`)
        .set('Authorization', `Bearer ${admin.token}`)
        .send({ decision: 'PROCESSED', reason: 'Complete remaining refund' })
        .expect(200);
      expect(processed2.body.status).toBe('PROCESSED');

      const paymentAfterFull = await prisma.payment.findUniqueOrThrow({
        where: { id: rzpBooking.body.payment.id },
      });
      expect(paymentAfterFull.status).toBe('REFUNDED');

      // 13. Owner Created-Slot Edit: empty edit, IDOR protection, active-booking capacity-only guard, and completed-slot lock
      const editableSlotRes = await request(server)
        .post(`/owner/farms/${farmId}/slots`)
        .set('Authorization', `Bearer ${farmerToken}`)
        .send({
          experienceId,
          slotDate: '2027-08-20',
          startTime: '09:00',
          endTime: '11:00',
          totalCapacity: 4,
        })
        .expect(201);

      // Empty slot can edit date, start/end times, and capacity cleanly
      const updatedEmptySlot = await request(server)
        .patch(`/owner/slots/${editableSlotRes.body.id}`)
        .set('Authorization', `Bearer ${farmerToken}`)
        .send({
          slotDate: '2027-08-22',
          startTime: '10:00',
          endTime: '12:30',
          totalCapacity: 8,
        })
        .expect(200);
      expect(updatedEmptySlot.body.slotDate.slice(0, 10)).toBe('2027-08-22');
      expect(updatedEmptySlot.body.startTime).toBe('10:00');
      expect(updatedEmptySlot.body.endTime).toBe('12:30');
      expect(updatedEmptySlot.body.totalCapacity).toBe(8);

      // Cross-owner slot edit rejected (403) & customer role rejected (403)
      const strangerReg = await request(server)
        .post('/farmer/register')
        .send({
          email: `p2-slot-stranger-${suffix}@example.test`,
          phone: `+9186000${suffix.slice(-5)}8`,
          password: 'FarmerPass!123',
          displayName: 'Stranger Owner',
          acceptedTerms: true,
        })
        .expect(201);
      createdUserIds.push(strangerReg.body.user.id as string);
      await request(server)
        .patch(`/owner/slots/${editableSlotRes.body.id}`)
        .set('Authorization', `Bearer ${strangerReg.body.accessToken}`)
        .send({ totalCapacity: 10 })
        .expect(403);
      await request(server)
        .patch(`/owner/slots/${editableSlotRes.body.id}`)
        .set('Authorization', `Bearer ${cust3Token}`)
        .send({ totalCapacity: 10 })
        .expect(403);

      // Active booked slot locks schedule changes (409) while allowing capacity adjustment >= bookedSeats
      const activeBookOnEdited = await request(server)
        .post('/customer/bookings')
        .set('Authorization', `Bearer ${cust3Token}`)
        .send({
          farmId,
          experienceId,
          slotId: editableSlotRes.body.id,
          guestCount: 3,
          idempotencyKey: `idem-edit-slot-${suffix}`,
          provider: 'SANDBOX',
        })
        .expect(201);
      expect(activeBookOnEdited.body.booking.slotId).toBe(editableSlotRes.body.id);

      const scheduleBlocked = await request(server)
        .patch(`/owner/slots/${editableSlotRes.body.id}`)
        .set('Authorization', `Bearer ${farmerToken}`)
        .send({ slotDate: '2027-08-23', startTime: '11:00', endTime: '13:00' })
        .expect(409);
      expect(scheduleBlocked.body.code).toBe('SLOT_HAS_ACTIVE_BOOKINGS');

      await request(server)
        .patch(`/owner/slots/${editableSlotRes.body.id}`)
        .set('Authorization', `Bearer ${farmerToken}`)
        .send({ totalCapacity: 2 })
        .expect(400);

      const capacityUpdated = await request(server)
        .patch(`/owner/slots/${editableSlotRes.body.id}`)
        .set('Authorization', `Bearer ${farmerToken}`)
        .send({ totalCapacity: 12 })
        .expect(200);
      expect(capacityUpdated.body.totalCapacity).toBe(12);

      // Completed slot is read-only (409 SLOT_COMPLETED_LOCKED)
      const completedLockedRes = await request(server)
        .patch(`/owner/slots/${slot1.body.id}`)
        .set('Authorization', `Bearer ${farmerToken}`)
        .send({ totalCapacity: 10 })
        .expect(409);
      expect(completedLockedRes.body.code).toBe('SLOT_COMPLETED_LOCKED');
    } finally {
      fetchSpy.mockRestore();
      if (prevRzpKeyId === undefined) delete process.env['RAZORPAY_KEY_ID'];
      else process.env['RAZORPAY_KEY_ID'] = prevRzpKeyId;
      if (prevRzpSecret === undefined) delete process.env['RAZORPAY_KEY_SECRET'];
      else process.env['RAZORPAY_KEY_SECRET'] = prevRzpSecret;
      if (prevRzpWebhookSecret === undefined) delete process.env['RAZORPAY_WEBHOOK_SECRET'];
      else process.env['RAZORPAY_WEBHOOK_SECRET'] = prevRzpWebhookSecret;
    }
  }, 60000);

  it('enforces visit-completion payout unlock, configurable payout tax, host payout profile & request, admin inspection with deductions/offsets, and FAILED release', async () => {
    const prisma = prismaService.client!;
    const suffix = `${Date.now()}rev`;
    const server = app.getHttpServer();

    await prisma.platformCommercialConfig.upsert({
      where: { id: 'default' },
      update: {
        defaultCommissionBps: 0,
        defaultPayoutTaxBps: 0,
        defaultPlatformFeePaise: 0,
        payOnArrivalEnabled: true,
      },
      create: { id: 'default', payOnArrivalEnabled: true },
    });

    const [adminRole, staffRole, partnerRole] = await Promise.all([
      prisma.role.findUniqueOrThrow({ where: { code: 'ADMIN' } }),
      prisma.role.findUniqueOrThrow({ where: { code: 'STAFF' } }),
      prisma.role.findUniqueOrThrow({ where: { code: 'INDEPENDENT_PARTNER' } }),
    ]);

    const district = await prisma.district.create({
      data: {
        code: `rev-dist-${suffix}`,
        nameEn: `Madurai ${suffix}`,
        nameTa: `மதுரை ${suffix}`,
        state: 'LIVE',
      },
    });
    createdDistrictIds.push(district.id);

    async function createAuthedMfaUser(email: string, roleId: string, fullName: string) {
      const user = await prisma.user.create({
        data: {
          email,
          fullName,
          passwordHash: await hashPassword('OpsPass!123'),
          emailVerifiedAt: new Date(),
          status: 'ACTIVE',
        },
      });
      createdUserIds.push(user.id);
      await prisma.userRole.create({ data: { userId: user.id, roleId } });
      const login = await request(server)
        .post('/auth/login')
        .send({ identifier: email, password: 'OpsPass!123' })
        .expect(200);
      const token = login.body.accessToken as string;
      const setup = await request(server)
        .post('/auth/mfa/setup')
        .set('Authorization', `Bearer ${token}`)
        .expect(201);
      await request(server)
        .post('/auth/mfa/enable')
        .set('Authorization', `Bearer ${token}`)
        .send({ code: generateTotpCode(setup.body.secret as string) })
        .expect(200);
      return { user, token };
    }

    const admin = await createAuthedMfaUser(`rev-admin-${suffix}@ttps.local`, adminRole.id, 'Rev Admin');
    const staff = await createAuthedMfaUser(`rev-staff-${suffix}@ttps.local`, staffRole.id, 'Rev Staff');

    const partnerUser = await prisma.user.create({
      data: {
        email: `rev-partner-${suffix}@ttps.local`,
        fullName: 'Green Valley Brand',
        passwordHash: await hashPassword('PartnerPass!123'),
        emailVerifiedAt: new Date(),
        status: 'ACTIVE',
        partnerProfile: {
          create: {
            partnerType: 'INDEPENDENT',
            businessBrandName: `Green Valley ${suffix}`,
          },
        },
      },
    });
    createdUserIds.push(partnerUser.id);
    await prisma.userRole.create({ data: { userId: partnerUser.id, roleId: partnerRole.id } });
    const partnerLogin = await request(server)
      .post('/auth/login')
      .send({ identifier: `rev-partner-${suffix}@ttps.local`, password: 'PartnerPass!123' })
      .expect(200);
    const partnerToken = partnerLogin.body.accessToken as string;

    const custReg = await request(server)
      .post('/auth/register')
      .send({
        role: 'CUSTOMER',
        fullName: 'Revenue Customer',
        email: `rev-cust-${suffix}@ttps.local`,
        phone: `+9198400${suffix.slice(-5)}`,
        password: 'CustomerPass!123',
      })
      .expect(201);
    createdUserIds.push(custReg.body.user.id as string);
    await prisma.user.update({
      where: { id: custReg.body.user.id as string },
      data: { emailVerifiedAt: new Date() },
    });
    const custToken = custReg.body.accessToken as string;

    // Configure 10% commission + 5% payout tax/TDS via admin commercial settings
    const cfgRes = await request(server)
      .put('/admin/finance/commercial-config')
      .set('Authorization', `Bearer ${admin.token}`)
      .send({
        defaultCommissionBps: 1000,
        defaultPayoutTaxBps: 500,
        defaultPlatformFeePaise: 0,
        fullRefundNoticeHours: 24,
        partialRefundNoticeHours: 6,
        partialRefundBps: 5000,
        reason: 'Enable 10% commission and 5% TDS for revenue integration test',
      })
      .expect(200);
    expect(cfgRes.body.defaultPayoutTaxBps).toBe(500);

    const farm = await prisma.farm.create({
      data: {
        slug: `rev-farm-${suffix}`,
        farmerUserId: partnerUser.id,
        districtId: district.id,
        partnerType: 'INDEPENDENT',
        partnerBrandName: `Green Valley ${suffix}`,
        name: `Revenue Orchard ${suffix}`,
        status: 'PUBLISHED',
        publicContactConsent: true,
        publicContactConsentAt: new Date(),
        publicContactPhone: '+919840099999',
      },
    });
    createdFarmIds.push(farm.id);

    const exp = await prisma.experience.create({
      data: {
        farmId: farm.id,
        titleEn: 'Coconut Harvest Day Pass',
        pricePerPersonPaise: 100_000,
        durationMinutes: 180,
        minGuests: 1,
        maxGuests: 10,
        isActive: true,
      },
    });

    const todayStr = todayInIndia();
    const todayDate = new Date(`${todayStr}T00:00:00.000Z`);
    const futureCancelDate = new Date(`${todayStr}T00:00:00.000Z`);
    futureCancelDate.setUTCDate(futureCancelDate.getUTCDate() + 10);
    const futurePoaDate = new Date(`${todayStr}T00:00:00.000Z`);
    futurePoaDate.setUTCDate(futurePoaDate.getUTCDate() + 12);

    const [slotOnline, slotCancel, slotPoa] = await Promise.all([
      prisma.availabilitySlot.create({
        data: {
          farmId: farm.id,
          experienceId: exp.id,
          slotDate: todayDate,
          startTime: '09:00',
          endTime: '12:00',
          totalCapacity: 10,
          status: 'OPEN',
        },
      }),
      prisma.availabilitySlot.create({
        data: {
          farmId: farm.id,
          experienceId: exp.id,
          slotDate: futureCancelDate,
          startTime: '09:00',
          endTime: '12:00',
          totalCapacity: 10,
          status: 'OPEN',
        },
      }),
      prisma.availabilitySlot.create({
        data: {
          farmId: farm.id,
          experienceId: exp.id,
          slotDate: futurePoaDate,
          startTime: '09:00',
          endTime: '12:00',
          totalCapacity: 10,
          status: 'OPEN',
        },
      }),
    ]);

    // 1. Customer books online (2 guests = ₹2,000 gross, 10% comm = ₹200, 5% tax = ₹100, host net = ₹1,700)
    const book1 = await request(server)
      .post('/customer/bookings')
      .set('Authorization', `Bearer ${custToken}`)
      .send({
        farmId: farm.id,
        experienceId: exp.id,
        slotId: slotOnline.id,
        guestCount: 2,
        idempotencyKey: `rev-b1-${suffix}`,
        provider: 'SANDBOX',
      })
      .expect(201);
    expect(book1.body.booking.subtotalPaise).toBe(200_000);
    expect(book1.body.booking.platformCommissionPaise).toBe(20_000);
    expect(book1.body.booking.payoutTaxBps).toBe(500);
    expect(book1.body.booking.payoutTaxPaise).toBe(10_000);
    expect(book1.body.booking.farmerNetPaise).toBe(170_000);

    const confirm1 = await request(server)
      .post(`/customer/bookings/${book1.body.booking.id}/pay-sandbox`)
      .set('Authorization', `Bearer ${custToken}`)
      .send({ outcome: 'CAPTURED' })
      .expect(200);

    // Before checkout: available balance is 0 and online net sits in pendingVisitHoldPaise
    const revBeforeCheckout = await request(server)
      .get('/owner/finance/revenue')
      .set('Authorization', `Bearer ${partnerToken}`)
      .expect(200);
    expect(revBeforeCheckout.body.walletSummary.availableForPayoutPaise).toBe(0);
    expect(revBeforeCheckout.body.walletSummary.pendingVisitHoldPaise).toBe(170_000);
    expect(revBeforeCheckout.body.walletSummary.pendingVisitHoldCount).toBe(1);
    expect(revBeforeCheckout.body.bookingsPage.items[0].payoutUnlockState).toBe(
      'LOCKED_UNTIL_CHECKOUT'
    );

    // Payout request fails cleanly if payout profile is not configured
    const missingProfileRes = await request(server)
      .post('/owner/payouts/request')
      .set('Authorization', `Bearer ${partnerToken}`)
      .send({ referenceNote: 'Early request' })
      .expect(400);
    expect(missingProfileRes.body.code).toBe('PAYOUT_DETAILS_REQUIRED');

    // Save partner payout bank profile & verify audit log masks sensitive numbers
    const savedProfileRes = await request(server)
      .put('/owner/payout-profile')
      .set('Authorization', `Bearer ${partnerToken}`)
      .send({
        preferredMethod: 'BANK_TRANSFER',
        accountHolderName: 'Green Valley Brand Pvt Ltd',
        bankName: 'HDFC Bank',
        accountNumber: '123456787890',
        ifscCode: 'HDFC0001234',
        upiId: 'greenvalley@hdfcbank',
        panNumber: 'ABCDE1234F',
      })
      .expect(200);
    expect(savedProfileRes.body.configured).toBe(true);
    expect(savedProfileRes.body.profile.accountNumberMasked).toBe('••••7890');

    const profileAudit = await prisma.auditLog.findFirstOrThrow({
      where: { actorUserId: partnerUser.id, action: 'PAYOUT_PROFILE_UPDATED' },
    });
    expect(JSON.stringify(profileAudit.newState)).not.toContain('123456787890');

    // Payout request still blocked while visit has not checked out
    const lockedRequestRes = await request(server)
      .post('/owner/payouts/request')
      .set('Authorization', `Bearer ${partnerToken}`)
      .send({ referenceNote: 'Before checkout' })
      .expect(400);
    expect(lockedRequestRes.body.code).toBe('NO_AVAILABLE_PAYOUT_BALANCE');

    // Gate check-in does NOT unlock payout yet; check-out DOES unlock payout
    const revQrPayload = {
      passCode: confirm1.body.qrPass.passCode as string,
      signature: confirm1.body.qrPass.signature as string,
    };
    await request(server)
      .post('/ops/qr/check-in')
      .set('Authorization', `Bearer ${partnerToken}`)
      .send(revQrPayload)
      .expect(200);

    const revAfterCheckIn = await request(server)
      .get('/owner/finance/revenue')
      .set('Authorization', `Bearer ${partnerToken}`)
      .expect(200);
    expect(revAfterCheckIn.body.walletSummary.availableForPayoutPaise).toBe(0);
    expect(revAfterCheckIn.body.walletSummary.pendingVisitHoldPaise).toBe(170_000);

    await request(server)
      .post('/ops/qr/check-out')
      .set('Authorization', `Bearer ${partnerToken}`)
      .send(revQrPayload)
      .expect(200);

    // 2. Pre-visit booking cancelled + refunded must NOT create negative PartnerEarning debt
    const bookCancel = await request(server)
      .post('/customer/bookings')
      .set('Authorization', `Bearer ${custToken}`)
      .send({
        farmId: farm.id,
        experienceId: exp.id,
        slotId: slotCancel.id,
        guestCount: 1,
        idempotencyKey: `rev-cancel-${suffix}`,
        provider: 'SANDBOX',
      })
      .expect(201);
    await request(server)
      .post(`/customer/bookings/${bookCancel.body.booking.id}/pay-sandbox`)
      .set('Authorization', `Bearer ${custToken}`)
      .send({ outcome: 'CAPTURED' })
      .expect(200);
    const cancelBookRes = await request(server)
      .post(`/customer/bookings/${bookCancel.body.booking.id}/cancel`)
      .set('Authorization', `Bearer ${custToken}`)
      .send({ reason: 'Guest cancelled prior to visit date' })
      .expect(200);
    await request(server)
      .post(`/admin/finance/refunds/${cancelBookRes.body.refund.id}/process`)
      .set('Authorization', `Bearer ${admin.token}`)
      .send({ decision: 'PROCESSED', reason: 'Process pre-visit sandbox refund' })
      .expect(200);

    const debitCountOnCancelled = await prisma.partnerEarning.count({
      where: { bookingId: bookCancel.body.booking.id, entryType: 'REFUND_DEBIT' },
    });
    expect(debitCountOnCancelled).toBe(0);

    // 3. Pay-on-Arrival booking collected at gate creates OUTSTANDING CommissionReceivable (10_000), separate from online payout
    const bookPoa = await request(server)
      .post('/customer/bookings')
      .set('Authorization', `Bearer ${custToken}`)
      .send({
        farmId: farm.id,
        experienceId: exp.id,
        slotId: slotPoa.id,
        guestCount: 1,
        idempotencyKey: `rev-poa-${suffix}`,
        provider: 'OFFLINE',
      })
      .expect(201);
    await request(server)
      .post(`/ops/qr/collect-arrival/${bookPoa.body.booking.id}`)
      .set('Authorization', `Bearer ${partnerToken}`)
      .send({
        method: 'CASH',
        receiptReference: `POA-CASH-${suffix}`,
        amountPaise: bookPoa.body.booking.totalPayablePaise,
        reason: 'Guest paid cash at arrival gate',
      })
      .expect(200);

    const revAfterAll = await request(server)
      .get('/owner/finance/revenue')
      .set('Authorization', `Bearer ${partnerToken}`)
      .expect(200);
    expect(revAfterAll.body.walletSummary.availableForPayoutPaise).toBe(170_000);
    expect(revAfterAll.body.walletSummary.pendingVisitHoldPaise).toBe(0);
    expect(revAfterAll.body.walletSummary.outstandingCommissionReceivablePaise).toBe(10_000);
    expect(revAfterAll.body.timeframeSummary.payOnArrivalCollectedPaise).toBe(100_000);

    // 4. Partner submits payout request; duplicate request blocked (409)
    const req1 = await request(server)
      .post('/owner/payouts/request')
      .set('Authorization', `Bearer ${partnerToken}`)
      .send({ referenceNote: 'Monthly December settlement request' })
      .expect(201);
    expect(req1.body.payout.grossAmountPaise).toBe(170_000);
    expect(req1.body.payout.amountPaise).toBe(170_000);
    expect(req1.body.payout.requestedByUserId).toBe(partnerUser.id);

    await request(server)
      .post('/owner/payouts/request')
      .set('Authorization', `Bearer ${partnerToken}`)
      .send({ referenceNote: 'Duplicate payout request' })
      .expect(409);

    // 5. RBAC enforcement for Admin Partner Finance Inspection endpoint
    await request(server)
      .get(`/admin/finance/partners/${partnerUser.id}/details`)
      .set('Authorization', `Bearer ${staff.token}`)
      .expect(403);
    await request(server)
      .get(`/admin/finance/partners/${partnerUser.id}/details`)
      .set('Authorization', `Bearer ${custToken}`)
      .expect(403);

    const adminInspect = await request(server)
      .get(`/admin/finance/partners/${partnerUser.id}/details`)
      .set('Authorization', `Bearer ${admin.token}`)
      .expect(200);
    expect(adminInspect.body.payoutProfile.profile.accountNumber).toBe('123456787890');
    expect(adminInspect.body.outstandingReceivables).toHaveLength(1);
    const receivableId = adminInspect.body.outstandingReceivables[0].id as string;

    // 6. Marking payout FAILED releases PartnerEarning back cleanly so host can re-request
    await request(server)
      .patch(`/admin/finance/payouts/${req1.body.payout.id}/status`)
      .set('Authorization', `Bearer ${admin.token}`)
      .send({ status: 'FAILED', referenceNote: 'Retry test release' })
      .expect(200);

    const req2 = await request(server)
      .post('/owner/payouts/request')
      .set('Authorization', `Bearer ${partnerToken}`)
      .send({ referenceNote: 'Re-submitted payout request' })
      .expect(201);
    expect(req2.body.payout.amountPaise).toBe(170_000);

    // 7. Admin approves with manual deduction (₹100) then settles PAID with POA commission offset (₹100) -> Net ₹1,500
    const approved = await request(server)
      .patch(`/admin/finance/payouts/${req2.body.payout.id}/status`)
      .set('Authorization', `Bearer ${admin.token}`)
      .send({
        status: 'APPROVED',
        deductionPaise: 10_000,
        deductionReason: 'Gate signage adjustment',
      })
      .expect(200);
    expect(approved.body.amountPaise).toBe(160_000);
    expect(approved.body.deductionPaise).toBe(10_000);

    const settled = await request(server)
      .patch(`/admin/finance/payouts/${req2.body.payout.id}/status`)
      .set('Authorization', `Bearer ${admin.token}`)
      .send({
        status: 'PAID',
        settlementMethod: 'UPI',
        settlementReference: `UPI-SETTLE-${suffix}`,
        offsetReceivableIds: [receivableId],
        deductionReason: 'Offset POA arrival commission receivable',
      })
      .expect(200);
    expect(settled.body.status).toBe('PAID');
    expect(settled.body.grossAmountPaise).toBe(170_000);
    expect(settled.body.deductionPaise).toBe(20_000);
    expect(settled.body.amountPaise).toBe(150_000);
    expect(settled.body.settledReceivableCount).toBe(1);

    const receivableAfter = await prisma.commissionReceivable.findUniqueOrThrow({
      where: { id: receivableId },
    });
    expect(receivableAfter.status).toBe('SETTLED');

    const finalPartnerRev = await request(server)
      .get('/owner/finance/revenue?partnerType=INDEPENDENT')
      .set('Authorization', `Bearer ${partnerToken}`)
      .expect(200);
    expect(finalPartnerRev.body.walletSummary.availableForPayoutPaise).toBe(0);
    expect(finalPartnerRev.body.walletSummary.lifetimePaidPaise).toBe(150_000);
    expect(finalPartnerRev.body.walletSummary.outstandingCommissionReceivablePaise).toBe(0);

    // 8. Admin Platform Revenue dashboard & CSV export (BOOKED_AT vs VISIT_DATE, district/partnerType filters, zero PII, CSV formula neutralization)
    await request(server)
      .get('/admin/finance/platform-revenue')
      .set('Authorization', `Bearer ${staff.token}`)
      .expect(403);
    await request(server)
      .get('/admin/finance/platform-revenue/export.csv')
      .set('Authorization', `Bearer ${custToken}`)
      .expect(403);

    const platformBookedRes = await request(server)
      .get(
        `/admin/finance/platform-revenue?districtId=${district.id}&dateField=BOOKED_AT&fromDate=${todayStr}&toDate=${todayStr}`
      )
      .set('Authorization', `Bearer ${admin.token}`)
      .expect(200);
    expect(platformBookedRes.body.summary.committedBookingsCount).toBe(2);
    expect(platformBookedRes.body.summary.cancelledOrExpiredCount).toBe(1);
    expect(platformBookedRes.body.summary.committedGrossPaise).toBe(300_000);
    expect(platformBookedRes.body.summary.totalPaidCount).toBe(2);
    expect(platformBookedRes.body.summary.totalPaidPaise).toBe(300_000);
    expect(platformBookedRes.body.summary.onlinePaidPaise).toBe(200_000);
    expect(platformBookedRes.body.summary.poaCollectedPaise).toBe(100_000);
    expect(platformBookedRes.body.summary.realizedPlatformEarnedPaise).toBe(30_000);
    expect(platformBookedRes.body.summary.onlineCommissionPaise).toBe(20_000);
    expect(platformBookedRes.body.summary.poaSettledCommissionPaise).toBe(10_000);
    expect(platformBookedRes.body.summary.poaOutstandingReceivablePaise).toBe(0);
    expect(platformBookedRes.body.summary.taxWithheldPaise).toBe(10_000);
    expect(platformBookedRes.body.summary.refundedCount).toBe(1);
    expect(platformBookedRes.body.summary.refundedPaise).toBe(100_000);
    expect(platformBookedRes.body.summary.hostPaidOutPaise).toBe(170_000);
    expect(platformBookedRes.body.hostBreakdown).toHaveLength(1);
    expect(platformBookedRes.body.hostBreakdown[0].platformEarnedPaise).toBe(30_000);
    expect(platformBookedRes.body.dailySeries[0]).toMatchObject({
      date: todayStr,
      bookingCount: 2,
      grossPaidPaise: 300_000,
      platformEarnedPaise: 30_000,
    });

    const platformVisitRes = await request(server)
      .get(
        `/admin/finance/platform-revenue?districtId=${district.id}&dateField=VISIT_DATE&fromDate=${todayStr}&toDate=${todayStr}`
      )
      .set('Authorization', `Bearer ${admin.token}`)
      .expect(200);
    expect(platformVisitRes.body.summary.committedBookingsCount).toBe(1);
    expect(platformVisitRes.body.summary.realizedPlatformEarnedPaise).toBe(20_000);
    expect(platformVisitRes.body.summary.taxWithheldPaise).toBe(10_000);

    const emptyWindowRes = await request(server)
      .get(
        `/admin/finance/platform-revenue?districtId=${district.id}&dateField=VISIT_DATE&fromDate=2029-01-01&toDate=2029-01-02`
      )
      .set('Authorization', `Bearer ${admin.token}`)
      .expect(200);
    expect(emptyWindowRes.body.summary.committedBookingsCount).toBe(0);
    expect(emptyWindowRes.body.summary.realizedPlatformEarnedPaise).toBe(0);
    expect(emptyWindowRes.body.dailySeries).toEqual([]);

    await prisma.farm.update({
      where: { id: farm.id },
      data: { name: `=SUM(A1) Orchard ${suffix}` },
    });
    const csvRes = await request(server)
      .get(
        `/admin/finance/platform-revenue/export.csv?districtId=${district.id}&partnerType=INDEPENDENT&dateField=BOOKED_AT&fromDate=${todayStr}&toDate=${todayStr}`
      )
      .set('Authorization', `Bearer ${admin.token}`)
      .expect(200);
    expect(csvRes.headers['content-type']).toContain('text/csv');
    expect(csvRes.text).toContain(`"'=SUM(A1) Orchard ${suffix}"`);
    expect(csvRes.text).not.toContain(`rev-cust-${suffix}@ttps.local`);
  }, 60000);
});
