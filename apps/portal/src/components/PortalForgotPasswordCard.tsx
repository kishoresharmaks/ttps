'use client';

import { Button, Input, LayerCard } from '@cloudflare/kumo';
import { ArrowLeftIcon, EnvelopeSimpleIcon, KeyIcon } from '@phosphor-icons/react';
import {
  SupportedLocale,
  getTranslations,
  passwordResetConfirmSchema,
  passwordResetRequestSchema,
} from '@ttps/shared';
import { useSearchParams } from 'next/navigation';
import type { FormEvent } from 'react';
import { Suspense, useState } from 'react';
import { portalApiRequest } from '../lib/portal-api';
import {
  ConsoleAlert,
  ConsoleLinkButton,
  ConsolePasswordField,
} from './KumoConsolePrimitives';

function PortalForgotPasswordCardInner({
  locale,
  loginHref,
}: {
  locale: SupportedLocale;
  loginHref: string;
}) {
  const t = getTranslations(locale);
  const searchParams = useSearchParams();
  const queryToken = searchParams.get('token')?.trim() ?? '';

  const [step, setStep] = useState<'request' | 'confirm'>(queryToken ? 'confirm' : 'request');
  const [email, setEmail] = useState('');
  const [token, setToken] = useState(queryToken);
  const [newPassword, setNewPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  async function handleRequest(event: FormEvent) {
    event.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);
    const parsed = passwordResetRequestSchema.safeParse({ email });
    if (!parsed.success) {
      setErrorMsg(parsed.error.issues[0]?.message ?? 'Enter a valid email address');
      return;
    }
    setBusy(true);
    try {
      await portalApiRequest('/auth/password-reset/request', {
        method: 'POST',
        body: parsed.data,
      });
      setSuccessMsg(t.web.landing.resetRequestAccepted);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : t.farmerPortal.messages.unexpectedError);
    } finally {
      setBusy(false);
    }
  }

  async function handleConfirm(event: FormEvent) {
    event.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);
    const parsed = passwordResetConfirmSchema.safeParse({ token, newPassword });
    if (!parsed.success) {
      setErrorMsg(parsed.error.issues[0]?.message ?? 'Invalid reset token or password');
      return;
    }
    setBusy(true);
    try {
      await portalApiRequest('/auth/password-reset/confirm', {
        method: 'POST',
        body: parsed.data,
      });
      setSuccessMsg(t.web.landing.resetSuccessMessage);
      setToken('');
      setNewPassword('');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : t.farmerPortal.messages.unexpectedError);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-lg space-y-4 py-4">
      <ConsoleLinkButton href={loginHref} variant="secondary">
        <ArrowLeftIcon size={14} />
        <span>{t.web.landing.backToSignIn}</span>
      </ConsoleLinkButton>

      <LayerCard>
        <LayerCard.Secondary className="flex items-center gap-2 text-sm font-semibold text-kumo-strong">
          <KeyIcon size={18} weight="duotone" className="text-emerald-700" />
          <span>{t.web.landing.forgotPasswordTitle}</span>
        </LayerCard.Secondary>
        <LayerCard.Primary className="space-y-4">
          <p className="text-xs leading-relaxed text-kumo-subtle">
            {t.web.landing.forgotPasswordSubtitle}
          </p>

          <div className="grid grid-cols-2 gap-2 rounded-lg border border-kumo-fill bg-kumo-elevated p-1">
            <Button
              type="button"
              size="sm"
              variant={step === 'request' ? 'primary' : 'ghost'}
              onClick={() => {
                setStep('request');
                setErrorMsg(null);
                setSuccessMsg(null);
              }}
            >
              <EnvelopeSimpleIcon size={14} weight="duotone" />
              <span>{t.web.landing.resetRequestButton}</span>
            </Button>
            <Button
              type="button"
              size="sm"
              variant={step === 'confirm' ? 'primary' : 'ghost'}
              onClick={() => {
                setStep('confirm');
                setErrorMsg(null);
                setSuccessMsg(null);
              }}
            >
              <KeyIcon size={14} weight="duotone" />
              <span>{t.web.landing.resetConfirmButton}</span>
            </Button>
          </div>

          {errorMsg && <ConsoleAlert variant="error" description={errorMsg} />}
          {successMsg && <ConsoleAlert variant="success" description={successMsg} />}

          {step === 'request' ? (
            <form onSubmit={handleRequest} className="space-y-4">
              <Input
                label={t.web.landing.emailLabel}
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
              <Button
                type="submit"
                variant="primary"
                disabled={busy}
                loading={busy}
                className="w-full"
              >
                {t.web.landing.resetRequestButton}
              </Button>
            </form>
          ) : (
            <form onSubmit={handleConfirm} className="space-y-4">
              <Input
                label={t.web.landing.resetTokenLabel}
                type="text"
                required
                value={token}
                onChange={(e) => setToken(e.target.value)}
              />
              <ConsolePasswordField
                label={t.web.landing.resetNewPasswordLabel}
                required
                minLength={8}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
              />
              <Button
                type="submit"
                variant="primary"
                disabled={busy}
                loading={busy}
                className="w-full"
              >
                {t.web.landing.resetConfirmButton}
              </Button>
            </form>
          )}
        </LayerCard.Primary>
      </LayerCard>
    </div>
  );
}

export function PortalForgotPasswordCard(props: {
  locale: SupportedLocale;
  loginHref: string;
}) {
  return (
    <Suspense fallback={<div className="mx-auto max-w-lg py-4 text-xs text-kumo-subtle">Loading...</div>}>
      <PortalForgotPasswordCardInner {...props} />
    </Suspense>
  );
}
