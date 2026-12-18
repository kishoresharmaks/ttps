import { rm } from 'node:fs/promises';
import path from 'node:path';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { MAX_FARM_PHOTO_BYTES } from '@ttps/shared';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../app.module';
import { GoogleTokenVerifier } from '../auth/google-token.verifier';
import { PrismaService } from '../prisma/prisma.service';

const databaseUrl = process.env['DATABASE_URL'];
const describeDb = databaseUrl ? describe : describe.skip;

const SAMPLE_JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46]);
const SAMPLE_PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00]);

describeDb('F-203 Farm Photo Upload, Validation & Ownership Integration', () => {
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

  it('validates file type/size server-side, manages cover/delete, and blocks cross-farmer access', async () => {
    const prisma = prismaService.client!;
    const suffix = Date.now().toString();
    const server = app.getHttpServer();

    const district = await prisma.district.create({
      data: {
        code: `f203-dist-${suffix}`,
        nameEn: `Erode ${suffix}`,
        nameTa: `ஈரோடு ${suffix}`,
        state: 'ONBOARDING',
      },
    });
    createdDistrictIds.push(district.id);

    const regA = await request(server)
      .post('/farmer/register')
      .send({
        phone: `+9195000${suffix.slice(-5)}1`,
        password: 'FarmerPass!123',
        displayName: 'Media Farmer A',
        acceptedTerms: true,
      })
      .expect(201);
    const regB = await request(server)
      .post('/farmer/register')
      .send({
        phone: `+9195000${suffix.slice(-5)}2`,
        password: 'FarmerPass!123',
        displayName: 'Media Farmer B',
        acceptedTerms: true,
      })
      .expect(201);
    createdUserIds.push(regA.body.user.id, regB.body.user.id);

    const tokenA = regA.body.accessToken as string;
    const tokenB = regB.body.accessToken as string;

    const farmRes = await request(server)
      .post('/farmer/farms')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ districtId: district.id, name: 'Turmeric Farm' })
      .expect(201);
    const farmId = farmRes.body.id as string;
    createdFarmIds.push(farmId);

    // 1. Spoofed MIME type (SVG content labeled as image/jpeg) must be refused
    await request(server)
      .post(`/farmer/farms/${farmId}/media`)
      .set('Authorization', `Bearer ${tokenA}`)
      .attach('file', Buffer.from('<svg><script>alert(1)</script></svg>', 'utf8'), {
        filename: 'fake.jpg',
        contentType: 'image/jpeg',
      })
      .expect(400);

    // 2. Oversized payload (> 5 MiB) must be refused (400 or 413)
    const tooLarge = Buffer.concat([SAMPLE_JPEG, Buffer.alloc(MAX_FARM_PHOTO_BYTES + 100)]);
    const oversizedRes = await request(server)
      .post(`/farmer/farms/${farmId}/media`)
      .set('Authorization', `Bearer ${tokenA}`)
      .attach('file', tooLarge, { filename: 'huge.jpg', contentType: 'image/jpeg' });
    expect([400, 413]).toContain(oversizedRes.status);

    // 3. Valid JPEG uploads cleanly and becomes cover automatically
    const upload1 = await request(server)
      .post(`/farmer/farms/${farmId}/media`)
      .set('Authorization', `Bearer ${tokenA}`)
      .attach('file', SAMPLE_JPEG, { filename: 'cover.jpg', contentType: 'image/jpeg' })
      .expect(201);
    expect(upload1.body.mimeType).toBe('image/jpeg');
    expect(upload1.body.isCover).toBe(true);
    expect(upload1.body.moderationStatus).toBe('PENDING');

    // Local file endpoint serves the image with nosniff header
    const served = await request(server).get(upload1.body.url as string).expect(200);
    expect(served.headers['x-content-type-options']).toBe('nosniff');

    // 4. Valid PNG uploads and Farmer A switches cover
    const upload2 = await request(server)
      .post(`/farmer/farms/${farmId}/media`)
      .set('Authorization', `Bearer ${tokenA}`)
      .attach('file', SAMPLE_PNG, { filename: 'second.png', contentType: 'image/png' })
      .expect(201);
    expect(upload2.body.isCover).toBe(false);

    // 5. Farmer B cannot upload, set cover, or delete Farmer A's photos (403)
    await request(server)
      .post(`/farmer/farms/${farmId}/media`)
      .set('Authorization', `Bearer ${tokenB}`)
      .attach('file', SAMPLE_JPEG, { filename: 'hijack.jpg', contentType: 'image/jpeg' })
      .expect(403);

    await request(server)
      .patch(`/farmer/farms/${farmId}/media/${upload2.body.id}/cover`)
      .set('Authorization', `Bearer ${tokenB}`)
      .expect(403);

    await request(server)
      .delete(`/farmer/farms/${farmId}/media/${upload1.body.id}`)
      .set('Authorization', `Bearer ${tokenB}`)
      .expect(403);

    // 6. Farmer A sets photo 2 as cover, then deletes photo 2 -> photo 1 promoted back to cover
    await request(server)
      .patch(`/farmer/farms/${farmId}/media/${upload2.body.id}/cover`)
      .set('Authorization', `Bearer ${tokenA}`)
      .expect(200);

    await request(server)
      .delete(`/farmer/farms/${farmId}/media/${upload2.body.id}`)
      .set('Authorization', `Bearer ${tokenA}`)
      .expect(200);

    const farmAfter = await request(server)
      .get(`/farmer/farms/${farmId}`)
      .set('Authorization', `Bearer ${tokenA}`)
      .expect(200);
    expect(farmAfter.body.media).toHaveLength(1);
    expect(farmAfter.body.media[0].id).toBe(upload1.body.id);
    expect(farmAfter.body.media[0].isCover).toBe(true);
  }, 30_000);
});
