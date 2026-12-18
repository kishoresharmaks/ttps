import crypto from 'node:crypto';
import {
  ForbiddenException,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import { PaymentProvider } from '@ttps/shared';
import { isSandboxPaymentsEnabled } from '../config/env';

export interface CreateGatewayOrderInput {
  bookingCode: string;
  amountPaise: number;
  currency: string;
}

export interface GatewayOrderResult {
  providerOrderId: string;
  checkoutPayload: Record<string, unknown>;
}

export interface RazorpayFetchedPayment {
  id: string;
  order_id: string;
  amount: number;
  currency: string;
  status: string;
}

export interface GatewayRefundResult {
  providerRefundId: string;
  status: 'pending' | 'processed' | 'failed';
  raw: Record<string, unknown>;
}

@Injectable()
export class PaymentGatewayRegistry {
  private getRazorpayCredentials(): { keyId: string; keySecret: string; authHeader: string } {
    const keyId = process.env['RAZORPAY_KEY_ID'];
    const keySecret = process.env['RAZORPAY_KEY_SECRET'];
    if (!keyId || !keySecret) {
      throw new ServiceUnavailableException({
        code: 'RAZORPAY_NOT_CONFIGURED',
        message: 'RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET must be configured for Razorpay',
      });
    }
    return {
      keyId,
      keySecret,
      authHeader: `Basic ${Buffer.from(`${keyId}:${keySecret}`).toString('base64')}`,
    };
  }

  getWebhookSecret(provider: PaymentProvider): string {
    if (provider === 'SANDBOX') {
      return process.env['SANDBOX_PAYMENT_WEBHOOK_SECRET'] ?? 'ttps_sandbox_webhook_secret_dev';
    }
    if (provider === 'OFFLINE') {
      throw new ForbiddenException({
        code: 'OFFLINE_WEBHOOK_UNSUPPORTED',
        message: 'Offline settlements do not use external webhooks',
      });
    }
    const secret = process.env['RAZORPAY_WEBHOOK_SECRET'];
    if (!secret) {
      throw new ServiceUnavailableException({
        code: 'RAZORPAY_WEBHOOK_NOT_CONFIGURED',
        message: 'RAZORPAY_WEBHOOK_SECRET is not configured',
      });
    }
    return secret;
  }

  async createOrder(provider: PaymentProvider, input: CreateGatewayOrderInput): Promise<GatewayOrderResult> {
    if (provider === 'SANDBOX') {
      if (!isSandboxPaymentsEnabled()) {
        throw new ForbiddenException({
          code: 'SANDBOX_PAYMENTS_DISABLED',
          message: 'Sandbox payments are disabled in this environment',
        });
      }
      const providerOrderId = `order_sbx_${crypto.randomBytes(6).toString('hex')}`;
      return {
        providerOrderId,
        checkoutPayload: {
          mode: 'SANDBOX',
          orderId: providerOrderId,
          amountPaise: input.amountPaise,
          currency: input.currency,
        },
      };
    }

    if (provider === 'OFFLINE') {
      const providerOrderId = `order_off_${crypto.randomBytes(6).toString('hex')}`;
      return {
        providerOrderId,
        checkoutPayload: {
          mode: 'OFFLINE',
          orderId: providerOrderId,
          amountPaise: input.amountPaise,
          currency: input.currency,
          settlementState: 'PENDING_VERIFICATION',
        },
      };
    }

    const { keyId, authHeader } = this.getRazorpayCredentials();
    let response: Response;
    try {
      response = await fetch('https://api.razorpay.com/v1/orders', {
        method: 'POST',
        signal: AbortSignal.timeout(10_000),
        headers: {
          Authorization: authHeader,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          amount: input.amountPaise,
          currency: input.currency,
          receipt: input.bookingCode,
          payment_capture: 1,
        }),
      });
    } catch {
      throw new ServiceUnavailableException({
        code: 'RAZORPAY_ORDER_FAILED',
        message: 'Unable to reach Razorpay Orders API',
      });
    }

    if (!response.ok) {
      throw new ServiceUnavailableException({
        code: 'RAZORPAY_ORDER_FAILED',
        message: `Razorpay order creation returned HTTP ${response.status}`,
      });
    }

    const data = (await response.json()) as { id: string; amount: number; currency: string };
    return {
      providerOrderId: data.id,
      checkoutPayload: {
        mode: 'RAZORPAY',
        keyId,
        orderId: data.id,
        amountPaise: data.amount,
        currency: data.currency,
        bookingCode: input.bookingCode,
      },
    };
  }

  verifyRazorpayCheckoutSignature(input: {
    razorpayOrderId: string;
    razorpayPaymentId: string;
    razorpaySignature: string;
  }): boolean {
    const { keySecret } = this.getRazorpayCredentials();
    const expected = crypto
      .createHmac('sha256', keySecret)
      .update(`${input.razorpayOrderId}|${input.razorpayPaymentId}`)
      .digest('hex');
    const a = Buffer.from(expected, 'utf8');
    const b = Buffer.from(input.razorpaySignature.trim(), 'utf8');
    if (a.length !== b.length) return false;
    return crypto.timingSafeEqual(a, b);
  }

  async fetchRazorpayPayment(paymentId: string): Promise<RazorpayFetchedPayment> {
    const { authHeader } = this.getRazorpayCredentials();
    let response: Response;
    try {
      response = await fetch(`https://api.razorpay.com/v1/payments/${encodeURIComponent(paymentId)}`, {
        method: 'GET',
        signal: AbortSignal.timeout(10_000),
        headers: { Authorization: authHeader },
      });
    } catch {
      throw new ServiceUnavailableException({
        code: 'RAZORPAY_PAYMENT_LOOKUP_FAILED',
        message: 'Unable to reach Razorpay Payments API',
      });
    }
    if (!response.ok) {
      throw new ServiceUnavailableException({
        code: 'RAZORPAY_PAYMENT_LOOKUP_FAILED',
        message: `Razorpay payment verification returned HTTP ${response.status}`,
      });
    }
    return (await response.json()) as RazorpayFetchedPayment;
  }

  async createSandboxRefund(input: {
    providerPaymentId: string;
    amountPaise: number;
    refundId: string;
  }): Promise<GatewayRefundResult> {
    if (!isSandboxPaymentsEnabled()) {
      throw new ForbiddenException({
        code: 'SANDBOX_PAYMENTS_DISABLED',
        message: 'Sandbox refunds are disabled in this environment',
      });
    }
    const providerRefundId = `rfnd_sbx_${crypto.randomBytes(6).toString('hex')}`;
    return {
      providerRefundId,
      status: 'processed',
      raw: {
        mode: 'SANDBOX',
        id: providerRefundId,
        payment_id: input.providerPaymentId,
        amount: input.amountPaise,
        refundId: input.refundId,
      },
    };
  }

  async createRazorpayRefund(input: {
    providerPaymentId: string;
    amountPaise: number;
    refundId: string;
    reason: string;
  }): Promise<GatewayRefundResult> {
    const { authHeader } = this.getRazorpayCredentials();
    let response: Response;
    try {
      response = await fetch(
        `https://api.razorpay.com/v1/payments/${encodeURIComponent(input.providerPaymentId)}/refund`,
        {
          method: 'POST',
          signal: AbortSignal.timeout(10_000),
          headers: {
            Authorization: authHeader,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            amount: input.amountPaise,
            notes: {
              refundId: input.refundId,
              reason: input.reason.slice(0, 200),
            },
          }),
        }
      );
    } catch {
      throw new ServiceUnavailableException({
        code: 'RAZORPAY_REFUND_FAILED',
        message: 'Unable to reach Razorpay Refunds API',
      });
    }

    const raw = (await response.json().catch(() => ({}))) as {
      id?: string;
      status?: string;
      error?: { description?: string };
    };
    if (!response.ok || !raw.id) {
      throw new ServiceUnavailableException({
        code: 'RAZORPAY_REFUND_FAILED',
        message:
          raw.error?.description ||
          `Razorpay refund API returned HTTP ${response.status}`,
      });
    }

    const mappedStatus: GatewayRefundResult['status'] =
      raw.status === 'processed' ? 'processed' : raw.status === 'failed' ? 'failed' : 'pending';

    return {
      providerRefundId: raw.id,
      status: mappedStatus,
      raw: raw as Record<string, unknown>,
    };
  }

  async fetchRazorpayRefund(providerRefundId: string): Promise<GatewayRefundResult> {
    const { authHeader } = this.getRazorpayCredentials();
    let response: Response;
    try {
      response = await fetch(
        `https://api.razorpay.com/v1/refunds/${encodeURIComponent(providerRefundId)}`,
        {
          method: 'GET',
          signal: AbortSignal.timeout(10_000),
          headers: { Authorization: authHeader },
        }
      );
    } catch {
      throw new ServiceUnavailableException({
        code: 'RAZORPAY_REFUND_LOOKUP_FAILED',
        message: 'Unable to reach Razorpay Refund status API',
      });
    }

    const raw = (await response.json().catch(() => ({}))) as {
      id?: string;
      status?: string;
      error?: { description?: string };
    };
    if (!response.ok) {
      throw new ServiceUnavailableException({
        code: 'RAZORPAY_REFUND_LOOKUP_FAILED',
        message: raw.error?.description || `Razorpay refund lookup returned HTTP ${response.status}`,
      });
    }

    const mappedStatus: GatewayRefundResult['status'] =
      raw.status === 'processed' ? 'processed' : raw.status === 'failed' ? 'failed' : 'pending';

    return {
      providerRefundId: raw.id ?? providerRefundId,
      status: mappedStatus,
      raw: raw as Record<string, unknown>,
    };
  }

  signWebhookPayload(provider: PaymentProvider, rawBody: string): string {
    return crypto
      .createHmac('sha256', this.getWebhookSecret(provider))
      .update(rawBody)
      .digest('hex');
  }

  verifyWebhookSignature(provider: PaymentProvider, rawBody: string, signature: string): boolean {
    if (!signature) return false;
    const expected = this.signWebhookPayload(provider, rawBody);
    const a = Buffer.from(expected, 'utf8');
    const b = Buffer.from(signature.trim(), 'utf8');
    if (a.length !== b.length) return false;
    return crypto.timingSafeEqual(a, b);
  }
}
