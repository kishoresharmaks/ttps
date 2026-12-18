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

describeDb('F-104 District Control, Staff Scope & Locale HTTP Integration', () => {
  let app: INestApplication;
  let prismaService: PrismaService;
  const createdUserIds: string[] = [];
  const createdDistrictIds: string[] = [];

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
  });

  afterAll(async () => {
    const prisma = prismaService.client;
    if (prisma) {
      if (createdDistrictIds.length > 0) {
        await prisma.farm.deleteMany({ where: { districtId: { in: createdDistrictIds } } });
        await prisma.auditLog.deleteMany({ where: { targetId: { in: createdDistrictIds } } });
        await prisma.district.deleteMany({ where: { id: { in: createdDistrictIds } } });
      }
      if (createdUserIds.length > 0) {
        await prisma.auditLog.deleteMany({ where: { actorUserId: { in: createdUserIds } } });
        await prisma.auditLog.deleteMany({ where: { targetId: { in: createdUserIds } } });
        await prisma.session.deleteMany({ where: { userId: { in: createdUserIds } } });
        await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } });
      }
    }
    await app.close();
  });

  it('enforces CLOSED/ONBOARDING/LIVE visibility, audited state transitions, staff district scope, and user locale', async () => {
    const prisma = prismaService.client!;
    const suffix = Date.now().toString();
    const server = app.getHttpServer();

    // Provision Admin & Staff users
    const adminRole = await prisma.role.findUniqueOrThrow({ where: { code: 'ADMIN' } });
    const staffRole = await prisma.role.findUniqueOrThrow({ where: { code: 'STAFF' } });

    const adminEmail = `f104-admin-${suffix}@example.test`;
    const adminUser = await prisma.user.create({
      data: {
        email: adminEmail,
        passwordHash: await hashPassword('AdminPass!123'),
        emailVerifiedAt: new Date(),
        status: 'ACTIVE',
      },
    });
    createdUserIds.push(adminUser.id);
    await prisma.userRole.create({ data: { userId: adminUser.id, roleId: adminRole.id } });

    const adminLogin = await request(server)
      .post('/auth/login')
      .send({ identifier: adminEmail, password: 'AdminPass!123' })
      .expect(200);
    const mfaSetup = await request(server)
      .post('/auth/mfa/setup')
      .set('Authorization', `Bearer ${adminLogin.body.accessToken}`)
      .expect(201);
    await request(server)
      .post('/auth/mfa/enable')
      .set('Authorization', `Bearer ${adminLogin.body.accessToken}`)
      .send({ code: generateTotpCode(mfaSetup.body.secret) })
      .expect(200);
    const adminToken = adminLogin.body.accessToken as string;

    const staffEmail = `f104-staff-${suffix}@example.test`;
    const staffUser = await prisma.user.create({
      data: {
        email: staffEmail,
        passwordHash: await hashPassword('StaffPass!123'),
        emailVerifiedAt: new Date(),
        status: 'ACTIVE',
      },
    });
    createdUserIds.push(staffUser.id);
    await prisma.userRole.create({ data: { userId: staffUser.id, roleId: staffRole.id } });

    const staffLogin = await request(server)
      .post('/auth/login')
      .send({ identifier: staffEmail, password: 'StaffPass!123' })
      .expect(200);
    const staffSetup = await request(server)
      .post('/auth/mfa/setup')
      .set('Authorization', `Bearer ${staffLogin.body.accessToken}`)
      .expect(201);
    await request(server)
      .post('/auth/mfa/enable')
      .set('Authorization', `Bearer ${staffLogin.body.accessToken}`)
      .send({ code: generateTotpCode(staffSetup.body.secret) })
      .expect(200);
    const staffToken = staffLogin.body.accessToken as string;

    // Register Farmer
    const farmerRes = await request(server)
      .post('/auth/register')
      .send({
        role: 'FARMER',
        email: `f104-farmer-${suffix}@example.test`,
        password: 'FarmerPass!123',
      })
      .expect(201);
    createdUserIds.push(farmerRes.body.user.id);
    const farmerToken = farmerRes.body.accessToken as string;

    // Non-admin cannot create districts
    await request(server)
      .post('/admin/districts')
      .set('Authorization', `Bearer ${farmerToken}`)
      .send({ code: `unauth-${suffix}`, nameEn: 'Nope', nameTa: 'இல்லை' })
      .expect(403);
    await request(server)
      .post('/admin/districts')
      .set('Authorization', `Bearer ${staffToken}`)
      .send({ code: `unauth-${suffix}`, nameEn: 'Nope', nameTa: 'இல்லை' })
      .expect(403);

    // Admin creates two bilingual districts (default CLOSED)
    const distARes = await request(server)
      .post('/admin/districts')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        code: `coimbatore-${suffix}`,
        nameEn: `Coimbatore ${suffix}`,
        nameTa: `கோயம்புத்தூர் ${suffix}`,
      })
      .expect(201);
    const distBRes = await request(server)
      .post('/admin/districts')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        code: `madurai-${suffix}`,
        nameEn: `Madurai ${suffix}`,
        nameTa: `மதுரை ${suffix}`,
      })
      .expect(201);
    createdDistrictIds.push(distARes.body.id, distBRes.body.id);

    // Create a farm in District A to verify moving out of LIVE hides district without deleting farms
    const farm = await prisma.farm.create({
      data: {
        slug: `f104-farm-${suffix}`,
        farmerUserId: farmerRes.body.user.id,
        districtId: distARes.body.id,
        name: 'Kovai Heritage Farm',
        status: 'PUBLISHED',
      },
    });

    // CLOSED district is not in public /districts or farmer /districts/onboarding
    const liveInitial = await request(server).get('/districts').expect(200);
    expect(liveInitial.body.some((d: { id: string }) => d.id === distARes.body.id)).toBe(false);

    const onboardingInitial = await request(server)
      .get('/districts/onboarding')
      .set('Authorization', `Bearer ${farmerToken}`)
      .expect(200);
    expect(onboardingInitial.body.some((d: { id: string }) => d.id === distARes.body.id)).toBe(
      false
    );

    // Transition District A -> ONBOARDING: visible to farmer onboarding, hidden from public LIVE
    await request(server)
      .patch(`/admin/districts/${distARes.body.id}/state`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ state: 'ONBOARDING', reason: 'Begin farmer registration' })
      .expect(200);

    const onboardingAfter = await request(server)
      .get('/districts/onboarding')
      .set('Authorization', `Bearer ${farmerToken}`)
      .expect(200);
    expect(onboardingAfter.body.some((d: { id: string }) => d.id === distARes.body.id)).toBe(true);

    const liveWhileOnboarding = await request(server).get('/districts').expect(200);
    expect(liveWhileOnboarding.body.some((d: { id: string }) => d.id === distARes.body.id)).toBe(
      false
    );

    // Transition District A -> LIVE: visible in public /districts
    await request(server)
      .patch(`/admin/districts/${distARes.body.id}/state`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ state: 'LIVE', reason: 'Launch public discovery' })
      .expect(200);

    const liveWhenActive = await request(server).get('/districts').expect(200);
    expect(liveWhenActive.body.some((d: { id: string }) => d.id === distARes.body.id)).toBe(true);

    // Move District A back out of LIVE -> CLOSED: hidden from public, farm record NOT deleted
    await request(server)
      .patch(`/admin/districts/${distARes.body.id}/state`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ state: 'CLOSED', reason: 'Seasonal pause' })
      .expect(200);

    const liveAfterClose = await request(server).get('/districts').expect(200);
    expect(liveAfterClose.body.some((d: { id: string }) => d.id === distARes.body.id)).toBe(false);
    const preservedFarm = await prisma.farm.findUnique({ where: { id: farm.id } });
    expect(preservedFarm).not.toBeNull();

    // Verify audit logs recorded for district transitions
    const districtAudits = await prisma.auditLog.findMany({
      where: { targetId: distARes.body.id, action: 'DISTRICT_STATE_CHANGED' },
    });
    expect(districtAudits).toHaveLength(3);

    // Assign only District A to Staff -> Staff sees District A only
    await request(server)
      .put(`/admin/staff/${staffUser.id}/districts`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ districtIds: [distARes.body.id] })
      .expect(200);

    const staffDistricts = await request(server)
      .get('/staff/districts')
      .set('Authorization', `Bearer ${staffToken}`)
      .expect(200);
    expect(staffDistricts.body).toHaveLength(1);
    expect(staffDistricts.body[0].id).toBe(distARes.body.id);

    // Authenticated user preferred locale persistence (ta / en)
    await request(server)
      .patch('/auth/me/locale')
      .set('Authorization', `Bearer ${farmerToken}`)
      .send({ locale: 'ta' })
      .expect(200);

    const meAfterLocale = await request(server)
      .get('/auth/me')
      .set('Authorization', `Bearer ${farmerToken}`)
      .expect(200);
    expect(meAfterLocale.body.preferredLocale).toBe('ta');

    // Admin District Edit & Delete authorization + in-use guards
    await request(server)
      .patch(`/admin/districts/${distARes.body.id}`)
      .set('Authorization', `Bearer ${staffToken}`)
      .send({ nameEn: 'Forbidden Edit', reason: 'Unauthorized attempt' })
      .expect(403);
    await request(server)
      .delete(`/admin/districts/${distBRes.body.id}`)
      .set('Authorization', `Bearer ${farmerToken}`)
      .send({ reason: 'Unauthorized delete' })
      .expect(403);

    // Edit bilingual name & code on District B
    const editedDistB = await request(server)
      .patch(`/admin/districts/${distBRes.body.id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        code: `madurai-edited-${suffix}`,
        nameEn: `Madurai Edited ${suffix}`,
        nameTa: `மதுரை திருத்தம் ${suffix}`,
        reason: 'Standardize district spelling',
      })
      .expect(200);
    expect(editedDistB.body.code).toBe(`madurai-edited-${suffix}`);
    expect(editedDistB.body.nameEn).toBe(`Madurai Edited ${suffix}`);

    // Duplicate district code rejected (409)
    await request(server)
      .patch(`/admin/districts/${distBRes.body.id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ code: `coimbatore-${suffix}`, reason: 'Collision test' })
      .expect(409);

    // Deleting District A blocked because farm & staff scope reference it (409 DISTRICT_IN_USE)
    const blockedDelRes = await request(server)
      .delete(`/admin/districts/${distARes.body.id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ reason: 'Attempt deleting active district' })
      .expect(409);
    expect(blockedDelRes.body.code).toBe('DISTRICT_IN_USE');

    // Deleting unused District B succeeds with audit log
    const deletedDistB = await request(server)
      .delete(`/admin/districts/${distBRes.body.id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ reason: 'Duplicate test district cleanup' })
      .expect(200);
    expect(deletedDistB.body.deleted).toBe(true);
    expect(await prisma.district.findUnique({ where: { id: distBRes.body.id } })).toBeNull();

    const distAuditsAfter = await prisma.auditLog.findMany({
      where: {
        targetId: distBRes.body.id,
        action: { in: ['DISTRICT_UPDATED', 'DISTRICT_DELETED'] },
      },
    });
    expect(distAuditsAfter).toHaveLength(2);
  }, 30_000);
});
