'use client';

import {
  Badge,
  Button,
  Input,
  LayerCard,
  Table,
} from '@cloudflare/kumo';
import {
  BuildingsIcon,
  CalendarCheckIcon,
  ClockIcon,
  CopyIcon,
  CurrencyInrIcon,
  HandshakeIcon,
  KeyIcon,
  LockKeyIcon,
  NotePencilIcon,
  PauseCircleIcon,
  PlayCircleIcon,
  PlusIcon,
  QrCodeIcon,
  ShieldCheckIcon,
  SparkleIcon,
  UploadIcon,
  UserCircleIcon,
  WarningCircleIcon,
} from '@phosphor-icons/react';
import {
  FarmStatus,
  SupportedLocale,
  getTranslations,
  loginRequestSchema,
  pickBilingualText,
} from '@ttps/shared';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import type { ChangeEvent, FormEvent, ReactNode } from 'react';
import { useEffect, useState } from 'react';
import {
  ApiErrorPayload,
  PortalActorSummary,
  buildLoginUrl,
  portalApiRequest,
  portalUploadRequest,
  resolveSafeRedirectPath,
  savePortalTokens,
} from '../lib/portal-api';
import { usePortalSession } from '../lib/use-portal-session';
import { BookingDetailModal } from './BookingDetailModal';
import { ConsoleSidebarLayout, SidebarCategoryGroup } from './ConsoleSidebarLayout';
import { FarmCoordinatesInputs, parseOptionalCoord } from './FarmCoordinatesInputs';
import {
  OwnerBookingsSummaryResponse,
  OwnerVisitsSummaryPanel,
} from './OwnerVisitsSummaryPanel';
import {
  ConsoleAlert,
  ConsoleLinkButton,
  ConsoleLoading,
  ConsolePageHeader,
  ConsolePasswordField,
  ConsoleSection,
  FarmStatusBadge,
  PortalAccessDenied,
} from './KumoConsolePrimitives';

function formatAnalyticsEventLabel(eventType: string): string {
  switch (eventType) {
    case 'farm_profile_viewed':
    case 'farm_view':
      return 'Farm Profile Views';
    case 'search':
    case 'search_performed':
    case 'search_impression':
      return 'Search Impressions';
    case 'call_clicked':
      return 'Call Clicks (Intent Only)';
    case 'whatsapp_clicked':
      return 'WhatsApp Clicks (Intent Only)';
    case 'share_clicked':
      return 'Share Clicks';
    case 'directions_clicked':
      return 'Map Direction Clicks';
    default:
      return eventType.replace(/_/g, ' ');
  }
}

