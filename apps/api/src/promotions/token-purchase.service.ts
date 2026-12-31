import crypto from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import type {
  CreateTokenPurchaseOrderRequest,
  VerifyTokenPurchaseRequest,
} from '@ttps/shared';
import { isSandboxPaymentsEnabled } from '../config/env';
import { PaymentGatewayRegistry } from '../marketplace/payment-gateway';
import { PrismaService } from '../prisma/prisma.service';
import { TokenWalletService } from './token-wallet.service';

@Injectable()
export class TokenPurchaseService {
  constructor(
    @Inject(PrismaService) private readonly prismaService: PrismaService,
    @Inject(PaymentGatewayRegistry) private readonly gateway: PaymentGatewayRegistry,
    @Inject(TokenWalletService) private readonly walletService: TokenWalletService
  ) {}

  private requireDb() {
    if (!this.prismaService.client) {
      throw new ServiceUnavailableException({
        code: 'DATABASE_UNAVAILABLE',
        message: 'Database connection is not configured',
      });
    }
    return this.prismaService.client;
  }

  async listActivePacks() {
    const prisma = this.requireDb();
    return prisma.tokenPack.findMany({
      where: { isActive: true },
      orderBy: [{ displayOrder: 'asc' }, { priceInPaise: 'asc' }],
    });
  }

