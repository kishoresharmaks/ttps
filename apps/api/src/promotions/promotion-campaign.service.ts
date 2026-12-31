import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import {
  type AdminCampaignActionRequest,
  type AdminCampaignCompensationRequest,
  type CreatePromotionCampaignRequest,
  DEFAULT_ORGANIC_RANKING_WEIGHTS,
  DEFAULT_PROMOTION_DURATIONS,
} from '@ttps/shared';
import { Prisma, PrismaClient } from '../../generated/prisma/client';
import type { AuthenticatedUser } from '../auth/auth.types';
import { PrismaService } from '../prisma/prisma.service';
import { TokenWalletService } from './token-wallet.service';

const MS_PER_DAY = 24 * 60 * 60 * 1000;

@Injectable()
export class PromotionCampaignService {
  private readonly logger = new Logger(PromotionCampaignService.name);

  constructor(
    @Inject(PrismaService) private readonly prismaService: PrismaService,
    @Inject(TokenWalletService) private readonly walletService: TokenWalletService
  ) {}

  private requireDb(): PrismaClient {
    if (!this.prismaService.client) {
      throw new ServiceUnavailableException({
        code: 'DATABASE_UNAVAILABLE',
        message: 'Database connection is not configured',
      });
    }
    return this.prismaService.client;
  }

  async getConfig() {
    const prisma = this.requireDb();
    return prisma.promotionConfig.upsert({
      where: { id: 'default' },
      create: {
        id: 'default',
        enabled: true,
        maxSponsoredSlots: 2,
        allowedDurations: [...DEFAULT_PROMOTION_DURATIONS] as unknown as Prisma.InputJsonValue,
        maxDurationDays: 30,
        minQualityScore: 0,
        allowScheduledStart: true,
        organicWeights: DEFAULT_ORGANIC_RANKING_WEIGHTS as unknown as Prisma.InputJsonValue,
      },
      update: {},
    });
  }

  async listPromotionLevels(includeInactive = false) {
    const prisma = this.requireDb();
    return prisma.promotionLevel.findMany({
      where: includeInactive ? {} : { isActive: true },
      orderBy: [{ displayOrder: 'asc' }, { priority: 'asc' }],
      include: {
        rateOverrides: {
          where: { isActive: true },
          include: { district: { select: { id: true, nameEn: true, nameTa: true, code: true } } },
        },
      },
    });
  }

  async resolveDailyRate(
    tx: Prisma.TransactionClient | PrismaClient,
    promotionLevelId: string,
    districtId: string,
    atDate = new Date()
  ): Promise<{ dailyTokenRate: number; isOverride: boolean }> {
    const override = await tx.promotionRateOverride.findFirst({
      where: {
        promotionLevelId,
        districtId,
        isActive: true,
        effectiveFrom: { lte: atDate },
        OR: [{ effectiveUntil: null }, { effectiveUntil: { gte: atDate } }],
      },
      orderBy: { effectiveFrom: 'desc' },
    });

    if (override) {
      return { dailyTokenRate: override.dailyTokenRate, isOverride: true };
    }

    const level = await tx.promotionLevel.findUnique({ where: { id: promotionLevelId } });
    if (!level || !level.isActive) {
      throw new NotFoundException({
        code: 'PROMOTION_LEVEL_NOT_FOUND',
        message: 'Selected promotion level is unavailable',
      });
    }
    return { dailyTokenRate: level.dailyTokenRate, isOverride: false };
  }

