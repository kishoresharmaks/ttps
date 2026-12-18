'use client';

import { Badge, Button, Input, LayerCard, Table } from '@cloudflare/kumo';
import { ArrowDownIcon, ChartBarIcon } from '@phosphor-icons/react';
import { SupportedLocale, getTranslations, pickBilingualText } from '@ttps/shared';
import { useEffect, useState } from 'react';
import {
  ConsoleAlert,
  ConsoleLinkButton,
  ConsoleLoading,
  ConsolePageHeader,
  ConsoleSection,
} from '../../../components/KumoConsolePrimitives';
import { OpsActorProfile, OpsShell } from '../../../components/OpsShell';
import {
  AnalyticsReportCategory,
  AnalyticsReportSummary,
  buildAnalyticsReportRows,
} from '../../../lib/analytics-reports';
import { ApiErrorPayload, getApiBaseUrl, portalApiRequest } from '../../../lib/portal-api';

interface DistrictOption { id: string; nameEn: string; nameTa: string; state: string }

const reports: Array<{ id: AnalyticsReportCategory; title: string; description: string; purpose: string }> = [
  { id: 'discovery', title: 'Discovery & Contact Intent', description: 'Searches, farm profile views, contact clicks, daily activity and engaged farms.', purpose: 'Understand how visitors find farms and where they show interest. Contact clicks are intent only.' },
  { id: 'farms', title: 'Farm Network & Verification', description: 'Farm lifecycle stages and published listings by district.', purpose: 'Review the current verification and public listing footprint. Lifecycle counts are a snapshot, not historical period totals.' },
  { id: 'marketplace', title: 'Bookings & Payments', description: 'Bookings by status, captured payments, processed refunds and settled payouts.', purpose: 'Review marketplace activity for the selected period. Payout totals remain platform-wide.' },
];

