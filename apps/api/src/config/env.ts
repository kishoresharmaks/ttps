import { existsSync } from 'node:fs';
import path from 'node:path';
import { z } from 'zod';

const optionalTrimmed = z.string().trim().optional();

const apiEnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  API_PORT: z.coerce.number().int().positive().max(65535).default(4000),
  TRUST_PROXY: z.coerce.number().int().min(0).max(10).default(1),
  CORS_ORIGINS: z.string().default('http://localhost:3000,http://localhost:3001'),
  DATABASE_URL: z.string().trim().min(1).optional(),
  REDIS_URL: z.string().trim().min(1).optional(),
  JWT_ACCESS_SECRET: z.string().min(32).optional(),
  JWT_ACCESS_TTL_SECONDS: z.coerce.number().int().positive().default(900),
  REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().positive().default(30),
  MFA_ISSUER: z.string().trim().min(1).default('TTPS'),
  MFA_ENCRYPTION_KEY: z.string().min(32).optional(),
  GOOGLE_CLIENT_ID: optionalTrimmed,
  APP_WEB_BASE_URL: z.string().trim().url().default('http://localhost:3000'),
  APP_PORTAL_BASE_URL: z.string().trim().url().default('http://localhost:3001'),
  EMAIL_PROVIDER: z.enum(['disabled', 'brevo', 'fake']).optional(),
  BREVO_API_KEY: optionalTrimmed,
  BREVO_API_BASE_URL: z.string().trim().url().default('https://api.brevo.com/v3'),
  EMAIL_SENDER_EMAIL: z.string().trim().email().default('no-reply@thathathotam.com'),
  EMAIL_SENDER_NAME: z.string().trim().min(1).default('TTPS'),
  SMS_PROVIDER: z.enum(['disabled', 'webhook', 'fake']).optional(),
  SMS_GATEWAY_URL: optionalTrimmed,
  SMS_GATEWAY_API_KEY: optionalTrimmed,
  SMS_GATEWAY_SENDER_ID: z.string().trim().min(1).default('TTPS'),
  MEDIA_STORAGE_DRIVER: z.enum(['local', 's3']).default('local'),
  MEDIA_LOCAL_DIR: z.string().trim().min(1).default('uploads'),
  S3_ENDPOINT: optionalTrimmed,
  S3_REGION: z.string().trim().default('auto'),
  S3_BUCKET: optionalTrimmed,
  S3_ACCESS_KEY_ID: optionalTrimmed,
  S3_SECRET_ACCESS_KEY: optionalTrimmed,
  S3_PUBLIC_BASE_URL: optionalTrimmed,
  PAYMENTS_SANDBOX_ENABLED: z.enum(['true', 'false']).optional(),
  OFFLINE_PAYMENTS_ENABLED: z.enum(['true', 'false']).optional(),
  SANDBOX_PAYMENT_WEBHOOK_SECRET: optionalTrimmed,
  QR_PASS_SIGNING_SECRET: optionalTrimmed,
  RAZORPAY_KEY_ID: optionalTrimmed,
  RAZORPAY_KEY_SECRET: optionalTrimmed,
  RAZORPAY_WEBHOOK_SECRET: optionalTrimmed,
});

export type ApiEnv = z.infer<typeof apiEnvSchema> & {
  sandboxPaymentsEnabled: boolean;
  offlinePaymentsEnabled: boolean;
  resolvedEmailProvider: 'disabled' | 'brevo' | 'fake';
  resolvedSmsProvider: 'disabled' | 'webhook' | 'fake';
};

function loadLocalEnvFile(): void {
  if (process.env.NODE_ENV === 'test' || typeof process.loadEnvFile !== 'function') {
    return;
  }

  const candidates = [
    path.resolve(process.cwd(), '.env'),
    path.resolve(process.cwd(), '../../.env'),
    path.resolve(__dirname, '../../../../.env'),
  ];

  for (const candidate of candidates) {
    if (existsSync(candidate)) {
      process.loadEnvFile(candidate);
      break;
    }
  }
}

export function isSandboxPaymentsEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  const nodeEnv = env['NODE_ENV'] ?? 'development';
  const raw = env['PAYMENTS_SANDBOX_ENABLED'];
  if (nodeEnv === 'production') {
    return false;
  }
  if (raw === 'false') {
    return false;
  }
  if (raw === 'true') {
    return true;
  }
  return nodeEnv === 'test';
}

export function isOfflinePaymentsEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  return env['OFFLINE_PAYMENTS_ENABLED'] === 'true';
}

export function resolveEmailProvider(env: NodeJS.ProcessEnv = process.env): 'disabled' | 'brevo' | 'fake' {
  const explicit = env['EMAIL_PROVIDER'];
  if (explicit === 'disabled' || explicit === 'brevo' || explicit === 'fake') {
    return explicit;
  }
  if (env['NODE_ENV'] === 'production') {
    return 'brevo';
  }
  if (env['NODE_ENV'] === 'test') {
    return 'fake';
  }
  return env['BREVO_API_KEY'] ? 'brevo' : 'disabled';
}