  async createCampaign(farmerId: string, dto: CreatePromotionCampaignRequest) {
    const prisma = this.requireDb();

    if (dto.idempotencyKey) {
      const existing = await prisma.promotionCampaign.findUnique({
        where: { idempotencyKey: dto.idempotencyKey },
        include: { farm: true, promotionLevel: true, targetDistrict: true },
      });
      if (existing && existing.farmerId === farmerId) {
        return { campaign: existing, idempotentReplay: true };
      }
    }

    const config = await this.getConfig();
    if (!config.enabled) {
      throw new ConflictException({
        code: 'PROMOTIONS_DISABLED',
        message: 'Farm promotions are temporarily disabled by Admin',
      });
    }

    const allowedDurations = Array.isArray(config.allowedDurations)
      ? (config.allowedDurations as number[])
      : [...DEFAULT_PROMOTION_DURATIONS];
    if (
      dto.durationDays > config.maxDurationDays ||
      (allowedDurations.length > 0 && !allowedDurations.includes(dto.durationDays))
    ) {
      throw new BadRequestException({
        code: 'INVALID_DURATION',
        message: `Duration must be one of [${allowedDurations.join(', ')}] days (max ${config.maxDurationDays}).`,
      });
    }

    const [farm, district, level] = await Promise.all([
      prisma.farm.findUnique({
        where: { id: dto.farmId },
        select: {
          id: true,
          name: true,
          farmerUserId: true,
          status: true,
          district: { select: { state: true } },
        },
      }),
      prisma.district.findUnique({ where: { id: dto.targetDistrictId } }),
      prisma.promotionLevel.findUnique({ where: { id: dto.promotionLevelId } }),
    ]);

    if (!farm) throw new NotFoundException({ code: 'FARM_NOT_FOUND', message: 'Farm not found' });
    if (farm.farmerUserId !== farmerId) {
      throw new ForbiddenException({
        code: 'FARM_OWNERSHIP_REQUIRED',
        message: 'You can only promote farms that you own',
      });
    }
    if (farm.status !== 'PUBLISHED' || farm.district.state !== 'LIVE') {
      throw new ConflictException({
        code: 'FARM_NOT_ELIGIBLE_FOR_PROMOTION',
        message: 'Only Admin-approved and published farms in LIVE districts can be promoted',
      });
    }
    if (!district || district.state !== 'LIVE') {
      throw new BadRequestException({
        code: 'TARGET_DISTRICT_NOT_LIVE',
        message: 'Selected target district is not currently enabled for promotions',
      });
    }
    if (!level || !level.isActive) {
      throw new NotFoundException({
        code: 'PROMOTION_LEVEL_NOT_FOUND',
        message: 'Selected promotion level is inactive or not found',
      });
    }

    const now = new Date();
    const requestedStart = dto.startsAt ? new Date(dto.startsAt) : now;
    const isScheduledFuture =
      config.allowScheduledStart && requestedStart.getTime() > now.getTime() + 5 * 60_000;
    const startsAt = isScheduledFuture ? requestedStart : now;
    const endsAt = new Date(startsAt.getTime() + dto.durationDays * MS_PER_DAY);

    const created = await prisma.$transaction(async (tx) => {
      const { dailyTokenRate } = await this.resolveDailyRate(
        tx,
        dto.promotionLevelId,
        dto.targetDistrictId,
        startsAt
      );
      const totalCost = dailyTokenRate * dto.durationDays;

      const campaign = await tx.promotionCampaign.create({
        data: {
          farmerId,
          farmId: farm.id,
          promotionLevelId: level.id,
          targetDistrictId: district.id,
          durationDays: dto.durationDays,
          dailyTokenRate,
          totalReservedTokens: totalCost,
          totalSpentTokens: 0,
          remainingReservedTokens: totalCost,
          status: isScheduledFuture ? 'SCHEDULED' : 'ACTIVE',
          idempotencyKey: dto.idempotencyKey ?? null,
          startsAt,
          endsAt,
          activatedAt: isScheduledFuture ? null : now,
        },
      });

      await this.walletService.reserveTokensForCampaign(tx, {
        farmerId,
        campaignId: campaign.id,
        amount: totalCost,
        description: `Reserved ${totalCost} tokens for ${level.name} on ${farm.name} (${dto.durationDays} day${dto.durationDays === 1 ? '' : 's'} in ${district.nameEn})`,
      });

      // Immediate activation: settle Day 1 right away (PRD Section 7)
      let finalSpent = 0;
      let finalRemaining = totalCost;
      let finalStatus = campaign.status;

      if (!isScheduledFuture) {
        const day1End = new Date(startsAt.getTime() + MS_PER_DAY);
        await this.walletService.settleDailyCampaignSpend(tx, {
          farmerId,
          campaignId: campaign.id,
          periodIndex: 1,
          periodStart: startsAt,
          periodEnd: day1End,
          amount: dailyTokenRate,
          description: `Day 1 settlement — ${level.name} on ${farm.name}`,
        });
        finalSpent = dailyTokenRate;
        finalRemaining = totalCost - dailyTokenRate;
        if (finalRemaining <= 0 && dto.durationDays === 1) {
          finalStatus = 'ACTIVE'; // stays active until Day 1 period ends!
        }
      }

      const updated = await tx.promotionCampaign.update({
        where: { id: campaign.id },
        data: {
          totalSpentTokens: finalSpent,
          remainingReservedTokens: finalRemaining,
          status: finalStatus,
        },
        include: {
          farm: { select: { id: true, name: true, slug: true } },
          promotionLevel: true,
          targetDistrict: { select: { id: true, nameEn: true, nameTa: true } },
        },
      });

      await tx.auditLog.create({
        data: {
          actorUserId: farmerId,
          actorRole: 'FARMER',
          action: 'PROMOTION_CAMPAIGN_CREATED',
          targetType: 'PromotionCampaign',
          targetId: campaign.id,
          newState: {
            farmId: farm.id,
            level: level.code,
            districtId: district.id,
            dailyTokenRate,
            durationDays: dto.durationDays,
            totalCost,
            status: updated.status,
          },
        },
      });

      await tx.notification.create({
        data: {
          userId: farmerId,
          eventType: isScheduledFuture ? 'CAMPAIGN_SCHEDULED' : 'CAMPAIGN_LAUNCHED',
          title: `${level.name} ${isScheduledFuture ? 'scheduled' : 'launched'} — ${farm.name}`,
          body: `${totalCost} tokens reserved for ${dto.durationDays} day(s) in ${district.nameEn}.`,
          targetType: 'PromotionCampaign',
          targetId: campaign.id,
          actionUrl: `/farmer/promotions/${campaign.id}`,
        },
      });

      return updated;
    });

    return { campaign: created, idempotentReplay: false };
  }

