import { ConflictException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { FarmRankingService } from './farm-ranking.service';
import { TokenWalletService } from './token-wallet.service';

function createMockWalletTx(initial: {
  id: string;
  farmer_id: string;
  available_balance: number;
  bonus_balance?: number;
  reserved_balance?: number;
  lifetime_purchased?: number;
  lifetime_spent?: number;
}) {
  const wallet = {
    id: initial.id,
    farmer_id: initial.farmer_id,
    available_balance: initial.available_balance,
    bonus_balance: initial.bonus_balance ?? 0,
    reserved_balance: initial.reserved_balance ?? 0,
    lifetime_purchased: initial.lifetime_purchased ?? 0,
    lifetime_spent: initial.lifetime_spent ?? 0,
  };
  const ledgers = new Map<string, Record<string, unknown>>();
  const spends = new Map<string, Record<string, unknown>>();

  const tx = {
    tokenWallet: {
      upsert: vi.fn(async () => wallet),
      update: vi.fn(async ({ data }: { data: Record<string, number> }) => {
        if (data.availableBalance !== undefined) wallet.available_balance = data.availableBalance;
        if (data.bonusBalance !== undefined) wallet.bonus_balance = data.bonusBalance;
        if (data.reservedBalance !== undefined) wallet.reserved_balance = data.reservedBalance;
        if (data.lifetimePurchased !== undefined) wallet.lifetime_purchased = data.lifetimePurchased;
        if (data.lifetimeSpent !== undefined) wallet.lifetime_spent = data.lifetimeSpent;
        return wallet;
      }),
    },
    $queryRaw: vi.fn(async () => [{ ...wallet }]),
    tokenLedger: {
      findUnique: vi.fn(async ({ where }: { where: { idempotencyKey: string } }) => {
        return ledgers.get(where.idempotencyKey) ?? null;
      }),
      create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
        const entry = { id: `led_${ledgers.size + 1}`, ...data };
        ledgers.set(String(data.idempotencyKey), entry);
        return entry;
      }),
    },
    campaignSpend: {
      findUnique: vi.fn(
        async ({
          where,
        }: {
          where: { campaignId_periodIndex: { campaignId: string; periodIndex: number } };
        }) => {
          const key = `${where.campaignId_periodIndex.campaignId}:${where.campaignId_periodIndex.periodIndex}`;
          return spends.get(key) ?? null;
        }
      ),
      create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
        const key = `${String(data.campaignId)}:${String(data.periodIndex)}`;
        const row = { id: `spd_${spends.size + 1}`, ...data };
        spends.set(key, row);
        return row;
      }),
    },
  };

  return { tx, wallet, ledgers, spends };
}

describe('TokenWalletService invariants', () => {
  const walletService = new TokenWalletService({ client: null } as never);

  it('credits purchased + bonus tokens exactly once (idempotent webhook/verify)', async () => {
    const { tx, wallet, ledgers } = createMockWalletTx({
      id: 'w-1',
      farmer_id: 'f-1',
      available_balance: 0,
    });

    const first = await walletService.creditPurchaseTokens(tx as never, {
      farmerId: 'f-1',
      purchaseId: 'p-1',
      purchasedTokens: 300,
      bonusTokens: 30,
      description: 'Growth Pack',
    });
    const second = await walletService.creditPurchaseTokens(tx as never, {
      farmerId: 'f-1',
      purchaseId: 'p-1',
      purchasedTokens: 300,
      bonusTokens: 30,
      description: 'Growth Pack replay',
    });

    expect(first.alreadyCredited).toBe(false);
    expect(second.alreadyCredited).toBe(true);
    expect(wallet.available_balance).toBe(330);
    expect(wallet.bonus_balance).toBe(30);
    expect(wallet.lifetime_purchased).toBe(300);
    expect(ledgers.size).toBe(1);
  });

  it('prevents wallet overdraft when reserving campaign tokens', async () => {
    const { tx, wallet } = createMockWalletTx({
      id: 'w-2',
      farmer_id: 'f-2',
      available_balance: 100,
    });

    await expect(
      walletService.reserveTokensForCampaign(tx as never, {
        farmerId: 'f-2',
        campaignId: 'c-over',
        amount: 140,
        description: '7-day boost',
      })
    ).rejects.toThrow(ConflictException);

    expect(wallet.available_balance).toBe(100);
    expect(wallet.reserved_balance).toBe(0);
  });

  it('tracks reserve → Day 1 settle → cancel refund math exactly once', async () => {
    // PRD Section 7 worked example: 500 available, 7 days * 20 = 140
    const { tx, wallet, ledgers } = createMockWalletTx({
      id: 'w-3',
      farmer_id: 'f-3',
      available_balance: 500,
    });

    await walletService.reserveTokensForCampaign(tx as never, {
      farmerId: 'f-3',
      campaignId: 'c-1',
      amount: 140,
      description: 'Search Boost 7d',
    });
    expect(wallet.available_balance).toBe(360);
    expect(wallet.reserved_balance).toBe(140);
    expect(wallet.lifetime_spent).toBe(0);

    // Day 1 settlement
    const settle1 = await walletService.settleDailyCampaignSpend(tx as never, {
      farmerId: 'f-3',
      campaignId: 'c-1',
      periodIndex: 1,
      periodStart: new Date('2026-12-30T00:00:00Z'),
      periodEnd: new Date('2026-12-31T00:00:00Z'),
      amount: 20,
      description: 'Day 1',
    });
    // Replay Day 1 settlement — must be idempotent
    const settle1Replay = await walletService.settleDailyCampaignSpend(tx as never, {
      farmerId: 'f-3',
      campaignId: 'c-1',
      periodIndex: 1,
      periodStart: new Date('2026-12-30T00:00:00Z'),
      periodEnd: new Date('2026-12-31T00:00:00Z'),
      amount: 20,
      description: 'Day 1 replay',
    });

    expect(settle1.alreadySettled).toBe(false);
    expect(settle1Replay.alreadySettled).toBe(true);
    expect(wallet.available_balance).toBe(360);
    expect(wallet.reserved_balance).toBe(120);
    expect(wallet.lifetime_spent).toBe(20);

    // Cancel after Day 1: remaining 120 tokens returned, Day 1 (20) stays spent
    const refund1 = await walletService.refundCampaignReservedTokens(tx as never, {
      farmerId: 'f-3',
      campaignId: 'c-1',
      amount: 120,
      description: 'Cancel refund',
    });
    // Idempotent duplicate refund call
    const refund2 = await walletService.refundCampaignReservedTokens(tx as never, {
      farmerId: 'f-3',
      campaignId: 'c-1',
      amount: 120,
      description: 'Cancel refund replay',
    });

    expect(refund1.refunded).toBe(120);
    expect(refund2.refunded).toBe(120);
    expect(wallet.available_balance).toBe(480);
    expect(wallet.reserved_balance).toBe(0);
    expect(wallet.lifetime_spent).toBe(20);
    expect(ledgers.size).toBe(3); // reserve + day1 + refund
  });
});

