'use client';

import { Badge, Button, Input, LayerCard } from '@cloudflare/kumo';
import { ArrowLeftIcon, EnvelopeSimpleIcon, LockKeyIcon, UserCircleIcon } from '@phosphor-icons/react';
import {
  SUPPORTED_LOCALES,
  SupportedLocale,
  getTranslations,
  updateFarmerProfileSchema,
} from '@ttps/shared';
import type { FormEvent } from 'react';
import { useEffect, useState } from 'react';
import { FarmerShell } from '../../../components/FarmerShell';
import { PayoutProfileCard } from '../../../components/PayoutProfileCard';
import {
  ConsoleAlert,
  ConsoleLinkButton,
  ConsoleLoading,
  ConsolePageHeader,
} from '../../../components/KumoConsolePrimitives';
import { ApiErrorPayload, portalApiRequest } from '../../../lib/portal-api';

interface FarmerProfileResponse {
  user: {
    id: string;
    email: string | null;
    phone: string | null;
    fullName: string | null;
    preferredLocale: SupportedLocale;
    emailVerified: boolean;
    phoneVerified: boolean;
  };
  profile: {
    displayName: string;
    bio: string | null;
    termsAcceptedAt: string | null;
    termsVersion: string | null;
  };
}

function ProfileEditor({
  locale,
  accessToken,
  onLocaleChange,
}: {
  locale: SupportedLocale;
  accessToken: string | null;
  onLocaleChange: (next: SupportedLocale) => void;
}) {
  const t = getTranslations(locale);
  const [loadedToken, setLoadedToken] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [displayName, setDisplayName] = useState('');
  const [fullName, setFullName] = useState('');
  const [bio, setBio] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [preferredLocale, setPreferredLocale] = useState<SupportedLocale>('en');
  const [emailVerified, setEmailVerified] = useState(false);
  const [phoneVerified, setPhoneVerified] = useState(false);
  const [resendingVerify, setResendingVerify] = useState(false);
  const [termsAcceptedAt, setTermsAcceptedAt] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!accessToken) return;
    let cancelled = false;

    portalApiRequest<FarmerProfileResponse>('/farmer/profile', { accessToken })
      .then((res) => {
        if (cancelled) return;
        setDisplayName(res.profile.displayName);
        setFullName(res.user.fullName ?? '');
        setBio(res.profile.bio ?? '');
        setPhone(res.user.phone ?? '');
        setEmail(res.user.email ?? '');
        setPreferredLocale(res.user.preferredLocale);
        setEmailVerified(Boolean(res.user.emailVerified));
        setPhoneVerified(Boolean(res.user.phoneVerified));
        setTermsAcceptedAt(res.profile.termsAcceptedAt);
        setErrorMsg(null);
        setLoadedToken(accessToken);
      })
      .catch((err: ApiErrorPayload) => {
        if (cancelled) return;
        setErrorMsg(
          err.status === 401 || err.status === 403
            ? t.farmerPortal.messages.permissionDenied
            : t.farmerPortal.messages.unexpectedError,
        );
        setLoadedToken(accessToken);
      });

    return () => {
      cancelled = true;
    };
  }, [accessToken, t.farmerPortal.messages.permissionDenied, t.farmerPortal.messages.unexpectedError]);

  const loading = Boolean(accessToken) && loadedToken !== accessToken;

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (!accessToken) return;
    setErrorMsg(null);
    setSuccessMsg(null);

    const payload = {
      displayName: displayName.trim(),
      fullName: fullName.trim() || null,
      bio: bio.trim() || null,
      phone: phone.trim() || null,
      email: email.trim() || null,
      preferredLocale,
    };

    const parsed = updateFarmerProfileSchema.safeParse(payload);
    if (!parsed.success) {
      setErrorMsg(parsed.error.issues[0]?.message ?? t.farmerPortal.messages.unexpectedError);
      return;
    }

    setSaving(true);
    try {
      const updated = await portalApiRequest<FarmerProfileResponse>('/farmer/profile', {
        method: 'PATCH',
        accessToken,
        body: parsed.data,
      });
      setEmailVerified(Boolean(updated.user.emailVerified));
      setPhoneVerified(Boolean(updated.user.phoneVerified));
      onLocaleChange(updated.user.preferredLocale);
      setSuccessMsg(t.farmerPortal.messages.profileSaved);
    } catch (err) {
      const apiErr = err as ApiErrorPayload;
      if (apiErr.status === 409) {
        setErrorMsg(t.farmerPortal.messages.duplicateContactError);
      } else {
        setErrorMsg(apiErr.message || t.farmerPortal.messages.unexpectedError);
      }
    } finally {
      setSaving(false);
    }
  }

  if (!accessToken) {
    return (
      <ConsolePageHeader
        eyebrow={t.farmerPortal.eyebrow}
        title={t.farmerPortal.profileTitle}
        subtitle={t.farmerPortal.signInPrompt}
        icon={<UserCircleIcon size={20} weight="duotone" />}
        actions={
          <ConsoleLinkButton href="/farmer/login" variant="primary">
            {t.farmerPortal.goToLogin}
          </ConsoleLinkButton>
        }
      />
    );
  }

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <ConsolePageHeader
        eyebrow={t.farmerPortal.eyebrow}
        title={t.farmerPortal.profileTitle}
        subtitle={t.farmerPortal.profileSubtitle}
        icon={<UserCircleIcon size={20} weight="duotone" />}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <ConsoleLinkButton href="/farmer/security" variant="secondary">
              <LockKeyIcon size={14} weight="duotone" />
              <span>Password &amp; Security</span>
            </ConsoleLinkButton>
            <ConsoleLinkButton href="/farmer" variant="secondary">
              <ArrowLeftIcon size={14} />
              <span>{t.farmerPortal.farms.backToDashboard}</span>
            </ConsoleLinkButton>
          </div>
        }
      />

      <LayerCard>
        <LayerCard.Secondary className="text-sm font-semibold text-kumo-strong">
          {t.farmerPortal.profileTitle}
        </LayerCard.Secondary>
        <LayerCard.Primary className="space-y-4">
          {loading && <ConsoleLoading label={t.common.loading} />}
          {errorMsg && <ConsoleAlert variant="error" description={errorMsg} />}
          {successMsg && <ConsoleAlert variant="success" description={successMsg} />}

          {!loading && (
            <form onSubmit={handleSubmit} className="space-y-4">
              <Input
                label={`${t.farmerPortal.fields.displayName} *`}
                type="text"
                required
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
              />

              <Input
                label={t.farmerPortal.fields.fullName}
                type="text"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
              />

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-kumo-strong">
                      {t.farmerPortal.fields.phone}
                    </span>
                    {phone && (
                      <Badge variant={phoneVerified ? 'green' : 'neutral'}>
                        {phoneVerified ? 'Phone Verified' : 'Not Verified'}
                      </Badge>
                    )}
                  </div>
                  <Input
                    type="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-kumo-strong">
                      {t.farmerPortal.fields.email}
                    </span>
                    {email && (
                      <Badge variant={emailVerified ? 'green' : 'orange'}>
                        {emailVerified ? 'Email Verified' : 'Verification Pending'}
                      </Badge>
                    )}
                  </div>
                  <Input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                  />
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs text-kumo-subtle">
                      {t.farmerPortal.summary.emailPrivacyNote}
                    </p>
                    {email && !emailVerified && (
                      <Button
                        type="button"
                        size="xs"
                        variant="outline"
                        loading={resendingVerify}
                        disabled={resendingVerify}
                        icon={<EnvelopeSimpleIcon size={13} />}
                        onClick={async () => {
                          if (!accessToken) return;
                          setResendingVerify(true);
                          setErrorMsg(null);
                          setSuccessMsg(null);
                          try {
                            await portalApiRequest('/auth/email-verification/resend', {
                              method: 'POST',
                              accessToken,
                            });
                            setSuccessMsg('Verification link sent to your email address.');
                          } catch (err) {
                            setErrorMsg(
                              (err as ApiErrorPayload).message ||
                                'Unable to send verification email right now.'
                            );
                          } finally {
                            setResendingVerify(false);
                          }
                        }}
                      >
                        Resend Verify Link
                      </Button>
                    )}
                  </div>
                </div>
              </div>

              <div className="space-y-1">
                <label className="block text-sm font-medium text-kumo-strong">
                  {t.farmerPortal.fields.bio}
                </label>
                <textarea
                  rows={3}
                  value={bio}
                  onChange={(e) => setBio(e.target.value)}
                  className="w-full rounded-lg border border-kumo-fill bg-kumo-base px-3 py-2 text-sm text-kumo-default outline-none focus:border-emerald-700"
                />
              </div>

              <div className="space-y-1">
                <label className="block text-sm font-medium text-kumo-strong">
                  {t.farmerPortal.fields.preferredLocale}
                </label>
                <select
                  value={preferredLocale}
                  onChange={(e) => setPreferredLocale(e.target.value as SupportedLocale)}
                  className="w-full rounded-lg border border-kumo-fill bg-kumo-base px-3 py-2 text-sm text-kumo-default outline-none focus:border-emerald-700"
                >
                  {SUPPORTED_LOCALES.map((loc) => (
                    <option key={loc} value={loc}>
                      {t.common.languages[loc]}
                    </option>
                  ))}
                </select>
              </div>

              {termsAcceptedAt && (
                <p className="text-xs text-kumo-subtle">
                  {t.farmerPortal.summary.termsAccepted}:{' '}
                  {new Date(termsAcceptedAt).toLocaleDateString()}
                </p>
              )}

              <div className="flex justify-end pt-2">
                <Button type="submit" variant="primary" disabled={saving} loading={saving}>
                  {saving ? t.farmerPortal.actions.saving : t.farmerPortal.actions.saveProfile}
                </Button>
              </div>
            </form>
          )}
        </LayerCard.Primary>
      </LayerCard>

      <PayoutProfileCard accessToken={accessToken} />
    </div>
  );
}

export default function FarmerProfilePage() {
  return (
    <FarmerShell>
      {({ locale, accessToken, onLocaleChange }) => (
        <ProfileEditor
          locale={locale}
          accessToken={accessToken}
          onLocaleChange={onLocaleChange}
        />
      )}
    </FarmerShell>
  );
}
