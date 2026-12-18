'use client';

import { Badge, Input, LayerCard, Table } from '@cloudflare/kumo';
import { ClipboardTextIcon, MagnifyingGlassIcon } from '@phosphor-icons/react';
import {
  CursorPaginationMeta,
  FARM_STATUSES,
  FarmStatus,
  SupportedLocale,
  getTranslations,
  pickBilingualText,
} from '@ttps/shared';
import { useEffect, useState } from 'react';
import {
  CursorNavState,
  CursorPaginationBar,
  buildCursorQueryParams,
  resetCursorNav,
} from './CursorPaginationBar';
import { ApiErrorPayload, portalApiRequest } from '../lib/portal-api';
import { formatActorRoleLabel, formatPartnerOwnershipLabel } from '../lib/ops-labels';
import {
  ConsoleAlert,
  ConsoleEmpty,
  ConsoleLinkButton,
  ConsoleLoading,
  ConsolePageHeader,
  FarmStatusBadge,
} from './KumoConsolePrimitives';
import { OpsActorProfile, OpsShell } from './OpsShell';

interface DistrictSummary {
  id: string;
  code: string;
  nameEn: string;
  nameTa: string;
  state: string;
}

interface QueueFarmItem {
  id: string;
  name: string;
  nameTa: string | null;
  city: string;
  status: FarmStatus;
  partnerType?: string | null;
  partnerBrandName?: string | null;
  submittedAt: string | null;
  updatedAt: string;
  district: DistrictSummary;
  farmerUser: {
    id: string;
    fullName: string | null;
    farmerProfile: { displayName: string | null } | null;
  };
  _count: { media: number; revisions: number };
}

interface QueueResponse {
  items: QueueFarmItem[];
  pagination: CursorPaginationMeta;
}

