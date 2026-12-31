import { Inject, Injectable, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import type {
  RecordFarmClickRequest,
  RecordSearchImpressionRequest,
} from '@ttps/shared';
import { PrismaService } from '../prisma/prisma.service';

const BOT_USER_AGENT_REGEX = /bot|crawler|spider|slurp|mediapartners|headless|curl|wget|python-requests|lighthouse/i;

@Injectable()
export class PromotionAnalyticsService {
  constructor(@Inject(PrismaService) private readonly prismaService: PrismaService) {}

  private requireDb() {
    if (!this.prismaService.client) {
      throw new ServiceUnavailableException({
        code: 'DATABASE_UNAVAILABLE',
        message: 'Database connection is not configured',
      });
    }
    return this.prismaService.client;
  }

  private isBot(userAgent?: string): boolean {
    if (!userAgent) return false;
    return BOT_USER_AGENT_REGEX.test(userAgent);
  }

  async recordImpressions(dto: RecordSearchImpressionRequest, userAgent?: string) {
    if (this.isBot(userAgent)) return { ok: true, recorded: 0, filtered: 'BOT' };
    const prisma = this.requireDb();

    const result = await prisma.searchImpression.createMany({
      data: dto.items.map((item) => ({
        farmId: item.farmId,
        campaignId: item.campaignId ?? null,
        searchSessionId: dto.searchSessionId,
        districtId: dto.districtId ?? null,
        placementType: item.placementType,
        position: item.position,
      })),
      skipDuplicates: true,
    });

    return { ok: true, recorded: result.count };
  }

  async recordClick(dto: RecordFarmClickRequest, userAgent?: string) {
    if (this.isBot(userAgent)) return { ok: true, filtered: 'BOT' };
    const prisma = this.requireDb();

    await prisma.farmClick.create({
      data: {
        farmId: dto.farmId,
        campaignId: dto.campaignId ?? null,
        searchSessionId: dto.searchSessionId ?? null,
        clickSource: dto.clickSource,
      },
    });
    return { ok: true };
  }

  async getCampaignAnalytics(campaignId: string, farmerId?: string) {
    const prisma = this.requireDb();
    const campaign = await prisma.promotionCampaign.findUnique({
      where: { id: campaignId },
      include: {
        farm: { select: { id: true, name: true, slug: true } },
        promotionLevel: { select: { id: true, name: true, code: true } },
        targetDistrict: { select: { id: true, nameEn: true } },
        spends: { orderBy: { periodIndex: 'asc' } },
      },
    });
    if (!campaign || (farmerId && campaign.farmerId !== farmerId)) {
      throw new NotFoundException({ code: 'CAMPAIGN_NOT_FOUND', message: 'Campaign not found' });
    }

    const endWindow = campaign.cancelledAt ?? new Date();
    const [impressions, clicks, enquiries, bookings] = await Promise.all([
      prisma.searchImpression.count({ where: { campaignId } }),
      prisma.farmClick.count({ where: { campaignId } }),
      prisma.analyticsEvent.count({
        where: {
          farmId: campaign.farmId,
          eventType: { in: ['call_clicked', 'whatsapp_clicked'] },
          createdAt: { gte: campaign.startsAt, lte: endWindow },
        },
      }),
      prisma.booking.count({
        where: {
          farmId: campaign.farmId,
          status: { in: ['CONFIRMED', 'CHECKED_IN', 'COMPLETED'] },
          createdAt: { gte: campaign.startsAt, lte: endWindow },
        },
      }),
    ]);

    const ctr = impressions > 0 ? Number(((clicks / impressions) * 100).toFixed(2)) : 0;

    return {
      campaign,
      metrics: {
        impressions,
        clicks,
        ctrPercent: ctr,
        enquiries,
        confirmedBookings: bookings,
        tokensSpent: campaign.totalSpentTokens,
        tokensRemainingReserved: campaign.remainingReservedTokens,
      },
    };
  }

  async getAdminMonetizationReport() {
    const prisma = this.requireDb();

    const [
      paidPurchasesAgg,
      purchaseCounts,
      walletsAgg,
      activeCampaignsCount,
      impressionsCount,
      clicksCount,
      revenueByLevel,
      revenueByDistrict,
    ] = await Promise.all([
      prisma.tokenPurchase.aggregate({
        where: { paymentStatus: 'PAID', verificationStatus: 'VERIFIED' },
        _sum: { amountInPaise: true, tokensPurchased: true, bonusTokens: true },
        _count: { _all: true },
      }),
      prisma.tokenPurchase.groupBy({
        by: ['paymentStatus'],
        _count: { _all: true },
      }),
      prisma.tokenWallet.aggregate({
        _sum: {
          availableBalance: true,
          reservedBalance: true,
          lifetimePurchased: true,
          lifetimeSpent: true,
        },
      }),
      prisma.promotionCampaign.count({ where: { status: 'ACTIVE' } }),
      prisma.searchImpression.count({ where: { placementType: 'SPONSORED' } }),
      prisma.farmClick.count({ where: { campaignId: { not: null } } }),
      prisma.promotionCampaign.groupBy({
        by: ['promotionLevelId'],
        _sum: { totalSpentTokens: true, totalReservedTokens: true },
        _count: { _all: true },
      }),
      prisma.promotionCampaign.groupBy({
        by: ['targetDistrictId'],
        _sum: { totalSpentTokens: true, totalReservedTokens: true },
        _count: { _all: true },
      }),
    ]);

    const [levels, districts] = await Promise.all([
      prisma.promotionLevel.findMany({ select: { id: true, name: true } }),
      prisma.district.findMany({ select: { id: true, nameEn: true } }),
    ]);
    const levelMap = new Map(levels.map((l) => [l.id, l.name]));
    const districtMap = new Map(districts.map((d) => [d.id, d.nameEn]));

    return {
      payments: {
        grossCollectedPaise: paidPurchasesAgg._sum.amountInPaise ?? 0,
        verifiedPurchasesCount: paidPurchasesAgg._count._all,
        tokensPurchased: paidPurchasesAgg._sum.tokensPurchased ?? 0,
        bonusTokensIssued: paidPurchasesAgg._sum.bonusTokens ?? 0,
        byStatus: purchaseCounts.reduce<Record<string, number>>((acc, row) => {
          acc[row.paymentStatus] = row._count._all;
          return acc;
        }, {}),
      },
      tokens: {
        outstandingAvailable: walletsAgg._sum.availableBalance ?? 0,
        currentlyReserved: walletsAgg._sum.reservedBalance ?? 0,
        lifetimePurchased: walletsAgg._sum.lifetimePurchased ?? 0,
        lifetimeConsumedOnPromotions: walletsAgg._sum.lifetimeSpent ?? 0,
      },
      promotions: {
        activeCampaigns: activeCampaignsCount,
        sponsoredImpressions: impressionsCount,
        sponsoredClicks: clicksCount,
        byLevel: revenueByLevel.map((row) => ({
          levelId: row.promotionLevelId,
          levelName: levelMap.get(row.promotionLevelId) ?? 'Unknown',
          campaignCount: row._count._all,
          tokensSpent: row._sum.totalSpentTokens ?? 0,
          tokensReserved: row._sum.totalReservedTokens ?? 0,
        })),
        byDistrict: revenueByDistrict.map((row) => ({
          districtId: row.targetDistrictId,
          districtName: districtMap.get(row.targetDistrictId) ?? 'Unknown',
          campaignCount: row._count._all,
          tokensSpent: row._sum.totalSpentTokens ?? 0,
          tokensReserved: row._sum.totalReservedTokens ?? 0,
        })),
      },
    };
  }
}
