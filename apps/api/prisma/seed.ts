import { existsSync } from 'node:fs';
import path from 'node:path';
import { PrismaPg } from '@prisma/adapter-pg';
import { Pool } from 'pg';
import { PrismaClient, RoleCode } from '../generated/prisma/client';

const rootEnv = path.resolve(import.meta.dirname, '../../../.env');
if (existsSync(rootEnv) && typeof process.loadEnvFile === 'function') {
  process.loadEnvFile(rootEnv);
}

const ROLES: Array<{ code: RoleCode; name: string; description: string }> = [
  { code: 'CUSTOMER', name: 'Customer / Visitor', description: 'Public discovery website and mobile app user' },
  { code: 'FARMER', name: 'Farmer', description: 'Manages own farm applications and profiles' },
  { code: 'DDDP', name: 'Digital District Development Partner', description: 'Supports assigned district farms' },
  { code: 'FRANCHISE_PARTNER', name: 'Franchise Partner', description: 'Operates under TTPS franchise standards' },
  { code: 'INDEPENDENT_PARTNER', name: 'Independent Network Partner', description: 'Retains own business identity' },
  { code: 'STAFF', name: 'Staff / Operations', description: 'District-scoped verification and operations support' },
  { code: 'ADMIN', name: 'Admin', description: 'Full platform, verification, role, and commercial governance' },
];

const PERMISSIONS: Array<{ key: string; description: string }> = [
  { key: 'farm.read.public', description: 'Browse published public farms in live districts' },
  { key: 'farm.create', description: 'Create farm drafts' },
  { key: 'farm.read.own', description: 'View own farms and application statuses' },
  { key: 'farm.update.own', description: 'Edit own farms or submit revisions' },
  { key: 'farm.submit', description: 'Submit own farm for verification' },
  { key: 'farm.pause.own', description: 'Pause or unpause own published farm' },
  { key: 'farm.review', description: 'Review submitted farms within assigned scope' },
  { key: 'farm.request_correction', description: 'Request corrections on submitted farms' },
  { key: 'farm.approve', description: 'Approve or reject farm verification' },
  { key: 'farm.publish', description: 'Publish approved farms' },
  { key: 'farm.suspend', description: 'Suspend or reinstate farms' },
  { key: 'capacity.approve', description: 'Approve visitor capacity requests' },
  { key: 'media.moderate', description: 'Approve or reject farm media' },
  { key: 'dddp.request', description: 'Request DDDP support for submitted farm' },
  { key: 'dddp.assign', description: 'Assign DDDP to a farm in the same district' },
  { key: 'dddp.reassign', description: 'Reassign DDDP while preserving history' },
  { key: 'district.manage', description: 'Create districts and manage CLOSED/ONBOARDING/LIVE state' },
  { key: 'user.manage', description: 'Manage user accounts and suspensions' },
  { key: 'role.manage', description: 'Assign roles, staff scopes, and farm.approve delegation' },
  { key: 'audit.read', description: 'Query immutable audit log history' },
  { key: 'finance.read', description: 'View Phase 2 payments, refunds, partner earnings, and payouts' },
  { key: 'finance.refund', description: 'Approve or process Phase 2 booking refunds' },
  { key: 'finance.payout', description: 'Create, approve, hold, or settle partner payouts' },
  { key: 'commercial.manage', description: 'Configure Phase 2 commissions, platform fees, and refund windows' },
];

const ROLE_PERMISSION_MAP: Record<RoleCode, string[]> = {
  CUSTOMER: ['farm.read.public'],
  FARMER: [
    'farm.read.public',
    'farm.create',
    'farm.read.own',
    'farm.update.own',
    'farm.submit',
    'farm.pause.own',
    'dddp.request',
  ],
  DDDP: ['farm.read.public'],
  FRANCHISE_PARTNER: ['farm.read.public'],
  INDEPENDENT_PARTNER: ['farm.read.public'],
  STAFF: ['farm.read.public', 'farm.review', 'farm.request_correction', 'media.moderate'],
  ADMIN: PERMISSIONS.map((p) => p.key),
};