function OpsQueueInner({
  mode,
  locale,
  accessToken,
  actor,
  authLoading,
}: {
  mode: 'admin' | 'staff';
  locale: SupportedLocale;
  accessToken: string | null;
  actor: OpsActorProfile | null;
  authLoading: boolean;
}) {
  const t = getTranslations(locale);
  const [statusFilter, setStatusFilter] = useState<string>('');
  const [districtFilter, setDistrictFilter] = useState<string>('');
  const [searchText, setSearchText] = useState<string>('');
  const [nav, setNav] = useState<CursorNavState>(() => resetCursorNav(20));
  const [districts, setDistricts] = useState<DistrictSummary[]>([]);
  const [queueData, setQueueData] = useState<QueueResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!accessToken || !actor?.mfaVerified) {
      return;
    }
    const districtPath = mode === 'admin' ? '/admin/districts' : '/staff/districts';
    portalApiRequest<DistrictSummary[]>(districtPath, { accessToken })
      .then((rows) => setDistricts(rows))
      .catch(() => {});
  }, [accessToken, actor?.mfaVerified, mode]);

  useEffect(() => {
    if (!accessToken || !actor?.mfaVerified) {
      return;
    }
    let active = true;
    const params = buildCursorQueryParams(nav, {
      status: statusFilter,
      districtId: districtFilter,
      search: searchText,
    });

    Promise.resolve()
      .then(() => {
        if (active) {
          setLoading(true);
          setErrorMsg(null);
        }
        return portalApiRequest<QueueResponse>(`/ops/farms?${params.toString()}`, { accessToken });
      })
      .then((res) => {
        if (active) setQueueData(res);
      })
      .catch((err) => {
        if (!active) return;
        const apiErr = err as ApiErrorPayload;
        setErrorMsg(apiErr.message || 'Unable to load review queue');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [accessToken, actor?.mfaVerified, statusFilter, districtFilter, searchText, nav]);

  const loginHref = mode === 'admin' ? '/admin/login' : '/staff/login';
  const farmBaseHref = mode === 'admin' ? '/admin/farms' : '/staff/farms';

  if (authLoading) {
    return <ConsoleLoading label={t.common.loading} />;
  }

  if (!accessToken || !actor) {
    return (
      <ConsolePageHeader
        eyebrow={mode === 'admin' ? t.opsPortal.adminEyebrow : t.opsPortal.staffEyebrow}
        title={t.opsPortal.queueTitle}
        subtitle={t.opsPortal.loginSubtitle}
        icon={<ClipboardTextIcon size={20} />}
        actions={
          <ConsoleLinkButton href={loginHref} variant="primary">
            {t.opsPortal.signInCta}
          </ConsoleLinkButton>
        }
      />
    );
  }

  if (!actor.mfaVerified) {
    return (
      <div className="space-y-4">
        <ConsoleAlert
          variant="alert"
          title="Security Check Required"
          description={t.opsPortal.mfaRequiredNotice}
        />
        <ConsoleLinkButton href={loginHref} variant="primary">
          {t.opsPortal.signInCta}
        </ConsoleLinkButton>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <ConsolePageHeader
        eyebrow={mode === 'admin' ? t.opsPortal.adminEyebrow : t.opsPortal.staffEyebrow}
        title={t.opsPortal.queueTitle}
        subtitle={t.opsPortal.queueSubtitle}
        icon={<ClipboardTextIcon size={20} weight="duotone" />}
        meta={
          <div className="flex flex-wrap items-center gap-1.5">
            {actor.roles.map((r) => (
              <Badge key={r} variant="blue">
                {formatActorRoleLabel(r)}
              </Badge>
            ))}
          </div>
        }
      />

      {mode === 'staff' && districts.length > 0 && (
        <LayerCard>
          <LayerCard.Primary className="flex flex-wrap items-center justify-between gap-2 py-3 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-semibold text-kumo-strong">Your Assigned Districts:</span>
              {districts.map((d) => (
                <Badge key={d.id} variant={d.state === 'LIVE' ? 'green' : 'orange'}>
                  {pickBilingualText({ en: d.nameEn, ta: d.nameTa }, locale)} (
                  {t.common.districtStates[d.state as keyof typeof t.common.districtStates] ??
                    d.state}
                  )
                </Badge>
              ))}
            </div>
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  { code: '', label: 'All Stages' },
                  { code: 'SUBMITTED', label: 'Submitted' },
                  { code: 'UNDER_REVIEW', label: 'Being Checked' },
                  { code: 'CORRECTION_REQUESTED', label: 'Need Changes' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.code || 'ALL'}
                  type="button"
                  onClick={() => setStatusFilter(tab.code)}
                  className={
                    statusFilter === tab.code
                      ? 'rounded-md bg-emerald-700 px-2.5 py-1 text-xs font-semibold text-white'
                      : 'rounded-md border border-kumo-fill bg-kumo-elevated px-2.5 py-1 text-xs font-medium text-kumo-default hover:bg-kumo-base'
                  }
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </LayerCard.Primary>
        </LayerCard>
      )}

      <LayerCard>
        <LayerCard.Secondary className="flex items-center gap-2 text-xs font-semibold text-kumo-strong">
          <MagnifyingGlassIcon size={15} />
          <span>Filter Applications</span>
        </LayerCard.Secondary>
        <LayerCard.Primary>
          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-kumo-subtle">
                Application Stage
              </label>
              <select
                value={statusFilter}
                onChange={(e) => {
                  setStatusFilter(e.target.value);
                  setNav((prev) => resetCursorNav(prev.limit));
                }}
                className="w-full rounded-lg border border-kumo-fill bg-kumo-base px-3 py-2 text-sm text-kumo-default"
              >
                <option value="">{t.opsPortal.allStatuses}</option>
                {FARM_STATUSES.map((st) => (
                  <option key={st} value={st}>
                    {t.farmerPortal.farms.statuses[st]}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-kumo-subtle">District</label>
              <select
                value={districtFilter}
                onChange={(e) => {
                  setDistrictFilter(e.target.value);
                  setNav((prev) => resetCursorNav(prev.limit));
                }}
                className="w-full rounded-lg border border-kumo-fill bg-kumo-base px-3 py-2 text-sm text-kumo-default"
              >
                <option value="">All Assigned Districts</option>
                {districts.map((d) => (
                  <option key={d.id} value={d.id}>
                    {pickBilingualText({ en: d.nameEn, ta: d.nameTa }, locale)} (
                    {t.common.districtStates[d.state as keyof typeof t.common.districtStates] ??
                      d.state}
                    )
                  </option>
                ))}
              </select>
            </div>
            <div>
              <Input
                label="Search by Name or Town"
                type="text"
                placeholder="Type farm name or town..."
                value={searchText}
                onChange={(e) => {
                  setSearchText(e.target.value);
                  setNav((prev) => resetCursorNav(prev.limit));
                }}
              />
            </div>
          </div>
        </LayerCard.Primary>
      </LayerCard>

      {errorMsg && <ConsoleAlert variant="error" description={errorMsg} />}

      {loading && <ConsoleLoading label={t.common.loading} />}

      {!loading && queueData && queueData.items.length === 0 && (
        <ConsoleEmpty
          icon={<ClipboardTextIcon size={36} className="text-kumo-subtle" />}
          title="No Matching Farms"
          description={t.opsPortal.emptyQueue}
        />
      )}

      {!loading && queueData && queueData.items.length > 0 && (
        <LayerCard className="overflow-hidden p-0">
          <Table>
            <Table.Header>
              <Table.Row>
                <Table.Head>Farm Name</Table.Head>
                <Table.Head>Town &amp; District</Table.Head>
                <Table.Head>Farmer</Table.Head>
                <Table.Head>Application Stage</Table.Head>
                <Table.Head>Photos &amp; Updates</Table.Head>
                <Table.Head>Action</Table.Head>
              </Table.Row>
            </Table.Header>
            <Table.Body>
              {queueData.items.map((farm) => (
                <Table.Row key={farm.id}>
                  <Table.Cell className="font-semibold text-kumo-strong">
                    {pickBilingualText({ en: farm.name, ta: farm.nameTa }, locale)}
                  </Table.Cell>
                  <Table.Cell className="text-xs text-kumo-subtle">
                    {farm.city},{' '}
                    {pickBilingualText(
                      { en: farm.district.nameEn, ta: farm.district.nameTa },
                      locale
                    )}
                  </Table.Cell>
                  <Table.Cell className="text-xs text-kumo-subtle">
                    <div className="font-medium text-kumo-default">
                      {farm.farmerUser.farmerProfile?.displayName ||
                        farm.farmerUser.fullName ||
                        'Farmer'}
                    </div>
                    <div className="mt-0.5 text-[11px] text-kumo-subtle">
                      {formatPartnerOwnershipLabel(farm.partnerType, farm.partnerBrandName)}
                    </div>
                  </Table.Cell>
                  <Table.Cell>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <FarmStatusBadge
                        status={farm.status}
                        label={t.farmerPortal.farms.statuses[farm.status]}
                      />
                      {farm._count.revisions > 0 && (
                        <Badge variant="orange">{farm._count.revisions} edit request</Badge>
                      )}
                    </div>
                  </Table.Cell>
                  <Table.Cell className="text-xs text-kumo-subtle tabular-nums">
                    {farm._count.media} photo(s)
                  </Table.Cell>
                  <Table.Cell>
                    <ConsoleLinkButton href={`${farmBaseHref}/${farm.id}`}>
                      {t.opsPortal.viewFarm}
                    </ConsoleLinkButton>
                  </Table.Cell>
                </Table.Row>
              ))}
            </Table.Body>
          </Table>
        </LayerCard>
      )}
      {queueData && (
        <CursorPaginationBar
          itemCount={queueData.items.length}
          pagination={queueData.pagination}
          nav={nav}
          loading={loading}
          itemLabel="farms"
          onChange={setNav}
        />
      )}
    </div>
  );
}

export function OpsQueueView({ mode }: { mode: 'admin' | 'staff' }) {
  return (
    <OpsShell mode={mode}>
      {({ locale, accessToken, actor, authLoading }) => (
        <OpsQueueInner
          mode={mode}
          locale={locale}
          accessToken={accessToken}
          actor={actor}
          authLoading={authLoading}
        />
      )}
    </OpsShell>
  );
}
