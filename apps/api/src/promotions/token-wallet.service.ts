import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import type { AdminTokenAdjustmentRequest } from '@ttps/shared';
import { sqltag } from '@prisma/client/runtime/client';
import type { Prisma, PrismaClient } from '../../generated/prisma/client';
import type { AuthenticatedUser } from '../auth/auth.types';
import { PrismaService } from '../prisma/prisma.service';

export interface LockedWalletRow {
  id: string;
  farmer_id: string;
  available_balance: number;
  bonus_balance: number;
  reserved_balance: number;
  lifetime_purchased: number;
  lifetime_spent: number;
}

@Injectable()
export class TokenWalletService {
  constructor(@Inject(PrismaService) private readonly prismaService: PrismaService) {}

  requireDb(): PrismaClient {
    if (!this.prismaService.client) {
      throw new ServiceUnavailableException({
        code: 'DATABASE_UNAVAILABLE',
        message: 'Database connection is not configured',
      });
    }
    return this.prismaService.client;
  }

  async ensureAndLockWallet(
    tx: Prisma.TransactionClient,
    farmerId: string
  ): Promise<LockedWalletRow> {
    await tx.tokenWallet.upsert({
      where: { farmerId },
      create: { farmerId },
      update: {},
    });

    const rows = await tx.$queryRaw<LockedWalletRow[]>(sqltag`
      SELECT "id", "farmer_id", "available_balance", "bonus_balance", "reserved_balance",
             "lifetime_purchased", "lifetime_spent"
      FROM "token_wallets"
      WHERE "farmer_id" = ${farmerId}::uuid
      FOR UPDATE
    `);

    const wallet = rows[0];
    if (!wallet) {
      throw new ConflictException({
        code: 'WALLET_LOCK_FAILED',
        message: 'Could not acquire lock on farmer token wallet',
      });
    }
    return wallet;
  }

  async getWalletSummary(farmerId: string) {
    const prisma = this.requireDb();
    const wallet = await prisma.tokenWallet.upsert({
      where: { farmerId },
      create: { farmerId },
      update: {},
    });

    const [activeCampaignsCount, recentLedger] = await Promise.all([
      prisma.promotionCampaign.count({
        where: { farmerId, status: { in: ['ACTIVE', 'SCHEDULED'] } },
      }),
      prisma.tokenLedger.findMany({
        where: { walletId: wallet.id },
        orderBy: { createdAt: 'desc' },
        take: 15,
      }),
    ]);

    return {
      ...wallet,
      activeCampaignsCount,
      recentLedger,
    };
  }

  async getWalletTransactions(farmerId: string, limit = 50) {
    const prisma = this.requireDb();
    const wallet = await prisma.tokenWallet.upsert({
      where: { farmerId },
      create: { farmerId },
      update: {},
    });

    return prisma.tokenLedger.findMany({
      where: { walletId: wallet.id },
      orderBy: { createdAt: 'desc' },
      take: Math.min(Math.max(limit, 1), 200),
    });
  }

  async creditPurchaseTokens(
    tx: Prisma.TransactionClient,
    params: {
      farmerId: string;
      purchaseId: string;
      purchasedTokens: number;
      bonusTokens: number;
      description: string;
    }
  ) {
    const idempotencyKey = `purchase_credit:${params.purchaseId}`;
    const existingLedger = await tx.tokenLedger.findUnique({ where: { idempotencyKey } });
    if (existingLedger) {
      return { alreadyCredited: true as const, ledger: existingLedger };
    }

    const totalCredit = params.purchasedTokens + params.bonusTokens;
    if (totalCredit <= 0) {
      throw new BadRequestException({
        code: 'INVALID_CREDIT_AMOUNT',
        message: 'Credit token amount must be positive',
      });
    }

    const wallet = await this.ensureAndLockWallet(tx, params.farmerId);
    const nextAvailable = wallet.available_balance + totalCredit;
    const nextBonus = wallet.bonus_balance + params.bonusTokens;
    const nextLifetimePurchased = wallet.lifetime_purchased + params.purchasedTokens;

    await tx.tokenWallet.update({
      where: { id: wallet.id },
      data: {
        availableBalance: nextAvailable,
        bonusBalance: nextBonus,
        lifetimePurchased: nextLifetimePurchased,
      },
    });

    const ledger = await tx.tokenLedger.create({
      data: {
        walletId: wallet.id,
        transactionType: 'PURCHASE_CREDIT',
        direction: 'CREDIT',
        amount: totalCredit,
        availableBalanceAfter: nextAvailable,
        reservedBalanceAfter: wallet.reserved_balance,
        referenceType: 'TokenPurchase',
        referenceId: params.purchaseId,
        idempotencyKey,
        description: params.description,
        createdBy: params.farmerId,
      },
    });

    return { alreadyCredited: false as const, ledger };
  }

