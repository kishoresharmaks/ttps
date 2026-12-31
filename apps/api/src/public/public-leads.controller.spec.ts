import { JwtService } from '@nestjs/jwt';
import { describe, expect, it, vi } from 'vitest';
import type { Request } from 'express';
import { PrismaService } from '../prisma/prisma.service';
import { PublicLeadsController } from './public-leads.controller';

describe('public farm leads', () => {
  it('does not disclose a non-customer account to a farm owner', async () => {
    const createNotification = vi.fn();
    const prisma = {
      farm: { findFirst: vi.fn().mockResolvedValue({ id: 'farm-1', name: 'Farm', farmerUserId: 'owner-1', districtId: 'district-1' }) },
      session: { findUnique: vi.fn().mockResolvedValue({
        revokedAt: null,
        expiresAt: new Date(Date.now() + 60_000),
        user: { id: 'staff-1', fullName: 'Staff Member', phone: '1234567890', email: 'staff@example.test', status: 'ACTIVE', userRoles: [] },
      }) },
      notification: { create: createNotification },
    };
    const controller = new PublicLeadsController(
      { client: prisma } as unknown as PrismaService,
      { verifyAsync: vi.fn().mockResolvedValue({ sub: 'staff-1', sid: 'session-1' }) } as unknown as JwtService
    );

    const result = await controller.recordFarmLead(
      { farmId: 'farm-1', action: 'profile_viewed', platform: 'web' },
      { headers: { authorization: 'Bearer valid-token' } } as Request
    );

    expect(result).toEqual({ ok: true, notified: false, reason: 'GUEST_PROFILE_VIEW' });
    expect(createNotification).not.toHaveBeenCalled();
  });
});
