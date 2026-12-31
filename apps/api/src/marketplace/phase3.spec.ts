import 'reflect-metadata';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import type { AuthenticatedUser } from '../auth/auth.types';
import type { PrismaService } from '../prisma/prisma.service';
import type { GroupAvailabilityService } from './group-availability.service';
import { Phase3Service } from './phase3.service';

describe('Phase3Service Group Quotation Workflow (unit)', () => {
  const ownerActor: AuthenticatedUser = {
    userId: 'owner-1',
    sessionId: 'sess-1',
    email: 'owner@ttps.local',
    phone: null,
    roles: ['FARMER'],
    permissions: [],
    mfaVerified: false,
    fullName: 'Owner Test',
    preferredLocale: 'en',
    districtScopes: [],
    mfaEnabled: false,
  };

  function makeService(txMock: Record<string, unknown>) {
    const prismaClient = {
      $transaction: async (fn: (tx: unknown) => Promise<unknown>) => fn(txMock),
    };
    const prismaService = { client: prismaClient } as unknown as PrismaService;
    const groupAvailability = {
      validateGroupSlotsForRange: vi.fn(),
      computeQuoteExpiresAt: vi.fn().mockReturnValue(new Date('2027-01-04T00:00:00.000Z')),
    } as unknown as GroupAvailabilityService;
    return {
      service: new Phase3Service(prismaService, groupAvailability),
      groupAvailability,
    };
  }

  it('rejects non-owner trying to respond to a group request', async () => {
    const tx = {
      $executeRaw: vi.fn().mockResolvedValue(1),
      groupProgramRequest: {
        findUnique: vi.fn().mockResolvedValue({
          id: 'req-1',
          farmId: 'farm-1',
          status: 'REQUESTED',
          farm: { farmerUserId: 'other-owner' },
        }),
      },
    };
    const { service } = makeService(tx);
    await expect(
      service.respondGroupRequest(
        ownerActor,
        'req-1',
        { decision: 'QUOTE', quotedTotalPaise: 100_000, slotIds: ['11111111-1111-4111-8111-111111111111'] },
        {},
      ),
    ).rejects.toThrow(ForbiddenException);
  });

  it('rejects quoting a request that is not in REQUESTED state', async () => {
    const tx = {
      $executeRaw: vi.fn().mockResolvedValue(1),
      groupProgramRequest: {
        findUnique: vi.fn().mockResolvedValue({
          id: 'req-1',
          farmId: 'farm-1',
          status: 'QUOTED',
          farm: { farmerUserId: 'owner-1' },
        }),
      },
    };
    const { service } = makeService(tx);
    await expect(
      service.respondGroupRequest(
        ownerActor,
        'req-1',
        { decision: 'QUOTE', quotedTotalPaise: 100_000, slotIds: ['11111111-1111-4111-8111-111111111111'] },
        {},
      ),
    ).rejects.toThrow(ConflictException);
  });

  it('rejects customer accept when missing, non-owner, or expired', async () => {
    const { service: missingSvc } = makeService({
      $executeRaw: vi.fn().mockResolvedValue(1),
      groupProgramRequest: { findUnique: vi.fn().mockResolvedValue(null) },
    });
    await expect(missingSvc.acceptGroupQuote('cust-1', 'req-1')).rejects.toThrow(NotFoundException);

    const { service: nonOwnerSvc } = makeService({
      $executeRaw: vi.fn().mockResolvedValue(1),
      groupProgramRequest: {
        findUnique: vi.fn().mockResolvedValue({
          id: 'req-1',
          customerUserId: 'other-cust',
          status: 'QUOTED',
        }),
      },
    });
    await expect(nonOwnerSvc.acceptGroupQuote('cust-1', 'req-1')).rejects.toThrow(ForbiddenException);

    const { service: expiredSvc } = makeService({
      $executeRaw: vi.fn().mockResolvedValue(1),
      groupProgramRequest: {
        findUnique: vi.fn().mockResolvedValue({
          id: 'req-1',
          customerUserId: 'cust-1',
          status: 'QUOTED',
          quoteExpiresAt: new Date(Date.now() - 60_000),
        }),
      },
    });
    await expect(expiredSvc.acceptGroupQuote('cust-1', 'req-1')).rejects.toThrow(ConflictException);
  });

  it('rejects slot validation failure during owner quote without updating request', async () => {
    const updateMany = vi.fn();
    const tx = {
      $executeRaw: vi.fn().mockResolvedValue(1),
      groupProgramRequest: {
        findUnique: vi.fn().mockResolvedValue({
          id: 'req-1',
          farmId: 'farm-1',
          status: 'REQUESTED',
          preferredStartDate: new Date('2027-01-01T00:00:00.000Z'),
          preferredEndDate: new Date('2027-01-02T00:00:00.000Z'),
          estimatedGuests: 20,
          farm: { farmerUserId: 'owner-1' },
        }),
        updateMany,
      },
    };
    const { service, groupAvailability } = makeService(tx);
    vi.mocked(groupAvailability.validateGroupSlotsForRange).mockRejectedValue(
      new BadRequestException('Missing date'),
    );

    await expect(
      service.respondGroupRequest(
        ownerActor,
        'req-1',
        { decision: 'QUOTE', quotedTotalPaise: 100_000, slotIds: ['11111111-1111-4111-8111-111111111111'] },
        {},
      ),
    ).rejects.toThrow(BadRequestException);
    expect(updateMany).not.toHaveBeenCalled();
  });
});
