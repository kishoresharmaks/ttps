'use client';

import { Button, LayerCard, Surface } from '@cloudflare/kumo';
import {
  ArrowLeftIcon,
  CheckCircleIcon,
  EyeIcon,
  MapPinIcon,
  PaperPlaneTiltIcon,
  PhoneIcon,
} from '@phosphor-icons/react';
import {
  FarmStatus,
  SupportedLocale,
  getTranslations,
  pickBilingualText,
} from '@ttps/shared';
import { useParams, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { ReadinessRing } from '../../../../../components/FarmerMotion';
import { FarmerShell } from '../../../../../components/FarmerShell';
import {
  ConsoleAlert,
  ConsoleLinkButton,
  ConsoleLoading,
  ConsolePageHeader,
  FarmStatusBadge,
} from '../../../../../components/KumoConsolePrimitives';
import { ApiErrorPayload, portalApiRequest, resolveMediaUrl } from '../../../../../lib/portal-api';

type ReadinessMissingKey = 'missingName' | 'missingLocation' | 'missingPhoto' | 'closedDistrict';

interface PreviewResponse {
  farmId: string;
  slug: string;
  status: FarmStatus;
  readiness: {
    ready: boolean;
    missing: ReadinessMissingKey[];
  };
  preview: {
    name: string;
    nameTa: string | null;
    story: string | null;
    storyTa: string | null;
    description: string | null;
    descriptionTa: string | null;
    district: { nameEn: string; nameTa: string };
    address: string | null;
    villageArea: string | null;
    city: string | null;
    suggestedCapacity: number | null;
    approvedCapacity: number | null;
    publicContactPhone: string | null;
    publicContactWhatsapp: string | null;
    activities: Array<{ id: string; nameEn: string; nameTa: string | null }>;
    facilities: Array<{ id: string; nameEn: string; nameTa: string | null }>;
    foodItems: Array<{ id: string; nameEn: string; nameTa: string | null; mealType: string | null }>;
    media: Array<{ id: string; url: string; isCover: boolean }>;
  };
}

function FarmPreviewContent({
  locale,
  accessToken,
}: {
  locale: SupportedLocale;
  accessToken: string | null;
}) {
  const t = getTranslations(locale);
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const farmId = params.id;

  const [loadedKey, setLoadedKey] = useState<string | null>(null);
  const [data, setData] = useState<PreviewResponse | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const targetKey = accessToken ? `${accessToken}:${farmId}` : null;

  useEffect(() => {
    if (!accessToken || !farmId) return;
    let cancelled = false;
    const key = `${accessToken}:${farmId}`;

    portalApiRequest<PreviewResponse>(`/farmer/farms/${farmId}/preview`, { accessToken })
      .then((res) => {
        if (cancelled) return;
        setData(res);
        setErrorMsg(null);
        setLoadedKey(key);
      })
      .catch((err: ApiErrorPayload) => {
        if (cancelled) return;
        setErrorMsg(
          err.status === 401 || err.status === 403
            ? t.farmerPortal.messages.permissionDenied
            : err.message || t.farmerPortal.messages.unexpectedError,
        );
        setLoadedKey(key);
      });

    return () => {
      cancelled = true;
    };
  }, [
    accessToken,
    farmId,
    t.farmerPortal.messages.permissionDenied,
    t.farmerPortal.messages.unexpectedError,
  ]);

  const loading = Boolean(targetKey) && loadedKey !== targetKey;

  async function handleSubmitForVerification() {
    if (!accessToken || !farmId) return;
    setErrorMsg(null);
    setSubmitting(true);
    try {
      await portalApiRequest(`/farmer/farms/${farmId}/submit`, {
        method: 'POST',
        accessToken,
      });
      router.push(`/farmer/farms/${farmId}`);
    } catch (err) {
      const apiErr = err as ApiErrorPayload;
      setErrorMsg(apiErr.message || t.farmerPortal.messages.unexpectedError);
    } finally {
      setSubmitting(false);
    }
  }

  if (!accessToken) {
    return (
      <ConsolePageHeader
        eyebrow={t.farmerPortal.ui.previewCta}
        title={t.farmerPortal.farms.lifecycle.previewTitle}
        subtitle={t.farmerPortal.signInPrompt}
        icon={<EyeIcon size={20} weight="duotone" />}
        actions={
          <ConsoleLinkButton href="/farmer/login" variant="primary">
            {t.farmerPortal.goToLogin}
          </ConsoleLinkButton>
        }
      />
    );
  }

  if (loading) {
    return <ConsoleLoading label={t.common.loading} />;
  }

  if (!data) {
    return (
      <div className="space-y-4">
        <ConsoleLinkButton href={`/farmer/farms/${farmId}`} variant="secondary">
          <ArrowLeftIcon size={14} />
          <span>{t.farmerPortal.farms.openFarmButton}</span>
        </ConsoleLinkButton>
        {errorMsg && <ConsoleAlert variant="error" description={errorMsg} />}
      </div>
    );
  }

  const canSubmit =
    data.readiness.ready && (data.status === 'DRAFT' || data.status === 'CORRECTION_REQUESTED');
  const totalChecks = 4;
  const passedChecks = Math.max(0, totalChecks - data.readiness.missing.length);

  return (
    <div className="space-y-5">
      <ConsolePageHeader
        eyebrow={t.farmerPortal.ui.previewCta}
        title={t.farmerPortal.farms.lifecycle.previewTitle}
        subtitle={t.farmerPortal.farms.lifecycle.previewSubtitle}
        icon={<EyeIcon size={20} weight="duotone" />}
        meta={
          <FarmStatusBadge status={data.status} label={t.farmerPortal.farms.statuses[data.status]} />
        }
        actions={
          <ConsoleLinkButton href={`/farmer/farms/${farmId}`} variant="secondary">
            <ArrowLeftIcon size={14} />
            <span>{t.farmerPortal.farms.openFarmButton}</span>
          </ConsoleLinkButton>
        }
      />

      {errorMsg && <ConsoleAlert variant="error" description={errorMsg} />}

      <LayerCard>
        <LayerCard.Secondary className="text-sm font-semibold text-kumo-strong">
          {t.farmerPortal.farms.lifecycle.readinessTitle}
        </LayerCard.Secondary>
        <LayerCard.Primary className="space-y-4">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="space-y-2">
              {data.status === 'PUBLISHED' || data.status === 'APPROVED' ? (
                <p className="inline-flex items-center gap-1.5 text-sm font-medium text-emerald-700">
                  <CheckCircleIcon size={16} weight="fill" />
                  <span>
                    {data.status === 'PUBLISHED'
                      ? 'Verified & Published — all readiness checks passed and listing is live.'
                      : 'Verified & Approved — all readiness checks passed.'}
                  </span>
                </p>
              ) : data.readiness.ready ? (
                <p className="inline-flex items-center gap-1.5 text-sm font-medium text-emerald-700">
                  <CheckCircleIcon size={16} weight="fill" />
                  <span>{t.farmerPortal.farms.lifecycle.readyToSubmit}</span>
                </p>
              ) : (
                <div className="space-y-1.5">
                  <p className="text-sm font-medium text-amber-800">
                    {t.farmerPortal.farms.lifecycle.missingRequirements}
                  </p>
                  <ul className="list-disc pl-5 text-sm text-amber-800">
                    {data.readiness.missing.map((key) => (
                      <li key={key}>{t.farmerPortal.farms.lifecycle[key]}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
            <ReadinessRing
              percentage={Math.round((passedChecks / totalChecks) * 100)}
              label={t.farmerPortal.ui.readinessLabel}
            />
          </div>

          {(data.status === 'DRAFT' || data.status === 'CORRECTION_REQUESTED') && (
            <div className="pt-1">
              <Button
                type="button"
                variant="primary"
                disabled={!canSubmit || submitting}
                loading={submitting}
                onClick={handleSubmitForVerification}
              >
                <PaperPlaneTiltIcon size={15} weight="duotone" />
                <span>
                  {submitting
                    ? t.farmerPortal.farms.actions.submittingVerification
                    : t.farmerPortal.farms.actions.submitForVerification}
                </span>
              </Button>
            </div>
          )}
        </LayerCard.Primary>
      </LayerCard>

      <LayerCard>
        <LayerCard.Secondary className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-base font-semibold text-kumo-strong">
            {pickBilingualText({ en: data.preview.name, ta: data.preview.nameTa }, locale)}
          </span>
          <span className="inline-flex items-center gap-1 text-xs text-kumo-subtle">
            <MapPinIcon size={14} weight="duotone" />
            <span>
              {pickBilingualText(
                { en: data.preview.district.nameEn, ta: data.preview.district.nameTa },
                locale,
              )}
              {data.preview.city ? ` · ${data.preview.city}` : ''}
            </span>
          </span>
        </LayerCard.Secondary>
        <LayerCard.Primary className="space-y-5">
          {(data.preview.story || data.preview.storyTa) && (
            <p className="max-w-[65ch] text-sm leading-relaxed text-kumo-default">
              {pickBilingualText({ en: data.preview.story, ta: data.preview.storyTa }, locale)}
            </p>
          )}

          {data.preview.media.length > 0 && (
            <div className="grid gap-3.5 sm:grid-cols-3">
              {data.preview.media.map((photo) => (
                <div
                  key={photo.id}
                  className="overflow-hidden rounded-xl border border-kumo-fill bg-kumo-elevated"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={resolveMediaUrl(photo.url)}
                    alt=""
                    className="h-40 w-full object-cover"
                  />
                </div>
              ))}
            </div>
          )}

          <div className="border-t border-kumo-fill pt-4 text-sm">
            <Surface className="rounded-xl border border-kumo-fill bg-kumo-elevated p-4">
              <p className="inline-flex items-center gap-1.5 font-semibold text-kumo-strong">
                <PhoneIcon size={16} weight="duotone" className="text-emerald-700" />
                <span>{t.farmerPortal.farms.fields.publicContactPhone}</span>
              </p>
              <p className="mt-1 font-mono text-xs text-kumo-subtle">
                {data.preview.publicContactPhone ?? data.preview.publicContactWhatsapp ?? '—'}
              </p>
            </Surface>
          </div>
        </LayerCard.Primary>
      </LayerCard>
    </div>
  );
}

export default function FarmPreviewPage() {
  return (
    <FarmerShell>
      {({ locale, accessToken }) => (
        <FarmPreviewContent locale={locale} accessToken={accessToken} />
      )}
    </FarmerShell>
  );
}