export function resolveSmsProvider(env: NodeJS.ProcessEnv = process.env): 'disabled' | 'webhook' | 'fake' {
  const explicit = env['SMS_PROVIDER'];
  if (explicit === 'disabled' || explicit === 'webhook' || explicit === 'fake') {
    return explicit;
  }
  if (env['NODE_ENV'] === 'test') {
    return 'fake';
  }
  return env['SMS_GATEWAY_URL'] && env['SMS_GATEWAY_API_KEY'] ? 'webhook' : 'disabled';
}

export function loadApiEnv(env: NodeJS.ProcessEnv = process.env): ApiEnv {
  if (env === process.env) {
    loadLocalEnvFile();
  }
  const parsed = apiEnvSchema.parse(env);
  const resolvedEmailProvider = resolveEmailProvider(env);
  const resolvedSmsProvider = resolveSmsProvider(env);

  if (parsed.NODE_ENV === 'production') {
    if (!parsed.DATABASE_URL) {
      throw new Error('Production requires DATABASE_URL');
    }
    if (!parsed.MFA_ENCRYPTION_KEY || parsed.MFA_ENCRYPTION_KEY.length < 32) {
      throw new Error('Production requires a dedicated MFA_ENCRYPTION_KEY (>= 32 chars)');
    }
    const isSecurePublicUrl = (value: string) => {
      const url = new URL(value);
      return (
        url.protocol === 'https:' &&
        !['localhost', '127.0.0.1', '::1'].includes(url.hostname)
      );
    };
    if (!isSecurePublicUrl(parsed.APP_WEB_BASE_URL) || !isSecurePublicUrl(parsed.APP_PORTAL_BASE_URL)) {
      throw new Error('Production APP_WEB_BASE_URL and APP_PORTAL_BASE_URL must use public HTTPS URLs');
    }
    const corsOrigins = parsed.CORS_ORIGINS.split(',').map((origin) => origin.trim()).filter(Boolean);
    if (
      corsOrigins.length === 0 ||
      corsOrigins.some((origin) => {
        try {
          const url = new URL(origin);
          return url.origin !== origin || !isSecurePublicUrl(origin);
        } catch {
          return true;
        }
      })
    ) {
      throw new Error('Production CORS_ORIGINS must contain only exact public HTTPS origins');
    }
    if (parsed.PAYMENTS_SANDBOX_ENABLED === 'true') {
      throw new Error('PAYMENTS_SANDBOX_ENABLED=true is forbidden when NODE_ENV=production');
    }
    if (!parsed.JWT_ACCESS_SECRET || parsed.JWT_ACCESS_SECRET.includes('replace_with')) {
      throw new Error('Production requires a strong JWT_ACCESS_SECRET (>= 32 chars)');
    }
    if (
      !parsed.QR_PASS_SIGNING_SECRET ||
      parsed.QR_PASS_SIGNING_SECRET.length < 32 ||
      parsed.QR_PASS_SIGNING_SECRET.includes('replace_with')
    ) {
      throw new Error('Production requires a strong QR_PASS_SIGNING_SECRET (>= 32 chars)');
    }
    if (!parsed.RAZORPAY_KEY_ID || !parsed.RAZORPAY_KEY_SECRET || !parsed.RAZORPAY_WEBHOOK_SECRET) {
      throw new Error(
        'Production requires RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET, and RAZORPAY_WEBHOOK_SECRET'
      );
    }
    if (resolvedEmailProvider !== 'brevo' || !parsed.BREVO_API_KEY || !parsed.EMAIL_SENDER_EMAIL) {
      throw new Error(
        'Production requires EMAIL_PROVIDER=brevo with BREVO_API_KEY and EMAIL_SENDER_EMAIL'
      );
    }
    if (resolvedSmsProvider === 'fake') {
      throw new Error('SMS_PROVIDER=fake is forbidden when NODE_ENV=production');
    }
  }

  if (resolvedEmailProvider === 'brevo' && !parsed.BREVO_API_KEY) {
    throw new Error('BREVO_API_KEY is required when EMAIL_PROVIDER=brevo');
  }
  if (resolvedSmsProvider === 'webhook' && (!parsed.SMS_GATEWAY_URL || !parsed.SMS_GATEWAY_API_KEY)) {
    throw new Error('SMS_GATEWAY_URL and SMS_GATEWAY_API_KEY are required when SMS_PROVIDER=webhook');
  }

  return {
    ...parsed,
    sandboxPaymentsEnabled: isSandboxPaymentsEnabled(env),
    offlinePaymentsEnabled: isOfflinePaymentsEnabled(env),
    resolvedEmailProvider,
    resolvedSmsProvider,
  };
}
