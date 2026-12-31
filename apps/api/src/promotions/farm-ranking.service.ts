import { Inject, Injectable } from '@nestjs/common';
import {
  DEFAULT_ORGANIC_RANKING_WEIGHTS,
  MAX_SPONSORED_SLOTS_HARD_CAP,
} from '@ttps/shared';
import { PrismaService } from '../prisma/prisma.service';

export interface RankableFarmItem {
  id: string;
  farmerUserId?: string;
  districtId: string;
  name: string;
  description?: string | null;
  categoryCode?: string | null;
  averageRating?: number | null;
  reviewCount?: number;
  media?: ReadonlyArray<unknown>;
  hasDining?: boolean | null;
  hasFarmStay?: boolean | null;
  createdAt?: Date | string;
}

export interface RankedFarmResult<T extends RankableFarmItem> {
  item: T;
  isSponsored: boolean;
  sponsoredLabel: 'Promoted' | null;
  campaignId: string | null;
  placementType: 'SPONSORED' | 'ORGANIC';
  searchPosition: number;
}

@Injectable()
export class FarmRankingService {
  constructor(@Inject(PrismaService) private readonly prismaService: PrismaService) {}

  /**
   * Computes a farm's organic ranking score (0..100).
   * STRICT INVARIANT: Never depends on wallet balance or token purchases.
   */
  computeOrganicScore(
    farm: RankableFarmItem,
    context: {
      targetDistrictId?: string;
      search?: string;
      categoryCode?: string;
      weights?: typeof DEFAULT_ORGANIC_RANKING_WEIGHTS;
    }
  ): number {
    const w = context.weights ?? DEFAULT_ORGANIC_RANKING_WEIGHTS;
    const totalWeight =
      w.locationRelevance +
      w.searchCategoryRelevance +
      w.profileQuality +
      w.ratingsReviews +
      w.availabilityFreshness || 100;

    // 1. Location relevance (0..1)
    const locScore =
      context.targetDistrictId && farm.districtId === context.targetDistrictId ? 1 : 0.6;

    // 2. Search / category relevance (0..1)
    let relScore = 0.6;
    if (context.search?.trim()) {
      const q = context.search.trim().toLowerCase();
      const nameHit = farm.name.toLowerCase().includes(q);
      const descHit = (farm.description ?? '').toLowerCase().includes(q);
      relScore = nameHit ? 1 : descHit ? 0.8 : 0.4;
    } else if (context.categoryCode && farm.categoryCode === context.categoryCode) {
      relScore = 1;
    }

    // 3. Profile quality (0..1)
    const hasMedia = (farm.media?.length ?? 0) > 0;
    const hasDesc = Boolean(farm.description && farm.description.trim().length > 20);
    const hasExtras = Boolean(farm.hasDining || farm.hasFarmStay);
    const qualScore = (hasMedia ? 0.45 : 0) + (hasDesc ? 0.35 : 0) + (hasExtras ? 0.2 : 0);

    // 4. Ratings & reviews (0..1)
    const ratingVal = farm.averageRating ?? 0;
    const reviewBoost = Math.min((farm.reviewCount ?? 0) / 10, 1);
    const rateScore = ratingVal > 0 ? (ratingVal / 5) * 0.7 + reviewBoost * 0.3 : 0.35;

    // 5. Freshness (0..1)
    const ageDays = farm.createdAt
      ? Math.max(0, (Date.now() - new Date(farm.createdAt).getTime()) / 86_400_000)
      : 30;
    const freshScore = Math.max(0.2, 1 - Math.min(ageDays, 180) / 225);

    const raw =
      locScore * w.locationRelevance +
      relScore * w.searchCategoryRelevance +
      qualScore * w.profileQuality +
      rateScore * w.ratingsReviews +
      freshScore * w.availabilityFreshness;

    return Number(((raw / totalWeight) * 100).toFixed(2));
  }