  async listFarmerCampaigns(farmerId: string, status?: string) {
    const prisma = this.requireDb();
    return prisma.promotionCampaign.findMany({
      where: {
        farmerId,
        ...(status && status !== 'ALL' ? { status: status as never } : {}),
      },
      orderBy: { createdAt: 'desc' },
      include: {
        farm: {
          select: {
            id: true,
            name: true,
            slug: true,
            media: {
              where: { moderationStatus: 'APPROVED' },
              orderBy: [{ isCover: 'desc' }, { sortOrder: 'asc' }],
              take: 1,
              select: { url: true },
            },
          },
        },
        promotionLevel: { select: { id: true, code: true, name: true, priority: true } },
        targetDistrict: { select: { id: true, nameEn: true, nameTa: true } },
        _count: { select: { searchImpressions: true, farmClicks: true } },
      },
    });
  }

  async cancelCampaignByFarmer(farmerId: string, campaignId: string, reason?: string) {
    const prisma = this.requireDb();
    const campaign = await prisma.promotionCampaign.findUnique({ where: { id: campaignId } });
    if (!campaign) {
      throw new NotFoundException({ code: 'CAMPAIGN_NOT_FOUND', message: 'Campaign not found' });
    }
    if (campaign.farmerId !== farmerId) {
      throw new ForbiddenException({
        code: 'CAMPAIGN_OWNERSHIP_REQUIRED',
        message: 'You can only cancel your own campaigns',
      });
    }
    if (
      campaign.status === 'CANCELLED' ||
      campaign.status === 'COMPLETED'
    ) {
      throw new ConflictException({
        code: 'CAMPAIGN_ALREADY_CLOSED',
        message: `Campaign is already ${campaign.status}`,
      });
    }

    return prisma.$transaction(async (tx) => {
      const refund = await this.walletService.refundCampaignReservedTokens(tx, {
        farmerId,
        campaignId,
        amount: campaign.remainingReservedTokens,
        description: `Refund of ${campaign.remainingReservedTokens} unconsumed tokens on campaign cancellation`,
        actorUserId: farmerId,
      });

      const updated = await tx.promotionCampaign.update({
        where: { id: campaignId },
        data: {
          status: 'CANCELLED',
          remainingReservedTokens: 0,
          cancelledAt: new Date(),
          cancelReason: reason?.trim() || 'Cancelled by farmer',
        },
      });

      await tx.auditLog.create({
        data: {
          actorUserId: farmerId,
          actorRole: 'FARMER',
          action: 'PROMOTION_CAMPAIGN_CANCELLED',
          targetType: 'PromotionCampaign',
          targetId: campaignId,
          oldState: { status: campaign.status, remainingReservedTokens: campaign.remainingReservedTokens },
          newState: { status: 'CANCELLED', tokensRefunded: refund.refunded },
          reason: reason ?? null,
        },
      });

      await tx.notification.create({
        data: {
          userId: farmerId,
          eventType: 'CAMPAIGN_CANCELLED',
          title: 'Promotion campaign cancelled',
          body: `${refund.refunded} unconsumed reserved tokens have been returned to your wallet.`,
          targetType: 'PromotionCampaign',
          targetId: campaignId,
          actionUrl: `/farmer/promotions/${campaignId}`,
        },
      });

      return { campaign: updated, tokensRefunded: refund.refunded };
    });
  }

