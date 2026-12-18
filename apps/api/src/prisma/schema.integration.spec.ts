import { PrismaPg } from '@prisma/adapter-pg';
import { Pool } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PrismaClient } from '../../generated/prisma/client';

const databaseUrl = process.env['DATABASE_URL'];
const describeDb = databaseUrl ? describe : describe.skip;

describeDb('F-102 PostgreSQL schema & invariants', () => {
  let pool: Pool;
  let prisma: PrismaClient;
  const createdDistrictIds: string[] = [];
  const createdUserIds: string[] = [];

  beforeAll(() => {
    pool = new Pool({ connectionString: databaseUrl });
    prisma = new PrismaClient({ adapter: new PrismaPg(pool) });
  });

  afterAll(async () => {
    if (createdDistrictIds.length > 0 || createdUserIds.length > 0) {
      await prisma.farmDDDPAssignment.deleteMany({
        where: { districtId: { in: createdDistrictIds } },
      });
      await prisma.dDDPProfile.deleteMany({
        where: { userId: { in: createdUserIds } },
      });
      await prisma.farm.deleteMany({
        where: { farmerUserId: { in: createdUserIds } },
      });
      await prisma.district.deleteMany({
        where: { id: { in: createdDistrictIds } },
      });
      await prisma.user.deleteMany({
        where: { id: { in: createdUserIds } },
      });
    }
    await prisma.$disconnect();
    await pool.end();
  });

  it('rejects a user with no login identifier (email, phone, or googleId)', async () => {
    await expect(
      prisma.user.create({
        data: { fullName: 'No Identifier User' },
      })
    ).rejects.toThrow();
  });

  it('enforces same-district DDDP assignment and single active DDDP per farm with preserved history', async () => {
    const suffix = Date.now().toString();
    const districtA = await prisma.district.create({
      data: {
        code: `test-dist-a-${suffix}`,
        nameEn: `District A ${suffix}`,
        nameTa: `மாவட்டம் அ ${suffix}`,
        state: 'ONBOARDING',
      },
    });
    const districtB = await prisma.district.create({
      data: {
        code: `test-dist-b-${suffix}`,
        nameEn: `District B ${suffix}`,
        nameTa: `மாவட்டம் ஆ ${suffix}`,
        state: 'ONBOARDING',
      },
    });
    createdDistrictIds.push(districtA.id, districtB.id);

    const farmer = await prisma.user.create({
      data: { phone: `+9199000${suffix.slice(-5)}1`, fullName: 'Test Farmer' },
    });
    const admin = await prisma.user.create({
      data: { email: `admin-${suffix}@example.test`, fullName: 'Test Admin' },
    });
    const dddpUser1 = await prisma.user.create({
      data: { email: `dddp1-${suffix}@example.test`, fullName: 'DDDP One' },
    });
    const dddpUser2 = await prisma.user.create({
      data: { email: `dddp2-${suffix}@example.test`, fullName: 'DDDP Two' },
    });
    const dddpUserOther = await prisma.user.create({
      data: { email: `dddp-other-${suffix}@example.test`, fullName: 'DDDP Other District' },
    });
    createdUserIds.push(farmer.id, admin.id, dddpUser1.id, dddpUser2.id, dddpUserOther.id);

    const farm = await prisma.farm.create({
      data: {
        slug: `test-farm-${suffix}`,
        farmerUserId: farmer.id,
        districtId: districtA.id,
        name: 'Green Valley Farm',
        suggestedCapacity: 25,
      },
    });

    const dddp1 = await prisma.dDDPProfile.create({
      data: {
        userId: dddpUser1.id,
        dddpCode: `TTPS-DDDP-T1-${suffix}`,
        districtId: districtA.id,
      },
    });
    const dddp2 = await prisma.dDDPProfile.create({
      data: {
        userId: dddpUser2.id,
        dddpCode: `TTPS-DDDP-T2-${suffix}`,
        districtId: districtA.id,
      },
    });
    const dddpOther = await prisma.dDDPProfile.create({
      data: {
        userId: dddpUserOther.id,
        dddpCode: `TTPS-DDDP-T3-${suffix}`,
        districtId: districtB.id,
      },
    });

    // Cross-district assignment must fail at DB level
    await expect(
      prisma.farmDDDPAssignment.create({
        data: {
          farmId: farm.id,
          dddpProfileId: dddpOther.id,
          districtId: districtA.id,
          assignedById: admin.id,
        },
      })
    ).rejects.toThrow();

    // Same-district assignment succeeds
    const firstAssignment = await prisma.farmDDDPAssignment.create({
      data: {
        farmId: farm.id,
        dddpProfileId: dddp1.id,
        districtId: districtA.id,
        assignedById: admin.id,
        isActive: true,
      },
    });

    // Second simultaneous active assignment on the same farm must fail
    await expect(
      prisma.farmDDDPAssignment.create({
        data: {
          farmId: farm.id,
          dddpProfileId: dddp2.id,
          districtId: districtA.id,
          assignedById: admin.id,
          isActive: true,
        },
      })
    ).rejects.toThrow();

    // Closing the first and assigning a replacement preserves history
    await prisma.$transaction([
      prisma.farmDDDPAssignment.update({
        where: { id: firstAssignment.id },
        data: {
          isActive: false,
          endedAt: new Date(),
          endedById: admin.id,
          endReason: 'District rotation test',
        },
      }),
      prisma.farmDDDPAssignment.create({
        data: {
          farmId: farm.id,
          dddpProfileId: dddp2.id,
          districtId: districtA.id,
          assignedById: admin.id,
          isActive: true,
        },
      }),
    ]);

    const history = await prisma.farmDDDPAssignment.findMany({
      where: { farmId: farm.id },
      orderBy: { assignedAt: 'asc' },
    });
    expect(history).toHaveLength(2);
    expect(history[0]?.isActive).toBe(false);
    expect(history[1]?.isActive).toBe(true);
  });
});
