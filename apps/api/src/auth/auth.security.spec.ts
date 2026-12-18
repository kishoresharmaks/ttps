import { ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { describe, expect, it } from 'vitest';
import { registerRequestSchema } from '@ttps/shared';
import { hashPassword, verifyPassword } from './crypto';
import { RbacGuard } from './guards/rbac.guard';
import { buildOtpAuthUri, generateTotpCode, generateTotpSecret, verifyTotpCode } from './totp';

describe('F-103 Auth cryptography & RBAC unit checks', () => {
  it('hashes and verifies passwords using Argon2id', async () => {
    const hash = await hashPassword('StrongFarmPass!2026');
    expect(hash.startsWith('$argon2id$')).toBe(true);
    expect(await verifyPassword(hash, 'StrongFarmPass!2026')).toBe(true);
    expect(await verifyPassword(hash, 'WrongPassword')).toBe(false);
  });

  it('generates and verifies RFC 6238 TOTP codes', () => {
    const secret = generateTotpSecret();
    const now = Date.now();
    const code = generateTotpCode(secret, now);
    expect(code).toMatch(/^\d{6}$/);
    expect(verifyTotpCode(secret, code, now)).toBe(true);
    expect(verifyTotpCode(secret, '000000', now)).toBe(false);
    expect(buildOtpAuthUri('TTPS', 'admin@ttps.test', secret)).toContain('otpauth://totp/');
  });

  it('prevents privilege escalation in self-registration schema', () => {
    const adminAttempt = registerRequestSchema.safeParse({
      role: 'ADMIN',
      email: 'attacker@example.com',
      password: 'Password123!',
    });
    expect(adminAttempt.success).toBe(false);

    const farmerValid = registerRequestSchema.safeParse({
      role: 'FARMER',
      email: 'farmer@example.com',
      password: 'Password123!',
      extraAdminField: true,
    });
    expect(farmerValid.success).toBe(true);
    if (farmerValid.success) {
      expect('extraAdminField' in farmerValid.data).toBe(false);
    }
  });

  it('denies routes missing authorization metadata by default in RbacGuard', () => {
    const reflector = {
      getAllAndOverride: () => undefined,
    } as unknown as Reflector;
    const guard = new RbacGuard(reflector);
    const mockCtx = {
      getHandler: () => ({}),
      getClass: () => ({}),
      switchToHttp: () => ({
        getRequest: () => ({ user: { userId: 'u1', roles: ['FARMER'], permissions: [], mfaVerified: false } }),
      }),
    };

    expect(() => guard.canActivate(mockCtx as never)).toThrow(ForbiddenException);
  });
});
