'use client';

import { Badge, LayerCard, Surface } from '@cloudflare/kumo';
import {
  ArrowRightIcon,
  CalendarCheckIcon,
  ChartBarIcon,
  CheckCircleIcon,
  ClockIcon,
  CompassIcon,
  EyeIcon,
  FileTextIcon,
  ImagesIcon,
  MapPinIcon,
  PlusCircleIcon,
  QrCodeIcon,
  SparkleIcon,
  TractorIcon,
} from '@phosphor-icons/react';
import { FarmStatus, SupportedLocale, getTranslations, pickBilingualText } from '@ttps/shared';
import { useEffect, useState } from 'react';
import { AnimatedStatNumber } from '../../components/FarmerMotion';
import { BookingDetailModal } from '../../components/BookingDetailModal';
import { FarmerShell } from '../../components/FarmerShell';
import {
  OwnerBookingsSummaryResponse,
  OwnerVisitsSummaryPanel,
} from '../../components/OwnerVisitsSummaryPanel';
import {
  ConsoleAlert,
  ConsoleEmpty,
  ConsoleLinkButton,
  ConsoleLoading,
  ConsolePageHeader,
  FarmStatusBadge,
} from '../../components/KumoConsolePrimitives';
import { ApiErrorPayload, portalApiRequest } from '../../lib/portal-api';

interface FarmerSummaryResponse {
  user: {
    id: string;
    email: string | null;
    phone: string | null;
    fullName: string | null;
    preferredLocale: SupportedLocale;
  };
  profile: {
    displayName: string;
    termsAcceptedAt: string | null;
  };
  farmSummary: {
    total: number;
    draft: number;
    submittedOrInReview: number;
    published: number;
  };
}

interface FarmListItem {
  id: string;
  name: string;
  nameTa: string | null;
  city: string | null;
  status: FarmStatus;
  suggestedCapacity: number | null;
  approvedCapacity: number | null;
  district: {
    id: string;
    nameEn: string;
    nameTa: string;
  };
  revisions?: Array<{ id: string }>;
}

interface FarmerAnalyticsResponse {
  totals: {
    farm_profile_viewed: number;
    call_clicked: number;
    whatsapp_clicked: number;
    directions_clicked: number;
    share_clicked: number;
  };
  perFarm: Array<{
    farmId: string;
    farmName: string;
    farm_profile_viewed: number;
    call_clicked: number;
    whatsapp_clicked: number;
    directions_clicked: number;
    share_clicked: number;
  }>;
}