  async reserveTokensForCampaign(
    tx: Prisma.TransactionClient,
    params: {
      farmerId: string;
      campaignId: string;
      amount: number;
      description: string;
    }
  ) {
    const idempotencyKey = `campaign_reserve:${params.campaignId}`;
    const existing = await tx.tokenLedger.findUnique({ where: { idempotencyKey } });
    if (existing) return existing;

    const wallet = await this.ensureAndLockWallet(tx, params.farmerId);
    if (wallet.available_balance < params.amount) {
      throw new ConflictException({
        code: 'INSUFFICIENT_TOKEN_BALANCE',
        message: `Insufficient tokens. Required: ${params.amount}, Available: ${wallet.available_balance}. Please purchase more tokens.`,
        required: params.amount,
        available: wallet.available_balance,
      });
    }

    const nextAvailable = wallet.available_balance - params.amount;
    const nextReserved = wallet.reserved_balance + params.amount;

    await tx.tokenWallet.update({
      where: { id: wallet.id },
      data: {
        availableBalance: nextAvailable,
        reservedBalance: nextReserved,
      },
    });

    return tx.tokenLedger.create({
      data: {
        walletId: wallet.id,
        transactionType: 'CAMPAIGN_RESERVATION',
        direction: 'DEBIT',
        amount: params.amount,
        availableBalanceAfter: nextAvailable,
        reservedBalanceAfter: nextReserved,
        referenceType: 'PromotionCampaign',
        referenceId: params.campaignId,
        idempotencyKey,
        description: params.description,
        createdBy: params.farmerId,
      },
    });
  }

  async settleDailyCampaignSpend(
    tx: Prisma.TransactionClient,
    params: {
      farmerId: string;
      campaignId: string;
      periodIndex: number;
      periodStart: Date;
      periodEnd: Date;
      amount: number;
      description: string;
    }
  ) {
    const existingSpend = await tx.campaignSpend.findUnique({
      where: {
        campaignId_periodIndex: {
          campaignId: params.campaignId,
          periodIndex: params.periodIndex,
        },
      },
    });
    if (existingSpend) {
      return { alreadySettled: true as const, spend: existingSpend };
    }

    const wallet = await this.ensureAndLockWallet(tx, params.farmerId);
    const debitAmount = Math.min(params.amount, wallet.reserved_balance);
    if (debitAmount <= 0) {
      throw new ConflictException({
        code: 'NO_RESERVED_TOKENS_FOR_SETTLEMENT',
        message: 'No reserved tokens remain for daily settlement',
      });
    }

    const nextReserved = wallet.reserved_balance - debitAmount;
    const nextSpent = wallet.lifetime_spent + debitAmount;
    const idempotencyKey = `campaign_spend:${params.campaignId}:day:${params.periodIndex}`;

    await tx.tokenWallet.update({
      where: { id: wallet.id },
      data: {
        reservedBalance: nextReserved,
        lifetimeSpent: nextSpent,
      },
    });

    const ledger = await tx.tokenLedger.create({
      data: {
        walletId: wallet.id,
        transactionType: 'CAMPAIGN_DAILY_SETTLEMENT',
        direction: 'DEBIT',
        amount: debitAmount,
        availableBalanceAfter: wallet.available_balance,
        reservedBalanceAfter: nextReserved,
        referenceType: 'PromotionCampaign',
        referenceId: params.campaignId,
        idempotencyKey,
        description: params.description,
      },
    });

    const spend = await tx.campaignSpend.create({
      data: {
        campaignId: params.campaignId,
        walletId: wallet.id,
        ledgerEntryId: ledger.id,
        periodIndex: params.periodIndex,
        periodStart: params.periodStart,
        periodEnd: params.periodEnd,
        tokenAmount: debitAmount,
        status: 'SETTLED',
      },
    });

    return { alreadySettled: false as const, spend, ledger };
  }

