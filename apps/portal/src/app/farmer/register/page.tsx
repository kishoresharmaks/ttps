'use client';

import { Button, Input, LayerCard } from '@cloudflare/kumo';
import { ArrowRightIcon, UserPlusIcon } from '@phosphor-icons/react';
import {
  FARMER_TERMS_VERSION,
  SupportedLocale,
  farmerRegisterSchema,
  getTranslations,
} from '@ttps/shared';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import type { FormEvent } from 'react';
import { useState } from 'react';
import { PortalHarvestCard } from '../../../components/FarmerMotion';
import { FarmerShell } from '../../../components/FarmerShell';
import { ConsoleAlert, ConsolePasswordField } from '../../../components/KumoConsolePrimitives';
import { ApiErrorPayload, portalApiRequest, savePortalTokens } from '../../../lib/portal-api';

function RegisterForm({
  locale,
  onSuccess,
}: {
  locale: SupportedLocale;
  onSuccess: () => void;
}) {
  const t = getTranslations(locale);
  const router = useRouter();
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [bio, setBio] = useState('');
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setErrorMsg(null);

    if (!phone.trim() && !email.trim()) {
      setErrorMsg(t.farmerPortal.messages.missingIdentifierError);
      return;
    }

    if (!acceptedTerms) {
      setErrorMsg(t.farmerPortal.messages.termsRequiredError);
      return;
    }

    const payload = {
      phone: phone.trim() || undefined,
      email: email.trim() || undefined,
      password,
      fullName: fullName.trim() || undefined,
      displayName: displayName.trim(),
      bio: bio.trim() || undefined,
      acceptedTerms: true as const,
      termsVersion: FARMER_TERMS_VERSION,
      preferredLocale: locale,
    };

    const parsed = farmerRegisterSchema.safeParse(payload);
    if (!parsed.success) {
      setErrorMsg(parsed.error.issues[0]?.message ?? t.farmerPortal.messages.unexpectedError);
      return;
    }

    setSubmitting(true);
    try {
      const res = await portalApiRequest<{ accessToken: string; refreshToken: string }>(
        '/farmer/register',
        { method: 'POST', body: parsed.data },
      );
      savePortalTokens({ accessToken: res.accessToken, refreshToken: res.refreshToken });
      onSuccess();
      router.push('/farmer');
    } catch (err) {
      const apiErr = err as ApiErrorPayload;
      if (apiErr.status === 409) {
        setErrorMsg(t.farmerPortal.messages.duplicateContactError);
      } else {
        setErrorMsg(apiErr.message || t.farmerPortal.messages.unexpectedError);
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="grid items-start gap-6 lg:grid-cols-[0.85fr_1.15fr]">
      <PortalHarvestCard
        eyebrow={t.farmerPortal.eyebrow}
        title={t.farmerPortal.ui.farmerHighlightTitle}
        subtitle={t.farmerPortal.ui.farmerHighlightDesc}
      />

      <LayerCard>
        <LayerCard.Secondary className="flex items-center gap-2 text-sm font-semibold text-kumo-strong">
          <UserPlusIcon size={18} weight="duotone" className="text-emerald-700" />
          <span>{t.farmerPortal.registerTitle}</span>
        </LayerCard.Secondary>
        <LayerCard.Primary className="space-y-4">
          <p className="text-sm text-kumo-subtle">{t.farmerPortal.registerSubtitle}</p>

          {errorMsg && <ConsoleAlert variant="error" description={errorMsg} />}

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
              <Input
                label={t.farmerPortal.fields.phone}
                type="tel"
                placeholder={t.farmerPortal.fields.phonePlaceholder}
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
              />
              <Input
                label={t.farmerPortal.fields.email}
                type="email"
                placeholder={t.farmerPortal.fields.emailPlaceholder}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </div>

            <ConsolePasswordField
              label={`${t.farmerPortal.fields.password} *`}
              required
              minLength={8}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />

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

            <label className="flex items-start gap-2.5 rounded-lg border border-kumo-fill bg-kumo-elevated p-3 text-sm text-kumo-default">
              <input
                type="checkbox"
                checked={acceptedTerms}
                onChange={(e) => setAcceptedTerms(e.target.checked)}
                className="mt-1 h-4 w-4 rounded border-kumo-fill accent-emerald-700"
              />
              <span>{t.farmerPortal.fields.acceptTerms}</span>
            </label>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
              <Link
                href="/farmer/login"
                className="text-sm font-medium text-emerald-700 hover:underline"
              >
                {t.farmerPortal.goToLogin}
              </Link>
              <Button type="submit" variant="primary" disabled={submitting} loading={submitting}>
                <span>
                  {submitting
                    ? t.farmerPortal.actions.submitting
                    : t.farmerPortal.actions.registerSubmit}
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

export default function FarmerRegisterPage() {
  return (
    <FarmerShell>
      {({ locale, refreshAuth }) => <RegisterForm locale={locale} onSuccess={refreshAuth} />}
    </FarmerShell>
  );
}
