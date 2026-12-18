import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { RoleCode } from '@ttps/shared';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../app.module';
import { EmailService } from '../notifications/email.adapter';
import { PrismaService } from '../prisma/prisma.service';
import { hashPassword } from './crypto';
import { GoogleTokenVerifier, VerifiedGoogleProfile } from './google-token.verifier';
import { generateTotpCode } from './totp';

const databaseUrl = process.env['DATABASE_URL'];
const describeDb = databaseUrl ? describe : describe.skip;

describeDb('F-103 Auth & Role Isolation HTTP Integration', () => {
  let app: INestApplication;
  let prismaService: PrismaService;
  let emailService: EmailService;
  const testUserIds: string[] = [];
  const testInviteIds: string[] = [];
  const mockGoogleProfiles = new Map<string, VerifiedGoogleProfile>();

  beforeAll(async () => {
    process.env['JWT_ACCESS_SECRET'] =
      process.env['JWT_ACCESS_SECRET'] ?? 'integration_test_jwt_secret_at_least_32_chars';
    process.env['EMAIL_PROVIDER'] = 'fake';

    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(GoogleTokenVerifier)
      .useValue({
        verifyIdToken: async (token: string) => {
          const profile = mockGoogleProfiles.get(token);
          if (!profile) {
            throw new Error('Invalid mock Google token');
          }
          return profile;
        },
      })
      .compile();

    app = moduleRef.createNestApplication();
    await app.init();
    prismaService = moduleRef.get(PrismaService);
    emailService = moduleRef.get(EmailService);
  });

  afterAll(async () => {
    const prisma = prismaService.client;
    if (prisma) {
      if (testInviteIds.length > 0) {
        await prisma.userInvite.deleteMany({ where: { id: { in: testInviteIds } } });
      }
      if (testUserIds.length > 0) {
        await prisma.auditLog.deleteMany({ where: { actorUserId: { in: testUserIds } } });
        await prisma.auditLog.deleteMany({ where: { targetId: { in: testUserIds } } });
        await prisma.userInvite.deleteMany({ where: { invitedById: { in: testUserIds } } });
        await prisma.session.deleteMany({ where: { userId: { in: testUserIds } } });
        await prisma.user.deleteMany({ where: { id: { in: testUserIds } } });
      }
    }
    await app.close();
  });

  it('enforces auth, invite-only privileged roles, MFA step-up, Google link rules, and 7-role isolation', async () => {
    const prisma = prismaService.client!;
    const suffix = Date.now().toString();
    const server = app.getHttpServer();

    // 1. Public /health works; protected endpoints require auth
    await request(server).get('/health').expect(200);
    await request(server).get('/auth/me').expect(401);
    await request(server).get('/farmer/me').expect(401);
    await request(server).get('/admin/me').expect(401);

    // 2. Self-registration refuses ADMIN/STAFF escalation
    await request(server)
      .post('/auth/register')
      .send({ role: 'ADMIN', email: `bad-${suffix}@example.test`, password: 'Password123!' })
      .expect(400);

    // 3. Register CUSTOMER (phone) & FARMER (email)
    const customerPhone = `+9198000${suffix.slice(-5)}1`;
    const customerReg = await request(server)
      .post('/auth/register')
      .send({
        role: 'CUSTOMER',
        phone: customerPhone,
        password: 'CustomerPass!123',
        fullName: 'Test Customer',
      })
      .expect(201);
    testUserIds.push(customerReg.body.user.id);
    expect(customerReg.body.user.passwordHash).toBeUndefined();

    // Duplicate phone refused
    await request(server)
      .post('/auth/register')
      .send({
        role: 'FARMER',
        phone: customerPhone,
        password: 'FarmerPass!123',
      })
      .expect(409);

    const farmerEmail = `farmer-${suffix}@example.test`;
    const farmerReg = await request(server)
      .post('/auth/register')
      .send({
        role: 'FARMER',
        email: farmerEmail,
        password: 'FarmerPass!123',
        fullName: 'Test Farmer',
      })
      .expect(201);
    testUserIds.push(farmerReg.body.user.id);

    // 4. Provision bootstrap Admin directly in DB & complete MFA
    const bootstrapAdminEmail = `bootstrap-admin-${suffix}@example.test`;
    const adminRole = await prisma.role.findUniqueOrThrow({ where: { code: 'ADMIN' } });
    const bootstrapAdmin = await prisma.user.create({
      data: {
        email: bootstrapAdminEmail,
        passwordHash: await hashPassword('BootstrapAdminPass!123'),
        fullName: 'Bootstrap Admin',
        emailVerifiedAt: new Date(),
        status: 'ACTIVE',
      },
    });
    testUserIds.push(bootstrapAdmin.id);
    await prisma.userRole.create({ data: { userId: bootstrapAdmin.id, roleId: adminRole.id } });

    const adminLogin1 = await request(server)
      .post('/auth/login')
      .send({ identifier: bootstrapAdminEmail, password: 'BootstrapAdminPass!123' })
      .expect(200);

    // Without MFA verified, /admin/me must refuse with 403 MFA_REQUIRED
    const mfaBlock = await request(server)
      .get('/admin/me')
      .set('Authorization', `Bearer ${adminLogin1.body.accessToken}`)
      .expect(403);
    expect(mfaBlock.body.code).toBe('MFA_REQUIRED');

    const mfaSetup = await request(server)
      .post('/auth/mfa/setup')
      .set('Authorization', `Bearer ${adminLogin1.body.accessToken}`)
      .expect(201);
    const totpCode = generateTotpCode(mfaSetup.body.secret);
    await request(server)
      .post('/auth/mfa/enable')
      .set('Authorization', `Bearer ${adminLogin1.body.accessToken}`)
      .send({ code: totpCode })
      .expect(200);

    // Now /admin/me succeeds
    await request(server)
      .get('/admin/me')
      .set('Authorization', `Bearer ${adminLogin1.body.accessToken}`)
      .expect(200);

    // 5. Admin invites ADMIN, STAFF, DDDP, FRANCHISE_PARTNER, INDEPENDENT_PARTNER
    const invitedRoles: Array<{ roleCode: RoleCode; email: string }> = [
      { roleCode: 'ADMIN', email: `admin-${suffix}@example.test` },
      { roleCode: 'STAFF', email: `staff-${suffix}@example.test` },
      { roleCode: 'DDDP', email: `dddp-${suffix}@example.test` },
      { roleCode: 'FRANCHISE_PARTNER', email: `franchise-${suffix}@example.test` },
      { roleCode: 'INDEPENDENT_PARTNER', email: `partner-${suffix}@example.test` },
    ];

    const roleTokens = new Map<RoleCode, string>();
    roleTokens.set('CUSTOMER', customerReg.body.accessToken);
    roleTokens.set('FARMER', farmerReg.body.accessToken);

    for (const item of invitedRoles) {
      const inviteRes = await request(server)
        .post('/admin/invites')
        .set('Authorization', `Bearer ${adminLogin1.body.accessToken}`)
        .send({ email: item.email, roleCode: item.roleCode, districtIds: [] })
        .expect(201);
      testInviteIds.push(inviteRes.body.inviteId);

      const acceptRes = await request(server)
        .post('/auth/invite/accept')
        .send({
          token: inviteRes.body.inviteToken,
          password: 'InvitedUserPass!123',
          fullName: item.roleCode,
        })
        .expect(200);
      testUserIds.push(acceptRes.body.user.id);

      let token = acceptRes.body.accessToken as string;
      if (item.roleCode === 'ADMIN' || item.roleCode === 'STAFF') {
        // Blocked until MFA enabled
        const targetRoute = item.roleCode === 'STAFF' ? '/staff/me' : '/admin/me';
        await request(server).get(targetRoute).set('Authorization', `Bearer ${token}`).expect(403);

        const setup = await request(server)
          .post('/auth/mfa/setup')
          .set('Authorization', `Bearer ${token}`)
          .expect(201);
        await request(server)
          .post('/auth/mfa/enable')
          .set('Authorization', `Bearer ${token}`)
          .send({ code: generateTotpCode(setup.body.secret) })
          .expect(200);

        // Verify login with MFA enabled refuses missing code and succeeds with valid code
        await request(server)
          .post('/auth/login')
          .send({ identifier: item.email, password: 'InvitedUserPass!123' })
          .expect(401);
        const relogin = await request(server)
          .post('/auth/login')
          .send({
            identifier: item.email,
            password: 'InvitedUserPass!123',
            totpCode: generateTotpCode(setup.body.secret),
          })
          .expect(200);
        token = relogin.body.accessToken;
      }

      roleTokens.set(item.roleCode, token);
    }

    // STAFF cannot invite ADMIN (privilege escalation blocked)
    await request(server)
      .post('/admin/invites')
      .set('Authorization', `Bearer ${roleTokens.get('STAFF')}`)
      .send({ email: `esc-${suffix}@example.test`, roleCode: 'ADMIN' })
      .expect(403);

    // 6. Full 7-role isolation matrix: each role succeeds on own route and is refused (403) on all other roles' routes
    const roleEndpoints: Array<{ role: RoleCode; path: string }> = [
      { role: 'CUSTOMER', path: '/customer/me' },
      { role: 'FARMER', path: '/farmer/me' },
      { role: 'DDDP', path: '/dddp/me' },
      { role: 'FRANCHISE_PARTNER', path: '/franchise/me' },
      { role: 'INDEPENDENT_PARTNER', path: '/partner/me' },
      { role: 'STAFF', path: '/staff/me' },
      { role: 'ADMIN', path: '/admin/me' },
    ];

    for (const actor of roleEndpoints) {
      const token = roleTokens.get(actor.role)!;
      for (const endpoint of roleEndpoints) {
        const expectedStatus = actor.role === endpoint.role ? 200 : 403;
        await request(server)
          .get(endpoint.path)
          .set('Authorization', `Bearer ${token}`)
          .expect(expectedStatus);
      }
    }

    // 7. Google login: blocks auto-linking when existing account email is unverified
    mockGoogleProfiles.set('google-token-unverified-link', {
      googleId: `g-${suffix}-1`,
      email: farmerEmail, // farmer registered with email but emailVerifiedAt is null
      emailVerified: true,
      fullName: 'Test Farmer',
    });
    await request(server)
      .post('/auth/google')
      .send({ idToken: 'google-token-unverified-link', role: 'FARMER' })
      .expect(409);

    // 7b. Email Verification & Password Recovery (Fake adapter + atomic single-use + session revocation)
    const verifyCustEmail = `verify-cust-${suffix}@example.test`;
    const verifyCustReg = await request(server)
      .post('/auth/register')
      .send({
        role: 'CUSTOMER',
        email: verifyCustEmail,
        password: 'CustVerify!123',
        fullName: 'Verify Flow Customer',
      })
      .expect(201);
    testUserIds.push(verifyCustReg.body.user.id);

    const verifyMsg = emailService.fakeAdapter.sentMessages.find(
      (m) => m.toEmail === verifyCustEmail && m.category === 'VERIFY_EMAIL'
    );
    expect(verifyMsg).toBeDefined();
    const verifyTokenMatch = verifyMsg?.textContent.match(/token=([A-Za-z0-9._-]+)/);
    expect(verifyTokenMatch?.[1]).toBeTruthy();
    const rawVerifyToken = decodeURIComponent(verifyTokenMatch![1]!);

    // Unknown email request avoids existence leak
    const sentBeforeUnknown = emailService.fakeAdapter.sentMessages.length;
    await request(server)
      .post('/auth/email-verification/request')
      .send({ email: `nobody-${suffix}@example.test` })
      .expect(200);
    expect(emailService.fakeAdapter.sentMessages.length).toBe(sentBeforeUnknown);

    // Invalid verification token rejected
    await request(server)
      .post('/auth/email-verification/confirm')
      .send({ token: 'invalid-verification-token-1234' })
      .expect(401);

    // Email delivery transport error surfaced as 503 on authenticated resend
    emailService.fakeAdapter.setFailNext(true);
    await request(server)
      .post('/auth/email-verification/resend')
      .set('Authorization', `Bearer ${verifyCustReg.body.accessToken}`)
      .expect(503);

    // Valid token verifies email once and rejects replay
    await request(server)
      .post('/auth/email-verification/confirm')
      .send({ token: rawVerifyToken })
      .expect(200);
    const verifiedCustomer = await prisma.user.findUniqueOrThrow({
      where: { id: verifyCustReg.body.user.id },
    });
    expect(verifiedCustomer.emailVerifiedAt).not.toBeNull();
    await request(server)
      .post('/auth/email-verification/confirm')
      .send({ token: rawVerifyToken })
      .expect(401);

    // Password reset unknown email does not send mail
    const sentBeforeUnknownReset = emailService.fakeAdapter.sentMessages.length;
    await request(server)
      .post('/auth/password-reset/request')
      .send({ email: `nobody-reset-${suffix}@example.test` })
      .expect(200);
    expect(emailService.fakeAdapter.sentMessages.length).toBe(sentBeforeUnknownReset);

    // Password reset for verifyCustEmail -> single-use + revokes prior sessions
    await request(server)
      .post('/auth/password-reset/request')
      .send({ email: verifyCustEmail })
      .expect(200);
    const resetMsg = [...emailService.fakeAdapter.sentMessages]
      .reverse()
      .find((m) => m.toEmail === verifyCustEmail && m.category === 'RESET_PASSWORD');
    expect(resetMsg).toBeDefined();
    const rawResetToken = decodeURIComponent(
      resetMsg!.textContent.match(/token=([A-Za-z0-9._-]+)/)![1]!
    );

    await request(server)
      .post('/auth/password-reset/confirm')
      .send({ token: rawResetToken, newPassword: 'UpdatedCustPass!999' })
      .expect(200);
    // Replay fails
    await request(server)
      .post('/auth/password-reset/confirm')
      .send({ token: rawResetToken, newPassword: 'UpdatedCustPass!888' })
      .expect(401);
    // Old session revoked immediately
    await request(server)
      .get('/customer/me')
      .set('Authorization', `Bearer ${verifyCustReg.body.accessToken}`)
      .expect(401);
    // New password login works
    await request(server)
      .post('/auth/login')
      .send({ identifier: verifyCustEmail, password: 'UpdatedCustPass!999' })
      .expect(200);

    // 7c. Google login requires TOTP when account has MFA enabled, and createInvite validates districtIds on STAFF invites
    await request(server)
      .post('/admin/invites')
      .set('Authorization', `Bearer ${roleTokens.get('ADMIN')}`)
      .send({
        email: `bad-dist-${suffix}@example.test`,
        roleCode: 'STAFF',
        districtIds: ['00000000-0000-0000-0000-000000000000'],
      })
      .expect(400);

    const staffEmail = invitedRoles.find((r) => r.roleCode === 'STAFF')!.email;
    mockGoogleProfiles.set('google-staff-mfa-check', {
      googleId: `g-${suffix}-staff`,
      email: staffEmail,
      emailVerified: true,
      fullName: 'Staff MFA Check',
    });
    // Staff has MFA enabled -> missing totpCode rejected with 401
    await request(server)
      .post('/auth/google')
      .send({ idToken: 'google-staff-mfa-check', role: 'CUSTOMER' })
      .expect(401);

    // 8. Refresh token rotation & logout invalidation
    const rotated = await request(server)
      .post('/auth/refresh')
      .send({ refreshToken: farmerReg.body.refreshToken })
      .expect(200);
    // Old refresh token is invalidated after rotation
    await request(server)
      .post('/auth/refresh')
      .send({ refreshToken: farmerReg.body.refreshToken })
      .expect(401);

    await request(server)
      .post('/auth/logout')
      .set('Authorization', `Bearer ${rotated.body.accessToken}`)
      .expect(200);
    await request(server)
      .get('/farmer/me')
      .set('Authorization', `Bearer ${rotated.body.accessToken}`)
      .expect(401);

    // 9. Account suspension revokes all active sessions immediately & writes audit log
    await request(server)
      .post(`/admin/users/${customerReg.body.user.id}/suspend`)
      .set('Authorization', `Bearer ${roleTokens.get('ADMIN')}`)
      .send({ reason: 'F-103 integration test suspension' })
      .expect(200);
    await request(server)
      .get('/customer/me')
      .set('Authorization', `Bearer ${roleTokens.get('CUSTOMER')}`)
      .expect(401);

    const suspendAudit = await prisma.auditLog.findFirst({
      where: { targetId: customerReg.body.user.id, action: 'USER_SUSPENDED' },
    });
    expect(suspendAudit).not.toBeNull();

    // 10. MFA setup rotation does not disable mfaEnabled before enableMfa verification
    const adminMe = await request(server)
      .get('/auth/me')
      .set('Authorization', `Bearer ${roleTokens.get('ADMIN')}`)
      .expect(200);
    await request(server)
      .post('/auth/mfa/setup')
      .set('Authorization', `Bearer ${roleTokens.get('ADMIN')}`)
      .expect(201);
    const adminRowAfterAbandonedSetup = await prisma.user.findUnique({
      where: { id: adminMe.body.userId as string },
      select: { mfaEnabled: true, pendingMfaSecret: true },
    });
    expect(adminRowAfterAbandonedSetup?.mfaEnabled).toBe(true);
    expect(adminRowAfterAbandonedSetup?.pendingMfaSecret).toBeTruthy();
  }, 30_000);
});