function buildPartnerSidebarGroups(
  mode: 'franchise' | 'partner',
  pathname: string,
  authenticated: boolean,
): SidebarCategoryGroup[] {
  const baseHref = mode === 'franchise' ? '/franchise' : '/partner';
  const farmMatch = pathname.match(/^\/(franchise|partner)\/farms\/([^/]+)/);
  const activeFarmId = farmMatch?.[2];

  if (!authenticated || pathname === `${baseHref}/login`) {
    return [
      {
        id: 'partner-access',
        label: mode === 'partner' ? 'Partner Access' : 'Franchise Access',
        defaultOpen: true,
        items: [
          {
            href: `${baseHref}/login`,
            label: 'Partner Sign In',
            icon: <KeyIcon size={15} weight="duotone" />,
          },
          {
            href: baseHref,
            label: 'Overview & Farms',
            icon:
              mode === 'franchise' ? (
                <BuildingsIcon size={15} weight="duotone" />
              ) : (
                <HandshakeIcon size={15} weight="duotone" />
              ),
          },
        ],
      },
    ];
  }

  return [
    {
      id: 'partner-ops',
      label: mode === 'partner' ? 'Operations' : 'Franchise Operations',
      defaultOpen: true,
      items: [
        {
          href: baseHref,
          label: 'Overview & Farms',
          icon:
            mode === 'franchise' ? (
              <BuildingsIcon size={15} weight="duotone" />
            ) : (
              <HandshakeIcon size={15} weight="duotone" />
            ),
        },
        {
          href: `${baseHref}/bookings`,
          label: 'All Bookings',
          icon: <CalendarCheckIcon size={15} weight="duotone" />,
        },
        {
          href: `${baseHref}/slots`,
          label: 'Packages & Slots',
          icon: <ClockIcon size={15} weight="duotone" />,
        },
        {
          href: `${baseHref}/qr`,
          label: 'QR Check-In Scanner',
          icon: <QrCodeIcon size={15} weight="duotone" />,
        },
      ],
    },
    ...(activeFarmId
      ? [
          {
            id: 'partner-selected-farm',
            label: 'Selected Farm',
            defaultOpen: true,
            items: [
              {
                href: `${baseHref}/farms/${activeFarmId}`,
                label: 'Farm Details & Photos',
                icon: <NotePencilIcon size={15} weight="duotone" />,
              },
              {
                href: `${baseHref}/farms/${activeFarmId}/offerings`,
                label: 'Offerings & Menu',
                icon: <SparkleIcon size={15} weight="duotone" />,
              },
              {
                href: `${baseHref}/farms/${activeFarmId}/bookings`,
                label: 'Experiences & Bookings',
                icon: <CalendarCheckIcon size={15} weight="duotone" />,
              },
            ],
          },
        ]
      : []),
    {
      id: 'partner-finance',
      label: 'Finance',
      defaultOpen: true,
      items: [
        {
          href: `${baseHref}/finance/revenue`,
          label: 'Revenue & Payouts',
          icon: <CurrencyInrIcon size={15} weight="duotone" />,
        },
      ],
    },
    {
      id: 'partner-account',
      label: 'Business & Account',
      defaultOpen: true,
      items: [
        {
          href: `${baseHref}/profile`,
          label: mode === 'partner' ? 'Brand Profile' : 'Franchise Profile',
          icon: <UserCircleIcon size={15} weight="duotone" />,
        },
        {
          href: `${baseHref}/support`,
          label: 'Appeals & Help Desk',
          icon: <WarningCircleIcon size={15} weight="duotone" />,
        },
        {
          href: `${baseHref}/security`,
          label: 'Account Security',
          icon: <LockKeyIcon size={15} weight="duotone" />,
        },
      ],
    },
  ];
}

export function PartnerShell({
  mode,
  brandTitle,
  children,
}: {
  mode: 'franchise' | 'partner';
  brandTitle?: string;
  children: (ctx: {
    locale: SupportedLocale;
    accessToken: string | null;
    actor: PortalActorSummary | null;
  }) => ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const { locale, setLocale, accessToken, actor, authLoading, logout } = usePortalSession();

  const t = getTranslations(locale);
  const baseHref = mode === 'franchise' ? '/franchise' : '/partner';
  const loginPath = `${baseHref}/login`;
  const requiredRole = mode === 'franchise' ? 'FRANCHISE_PARTNER' : 'INDEPENDENT_PARTNER';
  const hasPartnerRole = Boolean(actor?.roles.includes(requiredRole));
  const defaultTitle =
    mode === 'partner' ? t.portal.routes.partner : `TTPS ${t.portal.routes.franchise}`;

  useEffect(() => {
    if (authLoading) return;
    if (!accessToken || !actor) {
      const fullPath =
        typeof window !== 'undefined' ? `${pathname}${window.location.search}` : pathname;
      router.replace(buildLoginUrl(loginPath, fullPath));
    }
  }, [accessToken, actor, authLoading, loginPath, pathname, router]);

  if (authLoading || !accessToken || !actor) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-kumo-elevated p-6">
        <ConsoleLoading
          label={authLoading ? t.common.loading : 'Redirecting to sign in...'}
        />
      </div>
    );
  }

  if (!hasPartnerRole) {
    return (
      <div className="min-h-screen bg-kumo-elevated px-6">
        <PortalAccessDenied
          title="Partner Role Required"
          description={
            mode === 'partner'
              ? 'This console is restricted to Independent Partner accounts.'
              : 'This console is restricted to Franchise Partner accounts.'
          }
          signedInAs={actor.email ?? actor.phone}
          onSwitchAccount={async () => {
            await logout();
            router.replace(buildLoginUrl(loginPath, pathname));
          }}
        />
      </div>
    );
  }

  return (
    <ConsoleSidebarLayout
      locale={locale}
      onLocaleChange={setLocale}
      brandTitle={brandTitle || defaultTitle}
      brandHref={baseHref}
      brandIcon={
        mode === 'franchise' ? (
          <BuildingsIcon size={16} weight="duotone" />
        ) : (
          <HandshakeIcon size={16} weight="duotone" />
        )
      }
      eyebrow={mode === 'partner' ? 'Independent Brand Console' : 'TTPS Franchise Console'}
      groups={buildPartnerSidebarGroups(mode, pathname, true)}
      actorLabel={actor.email ?? actor.phone ?? null}
      showLogout
      onLogout={async () => {
        await logout();
        router.replace(loginPath);
      }}
    >
      {children({ locale, accessToken, actor })}
    </ConsoleSidebarLayout>
  );
}