describe('FarmRankingService two-track ranking invariants', () => {
  const farms = [
    { id: 'farm-a1', farmerUserId: 'farmer-a', districtId: 'dist-1', name: 'Alpha 1', averageRating: 4.5, reviewCount: 8, media: [{}] },
    { id: 'farm-a2', farmerUserId: 'farmer-a', districtId: 'dist-1', name: 'Alpha 2', averageRating: 4.8, reviewCount: 12, media: [{}] },
    { id: 'farm-b', farmerUserId: 'farmer-b', districtId: 'dist-1', name: 'Beta Farm', averageRating: 4.2, reviewCount: 5, media: [{}] },
    { id: 'farm-c', farmerUserId: 'farmer-c', districtId: 'dist-1', name: 'Gamma Organic', averageRating: 4.9, reviewCount: 20, media: [{}], description: 'Rich description of authentic organic farm' },
  ];

  it('caps sponsored slots at 2, enforces priority & fair rotation, and diversifies farmers', async () => {
    const prismaMock = {
      promotionConfig: {
        findUnique: vi.fn(async () => ({ enabled: true, maxSponsoredSlots: 5 })), // even if DB has >2, hard-capped at 2
      },
      promotionCampaign: {
        findMany: vi.fn(async () => [
          { id: 'cmp-a1', farmId: 'farm-a1', farmerId: 'farmer-a', remainingReservedTokens: 100, lastServedAt: new Date('2026-12-29T10:00:00Z'), promotionLevel: { priority: 30, isActive: true } },
          { id: 'cmp-a2', farmId: 'farm-a2', farmerId: 'farmer-a', remainingReservedTokens: 100, lastServedAt: new Date('2026-12-29T09:00:00Z'), promotionLevel: { priority: 30, isActive: true } },
          { id: 'cmp-b', farmId: 'farm-b', farmerId: 'farmer-b', remainingReservedTokens: 60, lastServedAt: new Date('2026-12-29T08:00:00Z'), promotionLevel: { priority: 20, isActive: true } },
          { id: 'cmp-c', farmId: 'farm-c', farmerId: 'farmer-c', remainingReservedTokens: 40, lastServedAt: new Date('2026-12-29T07:00:00Z'), promotionLevel: { priority: 10, isActive: true } },
        ]),
        updateMany: vi.fn(async () => ({ count: 2 })),
      },
    };

    const service = new FarmRankingService({ client: prismaMock } as never);
    const ranked = await service.rankFarms(farms, { districtId: 'dist-1' });

    const sponsored = ranked.filter((r) => r.isSponsored);
    const organic = ranked.filter((r) => !r.isSponsored);

    expect(sponsored.length).toBe(2);
    // Farmer A owns both priority-30 farms; oldest lastServedAt (farm-a2) wins slot 1; Farmer A blocked from slot 2 -> Farmer B wins slot 2
    expect(sponsored[0]?.item.id).toBe('farm-a2');
    expect(sponsored[0]?.sponsoredLabel).toBe('Promoted');
    expect(sponsored[1]?.item.id).toBe('farm-b');
    expect(organic.length).toBe(2);
    expect(ranked.map((r) => r.searchPosition)).toEqual([1, 2, 3, 4]);
  });

  it('computes identical organic score regardless of wallet balance (zero wallet-influence)', () => {
    const service = new FarmRankingService({ client: null } as never);
    const scoreA = service.computeOrganicScore(farms[3]!, { targetDistrictId: 'dist-1' });
    const scoreB = service.computeOrganicScore(
      { ...farms[3]!, ...({ walletBalance: 99999 } as object) },
      { targetDistrictId: 'dist-1' }
    );
    expect(scoreA).toBe(scoreB);
    expect(scoreA).toBeGreaterThan(0);
  });
});
