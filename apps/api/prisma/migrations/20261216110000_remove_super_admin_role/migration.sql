-- Migrate any SUPER_ADMIN role assignments and invites to ADMIN without losing user accounts or audit references
INSERT INTO "user_roles" ("id", "user_id", "role_id", "assigned_at")
SELECT gen_random_uuid(), ur."user_id", admin_role."id", ur."assigned_at"
FROM "user_roles" ur
JOIN "roles" r ON r."id" = ur."role_id"
JOIN "roles" admin_role ON admin_role."code" = 'ADMIN'
WHERE r."code" = 'SUPER_ADMIN'
ON CONFLICT ("user_id", "role_id") DO NOTHING;

DELETE FROM "user_roles"
WHERE "role_id" IN (SELECT "id" FROM "roles" WHERE "code" = 'SUPER_ADMIN');

-- Ensure ADMIN inherits all seeded governance and finance permissions
INSERT INTO "role_permissions" ("id", "role_id", "permission_id")
SELECT gen_random_uuid(), admin_role."id", rp."permission_id"
FROM "role_permissions" rp
JOIN "roles" super_role ON super_role."id" = rp."role_id"
JOIN "roles" admin_role ON admin_role."code" = 'ADMIN'
WHERE super_role."code" = 'SUPER_ADMIN'
ON CONFLICT ("role_id", "permission_id") DO NOTHING;

DELETE FROM "role_permissions"
WHERE "role_id" IN (SELECT "id" FROM "roles" WHERE "code" = 'SUPER_ADMIN');

DELETE FROM "roles"
WHERE "code" = 'SUPER_ADMIN';

UPDATE "user_invites"
SET "role_code" = 'ADMIN'
WHERE "role_code" = 'SUPER_ADMIN';

-- Remove SUPER_ADMIN from RoleCode enum
ALTER TYPE "RoleCode" RENAME TO "RoleCode_old";
CREATE TYPE "RoleCode" AS ENUM (
  'CUSTOMER',
  'FARMER',
  'DDDP',
  'FRANCHISE_PARTNER',
  'INDEPENDENT_PARTNER',
  'STAFF',
  'ADMIN'
);
ALTER TABLE "roles"
  ALTER COLUMN "code" TYPE "RoleCode" USING ("code"::text::"RoleCode");
ALTER TABLE "user_invites"
  ALTER COLUMN "role_code" TYPE "RoleCode" USING ("role_code"::text::"RoleCode");
DROP TYPE "RoleCode_old";
