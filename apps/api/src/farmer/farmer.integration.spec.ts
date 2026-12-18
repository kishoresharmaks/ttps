import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../app.module';
import { GoogleTokenVerifier } from '../auth/google-token.verifier';
import { PrismaService } from '../prisma/prisma.service';

const databaseUrl = process.env['DATABASE_URL'];
const describeDb = databaseUrl ? describe : describe.skip;

describeDb('F-201 Farmer Registration & Profile HTTP Integration', () => {
  let app: INestApplication;
  let prismaService: PrismaService;
  const createdUserIds: string[] = [];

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
    if (prisma && createdUserIds.length > 0) {
      await prisma.auditLog.deleteMany({ where: { actorUserId: { in: createdUserIds } } });
      await prisma.auditLog.deleteMany({ where: { targetId: { in: createdUserIds } } });
      await prisma.session.deleteMany({ where: { userId: { in: createdUserIds } } });
      await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } });
    }
    await app.close();
  });

  it('registers farmers with terms, refuses duplicate phone/email, and enforces profile access & updates', async () => {
    const prisma = prismaService.client!;
    const suffix = Date.now().toString();
    const server = app.getHttpServer();

    const phoneA = `+9197000${suffix.slice(-5)}1`;
    const emailA = `farmer-a-${suffix}@example.test`;
    const phoneB = `+9197000${suffix.slice(-5)}2`;
    const emailB = `farmer-b-${suffix}@example.test`;

    // 1. Terms acceptance is mandatory
    await request(server)
      .post('/farmer/register')
      .send({
        phone: phoneA,
        password: 'FarmerPass!123',
        displayName: 'Missing Terms Farm',
        acceptedTerms: false,
      })
      .expect(400);

    // 2. Register Farmer A with phone + email + terms
    const regA = await request(server)
      .post('/farmer/register')
      .send({
        phone: phoneA,
        email: emailA,
        password: 'FarmerPass!123',
        fullName: 'Velu Farmer',
        displayName: 'Velu Heritage Farm',
        acceptedTerms: true,
        preferredLocale: 'ta',
      })
      .expect(201);
    createdUserIds.push(regA.body.user.id);
    expect(regA.body.user.roles).toEqual(['FARMER']);
    expect(regA.body.profile.displayName).toBe('Velu Heritage Farm');
    expect(regA.body.profile.termsAcceptedAt).not.toBeNull();

    // 3. Duplicate phone refused (409)
    const dupPhone = await request(server)
      .post('/farmer/register')
      .send({
        phone: phoneA,
        email: `fresh-${suffix}@example.test`,
        password: 'FarmerPass!123',
        displayName: 'Duplicate Phone Farm',
        acceptedTerms: true,
      })
      .expect(409);
    expect(dupPhone.body.code).toBe('PHONE_ALREADY_EXISTS');

    // 4. Duplicate email refused (409)
    const dupEmail = await request(server)
      .post('/farmer/register')
      .send({
        phone: `+9197000${suffix.slice(-5)}9`,
        email: emailA.toUpperCase(),
        password: 'FarmerPass!123',
        displayName: 'Duplicate Email Farm',
        acceptedTerms: true,
      })
      .expect(409);
    expect(dupEmail.body.code).toBe('EMAIL_ALREADY_EXISTS');

    // 5. Register Farmer B separately
    const regB = await request(server)
      .post('/farmer/register')
      .send({
        phone: phoneB,
        email: emailB,
        password: 'FarmerPass!123',
        displayName: 'Kaveri Orchard',
        acceptedTerms: true,
      })
      .expect(201);
    createdUserIds.push(regB.body.user.id);

    // 6. Customer cannot access /farmer/profile (403)
    const custReg = await request(server)
      .post('/auth/register')
      .send({
        role: 'CUSTOMER',
        email: `cust-${suffix}@example.test`,
        password: 'CustomerPass!123',
      })
      .expect(201);
    createdUserIds.push(custReg.body.user.id);

    await request(server)
      .get('/farmer/profile')
      .set('Authorization', `Bearer ${custReg.body.accessToken}`)
      .expect(403);

    // 7. Farmer A reads and updates own profile
    const profileA = await request(server)
      .get('/farmer/profile')
      .set('Authorization', `Bearer ${regA.body.accessToken}`)
      .expect(200);
    expect(profileA.body.user.email).toBe(emailA);
    expect(profileA.body.user.preferredLocale).toBe('ta');
    expect(profileA.body.farmSummary.total).toBe(0);

    // 8. Farmer B cannot update profile to Farmer A's phone or email (409)
    await request(server)
      .patch('/farmer/profile')
      .set('Authorization', `Bearer ${regB.body.accessToken}`)
      .send({ phone: phoneA })
      .expect(409);

    await request(server)
      .patch('/farmer/profile')
      .set('Authorization', `Bearer ${regB.body.accessToken}`)
      .send({ email: emailA })
      .expect(409);

    // 9. Farmer B cannot strip all identifiers (400)
    await request(server)
      .patch('/farmer/profile')
      .set('Authorization', `Bearer ${regB.body.accessToken}`)
      .send({ email: null, phone: null })
      .expect(400);

    // 10. Valid Farmer A update succeeds and logs audit record
    const updatedA = await request(server)
      .patch('/farmer/profile')
      .set('Authorization', `Bearer ${regA.body.accessToken}`)
      .send({
        displayName: 'Velu Organic Farm',
        bio: 'Traditional millet and coconut farm.',
        preferredLocale: 'en',
      })
      .expect(200);
    expect(updatedA.body.profile.displayName).toBe('Velu Organic Farm');
    expect(updatedA.body.user.preferredLocale).toBe('en');

    const audit = await prisma.auditLog.findFirst({
      where: { targetId: regA.body.user.id, action: 'FARMER_PROFILE_UPDATED' },
    });
    expect(audit).not.toBeNull();

    // 11. In-app password change revokes other sessions & keeps current session; logout-all revokes all
    const secondLogin = await request(server)
      .post('/auth/login')
      .send({ identifier: emailA, password: 'FarmerPass!123' })
      .expect(200);
    const secondRefreshToken = secondLogin.body.refreshToken as string;

    await request(server)
      .post('/auth/change-password')
      .set('Authorization', `Bearer ${regA.body.accessToken}`)
      .send({ currentPassword: 'WrongPassword!', newPassword: 'NewFarmerPass!456' })
      .expect(401);

    const changePwdRes = await request(server)
      .post('/auth/change-password')
      .set('Authorization', `Bearer ${regA.body.accessToken}`)
      .send({ currentPassword: 'FarmerPass!123', newPassword: 'NewFarmerPass!456' })
      .expect(200);
    expect(changePwdRes.body.changed).toBe(true);
    expect(changePwdRes.body.otherSessionsRevoked).toBeGreaterThanOrEqual(1);

    // Other device session refresh token is now revoked
    await request(server)
      .post('/auth/refresh')
      .send({ refreshToken: secondRefreshToken })
      .expect(401);

    // New password works for login and logout-all revokes all sessions
    const thirdLogin = await request(server)
      .post('/auth/login')
      .send({ identifier: emailA, password: 'NewFarmerPass!456' })
      .expect(200);
    const logoutAllRes = await request(server)
      .post('/auth/logout-all')
      .set('Authorization', `Bearer ${thirdLogin.body.accessToken}`)
      .expect(200);
    expect(logoutAllRes.body.loggedOutAll).toBe(true);

    await request(server)
      .post('/auth/refresh')
      .send({ refreshToken: thirdLogin.body.refreshToken })
      .expect(401);
  }, 30_000);
});