  async createPurchaseOrder(farmerId: string, dto: CreateTokenPurchaseOrderRequest) {
    const prisma = this.requireDb();

    // Idempotent replay check
    if (dto.idempotencyKey) {
      const existing = await prisma.tokenPurchase.findUnique({
        where: { idempotencyKey: dto.idempotencyKey },
        include: { tokenPack: true },
      });
      if (existing && existing.farmerId === farmerId) {
        return {
          purchase: existing,
          checkout: {
            provider: existing.paymentProvider,
            orderId: existing.paymentOrderId,
            amountPaise: existing.amountInPaise,
            currency: existing.currency,
            keyId: process.env['RAZORPAY_KEY_ID'] ?? null,
          },
        };
      }
    }

    const pack = await prisma.tokenPack.findUnique({ where: { id: dto.tokenPackId } });
    if (!pack || !pack.isActive) {
      throw new NotFoundException({
        code: 'TOKEN_PACK_NOT_FOUND',
        message: 'Selected token package is unavailable',
      });
    }

    const provider =
      process.env['RAZORPAY_KEY_ID'] && process.env['RAZORPAY_KEY_SECRET']
        ? 'RAZORPAY'
        : isSandboxPaymentsEnabled()
          ? 'SANDBOX'
          : 'RAZORPAY';

    const receiptCode = `TTPS-TOK-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
    const order = await this.gateway.createOrder(provider, {
      bookingCode: receiptCode,
      amountPaise: pack.priceInPaise,
      currency: pack.currency,
    });

    const purchase = await prisma.tokenPurchase.create({
      data: {
        farmerId,
        tokenPackId: pack.id,
        paymentProvider: provider,
        paymentOrderId: order.providerOrderId,
        idempotencyKey: dto.idempotencyKey ?? null,
        amountInPaise: pack.priceInPaise,
        currency: pack.currency,
        tokensPurchased: pack.tokenQuantity,
        bonusTokens: pack.bonusTokens,
        paymentStatus: 'CREATED',
        verificationStatus: 'PENDING',
      },
      include: { tokenPack: true },
    });

    return {
      purchase,
      checkout: {
        provider,
        orderId: order.providerOrderId,
        amountPaise: pack.priceInPaise,
        currency: pack.currency,
        keyId: provider === 'RAZORPAY' ? process.env['RAZORPAY_KEY_ID'] ?? null : null,
        ...order.checkoutPayload,
      },
    };
  }

  private verifyRazorpayCheckoutSignature(
    orderId: string,
    paymentId: string,
    signature: string
  ): boolean {
    const keySecret = process.env['RAZORPAY_KEY_SECRET'];
    if (!keySecret) return false;
    const expected = crypto
      .createHmac('sha256', keySecret)
      .update(`${orderId}|${paymentId}`)
      .digest('hex');
    const a = Buffer.from(expected, 'utf8');
    const b = Buffer.from(signature, 'utf8');
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  }

  async verifyPurchase(farmerId: string, dto: VerifyTokenPurchaseRequest) {
    const prisma = this.requireDb();
    const purchase = await prisma.tokenPurchase.findUnique({
      where: { id: dto.purchaseId },
      include: { tokenPack: true },
    });
    if (!purchase) {
      throw new NotFoundException({ code: 'TOKEN_PURCHASE_NOT_FOUND', message: 'Purchase not found' });
    }
    if (purchase.farmerId !== farmerId) {
      throw new ForbiddenException({
        code: 'PURCHASE_OWNERSHIP_REQUIRED',
        message: 'You can only verify your own token purchases',
      });
    }
    if (purchase.paymentOrderId !== dto.razorpayOrderId) {
      throw new BadRequestException({
        code: 'ORDER_ID_MISMATCH',
        message: 'Payment order ID does not match purchase record',
      });
    }

    if (purchase.paymentStatus === 'PAID' && purchase.verificationStatus === 'VERIFIED') {
      const wallet = await this.walletService.getWalletSummary(farmerId);
      return { purchase, wallet, alreadyVerified: true };
    }

    if (purchase.paymentProvider === 'RAZORPAY') {
      const sigOk = this.verifyRazorpayCheckoutSignature(
        dto.razorpayOrderId,
        dto.razorpayPaymentId,
        dto.razorpaySignature
      );
      if (!sigOk) {
        await prisma.tokenPurchase.update({
          where: { id: purchase.id },
          data: {
            paymentStatus: 'FAILED',
            verificationStatus: 'REJECTED',
            failureReason: 'Invalid Razorpay payment signature',
          },
        });
        throw new BadRequestException({
          code: 'INVALID_PAYMENT_SIGNATURE',
          message: 'Razorpay signature verification failed',
        });
      }

      // Cross-check authoritative payment record with Razorpay servers when available
      const fetched = await this.gateway
        .fetchRazorpayPayment(dto.razorpayPaymentId)
        .catch(() => null);
      if (fetched) {
        if (
          fetched.order_id !== purchase.paymentOrderId ||
          fetched.amount !== purchase.amountInPaise
        ) {
          throw new ConflictException({
            code: 'PAYMENT_AMOUNT_OR_ORDER_MISMATCH',
            message: 'Verified payment amount does not match token package price',
          });
        }
      }
    }

    const result = await prisma.$transaction(async (tx) => {
      const updatedPurchase = await tx.tokenPurchase.update({
        where: { id: purchase.id },
        data: {
          paymentReference: dto.razorpayPaymentId,
          paymentStatus: 'PAID',
          verificationStatus: 'VERIFIED',
          paidAt: new Date(),
        },
        include: { tokenPack: true },
      });

      const credited = await this.walletService.creditPurchaseTokens(tx, {
        farmerId: purchase.farmerId,
        purchaseId: purchase.id,
        purchasedTokens: purchase.tokensPurchased,
        bonusTokens: purchase.bonusTokens,
        description: `Purchased ${purchase.tokenPack.name} (${purchase.tokensPurchased}${
          purchase.bonusTokens > 0 ? ` + ${purchase.bonusTokens} bonus` : ''
        } tokens)`,
      });

      await tx.notification.create({
        data: {
          userId: purchase.farmerId,
          eventType: 'TOKENS_CREDITED',
          title: 'Tokens added to your wallet!',
          body: `${purchase.tokensPurchased + purchase.bonusTokens} non-expiring tokens from ${purchase.tokenPack.name} are now available.`,
          targetType: 'TokenPurchase',
          targetId: purchase.id,
          actionUrl: '/farmer/tokens',
        },
      });

      await tx.auditLog.create({
        data: {
          actorUserId: farmerId,
          actorRole: 'FARMER',
          action: 'TOKEN_PURCHASE_VERIFIED',
          targetType: 'TokenPurchase',
          targetId: purchase.id,
          newState: {
            paymentReference: dto.razorpayPaymentId,
            tokensCredited: purchase.tokensPurchased + purchase.bonusTokens,
            alreadyCredited: credited.alreadyCredited,
          },
        },
      });

      return updatedPurchase;
    });

    const wallet = await this.walletService.getWalletSummary(farmerId);
    return { purchase: result, wallet, alreadyVerified: false };
  }

  async handleRazorpayWebhook(rawBody: string, signature: string | undefined) {
    if (!signature || !this.gateway.verifyWebhookSignature('RAZORPAY', rawBody, signature)) {
      throw new BadRequestException({
        code: signature ? 'INVALID_WEBHOOK_SIGNATURE' : 'MISSING_WEBHOOK_SIGNATURE',
        message: signature ? 'Invalid webhook signature' : 'Missing signature header',
      });
    }

    const event = JSON.parse(rawBody) as {
      event?: string;
      payload?: {
        payment?: {
          entity?: {
            id?: string;
            order_id?: string;
            amount?: number;
            error_description?: string;
          };
        };
        refund?: {
          entity?: {
            id?: string;
            payment_id?: string;
            amount?: number;
          };
        };
      };
    };

    const prisma = this.requireDb();

    // Handle payment reversal / refund webhooks (PRD Section 19 invariant #9)
    if (event.event === 'refund.processed') {
      const refundEntity = event.payload?.refund?.entity;
      if (!refundEntity?.payment_id) {
        return { ok: true, ignored: true };
      }
      const purchase = await prisma.tokenPurchase.findFirst({
        where: { paymentReference: refundEntity.payment_id },
        include: { tokenPack: true },
      });
      if (!purchase) {
        return { ok: true, ignored: true, reason: 'NOT_A_TOKEN_PURCHASE' };
      }
      const refundId = refundEntity.id ?? `rfnd_${Date.now()}`;
      await prisma.$transaction(async (tx) => {
        const idempotencyKey = `payment_reversal:${purchase.id}:${refundId}`;
        const existing = await tx.tokenLedger.findUnique({ where: { idempotencyKey } });
        if (existing) return;

        const wallet = await this.walletService.ensureAndLockWallet(tx, purchase.farmerId);
        const totalTokens = purchase.tokensPurchased + purchase.bonusTokens;
        const deductAmount = Math.min(totalTokens, wallet.available_balance);
        const nextAvailable = wallet.available_balance - deductAmount;

        await tx.tokenWallet.update({
          where: { id: wallet.id },
          data: { availableBalance: nextAvailable },
        });
        await tx.tokenPurchase.update({
          where: { id: purchase.id },
          data: { paymentStatus: 'REVERSED' },
        });
        await tx.tokenLedger.create({
          data: {
            walletId: wallet.id,
            transactionType: 'PAYMENT_REVERSAL',
            direction: 'DEBIT',
            amount: deductAmount,
            availableBalanceAfter: nextAvailable,
            reservedBalanceAfter: wallet.reserved_balance,
            referenceType: 'TokenPurchase',
            referenceId: purchase.id,
            idempotencyKey,
            description: `Payment reversal (${refundId}) for ${purchase.tokenPack.name}${deductAmount < totalTokens ? ` (shortfall: ${totalTokens - deductAmount} tokens already reserved/spent)` : ''}`,
          },
        });
        await tx.auditLog.create({
          data: {
            actorRole: 'SYSTEM',
            action: 'TOKEN_PAYMENT_REVERSED',
            targetType: 'TokenPurchase',
            targetId: purchase.id,
            newState: {
              refundId,
              paymentId: refundEntity.payment_id,
              tokensDeducted: deductAmount,
              originalTokens: totalTokens,
              shortfall: Math.max(0, totalTokens - deductAmount),
            },
          },
        });
      });
      return { ok: true, handled: 'refund.processed' };
    }

    const paymentEntity = event.payload?.payment?.entity;
    if (!paymentEntity?.order_id) {
      return { ok: true, ignored: true };
    }

    const purchase = await prisma.tokenPurchase.findUnique({
      where: { paymentOrderId: paymentEntity.order_id },
      include: { tokenPack: true },
    });
    if (!purchase) {
      return { ok: true, ignored: true, reason: 'NOT_A_TOKEN_PURCHASE' };
    }

    if (event.event === 'payment.captured') {
      await prisma.$transaction(async (tx) => {
        await tx.tokenPurchase.update({
          where: { id: purchase.id },
          data: {
            paymentReference: paymentEntity.id ?? purchase.paymentReference,
            paymentStatus: 'PAID',
            verificationStatus: 'VERIFIED',
            paidAt: purchase.paidAt ?? new Date(),
          },
        });
        await this.walletService.creditPurchaseTokens(tx, {
          farmerId: purchase.farmerId,
          purchaseId: purchase.id,
          purchasedTokens: purchase.tokensPurchased,
          bonusTokens: purchase.bonusTokens,
          description: `Webhook verified: ${purchase.tokenPack.name}`,
        });
      });
      return { ok: true, handled: 'payment.captured' };
    }

    if (event.event === 'payment.failed') {
      await prisma.tokenPurchase.update({
        where: { id: purchase.id },
        data: {
          paymentStatus: 'FAILED',
          verificationStatus: 'REJECTED',
          failureReason: paymentEntity.error_description ?? 'Payment failed at gateway',
        },
      });
      return { ok: true, handled: 'payment.failed' };
    }

    return { ok: true, ignored: true };
  }
}
