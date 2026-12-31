import { Inject, Injectable, Optional, ServiceUnavailableException } from '@nestjs/common';
import { SupportedLocale } from '@ttps/shared';
import { loadApiEnv } from '../config/env';

export interface TransactionalEmailPayload {
  toEmail: string;
  toName?: string | null;
  subject: string;
  htmlContent: string;
  textContent: string;
  category: 'VERIFY_EMAIL' | 'RESET_PASSWORD' | 'WORKFLOW_NOTIFICATION';
}

export interface EmailSendResult {
  accepted: boolean;
  provider: 'brevo' | 'fake';
  messageId?: string;
}

export interface EmailProviderAdapter {
  readonly providerName: 'brevo' | 'fake' | 'disabled';
  isConfigured(): boolean;
  sendTransactionalEmail(payload: TransactionalEmailPayload): Promise<EmailSendResult>;
}

export const EMAIL_PROVIDER_ADAPTER = Symbol('EMAIL_PROVIDER_ADAPTER');

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

export class BrevoEmailAdapter implements EmailProviderAdapter {
  readonly providerName = 'brevo' as const;

  constructor(
    private readonly config: {
      apiKey: string;
      apiBaseUrl: string;
      senderEmail: string;
      senderName: string;
    }
  ) {}

  isConfigured(): boolean {
    return Boolean(this.config.apiKey && this.config.senderEmail);
  }

  async sendTransactionalEmail(payload: TransactionalEmailPayload): Promise<EmailSendResult> {
    const endpoint = `${this.config.apiBaseUrl.replace(/\/+$/, '')}/smtp/email`;
    let response: Response;
    try {
      response = await fetch(endpoint, {
        method: 'POST',
        signal: AbortSignal.timeout(10_000),
        headers: {
          accept: 'application/json',
          'content-type': 'application/json',
          'api-key': this.config.apiKey,
        },
        body: JSON.stringify({
          sender: {
            name: this.config.senderName,
            email: this.config.senderEmail,
          },
          to: [
            {
              email: payload.toEmail,
              ...(payload.toName ? { name: payload.toName } : {}),
            },
          ],
          subject: payload.subject,
          htmlContent: payload.htmlContent,
          textContent: payload.textContent,
        }),
      });
    } catch {
      throw new ServiceUnavailableException({
        code: 'EMAIL_DELIVERY_FAILED',
        message: 'Unable to reach Brevo transactional email service',
      });
    }

    if (!response.ok) {
      throw new ServiceUnavailableException({
        code: 'EMAIL_DELIVERY_FAILED',
        message: `Transactional email delivery failed with HTTP ${response.status}`,
      });
    }

    const body = (await response.json().catch(() => null)) as { messageId?: string } | null;
    return {
      accepted: true,
      provider: 'brevo',
      messageId: body?.messageId,
    };
  }
}

export class FakeEmailAdapter implements EmailProviderAdapter {
  readonly providerName = 'fake' as const;
  readonly sentMessages: Array<TransactionalEmailPayload & { messageId: string; sentAt: string }> =
    [];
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

  async sendTransactionalEmail(payload: TransactionalEmailPayload): Promise<EmailSendResult> {
    if (this.failNext) {
      this.failNext = false;
      throw new ServiceUnavailableException({
        code: 'EMAIL_DELIVERY_FAILED',
        message: 'Simulated email transport failure',
      });
    }
    const messageId = `fake_mail_${this.sentMessages.length + 1}`;
    this.sentMessages.push({
      ...payload,
      messageId,
      sentAt: new Date().toISOString(),
    });
    return { accepted: true, provider: 'fake', messageId };
  }
}

export class DisabledEmailAdapter implements EmailProviderAdapter {
  readonly providerName = 'disabled' as const;

  isConfigured(): boolean {
    return false;
  }

  async sendTransactionalEmail(): Promise<EmailSendResult> {
    throw new ServiceUnavailableException({
      code: 'EMAIL_DELIVERY_UNAVAILABLE',
      message:
        'Transactional email delivery is not configured (set EMAIL_PROVIDER=brevo and credentials)',
    });
  }
}

@Injectable()
export class EmailService {
  private readonly overrideAdapter: EmailProviderAdapter | null;
  readonly fakeAdapter = new FakeEmailAdapter();

  constructor(
    @Optional()
    @Inject(EMAIL_PROVIDER_ADAPTER)
    overrideAdapter?: EmailProviderAdapter
  ) {
    this.overrideAdapter = overrideAdapter ?? null;
  }

  private resolveAdapter(): EmailProviderAdapter {
    if (this.overrideAdapter) {
      return this.overrideAdapter;
    }
    const env = loadApiEnv();
    if (env.resolvedEmailProvider === 'brevo' && env.BREVO_API_KEY) {
      return new BrevoEmailAdapter({
        apiKey: env.BREVO_API_KEY,
        apiBaseUrl: env.BREVO_API_BASE_URL,
        senderEmail: env.EMAIL_SENDER_EMAIL,
        senderName: env.EMAIL_SENDER_NAME,
      });
    }
    if (env.resolvedEmailProvider === 'fake') {
      return this.fakeAdapter;
    }
    return new DisabledEmailAdapter();
  }

