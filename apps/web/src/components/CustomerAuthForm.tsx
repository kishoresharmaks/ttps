'use client';

import { SupportedLocale, getTranslations } from '@ttps/shared';
import { AlertCircle, ArrowRight, Eye, EyeOff, UserCheck, UserPlus } from 'lucide-react';
import Link from 'next/link';
import type { FormEvent } from 'react';
import * as React from 'react';
import { customerApiRequest, saveWebCustomerTokens } from '../lib/public-api';
import { Button } from './ui/button';

interface CustomerAuthFormProps {
  locale: SupportedLocale;
  initialMode?: 'login' | 'register';
  compact?: boolean;
  hideModeTabs?: boolean;
  onSuccess?: (tokens: { accessToken: string; refreshToken: string }) => void;
}

const INPUT_CLASS =
  'h-11 w-full rounded-xl border border-[#25342B]/20 bg-white px-3.5 text-sm text-[#25342B] placeholder:text-[#25342B]/45 focus:border-[#244B35] focus:outline-none focus:ring-2 focus:ring-[#D7A85B]/45';

export function CustomerAuthForm({
  locale,
  initialMode = 'login',
  compact = false,
  hideModeTabs = false,
  onSuccess,
}: CustomerAuthFormProps) {
  const t = getTranslations(locale);
  const [mode, setMode] = React.useState<'login' | 'register'>(initialMode);
  const [fullName, setFullName] = React.useState('');
  const [identifier, setIdentifier] = React.useState('');
  const [email, setEmail] = React.useState('');
  const [phone, setPhone] = React.useState('');
  const [password, setPassword] = React.useState('');
  const [showPassword, setShowPassword] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setErrorMsg(null);
    setBusy(true);
    try {
      const path = mode === 'login' ? '/auth/login' : '/auth/register';
      const body =
        mode === 'login'
          ? { identifier: identifier.trim(), password }
          : {
              role: 'CUSTOMER',
              email: email.trim() || undefined,
              phone: phone.trim() || undefined,
              password,
              fullName: fullName.trim() || undefined,
            };

      const res = await customerApiRequest<{ accessToken: string; refreshToken: string }>(path, {
        method: 'POST',
        body,
      });
      saveWebCustomerTokens(res);
      onSuccess?.(res);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Authentication failed');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      {!hideModeTabs && (
        <div
          role="tablist"
          aria-label={t.web.landing.authEyebrow}
          className="grid grid-cols-2 rounded-2xl border border-[#25342B]/12 bg-[#F5F1E7] p-1"
        >
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'login'}
            onClick={() => {
              setMode('login');
              setErrorMsg(null);
            }}
            className={`inline-flex min-h-[40px] items-center justify-center gap-2 rounded-xl px-3 text-xs font-semibold transition ${
              mode === 'login'
                ? 'bg-[#244B35] text-white shadow-sm'
                : 'text-[#25342B]/70 hover:text-[#25342B]'
            }`}
          >
            <UserCheck className="h-3.5 w-3.5 text-[#D7A85B]" />
            <span>{t.web.landing.signInCta}</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'register'}
            onClick={() => {
              setMode('register');
              setErrorMsg(null);
            }}
            className={`inline-flex min-h-[40px] items-center justify-center gap-2 rounded-xl px-3 text-xs font-semibold transition ${
              mode === 'register'
                ? 'bg-[#244B35] text-white shadow-sm'
                : 'text-[#25342B]/70 hover:text-[#25342B]'
            }`}
          >
            <UserPlus className="h-3.5 w-3.5 text-[#D7A85B]" />
            <span>{t.web.landing.signUpCta}</span>
          </button>
        </div>
      )}

      {!compact && (
        <div className="space-y-1">
          <h2 className="text-xl font-semibold text-[#25342B]">
            {mode === 'login' ? t.web.landing.authSignInTitle : t.web.landing.authSignUpTitle}
          </h2>
          <p className="text-xs leading-relaxed text-[#25342B]/75">
            {mode === 'login' ? t.web.landing.authSignInSubtitle : t.web.landing.authSignUpSubtitle}
          </p>
        </div>
      )}

      {errorMsg && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-xl border border-red-300 bg-red-50 px-3.5 py-2.5 text-xs text-red-900"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-700" />
          <span>{errorMsg}</span>
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-3.5">
        {mode === 'register' && (
          <div className="space-y-1.5">
            <label
              htmlFor="auth-full-name"
              className="block text-xs font-semibold text-[#25342B]/80"
            >
              {t.web.landing.fullNameLabel}
            </label>
            <input
              id="auth-full-name"
              type="text"
              placeholder="Meenakshi Sundaram"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              className={INPUT_CLASS}
            />
          </div>
        )}

        {mode === 'login' ? (
          <div className="space-y-1.5">
            <label
              htmlFor="auth-identifier"
              className="block text-xs font-semibold text-[#25342B]/80"
            >
              {t.web.landing.identifierLabel}
            </label>
            <input
              id="auth-identifier"
              type="text"
              required
              autoComplete="username"
              placeholder="you@example.com or +919876543210"
              value={identifier}
              onChange={(e) => setIdentifier(e.target.value)}
              className={INPUT_CLASS}
            />
          </div>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label
                htmlFor="auth-email"
                className="block text-xs font-semibold text-[#25342B]/80"
              >
                {t.web.landing.emailLabel}
              </label>
              <input
                id="auth-email"
                type="email"
                required
                autoComplete="email"
                placeholder="you@example.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className={INPUT_CLASS}
              />
            </div>
            <div className="space-y-1.5">
              <label
                htmlFor="auth-phone"
                className="block text-xs font-semibold text-[#25342B]/80"
              >
                {t.web.landing.phoneOptionalLabel}
              </label>
              <input
                id="auth-phone"
                type="tel"
                autoComplete="tel"
                placeholder="+919876543210"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className={INPUT_CLASS}
              />
            </div>
          </div>
        )}

        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <label
              htmlFor="auth-password"
              className="block text-xs font-semibold text-[#25342B]/80"
            >
              {t.web.landing.passwordLabel}
            </label>
            {mode === 'login' && (
              <div className="flex items-center gap-3">
                <Link
                  href={`/${locale}/verify-email`}
                  className="text-xs font-medium text-[#518a36] hover:underline"
                >
                  {locale === 'ta' ? 'மின்னஞ்சல் உறுதி' : 'Verify email'}
                </Link>
                <Link
                  href={`/${locale}/forgot-password`}
                  className="text-xs font-medium text-[#244B35] hover:underline"
                >
                  {t.web.landing.forgotPasswordCta}
                </Link>
              </div>
            )}
          </div>
          <div className="relative">
            <input
              id="auth-password"
              type={showPassword ? 'text' : 'password'}
              required
              minLength={mode === 'register' ? 8 : 1}
              autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
              placeholder={mode === 'register' ? 'Minimum 8 characters' : '••••••••'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className={`${INPUT_CLASS} pr-11`}
            />
            <button
              type="button"
              onClick={() => setShowPassword((p) => !p)}
              aria-label={showPassword ? 'Hide secret characters' : 'Reveal secret characters'}
              aria-pressed={showPassword}
              className="absolute right-2 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-lg text-[#25342B]/60 hover:bg-[#F5F1E7] hover:text-[#25342B]"
            >
              {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>
        </div>

        <Button
          type="submit"
          variant={mode === 'register' ? 'gold' : 'forest'}
          size="md"
          disabled={busy}
          className="w-full"
        >
          <span>{mode === 'login' ? t.web.landing.signInCta : t.web.landing.signUpCta}</span>
          <ArrowRight className="h-4 w-4" />
        </Button>
      </form>
    </div>
  );
}
