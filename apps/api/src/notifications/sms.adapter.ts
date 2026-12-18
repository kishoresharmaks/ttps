import { Inject, Injectable, Optional, ServiceUnavailableException } from '@nestjs/common';
import { SupportedLocale } from '@ttps/shared';
import { loadApiEnv } from '../config/env';
import { PrismaService } from '../prisma/prisma.service';

export interface SmsOtpMessage {
  toE164: string;
  message: string;
  locale: SupportedLocale;
}

export interface SmsSendResult {
  accepted: boolean;
  provider: 'webhook' | 'fake';
  messageId?: string;
}

export interface SmsProviderAdapter {
  readonly providerName: 'webhook' | 'fake' | 'disabled';
  isConfigured(): boolean;
  sendOtp(input: SmsOtpMessage): Promise<SmsSendResult>;
}

export const SMS_PROVIDER_ADAPTER = Symbol('SMS_PROVIDER_ADAPTER');

export function maskPhoneNumber(e164: string): string {
  const trimmed = e164.trim();
  if (trimmed.length <= 4) return '****';
  return `${trimmed.slice(0, 3)}***${trimmed.slice(-4)}`;
}

export class WebhookSmsAdapter implements SmsProviderAdapter {
  readonly providerName = 'webhook' as const;

  constructor(
    private readonly config: {
      gatewayUrl: string;
      apiKey: string;
      senderId: string;
    }
  ) {}

  isConfigured(): boolean {
    return Boolean(this.config.gatewayUrl && this.config.apiKey);
  }

  async sendOtp(input: SmsOtpMessage): Promise<SmsSendResult> {
    let response: Response;
    try {
      response = await fetch(this.config.gatewayUrl, {
        method: 'POST',
        signal: AbortSignal.timeout(10_000),
        headers: {
          Authorization: `Bearer ${this.config.apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          to: input.toE164,
          senderId: this.config.senderId,
          message: input.message,
          locale: input.locale,
        }),
      });
    } catch {
      throw new ServiceUnavailableException({
        code: 'SMS_DELIVERY_FAILED',
        message: 'Unable to reach SMS gateway provider',
      });
    }

    if (!response.ok) {
      throw new ServiceUnavailableException({
        code: 'SMS_DELIVERY_FAILED',
        message: `SMS gateway returned HTTP ${response.status}`,
      });
    }

    const body = (await response.json().catch(() => null)) as { messageId?: string } | null;
    return {
      accepted: true,
      provider: 'webhook',
      messageId: body?.messageId,
    };
  }
}

export class FakeSmsAdapter implements SmsProviderAdapter {
  readonly providerName = 'fake' as const;
  readonly sentMessages: Array<{
    maskedPhone: string;
    toE164: string;
    message: string;
    locale: SupportedLocale;
    messageId: string;
    sentAt: string;
  }> = [];
  private failNext = false;

  isConfigured(): boolean {
    return true;
  }

  setFailNext(shouldFail: boolean): void {
    this.failNext = shouldFail;
  }

  clear(): void {
    this.sentMessages.length = 0;
    this.failNext = false;
  }

  async sendOtp(input: SmsOtpMessage): Promise<SmsSendResult> {
    if (this.failNext) {
      this.failNext = false;
      throw new ServiceUnavailableException({
        code: 'SMS_DELIVERY_FAILED',
        message: 'Simulated SMS delivery failure',
      });
    }
    const messageId = `fake_sms_${this.sentMessages.length + 1}`;
    this.sentMessages.push({
      maskedPhone: maskPhoneNumber(input.toE164),
      toE164: input.toE164,
      message: input.message,
      locale: input.locale,
      messageId,
      sentAt: new Date().toISOString(),
    });
    return { accepted: true, provider: 'fake', messageId };
  }
}

export class DisabledSmsAdapter implements SmsProviderAdapter {
  readonly providerName = 'disabled' as const;

  isConfigured(): boolean {
    return false;
  }

  async sendOtp(): Promise<SmsSendResult> {
    throw new ServiceUnavailableException({
      code: 'SMS_NOT_CONFIGURED',
      message: 'SMS delivery is not configured. OTP verification is currently unavailable.',
    });
  }
}

@Injectable()
export class SmsService {
  private readonly overrideAdapter: SmsProviderAdapter | null;
  readonly fakeAdapter = new FakeSmsAdapter();

  constructor(
    @Optional()
    @Inject(SMS_PROVIDER_ADAPTER)
    overrideAdapter?: SmsProviderAdapter,
    @Optional() @Inject(PrismaService) private readonly prismaService?: PrismaService
  ) {
    this.overrideAdapter = overrideAdapter ?? null;
  }

  private resolveAdapter(): SmsProviderAdapter {
    if (this.overrideAdapter) {
      return this.overrideAdapter;
    }
    const env = loadApiEnv();
    if (env.resolvedSmsProvider === 'webhook' && env.SMS_GATEWAY_URL && env.SMS_GATEWAY_API_KEY) {
      return new WebhookSmsAdapter({
        gatewayUrl: env.SMS_GATEWAY_URL,
        apiKey: env.SMS_GATEWAY_API_KEY,
        senderId: env.SMS_GATEWAY_SENDER_ID,
      });
    }
    if (env.resolvedSmsProvider === 'fake') {
      return this.fakeAdapter;
    }
    return new DisabledSmsAdapter();
  }

  isConfigured(): boolean {
    return this.resolveAdapter().isConfigured();
  }

  getProviderMode(): 'webhook' | 'fake' | 'disabled' {
    return this.resolveAdapter().providerName;
  }

  async getDiagnostics() {
    const adapter = this.resolveAdapter();
    const config = this.prismaService?.client
      ? await this.prismaService.client.platformCommercialConfig.findUnique({ where: { id: 'default' }, select: { smsOtpEnabled: true } })
      : null;
    const adminEnabled = config?.smsOtpEnabled ?? false;
    return { provider: adapter.providerName, configured: adapter.isConfigured(), adminEnabled, effectiveEnabled: adminEnabled && adapter.isConfigured() && (adapter.providerName === 'webhook' || process.env['NODE_ENV'] === 'test') };
  }

  async sendVerificationOtp(input: {
    toE164: string;
    otp: string;
    locale: SupportedLocale;
  }): Promise<SmsSendResult> {
    const diagnostics = await this.getDiagnostics();
    if (!diagnostics.adminEnabled) {
      throw new ServiceUnavailableException({ code: 'SMS_DISABLED_BY_ADMIN', message: 'SMS OTP is disabled by an administrator' });
    }
    const adapter = this.resolveAdapter();
    if (!adapter.isConfigured() || (adapter.providerName !== 'webhook' && process.env['NODE_ENV'] !== 'test')) {
      throw new ServiceUnavailableException({
        code: 'SMS_NOT_CONFIGURED',
        message: 'SMS delivery is not configured. Phone OTP verification is unavailable.',
      });
    }
    const message =
      input.locale === 'ta'
        ? `TTPS சரிபார்ப்பு குறியீடு: ${input.otp}. 10 நிமிடங்களுக்கு மட்டுமே செல்லுபடியாகும்.`
        : `TTPS verification code: ${input.otp}. Valid for 10 minutes. Do not share.`;

    return adapter.sendOtp({
      toE164: input.toE164,
      message,
      locale: input.locale,
    });
  }
}
