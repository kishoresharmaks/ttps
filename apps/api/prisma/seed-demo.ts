import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { PrismaPg } from '@prisma/adapter-pg';
import { Pool } from 'pg';
import { PrismaClient, RoleCode } from '../generated/prisma/client';
import { hashPassword } from '../src/auth/crypto';

const rootEnv = path.resolve(import.meta.dirname, '../../../.env');
if (existsSync(rootEnv) && typeof process.loadEnvFile === 'function') {
  process.loadEnvFile(rootEnv);
}

// Valid 1x1 emerald-tinted PNG for local demo image rendering
const DEMO_PNG_BUFFER = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64'
);

// Fixed deterministic dev-only TOTP secret for demo Admin/Staff accounts: JBSWY3DPEHPK3PXP
const DEMO_TOTP_SECRET = 'JBSWY3DPEHPK3PXP';

async function main(): Promise<void> {
  const databaseUrl = process.env['DATABASE_URL'];
  if (!databaseUrl) {
    throw new Error('DATABASE_URL must be set to run demo seed.');
  }

  const pool = new Pool({ connectionString: databaseUrl });
  const prisma = new PrismaClient({ adapter: new PrismaPg(pool) });

  try {
    const roles = await prisma.role.findMany();
    const roleMap = new Map(roles.map((r) => [r.code, r.id]));
    const passwordHash = await hashPassword('DemoPass!123');

    async function ensureUser(input: {
      email: string;
      phone?: string;
      fullName: string;
      role: RoleCode;
      mfa?: boolean;
    }) {
      const existing = await prisma.user.findUnique({ where: { email: input.email } });
      const user =
        existing ??
        (await prisma.user.create({
          data: {
            email: input.email,
            phone: input.phone ?? null,
            fullName: input.fullName,
            passwordHash,
            emailVerifiedAt: new Date(),
            phoneVerifiedAt: input.phone ? new Date() : null,
            status: 'ACTIVE',
            mfaEnabled: Boolean(input.mfa),
            mfaSecret: input.mfa ? DEMO_TOTP_SECRET : null,
          },
        }));

      const roleId = roleMap.get(input.role);
      if (roleId) {
        await prisma.userRole.upsert({
          where: { userId_roleId: { userId: user.id, roleId } },
          update: {},
          create: { userId: user.id, roleId },
        });
      }
      return user;
    }

    const admin = await ensureUser({
      email: 'admin@ttps.local',
      fullName: 'TTPS Demo Admin',
      role: 'ADMIN',
      mfa: true,
    });
    const staff = await ensureUser({
      email: 'staff@ttps.local',
      fullName: 'TTPS Coimbatore Staff',
      role: 'STAFF',
      mfa: true,
    });
    const farmer = await ensureUser({
      email: 'farmer@ttps.local',
      phone: '+919000010001',
      fullName: 'Sundaram Farmer',
      role: 'FARMER',
    });
    const dddp = await ensureUser({
      email: 'dddp@ttps.local',
      phone: '+919000010002',
      fullName: 'Kavitha DDDP',
      role: 'DDDP',
    });
    const franchise = await ensureUser({
      email: 'franchise@ttps.local',
      phone: '+919000010003',
      fullName: 'Pollachi Franchise Host',
      role: 'FRANCHISE_PARTNER',
    });
    const independent = await ensureUser({
      email: 'partner@ttps.local',
      phone: '+919000010004',
      fullName: 'Anaimalai Heritage Retreats',
      role: 'INDEPENDENT_PARTNER',
    });
    await ensureUser({
      email: 'customer@ttps.local',
      phone: '+919000010005',
      fullName: 'Meenakshi Visitor',
      role: 'CUSTOMER',
    });

    const coimbatore = await prisma.district.upsert({
      where: { code: 'coimbatore' },
      update: { state: 'LIVE' },
      create: {
        code: 'coimbatore',
        nameEn: 'Coimbatore',
        nameTa: 'கோயம்புத்தூர்',
        state: 'LIVE',
      },
    });
    await prisma.district.upsert({
      where: { code: 'salem' },
      update: { state: 'ONBOARDING' },
      create: {
        code: 'salem',
        nameEn: 'Salem',
        nameTa: 'சேலம்',
        state: 'ONBOARDING',
      },
    });

    await prisma.staffProfile.upsert({
      where: { userId: staff.id },
      update: { isActive: true },
      create: { userId: staff.id, department: 'Field Operations', isActive: true },
    });
    await prisma.staffDistrictScope.upsert({
      where: { userId_districtId: { userId: staff.id, districtId: coimbatore.id } },
      update: {},
      create: { userId: staff.id, districtId: coimbatore.id, assignedById: admin.id },
    });

    await prisma.farmerProfile.upsert({
      where: { userId: farmer.id },
      update: {},
      create: {
        userId: farmer.id,
        displayName: 'Thatha Coconut & Samayal Farm',
        bio: 'Traditional organic farm welcoming families and school groups.',
        termsAcceptedAt: new Date(),
        termsVersion: '2026-12-01',
      },
    });

    const dddpProfile = await prisma.dDDPProfile.upsert({
      where: { userId: dddp.id },
      update: { status: 'ACTIVE', districtId: coimbatore.id },
      create: {
        userId: dddp.id,
        dddpCode: 'CBE-DDDP-DEMO',
        districtId: coimbatore.id,
        status: 'ACTIVE',
      },
    });

    await prisma.partnerProfile.upsert({
      where: { userId: independent.id },
      update: {},
      create: {
        userId: independent.id,
        partnerType: 'INDEPENDENT',
        businessBrandName: 'Anaimalai Heritage Network',
        contactEmail: 'partner@ttps.local',
        contactPhone: '+919000010004',
        description: 'Independent rural heritage partner network.',
      },
    });
    await prisma.partnerProfile.upsert({
      where: { userId: franchise.id },
      update: {},
      create: {
        userId: franchise.id,
        partnerType: 'FRANCHISE',
        businessBrandName: 'TTPS Pollachi Franchise',
        contactEmail: 'franchise@ttps.local',
        contactPhone: '+919000010003',
      },
    });

    const demoFarm = await prisma.farm.upsert({
      where: { slug: 'demo-thatha-coconut-farm' },
      update: { status: 'PUBLISHED', districtId: coimbatore.id },
      create: {
        slug: 'demo-thatha-coconut-farm',
        farmerUserId: farmer.id,
        districtId: coimbatore.id,
        partnerType: 'NONE',
        name: 'Thatha Coconut & Patti Samayal Farm',
        nameTa: 'தாத்தா தென்னை & பாட்டி சமையல் பண்ணை',
        description:
          'Walk through coconut groves, traditional mud-pot Patti Samayal lunch, and bullock-cart rides near Pollachi.',
        descriptionTa:
          'பொள்ளாச்சி அருகே தென்னந்தோப்பு நடைப்பயணம் மற்றும் பாரம்பரிய பாட்டி சமையல் விருந்து.',
        city: 'Pollachi',
        villageArea: 'Sethumadai',
        address: 'Sethumadai Main Road, Pollachi',
        latitude: 10.525,
        longitude: 76.898,
        carAccess: true,
        vanAccess: true,
        busAccess: true,
        hasDining: true,
        hasFarmStay: false,
        groupVisitSuitable: true,
        suggestedCapacity: 30,
        approvedCapacity: 25,
        publicContactPhone: '+919000019999',
        publicContactWhatsapp: '+919000019999',
        publicContactConsent: true,
        publicContactConsentAt: new Date(),
        status: 'PUBLISHED',
        submittedAt: new Date(),
        approvedAt: new Date(),
        publishedAt: new Date(),
      },
    });

    // Ensure real demo farm photo file exists when web asset is available (else fallback 1x1 PNG)
    const webSamplePhotoPath = path.resolve(
      import.meta.dirname,
      '../../../apps/web/public/images/hero-village.jpg',
    );
    const hasRealSample = existsSync(webSamplePhotoPath);
    const mediaBuffer = hasRealSample ? readFileSync(webSamplePhotoPath) : DEMO_PNG_BUFFER;
    const fileName = hasRealSample
      ? '00000000-0000-4000-8000-000000000001.jpg'
      : '00000000-0000-4000-8000-000000000001.png';
    const mimeType = hasRealSample ? 'image/jpeg' : 'image/png';
    const mediaDir = path.resolve(process.env['MEDIA_LOCAL_DIR'] ?? 'uploads', 'farms', demoFarm.id);
    mkdirSync(mediaDir, { recursive: true });
    writeFileSync(path.join(mediaDir, fileName), mediaBuffer);
    const desiredStorageKey = `farms/${demoFarm.id}/${fileName}`;
    const desiredUrl = `/media/files/farms/${demoFarm.id}/${fileName}`;
    const existingMedia = await prisma.farmMedia.findFirst({ where: { farmId: demoFarm.id } });
    if (!existingMedia) {
      await prisma.farmMedia.create({
        data: {
          farmId: demoFarm.id,
          storageKey: desiredStorageKey,
          url: desiredUrl,
          mimeType,
          sizeBytes: mediaBuffer.byteLength,
          isCover: true,
          sortOrder: 0,
          moderationStatus: 'APPROVED',
        },
      });
    } else if (existingMedia.url !== desiredUrl || existingMedia.sizeBytes < 1000) {
      await prisma.farmMedia.update({
        where: { id: existingMedia.id },
        data: {
          storageKey: desiredStorageKey,
          url: desiredUrl,
          mimeType,
          sizeBytes: mediaBuffer.byteLength,
          moderationStatus: 'APPROVED',
        },
      });
    }

    const existingExp = await prisma.experience.findFirst({ where: { farmId: demoFarm.id } });
    const exp =
      existingExp ??
      (await prisma.experience.create({
        data: {
          farmId: demoFarm.id,
          titleEn: 'Full Day Village Farm & Patti Lunch',
          titleTa: 'முழு நாள் கிராமிய பண்ணை & பாட்டி விருந்து',
          descriptionEn: 'Morning harvest walk, farm animals, and authentic traditional lunch.',
          pricePerPersonPaise: 65_000,
          durationMinutes: 240,
          minGuests: 1,
          maxGuests: 15,
          isActive: true,
        },
      }));

    const demoSlotDates = ['2027-02-15', '2027-03-10', '2027-03-15'];
    for (const dateStr of demoSlotDates) {
      const slotDate = new Date(`${dateStr}T00:00:00.000Z`);
      const existingSlot = await prisma.availabilitySlot.findFirst({
        where: { farmId: demoFarm.id, experienceId: exp.id, slotDate },
      });
      if (!existingSlot) {
        await prisma.availabilitySlot.create({
          data: {
            farmId: demoFarm.id,
            experienceId: exp.id,
            slotDate,
            startTime: '09:30',
            endTime: '13:30',
            totalCapacity: 25,
            bookedSeats: 0,
            status: 'OPEN',
          },
        });
      }
    }

    const activeDddp = await prisma.farmDDDPAssignment.findFirst({
      where: { farmId: demoFarm.id, isActive: true },
    });
    if (!activeDddp) {
      await prisma.farmDDDPAssignment.create({
        data: {
          farmId: demoFarm.id,
          dddpProfileId: dddpProfile.id,
          districtId: coimbatore.id,
          assignedById: admin.id,
          isActive: true,
        },
      });
    }

    console.log('Seeded demo accounts (password: DemoPass!123, TOTP secret: JBSWY3DPEHPK3PXP) + LIVE farm.');
  } finally {
    await prisma.$disconnect();
    await pool.end();
  }
}

void main();
