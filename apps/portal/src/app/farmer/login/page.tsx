'use client';

import { Button, Input, LayerCard } from '@cloudflare/kumo';
import { ArrowRightIcon, KeyIcon } from '@phosphor-icons/react';
import { SupportedLocale, getTranslations, loginRequestSchema } from '@ttps/shared';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import type { FormEvent } from 'react';
import { useState } from 'react';
import { PortalHarvestCard } from '../../../components/FarmerMotion';
import { FarmerShell } from '../../../components/FarmerShell';
import { ConsoleAlert, ConsolePasswordField } from '../../../components/KumoConsolePrimitives';
import {
  ApiErrorPayload,
  PortalActorSummary,
  portalApiRequest,
  resolveSafeRedirectPath,
  savePortalTokens,
} from '../../../lib/portal-api';

function LoginForm({
  locale,
  onSuccess,
}: {
  locale: SupportedLocale;
  onSuccess: () => void;
}) {
  const t = getTranslations(locale);
  const router = useRouter();
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [totpCode, setTotpCode] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setErrorMsg(null);

    const parsed = loginRequestSchema.safeParse({
      identifier,
      password,
      totpCode: totpCode.trim() || undefined,
    });
    if (!parsed.success) {
      setErrorMsg(parsed.error.issues[0]?.message ?? t.farmerPortal.messages.unexpectedError);
      return;
    }

    setSubmitting(true);
    try {
      const res = await portalApiRequest<{ accessToken: string; refreshToken: string }>(
        '/auth/login',
        { method: 'POST', body: parsed.data },
      );
      const actor = await portalApiRequest<PortalActorSummary>('/auth/me', {
        accessToken: res.accessToken,
      });
      if (!actor.roles.includes('FARMER')) {
        setErrorMsg(t.farmerPortal.messages.permissionDenied);
        return;
      }
      savePortalTokens({ accessToken: res.accessToken, refreshToken: res.refreshToken });
      onSuccess();
      const rawNext =
        typeof window !== 'undefined'
          ? new URLSearchParams(window.location.search).get('next')
          : null;
      router.push(
        resolveSafeRedirectPath(
          rawNext,
          [
            '/farmer',
            '/farmer/analytics',
            '/farmer/bookings',
            '/farmer/slots',
            '/farmer/qr',
            '/farmer/check-in',
            '/farmer/profile',
            '/farmer/security',
            '/farmer/support',
            '/farmer/farms/new',
          ],
          '/farmer'
        )
      );
    } catch (err) {
      const apiErr = err as ApiErrorPayload;
      setErrorMsg(apiErr.message || t.farmerPortal.messages.unexpectedError);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="grid items-start gap-6 lg:grid-cols-[0.9fr_1.1fr]">
      <PortalHarvestCard
        eyebrow={t.farmerPortal.eyebrow}
        title={t.farmerPortal.ui.farmerHighlightTitle}
        subtitle={t.farmerPortal.ui.farmerHighlightDesc}
      />

      <LayerCard>
        <LayerCard.Secondary className="flex items-center gap-2 text-sm font-semibold text-kumo-strong">
          <KeyIcon size={18} weight="duotone" className="text-emerald-700" />
          <span>{t.farmerPortal.loginTitle}</span>
        </LayerCard.Secondary>
        <LayerCard.Primary className="space-y-4">
          <p className="text-sm text-kumo-subtle">{t.farmerPortal.loginSubtitle}</p>

          {errorMsg && <ConsoleAlert variant="error" description={errorMsg} />}

          <form onSubmit={handleSubmit} className="space-y-4">
            <Input
              label={t.farmerPortal.fields.identifier}
              type="text"
              required
              value={identifier}
              onChange={(e) => setIdentifier(e.target.value)}
            />
            <div className="space-y-1.5">
              <div className="flex items-center justify-end">
                <Link
                  href="/farmer/forgot-password"
                  className="text-xs font-medium text-emerald-700 hover:underline"
                >
                  {t.web.landing.forgotPasswordCta}
                </Link>
              </div>
              <ConsolePasswordField
                label={t.farmerPortal.fields.password}
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </div>

            <Input
              label="2FA Authenticator Code (Only if 2-step security is enabled)"
              type="text"
              inputMode="numeric"
              maxLength={6}
              placeholder="000000"
              value={totpCode}
              onChange={(e) => setTotpCode(e.target.value)}
            />

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
              <Link
                href="/farmer/register"
                className="text-sm font-medium text-emerald-700 hover:underline"
              >
                {t.farmerPortal.goToRegister}
              </Link>
              <Button type="submit" variant="primary" disabled={submitting} loading={submitting}>
                <span>
                  {submitting ? t.farmerPortal.actions.signingIn : t.farmerPortal.actions.loginSubmit}
                </span>
                <ArrowRightIcon size={14} />
              </Button>
            </div>
          </form>
        </LayerCard.Primary>
      </LayerCard>
    </div>
  );
}

export default function FarmerLoginPage() {
  return (
    <FarmerShell>
      {({ locale, refreshAuth }) => <LoginForm locale={locale} onSuccess={refreshAuth} />}
    </FarmerShell>
  );
}
