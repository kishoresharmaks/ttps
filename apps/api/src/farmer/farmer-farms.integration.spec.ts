import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../app.module';
import { GoogleTokenVerifier } from '../auth/google-token.verifier';
import { PrismaService } from '../prisma/prisma.service';

const databaseUrl = process.env['DATABASE_URL'];
const describeDb = databaseUrl ? describe : describe.skip;

describeDb('F-202 Farmer Farm Drafts, Details & IDOR Ownership Integration', () => {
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
        await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } });
      }
      if (createdDistrictIds.length > 0) {
        await prisma.analyticsEvent.deleteMany({
          where: { districtId: { in: createdDistrictIds } },
        });
        await prisma.district.deleteMany({ where: { id: { in: createdDistrictIds } } });
      }
    }
    await app.close();
  });

  it('supports multi-farm drafts, bilingual details, and strictly prevents cross-farmer access', async () => {
    const prisma = prismaService.client!;
    const suffix = Date.now().toString();
    const server = app.getHttpServer();

    const closedDistrict = await prisma.district.create({
      data: {
        code: `f202-closed-${suffix}`,
        nameEn: `Closed ${suffix}`,
        nameTa: `மூடப்பட்டது ${suffix}`,
        state: 'CLOSED',
      },
    });
    const onboardingDistrict = await prisma.district.create({
      data: {
        code: `f202-open-${suffix}`,
        nameEn: `Pollachi ${suffix}`,
        nameTa: `பொள்ளாச்சி ${suffix}`,
        state: 'ONBOARDING',
      },
    });
    createdDistrictIds.push(closedDistrict.id, onboardingDistrict.id);

    const regA = await request(server)
      .post('/farmer/register')
      .send({
        phone: `+9196000${suffix.slice(-5)}1`,
        password: 'FarmerPass!123',
        displayName: 'Farmer A',
        acceptedTerms: true,
      })
      .expect(201);
    const regB = await request(server)
      .post('/farmer/register')
      .send({
        phone: `+9196000${suffix.slice(-5)}2`,
        password: 'FarmerPass!123',
        displayName: 'Farmer B',
        acceptedTerms: true,
      })
      .expect(201);
    createdUserIds.push(regA.body.user.id, regB.body.user.id);

    const tokenA = regA.body.accessToken as string;
    const tokenB = regB.body.accessToken as string;

    // 1. CLOSED district rejects farm draft creation
    await request(server)
      .post('/farmer/farms')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ districtId: closedDistrict.id, name: 'Blocked Farm' })
      .expect(400);

    // 2. Farmer A creates two farms
    const farm1 = await request(server)
      .post('/farmer/farms')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        districtId: onboardingDistrict.id,
        name: 'Coconut Grove',
        nameTa: 'தென்னந்தோப்பு',
        city: 'Pollachi',
        suggestedCapacity: 30,
      })
      .expect(201);

    const farm2 = await request(server)
      .post('/farmer/farms')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        districtId: onboardingDistrict.id,
        nameTa: 'மல்லிகை பண்ணை',
      })
      .expect(201);

    expect(farm1.body.status).toBe('DRAFT');
    expect(farm2.body.name).toBe('மல்லிகை பண்ணை');

    // 3. Farmer A updates details + child lists (mass-assignment fields ignored)
    const updated1 = await request(server)
      .patch(`/farmer/farms/${farm1.body.id}`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        address: '12 River Road',
        pincode: '642001',
        hasWell: true,
        carAccess: true,
        suggestedCapacity: 40,
        approvedCapacity: 999,
        status: 'PUBLISHED',
        publicContactPhone: '+919600011111',
        publicContactConsent: true,
      })
      .expect(200);

    expect(updated1.body.revisionCreated).toBe(false);
    expect(updated1.body.farm.status).toBe('DRAFT');
    expect(updated1.body.farm.approvedCapacity).toBeNull();
    expect(updated1.body.farm.suggestedCapacity).toBe(40);
    expect(updated1.body.farm.publicContactConsent).toBe(true);
    expect(updated1.body.farm.publicContactConsentAt).not.toBeNull();

    await request(server)
      .put(`/farmer/farms/${farm1.body.id}/activities`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ items: [{ nameEn: 'Coconut Harvest', nameTa: 'தேங்காய் அறுவடை' }] })
      .expect(200);

    await request(server)
      .put(`/farmer/farms/${farm1.body.id}/facilities`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ items: [{ nameEn: 'Shaded Dining Hall' }] })
      .expect(200);

    await request(server)
      .put(`/farmer/farms/${farm1.body.id}/food-items`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ items: [{ nameEn: 'Ragi Kali', mealType: 'Lunch' }] })
      .expect(200);

    // 4. IDOR / Ownership checks: Farmer B cannot list, read, or mutate Farmer A's farm
    const listB = await request(server)
      .get('/farmer/farms')
      .set('Authorization', `Bearer ${tokenB}`)
      .expect(200);
    expect(listB.body).toHaveLength(0);

    await request(server)
      .get(`/farmer/farms/${farm1.body.id}`)
      .set('Authorization', `Bearer ${tokenB}`)
      .expect(403);

    await request(server)
      .patch(`/farmer/farms/${farm1.body.id}`)
      .set('Authorization', `Bearer ${tokenB}`)
      .send({ city: 'Hijacked' })
      .expect(403);

    await request(server)
      .put(`/farmer/farms/${farm1.body.id}/activities`)
      .set('Authorization', `Bearer ${tokenB}`)
      .send({ items: [] })
      .expect(403);

    await request(server)
      .put(`/farmer/farms/${farm1.body.id}/facilities`)
      .set('Authorization', `Bearer ${tokenB}`)
      .send({ items: [] })
      .expect(403);

    await request(server)
      .put(`/farmer/farms/${farm1.body.id}/food-items`)
      .set('Authorization', `Bearer ${tokenB}`)
      .send({ items: [] })
      .expect(403);

    // 5. SUBMITTED farm refuses direct detail & offerings edit (409); PUBLISHED farm creates detail revision & allows direct offerings update (D-050)
    await prisma.farm.update({
      where: { id: farm1.body.id },
      data: { status: 'SUBMITTED' },
    });
    await request(server)
      .patch(`/farmer/farms/${farm1.body.id}`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ city: 'Should Fail' })
      .expect(409);
    await request(server)
      .put(`/farmer/farms/${farm1.body.id}/activities`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ items: [{ nameEn: 'Should Fail Under Review' }] })
      .expect(409);

    await prisma.farm.update({
      where: { id: farm1.body.id },
      data: { status: 'PUBLISHED', publishedAt: new Date() },
    });
    await request(server)
      .put(`/farmer/farms/${farm1.body.id}/activities`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ items: [{ nameEn: 'Seasonal Harvest Walk', nameTa: 'பருவ அறுவடை நடை' }] })
      .expect(200);
    await request(server)
      .put(`/farmer/farms/${farm1.body.id}/food-items`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ items: [{ nameEn: 'Patti Samayal Thali', mealType: 'Lunch' }] })
      .expect(200);
    const revRes = await request(server)
      .patch(`/farmer/farms/${farm1.body.id}`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ name: 'Updated Published Name' })
      .expect(200);
    expect(revRes.body.revisionCreated).toBe(true);
    expect(revRes.body.farm.name).toBe('Coconut Grove');

    // 6. Farmer analytics returns own farm metrics only without exposing other farmers' farms
    await prisma.analyticsEvent.create({
      data: {
        eventType: 'farm_profile_viewed',
        farmId: farm1.body.id,
        districtId: onboardingDistrict.id,
        locale: 'en',
        platform: 'web',
      },
    });
    const analyticsA = await request(server)
      .get('/farmer/farms/analytics')
      .set('Authorization', `Bearer ${tokenA}`)
      .expect(200);
    expect(analyticsA.body.totals.farm_profile_viewed).toBe(1);
    expect(analyticsA.body.perFarm[0].farmId).toBe(farm1.body.id);

    const analyticsB = await request(server)
      .get('/farmer/farms/analytics')
      .set('Authorization', `Bearer ${tokenB}`)
      .expect(200);
    expect(analyticsB.body.totals.farm_profile_viewed).toBe(0);
    expect(analyticsB.body.perFarm).toHaveLength(0);
  }, 30_000);
});
