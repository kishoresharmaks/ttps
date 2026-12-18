import { RoleCode } from '@ttps/shared';

export interface JwtAccessPayload {
  sub: string;
  sid: string;
  iat?: number;
  exp?: number;
}

export interface AuthenticatedUser {
  userId: string;
  sessionId: string;
  email: string | null;
  phone: string | null;
  fullName: string | null;
  preferredLocale: 'en' | 'ta';
  roles: RoleCode[];
  permissions: string[];
  districtScopes: string[];
  mfaEnabled: boolean;
  mfaVerified: boolean;
}
