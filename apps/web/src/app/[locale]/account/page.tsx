'use client';

import { SupportedLocale, getTranslations, resolveLocale } from '@ttps/shared';
import {
  AlertCircle,
  CheckCircle2,
  Globe,
  LogOut,
  Mail,
  Phone,
  ShieldCheck,
  User,
} from 'lucide-react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import type { FormEvent } from 'react';
import { useEffect, useState } from 'react';
import { CustomerAuthForm } from '../../../components/CustomerAuthForm';
import {
  CustomerHeader,
  CustomerMeadowFooter,
  CustomerMobileBottomBar,
  CustomerPageHero,
} from '../../../components/CustomerChrome';
import { Button } from '../../../components/ui/button';
import { persistLocalePreference } from '../../../lib/locale-cookie';
import {
  CUSTOMER_AUTH_EVENT,
  CustomerProfileResponse,
  clearWebCustomerTokens,
  fetchCustomerProfile,
  logoutCustomerSession,
  readWebCustomerTokens,
  requestCustomerPhoneChangeOtp,
  resendCustomerEmailVerification,
  updateCustomerProfile,
  verifyCustomerPhoneChangeOtp,
} from '../../../lib/public-api';

export default function CustomerAccountPage() {
  const params = useParams<{ locale: string }>();
  const locale = resolveLocale(params.locale);
  const t = getTranslations(locale);
  const hub = t.web.customerHub;
  const router = useRouter();

  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [profile, setProfile] = useState<CustomerProfileResponse | null>(null);
  const [fullName, setFullName] = useState('');
  const [preferredLocale, setPreferredLocale] = useState<SupportedLocale>(locale);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [resendingVerification, setResendingVerification] = useState(false);
  const [phoneStep, setPhoneStep] = useState<'idle' | 'edit' | 'otp'>('idle');
  const [nextPhone, setNextPhone] = useState('');
  const [phoneOtp, setPhoneOtp] = useState('');
  const [phoneBusy, setPhoneBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  useEffect(() => {
    const tokens = readWebCustomerTokens();
    if (tokens?.accessToken) {
      Promise.resolve().then(() => setAccessToken(tokens.accessToken));
    }
  }, []);

  useEffect(() => {
    if (!accessToken) return;
    let active = true;
    Promise.resolve()
      .then(() => {
        if (active) setLoading(true);
        return fetchCustomerProfile(accessToken);
      })
      .then((res) => {
        if (!active) return;
        setProfile(res);
        setFullName(res.fullName || '');
        setPreferredLocale(res.preferredLocale === 'ta' ? 'ta' : 'en');
      })
      .catch((err) => {
        if (!active) return;
        const status = (err as { status?: number })?.status;
        if (status === 401) {
          clearWebCustomerTokens();
          setAccessToken(null);
          return;
        }
        setErrorMsg(err instanceof Error ? err.message : 'Unable to load customer profile');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [accessToken]);

  async function handleSave(event: FormEvent) {
    event.preventDefault();
    if (!accessToken) return;
    setErrorMsg(null);
    setStatusMsg(null);
    setSaving(true);
    try {
      const updated = await updateCustomerProfile(accessToken, {
        fullName: fullName.trim(),
        preferredLocale,
      });
      setProfile(updated);
      persistLocalePreference(preferredLocale);
      window.dispatchEvent(new Event(CUSTOMER_AUTH_EVENT));
      setStatusMsg(hub.profileSavedMsg);
      if (preferredLocale !== locale) {
        router.replace(`/${preferredLocale}/account`);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to update profile');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="flex min-h-screen flex-col bg-[#ffffff] text-[#222222] pb-16 md:pb-0">
      <CustomerHeader
        locale={locale}
        onSignedOut={() => {
          setAccessToken(null);
          setProfile(null);
        }}
      />

      <CustomerPageHero
        eyebrow={t.common.brandShort}
        title={hub.accountTitle}
        subtitle={hub.accountSubtitle}
        actions={
          accessToken ? (
            <div className="flex flex-wrap items-center gap-2">
              <Link
                href={`/${locale}/bookings`}
                className="inline-flex min-h-[42px] items-center gap-2 rounded-full border border-[#dfd8c8] bg-white px-4 text-xs font-semibold text-[#222222] hover:bg-[#faf5ea]"
              >
                <span>{t.web.myBookings}</span>
              </Link>
              <button
                type="button"
                onClick={async () => {
                  if (accessToken) {
                    await logoutCustomerSession(accessToken);
                  } else {
                    clearWebCustomerTokens();
                  }
                  setAccessToken(null);
                  setProfile(null);
                }}
                className="inline-flex min-h-[42px] items-center gap-2 rounded-full border border-[#dfd8c8] bg-white px-4 text-xs font-semibold text-[#222222] hover:bg-[#faf5ea]"
              >
                <LogOut className="h-4 w-4 text-[#79543B]" />
                <span>{t.common.logout}</span>
              </button>
            </div>
          ) : undefined
        }
      />

      <main className="mx-auto w-full max-w-3xl flex-1 px-5 py-8 sm:px-8 sm:py-10 space-y-6">
        {errorMsg && (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-xl border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-900"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-700" />
            <span>{errorMsg}</span>
          </div>
        )}
        {statusMsg && (
          <div
            role="status"
            className="flex items-start gap-2.5 rounded-xl border border-[#518a36]/30 bg-[#eef3e8] px-4 py-3 text-sm text-[#244B35]"
          >
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#518a36]" />
            <span>{statusMsg}</span>
          </div>
        )}

        {!accessToken ? (
          <div className="mx-auto max-w-lg rounded-2xl border border-[#ece3d0] bg-white p-6 sm:p-8 shadow-sm">
            <CustomerAuthForm
              locale={locale}
              initialMode="login"
              onSuccess={(tokens) => {
                setAccessToken(tokens.accessToken);
                setErrorMsg(null);
              }}
            />
          </div>
        ) : loading && !profile ? (
          <div className="h-60 animate-pulse rounded-2xl border border-[#ece3d0] bg-[#faf5ea]/60" />
        ) : (
          <form
            onSubmit={handleSave}
            className="rounded-2xl border border-[#ece3d0] bg-white p-6 sm:p-8 shadow-xs space-y-6"
          >
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="rounded-xl border border-[#ece3d0] bg-[#fcfbf8] p-4 space-y-2">
                <p className="flex items-center gap-1.5 text-xs font-semibold text-[#79543B]">
                  <Mail className="h-3.5 w-3.5" />
                  <span>{t.web.landing.emailLabel}</span>
                </p>
                <p className="text-sm font-semibold text-[#222222]">
                  {profile?.email || 'Not provided'}
                </p>
                <p className="inline-flex items-center gap-1 text-[11px] font-medium text-[#244B35]">
                  <ShieldCheck className="h-3.5 w-3.5" />
                  <span>{profile?.emailVerifiedAt ? 'Verified email' : 'Pending email verification'}</span>
                </p>
                {profile?.email && !profile.emailVerifiedAt && accessToken && (
                  <div className="pt-1 flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={resendingVerification}
                      onClick={() => {
                        setErrorMsg(null);
                        setStatusMsg(null);
                        setResendingVerification(true);
                        void resendCustomerEmailVerification(accessToken)
                          .then(() => {
                            setStatusMsg(
                              'Verification email queued. Open the link in your inbox or paste the token on Verify Email.',
                            );
                          })
                          .catch((err) => {
                            setErrorMsg(
                              err instanceof Error ? err.message : 'Unable to send verification email',
                            );
                          })
                          .finally(() => setResendingVerification(false));
                      }}
                      className="rounded-full border border-[#244B35]/30 bg-white px-3 py-1 text-[11px] font-semibold text-[#244B35] hover:bg-[#eef3e8] disabled:opacity-50"
                    >
                      {resendingVerification ? 'Sending...' : 'Resend verification email'}
                    </button>
                    <Link
                      href={`/${locale}/verify-email`}
                      className="text-[11px] font-semibold text-[#518a36] hover:underline"
                    >
                      Have a token?
                    </Link>
                  </div>
                )}
              </div>

              <div className="rounded-xl border border-[#ece3d0] bg-[#fcfbf8] p-4 space-y-2">
                <p className="flex items-center gap-1.5 text-xs font-semibold text-[#79543B]">
                  <Phone className="h-3.5 w-3.5" />
                  <span>{t.web.landing.phoneOptionalLabel}</span>
                </p>
                <p className="text-sm font-semibold text-[#222222]">
                  {profile?.phone || 'Not linked'}
                </p>
                {profile?.phoneVerifiedAt && (
                  <p className="text-[11px] font-medium text-[#244B35]">Verified via OTP</p>
                )}
                {profile?.phoneEditable && accessToken ? (
                  phoneStep === 'idle' ? (
                    <button
                      type="button"
                      onClick={() => {
                        setPhoneStep('edit');
                        setNextPhone(profile.phone || '+91');
                        setPhoneOtp('');
                        setErrorMsg(null);
                      }}
                      className="rounded-full border border-[#244B35]/30 bg-white px-3 py-1 text-[11px] font-semibold text-[#244B35] hover:bg-[#eef3e8]"
                    >
                      Change phone via OTP
                    </button>
                  ) : (
                    <div className="space-y-2 pt-1">
                      <input
                        type="tel"
                        placeholder="+919876543210"
                        value={nextPhone}
                        disabled={phoneBusy || phoneStep === 'otp'}
                        onChange={(e) => setNextPhone(e.target.value)}
                        className="h-9 w-full rounded-lg border border-[#dcd4c3] bg-white px-2.5 text-xs text-[#222222]"
                      />
                      {phoneStep === 'otp' && (
                        <input
                          type="text"
                          inputMode="numeric"
                          placeholder="Enter 6-digit OTP"
                          value={phoneOtp}
                          onChange={(e) => setPhoneOtp(e.target.value)}
                          className="h-9 w-full rounded-lg border border-[#dcd4c3] bg-white px-2.5 text-xs text-[#222222]"
                        />
                      )}
                      <div className="flex flex-wrap gap-2">
                        {phoneStep === 'edit' ? (
                          <button
                            type="button"
                            disabled={phoneBusy}
                            onClick={() => {
                              setErrorMsg(null);
                              setStatusMsg(null);
                              setPhoneBusy(true);
                              void requestCustomerPhoneChangeOtp(accessToken, nextPhone.trim())
                                .then(() => {
                                  setPhoneStep('otp');
                                  setStatusMsg('OTP sent to your new mobile number.');
                                })
                                .catch((err) => {
                                  setErrorMsg(err instanceof Error ? err.message : 'Unable to send OTP');
                                })
                                .finally(() => setPhoneBusy(false));
                            }}
                            className="rounded-full bg-[#244B35] px-3 py-1 text-[11px] font-semibold text-white hover:bg-[#1b3827] disabled:opacity-50"
                          >
                            {phoneBusy ? 'Sending...' : 'Send OTP'}
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled={phoneBusy}
                            onClick={() => {
                              setErrorMsg(null);
                              setStatusMsg(null);
                              setPhoneBusy(true);
                              void verifyCustomerPhoneChangeOtp(accessToken, {
                                phone: nextPhone.trim(),
                                otp: phoneOtp.trim(),
                              })
                                .then((updated) => {
                                  setProfile(updated);
                                  setPhoneStep('idle');
                                  setPhoneOtp('');
                                  setStatusMsg('Phone number updated and verified via OTP.');
                                })
                                .catch((err) => {
                                  setErrorMsg(err instanceof Error ? err.message : 'Invalid OTP');
                                })
                                .finally(() => setPhoneBusy(false));
                            }}
                            className="rounded-full bg-[#244B35] px-3 py-1 text-[11px] font-semibold text-white hover:bg-[#1b3827] disabled:opacity-50"
                          >
                            {phoneBusy ? 'Verifying...' : 'Verify OTP'}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            setPhoneStep('idle');
                            setPhoneOtp('');
                          }}
                          className="rounded-full border border-[#dcd4c3] bg-white px-3 py-1 text-[11px] font-semibold text-[#555555]"
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  )
                ) : (
                  <p className="text-[11px] text-[#717171]">{hub.phoneReadOnlyNote}</p>
                )}
              </div>
            </div>

            <div className="space-y-4">
              <div className="space-y-1.5">
                <label
                  htmlFor="account-full-name"
                  className="flex items-center gap-1.5 text-xs font-semibold text-[#25342B]"
                >
                  <User className="h-3.5 w-3.5 text-[#518a36]" />
                  <span>{t.web.landing.fullNameLabel}</span>
                </label>
                <input
                  id="account-full-name"
                  type="text"
                  required
                  minLength={2}
                  maxLength={120}
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className="h-11 w-full rounded-xl border border-[#dcd4c3] bg-white px-3.5 text-sm text-[#222222] focus:border-[#244B35] focus:outline-none focus:ring-2 focus:ring-[#D7A85B]/45"
                />
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="account-locale"
                  className="flex items-center gap-1.5 text-xs font-semibold text-[#25342B]"
                >
                  <Globe className="h-3.5 w-3.5 text-[#518a36]" />
                  <span>{t.common.languageLabel}</span>
                </label>
                <select
                  id="account-locale"
                  value={preferredLocale}
                  onChange={(e) => setPreferredLocale(e.target.value === 'ta' ? 'ta' : 'en')}
                  className="ttps-select h-11 w-full rounded-xl border border-[#dcd4c3] bg-white px-3.5 text-sm text-[#222222] focus:border-[#244B35] focus:outline-none"
                >
                  <option value="en">{t.common.languages.en}</option>
                  <option value="ta">{t.common.languages.ta}</option>
                </select>
              </div>
            </div>

            <div className="flex justify-end">
              <Button type="submit" variant="forest" size="md" disabled={saving}>
                <span>{hub.saveProfileCta}</span>
              </Button>
            </div>
          </form>
        )}
      </main>

      <CustomerMeadowFooter locale={locale} />
      <CustomerMobileBottomBar locale={locale} />
    </div>
  );
}