async function main(): Promise<void> {
  const databaseUrl = process.env['DATABASE_URL'];
  if (!databaseUrl) {
    throw new Error('DATABASE_URL must be set to seed the database.');
  }

  const pool = new Pool({ connectionString: databaseUrl });
  const prisma = new PrismaClient({ adapter: new PrismaPg(pool) });

  try {
    for (const role of ROLES) {
      await prisma.role.upsert({
        where: { code: role.code },
        update: { name: role.name, description: role.description },
        create: role,
      });
    }

    for (const perm of PERMISSIONS) {
      await prisma.permission.upsert({
        where: { key: perm.key },
        update: { description: perm.description },
        create: perm,
      });
    }

    const dbRoles = await prisma.role.findMany();
    const dbPerms = await prisma.permission.findMany();
    const roleIdByCode = new Map(dbRoles.map((r) => [r.code, r.id]));
    const permIdByKey = new Map(dbPerms.map((p) => [p.key, p.id]));

    const pairs: Array<{ roleId: string; permissionId: string }> = [];
    for (const [roleCode, keys] of Object.entries(ROLE_PERMISSION_MAP) as Array<[RoleCode, string[]]>) {
      const roleId = roleIdByCode.get(roleCode);
      if (!roleId) continue;
      for (const key of keys) {
        const permissionId = permIdByKey.get(key);
        if (permissionId) {
          pairs.push({ roleId, permissionId });
        }
      }
    }

    await prisma.rolePermission.createMany({
      data: pairs,
      skipDuplicates: true,
    });

    await prisma.platformCommercialConfig.upsert({
      where: { id: 'default' },
      update: {},
      create: {
        id: 'default',
        defaultCommissionBps: 0,
        defaultPlatformFeePaise: 0,
        fullRefundNoticeHours: 24,
        partialRefundNoticeHours: 6,
        partialRefundBps: 5000,
      },
    });

    const defaultCatalogues: Array<{
      category: 'FARM_CATEGORY' | 'ACTIVITY_TAG' | 'FACILITY_PRESET';
      code: string;
      labelEn: string;
      labelTa: string;
      sortOrder: number;
    }> = [
      { category: 'FARM_CATEGORY', code: 'coconut-orchard', labelEn: 'Coconut & Orchard Farm', labelTa: 'தென்னை & பழத்தோட்டம்', sortOrder: 1 },
      { category: 'FARM_CATEGORY', code: 'paddy-village', labelEn: 'Paddy & Village Homestead', labelTa: 'நெல் வயல் & கிராமிய இல்லம்', sortOrder: 2 },
      { category: 'ACTIVITY_TAG', code: 'bullock-cart', labelEn: 'Bullock Cart Ride', labelTa: 'மாட்டு வண்டி சவாரி', sortOrder: 1 },
      { category: 'ACTIVITY_TAG', code: 'farm-walk', labelEn: 'Guided Farm Walk', labelTa: 'வழிகாட்டப்பட்ட பண்ணை நடை', sortOrder: 2 },
      { category: 'FACILITY_PRESET', code: 'village-dining', labelEn: 'Traditional Dining Space', labelTa: 'பாரம்பரிய உணவுக் கூடம்', sortOrder: 1 },
      { category: 'FACILITY_PRESET', code: 'clean-restrooms', labelEn: 'Visitor Restrooms & Wash Area', labelTa: 'சுத்தமான கழிவறை & கழுவும் இடம்', sortOrder: 2 },
    ];

    for (const item of defaultCatalogues) {
      await prisma.referenceCatalogueItem.upsert({
        where: { category_code: { category: item.category, code: item.code } },
        update: {},
        create: { ...item, isActive: true },
      });
    }

    console.log(`Seeded ${ROLES.length} roles, ${PERMISSIONS.length} permissions, and ${pairs.length} role-permission links.`);
  } finally {
    await prisma.$disconnect();
    await pool.end();
  }
}

void main();