  @Cron(CronExpression.EVERY_10_MINUTES)
  async runScheduledSettlementJob() {
    try {
      await this.settleDueCampaigns();
    } catch (err) {
      this.logger.warn(`Promotion settlement cron skipped: ${(err as Error).message}`);
    }
  }

  async settleDueCampaigns(): Promise<{ activated: number; settled: number; completed: number }> {
    const prisma = this.prismaService.client;
    if (!prisma) return { activated: 0, settled: 0, completed: 0 };

    const now = new Date();
    let activated = 0;
    let settled = 0;
    let completed = 0;

    // 1. Activate due SCHEDULED campaigns
    const dueScheduled = await prisma.promotionCampaign.findMany({
      where: { status: 'SCHEDULED', startsAt: { lte: now } },
      take: 50,
    });
    for (const c of dueScheduled) {
      await prisma.$transaction(async (tx) => {
        const res = await this.walletService.settleDailyCampaignSpend(tx, {
          farmerId: c.farmerId,
          campaignId: c.id,
          periodIndex: 1,
          periodStart: c.startsAt,
          periodEnd: new Date(c.startsAt.getTime() + MS_PER_DAY),
          amount: c.dailyTokenRate,
          description: 'Scheduled campaign Day 1 settlement',
        });
        await tx.promotionCampaign.update({
          where: { id: c.id },
          data: {
            status: 'ACTIVE',
            activatedAt: now,
            ...(res.alreadySettled
              ? {}
              : {
                  totalSpentTokens: { increment: c.dailyTokenRate },
                  remainingReservedTokens: { decrement: c.dailyTokenRate },
                }),
          },
        });
        activated += 1;
      }).catch(() => {});
    }

    // 2. Settle elapsed 24h periods on ACTIVE campaigns
    const activeCampaigns = await prisma.promotionCampaign.findMany({
      where: { status: 'ACTIVE' },
      include: { _count: { select: { spends: true } } },
      take: 100,
    });

    for (const c of activeCampaigns) {
      const elapsedDays = Math.floor((now.getTime() - c.startsAt.getTime()) / MS_PER_DAY) + 1;
      const targetPeriod = Math.min(elapsedDays, c.durationDays);

      if (c._count.spends < targetPeriod && c.remainingReservedTokens >= c.dailyTokenRate) {
        const nextIdx = c._count.spends + 1;
        await prisma.$transaction(async (tx) => {
          const pStart = new Date(c.startsAt.getTime() + (nextIdx - 1) * MS_PER_DAY);
          const pEnd = new Date(pStart.getTime() + MS_PER_DAY);
          const res = await this.walletService.settleDailyCampaignSpend(tx, {
            farmerId: c.farmerId,
            campaignId: c.id,
            periodIndex: nextIdx,
            periodStart: pStart,
            periodEnd: pEnd,
            amount: c.dailyTokenRate,
            description: `Day ${nextIdx} campaign settlement`,
          });
          if (!res.alreadySettled) {
            await tx.promotionCampaign.update({
              where: { id: c.id },
              data: {
                totalSpentTokens: { increment: c.dailyTokenRate },
                remainingReservedTokens: { decrement: c.dailyTokenRate },
              },
            });
            settled += 1;
          }
        }).catch(() => {});
      }

      // 3. Complete campaigns past endsAt with all periods settled
      if (now >= c.endsAt && c.remainingReservedTokens <= 0) {
        await prisma.promotionCampaign.update({
          where: { id: c.id },
          data: { status: 'COMPLETED' },
        });
        await prisma.notification
          .create({
            data: {
              userId: c.farmerId,
              eventType: 'CAMPAIGN_COMPLETED',
              title: 'Promotion campaign completed',
              body: `Your ${c.durationDays}-day promotion campaign has completed. View analytics in Farm Promotions.`,
              targetType: 'PromotionCampaign',
              targetId: c.id,
              actionUrl: `/farmer/promotions/${c.id}`,
            },
          })
          .catch(() => {});
        completed += 1;
      }
    }

    return { activated, settled, completed };
  }

