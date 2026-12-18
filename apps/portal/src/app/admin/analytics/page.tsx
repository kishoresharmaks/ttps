'use client';

import { Badge, Button, Input, LayerCard, Table } from '@cloudflare/kumo';
import { ChartBarIcon, FileTextIcon, HeartbeatIcon, ShieldCheckIcon } from '@phosphor-icons/react';
import { SupportedLocale, getTranslations, pickBilingualText } from '@ttps/shared';
import { useEffect, useState } from 'react';
import { AnalyticsBarChart, DailyActivityChart, DailySeriesPoint } from '../../../components/AnalyticsCharts';
import {
  ConsoleAlert,
  ConsoleLinkButton,
  ConsoleLoading,
  ConsolePageHeader,
  ConsoleSection,
} from '../../../components/KumoConsolePrimitives';
import { OpsActorProfile, OpsShell } from '../../../components/OpsShell';
import { ApiErrorPayload, portalApiRequest } from '../../../lib/portal-api';

interface DistrictOption {
  id: string;
  nameEn: string;
  nameTa: string;
  state: string;
}

interface AnalyticsSummaryResponse {
  filters: { from: string; to: string; districtId: string | null };
  generatedAt: string;
  totals: {
    totalEvents: number;
    totalViews: number;
    totalCallClicks: number;
    totalWhatsappClicks: number;
    totalContactIntentClicks: number;
    viewToContactIntentRatio: number | null;
  };
  countsByEventType: Array<{ eventType: string; count: number; intentOnly: boolean }>;
  countsByDistrict: Array<{
    districtId: string | null;
    district: { id: string; nameEn: string; nameTa: string; state: string } | null;
    count: number;
  }>;
  dailySeries: DailySeriesPoint[];
  topFarms: Array<{
    farmId: string | null;
    farm: { id: string; name: string; nameTa: string | null; slug: string } | null;
    count: number;
    metrics: {
      views: number;
      callClicks: number;
      whatsappClicks: number;
      contactIntentClicks: number;
      viewToContactIntentRatio: number | null;
    } | null;
  }>;
  farmsByLifecycleStatus: Array<{ status: string; count: number }>;
  publishedFarmsByDistrict: Array<{
    districtId: string;
    district: { id: string; nameEn: string; nameTa: string; state: string } | null;
    count: number;
  }>;
  marketplaceOperations: {
    bookingsByStatus: Array<{ status: string; count: number }>;
    capturedPaymentsCount: number;
    capturedPaymentsPaise: number;
    processedRefundsCount: number;
    processedRefundsPaise: number;
    settledPayoutsCount: number;
    settledPayoutsPaise: number;
    payoutDistrictScopeNote: string;
  };
}

