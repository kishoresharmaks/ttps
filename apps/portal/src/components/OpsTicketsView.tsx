'use client';

import { Badge, Button, Input, InputArea, LayerCard } from '@cloudflare/kumo';
import { PlusIcon, ShieldCheckIcon } from '@phosphor-icons/react';
import {
  CursorPaginationMeta,
  GOVERNANCE_PRIORITIES,
  GOVERNANCE_TICKET_KINDS,
  GOVERNANCE_TICKET_STATUSES,
  SupportedLocale,
  getTranslations,
} from '@ttps/shared';
import type { FormEvent } from 'react';
import { useEffect, useState } from 'react';
import {
  CursorNavState,
  CursorPaginationBar,
  buildCursorQueryParams,
  resetCursorNav,
} from './CursorPaginationBar';
import {
  formatTicketKindLabel,
  formatTicketPriorityLabel,
  formatTicketStatusLabel,
} from '../lib/ops-labels';
import { ApiErrorPayload, portalApiRequest } from '../lib/portal-api';
import {
  ConsoleAlert,
  ConsoleEmpty,
  ConsoleLinkButton,
  ConsoleLoading,
  ConsolePageHeader,
  ConsoleSection,
} from './KumoConsolePrimitives';
import { OpsActorProfile, OpsShell } from './OpsShell';

interface GovernanceTicketItem {
  id: string;
  kind: (typeof GOVERNANCE_TICKET_KINDS)[number];
  status: (typeof GOVERNANCE_TICKET_STATUSES)[number];
  priority: (typeof GOVERNANCE_PRIORITIES)[number];
  subject: string;
  description: string;
  resolutionNotes: string | null;
  createdAt: string;
  resolvedAt: string | null;
  farm: { id: string; name: string; status: string } | null;
  reporter: { id: string; fullName: string | null; email: string | null; phone: string | null } | null;
  resolvedBy: { id: string; fullName: string | null; email: string | null } | null;
}

interface OpsFarmOption {
  id: string;
  name: string;
  city: string;
  district: { nameEn: string };
}

type InboxViewTab = 'NEEDS_ACTION' | 'COMPLETED' | 'ALL' | 'MINE';

const STAFF_CREATABLE_KINDS = ['SAFETY_INCIDENT', 'CUSTOMER_COMPLAINT', 'LISTING_QUALITY'] as const;

