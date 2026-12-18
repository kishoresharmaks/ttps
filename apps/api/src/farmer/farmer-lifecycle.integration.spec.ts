import { rm } from 'node:fs/promises';
import path from 'node:path';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../app.module';
import { GoogleTokenVerifier } from '../auth/google-token.verifier';
import { PrismaService } from '../prisma/prisma.service';

const databaseUrl = process.env['DATABASE_URL'];
const describeDb = databaseUrl ? describe : describe.skip;

const SAMPLE_JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46]);

describeDb('F-204 Farm Preview, Submit & Lifecycle Transitions Integration', () => {
  let app: INestApplication;
  let prismaService: PrismaService;
  const createdUserIds: string[] = [];
  const createdDistrictIds: string[] = [];
  const createdFarmIds: string[] = [];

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

  it('validates readiness, enforces allowed lifecycle transitions, pause/resume rules, and rejected draft cloning', async () => {
    const prisma = prismaService.client!;
    const suffix = Date.now().toString();
    const server = app.getHttpServer();

    const district = await prisma.district.create({
      data: {
        code: `f204-dist-${suffix}`,
        nameEn: `Salem ${suffix}`,
        nameTa: `சேலம் ${suffix}`,
        state: 'ONBOARDING',
      },
    });
    createdDistrictIds.push(district.id);

    const farmerEmail = `f204-private-${suffix}@example.test`;
    const regA = await request(server)
      .post('/farmer/register')
      .send({
        email: farmerEmail,
        phone: `+9194000${suffix.slice(-5)}1`,
        password: 'FarmerPass!123',
        displayName: 'Salem Farmer',
        acceptedTerms: true,
      })
      .expect(201);
    const regB = await request(server)
      .post('/farmer/register')
      .send({
        phone: `+9194000${suffix.slice(-5)}2`,
        password: 'FarmerPass!123',
        displayName: 'Other Farmer',
        acceptedTerms: true,
      })
      .expect(201);
    const adminUser = await prisma.user.create({
      data: { email: `f204-admin-${suffix}@example.test` },
    });
    createdUserIds.push(regA.body.user.id, regB.body.user.id, adminUser.id);

    const tokenA = regA.body.accessToken as string;
    const tokenB = regB.body.accessToken as string;

    const draftRes = await request(server)
      .post('/farmer/farms')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ districtId: district.id, name: 'Mango Hills Farm' })
      .expect(201);
    const farmId = draftRes.body.id as string;
    createdFarmIds.push(farmId);

    // 1. Preview shows missing location & photo, and never leaks private farmer email
    const incompletePreview = await request(server)
      .get(`/farmer/farms/${farmId}/preview`)
      .set('Authorization', `Bearer ${tokenA}`)
      .expect(200);
    expect(incompletePreview.body.readiness.ready).toBe(false);
    expect(incompletePreview.body.readiness.missing).toEqual(
      expect.arrayContaining(['missingLocation', 'missingPhoto'])
    );
    expect(JSON.stringify(incompletePreview.body)).not.toContain(farmerEmail);

    // Submitting incomplete farm is refused (400)
    await request(server)
      .post(`/farmer/farms/${farmId}/submit`)
      .set('Authorization', `Bearer ${tokenA}`)
      .expect(400);

    // Invalid lifecycle moves from DRAFT are refused
    await request(server)
      .post(`/farmer/farms/${farmId}/pause`)
      .set('Authorization', `Bearer ${tokenA}`)
      .expect(409);
    await request(server)
      .post(`/farmer/farms/${farmId}/resubmit-draft`)
      .set('Authorization', `Bearer ${tokenA}`)
      .expect(409);

    // 2. Complete location + photo, then preview & submit (DRAFT -> SUBMITTED)
    await request(server)
      .patch(`/farmer/farms/${farmId}`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ city: 'Yercaud', address: 'Hilltop Road' })
      .expect(200);
    await request(server)
      .post(`/farmer/farms/${farmId}/media`)
      .set('Authorization', `Bearer ${tokenA}`)
      .attach('file', SAMPLE_JPEG, { filename: 'hill.jpg', contentType: 'image/jpeg' })
      .expect(201);

    const readyPreview = await request(server)
      .get(`/farmer/farms/${farmId}/preview`)
      .set('Authorization', `Bearer ${tokenA}`)
      .expect(200);
    expect(readyPreview.body.readiness.ready).toBe(true);

    const submitted = await request(server)
      .post(`/farmer/farms/${farmId}/submit`)
      .set('Authorization', `Bearer ${tokenA}`)
      .expect(200);
    expect(submitted.body.status).toBe('SUBMITTED');

    // Submitting again from SUBMITTED is refused (409)
    await request(server)
      .post(`/farmer/farms/${farmId}/submit`)
      .set('Authorization', `Bearer ${tokenA}`)
      .expect(409);

    // Cross-farmer access refused on lifecycle endpoints (403)
    await request(server)
      .get(`/farmer/farms/${farmId}/preview`)
      .set('Authorization', `Bearer ${tokenB}`)
      .expect(403);
    await request(server)
      .get(`/farmer/farms/${farmId}/status`)
      .set('Authorization', `Bearer ${tokenB}`)
      .expect(403);

    // 3. CORRECTION_REQUESTED -> SUBMITTED works
    await prisma.farm.update({
      where: { id: farmId },
      data: { status: 'CORRECTION_REQUESTED' },
    });
    const resubmitted = await request(server)
      .post(`/farmer/farms/${farmId}/submit`)
      .set('Authorization', `Bearer ${tokenA}`)
      .expect(200);
    expect(resubmitted.body.status).toBe('SUBMITTED');

    // 4. PUBLISHED -> PAUSED -> PUBLISHED by farmer works; Admin-paused cannot be resumed by farmer
    await prisma.farm.update({
      where: { id: farmId },
      data: { status: 'PUBLISHED', publishedAt: new Date() },
    });
    const paused = await request(server)
      .post(`/farmer/farms/${farmId}/pause`)
      .set('Authorization', `Bearer ${tokenA}`)
      .expect(200);
    expect(paused.body.status).toBe('PAUSED');

    const resumed = await request(server)
      .post(`/farmer/farms/${farmId}/resume`)
      .set('Authorization', `Bearer ${tokenA}`)
      .expect(200);
    expect(resumed.body.status).toBe('PUBLISHED');

    await prisma.farm.update({
      where: { id: farmId },
      data: { status: 'PAUSED', pausedByUserId: adminUser.id },
    });
    const adminPausedResume = await request(server)
      .post(`/farmer/farms/${farmId}/resume`)
      .set('Authorization', `Bearer ${tokenA}`)
      .expect(403);
    expect(adminPausedResume.body.code).toBe('PAUSED_BY_ADMIN_OVERRIDE_REQUIRED');

    // 5. REJECTED -> clone into a new DRAFT copy
    await prisma.farm.update({
      where: { id: farmId },
      data: { status: 'REJECTED', pausedByUserId: null },
    });
    const cloned = await request(server)
      .post(`/farmer/farms/${farmId}/resubmit-draft`)
      .set('Authorization', `Bearer ${tokenA}`)
      .expect(201);
    createdFarmIds.push(cloned.body.id);
    expect(cloned.body.status).toBe('DRAFT');
    expect(cloned.body.sourceRejectedFarmId).toBe(farmId);

    // Original rejected farm remains REJECTED; status history recorded
    const statusRes = await request(server)
      .get(`/farmer/farms/${farmId}/status`)
      .set('Authorization', `Bearer ${tokenA}`)
      .expect(200);
    expect(statusRes.body.status).toBe('REJECTED');
    expect(statusRes.body.verificationReviews.length).toBeGreaterThanOrEqual(4);
  }, 30_000);
});
