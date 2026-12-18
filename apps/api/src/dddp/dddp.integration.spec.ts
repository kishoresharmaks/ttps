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

describeDb('Step 6 DDDP Portal Assignment, Notes & Recommendations Integration', () => {
  let app: INestApplication;
  let prismaService: PrismaService;
  const createdUserIds: string[] = [];
  const createdDistrictIds: string[] = [];
  const createdFarmIds: string[] = [];
  const createdTicketIds: string[] = [];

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
      if (createdTicketIds.length > 0) {
        await prisma.governanceTicket.deleteMany({ where: { id: { in: createdTicketIds } } });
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

  it('scopes DDDP access to active assignments, supports notes/edits/photos, and enforces revocation', async () => {
    const prisma = prismaService.client!;
    const suffix = Date.now().toString();
    const server = app.getHttpServer();

    const [adminRole, dddpRole] = await Promise.all([
      prisma.role.findUniqueOrThrow({ where: { code: 'ADMIN' } }),
      prisma.role.findUniqueOrThrow({ where: { code: 'DDDP' } }),
    ]);

    const district = await prisma.district.create({
      data: {
        code: `s6-dist-${suffix}`,
        nameEn: `Tirunelveli ${suffix}`,
        nameTa: `திருநெல்வேலி ${suffix}`,
        state: 'LIVE',
      },
    });
    createdDistrictIds.push(district.id);

    const adminUser = await prisma.user.create({
      data: {
        email: `s6-admin-${suffix}@example.test`,
        fullName: 'Step 6 Admin',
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

    async function createDddpAccount(email: string, code: string) {
      const user = await prisma.user.create({
        data: {
          email,
          fullName: code,
          passwordHash: await hashPassword('DddpPass!123'),
          emailVerifiedAt: new Date(),
          status: 'ACTIVE',
        },
      });
      createdUserIds.push(user.id);
      await prisma.userRole.create({ data: { userId: user.id, roleId: dddpRole.id } });

      const profileRes = await request(server)
        .post('/admin/dddps')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ userId: user.id, dddpCode: code, districtId: district.id })
        .expect(201);

      const login = await request(server)
        .post('/auth/login')
        .send({ identifier: email, password: 'DddpPass!123' })
        .expect(200);

      return { user, profileId: profileRes.body.id as string, token: login.body.accessToken as string };
    }

    const dddp1 = await createDddpAccount(`s6-dddp1-${suffix}@example.test`, `TNV-01-${suffix}`);
    const dddp2 = await createDddpAccount(`s6-dddp2-${suffix}@example.test`, `TNV-02-${suffix}`);

    const farmerReg = await request(server)
      .post('/farmer/register')
      .send({
        email: `s6-farmer-${suffix}@example.test`,
        phone: `+9185000${suffix.slice(-5)}1`,
        password: 'FarmerPass!123',
        displayName: 'Tamirabarani Farm',
        acceptedTerms: true,
      })
      .expect(201);
    createdUserIds.push(farmerReg.body.user.id);
    const farmerToken = farmerReg.body.accessToken as string;

    const farmRes = await request(server)
      .post('/farmer/farms')
      .set('Authorization', `Bearer ${farmerToken}`)
      .send({
        districtId: district.id,
        name: `Banana Orchard ${suffix}`,
        city: 'Ambasamudram',
      })
      .expect(201);
    const farmId = farmRes.body.id as string;
    createdFarmIds.push(farmId);

    // Farmer cannot access DDDP routes (403); unassigned DDDP cannot access farm (403)
    await request(server)
      .get('/dddp/farms')
      .set('Authorization', `Bearer ${farmerToken}`)
      .expect(403);
    await request(server)
      .get(`/dddp/farms/${farmId}`)
      .set('Authorization', `Bearer ${dddp1.token}`)
      .expect(403);

    // Farmer submits DDDP support request -> visible on read-only /dddp/requests in same district
    await request(server)
      .post(`/farmer/farms/${farmId}/dddp-request`)
      .set('Authorization', `Bearer ${farmerToken}`)
      .send({ notes: 'Need photo & safety inspection guidance' })
      .expect(201);

    const dddpReqBefore = await request(server)
      .get('/dddp/requests')
      .set('Authorization', `Bearer ${dddp1.token}`)
      .expect(200);
    expect(
      (dddpReqBefore.body as Array<{ farm: { id: string }; assignedToMe: boolean }>).some(
        (r) => r.farm.id === farmId && !r.assignedToMe
      )
    ).toBe(true);

    // Assign DDDP1 to farm
    await request(server)
      .post(`/ops/farms/${farmId}/dddp-assign`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ dddpProfileId: dddp1.profileId })
      .expect(200);

    // DDDP1 inspects assigned farm & sees readiness missingPhoto
    const detail = await request(server)
      .get(`/dddp/farms/${farmId}`)
      .set('Authorization', `Bearer ${dddp1.token}`)
      .expect(200);
    expect(detail.body.readiness.ready).toBe(false);
    expect(detail.body.readiness.missing).toContain('missingPhoto');

    // DDDP1 adds private field note
    const noteText = `Field inspection check completed ${suffix}`;
    await request(server)
      .post(`/dddp/farms/${farmId}/notes`)
      .set('Authorization', `Bearer ${dddp1.token}`)
      .send({ note: noteText, visitDate: '2026-12-15' })
      .expect(201);

    // DDDP1 uploads recommended photo (moderationStatus = PENDING)
    const mediaRes = await request(server)
      .post(`/dddp/farms/${farmId}/media`)
      .set('Authorization', `Bearer ${dddp1.token}`)
      .attach('file', SAMPLE_JPEG, { filename: 'orchard.jpg', contentType: 'image/jpeg' })
      .expect(201);
    expect(mediaRes.body.moderationStatus).toBe('PENDING');

    // DDDP1 submits recommended profile edits -> PENDING FarmRevision (awaiting Farmer approval)
    const revRes = await request(server)
      .post(`/dddp/farms/${farmId}/recommended-edits`)
      .set('Authorization', `Bearer ${dddp1.token}`)
      .send({ roadAccessInfo: '500m east of Kallidaikurichi bridge' })
      .expect(201);
    expect(revRes.body.status).toBe('PENDING');

    // Admin cannot bypass owner approval on coordinator recommendations
    await request(server)
      .post(`/admin/farms/${farmId}/revisions/${revRes.body.id}/review`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ decision: 'APPROVED', reason: 'Trying direct approval' })
      .expect(409);

    // Farmer accepts the coordinator edit recommendation -> applied directly while farm is DRAFT/CORRECTION_REQUESTED
    const farmerAcceptRes = await request(server)
      .post(`/farmer/farms/${farmId}/revisions/${revRes.body.id}/respond`)
      .set('Authorization', `Bearer ${farmerToken}`)
      .send({ decision: 'ACCEPT' })
      .expect(200);
    expect(farmerAcceptRes.body.status).toBe('ACCEPTED');
    expect(farmerAcceptRes.body.appliedToFarm).toBe(true);

    const farmerFarmAfterAccept = await request(server)
      .get(`/farmer/farms/${farmId}`)
      .set('Authorization', `Bearer ${farmerToken}`)
      .expect(200);
    expect(farmerFarmAfterAccept.body.roadAccessInfo).toBe('500m east of Kallidaikurichi bridge');

    // DDDP1 submits a second recommendation and Farmer declines it
    const revDeclineSeed = await request(server)
      .post(`/dddp/farms/${farmId}/recommended-edits`)
      .set('Authorization', `Bearer ${dddp1.token}`)
      .send({ city: 'Ambasamudram West' })
      .expect(201);

    const farmerDeclineRes = await request(server)
      .post(`/farmer/farms/${farmId}/revisions/${revDeclineSeed.body.id}/respond`)
      .set('Authorization', `Bearer ${farmerToken}`)
      .send({ decision: 'DECLINE', reason: 'Keeping town name as Kallidaikurichi' })
      .expect(200);
    expect(farmerDeclineRes.body.status).toBe('DECLINED');
    expect(farmerDeclineRes.body.appliedToFarm).toBe(false);

    // Staff/Admin see DDDP field note inside review packet
    const opsDetail = await request(server)
      .get(`/ops/farms/${farmId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(opsDetail.body.dddpFieldNotes[0].note).toBe(noteText);

    // DDDP1 inspects district directory & reports feedback ticket
    const dirRes = await request(server)
      .get('/dddp/directory')
      .set('Authorization', `Bearer ${dddp1.token}`)
      .expect(200);
    expect(dirRes.body.profile.dddpCode).toBe(`TNV-01-${suffix}`);
    expect(dirRes.body.peers.length).toBeGreaterThanOrEqual(2);
    expect(dirRes.body.peers[0].email).toBeUndefined();

    const feedbackRes = await request(server)
      .post('/governance/tickets')
      .set('Authorization', `Bearer ${dddp1.token}`)
      .send({
        kind: 'LISTING_QUALITY',
        priority: 'MEDIUM',
        subject: 'Access bridge needs signboarding before visitors arrive',
        description: 'Farmer agreed to add directional boards before publication review.',
        farmId,
      })
      .expect(201);
    createdTicketIds.push(feedbackRes.body.id as string);

    const myTicketsRes = await request(server)
      .get('/governance/tickets/mine')
      .set('Authorization', `Bearer ${dddp1.token}`)
      .expect(200);
    expect(
      (myTicketsRes.body as Array<{ id: string }>).some((t) => t.id === feedbackRes.body.id)
    ).toBe(true);

    // Reassign farm to DDDP2 -> DDDP1 immediately loses access (403)
    await request(server)
      .post(`/ops/farms/${farmId}/dddp-assign`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ dddpProfileId: dddp2.profileId, reason: 'Handed over to DDDP2' })
      .expect(200);

    // Preserved history: DDDP1 retains ended assignment & audit trail on /dddp/history
    const histRes = await request(server)
      .get('/dddp/history')
      .set('Authorization', `Bearer ${dddp1.token}`)
      .expect(200);
    expect(
      (histRes.body.assignments as Array<{ farm: { id: string }; isActive: boolean }>).some(
        (a) => a.farm.id === farmId && !a.isActive
      )
    ).toBe(true);
    expect(
      (histRes.body.activities as Array<{ action: string; farmName: string | null }>).some(
        (act) =>
          act.action === 'DDDP_FIELD_NOTE_ADDED' &&
          act.farmName === `Banana Orchard ${suffix}`
      )
    ).toBe(true);

    await request(server)
      .get(`/dddp/farms/${farmId}`)
      .set('Authorization', `Bearer ${dddp1.token}`)
      .expect(403);
    await request(server)
      .get(`/dddp/farms/${farmId}`)
      .set('Authorization', `Bearer ${dddp2.token}`)
      .expect(200);

    // Deactivating DDDP2 denies portal access (403)
    await request(server)
      .patch(`/admin/dddps/${dddp2.profileId}/status`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: 'INACTIVE', reason: 'On leave' })
      .expect(200);
    await request(server)
      .get('/dddp/farms')
      .set('Authorization', `Bearer ${dddp2.token}`)
      .expect(403);
  }, 20000);
});