function OpsTicketsInner({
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
  const [tickets, setTickets] = useState<GovernanceTicketItem[]>([]);
  const [ticketsPagination, setTicketsPagination] = useState<CursorPaginationMeta | null>(null);
  const [nav, setNav] = useState<CursorNavState>(() => resetCursorNav(25));
  const [myTickets, setMyTickets] = useState<GovernanceTicketItem[]>([]);
  const [farms, setFarms] = useState<OpsFarmOption[]>([]);
  const [viewTab, setViewTab] = useState<InboxViewTab>('NEEDS_ACTION');
  const [kindFilter, setKindFilter] = useState('');
  const [notesByTicketId, setNotesByTicketId] = useState<Record<string, string>>({});

  const [showReportForm, setShowReportForm] = useState(false);
  const [newKind, setNewKind] =
    useState<(typeof GOVERNANCE_TICKET_KINDS)[number]>('SAFETY_INCIDENT');
  const [newPriority, setNewPriority] =
    useState<(typeof GOVERNANCE_PRIORITIES)[number]>('HIGH');
  const [newSubject, setNewSubject] = useState('');
  const [newDescription, setNewDescription] = useState('');
  const [newFarmId, setNewFarmId] = useState('');

  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [reloadTick, setReloadTick] = useState(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!accessToken || !actor?.mfaVerified) return;
    let active = true;
    const params = buildCursorQueryParams(nav, {
      kind: kindFilter,
    });

    Promise.resolve()
      .then(() => {
        if (active) setLoading(true);
        return Promise.all([
          portalApiRequest<{ items: GovernanceTicketItem[]; pagination: CursorPaginationMeta }>(
            `/ops/tickets?${params.toString()}`,
            { accessToken }
          ),
          portalApiRequest<GovernanceTicketItem[]>('/governance/tickets/mine', {
            accessToken,
          }),
          portalApiRequest<{ items: OpsFarmOption[] }>('/ops/farms?limit=100', { accessToken }),
        ]);
      })
      .then(([opsRes, mineRows, farmsRes]) => {
        if (!active) return;
        setTickets(opsRes.items);
        setTicketsPagination(opsRes.pagination);
        setMyTickets(mineRows);
        setFarms(farmsRes.items);
      })
      .catch((err) => {
        if (active) setErrorMsg((err as ApiErrorPayload).message || 'Unable to load issues');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [accessToken, actor?.mfaVerified, kindFilter, nav, reloadTick]);

  async function handleCreateTicket(event: FormEvent) {
    event.preventDefault();
    if (!accessToken) return;
    if (mode === 'staff' && !newFarmId) {
      setErrorMsg('Please select the farm in your district that this issue relates to.');
      return;
    }
    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      await portalApiRequest('/governance/tickets', {
        method: 'POST',
        accessToken,
        body: {
          kind: newKind,
          priority: newPriority,
          subject: newSubject.trim(),
          description: newDescription.trim(),
          farmId: newFarmId || undefined,
        },
      });
      setNewSubject('');
      setNewDescription('');
      setNewFarmId('');
      setShowReportForm(false);
      setStatusMsg('Issue logged and added to the queue.');
      setReloadTick((n) => n + 1);
    } catch (err) {
      setErrorMsg((err as ApiErrorPayload).message || 'Could not log issue');
    } finally {
      setBusy(false);
    }
  }

  async function handleStatusUpdate(
    ticketId: string,
    status: (typeof GOVERNANCE_TICKET_STATUSES)[number]
  ) {
    if (!accessToken) return;
    const note = (notesByTicketId[ticketId] ?? '').trim();
    if ((status === 'RESOLVED' || status === 'DISMISSED') && note.length < 3) {
      setErrorMsg('Please write a short note on what action was taken before closing this issue.');
      return;
    }
    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      await portalApiRequest(`/ops/tickets/${ticketId}/status`, {
        method: 'PATCH',
        accessToken,
        body: {
          status,
          resolutionNotes: note || undefined,
        },
      });
      setNotesByTicketId((prev) => {
        const next = { ...prev };
        delete next[ticketId];
        return next;
      });
      setStatusMsg(`Issue updated to: ${formatTicketStatusLabel(status)}.`);
      setReloadTick((n) => n + 1);
    } catch (err) {
      setErrorMsg((err as ApiErrorPayload).message || 'Could not update issue');
    } finally {
      setBusy(false);
    }
  }

  if (authLoading) return <ConsoleLoading label={t.common.loading} />;
  if (!accessToken || !actor || !actor.mfaVerified) {
    return (
      <ConsoleLinkButton href={`/${mode}/login`} variant="primary">
        {t.opsPortal.signInCta}
      </ConsoleLinkButton>
    );
  }

  const openCount = tickets.filter(
    (tk) => tk.status === 'OPEN' || tk.status === 'IN_REVIEW'
  ).length;
  const completedCount = tickets.filter(
    (tk) => tk.status === 'RESOLVED' || tk.status === 'DISMISSED'
  ).length;

  const visibleTickets =
    viewTab === 'MINE'
      ? myTickets
      : viewTab === 'NEEDS_ACTION'
        ? tickets.filter((tk) => tk.status === 'OPEN' || tk.status === 'IN_REVIEW')
        : viewTab === 'COMPLETED'
          ? tickets.filter((tk) => tk.status === 'RESOLVED' || tk.status === 'DISMISSED')
          : tickets;

  const creatableKinds = mode === 'staff' ? STAFF_CREATABLE_KINDS : GOVERNANCE_TICKET_KINDS;

  return (
    <div className="space-y-5">
      <ConsolePageHeader
        eyebrow={mode === 'admin' ? t.opsPortal.adminEyebrow : t.opsPortal.staffEyebrow}
        title="Issues, Complaints & Appeals"
        subtitle={
          mode === 'admin'
            ? 'Review farmer listing appeals, visitor complaints, and safety flags across all districts.'
            : 'Check incoming farmer appeals, visitor complaints, and safety flags in your districts.'
        }
        icon={<ShieldCheckIcon size={20} weight="duotone" />}
        actions={
          <Button
            type="button"
            variant={showReportForm ? 'secondary' : 'primary'}
            icon={<PlusIcon size={14} />}
            onClick={() => setShowReportForm((v) => !v)}
          >
            {showReportForm ? 'Close Form' : 'Log Complaint / Flag Safety'}
          </Button>
        }
      />

      {errorMsg && <ConsoleAlert variant="error" description={errorMsg} />}
      {statusMsg && <ConsoleAlert variant="success" description={statusMsg} />}

      {showReportForm && (
        <ConsoleSection
          title="Log a Visitor Complaint or Safety Flag"
          description={
            mode === 'staff'
              ? 'Use this when a visitor calls with a complaint or you spot a farm safety/listing issue during checks.'
              : 'Log an appeal, complaint, or safety issue for team follow-up.'
          }
        >
          <form onSubmit={handleCreateTicket} className="space-y-3">
            <div className="grid gap-3 md:grid-cols-3">
              <div className="min-w-0">
                <label className="mb-1 block text-xs font-medium text-kumo-subtle">Issue Type</label>
                <select
                  value={newKind}
                  onChange={(e) =>
                    setNewKind(e.target.value as (typeof GOVERNANCE_TICKET_KINDS)[number])
                  }
                  className="w-full rounded-lg border border-kumo-fill bg-kumo-base px-3 py-2 text-sm text-kumo-default"
                >
                  {creatableKinds.map((k) => (
                    <option key={k} value={k}>
                      {formatTicketKindLabel(k)}
                    </option>
                  ))}
                </select>
              </div>
              <div className="min-w-0">
                <label className="mb-1 block text-xs font-medium text-kumo-subtle">Urgency</label>
                <select
                  value={newPriority}
                  onChange={(e) =>
                    setNewPriority(e.target.value as (typeof GOVERNANCE_PRIORITIES)[number])
                  }
                  className="w-full rounded-lg border border-kumo-fill bg-kumo-base px-3 py-2 text-sm text-kumo-default"
                >
                  {GOVERNANCE_PRIORITIES.map((p) => (
                    <option key={p} value={p}>
                      {formatTicketPriorityLabel(p)}
                    </option>
                  ))}
                </select>
              </div>
              <div className="min-w-0">
                <label className="mb-1 block text-xs font-medium text-kumo-subtle">
                  {mode === 'staff' ? 'Farm in Your District' : 'Related Farm (Optional)'}
                </label>
                <select
                  required={mode === 'staff'}
                  value={newFarmId}
                  onChange={(e) => setNewFarmId(e.target.value)}
                  className="w-full rounded-lg border border-kumo-fill bg-kumo-base px-3 py-2 text-sm text-kumo-default"
                >
                  <option value="">
                    {mode === 'staff' ? 'Choose a farm...' : 'General Issue (No Specific Farm)'}
                  </option>
                  {farms.map((farm) => (
                    <option key={farm.id} value={farm.id}>
                      {farm.name} — {farm.district.nameEn}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <Input
              label="Short Title"
              type="text"
              required
              className="w-full"
              placeholder="Briefly state what happened..."
              value={newSubject}
              onChange={(e) => setNewSubject(e.target.value)}
            />
            <InputArea
              rows={2}
              required
              placeholder="Describe what happened and any follow-up needed..."
              value={newDescription}
              onChange={(e) => setNewDescription(e.target.value)}
            />
            <Button type="submit" variant="primary" loading={busy} disabled={busy}>
              Save Issue
            </Button>
          </form>
        </ConsoleSection>
      )}

      <ConsoleSection
        title={`Issues & Appeals Inbox (${visibleTickets.length})`}
        actions={
          <select
            value={kindFilter}
            onChange={(e) => {
              setKindFilter(e.target.value);
              setNav((prev) => resetCursorNav(prev.limit));
            }}
            className="rounded-lg border border-kumo-fill bg-kumo-base px-2.5 py-1.5 text-xs text-kumo-default"
          >
            <option value="">All Issue Types</option>
            {GOVERNANCE_TICKET_KINDS.map((k) => (
              <option key={k} value={k}>
                {formatTicketKindLabel(k)}
              </option>
            ))}
          </select>
        }
      >
        <div className="flex flex-wrap gap-2 border-b border-kumo-fill pb-3">
          {(
            [
              { id: 'NEEDS_ACTION', label: `Needs Attention (${openCount})` },
              { id: 'COMPLETED', label: `Completed (${completedCount})` },
              { id: 'ALL', label: `All (${tickets.length})` },
              { id: 'MINE', label: `Reported by Me (${myTickets.length})` },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setViewTab(tab.id)}
              className={
                viewTab === tab.id
                  ? 'rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white'
                  : 'rounded-lg border border-kumo-fill bg-kumo-elevated px-3 py-1.5 text-xs font-medium text-kumo-default hover:bg-kumo-base'
              }
            >
              {tab.label}
            </button>
          ))}
        </div>

        {loading && <ConsoleLoading label={t.common.loading} />}

        <div className="space-y-3 text-xs">
          {visibleTickets.length === 0 && !loading && (
            <ConsoleEmpty
              icon={<ShieldCheckIcon size={28} className="text-kumo-subtle" />}
              title="All Clear"
              description="No issues or appeals are waiting in this view."
            />
          )}

          {visibleTickets.map((tk) => {
            const isActionable =
              viewTab !== 'MINE' && (tk.status === 'OPEN' || tk.status === 'IN_REVIEW');
            return (
              <LayerCard key={tk.id}>
                <LayerCard.Secondary className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-semibold text-kumo-strong">{tk.subject}</span>
                    <Badge variant="blue">{formatTicketKindLabel(tk.kind)}</Badge>
                    <Badge
                      variant={
                        tk.priority === 'CRITICAL' || tk.priority === 'HIGH' ? 'red' : 'neutral'
                      }
                    >
                      {formatTicketPriorityLabel(tk.priority)}
                    </Badge>
                    <Badge
                      variant={
                        tk.status === 'RESOLVED'
                          ? 'green'
                          : tk.status === 'DISMISSED'
                            ? 'neutral'
                            : 'orange'
                      }
                    >
                      {formatTicketStatusLabel(tk.status)}
                    </Badge>
                  </div>
                  <span className="text-kumo-subtle">
                    {new Date(tk.createdAt).toLocaleDateString()}
                  </span>
                </LayerCard.Secondary>
                <LayerCard.Primary className="space-y-2.5">
                  <p className="text-kumo-default">{tk.description}</p>
                  <div className="flex flex-wrap gap-x-5 gap-y-1 text-kumo-subtle">
                    {tk.reporter && (
                      <span>
                        From: {tk.reporter.fullName || tk.reporter.email || 'Team / Farmer'}
                      </span>
                    )}
                    {tk.farm && (
                      <span>
                        Farm: {tk.farm.name} (
                        {t.farmerPortal.farms.statuses[
                          tk.farm.status as keyof typeof t.farmerPortal.farms.statuses
                        ] ?? tk.farm.status}
                        )
                      </span>
                    )}
                  </div>
                  {tk.resolutionNotes && (
                    <div className="rounded border border-kumo-fill bg-kumo-elevated px-2.5 py-1.5 text-kumo-default">
                      Action Taken: {tk.resolutionNotes}
                    </div>
                  )}
                  {isActionable && (
                    <div className="flex flex-col gap-2 border-t border-kumo-fill pt-2.5 sm:flex-row sm:items-end">
                      <div className="min-w-0 flex-1">
                        <Input
                          size="sm"
                          type="text"
                          placeholder="Write action taken (required to resolve or close)..."
                          value={notesByTicketId[tk.id] ?? ''}
                          onChange={(e) =>
                            setNotesByTicketId((prev) => ({ ...prev, [tk.id]: e.target.value }))
                          }
                        />
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {tk.status === 'OPEN' && (
                          <Button
                            size="xs"
                            variant="secondary"
                            disabled={busy}
                            onClick={() => handleStatusUpdate(tk.id, 'IN_REVIEW')}
                          >
                            Start Checking
                          </Button>
                        )}
                        <Button
                          size="xs"
                          variant="primary"
                          disabled={busy}
                          onClick={() => handleStatusUpdate(tk.id, 'RESOLVED')}
                        >
                          Mark Resolved
                        </Button>
                        <Button
                          size="xs"
                          variant="secondary-destructive"
                          disabled={busy}
                          onClick={() => handleStatusUpdate(tk.id, 'DISMISSED')}
                        >
                          Close (No Action)
                        </Button>
                      </div>
                    </div>
                  )}
                </LayerCard.Primary>
              </LayerCard>
            );
          })}
        </div>
        {viewTab !== 'MINE' && (
          <CursorPaginationBar
            itemCount={tickets.length}
            pagination={ticketsPagination}
            nav={nav}
            loading={loading}
            itemLabel="issues"
            onChange={setNav}
          />
        )}
      </ConsoleSection>
    </div>
  );
}

export function OpsTicketsView({ mode }: { mode: 'admin' | 'staff' }) {
  return (
    <OpsShell mode={mode}>
      {({ locale, accessToken, actor, authLoading }) => (
        <OpsTicketsInner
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