function AdminReportsInner({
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
  const [category, setCategory] = useState<AnalyticsReportCategory>('discovery');
  const [summary, setSummary] = useState<AnalyticsReportSummary | null>(null);
  const [districts, setDistricts] = useState<DistrictOption[]>([]);
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [districtId, setDistrictId] = useState('');
  const [loading, setLoading] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!accessToken || !actor?.mfaVerified || !actor.permissions.includes('audit.read')) return;
    let active = true;
    const params = new URLSearchParams();
    if (from) params.set('from', from);
    if (to) params.set('to', to);
    if (districtId) params.set('districtId', districtId);
    const query = params.toString();
    Promise.resolve()
      .then(() => {
        if (active) {
          setLoading(true);
          setError(null);
        }
        return Promise.all([
          portalApiRequest<AnalyticsReportSummary>(`/public/analytics/summary${query ? `?${query}` : ''}`, { accessToken }),
          portalApiRequest<DistrictOption[]>('/admin/districts', { accessToken }),
        ]);
      })
      .then(([data, districtRows]) => {
        if (!active) return;
        setSummary(data);
        setDistricts(districtRows);
      })
      .catch((err) => { if (active) setError((err as ApiErrorPayload).message || 'Unable to generate report preview.'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [accessToken, actor?.mfaVerified, actor?.permissions, from, to, districtId]);

  async function downloadReport() {
    if (!accessToken) return;
    setDownloading(true);
    setError(null);
    try {
      const params = new URLSearchParams({ category });
      if (from) params.set('from', from);
      if (to) params.set('to', to);
      if (districtId) params.set('districtId', districtId);
      const response = await fetch(`${getApiBaseUrl()}/public/analytics/export.csv?${params.toString()}`, {
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      if (!response.ok) throw new Error('Could not download report. Refresh your Admin session and try again.');
      const blobUrl = URL.createObjectURL(await response.blob());
      const link = document.createElement('a');
      link.href = blobUrl;
      link.download = `ttps-${category}-report.csv`;
      document.body.append(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(blobUrl), 1000);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not download report.');
    } finally {
      setDownloading(false);
    }
  }

  if (authLoading) return <ConsoleLoading label={t.common.loading} />;
  if (!accessToken || !actor || !actor.mfaVerified) return <ConsoleLinkButton href="/admin/login" variant="primary">{t.opsPortal.signInCta}</ConsoleLinkButton>;
  if (!actor.permissions.includes('audit.read')) return <ConsoleAlert variant="error" title="Reports access required" description="Your Admin account does not have permission to view analytics reports." />;

  const activeReport = reports.find((item) => item.id === category)!;
  const rows = summary ? buildAnalyticsReportRows(summary, category) : [];

  return (
    <div className="space-y-5">
      <ConsolePageHeader
        eyebrow={t.opsPortal.adminEyebrow}
        title="Reports"
        subtitle="Choose a report, set its scope, review what it contains, then download a clean CSV. Reports are generated on demand."
        icon={<ChartBarIcon size={20} weight="duotone" />}
        actions={<ConsoleLinkButton href="/admin/analytics" variant="secondary">Analytics overview</ConsoleLinkButton>}
      />
      {error && <ConsoleAlert variant="error" description={error} />}

      <ConsoleSection title="Choose a report" description="Each report is focused on one business question and uses persisted platform data.">
        <div className="grid gap-3 lg:grid-cols-3">
          {reports.map((report) => <button key={report.id} type="button" aria-pressed={category === report.id} onClick={() => setCategory(report.id)} className={`rounded-xl border p-4 text-left transition-colors ${category === report.id ? 'border-emerald-700 bg-emerald-50' : 'border-kumo-fill bg-kumo-base hover:bg-kumo-elevated'}`}>
            <span className="flex items-center justify-between gap-2"><strong className="text-sm text-kumo-strong">{report.title}</strong>{category === report.id && <Badge variant="green">Selected</Badge>}</span>
            <span className="mt-2 block text-xs leading-5 text-kumo-subtle">{report.description}</span>
          </button>)}
        </div>
      </ConsoleSection>

      <ConsoleSection title="Report filters" description="Dates use Asia/Kolkata. Leave both dates blank to use the latest 30 days.">
        <div className="grid items-end gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Input label="From date" type="date" value={from} max={to || undefined} onChange={(event) => setFrom(event.target.value)} />
          <Input label="To date" type="date" value={to} min={from || undefined} onChange={(event) => setTo(event.target.value)} />
          <label htmlFor="report-district" className="text-xs font-medium text-kumo-subtle">District
            <select id="report-district" value={districtId} onChange={(event) => setDistrictId(event.target.value)} className="mt-1 w-full rounded-lg border border-kumo-fill bg-kumo-base px-3 py-2 text-sm text-kumo-default">
              <option value="">All districts</option>
              {districts.map((district) => <option key={district.id} value={district.id}>{pickBilingualText({ en: district.nameEn, ta: district.nameTa }, locale)}</option>)}
            </select>
          </label>
          <Button type="button" variant="ghost" onClick={() => { setFrom(''); setTo(''); setDistrictId(''); }}>Reset filters</Button>
        </div>
      </ConsoleSection>

      {loading && !summary && <ConsoleLoading label="Preparing report preview…" />}
      {summary && <>
        <ConsoleSection title={activeReport.title} description={activeReport.purpose} actions={<Button type="button" variant="primary" loading={downloading} disabled={downloading || loading} onClick={() => void downloadReport()}><ArrowDownIcon size={15} />Download CSV</Button>}>
          <div className="mb-4 flex flex-wrap gap-2 text-xs text-kumo-subtle">
            <Badge variant="neutral">Period: {summary.filters.from} – {summary.filters.to}</Badge>
            <Badge variant="neutral">{districtId ? districts.find((item) => item.id === districtId)?.nameEn ?? 'Selected district' : 'All districts'}</Badge>
            <span>Generated {new Date(summary.generatedAt).toLocaleString()}</span>
          </div>
          {rows.length === 0 ? <p className="rounded-lg border border-dashed border-kumo-fill px-4 py-8 text-center text-sm text-kumo-subtle">No data is available for this report and filter combination.</p> : <LayerCard className="overflow-hidden p-0"><Table><Table.Header><Table.Row><Table.Head>Measure</Table.Head><Table.Head>Group</Table.Head><Table.Head>Value</Table.Head><Table.Head>How to read it</Table.Head></Table.Row></Table.Header><Table.Body>{rows.map((row, index) => <Table.Row key={`${row.metric}-${row.dimension}-${index}`}><Table.Cell className="text-sm font-medium">{row.metric}</Table.Cell><Table.Cell className="text-sm">{row.dimension}</Table.Cell><Table.Cell className="text-sm font-semibold tabular-nums">{row.value} <span className="font-normal text-kumo-subtle">{row.unit}</span></Table.Cell><Table.Cell className="max-w-md whitespace-normal text-xs text-kumo-subtle">{row.context}</Table.Cell></Table.Row>)}</Table.Body></Table></LayerCard>}
        </ConsoleSection>
        <ConsoleAlert variant="info" title="Report delivery" description="Email scheduling is currently disabled. Downloaded files contain aggregates only; contact clicks are intent signals and not confirmed outcomes." />
      </>}
    </div>
  );
}

export default function AdminReportsPage() {
  return <OpsShell mode="admin">{({ locale, accessToken, actor, authLoading }) => <AdminReportsInner locale={locale} accessToken={accessToken} actor={actor} authLoading={authLoading} />}</OpsShell>;
}