  isConfigured(): boolean {
    return this.resolveAdapter().isConfigured();
  }

  buildVerificationUrl(input: { token: string; locale: SupportedLocale; targetApp: 'web' | 'portal' }): string {
    const env = loadApiEnv();
    const base = (
      input.targetApp === 'portal' ? env.APP_PORTAL_BASE_URL : env.APP_WEB_BASE_URL
    ).replace(/\/+$/, '');
    const encoded = encodeURIComponent(input.token);
    return input.targetApp === 'portal'
      ? `${base}/verify-email?token=${encoded}`
      : `${base}/${input.locale}/verify-email?token=${encoded}`;
  }

  buildPasswordResetUrl(input: {
    token: string;
    locale: SupportedLocale;
    targetApp: 'web' | 'portal';
    portalPrefix?: string;
  }): string {
    const env = loadApiEnv();
    const base = (
      input.targetApp === 'portal' ? env.APP_PORTAL_BASE_URL : env.APP_WEB_BASE_URL
    ).replace(/\/+$/, '');
    const encoded = encodeURIComponent(input.token);
    if (input.targetApp === 'portal') {
      const prefix = input.portalPrefix || '/farmer';
      return `${base}${prefix}/forgot-password?token=${encoded}`;
    }
    return `${base}/${input.locale}/forgot-password?token=${encoded}`;
  }

  async sendVerificationEmail(input: {
    toEmail: string;
    toName?: string | null;
    token: string;
    locale: SupportedLocale;
    targetApp: 'web' | 'portal';
  }): Promise<EmailSendResult> {
    const url = this.buildVerificationUrl(input);
    const safeName = escapeHtml(input.toName?.trim() || 'Guest');
    const safeUrl = escapeHtml(url);
    const subject =
      input.locale === 'ta'
        ? 'TTPS — உங்கள் மின்னஞ்சல் முகவரியை உறுதிப்படுத்தவும்'
        : 'TTPS — Verify your email address';

    return this.resolveAdapter().sendTransactionalEmail({
      toEmail: input.toEmail,
      toName: input.toName,
      subject,
      category: 'VERIFY_EMAIL',
      htmlContent: `<!DOCTYPE html><html><body><p>Hello ${safeName},</p><p>Confirm your TTPS email address by opening the link below (valid for 24 hours, single use):</p><p><a href="${safeUrl}">Verify email address</a></p><p>If you did not create this account, you can ignore this email.</p></body></html>`,
      textContent: `Hello ${input.toName?.trim() || 'Guest'},\nConfirm your TTPS email address within 24 hours:\n${url}\nIf you did not request this, ignore this email.`,
    });
  }

  async sendPasswordResetEmail(input: {
    toEmail: string;
    toName?: string | null;
    token: string;
    locale: SupportedLocale;
    targetApp: 'web' | 'portal';
    portalPrefix?: string;
    issuedByAdmin?: boolean;
  }): Promise<EmailSendResult> {
    const url = this.buildPasswordResetUrl(input);
    const safeName = escapeHtml(input.toName?.trim() || 'Member');
    const safeUrl = escapeHtml(url);
    const subject =
      input.locale === 'ta'
        ? 'TTPS — கடவுச்சொல் மீட்டமைப்பு இணைப்பு'
        : 'TTPS — Password Reset Instructions';
    const note = input.issuedByAdmin
      ? 'An administrator initiated a password reset for your account. Your existing active sessions have been signed out.'
      : 'We received a password reset request for your TTPS account.';

    return this.resolveAdapter().sendTransactionalEmail({
      toEmail: input.toEmail,
      toName: input.toName,
      subject,
      category: 'RESET_PASSWORD',
      htmlContent: `<!DOCTYPE html><html><body><p>Hello ${safeName},</p><p>${escapeHtml(note)}</p><p>Use this single-use link within 60 minutes to set a new password:</p><p><a href="${safeUrl}">Reset password</a></p></body></html>`,
      textContent: `Hello ${input.toName?.trim() || 'Member'},\n${note}\nSet a new password within 60 minutes:\n${url}`,
    });
  }

  async sendVerificationWorkflowEmail(input: {
    toEmail: string;
    toName?: string | null;
    subject: string;
    body: string;
    actionUrl?: string;
  }): Promise<EmailSendResult> {
    const safeName = escapeHtml(input.toName?.trim() || 'Member');
    const safeBody = escapeHtml(input.body);
    const linkHtml = input.actionUrl
      ? `<p><a href="${escapeHtml(input.actionUrl)}">Open in TTPS Portal</a></p>`
      : '';
    const linkText = input.actionUrl ? `\n\nOpen: ${input.actionUrl}` : '';

    return this.resolveAdapter().sendTransactionalEmail({
      toEmail: input.toEmail,
      toName: input.toName,
      subject: input.subject,
      category: 'WORKFLOW_NOTIFICATION',
      htmlContent: `<!DOCTYPE html><html><body><p>Hello ${safeName},</p><p>${safeBody}</p>${linkHtml}</body></html>`,
      textContent: `Hello ${input.toName?.trim() || 'Member'},\n\n${input.body}${linkText}`,
    });
  }
}
