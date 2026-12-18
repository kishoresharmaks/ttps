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

describeDb('F-302 Visitor Capacity Approval Governance Integration', () => {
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
        await prisma.commissionReceivable.deleteMany({
          where: { partnerUserId: { in: createdUserIds } },
        });
        await prisma.partnerEarning.deleteMany({
          where: { partnerUserId: { in: createdUserIds } },
        });
        await prisma.payout.deleteMany({
          where: { partnerUserId: { in: createdUserIds } },
        });
        await prisma.booking.deleteMany({
          where: {
            OR: [
              { customerUserId: { in: createdUserIds } },
              { farm: { farmerUserId: { in: createdUserIds } } },
            ],
          },
        });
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

  it('removes Admin capacity approval routes and allows 25-guest stay slots without approvedCapacity', async () => {
    const prisma = prismaService.client!;
    const suffix = Date.now().toString();
    const server = app.getHttpServer();

    const [adminRole, customerRole] = await Promise.all([
      prisma.role.findUniqueOrThrow({ where: { code: 'ADMIN' } }),
      prisma.role.findUniqueOrThrow({ where: { code: 'CUSTOMER' } }),
    ]);

    const district = await prisma.district.create({
      data: {
        code: `f302-dist-${suffix}`,
        nameEn: `Madurai ${suffix}`,
        nameTa: `மதுரை ${suffix}`,
        state: 'LIVE',
      },
    });
    createdDistrictIds.push(district.id);

    const adminUser = await prisma.user.create({
      data: {
        email: `f302-admin-${suffix}@example.test`,
        fullName: 'Cap Admin',
        passwordHash: await hashPassword('OpsPass!123'),
        emailVerifiedAt: new Date(),
        status: 'ACTIVE',
      },
    });
    createdUserIds.push(adminUser.id);
    await prisma.userRole.create({ data: { userId: adminUser.id, roleId: adminRole.id } });
    const login = await request(server)
      .post('/auth/login')
      .send({ identifier: adminUser.email!, password: 'OpsPass!123' })
      .expect(200);
    const adminToken = login.body.accessToken as string;
    const setup = await request(server)
      .post('/auth/mfa/setup')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(201);
    await request(server)
      .post('/auth/mfa/enable')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ code: generateTotpCode(setup.body.secret) })
      .expect(200);

    const farmerReg = await request(server)
      .post('/farmer/register')
      .send({
        email: `f302-farmer-${suffix}@example.test`,
        phone: `+9181000${suffix.slice(-5)}1`,
        password: 'FarmerPass!123',
        displayName: 'Madurai Farmer',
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
        name: `Jasmine Grove ${suffix}`,
      })
      .expect(201);
    const farmId = farmRes.body.id as string;

    // Deprecated capacity routes are removed (404)
    await request(server)
      .post(`/farmer/farms/${farmId}/capacity-request`)
      .set('Authorization', `Bearer ${farmerToken}`)
      .send({ suggestedCapacity: 80 })
      .expect(404);
    await request(server)
      .post(`/admin/farms/${farmId}/capacity`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ decision: 'APPROVED', approvedCapacity: 40 })
      .expect(404);

    // Publish farm without approvedCapacity and open a 25-guest slot directly
    await prisma.farm.update({
      where: { id: farmId },
      data: { status: 'PUBLISHED', approvedCapacity: null, publishedAt: new Date() },
    });

    const expRes = await request(server)
      .post(`/owner/farms/${farmId}/experiences`)
      .set('Authorization', `Bearer ${farmerToken}`)
      .send({
        titleEn: 'Farm Stay Package',
        pricePerPersonPaise: 150000,
        durationMinutes: 1440,
        minGuests: 1,
        maxGuests: 20,
      })
      .expect(201);

    const slotRes = await request(server)
      .post(`/owner/farms/${farmId}/slots`)
      .set('Authorization', `Bearer ${farmerToken}`)
      .send({
        experienceId: expRes.body.id,
        slotDate: '2027-07-10',
        startTime: '00:00',
        endTime: '23:59',
        totalCapacity: 25,
      })
      .expect(201);

    // Customer books all 25 guests matching slot.totalCapacity (not capped at experience.maxGuests=20)
    const custUser = await prisma.user.create({
      data: {
        email: `f302-cust-${suffix}@example.test`,
        fullName: 'Stay Guest',
        passwordHash: await hashPassword('CustPass!123'),
        emailVerifiedAt: new Date(),
        status: 'ACTIVE',
      },
    });
    createdUserIds.push(custUser.id);
    await prisma.userRole.create({ data: { userId: custUser.id, roleId: customerRole.id } });
    const custLogin = await request(server)
      .post('/auth/login')
      .send({ identifier: custUser.email!, password: 'CustPass!123' })
      .expect(200);

    const bookRes = await request(server)
      .post('/customer/bookings')
      .set('Authorization', `Bearer ${custLogin.body.accessToken}`)
      .send({
        farmId,
        experienceId: expRes.body.id,
        slotId: slotRes.body.id,
        guestCount: 25,
        idempotencyKey: `f302-book-25-${suffix}`,
        provider: 'SANDBOX',
      })
      .expect(201);
    expect(bookRes.body.booking.guestCount).toBe(25);
  }, 25000);
});