interface PartnerActor {
  userId: string;
  email: string | null;
  roles: string[];
}

interface FranchiseComplianceSummary {
  agreementCode: string | null;
  agreementStatus: string;
  trainingStatus: string;
  inspectionOutcome: string;
  territoryNotes: string | null;
  correctiveActionNotes: string | null;
  feeRecordNotes: string | null;
  updatedAt: string;
}

interface PartnerProfileData {
  businessBrandName: string;
  contactEmail: string | null;
  contactPhone: string | null;
  websiteUrl: string | null;
  description: string | null;
  franchiseCompliance?: FranchiseComplianceSummary | null;
}

interface PartnerEarningsSummary {
  totalCreditedPaise: number;
  totalPaidOutPaise: number;
  unsettledPaise: number;
  recentPayouts: Array<{
    id: string;
    amountPaise: number;
    status: string;
    referenceNote: string | null;
    paidAt: string | null;
    createdAt: string;
  }>;
}

interface DistrictOption {
  id: string;
  code: string;
  nameEn: string;
  nameTa: string;
  state: string;
}

interface PartnerFarmRow {
  id: string;
  slug: string;
  name: string;
  nameTa: string | null;
  city: string | null;
  status: FarmStatus;
  partnerBrandName: string | null;
  district: DistrictOption;
  _count: { media: number };
}

interface PartnerAnalytics {
  contactClicksRepresentIntentOnly: boolean;
  totalsByEventType: Array<{ eventType: string; count: number }>;
  farms: Array<{
    id: string;
    name: string;
    status: FarmStatus;
    eventCounts: Record<string, number>;
  }>;
}

