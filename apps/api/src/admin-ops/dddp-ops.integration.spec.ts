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

describeDb('F-304 Manual DDDP Assignment & District Invariants Integration', () => {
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
      if (createdUserIds.length > 0) {
        await prisma.farm.deleteMany({ where: { farmerUserId: { in: createdUserIds } } });
        await prisma.auditLog.deleteMany({ where: { actorUserId: { in: createdUserIds } } });
        await prisma.auditLog.deleteMany({ where: { targetId: { in: createdUserIds } } });
        await prisma.session.deleteMany({ where: { userId: { in: createdUserIds } } });
        await prisma.userInvite.deleteMany({ where: { invitedById: { in: createdUserIds } } });
        await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } });
      }
      if (createdDistrictIds.length > 0) {
        await prisma.district.deleteMany({ where: { id: { in: createdDistrictIds } } });
      }
    }
    await app.close();
  });

  it('enforces farmer DDDP request, partner separation, same-district assignment, and history', async () => {
    const prisma = prismaService.client!;
    const suffix = Date.now().toString();
    const server = app.getHttpServer();

    const [adminRole, dddpRole, franchiseRole] = await Promise.all([
      prisma.role.findUniqueOrThrow({ where: { code: 'ADMIN' } }),
      prisma.role.findUniqueOrThrow({ where: { code: 'DDDP' } }),
      prisma.role.findUniqueOrThrow({ where: { code: 'FRANCHISE_PARTNER' } }),
    ]);

    const districtA = await prisma.district.create({
      data: {
        code: `f304-a-${suffix}`,
        nameEn: `Erode ${suffix}`,
        nameTa: `ஈரோடு ${suffix}`,
        state: 'ONBOARDING',
      },
    });
    const districtB = await prisma.district.create({
      data: {
        code: `f304-b-${suffix}`,
        nameEn: `Karur ${suffix}`,
        nameTa: `கரூர் ${suffix}`,
        state: 'ONBOARDING',
      },
    });
    createdDistrictIds.push(districtA.id, districtB.id);

    const adminUser = await prisma.user.create({
      data: {
        email: `f304-admin-${suffix}@example.test`,
        fullName: 'DDDP Ops Admin',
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

    // Create 3 DDDP users (A1 & A2 in District A, B1 in District B) + 1 Franchise partner
    const dddpUserA1 = await prisma.user.create({
      data: { email: `dddp-a1-${suffix}@example.test`, fullName: 'DDDP A1', status: 'ACTIVE' },
    });
    const dddpUserA2 = await prisma.user.create({
      data: { email: `dddp-a2-${suffix}@example.test`, fullName: 'DDDP A2', status: 'ACTIVE' },
    });
    const dddpUserB1 = await prisma.user.create({
      data: { email: `dddp-b1-${suffix}@example.test`, fullName: 'DDDP B1', status: 'ACTIVE' },
    });
    const franchiseUser = await prisma.user.create({
      data: { email: `fran-${suffix}@example.test`, fullName: 'Franchise Partner', status: 'ACTIVE' },
    });
    createdUserIds.push(dddpUserA1.id, dddpUserA2.id, dddpUserB1.id, franchiseUser.id);

    await prisma.userRole.createMany({
      data: [
        { userId: dddpUserA1.id, roleId: dddpRole.id },
        { userId: dddpUserA2.id, roleId: dddpRole.id },
        { userId: dddpUserB1.id, roleId: dddpRole.id },
        { userId: franchiseUser.id, roleId: dddpRole.id },
        { userId: franchiseUser.id, roleId: franchiseRole.id },
      ],
    });

    // Rule 4: Franchise partner cannot become a DDDP profile (409)
    await request(server)
      .post('/admin/dddps')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        userId: franchiseUser.id,
        dddpCode: `FRAN-${suffix}`,
        districtId: districtA.id,
      })
      .expect(409);

    const profA1 = await request(server)
      .post('/admin/dddps')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ userId: dddpUserA1.id, dddpCode: `ERD-01-${suffix}`, districtId: districtA.id })
      .expect(201);
    const profA2 = await request(server)
      .post('/admin/dddps')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ userId: dddpUserA2.id, districtId: districtA.id })
      .expect(201);
    expect(profA2.body.dddpCode).toMatch(/^TTPS-DDDP-\d{6}$/);
    const profB1 = await request(server)
      .post('/admin/dddps')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ userId: dddpUserB1.id, districtId: districtB.id })
      .expect(201);
    expect(profB1.body.dddpCode).toMatch(/^TTPS-DDDP-\d{6}$/);
    const seqA2 = Number.parseInt((profA2.body.dddpCode as string).replace('TTPS-DDDP-', ''), 10);
    const seqB1 = Number.parseInt((profB1.body.dddpCode as string).replace('TTPS-DDDP-', ''), 10);
    expect(seqB1).toBe(seqA2 + 1);

    // Farmer creates farm in District A & requests DDDP support
    const farmerReg = await request(server)
      .post('/farmer/register')
      .send({
        email: `f304-farmer-${suffix}@example.test`,
        phone: `+9183000${suffix.slice(-5)}1`,
        password: 'FarmerPass!123',
        displayName: 'Erode Farmer',
        acceptedTerms: true,
      })
      .expect(201);
    createdUserIds.push(farmerReg.body.user.id);
    const farmerToken = farmerReg.body.accessToken as string;

    const farmRes = await request(server)
      .post('/farmer/farms')
      .set('Authorization', `Bearer ${farmerToken}`)
      .send({ districtId: districtA.id, name: `Turmeric Farm ${suffix}` })
      .expect(201);
    const farmId = farmRes.body.id as string;

    await request(server)
      .post(`/farmer/farms/${farmId}/dddp-request`)
      .set('Authorization', `Bearer ${farmerToken}`)
      .send({ notes: 'Need help uploading documents' })
      .expect(201);

    // Duplicate pending request rejected (409); farmer cannot assign DDDP directly (403)
    await request(server)
      .post(`/farmer/farms/${farmId}/dddp-request`)
      .set('Authorization', `Bearer ${farmerToken}`)
      .send({ notes: 'Duplicate request' })
      .expect(409);
    await request(server)
      .post(`/ops/farms/${farmId}/dddp-assign`)
      .set('Authorization', `Bearer ${farmerToken}`)
      .send({ dddpProfileId: profA1.body.id })
      .expect(403);

    // Cross-district assignment rejected (400)
    await request(server)
      .post(`/ops/farms/${farmId}/dddp-assign`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ dddpProfileId: profB1.body.id })
      .expect(400);

    // Inactive/Suspended DDDP rejected (409)
    await request(server)
      .patch(`/admin/dddps/${profA2.body.id}/status`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: 'INACTIVE', reason: 'On leave' })
      .expect(200);
    await request(server)
      .post(`/ops/farms/${farmId}/dddp-assign`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ dddpProfileId: profA2.body.id })
      .expect(409);

    // Reactivate A2, assign A1 first -> then reassign to A2
    const pendingBefore = await request(server)
      .get('/ops/dddp-requests?status=PENDING')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(
      (pendingBefore.body.requests as Array<{ farm: { id: string } }>).some(
        (r) => r.farm.id === farmId
      )
    ).toBe(true);

    await request(server)
      .patch(`/admin/dddps/${profA2.body.id}/status`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: 'ACTIVE' })
      .expect(200);

    const assign1 = await request(server)
      .post(`/ops/farms/${farmId}/dddp-assign`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ dddpProfileId: profA1.body.id, reason: 'Initial onboarding pairing' })
      .expect(200);
    expect(assign1.body.isActive).toBe(true);

    // Farmer support request marked ASSIGNED
    const statusAfterAssign = await request(server)
      .get(`/farmer/farms/${farmId}/status`)
      .set('Authorization', `Bearer ${farmerToken}`)
      .expect(200);
    expect(statusAfterAssign.body.dddpSupportRequests[0].status).toBe('ASSIGNED');
    expect(statusAfterAssign.body.dddpAssignments[0].dddpProfile.id).toBe(profA1.body.id);

    // Reassign to A2 -> max 1 active, previous assignment preserved with endedAt & endReason
    const assign2 = await request(server)
      .post(`/ops/farms/${farmId}/dddp-assign`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ dddpProfileId: profA2.body.id, reason: 'Closer local coordinator' })
      .expect(200);
    expect(assign2.body.isActive).toBe(true);
    expect(assign2.body.dddpProfile.id).toBe(profA2.body.id);

    const allAssignments = await prisma.farmDDDPAssignment.findMany({
      where: { farmId },
      orderBy: { assignedAt: 'asc' },
    });
    expect(allAssignments).toHaveLength(2);
    expect(allAssignments[0]?.isActive).toBe(false);
    expect(allAssignments[0]?.endReason).toBe('Closer local coordinator');
    expect(allAssignments[1]?.isActive).toBe(true);

    // Moving DDDP district while actively assigned is rejected (409)
    await request(server)
      .patch(`/admin/dddps/${profA2.body.id}/district`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ districtId: districtB.id, reason: 'Cross-district relocation check' })
      .expect(409);

    // Unassign preserves full history cleanly
    await request(server)
      .post(`/ops/farms/${farmId}/dddp-unassign`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ reason: 'Completed onboarding phase' })
      .expect(200);
    const activeCount = await prisma.farmDDDPAssignment.count({
      where: { farmId, isActive: true },
    });
    expect(activeCount).toBe(0);

    // Moving DDDP district when historical assignment exists is blocked (409) to preserve district FK integrity
    await request(server)
      .patch(`/admin/dddps/${profA2.body.id}/district`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ districtId: districtB.id, reason: 'Blocked due to assignment history' })
      .expect(409);

    // Fresh DDDP profile with zero assignments (profB1) can move district cleanly
    const movedDistrict = await request(server)
      .patch(`/admin/dddps/${profB1.body.id}/district`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ districtId: districtA.id, reason: 'Reassigned before first farm assignment' })
      .expect(200);
    expect(movedDistrict.body.districtId).toBe(districtA.id);

    // assignmentHistory returned in GET /ops/dddp-requests
    const reqOverviewAfter = await request(server)
      .get('/ops/dddp-requests')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(
      (reqOverviewAfter.body.assignmentHistory as Array<{ farmId: string }>).some(
        (h) => h.farmId === farmId
      )
    ).toBe(true);

    // Farmer submits another DDDP request -> Admin rejects with audit reason
    const secondReq = await request(server)
      .post(`/farmer/farms/${farmId}/dddp-request`)
      .set('Authorization', `Bearer ${farmerToken}`)
      .send({ notes: 'Follow-up onboarding request' })
      .expect(201);
    const rejectRes = await request(server)
      .post(`/ops/dddp-requests/${secondReq.body.id}/reject`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ reason: 'Onboarding support already completed' })
      .expect(200);
    expect(rejectRes.body.status).toBe('REJECTED');

    await request(server)
      .post(`/ops/dddp-requests/${secondReq.body.id}/reject`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ reason: 'Duplicate rejection check' })
      .expect(409);

    // Invite revoke invalidates token immediately
    const revInvite = await request(server)
      .post('/admin/invites')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ email: `f304-revoked-${suffix}@example.test`, roleCode: 'DDDP', districtIds: [] })
      .expect(201);
    await request(server)
      .post(`/admin/invites/${revInvite.body.inviteId}/revoke`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    await request(server)
      .post('/auth/invite/accept')
      .send({
        token: revInvite.body.inviteToken,
        password: 'DddpPassword!123',
        fullName: 'Revoked User',
      })
      .expect(401);
  }, 20000);
});