function FarmerDashboardContent({
  locale,
  accessToken,
}: {
  locale: SupportedLocale;
  accessToken: string | null;
}) {
  const t = getTranslations(locale);
  const [reloadTick, setReloadTick] = useState(0);
  const [selectedBookingId, setSelectedBookingId] = useState<string | null>(null);
  const [fetchState, setFetchState] = useState<{
    token: string | null;
    data: FarmerSummaryResponse | null;
    farms: FarmListItem[];
    analytics: FarmerAnalyticsResponse | null;
    visitsSummary: OwnerBookingsSummaryResponse | null;
    error: string | null;
  }>({
    token: null,
    data: null,
    farms: [],
    analytics: null,
    visitsSummary: null,
    error: null,
  });

  useEffect(() => {
    if (!accessToken) {
      return;
    }

    let cancelled = false;
    Promise.all([
      portalApiRequest<FarmerSummaryResponse>('/farmer/profile', { accessToken }),
      portalApiRequest<FarmListItem[]>('/farmer/farms', { accessToken }),
      portalApiRequest<FarmerAnalyticsResponse>('/farmer/farms/analytics', { accessToken }).catch(
        () => null,
      ),
      portalApiRequest<OwnerBookingsSummaryResponse>('/owner/bookings/summary', {
        accessToken,
      }).catch(() => null),
    ])
      .then(([profileRes, farmsRes, analyticsRes, visitsSummaryRes]) => {
        if (!cancelled) {
          setFetchState({
            token: accessToken,
            data: profileRes,
            farms: farmsRes,
            analytics: analyticsRes,
            visitsSummary: visitsSummaryRes,
            error: null,
          });
        }
      })
      .catch((err: ApiErrorPayload) => {
        if (cancelled) return;
        const message =
          err.status === 401 || err.status === 403
            ? t.farmerPortal.messages.permissionDenied
            : t.farmerPortal.messages.unexpectedError;
        setFetchState({
          token: accessToken,
          data: null,
          farms: [],
          analytics: null,
          visitsSummary: null,
          error: message,
        });
      });

    return () => {
      cancelled = true;
    };
  }, [
    accessToken,
    reloadTick,
    t.farmerPortal.messages.permissionDenied,
    t.farmerPortal.messages.unexpectedError,
  ]);

  const loading = Boolean(accessToken) && fetchState.token !== accessToken;
  const data = accessToken && fetchState.token === accessToken ? fetchState.data : null;
  const farms = accessToken && fetchState.token === accessToken ? fetchState.farms : [];
  const analytics = accessToken && fetchState.token === accessToken ? fetchState.analytics : null;
  const visitsSummary =
    accessToken && fetchState.token === accessToken ? fetchState.visitsSummary : null;
  const errorMsg = accessToken && fetchState.token === accessToken ? fetchState.error : null;

  const publicWebUrl = process.env.NEXT_PUBLIC_WEB_URL || 'http://localhost:3000';

  return (
    <div className="space-y-5">
      <ConsolePageHeader
        eyebrow={t.farmerPortal.ui.workspaceEyebrow}
        title={t.farmerPortal.dashboardTitle}
        subtitle={t.farmerPortal.dashboardSubtitle}
        icon={<TractorIcon size={20} weight="duotone" />}
        meta={
          data && (
            <Badge variant="green">
              {data.profile.displayName} · {t.farmerPortal.summary.termsAccepted}
            </Badge>
          )
        }
        actions={
          data ? (
            <div className="flex flex-wrap items-center gap-2">
              <ConsoleLinkButton href="/farmer/bookings" variant="primary">
                <CalendarCheckIcon size={15} weight="duotone" />
                <span>All Bookings</span>
              </ConsoleLinkButton>
              <ConsoleLinkButton href="/farmer/qr" variant="secondary">
                <QrCodeIcon size={15} weight="duotone" />
                <span>QR Scanner</span>
              </ConsoleLinkButton>
              <ConsoleLinkButton href="/farmer/analytics" variant="secondary">
                <ChartBarIcon size={15} weight="duotone" />
                <span>Visitor Insights</span>
              </ConsoleLinkButton>
              <a
                href={`${publicWebUrl}/${locale}/farms`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex shrink-0 whitespace-nowrap items-center gap-1.5 rounded-lg border border-kumo-fill bg-kumo-base px-3.5 py-1.5 text-xs font-medium text-kumo-default transition hover:bg-kumo-elevated"
              >
                <CompassIcon size={15} weight="duotone" />
                <span>Public Website</span>
              </a>
            </div>
          ) : undefined
        }
      />

      <ConsoleAlert variant="info" description={t.farmerPortal.introNotice} />

      {!accessToken && (
        <LayerCard>
          <LayerCard.Secondary className="text-sm font-semibold text-kumo-strong">
            {t.farmerPortal.eyebrow}
          </LayerCard.Secondary>
          <LayerCard.Primary className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-sm text-kumo-default">{t.farmerPortal.signInPrompt}</p>
            <div className="flex flex-wrap gap-2.5">
              <ConsoleLinkButton href="/farmer/register" variant="secondary">
                <span>{t.farmerPortal.goToRegister}</span>
                <ArrowRightIcon size={14} />
              </ConsoleLinkButton>
              <ConsoleLinkButton href="/farmer/login" variant="primary">
                <span>{t.farmerPortal.goToLogin}</span>
              </ConsoleLinkButton>
            </div>
          </LayerCard.Primary>
        </LayerCard>
      )}

      {loading && <ConsoleLoading label={t.common.loading} />}

      {errorMsg && <ConsoleAlert variant="error" description={errorMsg} />}

      {data && (
        <div className="space-y-5">
          {visitsSummary && (
            <OwnerVisitsSummaryPanel
              summary={visitsSummary}
              locale={locale}
              qrHref="/farmer/qr"
              allBookingsHref="/farmer/bookings"
              onInspectBooking={(bookingId) => setSelectedBookingId(bookingId)}
            />
          )}

          {/* Farmer Account & Farm Counts */}
          <LayerCard>
            <LayerCard.Secondary className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-sm font-semibold text-kumo-strong">{data.profile.displayName}</p>
                <p className="font-mono text-xs text-kumo-subtle">
                  {data.user.phone ?? data.user.email}
                </p>
              </div>
              <Badge variant="neutral">{t.farmerPortal.summary.termsAccepted}</Badge>
            </LayerCard.Secondary>
            <LayerCard.Primary>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                {[
                  {
                    label: t.farmerPortal.summary.totalFarms,
                    value: data.farmSummary.total,
                    Icon: TractorIcon,
                    variant: 'green' as const,
                  },
                  {
                    label: t.farmerPortal.summary.draftFarms,
                    value: data.farmSummary.draft,
                    Icon: FileTextIcon,
                    variant: 'neutral' as const,
                  },
                  {
                    label: t.farmerPortal.summary.submittedFarms,
                    value: data.farmSummary.submittedOrInReview,
                    Icon: ClockIcon,
                    variant: 'orange' as const,
                  },
                  {
                    label: t.farmerPortal.summary.publishedFarms,
                    value: data.farmSummary.published,
                    Icon: CheckCircleIcon,
                    variant: 'green' as const,
                  },
                ].map(({ label, value, Icon, variant }) => (
                  <Surface
                    key={label}
                    className="rounded-lg border border-kumo-fill bg-kumo-elevated p-3.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-medium text-kumo-subtle">{label}</span>
                      <Badge variant={variant}>
                        <Icon size={13} weight="duotone" />
                      </Badge>
                    </div>
                    <p className="mt-2 text-2xl font-bold text-kumo-strong tabular-nums">
                      <AnimatedStatNumber value={value} />
                    </p>
                  </Surface>
                ))}
              </div>
            </LayerCard.Primary>
          </LayerCard>

          {/* Visitor Discovery & Contact-Intent Summary Strip */}
          {analytics && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-kumo-fill bg-kumo-base px-4 py-3 text-xs">
              <div className="flex flex-wrap items-center gap-4 tabular-nums">
                <span className="inline-flex items-center gap-1.5 font-semibold text-kumo-strong">
                  <ChartBarIcon size={15} weight="duotone" className="text-emerald-700" />
                  <span>Visitor Insights:</span>
                </span>
                <span>{analytics.totals.farm_profile_viewed ?? 0} views</span>
                <span>
                  {(analytics.totals.call_clicked ?? 0) + (analytics.totals.whatsapp_clicked ?? 0)} contact clicks
                </span>
                <span>{analytics.totals.directions_clicked ?? 0} directions</span>
              </div>
              <ConsoleLinkButton href="/farmer/analytics" variant="secondary">
                <span>Open Full Insights</span>
                <ArrowRightIcon size={13} />
              </ConsoleLinkButton>
            </div>
          )}

          {/* My Farms List */}
          <LayerCard>
            <LayerCard.Secondary className="flex flex-wrap items-center justify-between gap-3">
              <span className="text-sm font-semibold text-kumo-strong">
                {t.farmerPortal.farms.myFarmsTitle}
              </span>
              <ConsoleLinkButton href="/farmer/farms/new" variant="secondary">
                <PlusCircleIcon size={14} weight="duotone" />
                <span>{t.farmerPortal.farms.addFarmButton}</span>
              </ConsoleLinkButton>
            </LayerCard.Secondary>
            <LayerCard.Primary className="space-y-4">
              {farms.length === 0 ? (
                <ConsoleEmpty
                  icon={<TractorIcon size={32} className="text-kumo-subtle" />}
                  title={t.farmerPortal.farms.myFarmsTitle}
                  description={t.farmerPortal.farms.noFarmsYet}
                  action={
                    <ConsoleLinkButton href="/farmer/farms/new" variant="primary">
                      <PlusCircleIcon size={14} weight="duotone" />
                      <span>{t.farmerPortal.farms.addFarmButton}</span>
                    </ConsoleLinkButton>
                  }
                />
              ) : (
                <ul className="space-y-3">
                  {farms.map((farm) => {
                    const farmStats = analytics?.perFarm.find((p) => p.farmId === farm.id);
                    return (
                      <li
                        key={farm.id}
                        className="flex flex-col justify-between gap-4 rounded-xl border border-kumo-fill bg-kumo-elevated p-4 transition hover:bg-kumo-base sm:flex-row sm:items-center"
                      >
                        <div className="space-y-1.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <p className="text-base font-semibold text-kumo-strong">
                              {pickBilingualText({ en: farm.name, ta: farm.nameTa }, locale)}
                            </p>
                            <FarmStatusBadge
                              status={farm.status}
                              label={t.farmerPortal.farms.statuses[farm.status]}
                            />
                            {farm.revisions && farm.revisions.length > 0 && (
                              <Badge variant="orange">
                                {farm.revisions.length} edit suggestion{farm.revisions.length > 1 ? 's' : ''}
                              </Badge>
                            )}
                          </div>
                          <div className="flex flex-wrap items-center gap-2.5 text-xs text-kumo-subtle">
                            <span className="inline-flex items-center gap-1">
                              <MapPinIcon size={13} weight="duotone" />
                              {pickBilingualText(
                                { en: farm.district.nameEn, ta: farm.district.nameTa },
                                locale,
                              )}
                              {farm.city ? ` · ${farm.city}` : ''}
                            </span>
                            {farmStats && (
                              <>
                                <span aria-hidden="true"> · </span>
                                <Badge variant="neutral">
                                  {farmStats.farm_profile_viewed} views ·{' '}
                                  {farmStats.call_clicked + farmStats.whatsapp_clicked} contact clicks
                                </Badge>
                              </>
                            )}
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          <ConsoleLinkButton href={`/farmer/farms/${farm.id}`} variant="primary">
                            <span>Details</span>
                          </ConsoleLinkButton>
                          <ConsoleLinkButton
                            href={`/farmer/farms/${farm.id}/offerings`}
                            variant="secondary"
                          >
                            <SparkleIcon size={14} weight="duotone" />
                            <span>Offerings</span>
                          </ConsoleLinkButton>
                          <ConsoleLinkButton
                            href={`/farmer/farms/${farm.id}/photos`}
                            variant="secondary"
                          >
                            <ImagesIcon size={14} weight="duotone" />
                            <span>Photos</span>
                          </ConsoleLinkButton>
                          <ConsoleLinkButton
                            href={`/farmer/farms/${farm.id}/slots`}
                            variant="secondary"
                          >
                            <ClockIcon size={14} weight="duotone" />
                            <span>Slots</span>
                          </ConsoleLinkButton>
                          <ConsoleLinkButton
                            href={`/farmer/farms/${farm.id}/bookings`}
                            variant="secondary"
                          >
                            <CalendarCheckIcon size={14} weight="duotone" />
                            <span>Bookings</span>
                          </ConsoleLinkButton>
                          <ConsoleLinkButton
                            href={`/farmer/farms/${farm.id}/preview`}
                            variant="secondary"
                          >
                            <EyeIcon size={14} weight="duotone" />
                            <span>{t.farmerPortal.ui.previewCta}</span>
                          </ConsoleLinkButton>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
              <p className="text-xs text-kumo-subtle">{t.farmerPortal.summary.nextStepsNote}</p>
            </LayerCard.Primary>
          </LayerCard>
        </div>
      )}
      {accessToken && selectedBookingId && (
        <BookingDetailModal
          bookingId={selectedBookingId}
          accessToken={accessToken}
          locale={locale}
          roleMode="owner"
          onClose={() => setSelectedBookingId(null)}
          onStatusChanged={() => setReloadTick((n) => n + 1)}
        />
      )}
    </div>
  );
}

export default function FarmerDashboardPage() {
  return (
    <FarmerShell>
      {({ locale, accessToken }) => (
        <FarmerDashboardContent locale={locale} accessToken={accessToken} />
      )}
    </FarmerShell>
  );
}
