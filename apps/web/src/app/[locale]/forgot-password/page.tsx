'use client';

import {
  getTranslations,
  passwordResetConfirmSchema,
  passwordResetRequestSchema,
  resolveLocale,
} from '@ttps/shared';
import { AlertCircle, ArrowLeft, CheckCircle2, KeyRound, MailCheck } from 'lucide-react';
import Link from 'next/link';
import { useParams, useSearchParams } from 'next/navigation';
import type { FormEvent } from 'react';
import * as React from 'react';
import {
  CustomerHeader,
  CustomerMeadowFooter,
  CustomerMobileBottomBar,
  CustomerPageHero,
} from '../../../components/CustomerChrome';
import { Button } from '../../../components/ui/button';
import { customerApiRequest } from '../../../lib/public-api';

const INPUT_CLASS =
  'h-11 w-full rounded-xl border border-[#dcd4c3] bg-white px-3.5 text-sm text-[#222222] placeholder:text-[#717171] focus:border-[#244B35] focus:outline-none focus:ring-2 focus:ring-[#244B35]/20';

function CustomerForgotPasswordInner() {
  const params = useParams<{ locale: string }>();
  const searchParams = useSearchParams();
  const locale = resolveLocale(params.locale);
  const t = getTranslations(locale);
  const queryToken = searchParams.get('token')?.trim() ?? '';

  const [step, setStep] = React.useState<'request' | 'confirm'>(queryToken ? 'confirm' : 'request');
  const [email, setEmail] = React.useState('');
  const [token, setToken] = React.useState(queryToken);
  const [newPassword, setNewPassword] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);
  const [successMsg, setSuccessMsg] = React.useState<string | null>(null);

  async function handleRequestReset(event: FormEvent) {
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
      await customerApiRequest('/auth/password-reset/request', {
        method: 'POST',
        body: parsed.data,
      });
      setSuccessMsg(t.web.landing.resetRequestAccepted);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to queue reset request');
    } finally {
      setBusy(false);
    }
  }

  async function handleConfirmReset(event: FormEvent) {
    event.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);
    const parsed = passwordResetConfirmSchema.safeParse({ token, newPassword });
    if (!parsed.success) {
      setErrorMsg(parsed.error.issues[0]?.message ?? 'Enter a valid reset token and password');
      return;
    }

    setBusy(true);
    try {
      await customerApiRequest('/auth/password-reset/confirm', {
        method: 'POST',
        body: parsed.data,
      });
      setSuccessMsg(t.web.landing.resetSuccessMessage);
      setToken('');
      setNewPassword('');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Reset confirmation failed');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex min-h-screen flex-col bg-[#ffffff] text-[#222222] pb-16 md:pb-0">
      <CustomerHeader locale={locale} />

      <CustomerPageHero
        eyebrow={t.web.landing.authEyebrow}
        title={t.web.landing.forgotPasswordTitle}
        subtitle={t.web.landing.forgotPasswordSubtitle}
        breadcrumb={
          <Link
            href={`/${locale}/login`}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#518a36] hover:text-[#244B35]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>{t.web.landing.backToSignIn}</span>
          </Link>
        }
      />

      <main className="mx-auto w-full max-w-lg flex-1 px-6 py-10">
        <div className="rounded-2xl border border-[#ece3d0] bg-white p-6 sm:p-8 shadow-sm space-y-5">
          <div className="grid grid-cols-2 rounded-2xl border border-[#ece3d0] bg-[#faf5ea] p-1">
            <button
              type="button"
              onClick={() => {
                setStep('request');
                setErrorMsg(null);
                setSuccessMsg(null);
              }}
              className={`inline-flex min-h-[40px] items-center justify-center gap-1.5 whitespace-nowrap rounded-xl px-2.5 text-[11px] font-semibold transition sm:text-xs ${
                step === 'request' ? 'bg-[#244B35] text-white shadow-xs' : 'text-[#555555]'
              }`}
            >
              <MailCheck className="h-3.5 w-3.5" />
              <span>{t.web.landing.resetRequestButton}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setStep('confirm');
                setErrorMsg(null);
                setSuccessMsg(null);
              }}
              className={`inline-flex min-h-[40px] items-center justify-center gap-1.5 whitespace-nowrap rounded-xl px-2.5 text-[11px] font-semibold transition sm:text-xs ${
                step === 'confirm' ? 'bg-[#244B35] text-white shadow-xs' : 'text-[#555555]'
              }`}
            >
              <KeyRound className="h-3.5 w-3.5" />
              <span>{t.web.landing.resetConfirmButton}</span>
            </button>
          </div>

          {errorMsg && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-xl border border-red-300 bg-red-50 px-3.5 py-2.5 text-xs text-red-900"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-700" />
              <span>{errorMsg}</span>
            </div>
          )}

          {successMsg && (
            <div
              role="status"
              className="flex items-start gap-2 rounded-xl border border-[#518a36]/30 bg-[#eef3e8] px-3.5 py-2.5 text-xs font-medium text-[#244B35]"
            >
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#518a36]" />
              <span>{successMsg}</span>
            </div>
          )}

          {step === 'request' ? (
            <form onSubmit={handleRequestReset} className="space-y-4">
              <div className="space-y-1.5">
                <label
                  htmlFor="reset-email"
                  className="block text-xs font-semibold text-[#222222]"
                >
                  {t.web.landing.emailLabel}
                </label>
                <input
                  id="reset-email"
                  type="email"
                  required
                  placeholder="you@example.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className={INPUT_CLASS}
                />
              </div>
              <Button type="submit" variant="forest" size="md" disabled={busy} className="w-full">
                {t.web.landing.resetRequestButton}
              </Button>
            </form>
          ) : (
            <form onSubmit={handleConfirmReset} className="space-y-4">
              <div className="space-y-1.5">
                <label
                  htmlFor="reset-token"
                  className="block text-xs font-semibold text-[#222222]"
                >
                  {t.web.landing.resetTokenLabel}
                </label>
                <input
                  id="reset-token"
                  type="text"
                  required
                  placeholder="Paste reset token"
                  value={token}
                  onChange={(e) => setToken(e.target.value)}
                  className={INPUT_CLASS}
                />
              </div>
              <div className="space-y-1.5">
                <label
                  htmlFor="reset-new-password"
                  className="block text-xs font-semibold text-[#222222]"
                >
                  {t.web.landing.resetNewPasswordLabel}
                </label>
                <input
                  id="reset-new-password"
                  type="password"
                  required
                  minLength={8}
                  placeholder="Minimum 8 characters"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className={INPUT_CLASS}
                />
              </div>
              <button
                type="submit"
                disabled={busy}
                className="inline-flex min-h-[44px] w-full items-center justify-center rounded-full bg-[#e0740f] px-5 text-sm font-semibold text-white transition hover:bg-[#c8640a] disabled:opacity-50"
              >
                {t.web.landing.resetConfirmButton}
              </button>
            </form>
          )}
        </div>
      </main>

      <CustomerMeadowFooter locale={locale} />
      <CustomerMobileBottomBar locale={locale} />
    </div>
  );
}

export default function CustomerForgotPasswordPage() {
  return (
    <React.Suspense fallback={<div className="min-h-screen bg-white" />}>
      <CustomerForgotPasswordInner />
    </React.Suspense>
  );
}
