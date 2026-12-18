'use client';

import { Button, Surface } from '@cloudflare/kumo';
import {
  ArrowLeftIcon,
  CalendarCheckIcon,
  ClockIcon,
  EyeIcon,
  ImagesIcon,
  PencilSimpleIcon,
  SparkleIcon,
  TractorIcon,
  UsersThreeIcon,
} from '@phosphor-icons/react';
import { FarmStatus, SupportedLocale, getTranslations, pickBilingualText } from '@ttps/shared';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import {
  ApiErrorPayload,
  portalApiRequest,
} from '../lib/portal-api';
import {
  ConsoleAlert,
  ConsoleLinkButton,
  ConsolePageHeader,
  FarmStatusBadge,
} from './KumoConsolePrimitives';

export type FarmerFarmTabKey =
  | 'details'
  | 'offerings'
  | 'photos'
  | 'support'
  | 'slots'
  | 'bookings'
  | 'preview';

export interface FarmerFarmHeaderData {
  id: string;
  name: string;
  nameTa: string | null;
  status: FarmStatus;
  district: { id: string; nameEn: string; nameTa: string };
}

interface FarmStatusMinimal {
  canFarmerResume: boolean;
}

export function FarmerFarmHeader({
  farmId,
  locale,
  accessToken,
  activeTab,
  initialFarm,
  onFarmUpdated,
}: {
  farmId: string;
  locale: SupportedLocale;
  accessToken: string | null;
  activeTab: FarmerFarmTabKey;
  initialFarm?: FarmerFarmHeaderData | null;
  onFarmUpdated?: () => void;
}) {
  const t = getTranslations(locale);
  const router = useRouter();
  const [loadedFarm, setLoadedFarm] = useState<FarmerFarmHeaderData | null>(null);
  const [statusMeta, setStatusMeta] = useState<FarmStatusMinimal | null>(null);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionSuccess, setActionSuccess] = useState<string | null>(null);

  useEffect(() => {
    if (!accessToken || !farmId) return;
    let active = true;
    Promise.all([
      initialFarm
        ? Promise.resolve(initialFarm)
        : portalApiRequest<FarmerFarmHeaderData>(`/farmer/farms/${farmId}`, { accessToken }),
      portalApiRequest<FarmStatusMinimal>(`/farmer/farms/${farmId}/status`, { accessToken }).catch(
        () => null
      ),
    ])
      .then(([farmRes, statusRes]) => {
        if (!active) return;
        setLoadedFarm(farmRes);
        if (statusRes) setStatusMeta(statusRes);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [accessToken, farmId, initialFarm]);

  const farm = initialFarm ?? loadedFarm;

  async function handleLifecycle(action: 'pause' | 'resume' | 'resubmit-draft') {
    if (!accessToken) return;
    setBusy(true);
    setActionError(null);
    setActionSuccess(null);
    try {
      if (action === 'resubmit-draft') {
        const cloned = await portalApiRequest<{ id: string }>(
          `/farmer/farms/${farmId}/resubmit-draft`,
          { method: 'POST', accessToken }
        );
        router.push(`/farmer/farms/${cloned.id}`);
        return;
      }
      await portalApiRequest(`/farmer/farms/${farmId}/${action}`, {
        method: 'POST',
        accessToken,
      });
      const [updatedFarm, updatedStatus] = await Promise.all([
        portalApiRequest<FarmerFarmHeaderData>(`/farmer/farms/${farmId}`, { accessToken }),
        portalApiRequest<FarmStatusMinimal>(`/farmer/farms/${farmId}/status`, { accessToken }).catch(
          () => null
        ),
      ]);
      setLoadedFarm(updatedFarm);
      if (updatedStatus) setStatusMeta(updatedStatus);
      setActionSuccess(
        action === 'pause'
          ? t.farmerPortal.farms.messages.farmPaused
          : t.farmerPortal.farms.messages.farmResumed
      );
      onFarmUpdated?.();
    } catch (err) {
      setActionError(
        (err as ApiErrorPayload).message || t.farmerPortal.messages.unexpectedError
      );
    } finally {
      setBusy(false);
    }
  }

  const tabs: Array<{ key: FarmerFarmTabKey; href: string; label: string; Icon: typeof PencilSimpleIcon }> = [
    { key: 'details', href: `/farmer/farms/${farmId}`, label: 'Details & Location', Icon: PencilSimpleIcon },
    { key: 'offerings', href: `/farmer/farms/${farmId}/offerings`, label: 'Activities & Food', Icon: SparkleIcon },
    { key: 'photos', href: `/farmer/farms/${farmId}/photos`, label: 'Photos & Media', Icon: ImagesIcon },
    { key: 'support', href: `/farmer/farms/${farmId}/support`, label: 'Coordinator & History', Icon: UsersThreeIcon },
    { key: 'slots', href: `/farmer/farms/${farmId}/slots`, label: 'Packages & Slots', Icon: ClockIcon },
    { key: 'bookings', href: `/farmer/farms/${farmId}/bookings`, label: 'Bookings', Icon: CalendarCheckIcon },
    { key: 'preview', href: `/farmer/farms/${farmId}/preview`, label: t.farmerPortal.ui.previewCta, Icon: EyeIcon },
  ];

  return (
    <div className="space-y-3">
      <ConsolePageHeader
        eyebrow={
          farm
            ? pickBilingualText({ en: farm.district.nameEn, ta: farm.district.nameTa }, locale)
            : t.farmerPortal.ui.workspaceEyebrow
        }
        title={farm ? pickBilingualText({ en: farm.name, ta: farm.nameTa }, locale) : 'Farm Workspace'}
        subtitle={t.farmerPortal.ui.farmerHighlightDesc}
        icon={<TractorIcon size={20} weight="duotone" />}
        meta={
          farm && (
            <FarmStatusBadge status={farm.status} label={t.farmerPortal.farms.statuses[farm.status]} />
          )
        }
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <ConsoleLinkButton href="/farmer" variant="secondary">
              <ArrowLeftIcon size={14} />
              <span>{t.farmerPortal.farms.backToDashboard}</span>
            </ConsoleLinkButton>
            {farm && (farm.status === 'DRAFT' || farm.status === 'CORRECTION_REQUESTED') && (
              <ConsoleLinkButton href={`/farmer/farms/${farmId}/preview`} variant="primary">
                <EyeIcon size={14} weight="duotone" />
                <span>{t.farmerPortal.farms.actions.previewAndSubmit}</span>
              </ConsoleLinkButton>
            )}
            {farm?.status === 'PUBLISHED' && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={busy}
                onClick={() => void handleLifecycle('pause')}
              >
                {t.farmerPortal.farms.actions.pauseListing}
              </Button>
            )}
            {farm?.status === 'PAUSED' && statusMeta?.canFarmerResume && (
              <Button
                type="button"
                size="sm"
                variant="primary"
                disabled={busy}
                onClick={() => void handleLifecycle('resume')}
              >
                {t.farmerPortal.farms.actions.resumeListing}
              </Button>
            )}
            {farm?.status === 'REJECTED' && (
              <>
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  disabled={busy}
                  onClick={() => void handleLifecycle('resubmit-draft')}
                >
                  {t.farmerPortal.farms.actions.createNewDraftCopy}
                </Button>
                <ConsoleLinkButton href="/farmer/support" variant="primary">
                  <span>Appeal Decision</span>
                </ConsoleLinkButton>
              </>
            )}
            {farm?.status === 'SUSPENDED' && (
              <ConsoleLinkButton href="/farmer/support" variant="primary">
                <span>Appeal Pause / Ask Help</span>
              </ConsoleLinkButton>
            )}
          </div>
        }
      />

      <Surface
        as="nav"
        aria-label="Farm management sections"
        className="flex flex-wrap items-center gap-1.5 rounded-xl border border-kumo-fill bg-kumo-base px-3 py-2"
      >
        {tabs.map(({ key, href, label, Icon }) => {
          const isActive = activeTab === key;
          return (
            <Link
              key={key}
              href={href}
              aria-current={isActive ? 'page' : undefined}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                isActive
                  ? 'bg-emerald-700 text-white shadow-xs'
                  : 'text-kumo-default hover:bg-kumo-elevated hover:text-kumo-strong'
              }`}
            >
              <Icon size={14} weight="duotone" />
              <span>{label}</span>
            </Link>
          );
        })}
      </Surface>

      {actionError && <ConsoleAlert variant="error" description={actionError} />}
      {actionSuccess && <ConsoleAlert variant="success" description={actionSuccess} />}
    </div>
  );
}
