import { afterEach, describe, expect, it, vi } from 'vitest';
import { loadApiEnv } from '../config/env';
import {
  BrevoEmailAdapter,
  DisabledEmailAdapter,
  EmailService,
  FakeEmailAdapter,
} from './email.adapter';
import {
  DisabledSmsAdapter,
  FakeSmsAdapter,
  SmsService,
  WebhookSmsAdapter,
  maskPhoneNumber,
} from './sms.adapter';

describe('Notifications adapters and production env validation', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('sends Brevo v3 SMTP email with api-key header and refuses non-2xx responses cleanly', async () => {
    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ messageId: '<msg-brevo-1>' }), {
          status: 201,
          headers: { 'Content-Type': 'application/json' },
        })
      )
      .mockResolvedValueOnce(new Response('Unauthorized', { status: 401 }));

    const adapter = new BrevoEmailAdapter({
      apiKey: 'xkeysib-test-secret',
      apiBaseUrl: 'https://api.brevo.com/v3',
      senderEmail: 'no-reply@thathathotam.com',
      senderName: 'TTPS',
    });

    const ok = await adapter.sendTransactionalEmail({
      toEmail: 'guest@example.test',
      toName: 'Guest',
      subject: 'Verify email',
      htmlContent: '<p>Hi</p>',
      textContent: 'Hi',
      category: 'VERIFY_EMAIL',
    });

    expect(ok).toEqual({ accepted: true, provider: 'brevo', messageId: '<msg-brevo-1>' });
    const [url, init] = fetchMock.mock.calls[0] ?? [];
    expect(url).toBe('https://api.brevo.com/v3/smtp/email');
    expect((init?.headers as Record<string, string>)['api-key']).toBe('xkeysib-test-secret');

    await expect(
      adapter.sendTransactionalEmail({
        toEmail: 'guest@example.test',
        subject: 'Fail',
        htmlContent: '<p>Hi</p>',
        textContent: 'Hi',
        category: 'RESET_PASSWORD',
      })
    ).rejects.toThrow(/HTTP 401/);
  });

  it('keeps DisabledEmailAdapter & DisabledSmsAdapter non-functional without credentials', async () => {
    const emailDisabled = new DisabledEmailAdapter();
    expect(emailDisabled.isConfigured()).toBe(false);
    await expect(emailDisabled.sendTransactionalEmail()).rejects.toThrow(/not configured/i);

    const smsDisabled = new DisabledSmsAdapter();
    expect(smsDisabled.isConfigured()).toBe(false);
    await expect(smsDisabled.sendOtp()).rejects.toThrow(/not configured/i);
  });

  it('keeps OTP delivery disabled when the Admin runtime setting is unavailable or off', async () => {
    const service = new SmsService(new FakeSmsAdapter());
    await expect(service.sendVerificationOtp({ toE164: '+919876543210', otp: '123456', locale: 'en' }))
      .rejects.toThrow('SMS OTP is disabled by an administrator');
  });

  it('sends SMS via provider-neutral WebhookSmsAdapter and masks phone numbers', async () => {
    expect(maskPhoneNumber('+919876543210')).toBe('+91***3210');

    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify({ messageId: 'sms-123' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })
    );

    const sms = new WebhookSmsAdapter({
      gatewayUrl: 'https://sms-gateway.example.test/v1/send',
      apiKey: 'sms_secret_key',
      senderId: 'TTPS',
    });
    const res = await sms.sendOtp({
      toE164: '+919876543210',
      message: 'TTPS verification code: 123456',
      locale: 'en',
    });
    expect(res).toEqual({ accepted: true, provider: 'webhook', messageId: 'sms-123' });
    expect(fetchMock).toHaveBeenCalledTimes(1);

    const fakeEmail = new FakeEmailAdapter();
    const emailSvc = new EmailService(fakeEmail);
    expect(emailSvc.isConfigured()).toBe(true);

    const fakeSms = new FakeSmsAdapter();
    const smsSvc = new SmsService(fakeSms);
    expect(smsSvc.isConfigured()).toBe(true);
  });

  it('rejects unsafe production env configurations cleanly', () => {
    const validProdEnv: NodeJS.ProcessEnv = {
      NODE_ENV: 'production',
      DATABASE_URL: 'postgresql://prod:secret@db.example.com/ttps_prod',
      JWT_ACCESS_SECRET: 'prod_jwt_secret_minimum_32_characters_long',
      MFA_ENCRYPTION_KEY: 'prod_mfa_encryption_key_minimum_32_chars',
      QR_PASS_SIGNING_SECRET: 'prod_qr_secret_minimum_32_characters_long',
      RAZORPAY_KEY_ID: 'rzp_live_key_id',
      RAZORPAY_KEY_SECRET: 'rzp_live_secret_value',
      RAZORPAY_WEBHOOK_SECRET: 'rzp_webhook_secret_value',
      EMAIL_PROVIDER: 'brevo',
      BREVO_API_KEY: 'xkeysib-prod-key',
      EMAIL_SENDER_EMAIL: 'no-reply@thathathotam.com',
      SMS_PROVIDER: 'disabled',
      PAYMENTS_SANDBOX_ENABLED: 'false',
      APP_WEB_BASE_URL: 'https://thathathotam.com',
      APP_PORTAL_BASE_URL: 'https://identity.thathathotam.com',
      CORS_ORIGINS: 'https://thathathotam.com,https://identity.thathathotam.com',
    };

    expect(loadApiEnv(validProdEnv).resolvedEmailProvider).toBe('brevo');
    expect(() => loadApiEnv({ ...validProdEnv, DATABASE_URL: undefined })).toThrow(/Production requires DATABASE_URL/);
    expect(() => loadApiEnv({ ...validProdEnv, MFA_ENCRYPTION_KEY: undefined })).toThrow(/dedicated MFA_ENCRYPTION_KEY/);
    expect(() => loadApiEnv({ ...validProdEnv, APP_WEB_BASE_URL: 'http://localhost:3000' })).toThrow(/public HTTPS URLs/);
    expect(() => loadApiEnv({ ...validProdEnv, CORS_ORIGINS: 'http://localhost:3000' })).toThrow(/exact public HTTPS origins/);
    expect(() =>
      loadApiEnv({ ...validProdEnv, PAYMENTS_SANDBOX_ENABLED: 'true' })
    ).toThrow(/PAYMENTS_SANDBOX_ENABLED=true is forbidden/);
    expect(() =>
      loadApiEnv({ ...validProdEnv, BREVO_API_KEY: '' })
    ).toThrow(/Production requires EMAIL_PROVIDER=brevo/);
    expect(() =>
      loadApiEnv({ ...validProdEnv, RAZORPAY_KEY_SECRET: '' })
    ).toThrow(/Production requires RAZORPAY_KEY_ID/);
    expect(() =>
      loadApiEnv({ ...validProdEnv, QR_PASS_SIGNING_SECRET: 'short' })
    ).toThrow(/Production requires a strong QR_PASS_SIGNING_SECRET/);
    expect(() =>
      loadApiEnv({ ...validProdEnv, SMS_PROVIDER: 'fake' })
    ).toThrow(/SMS_PROVIDER=fake is forbidden/);
  });
});
