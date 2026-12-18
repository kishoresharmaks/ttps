'use client';

import {
  emailVerificationConfirmSchema,
  emailVerificationRequestSchema,
  getTranslations,
  resolveLocale,
} from '@ttps/shared';
import { AlertCircle, ArrowLeft, CheckCircle2, MailCheck, ShieldCheck } from 'lucide-react';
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
import {
  confirmCustomerEmailVerification,
  requestCustomerEmailVerification,
} from '../../../lib/public-api';

const INPUT_CLASS =
  'h-11 w-full rounded-xl border border-[#dcd4c3] bg-white px-3.5 text-sm text-[#222222] placeholder:text-[#717171] focus:border-[#244B35] focus:outline-none focus:ring-2 focus:ring-[#244B35]/20';

function VerifyEmailInner() {
  const params = useParams<{ locale: string }>();
  const searchParams = useSearchParams();
  const locale = resolveLocale(params.locale);
  const t = getTranslations(locale);
  const queryToken = searchParams.get('token')?.trim() ?? '';

  const [token, setToken] = React.useState(queryToken);
  const [resendEmail, setResendEmail] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const [verified, setVerified] = React.useState(false);
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);
  const [statusMsg, setStatusMsg] = React.useState<string | null>(null);

  const runConfirmation = React.useCallback(
    async (candidateToken: string) => {
      const parsed = emailVerificationConfirmSchema.safeParse({ token: candidateToken.trim() });
      if (!parsed.success) {
        setErrorMsg(parsed.error.issues[0]?.message ?? 'Enter a valid verification token');
        return;
      }
      setBusy(true);
      setErrorMsg(null);
      setStatusMsg(null);
      try {
        await confirmCustomerEmailVerification(parsed.data.token);
        setVerified(true);
        setStatusMsg(
          locale === 'ta'
            ? 'உங்கள் மின்னஞ்சல் முகவரி வெற்றிகரமாக உறுதிப்படுத்தப்பட்டது.'
            : 'Your email address has been verified successfully.',
        );
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'Verification token could not be confirmed');
      } finally {
        setBusy(false);
      }
    },
    [locale],
  );

  async function handleManualConfirm(event: FormEvent) {
    event.preventDefault();
    await runConfirmation(token);
  }

  async function handleResend(event: FormEvent) {
    event.preventDefault();
    setErrorMsg(null);
    setStatusMsg(null);
    const parsed = emailVerificationRequestSchema.safeParse({ email: resendEmail.trim() });
    if (!parsed.success) {
      setErrorMsg(parsed.error.issues[0]?.message ?? 'Enter a valid email address');
      return;
    }

    setBusy(true);
    try {
      await requestCustomerEmailVerification(resendEmail.trim());
      setStatusMsg(
        locale === 'ta'
          ? 'உங்கள் மின்னஞ்சல் கணக்கு பதிவு செய்யப்பட்டிருந்தால், புதிய உறுதிப்படுத்தல் இணைப்பு அனுப்பப்படும்.'
          : 'If an unverified account matches that email, a verification link has been queued.',
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to request verification email');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex min-h-screen flex-col bg-[#ffffff] text-[#222222] pb-16 md:pb-0">
      <CustomerHeader locale={locale} />

      <CustomerPageHero
        eyebrow={t.web.landing.authEyebrow}
        title={locale === 'ta' ? 'மின்னஞ்சல் உறுதிப்படுத்தல்' : 'Verify Your Email Address'}
        subtitle={
          locale === 'ta'
            ? 'உங்கள் கணக்கு பாதுகாப்பை உறுதிப்படுத்த ஒற்றை பயன்பாட்டு இணைப்பை உறுதிப்படுத்தவும்.'
            : 'Confirm your single-use verification link or request a fresh email link below.'
        }
        breadcrumb={
          <Link
            href={`/${locale}/account`}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#518a36] hover:text-[#244B35]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>{locale === 'ta' ? 'கணக்கு பக்கத்திற்கு திரும்புக' : 'Back to account'}</span>
          </Link>
        }
      />

      <main className="mx-auto w-full max-w-lg flex-1 px-6 py-10 space-y-6">
        {errorMsg && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-xl border border-red-300 bg-red-50 px-3.5 py-2.5 text-xs text-red-900"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-700" />
            <span>{errorMsg}</span>
          </div>
        )}

        {statusMsg && (
          <div
            role="status"
            className="flex items-start gap-2 rounded-xl border border-[#518a36]/30 bg-[#eef3e8] px-3.5 py-2.5 text-xs font-medium text-[#244B35]"
          >
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#518a36]" />
            <span>{statusMsg}</span>
          </div>
        )}

        <div className="rounded-2xl border border-[#ece3d0] bg-white p-6 sm:p-8 shadow-sm space-y-5">
          {verified ? (
            <div className="space-y-4 text-center">
              <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[#eef3e8] text-[#244B35]">
                <ShieldCheck className="h-6 w-6" />
              </span>
              <p className="text-sm font-semibold text-[#244B35]">
                {locale === 'ta' ? 'மின்னஞ்சல் உறுதிப்படுத்தப்பட்டது' : 'Email verified and active'}
              </p>
              <div className="flex flex-wrap justify-center gap-2">
                <Link
                  href={`/${locale}/account`}
                  className="inline-flex min-h-[42px] items-center rounded-full bg-[#244B35] px-5 text-xs font-semibold text-white hover:bg-[#1b3827]"
                >
                  {locale === 'ta' ? 'என் கணக்கு' : 'Go to My Account'}
                </Link>
                <Link
                  href={`/${locale}/farms`}
                  className="inline-flex min-h-[42px] items-center rounded-full border border-[#dfd8c8] bg-white px-5 text-xs font-semibold text-[#222222] hover:bg-[#faf5ea]"
                >
                  {t.web.discoverCta}
                </Link>
              </div>
            </div>
          ) : (
            <form onSubmit={handleManualConfirm} className="space-y-4">
              <div className="space-y-1.5">
                <label htmlFor="verify-token" className="block text-xs font-semibold text-[#222222]">
                  {locale === 'ta' ? 'உறுதிப்படுத்தல் குறியீடு (Token)' : 'Verification Token'}
                </label>
                <input
                  id="verify-token"
                  type="text"
                  required
                  value={token}
                  onChange={(e) => setToken(e.target.value)}
                  placeholder="Paste verification token from your email"
                  className={INPUT_CLASS}
                />
              </div>
              <Button type="submit" variant="forest" size="md" disabled={busy} className="w-full">
                <span>{locale === 'ta' ? 'மின்னஞ்சலை உறுதிப்படுத்து' : 'Confirm Email Verification'}</span>
              </Button>
            </form>
          )}

          {!verified && (
            <form onSubmit={handleResend} className="space-y-3 border-t border-[#ece3d0] pt-5">
              <p className="flex items-center gap-1.5 text-xs font-semibold text-[#4b2e13]">
                <MailCheck className="h-4 w-4 text-[#518a36]" />
                <span>
                  {locale === 'ta'
                    ? 'புதிய உறுதிப்படுத்தல் இணைப்பை பெறவும்'
                    : 'Need a new verification email?'}
                </span>
              </p>
              <input
                type="email"
                required
                value={resendEmail}
                onChange={(e) => setResendEmail(e.target.value)}
                placeholder="you@example.com"
                className={INPUT_CLASS}
              />
              <Button type="submit" variant="gold" size="sm" disabled={busy} className="w-full">
                <span>
                  {locale === 'ta' ? 'மறுபடியும் அனுப்புக' : 'Request Verification Link'}
                </span>
              </Button>
            </form>
          )}
        </div>
      </main>

      <CustomerMeadowFooter locale={locale} />
      <CustomerMobileBottomBar locale={locale} />
    </div>
  );
}

export default function CustomerVerifyEmailPage() {
  return (
    <React.Suspense fallback={<div className="min-h-screen bg-white" />}>
      <VerifyEmailInner />
    </React.Suspense>
  );
}