  async adminManageCampaign(
    actor: AuthenticatedUser,
    campaignId: string,
    dto: AdminCampaignActionRequest
  ) {
    const prisma = this.requireDb();
    const campaign = await prisma.promotionCampaign.findUnique({ where: { id: campaignId } });
    if (!campaign) {
      throw new NotFoundException({ code: 'CAMPAIGN_NOT_FOUND', message: 'Campaign not found' });
    }

    return prisma.$transaction(async (tx) => {
      if (dto.action === 'CANCEL') {
        const refund = await this.walletService.refundCampaignReservedTokens(tx, {
          farmerId: campaign.farmerId,
          campaignId,
          amount: campaign.remainingReservedTokens,
          description: `Admin cancelled campaign: ${dto.reason}`,
          actorUserId: actor.userId,
        });
        const updated = await tx.promotionCampaign.update({
          where: { id: campaignId },
          data: {
            status: 'CANCELLED',
            remainingReservedTokens: 0,
            cancelledAt: new Date(),
            cancelReason: dto.reason,
          },
        });
        await tx.auditLog.create({
          data: {
            actorUserId: actor.userId,
            actorRole: 'ADMIN',
            action: 'ADMIN_CAMPAIGN_CANCELLED',
            targetType: 'PromotionCampaign',
            targetId: campaignId,
            oldState: { status: campaign.status },
            newState: { status: 'CANCELLED', refunded: refund.refunded },
            reason: dto.reason,
          },
        });
        return updated;
      }

      const nextStatus =
        dto.action === 'PAUSE'
          ? 'PAUSED'
          : dto.action === 'SUSPEND'
            ? 'SUSPENDED'
            : 'ACTIVE';

      const updated = await tx.promotionCampaign.update({
        where: { id: campaignId },
        data: { status: nextStatus },
      });
      await tx.auditLog.create({
        data: {
          actorUserId: actor.userId,
          actorRole: 'ADMIN',
          action: `ADMIN_CAMPAIGN_${dto.action}`,
          targetType: 'PromotionCampaign',
          targetId: campaignId,
          oldState: { status: campaign.status },
          newState: { status: nextStatus },
          reason: dto.reason,
        },
      });
      await tx.notification.create({
        data: {
          userId: campaign.farmerId,
          eventType: `ADMIN_CAMPAIGN_${dto.action}`,
          title: `Promotion campaign ${dto.action.toLowerCase()}d by Admin`,
          body: `Reason: ${dto.reason}`,
          targetType: 'PromotionCampaign',
          targetId: campaignId,
          actionUrl: `/farmer/promotions/${campaignId}`,
        },
      });
      return updated;
    });
  }

  async adminCompensateCampaign(
    actor: AuthenticatedUser,
    campaignId: string,
    dto: AdminCampaignCompensationRequest
  ) {
    const prisma = this.requireDb();
    const campaign = await prisma.promotionCampaign.findUnique({ where: { id: campaignId } });
    if (!campaign) {
      throw new NotFoundException({ code: 'CAMPAIGN_NOT_FOUND', message: 'Campaign not found' });
    }

    const res = await this.walletService.adminAdjustBalance(actor, {
      farmerId: campaign.farmerId,
      direction: 'CREDIT',
      amount: dto.amount,
      reason: `Campaign compensation (${campaignId}): ${dto.reason}`,
      reference: `comp_${campaignId}_${Date.now()}`,
      isBonus: true,
    });
    await prisma.notification
      .create({
        data: {
          userId: campaign.farmerId,
          eventType: 'CAMPAIGN_COMPENSATED',
          title: `+${dto.amount} bonus tokens credited`,
          body: `Admin issued campaign compensation: ${dto.reason}`,
          targetType: 'PromotionCampaign',
          targetId: campaignId,
          actionUrl: '/farmer/tokens',
        },
      })
      .catch(() => {});
    return res;
  }
}