function formatInr(paise: number): string {
  return `₹${(paise / 100).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function AdminAnalyticsInner({
  locale,
  accessToken,
  actor,
  authLoading,
}: {
  locale: SupportedLocale;
  accessToken: string | null;
  actor: OpsActorProfile | null;
  authLoading: boolean;
}) {
  const t = getTranslations(locale);
  const [summary, setSummary] = useState<AnalyticsSummaryResponse | null>(null);
  const [districts, setDistricts] = useState<DistrictOption[]>([]);
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [districtFilter, setDistrictFilter] = useState('');
  const [loading, setLoading] = useState(false);
  const [reloadTick, setReloadTick] = useState(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!accessToken || !actor?.mfaVerified || !actor.permissions.includes('audit.read')) return;
    let active = true;
    const params = new URLSearchParams();
    if (fromDate) params.set('from', fromDate);
    if (toDate) params.set('to', toDate);
    if (districtFilter) params.set('districtId', districtFilter);
    const query = params.toString();

    Promise.resolve()
      .then(() => {
        if (active) {
          setLoading(true);
          setErrorMsg(null);
        }
        return Promise.all([
          portalApiRequest<AnalyticsSummaryResponse>(
            `/public/analytics/summary${query ? `?${query}` : ''}`,
            { accessToken },
          ),
          portalApiRequest<DistrictOption[]>('/admin/districts', { accessToken }),
        ]);
      })
      .then(([analytics, districtOptions]) => {
        if (!active) return;
        setSummary(analytics);
        setDistricts(districtOptions);
      })
      .catch((err) => {
        if (active) setErrorMsg((err as ApiErrorPayload).message || 'Unable to load analytics');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [accessToken, actor?.mfaVerified, actor?.permissions, fromDate, toDate, districtFilter, reloadTick]);

  if (authLoading) return <ConsoleLoading label={t.common.loading} />;
  if (!accessToken || !actor || !actor.mfaVerified) {
    return <ConsoleLinkButton href="/admin/login" variant="primary">{t.opsPortal.signInCta}</ConsoleLinkButton>;
  }
  if (!actor.permissions.includes('audit.read')) {
    return <ConsoleAlert variant="error" title="Analytics access required" description="Your Admin account does not have permission to view analytics." />;
  }

  return (
    <div className="space-y-5">
      <ConsolePageHeader
        eyebrow={t.opsPortal.adminEyebrow}
        title="Analytics Overview"
        subtitle="Understand discovery, farm network health, and marketplace activity from persisted records."
        icon={<ChartBarIcon size={20} weight="duotone" />}
        actions={[
          <ConsoleLinkButton key="reports" href="/admin/reports" variant="secondary"><FileTextIcon size={15} />Reports</ConsoleLinkButton>,
          <ConsoleLinkButton key="audit" href="/admin/audit" variant="secondary"><ShieldCheckIcon size={15} />Audit log</ConsoleLinkButton>,
          <ConsoleLinkButton key="health" href="/admin/health" variant="secondary"><HeartbeatIcon size={15} />System health</ConsoleLinkButton>,
        ]}
      />

      {errorMsg && <ConsoleAlert variant="error" description={errorMsg} />}

      <ConsoleSection
        title="Analysis filters"
        description={summary
          ? `Showing ${summary.filters.from} through ${summary.filters.to} (Asia/Kolkata) · Refreshed ${new Date(summary.generatedAt).toLocaleString()}`
          : 'Choose a period and district. With no dates selected, the dashboard uses the most recent 30 days.'}
        actions={<Button type="button" size="sm" variant="secondary" loading={loading} onClick={() => setReloadTick((n) => n + 1)}>Refresh</Button>}
      >
        <div className="grid items-end gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Input label="From date" type="date" value={fromDate} max={toDate || undefined} onChange={(event) => setFromDate(event.target.value)} />
          <Input label="To date" type="date" value={toDate} min={fromDate || undefined} onChange={(event) => setToDate(event.target.value)} />
          <label className="text-xs font-medium text-kumo-subtle" htmlFor="analytics-district">District
            <select id="analytics-district" value={districtFilter} onChange={(event) => setDistrictFilter(event.target.value)} className="mt-1 w-full rounded-lg border border-kumo-fill bg-kumo-base px-3 py-2 text-sm text-kumo-default">
              <option value="">All districts</option>
              {districts.map((district) => <option key={district.id} value={district.id}>{pickBilingualText({ en: district.nameEn, ta: district.nameTa }, locale)}</option>)}
            </select>
          </label>
          <Button type="button" variant="ghost" onClick={() => { setFromDate(''); setToDate(''); setDistrictFilter(''); }}>Reset filters</Button>
        </div>
      </ConsoleSection>

      {loading && !summary && <ConsoleLoading label="Loading persisted analytics…" />}

      {summary && <>
        <section aria-label="Key analytics" className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <LayerCard className="space-y-1 p-4"><p className="text-xs text-kumo-subtle">Tracked events</p><p className="text-2xl font-bold tabular-nums">{summary.totals.totalEvents.toLocaleString()}</p><p className="text-xs text-kumo-subtle">Searches and visitor actions in the selected period</p></LayerCard>
          <LayerCard className="space-y-1 p-4"><p className="text-xs text-kumo-subtle">Farm profile views</p><p className="text-2xl font-bold tabular-nums">{summary.totals.totalViews.toLocaleString()}</p><p className="text-xs text-kumo-subtle">Persisted profile view events</p></LayerCard>
          <LayerCard className="space-y-1 p-4"><p className="text-xs text-kumo-subtle">Contact button clicks</p><p className="text-2xl font-bold tabular-nums">{summary.totals.totalContactIntentClicks.toLocaleString()}</p><p className="text-xs text-amber-700">Intent only — not confirmed calls or chats</p></LayerCard>
          <LayerCard className="space-y-1 p-4"><p className="text-xs text-kumo-subtle">Captured payments</p><p className="text-2xl font-bold tabular-nums text-emerald-700">{formatInr(summary.marketplaceOperations.capturedPaymentsPaise)}</p><p className="text-xs text-kumo-subtle">{summary.marketplaceOperations.capturedPaymentsCount.toLocaleString()} provider-confirmed payments</p></LayerCard>
        </section>

        <ConsoleSection title="Visitor discovery over time" description="Daily search, profile-view and contact-click activity. Call and WhatsApp clicks represent intent only.">
          <DailyActivityChart series={summary.dailySeries} emptyMessage="No analytics events were recorded for these filters." />
        </ConsoleSection>

        <section aria-label="Analytics categories" className="grid gap-5 xl:grid-cols-2">
          <ConsoleSection title="Farm network & verification" description="Lifecycle counts are a current snapshot. Published listings are grouped by district.">
            <div className="grid gap-5 lg:grid-cols-2">
              <AnalyticsBarChart title="Farms by current stage" caption="Current lifecycle snapshot" emptyMessage="No farms in this district." items={summary.farmsByLifecycleStatus.map((row) => ({ key: row.status, label: row.status.replaceAll('_', ' '), value: row.count, tone: row.status === 'PUBLISHED' ? 'forest' : row.status === 'REJECTED' || row.status === 'SUSPENDED' ? 'orange' : 'blue' }))} />
              <AnalyticsBarChart title="Published farms by district" caption="Verified public listings" emptyMessage="No published farms in this scope." items={summary.publishedFarmsByDistrict.map((row) => ({ key: row.districtId, label: row.district ? pickBilingualText({ en: row.district.nameEn, ta: row.district.nameTa }, locale) : 'District', value: row.count, tone: 'forest' }))} />
            </div>
          </ConsoleSection>

          <ConsoleSection title="Marketplace activity" description={summary.marketplaceOperations.payoutDistrictScopeNote}>
            <div className="grid gap-3 sm:grid-cols-2">
              <LayerCard className="p-3"><p className="text-xs text-kumo-subtle">Processed refunds</p><p className="mt-1 text-xl font-bold">{formatInr(summary.marketplaceOperations.processedRefundsPaise)}</p><p className="text-xs text-kumo-subtle">{summary.marketplaceOperations.processedRefundsCount} provider-confirmed refunds</p></LayerCard>
              <LayerCard className="p-3"><p className="text-xs text-kumo-subtle">Settled payouts · all districts</p><p className="mt-1 text-xl font-bold">{formatInr(summary.marketplaceOperations.settledPayoutsPaise)}</p><p className="text-xs text-kumo-subtle">{summary.marketplaceOperations.settledPayoutsCount} payout batches</p></LayerCard>
            </div>
            <div className="mt-4 space-y-2">
              <h3 className="text-sm font-semibold">Bookings by status</h3>
              {summary.marketplaceOperations.bookingsByStatus.length === 0
                ? <p className="text-sm text-kumo-subtle">No bookings were created in this period.</p>
                : <ul className="grid gap-2 sm:grid-cols-2">{summary.marketplaceOperations.bookingsByStatus.map((row) => <li key={row.status} className="flex items-center justify-between rounded-lg border border-kumo-fill px-3 py-2 text-sm"><span>{row.status.replaceAll('_', ' ')}</span><Badge variant={row.status === 'CONFIRMED' || row.status === 'COMPLETED' ? 'green' : 'neutral'}>{row.count}</Badge></li>)}</ul>}
            </div>
          </ConsoleSection>
        </section>

        <section aria-label="Discovery detail" className="grid gap-5 xl:grid-cols-2">
          <ConsoleSection title="Events by type" description="Contact events count button clicks only, not completed calls, messages, or visits.">
            {summary.countsByEventType.length === 0 ? <p className="text-sm text-kumo-subtle">No events for the selected filters.</p> : <ul className="space-y-2">{summary.countsByEventType.map((row) => <li key={row.eventType} className="flex items-center justify-between rounded-lg border border-kumo-fill px-3 py-2 text-sm"><span>{row.eventType.replaceAll('_', ' ')}</span><Badge variant={row.intentOnly ? 'orange' : 'blue'}>{row.count}</Badge></li>)}</ul>}
          </ConsoleSection>
          <ConsoleSection title="Most viewed farms" description="Use this list to understand which published profiles attract visitor interest.">
            {summary.topFarms.length === 0 ? <p className="text-sm text-kumo-subtle">No farm profile activity for the selected filters.</p> : <LayerCard className="overflow-hidden p-0"><Table><Table.Header><Table.Row><Table.Head>Farm</Table.Head><Table.Head>Views</Table.Head><Table.Head>Contact clicks · intent</Table.Head></Table.Row></Table.Header><Table.Body>{summary.topFarms.map((farm) => <Table.Row key={farm.farmId ?? 'unknown'}><Table.Cell className="text-xs font-medium">{farm.farm ? pickBilingualText({ en: farm.farm.name, ta: farm.farm.nameTa }, locale) : 'Farm'}</Table.Cell><Table.Cell className="tabular-nums">{farm.metrics?.views ?? 0}</Table.Cell><Table.Cell className="tabular-nums">{farm.metrics?.contactIntentClicks ?? 0}</Table.Cell></Table.Row>)}</Table.Body></Table></LayerCard>}
          </ConsoleSection>
        </section>
      </>}
    </div>
  );
}

export default function AdminAnalyticsPage() {
  return <OpsShell mode="admin">{({ locale, accessToken, actor, authLoading }) => <AdminAnalyticsInner locale={locale} accessToken={accessToken} actor={actor} authLoading={authLoading} />}</OpsShell>;
}
