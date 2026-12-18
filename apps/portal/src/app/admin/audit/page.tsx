'use client';

import { Button, Input, LayerCard, Table } from '@cloudflare/kumo';
import { ArrowLeftIcon, ShieldCheckIcon } from '@phosphor-icons/react';
import type { CursorPaginationMeta } from '@ttps/shared';
import { SupportedLocale, getTranslations } from '@ttps/shared';
import type { FormEvent } from 'react';
import { useEffect, useMemo, useState } from 'react';
import {
  CursorNavState,
  CursorPaginationBar,
  buildCursorQueryParams,
  resetCursorNav,
} from '../../../components/CursorPaginationBar';
import {
  ConsoleAlert,
  ConsoleLinkButton,
  ConsoleLoading,
  ConsolePageHeader,
  ConsoleSection,
} from '../../../components/KumoConsolePrimitives';
import { OpsActorProfile, OpsShell } from '../../../components/OpsShell';
import { ApiErrorPayload, portalApiRequest } from '../../../lib/portal-api';

interface AuditLogRow {
  id: string;
  action: string;
  targetType: string;
  targetId: string;
  reason: string | null;
  actorRole: string | null;
  createdAt: string;
  actorUser: { id: string; fullName: string | null } | null;
}
interface AuditResponse { items: AuditLogRow[]; pagination: CursorPaginationMeta }
interface Filters { from: string; to: string; action: string; targetType: string; targetId: string }
const EMPTY_FILTERS: Filters = { from: '', to: '', action: '', targetType: '', targetId: '' };

function AdminAuditInner({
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
  const [draft, setDraft] = useState<Filters>(EMPTY_FILTERS);
  const [filters, setFilters] = useState<Filters>(EMPTY_FILTERS);
  const [nav, setNav] = useState<CursorNavState>(() => resetCursorNav(25));
  const [result, setResult] = useState<AuditResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const query = useMemo(() => {
    const params = buildCursorQueryParams(nav, filters as unknown as Record<string, string>);
    return params.toString();
  }, [filters, nav]);

  useEffect(() => {
    if (!accessToken || !actor?.mfaVerified || !actor.permissions.includes('audit.read')) return;
    let active = true;
    Promise.resolve()
      .then(() => {
        if (active) {
          setLoading(true);
          setError(null);
        }
        return portalApiRequest<AuditResponse>(`/admin/audit-logs?${query}`, { accessToken });
      })
      .then((response) => { if (active) setResult(response); })
      .catch((err) => { if (active) setError((err as ApiErrorPayload).message || 'Unable to load audit history.'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [accessToken, actor?.mfaVerified, actor?.permissions, query]);

  function applyFilters(event: FormEvent) {
    event.preventDefault();
    setNav((prev) => resetCursorNav(prev.limit));
    setFilters({ ...draft, action: draft.action.trim(), targetType: draft.targetType.trim(), targetId: draft.targetId.trim() });
  }

  function resetFilters() {
    setDraft(EMPTY_FILTERS);
    setFilters(EMPTY_FILTERS);
    setNav((prev) => resetCursorNav(prev.limit));
  }

  if (authLoading) return <ConsoleLoading label={t.common.loading} />;
  if (!accessToken || !actor || !actor.mfaVerified) return <ConsoleLinkButton href="/admin/login" variant="primary">{t.opsPortal.signInCta}</ConsoleLinkButton>;
  if (!actor.permissions.includes('audit.read')) return <ConsoleAlert variant="error" title="Audit access required" description="Your Admin account does not have permission to view audit history." />;

  const pagination = result?.pagination;

  return (
    <div className="space-y-5">
      <ConsolePageHeader eyebrow={t.opsPortal.adminEyebrow} title="Audit Log" subtitle="Review immutable records of important account, farm, finance, and governance actions." icon={<ShieldCheckIcon size={20} weight="duotone" />} actions={<ConsoleLinkButton href="/admin/analytics" variant="secondary"><ArrowLeftIcon size={15} />Analytics overview</ConsoleLinkButton>} />
      {error && <ConsoleAlert variant="error" description={error} />}
      <ConsoleSection title="Find an audit record" description="Date filters use full calendar days in Asia/Kolkata. Results are newest first.">
        <form onSubmit={applyFilters} className="space-y-3">
          <div className="grid items-end gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <Input label="From date" type="date" value={draft.from} max={draft.to || undefined} onChange={(event) => setDraft({ ...draft, from: event.target.value })} />
            <Input label="To date" type="date" value={draft.to} min={draft.from || undefined} onChange={(event) => setDraft({ ...draft, to: event.target.value })} />
            <Input label="Action" placeholder="e.g. FARM_PUBLISHED" value={draft.action} onChange={(event) => setDraft({ ...draft, action: event.target.value })} />
            <Input label="Target type" placeholder="e.g. Booking" value={draft.targetType} onChange={(event) => setDraft({ ...draft, targetType: event.target.value })} />
            <Input label="Target ID" placeholder="Full record ID" value={draft.targetId} onChange={(event) => setDraft({ ...draft, targetId: event.target.value })} />
          </div>
          <div className="flex flex-wrap gap-2"><Button type="submit" variant="primary" loading={loading}>Apply filters</Button><Button type="button" variant="ghost" disabled={loading} onClick={resetFilters}>Clear filters</Button></div>
        </form>
      </ConsoleSection>

      <ConsoleSection title="Audit records" description={typeof pagination?.total === 'number' ? `Newest first · ${pagination.total.toLocaleString('en-IN')} matching records` : 'Audit records'}>
          {loading && !result ? <ConsoleLoading label="Loading audit history…" /> : !result || !pagination || result.items.length === 0 ? <p className="rounded-lg border border-dashed border-kumo-fill px-4 py-8 text-center text-sm text-kumo-subtle">No audit records match these filters.</p> : <>
          <LayerCard className="overflow-hidden p-0"><div className="overflow-x-auto"><Table><Table.Header><Table.Row><Table.Head>Action</Table.Head><Table.Head>Target</Table.Head><Table.Head>Actor</Table.Head><Table.Head>Reason</Table.Head><Table.Head>Time (India)</Table.Head></Table.Row></Table.Header><Table.Body>{result.items.map((row) => <Table.Row key={row.id}>
            <Table.Cell className="whitespace-nowrap font-mono text-xs font-semibold">{row.action.replaceAll('_', ' ')}</Table.Cell>
            <Table.Cell className="min-w-40 text-xs"><span className="block">{row.targetType}</span><code title={row.targetId} className="text-kumo-subtle">{row.targetId.slice(0, 8)}…</code></Table.Cell>
            <Table.Cell className="whitespace-nowrap text-xs">{row.actorUser?.fullName || row.actorRole || 'System'}</Table.Cell>
            <Table.Cell className="min-w-48 whitespace-normal text-xs text-kumo-subtle">{row.reason || 'No reason recorded'}</Table.Cell>
            <Table.Cell className="whitespace-nowrap text-xs tabular-nums">{new Date(row.createdAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })}</Table.Cell>
          </Table.Row>)}</Table.Body></Table></div></LayerCard>
          <CursorPaginationBar
            itemCount={result.items.length}
            pagination={pagination}
            nav={nav}
            loading={loading}
            itemLabel="audit records"
            onChange={setNav}
          />
        </>}
      </ConsoleSection>
    </div>
  );
}

export default function AdminAuditPage() {
  return <OpsShell mode="admin">{({ locale, accessToken, actor, authLoading }) => <AdminAuditInner locale={locale} accessToken={accessToken} actor={actor} authLoading={authLoading} />}</OpsShell>;
}