export function PartnerLoginView({ mode }: { mode: 'franchise' | 'partner' }) {
  const router = useRouter();
  const pathname = usePathname();
  const { locale, setLocale, accessToken, actor, authLoading, refreshAuth } = usePortalSession();
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [totpCode, setTotpCode] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const t = getTranslations(locale);
  const baseHref = mode === 'franchise' ? '/franchise' : '/partner';
  const requiredRole = mode === 'franchise' ? 'FRANCHISE_PARTNER' : 'INDEPENDENT_PARTNER';
  const title = mode === 'franchise' ? t.portal.routes.franchise : t.portal.routes.partner;

  useEffect(() => {
    if (authLoading) return;
    if (accessToken && actor?.roles.includes(requiredRole)) {
      const rawNext =
        typeof window !== 'undefined'
          ? new URLSearchParams(window.location.search).get('next')
          : null;
      router.replace(
        resolveSafeRedirectPath(rawNext, [baseHref, `${baseHref}/qr`, `${baseHref}/check-in`], baseHref)
      );
    }
  }, [accessToken, actor, authLoading, baseHref, requiredRole, router]);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setErrorMsg(null);
    const parsed = loginRequestSchema.safeParse({
      identifier,
      password,
      totpCode: totpCode.trim() || undefined,
    });
    if (!parsed.success) {
      setErrorMsg(parsed.error.issues[0]?.message ?? 'Invalid login details');
      return;
    }

    setSubmitting(true);
    try {
      const tokens = await portalApiRequest<{ accessToken: string; refreshToken: string }>(
        '/auth/login',
        { method: 'POST', body: parsed.data }
      );
      const me = await portalApiRequest<PartnerActor>('/auth/me', {
        accessToken: tokens.accessToken,
      });
      if (!me.roles.includes(requiredRole)) {
        setErrorMsg(`This account does not have ${requiredRole} access.`);
        return;
      }
      savePortalTokens(tokens);
      refreshAuth();
      const rawNext =
        typeof window !== 'undefined'
          ? new URLSearchParams(window.location.search).get('next')
          : null;
      router.push(
        resolveSafeRedirectPath(rawNext, [baseHref, `${baseHref}/qr`, `${baseHref}/check-in`], baseHref)
      );
    } catch (err) {
      setErrorMsg((err as ApiErrorPayload).message || 'Sign in failed');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <ConsoleSidebarLayout
      locale={locale}
      onLocaleChange={setLocale}
      brandTitle={title}
      brandHref={mode === 'franchise' ? '/franchise' : '/partner'}
      brandIcon={
        mode === 'franchise' ? (
          <BuildingsIcon size={16} weight="duotone" />
        ) : (
          <HandshakeIcon size={16} weight="duotone" />
        )
      }
      eyebrow={mode === 'partner' ? 'Independent Partner Access' : 'Franchise Access'}
      groups={buildPartnerSidebarGroups(mode, pathname, false)}
    >
      <div className="mx-auto max-w-md py-6">
        <LayerCard>
          <LayerCard.Secondary className="flex items-center gap-2 text-sm font-semibold text-kumo-strong">
            <KeyIcon size={18} weight="duotone" className="text-emerald-700" />
            <span>{title}</span>
          </LayerCard.Secondary>
          <LayerCard.Primary className="space-y-4">
            <p className="text-sm text-kumo-subtle">
              {mode === 'partner'
                ? 'Sign in to manage your independent brand identity and verified farms.'
                : 'Sign in to manage your TTPS franchise operations and farms.'}
            </p>

            {errorMsg && <ConsoleAlert variant="error" description={errorMsg} />}

            <form onSubmit={handleSubmit} className="space-y-4">
              <Input
                label={t.farmerPortal.fields.identifier}
                type="text"
                required
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
              />
              <ConsolePasswordField
                label={t.farmerPortal.fields.password}
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
              <Input
                label="MFA Code (if enabled)"
                type="text"
                inputMode="numeric"
                maxLength={6}
                placeholder="000000"
                value={totpCode}
                onChange={(e) => setTotpCode(e.target.value)}
              />
              <div className="flex items-center justify-between pt-2">
                <Link href="/" className="text-xs font-medium text-kumo-subtle hover:underline">
                  {t.common.backHome}
                </Link>
                <Button type="submit" variant="primary" loading={submitting} disabled={submitting}>
                  {submitting ? t.farmerPortal.actions.signingIn : t.farmerPortal.actions.loginSubmit}
                </Button>
              </div>
            </form>
          </LayerCard.Primary>
        </LayerCard>
      </div>
    </ConsoleSidebarLayout>
  );
}

export function PartnerWorkspace({ mode }: { mode: 'franchise' | 'partner' }) {
  return (
    <PartnerShell mode={mode}>
      {({ locale, accessToken }) => (
        <PartnerWorkspaceInner mode={mode} locale={locale} accessToken={accessToken} />
      )}
    </PartnerShell>
  );
}