  /**
   * Two-track discovery ranking:
   * - Track A: Up to 2 sponsored placements matching active campaigns & target district,
   *            prioritized by PromotionLevel.priority, fair rotation (oldest lastServedAt),
   *            and farmer diversification (one farm per farmer in top 2 slots).
   * - Track B: All remaining eligible farms ranked organically (wallet-independent!).
   */
  async rankFarms<T extends RankableFarmItem>(
    farms: T[],
    context: {
      districtId?: string;
      search?: string;
      categoryCode?: string;
      skipSponsored?: boolean;
    }
  ): Promise<Array<RankedFarmResult<T>>> {
    if (farms.length === 0) return [];
    const prisma = this.prismaService.client;
    if (!prisma || context.skipSponsored) {
      return farms.map((item, idx) => ({
        item,
        isSponsored: false,
        sponsoredLabel: null,
        campaignId: null,
        placementType: 'ORGANIC',
        searchPosition: idx + 1,
      }));
    }

    const config = await prisma.promotionConfig.findUnique({ where: { id: 'default' } });
    const promotionsEnabled = config ? config.enabled : true;
    const maxSlots = Math.min(
      config?.maxSponsoredSlots ?? MAX_SPONSORED_SLOTS_HARD_CAP,
      MAX_SPONSORED_SLOTS_HARD_CAP
    );
    const weights = (config?.organicWeights as typeof DEFAULT_ORGANIC_RANKING_WEIGHTS | undefined) ??
      DEFAULT_ORGANIC_RANKING_WEIGHTS;

    const now = new Date();
    const farmIds = farms.map((f) => f.id);

    const activeCampaigns =
      promotionsEnabled && maxSlots > 0
        ? await prisma.promotionCampaign.findMany({
            where: {
              farmId: { in: farmIds },
              status: 'ACTIVE',
              startsAt: { lte: now },
              endsAt: { gte: now },
              ...(context.districtId ? { targetDistrictId: context.districtId } : {}),
            },
            include: {
              promotionLevel: { select: { priority: true, isActive: true } },
            },
          })
        : [];

    const farmById = new Map(farms.map((f) => [f.id, f]));

    // Filter to active promotion levels & sort by priority DESC, fair rotation (lastServedAt ASC)
    const eligibleCampaigns = activeCampaigns
      .filter((c) => c.promotionLevel.isActive && c.remainingReservedTokens >= 0)
      .sort((a, b) => {
        if (b.promotionLevel.priority !== a.promotionLevel.priority) {
          return b.promotionLevel.priority - a.promotionLevel.priority;
        }
        const aTime = a.lastServedAt?.getTime() ?? 0;
        const bTime = b.lastServedAt?.getTime() ?? 0;
        return aTime - bTime;
      });

    // Pick up to `maxSlots` (max 2) sponsored farms, preventing a single farmer from monopolizing both slots
    const chosenSponsored: Array<{ farm: T; campaignId: string }> = [];
    const chosenFarmIds = new Set<string>();
    const chosenFarmerIds = new Set<string>();

    for (const c of eligibleCampaigns) {
      if (chosenSponsored.length >= maxSlots) break;
      if (chosenFarmIds.has(c.farmId)) continue;
      if (chosenFarmerIds.has(c.farmerId)) continue;
      const matchedFarm = farmById.get(c.farmId);
      if (!matchedFarm) continue;
      chosenSponsored.push({ farm: matchedFarm, campaignId: c.id });
      chosenFarmIds.add(c.farmId);
      chosenFarmerIds.add(c.farmerId);
    }

    // Best-effort fair rotation timestamp bump (non-blocking)
    if (chosenSponsored.length > 0) {
      void prisma.promotionCampaign
        .updateMany({
          where: { id: { in: chosenSponsored.map((s) => s.campaignId) } },
          data: { lastServedAt: now },
        })
        .catch(() => {});
    }

    // Track B: Organic ranking for remaining farms (completely independent of wallet!)
    const remaining = farms
      .filter((f) => !chosenFarmIds.has(f.id))
      .map((f) => ({
        farm: f,
        score: this.computeOrganicScore(f, {
          targetDistrictId: context.districtId,
          search: context.search,
          categoryCode: context.categoryCode,
          weights,
        }),
      }))
      .sort((a, b) => b.score - a.score);

    const results: Array<RankedFarmResult<T>> = [];
    let position = 1;

    for (const s of chosenSponsored) {
      results.push({
        item: s.farm,
        isSponsored: true,
        sponsoredLabel: 'Promoted',
        campaignId: s.campaignId,
        placementType: 'SPONSORED',
        searchPosition: position++,
      });
    }

    for (const r of remaining) {
      results.push({
        item: r.farm,
        isSponsored: false,
        sponsoredLabel: null,
        campaignId: null,
        placementType: 'ORGANIC',
        searchPosition: position++,
      });
    }

    return results;
  }
}