  async refundCampaignReservedTokens(
    tx: Prisma.TransactionClient,
    params: {
      farmerId: string;
      campaignId: string;
      amount: number;
      description: string;
      actorUserId?: string;
    }
  ) {
    if (params.amount <= 0) {
      return { refunded: 0, ledger: null };
    }
    const idempotencyKey = `campaign_refund:${params.campaignId}`;
    const existing = await tx.tokenLedger.findUnique({ where: { idempotencyKey } });
    if (existing) {
      return { refunded: existing.amount, ledger: existing };
    }

    const wallet = await this.ensureAndLockWallet(tx, params.farmerId);
    const refundAmount = Math.min(params.amount, wallet.reserved_balance);
    if (refundAmount <= 0) {
      return { refunded: 0, ledger: null };
    }

    const nextAvailable = wallet.available_balance + refundAmount;
    const nextReserved = wallet.reserved_balance - refundAmount;

    await tx.tokenWallet.update({
      where: { id: wallet.id },
      data: {
        availableBalance: nextAvailable,
        reservedBalance: nextReserved,
      },
    });

    const ledger = await tx.tokenLedger.create({
      data: {
        walletId: wallet.id,
        transactionType: 'CAMPAIGN_REFUND',
        direction: 'CREDIT',
        amount: refundAmount,
        availableBalanceAfter: nextAvailable,
        reservedBalanceAfter: nextReserved,
        referenceType: 'PromotionCampaign',
        referenceId: params.campaignId,
        idempotencyKey,
        description: params.description,
        createdBy: params.actorUserId ?? null,
      },
    });

    return { refunded: refundAmount, ledger };
  }

  async adminAdjustBalance(
    actor: AuthenticatedUser,
    dto: AdminTokenAdjustmentRequest,
    ipAddress?: string | null
  ) {
    const prisma = this.requireDb();
    return prisma.$transaction(async (tx) => {
      const wallet = await this.ensureAndLockWallet(tx, dto.farmerId);
      const isCredit = dto.direction === 'CREDIT';

      if (!isCredit && wallet.available_balance < dto.amount) {
        throw new ConflictException({
          code: 'INSUFFICIENT_AVAILABLE_BALANCE',
          message: `Cannot debit ${dto.amount} tokens; farmer only has ${wallet.available_balance} available.`,
        });
      }

      const nextAvailable = isCredit
        ? wallet.available_balance + dto.amount
        : wallet.available_balance - dto.amount;
      const nextBonus =
        isCredit && dto.isBonus ? wallet.bonus_balance + dto.amount : wallet.bonus_balance;

      await tx.tokenWallet.update({
        where: { id: wallet.id },
        data: {
          availableBalance: nextAvailable,
          bonusBalance: nextBonus,
        },
      });

      const refId = dto.reference?.trim() || `adj_${Date.now()}`;
      const ledger = await tx.tokenLedger.create({
        data: {
          walletId: wallet.id,
          transactionType: isCredit ? 'ADMIN_CREDIT' : 'ADMIN_DEBIT',
          direction: dto.direction,
          amount: dto.amount,
          availableBalanceAfter: nextAvailable,
          reservedBalanceAfter: wallet.reserved_balance,
          referenceType: 'AdminAdjustment',
          referenceId: refId,
          idempotencyKey: `admin_adj:${refId}:${dto.farmerId}`,
          description: dto.reason,
          createdBy: actor.userId,
        },
      });

      await tx.auditLog.create({
        data: {
          actorUserId: actor.userId,
          actorRole: 'ADMIN',
          action: isCredit ? 'TOKEN_ADMIN_CREDIT' : 'TOKEN_ADMIN_DEBIT',
          targetType: 'TokenWallet',
          targetId: wallet.id,
          oldState: { availableBalance: wallet.available_balance },
          newState: { availableBalance: nextAvailable, amount: dto.amount, refId },
          reason: dto.reason,
          ipAddress: ipAddress ?? null,
        },
      });

      await tx.notification.create({
        data: {
          userId: dto.farmerId,
          eventType: isCredit ? 'TOKEN_ADMIN_CREDIT' : 'TOKEN_ADMIN_DEBIT',
          title: `${isCredit ? '+' : '-'}${dto.amount.toLocaleString('en-IN')} tokens ${isCredit ? 'credited' : 'debited'} by Admin`,
          body: dto.reason,
          targetType: 'TokenWallet',
          targetId: wallet.id,
          actionUrl: '/farmer/tokens',
        },
      });

      return { wallet: { ...wallet, available_balance: nextAvailable }, ledger };
    });
  }
}
