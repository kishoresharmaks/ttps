'use client';

import { Button, Input, LayerCard } from '@cloudflare/kumo';
import { KeyIcon } from '@phosphor-icons/react';
import { SupportedLocale, getTranslations, loginRequestSchema } from '@ttps/shared';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import type { FormEvent } from 'react';
import { useState } from 'react';
import { DddpActor, DddpShell } from '../../../components/DddpShell';
import { ConsoleAlert, ConsolePasswordField } from '../../../components/KumoConsolePrimitives';
import {
  ApiErrorPayload,
  portalApiRequest,
  resolveSafeRedirectPath,
  savePortalTokens,
} from '../../../lib/portal-api';

function DddpLoginForm({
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
      totpCode: totpCode.trim() ? totpCode.trim() : undefined,
    });
    if (!parsed.success) {
      setErrorMsg(parsed.error.issues[0]?.message ?? 'Invalid credentials');
      return;
    }

    setSubmitting(true);
    try {
      const tokens = await portalApiRequest<{ accessToken: string; refreshToken: string }>(
        '/auth/login',
        { method: 'POST', body: parsed.data }
      );
      const actor = await portalApiRequest<DddpActor>('/auth/me', {
        accessToken: tokens.accessToken,
      });
      if (!actor.roles.includes('DDDP')) {
        setErrorMsg('This account does not have the DDDP role.');
        return;
      }
      savePortalTokens(tokens);
      onSuccess();
      const rawNext =
        typeof window !== 'undefined'
          ? new URLSearchParams(window.location.search).get('next')
          : null;
      router.push(resolveSafeRedirectPath(rawNext, ['/dddp'], '/dddp'));
    } catch (err) {
      setErrorMsg((err as ApiErrorPayload).message || 'Sign in failed');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="mx-auto max-w-md py-6">
      <LayerCard>
        <LayerCard.Secondary className="flex items-center gap-2 text-sm font-semibold text-kumo-strong">
          <KeyIcon size={18} weight="duotone" className="text-emerald-700" />
          <span>{t.portal.routes.dddp}</span>
        </LayerCard.Secondary>
        <LayerCard.Primary className="space-y-4">
          <p className="text-sm text-kumo-subtle">
            Sign in with your invited DDDP email/mobile and password to support assigned farms.
          </p>

          {errorMsg && <ConsoleAlert variant="error" description={errorMsg} />}

          <form onSubmit={handleSubmit} className="space-y-4">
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
              label="MFA Code (if enabled)"
              type="text"
              inputMode="numeric"
              maxLength={6}
              value={totpCode}
              onChange={(e) => setTotpCode(e.target.value)}
            />
            <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
              <div className="flex flex-wrap items-center gap-3">
                <Link href="/" className="text-xs font-medium text-kumo-subtle hover:underline">
                  {t.common.backHome}
                </Link>
                <Link
                  href="/accept-invite"
                  className="text-xs font-medium text-emerald-700 hover:underline"
                >
                  Activate Invite
                </Link>
                <Link
                  href="/dddp/forgot-password"
                  className="text-xs font-medium text-emerald-700 hover:underline"
                >
                  {t.web.landing.forgotPasswordCta}
                </Link>
              </div>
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

export default function DddpLoginPage() {
  return (
    <DddpShell>
      {({ locale, refreshAuth }) => <DddpLoginForm locale={locale} onSuccess={refreshAuth} />}
    </DddpShell>
  );
}
