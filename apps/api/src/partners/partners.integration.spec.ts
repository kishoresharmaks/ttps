import { rm } from 'node:fs/promises';
import path from 'node:path';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../app.module';
import { hashPassword } from '../auth/crypto';
import { GoogleTokenVerifier } from '../auth/google-token.verifier';
import { generateTotpCode } from '../auth/totp';
import { PrismaService } from '../prisma/prisma.service';

const databaseUrl = process.env['DATABASE_URL'];
const describeDb = databaseUrl ? describe : describe.skip;

const SAMPLE_JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46]);

describeDb('Step 7 Franchise & Independent Partner Portals Integration', () => {
  let app: INestApplication;
  let prismaService: PrismaService;
  const createdUserIds: string[] = [];
  const createdDistrictIds: string[] = [];
  const createdFarmIds: string[] = [];
  const createdEventIds: string[] = [];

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

    app = moduleRef.createNestApplication();
    await app.init();
    prismaService = moduleRef.get(PrismaService);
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
      if (createdEventIds.length > 0) {
        await prisma.analyticsEvent.deleteMany({ where: { id: { in: createdEventIds } } });
      }
      if (createdUserIds.length > 0) {
        await prisma.farm.deleteMany({ where: { farmerUserId: { in: createdUserIds } } });
        await prisma.auditLog.deleteMany({ where: { actorUserId: { in: createdUserIds } } });
        await prisma.auditLog.deleteMany({ where: { targetId: { in: createdUserIds } } });
        await prisma.session.deleteMany({ where: { userId: { in: createdUserIds } } });
        await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } });
      }
      if (createdDistrictIds.length > 0) {
        await prisma.district.deleteMany({ where: { id: { in: createdDistrictIds } } });
      }
    }
    await app.close();
  });

  it('enforces partner brand identity, role isolation, farm verification, and intent analytics', async () => {
    const prisma = prismaService.client!;
    const suffix = Date.now().toString();
    const server = app.getHttpServer();

    const [adminRole, franchiseRole, independentRole] = await Promise.all([
      prisma.role.findUniqueOrThrow({ where: { code: 'ADMIN' } }),
      prisma.role.findUniqueOrThrow({ where: { code: 'FRANCHISE_PARTNER' } }),
      prisma.role.findUniqueOrThrow({ where: { code: 'INDEPENDENT_PARTNER' } }),
    ]);

    const liveDistrict = await prisma.district.create({
      data: {
        code: `s7-live-${suffix}`,
        nameEn: `Dindigul ${suffix}`,
        nameTa: `திண்டுக்கல் ${suffix}`,
        state: 'LIVE',
      },
    });
    const closedDistrict = await prisma.district.create({
      data: {
        code: `s7-closed-${suffix}`,
        nameEn: `Closed ${suffix}`,
        nameTa: `மூடியது ${suffix}`,
        state: 'CLOSED',
      },
    });
    createdDistrictIds.push(liveDistrict.id, closedDistrict.id);

    const adminUser = await prisma.user.create({
      data: {
        email: `s7-admin-${suffix}@example.test`,
        fullName: 'Step 7 Admin',
        passwordHash: await hashPassword('OpsPass!123'),
        emailVerifiedAt: new Date(),
        status: 'ACTIVE',
      },
    });
    createdUserIds.push(adminUser.id);
    await prisma.userRole.create({ data: { userId: adminUser.id, roleId: adminRole.id } });
    const adminLogin = await request(server)
      .post('/auth/login')
      .send({ identifier: adminUser.email!, password: 'OpsPass!123' })
      .expect(200);
    const adminToken = adminLogin.body.accessToken as string;
    const setup = await request(server)
      .post('/auth/mfa/setup')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(201);
    await request(server)
      .post('/auth/mfa/enable')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ code: generateTotpCode(setup.body.secret) })
      .expect(200);

    async function createPartnerUser(email: string, roleId: string) {
      const user = await prisma.user.create({
        data: {
          email,
          fullName: email.split('@')[0],
          passwordHash: await hashPassword('PartnerPass!123'),
          emailVerifiedAt: new Date(),
          status: 'ACTIVE',
        },
      });
      createdUserIds.push(user.id);
      await prisma.userRole.create({ data: { userId: user.id, roleId } });
      const login = await request(server)
        .post('/auth/login')
        .send({ identifier: email, password: 'PartnerPass!123' })
        .expect(200);
      return { user, token: login.body.accessToken as string };
    }

    const franchise = await createPartnerUser(`s7-fran-${suffix}@example.test`, franchiseRole.id);
    const independent = await createPartnerUser(
      `s7-ind-${suffix}@example.test`,
      independentRole.id
    );

    // Role isolation: Independent cannot call /franchise/* and Franchise cannot call /partner/*
    await request(server)
      .get('/franchise/profile')
      .set('Authorization', `Bearer ${independent.token}`)
      .expect(403);
    await request(server)
      .get('/partner/profile')
      .set('Authorization', `Bearer ${franchise.token}`)
      .expect(403);

    // Independent Partner saves its own business brand (Rule 3: no forced TTPS branding)
    const indBrand = `Nilgiri Heritage Homesteads ${suffix}`;
    const profRes = await request(server)
      .put('/partner/profile')
      .set('Authorization', `Bearer ${independent.token}`)
      .send({
        businessBrandName: indBrand,
        contactPhone: '+919900012345',
      })
      .expect(200);
    expect(profRes.body.businessBrandName).toBe(indBrand);
    expect(profRes.body.partnerType).toBe('INDEPENDENT');

    // Closed district rejected (400)
    await request(server)
      .post('/partner/farms')
      .set('Authorization', `Bearer ${independent.token}`)
      .send({ districtId: closedDistrict.id, name: 'Closed Farm' })
      .expect(400);

    // Independent Partner creates farm in LIVE district, uploads photo, submits -> Admin publishes
    const indFarm = await request(server)
      .post('/partner/farms')
      .set('Authorization', `Bearer ${independent.token}`)
      .send({
        districtId: liveDistrict.id,
        name: `Palani Spice Estate ${suffix}`,
        city: 'Kodaikanal',
      })
      .expect(201);
    const indFarmId = indFarm.body.id as string;
    const indFarmSlug = indFarm.body.slug as string;
    createdFarmIds.push(indFarmId);
    expect(indFarm.body.partnerType).toBe('INDEPENDENT');
    expect(indFarm.body.partnerBrandName).toBe(indBrand);

    const photo = await request(server)
      .post(`/partner/farms/${indFarmId}/media`)
      .set('Authorization', `Bearer ${independent.token}`)
      .attach('file', SAMPLE_JPEG, { filename: 'spice.jpg', contentType: 'image/jpeg' })
      .expect(201);

    await request(server)
      .post(`/partner/farms/${indFarmId}/submit`)
      .set('Authorization', `Bearer ${independent.token}`)
      .expect(200);

    await request(server)
      .post(`/ops/farms/${indFarmId}/start-review`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({})
      .expect(200);
    await request(server)
      .patch(`/ops/farms/${indFarmId}/media/${photo.body.id}/moderate`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: 'APPROVED' })
      .expect(200);
    await request(server)
      .post(`/ops/farms/${indFarmId}/approve`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({})
      .expect(200);
    await request(server)
      .post(`/admin/farms/${indFarmId}/publish`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({})
      .expect(200);

    // Public API preserves Independent Partner's brand identity
    const publicDetail = await request(server)
      .get(`/public/farms/${indFarmSlug}`)
      .expect(200);
    expect(publicDetail.body.partnerType).toBe('INDEPENDENT');
    expect(publicDetail.body.partnerBrandName).toBe(indBrand);
    expect(publicDetail.body.partnerProfile).toBeTruthy();
    expect(publicDetail.body.partnerProfile.businessBrandName).toBe(indBrand);
    expect(publicDetail.body.partnerProfile.contactEmail).toBeUndefined();
    expect(publicDetail.body.partnerProfile.contactPhone).toBeUndefined();

    // Record contact-intent event on that farm and check partner analytics
    const evt = await request(server)
      .post('/public/analytics/events')
      .send({ eventType: 'call_clicked', farmId: indFarmId, platform: 'web' })
      .expect(201);
    createdEventIds.push(evt.body.id);

    const indAnalytics = await request(server)
      .get('/partner/analytics')
      .set('Authorization', `Bearer ${independent.token}`)
      .expect(200);
    expect(indAnalytics.body.contactClicksRepresentIntentOnly).toBe(true);
    expect(indAnalytics.body.farms[0].eventCounts.call_clicked).toBe(1);

    // Franchise partner can manage its own profile & draft without accessing Independent partner farms
    await request(server)
      .put('/franchise/profile')
      .set('Authorization', `Bearer ${franchise.token}`)
      .send({ businessBrandName: `TTPS South Franchise ${suffix}` })
      .expect(200);
    const franFarm = await request(server)
      .post('/franchise/farms')
      .set('Authorization', `Bearer ${franchise.token}`)
      .send({ districtId: liveDistrict.id, name: `Franchise Demo Farm ${suffix}` })
      .expect(201);
    createdFarmIds.push(franFarm.body.id);
    expect(franFarm.body.partnerType).toBe('FRANCHISE');

    const franAnalytics = await request(server)
      .get('/franchise/analytics')
      .set('Authorization', `Bearer ${franchise.token}`)
      .expect(200);
    expect(franAnalytics.body.farms.map((f: { id: string }) => f.id)).not.toContain(indFarmId);

    // Admin manages franchise compliance only on Franchise Partner accounts (Rule 3 enforced)
    await request(server)
      .put(`/admin/partners/${independent.user.id}/franchise-compliance`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        agreementStatus: 'SIGNED',
        trainingStatus: 'COMPLETED',
        inspectionOutcome: 'PASSED',
      })
      .expect(400);

    const compRes = await request(server)
      .put(`/admin/partners/${franchise.user.id}/franchise-compliance`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        agreementCode: `FR-TEST-${suffix}`,
        agreementStatus: 'SIGNED',
        trainingStatus: 'COMPLETED',
        inspectionOutcome: 'PASSED',
        territoryNotes: 'South Pollachi Corridor',
      })
      .expect(200);
    expect(compRes.body.agreementStatus).toBe('SIGNED');
    expect(compRes.body.inspectionOutcome).toBe('PASSED');

    // Franchise Partner sees its own franchiseCompliance on GET /franchise/profile
    const franProfileRes = await request(server)
      .get('/franchise/profile')
      .set('Authorization', `Bearer ${franchise.token}`)
      .expect(200);
    expect(franProfileRes.body.franchiseCompliance).toBeTruthy();
    expect(franProfileRes.body.franchiseCompliance.agreementCode).toBe(`FR-TEST-${suffix}`);
    expect(franProfileRes.body.franchiseCompliance.inspectionOutcome).toBe('PASSED');

    // Independent Partner farm detail exposes readiness evaluation
    const indDetailRes = await request(server)
      .get(`/partner/farms/${indFarmId}`)
      .set('Authorization', `Bearer ${independent.token}`)
      .expect(200);
    expect(indDetailRes.body.readiness).toBeDefined();
    expect(indDetailRes.body.readiness.ready).toBe(true);

    // Published partner farm can update offerings directly (200 OK & audited)
    await request(server)
      .put(`/partner/farms/${indFarmId}/activities`)
      .set('Authorization', `Bearer ${independent.token}`)
      .send({ items: [{ nameEn: 'Coconut Walk' }] })
      .expect(200);
    await request(server)
      .put(`/partner/farms/${indFarmId}/food-items`)
      .set('Authorization', `Bearer ${independent.token}`)
      .send({ items: [{ nameEn: 'Traditional Patti Meals', mealType: 'Lunch' }] })
      .expect(200);

    // Editable Franchise draft supports activities, facilities, and food-items; cross-partner blocked (403)
    await request(server)
      .put(`/franchise/farms/${franFarm.body.id}/activities`)
      .set('Authorization', `Bearer ${franchise.token}`)
      .send({ items: [{ nameEn: 'Organic Nursery Tour' }] })
      .expect(200);
    await request(server)
      .put(`/franchise/farms/${franFarm.body.id}/facilities`)
      .set('Authorization', `Bearer ${franchise.token}`)
      .send({ items: [{ nameEn: 'Visitor Restroom' }] })
      .expect(200);
    await request(server)
      .put(`/franchise/farms/${franFarm.body.id}/food-items`)
      .set('Authorization', `Bearer ${franchise.token}`)
      .send({ items: [{ nameEn: 'Millet Lunch', mealType: 'LUNCH' }] })
      .expect(200);

    await request(server)
      .put(`/partner/farms/${franFarm.body.id}/activities`)
      .set('Authorization', `Bearer ${independent.token}`)
      .send({ items: [{ nameEn: 'Tamper' }] })
      .expect(403);

    // Partner pause & resume lifecycle + PAUSED blocks offerings (409) + partner-scoped bookings list
    const pausedRes = await request(server)
      .post(`/partner/farms/${indFarmId}/pause`)
      .set('Authorization', `Bearer ${independent.token}`)
      .expect(200);
    expect(pausedRes.body.status).toBe('PAUSED');

    await request(server)
      .put(`/partner/farms/${indFarmId}/activities`)
      .set('Authorization', `Bearer ${independent.token}`)
      .send({ items: [{ nameEn: 'Blocked While Paused' }] })
      .expect(409);

    const resumedRes = await request(server)
      .post(`/partner/farms/${indFarmId}/resume`)
      .set('Authorization', `Bearer ${independent.token}`)
      .expect(200);
    expect(resumedRes.body.status).toBe('PUBLISHED');

    await request(server)
      .get('/partner/bookings')
      .set('Authorization', `Bearer ${independent.token}`)
      .expect(200);
    await request(server)
      .get('/franchise/bookings')
      .set('Authorization', `Bearer ${franchise.token}`)
      .expect(200);

    // Clone rejected partner farm -> resets publicContactConsent and copies offerings
    await prisma.farm.update({
      where: { id: franFarm.body.id },
      data: {
        status: 'REJECTED',
        publicContactConsent: true,
        publicContactConsentAt: new Date(),
        publicContactPhone: '+919000011223',
      },
    });
    const clonedRes = await request(server)
      .post(`/franchise/farms/${franFarm.body.id}/clone-draft`)
      .set('Authorization', `Bearer ${franchise.token}`)
      .expect(201);
    createdFarmIds.push(clonedRes.body.id as string);
    expect(clonedRes.body.status).toBe('DRAFT');
    expect(clonedRes.body.partnerType).toBe('FRANCHISE');
    expect(clonedRes.body.publicContactConsent).toBe(false);
    expect(clonedRes.body.sourceRejectedFarmId).toBe(franFarm.body.id);

    // Earnings summary endpoints respect partner role boundaries
    const franEarningsRes = await request(server)
      .get('/franchise/earnings')
      .set('Authorization', `Bearer ${franchise.token}`)
      .expect(200);
    expect(typeof franEarningsRes.body.totalCreditedPaise).toBe('number');
    expect(Array.isArray(franEarningsRes.body.recentPayouts)).toBe(true);

    const indEarningsRes = await request(server)
      .get('/partner/earnings')
      .set('Authorization', `Bearer ${independent.token}`)
      .expect(200);
    expect(typeof indEarningsRes.body.totalCreditedPaise).toBe('number');

    await request(server)
      .get('/franchise/earnings')
      .set('Authorization', `Bearer ${independent.token}`)
      .expect(403);
    await request(server)
      .get('/partner/earnings')
      .set('Authorization', `Bearer ${franchise.token}`)
      .expect(403);
  }, 25000);
});
