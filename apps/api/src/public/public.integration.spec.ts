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

describeDb('F-401 Public Discovery, District Visibility & Analytics Events Integration', () => {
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

  it('exposes only PUBLISHED farms in LIVE districts, hides private farmer data, and logs intent events', async () => {
    const prisma = prismaService.client!;
    const suffix = Date.now().toString();
    const server = app.getHttpServer();

    const adminRole = await prisma.role.findUniqueOrThrow({ where: { code: 'ADMIN' } });
    const adminUser = await prisma.user.create({
      data: {
        email: `f401-admin-${suffix}@example.test`,
        fullName: 'Public Visibility Admin',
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

    const liveDistrict = await prisma.district.create({
      data: {
        code: `f401-live-${suffix}`,
        nameEn: `Nilgiris ${suffix}`,
        nameTa: `நீலகிரி ${suffix}`,
        state: 'LIVE',
      },
    });
    const onboardingDistrict = await prisma.district.create({
      data: {
        code: `f401-onb-${suffix}`,
        nameEn: `Theni ${suffix}`,
        nameTa: `தேனி ${suffix}`,
        state: 'ONBOARDING',
      },
    });
    createdDistrictIds.push(liveDistrict.id, onboardingDistrict.id);

    const privateEmail = `f401-private-farmer-${suffix}@example.test`;
    const privateLoginPhone = `+9184000${suffix.slice(-5)}1`;
    const farmerReg = await request(server)
      .post('/farmer/register')
      .send({
        email: privateEmail,
        phone: privateLoginPhone,
        password: 'FarmerPass!123',
        displayName: 'Nilgiris Homestead',
        acceptedTerms: true,
      })
      .expect(201);
    createdUserIds.push(farmerReg.body.user.id);
    const farmerToken = farmerReg.body.accessToken as string;

    async function createAndPublishFarm(districtId: string, name: string, publish: boolean) {
      const draft = await request(server)
        .post('/farmer/farms')
        .set('Authorization', `Bearer ${farmerToken}`)
        .send({
          districtId,
          name,
          nameTa: `${name} தமிழ்`,
          city: 'Coonoor',
          address: 'Tea Slope Lane 5',
          suggestedCapacity: 40,
        })
        .expect(201);
      const farmId = draft.body.id as string;
      createdFarmIds.push(farmId);

      await request(server)
        .patch(`/farmer/farms/${farmId}`)
        .set('Authorization', `Bearer ${farmerToken}`)
        .send({
          publicContactPhone: '+919800011223',
          publicContactWhatsapp: '+919800011223',
          publicContactConsent: true,
          hasDining: true,
          latitude: 11.353,
          longitude: 76.7959,
        })
        .expect(200);

      const photoRes = await request(server)
        .post(`/farmer/farms/${farmId}/media`)
        .set('Authorization', `Bearer ${farmerToken}`)
        .attach('file', SAMPLE_JPEG, { filename: 'garden.jpg', contentType: 'image/jpeg' })
        .expect(201);

      await request(server)
        .post(`/farmer/farms/${farmId}/submit`)
        .set('Authorization', `Bearer ${farmerToken}`)
        .expect(200);

      if (publish) {
        await request(server)
          .post(`/ops/farms/${farmId}/start-review`)
          .set('Authorization', `Bearer ${adminToken}`)
          .send({})
          .expect(200);
        await request(server)
          .patch(`/ops/farms/${farmId}/media/${photoRes.body.id}/moderate`)
          .set('Authorization', `Bearer ${adminToken}`)
          .send({ status: 'APPROVED' })
          .expect(200);
        await request(server)
          .post(`/ops/farms/${farmId}/approve`)
          .set('Authorization', `Bearer ${adminToken}`)
          .send({})
          .expect(200);
        await request(server)
          .post(`/admin/farms/${farmId}/publish`)
          .set('Authorization', `Bearer ${adminToken}`)
          .send({})
          .expect(200);
      }

      return { id: farmId, slug: draft.body.slug as string };
    }

    const livePublished = await createAndPublishFarm(
      liveDistrict.id,
      `Tea Estate Farm ${suffix}`,
      true
    );
    const onboardingPublished = await createAndPublishFarm(
      onboardingDistrict.id,
      `Hidden Valley ${suffix}`,
      true
    );
    const liveUnpublished = await createAndPublishFarm(
      liveDistrict.id,
      `Submitted Draft ${suffix}`,
      false
    );

    const listRes = await request(server)
      .get(`/public/farms?search=${suffix}`)
      .expect(200);
    const listedIds = (listRes.body.items as Array<{ id: string }>).map((f) => f.id);
    expect(listedIds).toContain(livePublished.id);
    expect(listedIds).not.toContain(onboardingPublished.id);
    expect(listedIds).not.toContain(liveUnpublished.id);

    // Unpublished or non-LIVE farms return 404 by slug
    await request(server).get(`/public/farms/${onboardingPublished.slug}`).expect(404);
    await request(server).get(`/public/farms/${liveUnpublished.slug}`).expect(404);

    // Detail response contains approved media, public contact, and NO private data or suggestedCapacity
    const detailRes = await request(server)
      .get(`/public/farms/${livePublished.slug}`)
      .expect(200);
    expect(detailRes.body.suggestedCapacity).toBeUndefined();
    expect(detailRes.body.capacityInformationalOnly).toBe(true);
    expect(detailRes.body.media).toHaveLength(1);
    expect(detailRes.body.publicContactPhone).toBe('+919800011223');
    const serialized = JSON.stringify(detailRes.body);
    expect(serialized).not.toContain(privateEmail);
    expect(serialized).not.toContain(privateLoginPhone);

    // Record Phase 1 discovery + contact-intent analytics events
    for (const eventType of [
      'search',
      'farm_profile_viewed',
      'call_clicked',
      'whatsapp_clicked',
    ] as const) {
      const evtRes = await request(server)
        .post('/public/analytics/events')
        .send({
          eventType,
          farmId: livePublished.id,
          locale: 'en',
          platform: 'web',
          searchQuery: eventType === 'search' ? suffix : undefined,
        })
        .expect(201);
      createdEventIds.push(evtRes.body.id);
      if (eventType === 'call_clicked' || eventType === 'whatsapp_clicked') {
        expect(evtRes.body.intentOnly).toBe(true);
      }
    }

    const summaryRes = await request(server)
      .get(`/public/analytics/summary?districtId=${liveDistrict.id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(summaryRes.body.contactClicksRepresentIntentOnly).toBe(true);
    expect(summaryRes.body.filters.districtId).toBe(liveDistrict.id);
    expect(summaryRes.body.totals.totalViews).toBeGreaterThanOrEqual(1);
    expect(summaryRes.body.totals.totalCallClicks).toBeGreaterThanOrEqual(1);
    expect(summaryRes.body.totals.totalWhatsappClicks).toBeGreaterThanOrEqual(1);
    expect(Array.isArray(summaryRes.body.dailySeries)).toBe(true);
    expect(Array.isArray(summaryRes.body.farmsByLifecycleStatus)).toBe(true);
    expect(Array.isArray(summaryRes.body.publishedFarmsByDistrict)).toBe(true);
    expect(summaryRes.body.unavailableCapabilities).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ key: 'ai_assistant', status: 'UNAVAILABLE_PLANNED' }),
        expect.objectContaining({ key: 'scheduled_reports', status: 'UNAVAILABLE_PLANNED' }),
      ])
    );
    expect(JSON.stringify(summaryRes.body)).not.toContain(privateEmail);
    expect(JSON.stringify(summaryRes.body)).not.toContain(privateLoginPhone);

    await request(server).get('/public/analytics/export.csv').expect(401);
    await request(server)
      .get('/public/analytics/export.csv')
      .set('Authorization', `Bearer ${farmerToken}`)
      .expect(403);
    const csvRes = await request(server)
      .get(`/public/analytics/export.csv?districtId=${liveDistrict.id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200)
      .expect('Content-Type', /text\/csv/);
    expect(csvRes.headers['content-disposition']).toContain('ttps-analytics.csv');
    expect(csvRes.text).toContain('"report","period_from","period_to","timezone","district_id"');
    expect(csvRes.text).toContain('Contact intent only; not a completed call');
    expect(csvRes.text).not.toContain(privateEmail);
    expect(csvRes.text).not.toContain(privateLoginPhone);

    const discoveryCsv = await request(server)
      .get(`/public/analytics/export.csv?districtId=${liveDistrict.id}&category=discovery`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(discoveryCsv.headers['content-disposition']).toContain('ttps-discovery-report.csv');
    expect(discoveryCsv.text).toContain('Discovery & Contact Intent');
    expect(discoveryCsv.text).not.toContain('Farm lifecycle');
    await request(server)
      .get('/public/analytics/export.csv?category=not-a-report')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(400);

    // Zero-data future range & invalid date range query handling
    const zeroRangeRes = await request(server)
      .get('/public/analytics/summary?from=2035-01-01&to=2035-01-02')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(zeroRangeRes.body.totals.totalEvents).toBe(0);

    await request(server)
      .get('/public/analytics/summary?from=not-a-date')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(400);
  }, 25000);
});
