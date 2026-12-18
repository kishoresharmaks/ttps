export const USER_ROLES = [
  'CUSTOMER',
  'FARMER',
  'DDDP',
  'FRANCHISE_PARTNER',
  'INDEPENDENT_PARTNER',
  'STAFF',
  'ADMIN',
] as const;

export const ALL_ROLE_CODES = USER_ROLES;

export type UserRole = (typeof USER_ROLES)[number];
export type RoleCode = (typeof ALL_ROLE_CODES)[number];

export const SELF_REGISTER_ROLES = ['CUSTOMER', 'FARMER'] as const;
export type SelfRegisterRole = (typeof SELF_REGISTER_ROLES)[number];

export const MFA_REQUIRED_ROLES: readonly RoleCode[] = ['STAFF', 'ADMIN'];

export const PORTAL_ROUTE_PREFIXES = {
  farmer: '/farmer',
  dddp: '/dddp',
  franchise: '/franchise',
  partner: '/partner',
  staff: '/staff',
  admin: '/admin',
} as const;