function PartnerWorkspaceInner({
  mode,
  locale,
  accessToken,
}: {
  mode: 'franchise' | 'partner';
  locale: SupportedLocale;
  accessToken: string | null;
}) {
  const [reloadTick, setReloadTick] = useState(0);

  const [profile, setProfile] = useState<PartnerProfileData | null>(null);
  const [farms, setFarms] = useState<PartnerFarmRow[]>([]);
  const [districts, setDistricts] = useState<DistrictOption[]>([]);
  const [analytics, setAnalytics] = useState<PartnerAnalytics | null>(null);
  const [earnings, setEarnings] = useState<PartnerEarningsSummary | null>(null);
  const [visitsSummary, setVisitsSummary] = useState<OwnerBookingsSummaryResponse | null>(null);
  const [selectedBookingId, setSelectedBookingId] = useState<string | null>(null);

  const [newFarmName, setNewFarmName] = useState('');
  const [newFarmDistrictId, setNewFarmDistrictId] = useState('');
  const [newFarmCity, setNewFarmCity] = useState('');
  const [newFarmLat, setNewFarmLat] = useState('');
  const [newFarmLng, setNewFarmLng] = useState('');

  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const t = getTranslations(locale);
  const router = useRouter();
  const apiPrefix = mode === 'franchise' ? '/franchise' : '/partner';
  const baseHref = mode === 'franchise' ? '/franchise' : '/partner';

  useEffect(() => {
    if (!accessToken) return;
    let active = true;
    Promise.all([
      portalApiRequest<PartnerProfileData>(`${apiPrefix}/profile`, { accessToken }),
      portalApiRequest<PartnerFarmRow[]>(`${apiPrefix}/farms`, { accessToken }),
      portalApiRequest<DistrictOption[]>('/districts/onboarding', { accessToken }),
      portalApiRequest<PartnerAnalytics>(`${apiPrefix}/analytics`, { accessToken }),
      portalApiRequest<PartnerEarningsSummary>(`${apiPrefix}/earnings`, { accessToken }),
      portalApiRequest<OwnerBookingsSummaryResponse>('/owner/bookings/summary', {
        accessToken,
      }).catch(() => null),
    ])
      .then(([prof, farmRows, distRows, analyticsRes, earningsRes, visitsSummaryRes]) => {
        if (!active) return;
        setProfile(prof);
        setFarms(farmRows);
        setDistricts(distRows);
        setAnalytics(analyticsRes);
        setEarnings(earningsRes);
        setVisitsSummary(visitsSummaryRes);
      })
      .catch((err) => {
        if (active) setErrorMsg((err as ApiErrorPayload).message || 'Unable to load partner portal');
      });
    return () => {
      active = false;
    };
  }, [accessToken, apiPrefix, reloadTick]);

  async function handleLifecycleAction(farmId: string, action: 'pause' | 'resume' | 'clone-draft') {
    if (!accessToken) return;
    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const res = await portalApiRequest<{ id?: string }>(`${apiPrefix}/farms/${farmId}/${action}`, {
        method: 'POST',
        accessToken,
      });
      if (action === 'clone-draft' && res?.id) {
        router.push(`${baseHref}/farms/${res.id}`);
        return;
      }
      setStatusMsg(
        action === 'pause'
          ? 'Farm listing paused from public discovery.'
          : 'Farm listing resumed and live again.'
      );
      setReloadTick((n) => n + 1);
    } catch (err) {
      setErrorMsg((err as ApiErrorPayload).message || 'Failed to update farm lifecycle');
    } finally {
      setBusy(false);
    }
  }

  async function handleCreateFarm(event: FormEvent) {
    event.preventDefault();
    if (!accessToken) return;
    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const lat = parseOptionalCoord(newFarmLat);
      const lng = parseOptionalCoord(newFarmLng);
      await portalApiRequest(`${apiPrefix}/farms`, {
        method: 'POST',
        accessToken,
        body: {
          name: newFarmName.trim(),
          districtId: newFarmDistrictId,
          city: newFarmCity.trim() || undefined,
          ...(lat !== null ? { latitude: lat } : {}),
          ...(lng !== null ? { longitude: lng } : {}),
        },
      });
      setNewFarmName('');
      setNewFarmCity('');
      setNewFarmLat('');
      setNewFarmLng('');
      setNewFarmName('');
      setNewFarmCity('');
      setStatusMsg('Partner farm draft created.');
      setReloadTick((n) => n + 1);
    } catch (err) {
      setErrorMsg((err as ApiErrorPayload).message || 'Failed to create farm draft');
    } finally {
      setBusy(false);
    }
  }

  async function handleUploadPhoto(farmId: string, event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file || !accessToken) return;
    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const formData = new FormData();
      formData.append('file', file);
      await portalUploadRequest(`${apiPrefix}/farms/${farmId}/media`, formData, accessToken);
      setStatusMsg('Photo uploaded.');
      setReloadTick((n) => n + 1);
    } catch (err) {
      setErrorMsg((err as ApiErrorPayload).message || 'Failed to upload photo');
    } finally {
      setBusy(false);
    }
  }

  async function handleSubmitFarm(farmId: string) {
    if (!accessToken) return;
    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      await portalApiRequest(`${apiPrefix}/farms/${farmId}/submit`, {
        method: 'POST',
        accessToken,
      });
      setStatusMsg('Partner farm submitted for TTPS Admin review.');
      setReloadTick((n) => n + 1);
    } catch (err) {
      setErrorMsg((err as ApiErrorPayload).message || 'Failed to submit farm');
    } finally {
      setBusy(false);
    }
  }

  const headerTitle =
    mode === 'partner'
      ? profile?.businessBrandName || t.portal.routes.partner
      : `TTPS ${t.portal.routes.franchise}`;

  return (
    <div className="space-y-5">
            <ConsolePageHeader
              eyebrow={mode === 'partner' ? 'Independent Brand Console' : 'TTPS Franchise Console'}
              title={headerTitle}
              subtitle={
                mode === 'partner'
                  ? 'Manage your independent business brand identity, farm listings, slots, and discovery telemetry.'
                  : 'Manage TTPS franchise operations, farm submissions, slots, and discovery telemetry.'
              }
              icon={
                mode === 'franchise' ? (
                  <BuildingsIcon size={20} weight="duotone" />
                ) : (
                  <HandshakeIcon size={20} weight="duotone" />
                )
              }
            />

            {errorMsg && <ConsoleAlert variant="error" description={errorMsg} />}
            {statusMsg && <ConsoleAlert variant="success" description={statusMsg} />}

            {visitsSummary && (
              <OwnerVisitsSummaryPanel
                summary={visitsSummary}
                locale={locale}
                qrHref={`/${mode}/qr`}
                allBookingsHref={`/${mode}/bookings`}
                onInspectBooking={(bookingId) => setSelectedBookingId(bookingId)}
              />
            )}

            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-kumo-fill bg-kumo-base px-4 py-3 text-xs">
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant="green">
                  {profile?.businessBrandName || (mode === 'partner' ? 'Independent Brand' : 'TTPS Franchise')}
                </Badge>
                {mode === 'franchise' && profile?.franchiseCompliance && (
                  <Badge variant="neutral">
                    Agreement: {profile.franchiseCompliance.agreementStatus}
                  </Badge>
                )}
                {profile?.websiteUrl && (
                  <span className="text-kumo-subtle">{profile.websiteUrl}</span>
                )}
              </div>
              <ConsoleLinkButton href={`${baseHref}/profile`} variant="secondary">
                <UserCircleIcon size={14} weight="duotone" />
                <span>{mode === 'partner' ? 'Edit Brand Profile' : 'Profile & Compliance'}</span>
              </ConsoleLinkButton>
            </div>

            <ConsoleSection title="Create Partner Farm Draft">
              <form onSubmit={handleCreateFarm} className="space-y-3">
                <div className="grid gap-3 sm:grid-cols-4 items-end">
                  <Input
                    label="New Farm Name"
                    type="text"
                    required
                    value={newFarmName}
                    onChange={(e) => setNewFarmName(e.target.value)}
                  />
                  <div>
                    <label className="mb-1.5 block text-sm font-medium text-kumo-strong">
                      District
                    </label>
                    <select
                      required
                      value={newFarmDistrictId}
                      onChange={(e) => setNewFarmDistrictId(e.target.value)}
                      className="h-9 w-full rounded-lg border border-kumo-fill bg-kumo-base px-3 text-sm text-kumo-default outline-none focus:border-emerald-700"
                    >
                      <option value="">Select District...</option>
                      {districts.map((d) => (
                        <option key={d.id} value={d.id}>
                          {pickBilingualText({ en: d.nameEn, ta: d.nameTa }, locale)}
                        </option>
                      ))}
                    </select>
                  </div>
                  <Input
                    label="City / Town"
                    type="text"
                    value={newFarmCity}
                    onChange={(e) => setNewFarmCity(e.target.value)}
                  />
                  <Button
                    type="submit"
                    variant="secondary"
                    loading={busy}
                    disabled={busy}
                    icon={<PlusIcon size={15} />}
                  >
                    Create Farm Draft
                  </Button>
                </div>
                <FarmCoordinatesInputs
                  latitude={newFarmLat}
                  longitude={newFarmLng}
                  onLatitudeChange={setNewFarmLat}
                  onLongitudeChange={setNewFarmLng}
                />
              </form>
            </ConsoleSection>

            <ConsoleSection title={`Partner Farms (${farms.length})`}>
              <div className="overflow-x-auto">
                <Table>
                  <Table.Header>
                    <Table.Row>
                      <Table.Head>Farm &amp; Brand</Table.Head>
                      <Table.Head>District &amp; City</Table.Head>
                      <Table.Head>Status</Table.Head>
                      <Table.Head>Photos</Table.Head>
                      <Table.Head>Actions</Table.Head>
                    </Table.Row>
                  </Table.Header>
                  <Table.Body>
                    {farms.map((farm) => (
                      <Table.Row key={farm.id}>
                        <Table.Cell>
                          <div className="font-semibold text-kumo-strong">
                            {pickBilingualText({ en: farm.name, ta: farm.nameTa }, locale)}
                          </div>
                          {farm.partnerBrandName && (
                            <div className="text-xs text-emerald-700">{farm.partnerBrandName}</div>
                          )}
                        </Table.Cell>
                        <Table.Cell className="text-xs text-kumo-subtle">
                          {[
                            farm.city,
                            pickBilingualText(
                              { en: farm.district.nameEn, ta: farm.district.nameTa },
                              locale
                            ),
                          ]
                            .filter(Boolean)
                            .join(' · ')}
                        </Table.Cell>
                        <Table.Cell>
                          <FarmStatusBadge
                            status={farm.status}
                            label={t.farmerPortal.farms.statuses[farm.status]}
                          />
                        </Table.Cell>
                        <Table.Cell className="tabular-nums text-xs">
                          {farm._count.media}
                        </Table.Cell>
                        <Table.Cell>
                          <div className="flex flex-wrap items-center gap-2">
                            <ConsoleLinkButton href={`/${mode}/farms/${farm.id}`}>
                              <NotePencilIcon size={14} />
                              <span>Edit Farm</span>
                            </ConsoleLinkButton>
                            <ConsoleLinkButton href={`/${mode}/farms/${farm.id}/offerings`}>
                              <SparkleIcon size={14} />
                              <span>Offerings</span>
                            </ConsoleLinkButton>
                            <ConsoleLinkButton href={`/${mode}/farms/${farm.id}/bookings`}>
                              <CalendarCheckIcon size={14} />
                              <span>Experiences &amp; Bookings</span>
                            </ConsoleLinkButton>
                            {farm.status === 'PUBLISHED' && (
                              <Button
                                size="xs"
                                variant="secondary"
                                icon={<PauseCircleIcon size={14} />}
                                disabled={busy}
                                onClick={() => void handleLifecycleAction(farm.id, 'pause')}
                              >
                                Pause
                              </Button>
                            )}
                            {farm.status === 'PAUSED' && (
                              <Button
                                size="xs"
                                variant="secondary"
                                icon={<PlayCircleIcon size={14} />}
                                disabled={busy}
                                onClick={() => void handleLifecycleAction(farm.id, 'resume')}
                              >
                                Resume
                              </Button>
                            )}
                            {farm.status === 'REJECTED' && (
                              <Button
                                size="xs"
                                variant="secondary"
                                icon={<CopyIcon size={14} />}
                                disabled={busy}
                                onClick={() => void handleLifecycleAction(farm.id, 'clone-draft')}
                              >
                                Copy to Draft
                              </Button>
                            )}
                            {(farm.status === 'DRAFT' || farm.status === 'CORRECTION_REQUESTED') && (
                              <>
                                <label className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-kumo-fill bg-kumo-base px-3 py-1.5 text-xs font-medium text-kumo-default hover:bg-kumo-elevated">
                                  <UploadIcon size={13} />
                                  <span>Upload Photo</span>
                                  <input
                                    type="file"
                                    accept="image/jpeg,image/png,image/webp"
                                    onChange={(e) => handleUploadPhoto(farm.id, e)}
                                    className="hidden"
                                  />
                                </label>
                                <Button
                                  size="xs"
                                  variant="primary"
                                  disabled={busy}
                                  onClick={() => handleSubmitFarm(farm.id)}
                                >
                                  Submit for Verification
                                </Button>
                              </>
                            )}
                          </div>
                        </Table.Cell>
                      </Table.Row>
                    ))}
                  </Table.Body>
                </Table>
              </div>
            </ConsoleSection>

            {analytics && (
              <ConsoleSection
                title="Discovery & Contact-Intent Metrics"
                description="Call and WhatsApp counts reflect contact-intent events only (not bookings or verified conversations)."
              >
                <div className="flex flex-wrap gap-2">
                  {analytics.totalsByEventType.length === 0 ? (
                    <span className="text-xs text-kumo-subtle">
                      No discovery events recorded yet.
                    </span>
                  ) : (
                    analytics.totalsByEventType.map((item) => (
                      <Badge key={item.eventType} variant="neutral">
                        {formatAnalyticsEventLabel(item.eventType)}: {item.count}
                      </Badge>
                    ))
                  )}
                </div>
              </ConsoleSection>
            )}

            {earnings && (
              <ConsoleSection
                title="Booking Earnings & Payout Settlements"
                description="Net booking credits accrued and payouts processed by TTPS Finance."
              >
                <div className="grid gap-3 sm:grid-cols-3 text-xs">
                  <div className="rounded-lg border border-kumo-fill bg-kumo-elevated p-3 space-y-1">
                    <div className="text-kumo-subtle">Net Credited</div>
                    <div className="flex items-center gap-1 text-base font-bold text-kumo-strong tabular-nums">
                      <CurrencyInrIcon size={15} className="text-emerald-700" />
                      <span>{(earnings.totalCreditedPaise / 100).toFixed(2)}</span>
                    </div>
                  </div>
                  <div className="rounded-lg border border-kumo-fill bg-kumo-elevated p-3 space-y-1">
                    <div className="text-kumo-subtle">Settled Payouts</div>
                    <div className="flex items-center gap-1 text-base font-bold text-kumo-strong tabular-nums">
                      <ShieldCheckIcon size={15} className="text-emerald-700" />
                      <span>₹{(earnings.totalPaidOutPaise / 100).toFixed(2)}</span>
                    </div>
                  </div>
                  <div className="rounded-lg border border-kumo-fill bg-kumo-elevated p-3 space-y-1">
                    <div className="text-kumo-subtle">Pending Settlement</div>
                    <div className="text-base font-bold text-kumo-strong tabular-nums">
                      ₹{(earnings.unsettledPaise / 100).toFixed(2)}
                    </div>
                  </div>
                </div>
              </ConsoleSection>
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
