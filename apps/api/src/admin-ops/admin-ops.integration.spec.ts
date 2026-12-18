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
import { EmailService } from '../notifications/email.adapter';
import { PrismaService } from '../prisma/prisma.service';

const databaseUrl = process.env['DATABASE_URL'];
const describeDb = databaseUrl ? describe : describe.skip;

const SAMPLE_JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46]);

describeDb('F-301 Admin & Staff Verification Governance Integration', () => {
  let app: INestApplication;
  let prismaService: PrismaService;
  let emailService: EmailService;
  const createdUserIds: string[] = [];
  const createdDistrictIds: string[] = [];
  const createdFarmIds: string[] = [];
  const createdCatalogueIds: string[] = [];
  const createdTicketIds: string[] = [];

  beforeAll(async () => {
    process.env['JWT_ACCESS_SECRET'] =
      process.env['JWT_ACCESS_SECRET'] ?? 'integration_test_jwt_secret_at_least_32_chars';
    process.env['EMAIL_PROVIDER'] = 'fake';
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
    emailService = moduleRef.get(EmailService);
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
      if (createdTicketIds.length > 0) {
        await prisma.governanceTicket.deleteMany({ where: { id: { in: createdTicketIds } } });
      }
      if (createdCatalogueIds.length > 0) {
        await prisma.referenceCatalogueItem.deleteMany({
          where: { id: { in: createdCatalogueIds } },
        });
      }
      if (createdDistrictIds.length > 0) {
        await prisma.district.deleteMany({ where: { id: { in: createdDistrictIds } } });
      }
    }
    await app.close();
  });

  it('enforces Staff district scope, MFA, Admin delegation, moderation, revisions, and audit logs', async () => {
    const prisma = prismaService.client!;
    const suffix = Date.now().toString();
    const server = app.getHttpServer();

    const [adminRole, staffRole] = await Promise.all([
      prisma.role.findUniqueOrThrow({ where: { code: 'ADMIN' } }),
      prisma.role.findUniqueOrThrow({ where: { code: 'STAFF' } }),
    ]);

    const districtA = await prisma.district.create({
      data: {
        code: `f301-dist-a-${suffix}`,
        nameEn: `Pollachi ${suffix}`,
        nameTa: `பொள்ளாச்சி ${suffix}`,
        state: 'ONBOARDING',
      },
    });
    const districtB = await prisma.district.create({
      data: {
        code: `f301-dist-b-${suffix}`,
        nameEn: `Thanjavur ${suffix}`,
        nameTa: `தஞ்சாவூர் ${suffix}`,
        state: 'ONBOARDING',
      },
    });
    createdDistrictIds.push(districtA.id, districtB.id);

    async function createMfaUser(email: string, roleId: string, scopeDistrictId?: string) {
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
      if (scopeDistrictId) {
        await prisma.staffDistrictScope.create({
          data: { userId: user.id, districtId: scopeDistrictId },
        });
      }
      const loginRes = await request(server)
        .post('/auth/login')
        .send({ identifier: email, password: 'OpsPass!123' })
        .expect(200);
      const unverifiedToken = loginRes.body.accessToken as string;

      // Without MFA verified, /ops/farms must return 403
      await request(server)
        .get('/ops/farms')
        .set('Authorization', `Bearer ${unverifiedToken}`)
        .expect(403);

      const setupRes = await request(server)
        .post('/auth/mfa/setup')
        .set('Authorization', `Bearer ${unverifiedToken}`)
        .expect(201);
      await request(server)
        .post('/auth/mfa/enable')
        .set('Authorization', `Bearer ${unverifiedToken}`)
        .send({ code: generateTotpCode(setupRes.body.secret) })
        .expect(200);

      return { user, token: unverifiedToken, secret: setupRes.body.secret as string };
    }

    const regularAdmin = await createMfaUser(`f301-admin-${suffix}@example.test`, adminRole.id);
    const staffA = await createMfaUser(
      `f301-staff-a-${suffix}@example.test`,
      staffRole.id,
      districtA.id
    );

    // Register farmer and create + submit two farms (one in districtA, one in districtB)
    const farmerReg = await request(server)
      .post('/farmer/register')
      .send({
        email: `f301-farmer-${suffix}@example.test`,
        phone: `+9182000${suffix.slice(-5)}1`,
        password: 'FarmerPass!123',
        displayName: 'Governance Test Farmer',
        acceptedTerms: true,
      })
      .expect(201);
    createdUserIds.push(farmerReg.body.user.id);
    const farmerToken = farmerReg.body.accessToken as string;

    async function createSubmittedFarm(name: string, districtId: string) {
      const created = await request(server)
        .post('/farmer/farms')
        .set('Authorization', `Bearer ${farmerToken}`)
        .send({
          name,
          nameTa: `${name} தமிழ்`,
          districtId,
          city: 'Pollachi Town',
          address: 'Canal Road 14',
          description: 'Clean rural homestead farm for educational visits.',
          suggestedCapacity: 20,
        })
        .expect(201);
      const farmId = created.body.id as string;
      createdFarmIds.push(farmId);

      await request(server)
        .patch(`/farmer/farms/${farmId}`)
        .set('Authorization', `Bearer ${farmerToken}`)
        .send({
          publicContactPhone: '+919500099988',
          publicContactWhatsapp: '+919500099988',
          publicContactConsent: true,
        })
        .expect(200);

      const photoRes = await request(server)
        .post(`/farmer/farms/${farmId}/media`)
        .set('Authorization', `Bearer ${farmerToken}`)
        .attach('file', SAMPLE_JPEG, { filename: 'farm.jpg', contentType: 'image/jpeg' })
        .expect(201);

      await request(server)
        .post(`/farmer/farms/${farmId}/submit`)
        .set('Authorization', `Bearer ${farmerToken}`)
        .expect(200);

      return { farmId, mediaId: photoRes.body.id as string };
    }

    const farmA = await createSubmittedFarm(`Green Acres ${suffix}`, districtA.id);
    const farmB = await createSubmittedFarm(`Delta Paddy ${suffix}`, districtB.id);

    // Staff scoped to districtA sees farmA in queue, NOT farmB
    const staffQueue = await request(server)
      .get('/ops/farms')
      .set('Authorization', `Bearer ${staffA.token}`)
      .expect(200);
    const staffFarmIds = (staffQueue.body.items as Array<{ id: string }>).map((f) => f.id);
    expect(staffFarmIds).toContain(farmA.farmId);
    expect(staffFarmIds).not.toContain(farmB.farmId);

    // Staff scoped to districtA cannot inspect or act on farmB
    await request(server)
      .get(`/ops/farms/${farmB.farmId}`)
      .set('Authorization', `Bearer ${staffA.token}`)
      .expect(403);
    await request(server)
      .post(`/ops/farms/${farmB.farmId}/start-review`)
      .set('Authorization', `Bearer ${staffA.token}`)
      .send({})
      .expect(403);

    // Staff starts review on farmA and moderates its photo
    await request(server)
      .post(`/ops/farms/${farmA.farmId}/start-review`)
      .set('Authorization', `Bearer ${staffA.token}`)
      .send({ evidenceNotes: 'Initial document check started' })
      .expect(200);

    await request(server)
      .patch(`/ops/farms/${farmA.farmId}/media/${farmA.mediaId}/moderate`)
      .set('Authorization', `Bearer ${staffA.token}`)
      .send({ status: 'APPROVED' })
      .expect(200);

    // Request correction requires reason
    await request(server)
      .post(`/ops/farms/${farmA.farmId}/request-correction`)
      .set('Authorization', `Bearer ${staffA.token}`)
      .send({})
      .expect(400);

    await request(server)
      .post(`/ops/farms/${farmA.farmId}/request-correction`)
      .set('Authorization', `Bearer ${staffA.token}`)
      .send({ reason: 'Add clearer arrival directions' })
      .expect(200);

    // Farmer updates & resubmits, Staff restarts review
    await request(server)
      .patch(`/farmer/farms/${farmA.farmId}`)
      .set('Authorization', `Bearer ${farmerToken}`)
      .send({ roadAccessInfo: 'Take NH83 past the canal bridge' })
      .expect(200);
    await request(server)
      .post(`/farmer/farms/${farmA.farmId}/submit`)
      .set('Authorization', `Bearer ${farmerToken}`)
      .expect(200);
    await request(server)
      .post(`/ops/farms/${farmA.farmId}/start-review`)
      .set('Authorization', `Bearer ${staffA.token}`)
      .send({})
      .expect(200);

    // Staff does NOT have farm.approve by default
    await request(server)
      .post(`/ops/farms/${farmA.farmId}/approve`)
      .set('Authorization', `Bearer ${staffA.token}`)
      .send({ reason: 'Unauthorized attempt' })
      .expect(403);

    // STAFF cannot delegate farm.approve (ADMIN only)
    await request(server)
      .post(`/admin/staff/${staffA.user.id}/farm-approve`)
      .set('Authorization', `Bearer ${staffA.token}`)
      .send({ enabled: true })
      .expect(403);

    // ADMIN delegates farm.approve to staffA
    await request(server)
      .post(`/admin/staff/${staffA.user.id}/farm-approve`)
      .set('Authorization', `Bearer ${regularAdmin.token}`)
      .send({ enabled: true })
      .expect(200);

    // Now staffA can approve farmA
    const approvedRes = await request(server)
      .post(`/ops/farms/${farmA.farmId}/approve`)
      .set('Authorization', `Bearer ${staffA.token}`)
      .send({ reason: 'Verified via field check' })
      .expect(200);
    expect(approvedRes.body.status).toBe('APPROVED');

    // Admin staff directory exposes Staff scopes and delegation state; Staff cannot list it
    await request(server)
      .get('/admin/staff')
      .set('Authorization', `Bearer ${staffA.token}`)
      .expect(403);
    const staffDirRes = await request(server)
      .get('/admin/staff')
      .set('Authorization', `Bearer ${regularAdmin.token}`)
      .expect(200);
    const listedStaff = (
      staffDirRes.body as Array<{ id: string; farmApproveDelegated: boolean; districts: Array<{ id: string }> }>
    ).find((u) => u.id === staffA.user.id);
    expect(listedStaff?.farmApproveDelegated).toBe(true);
    expect(listedStaff?.districts.map((d) => d.id)).toContain(districtA.id);

    // Staff cannot publish (Admin-only)
    await request(server)
      .post(`/admin/farms/${farmA.farmId}/publish`)
      .set('Authorization', `Bearer ${staffA.token}`)
      .send({})
      .expect(403);

    // Regular Admin publishes farmA
    const publishedRes = await request(server)
      .post(`/admin/farms/${farmA.farmId}/publish`)
      .set('Authorization', `Bearer ${regularAdmin.token}`)
      .send({ reason: 'Ready for public listing' })
      .expect(200);
    expect(publishedRes.body.status).toBe('PUBLISHED');

    // Farmer submits a major revision on published farmA -> Admin approves revision
    const revCreate = await request(server)
      .patch(`/farmer/farms/${farmA.farmId}`)
      .set('Authorization', `Bearer ${farmerToken}`)
      .send({ description: 'Updated verified rural homestead farm description for visitors.' })
      .expect(200);
    expect(revCreate.body.revisionCreated).toBe(true);

    const detailBefore = await request(server)
      .get(`/ops/farms/${farmA.farmId}`)
      .set('Authorization', `Bearer ${regularAdmin.token}`)
      .expect(200);
    const pendingRevision = detailBefore.body.revisions.find(
      (r: { status: string }) => r.status === 'PENDING'
    );
    expect(pendingRevision).toBeDefined();

    // Dedicated Admin revisions endpoint lists the pending revision and rejects Staff (403)
    const adminRevsRes = await request(server)
      .get('/admin/revisions?status=PENDING')
      .set('Authorization', `Bearer ${regularAdmin.token}`)
      .expect(200);
    const listedRev = (adminRevsRes.body.items as Array<{ id: string; awaitingFarmerApproval: boolean }>).find(
      (r) => r.id === pendingRevision.id
    );
    expect(listedRev).toBeDefined();
    expect(listedRev!.awaitingFarmerApproval).toBe(false);

    await request(server)
      .get('/admin/revisions')
      .set('Authorization', `Bearer ${staffA.token}`)
      .expect(403);

    await request(server)
      .post(`/admin/farms/${farmA.farmId}/revisions/${pendingRevision.id}/review`)
      .set('Authorization', `Bearer ${regularAdmin.token}`)
      .send({ decision: 'APPROVED', reason: 'Text edit verified' })
      .expect(200);

    const updatedFarm = await prisma.farm.findUniqueOrThrow({ where: { id: farmA.farmId } });
    expect(updatedFarm.description).toBe(
      'Updated verified rural homestead farm description for visitors.'
    );

    // Admin suspend requires reason; verify audit log recorded
    await request(server)
      .post(`/admin/farms/${farmA.farmId}/suspend`)
      .set('Authorization', `Bearer ${regularAdmin.token}`)
      .send({})
      .expect(400);

    await request(server)
      .post(`/admin/farms/${farmA.farmId}/suspend`)
      .set('Authorization', `Bearer ${regularAdmin.token}`)
      .send({ reason: 'Temporary safety inspection' })
      .expect(200);

    const auditRes = await request(server)
      .get(`/admin/audit-logs?targetId=${farmA.farmId}`)
      .set('Authorization', `Bearer ${regularAdmin.token}`)
      .expect(200);
    const actions = (auditRes.body.items as Array<{ action: string }>).map((a) => a.action);
    expect(actions).toContain('FARM_REVIEW_STARTED');
    expect(actions).toContain('FARM_CORRECTION_REQUESTED');
    expect(actions).toContain('FARM_APPROVED');
    expect(actions).toContain('FARM_PUBLISHED');
    expect(actions).toContain('FARM_SUSPENDED');

    const datedAuditRes = await request(server)
      .get(`/admin/audit-logs?targetId=${farmA.farmId}&from=2000-01-01&to=2999-12-31`)
      .set('Authorization', `Bearer ${regularAdmin.token}`)
      .expect(200);
    expect(datedAuditRes.body.items.map((item: { action: string }) => item.action)).toContain('FARM_SUSPENDED');
    expect(datedAuditRes.body.pagination.total).toBeGreaterThan(0);

    await request(server)
      .get('/admin/audit-logs?from=2026-12-31&to=2026-12-01')
      .set('Authorization', `Bearer ${regularAdmin.token}`)
      .expect(400);

    // Admin governance directories & system health; Staff must be blocked (403)
    await request(server)
      .get('/admin/users')
      .set('Authorization', `Bearer ${staffA.token}`)
      .expect(403);
    await request(server)
      .get('/admin/partners')
      .set('Authorization', `Bearer ${staffA.token}`)
      .expect(403);
    await request(server)
      .get('/admin/system-health')
      .set('Authorization', `Bearer ${staffA.token}`)
      .expect(403);

    const usersRes = await request(server)
      .get(`/admin/users?search=${encodeURIComponent(staffA.user.email ?? '')}`)
      .set('Authorization', `Bearer ${regularAdmin.token}`)
      .expect(200);
    expect((usersRes.body.items as Array<{ id: string }>).some((u) => u.id === staffA.user.id)).toBe(true);

    // Staff without farm.approve gets 403 on farm rejection, and getFarmForReview omits private farmer email/phone for Staff
    await request(server)
      .post(`/ops/farms/${farmA.farmId}/reject`)
      .set('Authorization', `Bearer ${staffA.token}`)
      .send({ reason: 'Reject without permission' })
      .expect(403);
    const staffDetailView = await request(server)
      .get(`/ops/farms/${farmA.farmId}`)
      .set('Authorization', `Bearer ${staffA.token}`)
      .expect(200);
    expect(staffDetailView.body.farmerUser.email).toBeUndefined();
    expect(staffDetailView.body.farmerUser.phone).toBeUndefined();

    // Admin issues audited 1-time password reset dispatched via email (never returned in response) and revokes prior sessions; Staff gets 403
    await request(server)
      .post(`/admin/users/${regularAdmin.user.id}/reset-password`)
      .set('Authorization', `Bearer ${staffA.token}`)
      .send({ reason: 'Unauthorized attempt' })
      .expect(403);
    const resetRes = await request(server)
      .post(`/admin/users/${staffA.user.id}/reset-password`)
      .set('Authorization', `Bearer ${regularAdmin.token}`)
      .send({ reason: 'Staff forgot portal password' })
      .expect(200);
    expect(resetRes.body.resetToken).toBeUndefined();
    expect(resetRes.body.deliveryStatus).toBe('SENT');
    const adminDispatchedReset = [...emailService.fakeAdapter.sentMessages]
      .reverse()
      .find((m) => m.toEmail === staffA.user.email && m.category === 'RESET_PASSWORD');
    expect(adminDispatchedReset).toBeDefined();

    // Prior staff token was revoked on admin reset -> must relogin
    await request(server)
      .get('/ops/farms')
      .set('Authorization', `Bearer ${staffA.token}`)
      .expect(401);
    const staffReloginAfterReset = await request(server)
      .post('/auth/login')
      .send({
        identifier: `f301-staff-a-${suffix}@example.test`,
        password: 'OpsPass!123',
        totpCode: generateTotpCode(staffA.secret),
      })
      .expect(200);
    const staffTokenPreSuspend = staffReloginAfterReset.body.accessToken as string;

    // Admin suspends (revoking sessions -> old token gets 401) and reactivates Staff account cleanly
    await request(server)
      .patch(`/admin/users/${staffA.user.id}/status`)
      .set('Authorization', `Bearer ${regularAdmin.token}`)
      .send({ status: 'SUSPENDED', reason: 'Governance suspension check' })
      .expect(200);
    await request(server)
      .get('/ops/farms')
      .set('Authorization', `Bearer ${staffTokenPreSuspend}`)
      .expect(401);
    await request(server)
      .patch(`/admin/users/${staffA.user.id}/status`)
      .set('Authorization', `Bearer ${regularAdmin.token}`)
      .send({ status: 'ACTIVE', reason: 'Governance reactivation check' })
      .expect(200);

    const partnersRes = await request(server)
      .get('/admin/partners?limit=10')
      .set('Authorization', `Bearer ${regularAdmin.token}`)
      .expect(200);
    expect(Array.isArray(partnersRes.body.items)).toBe(true);
    expect(partnersRes.body.pagination.limit).toBe(10);

    const auditCursorPage1 = await request(server)
      .get('/admin/audit-logs?limit=2')
      .set('Authorization', `Bearer ${regularAdmin.token}`)
      .expect(200);
    expect(auditCursorPage1.body.items.length).toBe(2);
    expect(auditCursorPage1.body.pagination.hasNext).toBe(true);
    expect(typeof auditCursorPage1.body.pagination.nextCursor).toBe('string');

    const auditCursorPage2 = await request(server)
      .get(
        `/admin/audit-logs?limit=2&direction=next&cursor=${encodeURIComponent(
          auditCursorPage1.body.pagination.nextCursor as string
        )}`
      )
      .set('Authorization', `Bearer ${regularAdmin.token}`)
      .expect(200);
    expect(auditCursorPage2.body.items.length).toBeGreaterThanOrEqual(1);
    expect(auditCursorPage2.body.items[0].id).not.toBe(auditCursorPage1.body.items[0].id);
    expect(auditCursorPage2.body.items[0].id).not.toBe(auditCursorPage1.body.items[1].id);
    expect(auditCursorPage2.body.pagination.hasPrev).toBe(true);

    const auditBackToPage1 = await request(server)
      .get(
        `/admin/audit-logs?limit=2&direction=prev&cursor=${encodeURIComponent(
          auditCursorPage2.body.pagination.prevCursor as string
        )}`
      )
      .set('Authorization', `Bearer ${regularAdmin.token}`)
      .expect(200);
    expect(auditBackToPage1.body.items.map((row: { id: string }) => row.id)).toEqual(
      auditCursorPage1.body.items.map((row: { id: string }) => row.id)
    );

    await request(server)
      .get('/admin/audit-logs?cursor=tampered-bad-cursor')
      .set('Authorization', `Bearer ${regularAdmin.token}`)
      .expect(400);

    const sysHealthRes = await request(server)
      .get('/admin/system-health')
      .set('Authorization', `Bearer ${regularAdmin.token}`)
      .expect(200);
    expect(sysHealthRes.body.services.database).toBe('up');
    expect(typeof sysHealthRes.body.metrics.totalUsers).toBe('number');

    // Reference Catalogues CRUD & public active visibility
    const catRes = await request(server)
      .post('/admin/catalogues')
      .set('Authorization', `Bearer ${regularAdmin.token}`)
      .send({
        category: 'FARM_CATEGORY',
        code: `test-cat-${suffix}`,
        labelEn: 'Test Farm Category',
        labelTa: 'சோதனை வகை',
        sortOrder: 99,
      })
      .expect(201);
    createdCatalogueIds.push(catRes.body.id as string);

    const publicCatalogues = await request(server).get('/public/catalogues').expect(200);
    expect(
      (publicCatalogues.body as Array<{ id: string }>).some((c) => c.id === catRes.body.id)
    ).toBe(true);

    // Farmer can assign an active FARM_CATEGORY on their draft farm, and inactive/unknown codes are rejected
    const catDraftRes = await request(server)
      .post('/farmer/farms')
      .set('Authorization', `Bearer ${farmerToken}`)
      .send({ districtId: districtA.id, name: `Category Test Farm ${suffix}` })
      .expect(201);
    const catDraftId = (catDraftRes.body as { id: string }).id;

    await request(server)
      .patch(`/farmer/farms/${catDraftId}`)
      .set('Authorization', `Bearer ${farmerToken}`)
      .send({ categoryCode: `test-cat-${suffix}` })
      .expect(200);

    // Deactivate catalogue item -> hidden from public catalogues and rejected on new assignments
    await request(server)
      .patch(`/admin/catalogues/${catRes.body.id}`)
      .set('Authorization', `Bearer ${regularAdmin.token}`)
      .send({ isActive: false })
      .expect(200);
    const publicCataloguesAfter = await request(server).get('/public/catalogues').expect(200);
    expect(
      (publicCataloguesAfter.body as Array<{ id: string }>).some((c) => c.id === catRes.body.id)
    ).toBe(false);

    const invalidCatRes = await request(server)
      .patch(`/farmer/farms/${catDraftId}`)
      .set('Authorization', `Bearer ${farmerToken}`)
      .send({ categoryCode: `test-cat-${suffix}` })
      .expect(400);
    expect(invalidCatRes.body.code).toBe('INVALID_FARM_CATEGORY');

    // Edit labels on referenced FARM_CATEGORY succeeds while code change & delete are blocked when used by a farm
    const editedCat = await request(server)
      .patch(`/admin/catalogues/${catRes.body.id}`)
      .set('Authorization', `Bearer ${regularAdmin.token}`)
      .send({ labelEn: 'Edited Category Label', sortOrder: 12 })
      .expect(200);
    expect(editedCat.body.labelEn).toBe('Edited Category Label');
    expect(editedCat.body.sortOrder).toBe(12);

    const codeLockedRes = await request(server)
      .patch(`/admin/catalogues/${catRes.body.id}`)
      .set('Authorization', `Bearer ${regularAdmin.token}`)
      .send({ code: `renamed-cat-${suffix}` })
      .expect(409);
    expect(codeLockedRes.body.code).toBe('CATALOGUE_CODE_IN_USE');

    const deleteInUseCat = await request(server)
      .delete(`/admin/catalogues/${catRes.body.id}`)
      .set('Authorization', `Bearer ${regularAdmin.token}`)
      .expect(409);
    expect(deleteInUseCat.body.code).toBe('CATALOGUE_ITEM_IN_USE');

    // Staff cannot create, edit, or delete catalogues (403); Admin can edit code and delete unused presets
    const tagRes = await request(server)
      .post('/admin/catalogues')
      .set('Authorization', `Bearer ${regularAdmin.token}`)
      .send({
        category: 'ACTIVITY_TAG',
        code: `temp-tag-${suffix}`,
        labelEn: 'Temporary Activity',
        sortOrder: 5,
      })
      .expect(201);
    const staffFreshLogin = await request(server)
      .post('/auth/login')
      .send({
        identifier: `f301-staff-a-${suffix}@example.test`,
        password: 'OpsPass!123',
        totpCode: generateTotpCode(staffA.secret),
      })
      .expect(200);
    const staffFreshToken = staffFreshLogin.body.accessToken as string;

    await request(server)
      .patch(`/admin/catalogues/${tagRes.body.id}`)
      .set('Authorization', `Bearer ${staffFreshToken}`)
      .send({ labelEn: 'Blocked Edit' })
      .expect(403);
    await request(server)
      .delete(`/admin/catalogues/${tagRes.body.id}`)
      .set('Authorization', `Bearer ${staffFreshToken}`)
      .expect(403);

    const tagEdited = await request(server)
      .patch(`/admin/catalogues/${tagRes.body.id}`)
      .set('Authorization', `Bearer ${regularAdmin.token}`)
      .send({ code: `temp-tag-v2-${suffix}`, labelEn: 'Temporary Activity V2' })
      .expect(200);
    expect(tagEdited.body.code).toBe(`temp-tag-v2-${suffix}`);

    await request(server)
      .delete(`/admin/catalogues/${tagRes.body.id}`)
      .set('Authorization', `Bearer ${regularAdmin.token}`)
      .expect(200);
    expect(await prisma.referenceCatalogueItem.findUnique({ where: { id: tagRes.body.id } })).toBeNull();

    // Governance Tickets (Farmer moderation appeal + Admin triage/resolve)
    const appealRes = await request(server)
      .post('/governance/tickets')
      .set('Authorization', `Bearer ${farmerToken}`)
      .send({
        kind: 'MODERATION_APPEAL',
        priority: 'HIGH',
        subject: 'Appeal suspension after fix',
        description: 'We addressed the gate safety railing issue.',
        farmId: farmA.farmId,
      })
      .expect(201);
    createdTicketIds.push(appealRes.body.id as string);

    const opsTickets = await request(server)
      .get('/ops/tickets?kind=MODERATION_APPEAL')
      .set('Authorization', `Bearer ${regularAdmin.token}`)
      .expect(200);
    expect((opsTickets.body.items as Array<{ id: string }>).some((t) => t.id === appealRes.body.id)).toBe(
      true
    );

    const resolvedTicket = await request(server)
      .patch(`/ops/tickets/${appealRes.body.id}/status`)
      .set('Authorization', `Bearer ${regularAdmin.token}`)
      .send({ status: 'RESOLVED', resolutionNotes: 'Inspection verified and cleared.' })
      .expect(200);
    expect(resolvedTicket.body.status).toBe('RESOLVED');

    // Automated risk alerts array returned on OpsFarmReview detail
    expect(Array.isArray(detailBefore.body.riskAlerts)).toBe(true);
    expect(
      (detailBefore.body.riskAlerts as Array<{ code: string }>).some(
        (a) => a.code === 'MISSING_COORDINATES'
      )
    ).toBe(true);

    // Staff Operations parity (D-031): Staff re-login after reactivation, district filter (/staff/districts),
    // ticket triage + escalation, and delegated permissions (farm.suspend, dddp.assign) with district scoping.
    const staffRelogin1 = await request(server)
      .post('/auth/login')
      .send({
        identifier: `f301-staff-a-${suffix}@example.test`,
        password: 'OpsPass!123',
        totpCode: generateTotpCode(staffA.secret),
      })
      .expect(200);
    const staffFreshToken1 = staffRelogin1.body.accessToken as string;

    const staffDistrictsRes = await request(server)
      .get('/staff/districts')
      .set('Authorization', `Bearer ${staffFreshToken1}`)
      .expect(200);
    expect(
      (staffDistrictsRes.body as Array<{ id: string }>).some((d) => d.id === districtA.id)
    ).toBe(true);
    expect(
      (staffDistrictsRes.body as Array<{ id: string }>).some((d) => d.id === districtB.id)
    ).toBe(false);

    const staffTicketsRes = await request(server)
      .get('/ops/tickets')
      .set('Authorization', `Bearer ${staffFreshToken1}`)
      .expect(200);
    expect((staffTicketsRes.body.items as Array<{ id: string }>).some((t) => t.id === appealRes.body.id)).toBe(
      true
    );

    const urgentEsc = await request(server)
      .post('/governance/tickets')
      .set('Authorization', `Bearer ${staffFreshToken1}`)
      .send({
        kind: 'SAFETY_INCIDENT',
        priority: 'CRITICAL',
        subject: 'Staff safety escalation on gate barrier',
        description: 'Immediate inspection required on visitors gate approach.',
        farmId: farmA.farmId,
      })
      .expect(201);
    createdTicketIds.push(urgentEsc.body.id as string);

    // Without delegated farm.suspend, Staff cannot suspend district farm
    await request(server)
      .post(`/admin/farms/${farmA.farmId}/suspend`)
      .set('Authorization', `Bearer ${staffFreshToken1}`)
      .send({ reason: 'Not delegated yet' })
      .expect(403);

    // Admin delegates farm.suspend and dddp.assign to Staff, and re-publishes farmA for test
    await request(server)
      .post(`/admin/staff/${staffA.user.id}/permissions`)
      .set('Authorization', `Bearer ${regularAdmin.token}`)
      .send({ permissionKey: 'farm.suspend', enabled: true })
      .expect(200);
    await request(server)
      .post(`/admin/staff/${staffA.user.id}/permissions`)
      .set('Authorization', `Bearer ${regularAdmin.token}`)
      .send({ permissionKey: 'dddp.assign', enabled: true })
      .expect(200);
    await request(server)
      .post(`/admin/farms/${farmA.farmId}/publish`)
      .set('Authorization', `Bearer ${regularAdmin.token}`)
      .send({ reason: 'Republish before delegated staff suspension check' })
      .expect(200);

    const staffRelogin2 = await request(server)
      .post('/auth/login')
      .send({
        identifier: `f301-staff-a-${suffix}@example.test`,
        password: 'OpsPass!123',
        totpCode: generateTotpCode(staffA.secret),
      })
      .expect(200);
    const staffFreshToken2 = staffRelogin2.body.accessToken as string;

    // Staff with farm.suspend can suspend assigned districtA farm, cannot publish, cannot suspend districtB farm
    await request(server)
      .post(`/admin/farms/${farmA.farmId}/suspend`)
      .set('Authorization', `Bearer ${staffFreshToken2}`)
      .send({ reason: 'Delegated urgent safety hold' })
      .expect(200);
    await request(server)
      .post(`/admin/farms/${farmA.farmId}/publish`)
      .set('Authorization', `Bearer ${staffFreshToken2}`)
      .send({})
      .expect(403);
    await request(server)
      .post(`/admin/farms/${farmB.farmId}/suspend`)
      .set('Authorization', `Bearer ${staffFreshToken2}`)
      .send({ reason: 'Outside assigned district' })
      .expect(403);
  }, 20000);
});
