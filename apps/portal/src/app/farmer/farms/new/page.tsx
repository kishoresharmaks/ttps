'use client';

import { Button, Input, LayerCard } from '@cloudflare/kumo';
import { ArrowLeftIcon, ArrowRightIcon, PlusCircleIcon } from '@phosphor-icons/react';
import {
  SupportedLocale,
  createFarmDraftSchema,
  getTranslations,
  pickBilingualText,
} from '@ttps/shared';
import { useRouter } from 'next/navigation';
import type { FormEvent } from 'react';
import { useEffect, useState } from 'react';
import { FarmerShell } from '../../../../components/FarmerShell';
import {
  FarmCoordinatesInputs,
  parseOptionalCoord,
} from '../../../../components/FarmCoordinatesInputs';
import {
  ConsoleAlert,
  ConsoleLinkButton,
  ConsoleLoading,
  ConsolePageHeader,
} from '../../../../components/KumoConsolePrimitives';
import { ApiErrorPayload, portalApiRequest } from '../../../../lib/portal-api';

interface EligibleDistrict {
  id: string;
  code: string;
  nameEn: string;
  nameTa: string;
  state: 'ONBOARDING' | 'LIVE';
}

function NewFarmDraftForm({
  locale,
  accessToken,
}: {
  locale: SupportedLocale;
  accessToken: string | null;
}) {
  const t = getTranslations(locale);
  const router = useRouter();
  const [districts, setDistricts] = useState<EligibleDistrict[]>([]);
  const [loadedToken, setLoadedToken] = useState<string | null>(null);
  const [districtId, setDistrictId] = useState('');
  const [name, setName] = useState('');
  const [nameTa, setNameTa] = useState('');
  const [ownerRelationship, setOwnerRelationship] = useState('');
  const [city, setCity] = useState('');
  const [villageArea, setVillageArea] = useState('');
  const [latitude, setLatitude] = useState('');
  const [longitude, setLongitude] = useState('');
  const [story, setStory] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!accessToken) return;
    let cancelled = false;

    portalApiRequest<EligibleDistrict[]>('/districts/onboarding', { accessToken })
      .then((res) => {
        if (cancelled) return;
        setDistricts(res);
        setDistrictId((prev) => prev || res[0]?.id || '');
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

    const parsedLat = parseOptionalCoord(latitude);
    const parsedLng = parseOptionalCoord(longitude);
    const payload = {
      districtId,
      name: name.trim() || undefined,
      nameTa: nameTa.trim() || undefined,
      ownerRelationship: ownerRelationship.trim() || undefined,
      city: city.trim() || undefined,
      villageArea: villageArea.trim() || undefined,
      ...(parsedLat !== null ? { latitude: parsedLat } : {}),
      ...(parsedLng !== null ? { longitude: parsedLng } : {}),
      story: story.trim() || undefined,
    };

    const parsed = createFarmDraftSchema.safeParse(payload);
    if (!parsed.success) {
      setErrorMsg(parsed.error.issues[0]?.message ?? t.farmerPortal.messages.unexpectedError);
      return;
    }

    setSubmitting(true);
    try {
      const created = await portalApiRequest<{ id: string }>('/farmer/farms', {
        method: 'POST',
        accessToken,
        body: parsed.data,
      });
      router.push(`/farmer/farms/${created.id}`);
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
        eyebrow={t.farmerPortal.eyebrow}
        title={t.farmerPortal.farms.newFarmTitle}
        subtitle={t.farmerPortal.signInPrompt}
        icon={<PlusCircleIcon size={20} weight="duotone" />}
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
        title={t.farmerPortal.farms.newFarmTitle}
        subtitle={t.farmerPortal.farms.newFarmSubtitle}
        icon={<PlusCircleIcon size={20} weight="duotone" />}
        actions={
          <ConsoleLinkButton href="/farmer" variant="secondary">
            <ArrowLeftIcon size={14} />
            <span>{t.farmerPortal.farms.backToDashboard}</span>
          </ConsoleLinkButton>
        }
      />

      <LayerCard>
        <LayerCard.Secondary className="text-sm font-semibold text-kumo-strong">
          {t.farmerPortal.farms.newFarmTitle}
        </LayerCard.Secondary>
        <LayerCard.Primary className="space-y-4">
          {loading && <ConsoleLoading label={t.common.loading} />}
          {errorMsg && <ConsoleAlert variant="error" description={errorMsg} />}

          {!loading && districts.length === 0 ? (
            <ConsoleAlert
              variant="alert"
              description={t.farmerPortal.farms.noEligibleDistricts}
            />
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="space-y-1">
                <label className="block text-sm font-medium text-kumo-strong">
                  {t.farmerPortal.farms.fields.district} *
                </label>
                <select
                  required
                  value={districtId}
                  onChange={(e) => setDistrictId(e.target.value)}
                  className="w-full rounded-lg border border-kumo-fill bg-kumo-base px-3 py-2 text-sm text-kumo-default outline-none focus:border-emerald-700"
                >
                  {districts.map((d) => (
                    <option key={d.id} value={d.id}>
                      {pickBilingualText({ en: d.nameEn, ta: d.nameTa }, locale)} (
                      {t.common.districtStates[d.state]})
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <Input
                  label={t.farmerPortal.farms.fields.nameEn}
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
                <Input
                  label={t.farmerPortal.farms.fields.nameTa}
                  type="text"
                  value={nameTa}
                  onChange={(e) => setNameTa(e.target.value)}
                />
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <Input
                  label={t.farmerPortal.farms.fields.city}
                  type="text"
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                />
                <Input
                  label={t.farmerPortal.farms.fields.villageArea}
                  type="text"
                  value={villageArea}
                  onChange={(e) => setVillageArea(e.target.value)}
                />
              </div>

              <FarmCoordinatesInputs
                latitude={latitude}
                longitude={longitude}
                onLatitudeChange={setLatitude}
                onLongitudeChange={setLongitude}
              />

              <Input
                label={t.farmerPortal.farms.fields.ownerRelationship}
                type="text"
                value={ownerRelationship}
                onChange={(e) => setOwnerRelationship(e.target.value)}
              />

              <div className="space-y-1">
                <label className="block text-sm font-medium text-kumo-strong">
                  {t.farmerPortal.farms.fields.storyEn}
                </label>
                <textarea
                  rows={3}
                  value={story}
                  onChange={(e) => setStory(e.target.value)}
                  className="w-full rounded-lg border border-kumo-fill bg-kumo-base px-3 py-2 text-sm text-kumo-default outline-none focus:border-emerald-700"
                />
              </div>

              <div className="flex justify-end pt-2">
                <Button type="submit" variant="primary" disabled={submitting} loading={submitting}>
                  <span>
                    {submitting
                      ? t.farmerPortal.farms.actions.creating
                      : t.farmerPortal.farms.actions.createDraft}
                  </span>
                  <ArrowRightIcon size={14} />
                </Button>
              </div>
            </form>
          )}
        </LayerCard.Primary>
      </LayerCard>
    </div>
  );
}

export default function NewFarmDraftPage() {
  return (
    <FarmerShell>
      {({ locale, accessToken }) => (
        <NewFarmDraftForm locale={locale} accessToken={accessToken} />
      )}
    </FarmerShell>
  );
}
