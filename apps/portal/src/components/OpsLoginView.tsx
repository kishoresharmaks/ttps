'use client';

import { Button, ClipboardText, Input, LayerCard } from '@cloudflare/kumo';
import { KeyIcon, ShieldCheckIcon } from '@phosphor-icons/react';
import { SupportedLocale, getTranslations, loginRequestSchema } from '@ttps/shared';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import type { FormEvent } from 'react';
import { useState } from 'react';
import {
  ApiErrorPayload,
  portalApiRequest,
  resolveSafeRedirectPath,
  savePortalTokens,
} from '../lib/portal-api';
import { ConsoleAlert, ConsolePasswordField } from './KumoConsolePrimitives';
import { OpsActorProfile, OpsShell } from './OpsShell';

function OpsLoginForm({
  mode,
  locale,
  onLoggedIn,
}: {
  mode: 'admin' | 'staff';
  locale: SupportedLocale;
  onLoggedIn: () => void;
}) {
  const t = getTranslations(locale);
  const router = useRouter();
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [totpCode, setTotpCode] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [mfaSetupData, setMfaSetupData] = useState<{
    accessToken: string;
    refreshToken: string;
    secret: string;
    otpauthUri: string;
  } | null>(null);
  const [setupCode, setSetupCode] = useState('');

  async function handleLogin(event: FormEvent) {
    event.preventDefault();
    setErrorMsg(null);

    const parsed = loginRequestSchema.safeParse({
      identifier,
      password,
      totpCode: totpCode.trim() ? totpCode.trim() : undefined,
    });
    if (!parsed.success) {
      setErrorMsg(parsed.error.issues[0]?.message ?? 'Invalid login details');
      return;
    }

    setSubmitting(true);
    try {
      const tokens = await portalApiRequest<{ accessToken: string; refreshToken: string }>(
        '/auth/login',
        { method: 'POST', body: parsed.data }
      );
      const profile = await portalApiRequest<OpsActorProfile>('/auth/me', {
        accessToken: tokens.accessToken,
      });

      const isOpsUser = profile.roles.some((r) =>
        mode === 'admin' ? r === 'ADMIN' : r === 'STAFF' || r === 'ADMIN'
      );
      if (!isOpsUser) {
        setErrorMsg('Access denied: this account does not have Staff/Admin permissions.');
        return;
      }

      savePortalTokens(tokens);
      if (!profile.mfaVerified) {
        const setup = await portalApiRequest<{ secret: string; otpauthUri: string }>(
          '/auth/mfa/setup',
          { method: 'POST', accessToken: tokens.accessToken }
        );
        setMfaSetupData({
          accessToken: tokens.accessToken,
          refreshToken: tokens.refreshToken,
          secret: setup.secret,
          otpauthUri: setup.otpauthUri,
        });
        return;
      }

      onLoggedIn();
      const rawNext =
        typeof window !== 'undefined'
          ? new URLSearchParams(window.location.search).get('next')
          : null;
      const fallback = mode === 'admin' ? '/admin' : '/staff';
      const allowed =
        mode === 'admin' ? ['/admin', '/admin/qr', '/staff/qr'] : ['/staff', '/staff/qr', '/admin'];
      router.push(resolveSafeRedirectPath(rawNext, allowed, fallback));
    } catch (err) {
      const apiErr = err as ApiErrorPayload;
      setErrorMsg(apiErr.message || 'Sign in failed');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleEnableMfa(event: FormEvent) {
    event.preventDefault();
    if (!mfaSetupData) return;
    setErrorMsg(null);
    setSubmitting(true);
    try {
      await portalApiRequest('/auth/mfa/enable', {
        method: 'POST',
        accessToken: mfaSetupData.accessToken,
        body: { code: setupCode.trim() },
      });
      savePortalTokens({
        accessToken: mfaSetupData.accessToken,
        refreshToken: mfaSetupData.refreshToken,
      });
      onLoggedIn();
      const rawNext =
        typeof window !== 'undefined'
          ? new URLSearchParams(window.location.search).get('next')
          : null;
      const fallback = mode === 'admin' ? '/admin' : '/staff';
      const allowed =
        mode === 'admin' ? ['/admin', '/admin/qr', '/staff/qr'] : ['/staff', '/staff/qr', '/admin'];
      router.push(resolveSafeRedirectPath(rawNext, allowed, fallback));
    } catch (err) {
      const apiErr = err as ApiErrorPayload;
      setErrorMsg(apiErr.message || 'Could not verify the 6-digit code. Please try again.');
    } finally {
      setSubmitting(false);
    }
  }

  if (mfaSetupData) {
    return (
      <div className="mx-auto max-w-md py-6">
        <LayerCard>
          <LayerCard.Secondary className="flex items-center gap-2 text-sm font-semibold text-kumo-strong">
            <ShieldCheckIcon size={18} weight="duotone" className="text-amber-600" />
            <span>{t.opsPortal.mfaRequiredNotice}</span>
          </LayerCard.Secondary>
          <LayerCard.Primary className="space-y-4">
            <p className="text-sm text-kumo-subtle">
              Add this secret to your authenticator app and enter the 6-digit verification code.
            </p>
            <div className="space-y-2">
              <ClipboardText text={mfaSetupData.secret} size="base" />
              <p className="break-all font-mono text-[11px] text-kumo-subtle">
                {mfaSetupData.otpauthUri}
              </p>
            </div>
            {errorMsg && <ConsoleAlert variant="error" description={errorMsg} />}
            <form onSubmit={handleEnableMfa} className="space-y-4">
              <Input
                label={t.opsPortal.mfaCodeLabel}
                type="text"
                inputMode="numeric"
                required
                maxLength={6}
                placeholder="000000"
                value={setupCode}
                onChange={(e) => setSetupCode(e.target.value)}
              />
              <Button
                type="submit"
                variant="primary"
                loading={submitting}
                disabled={submitting}
                className="w-full"
              >
                Complete Setup &amp; Sign In
              </Button>
              <Button
                type="button"
                variant="secondary"
                disabled={submitting}
                className="w-full"
                onClick={() => {
                  onLoggedIn();
                  const rawNext =
                    typeof window !== 'undefined'
                      ? new URLSearchParams(window.location.search).get('next')
                      : null;
                  const fallback = mode === 'admin' ? '/admin/dashboard' : '/staff';
                  const allowed =
                    mode === 'admin'
                      ? ['/admin', '/admin/dashboard', '/admin/qr', '/staff/qr']
                      : ['/staff', '/staff/qr', '/admin'];
                  router.push(resolveSafeRedirectPath(rawNext, allowed, fallback));
                }}
              >
                Skip for now &amp; Continue
              </Button>
            </form>
          </LayerCard.Primary>
        </LayerCard>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-md py-6">
      <LayerCard>
        <LayerCard.Secondary className="flex items-center gap-2 text-sm font-semibold text-kumo-strong">
          <KeyIcon size={18} weight="duotone" className="text-emerald-700" />
          <span>{t.opsPortal.loginTitle}</span>
        </LayerCard.Secondary>
        <LayerCard.Primary className="space-y-4">
          <p className="text-sm text-kumo-subtle">{t.opsPortal.loginSubtitle}</p>

          {errorMsg && <ConsoleAlert variant="error" description={errorMsg} />}

          <form onSubmit={handleLogin} className="space-y-4">
            <Input
              label={t.farmerPortal.fields.identifier}
              type="text"
              required
              value={identifier}
              onChange={(e) => setIdentifier(e.target.value)}
            />
            <ConsolePasswordField
              label={t.farmerPortal.fields.password}
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
            <Input
              label={t.opsPortal.mfaCodeLabel}
              type="text"
              inputMode="numeric"
              maxLength={6}
              placeholder="Enter 6-digit code (e.g. 123456)"
              value={totpCode}
              onChange={(e) => setTotpCode(e.target.value)}
            />
            <div className="flex items-center justify-between pt-2">
              <Link href="/" className="text-xs font-medium text-kumo-subtle hover:underline">
                {t.common.backHome}
              </Link>
              <Button type="submit" variant="primary" loading={submitting} disabled={submitting}>
                {submitting ? t.farmerPortal.actions.signingIn : t.farmerPortal.actions.loginSubmit}
              </Button>
            </div>
          </form>
        </LayerCard.Primary>
      </LayerCard>
    </div>
  );
}

export function OpsLoginView({ mode }: { mode: 'admin' | 'staff' }) {
  return (
    <OpsShell mode={mode}>
      {({ locale, refreshAuth }) => (
        <OpsLoginForm mode={mode} locale={locale} onLoggedIn={refreshAuth} />
      )}
    </OpsShell>
  );
}
