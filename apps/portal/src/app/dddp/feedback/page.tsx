'use client';

import { Badge, Button, Input, InputArea } from '@cloudflare/kumo';
import { ShieldCheckIcon } from '@phosphor-icons/react';
import {
  GOVERNANCE_PRIORITIES,
  SupportedLocale,
  getTranslations,
  pickBilingualText,
} from '@ttps/shared';
import type { FormEvent } from 'react';
import { useEffect, useState } from 'react';
import { DddpActor, DddpShell } from '../../../components/DddpShell';
import {
  ConsoleAlert,
  ConsoleEmpty,
  ConsoleLinkButton,
  ConsoleLoading,
  ConsolePageHeader,
  ConsoleSection,
} from '../../../components/KumoConsolePrimitives';
import { ApiErrorPayload, portalApiRequest } from '../../../lib/portal-api';
import {
  formatTicketKindLabel,
  formatTicketPriorityLabel,
  formatTicketStatusLabel,
} from '../../../lib/ops-labels';

const DDDP_FEEDBACK_KINDS = [
  'LISTING_QUALITY',
  'SAFETY_INCIDENT',
  'CUSTOMER_COMPLAINT',
] as const;

interface AssignedFarmOption {
  assignmentId: string;
  farm: { id: string; name: string; nameTa: string | null };
}

interface SubmittedTicketRow {
  id: string;
  kind: string;
  priority: string;
  status: string;
  subject: string;
  description: string;
  resolutionNotes: string | null;
  createdAt: string;
  farm: { id: string; name: string; nameTa: string | null; status: string } | null;
}

function DddpFeedbackInner({
  locale,
  accessToken,
  actor,
  authLoading,
}: {
  locale: SupportedLocale;
  accessToken: string | null;
  actor: DddpActor | null;
  authLoading: boolean;
}) {
  const t = getTranslations(locale);
  const [farms, setFarms] = useState<AssignedFarmOption[]>([]);
  const [tickets, setTickets] = useState<SubmittedTicketRow[]>([]);
  const [kind, setKind] = useState<(typeof DDDP_FEEDBACK_KINDS)[number]>('LISTING_QUALITY');
  const [priority, setPriority] = useState<(typeof GOVERNANCE_PRIORITIES)[number]>('MEDIUM');
  const [farmId, setFarmId] = useState('');
  const [subject, setSubject] = useState('');
  const [description, setDescription] = useState('');
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [reloadTick, setReloadTick] = useState(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!accessToken || !actor?.roles.includes('DDDP')) return;
    let active = true;
    Promise.resolve()
      .then(() => {
        if (active) setLoading(true);
        return Promise.all([
          portalApiRequest<AssignedFarmOption[]>('/dddp/farms', { accessToken }),
          portalApiRequest<SubmittedTicketRow[]>('/governance/tickets/mine', { accessToken }),
        ]);
      })
      .then(([farmRows, ticketRows]) => {
        if (!active) return;
        setFarms(farmRows);
        setTickets(ticketRows);
      })
      .catch((err) => {
        if (active) setErrorMsg((err as ApiErrorPayload).message || 'Unable to load feedback log');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [accessToken, actor, reloadTick]);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (!accessToken) return;
    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      await portalApiRequest('/governance/tickets', {
        method: 'POST',
        accessToken,
        body: {
          kind,
          priority,
          subject: subject.trim(),
          description: description.trim(),
          farmId: farmId || undefined,
        },
      });
      setSubject('');
      setDescription('');
      setFarmId('');
      setStatusMsg('Feedback / issue submitted to TTPS Staff & Admin governance queue.');
      setReloadTick((n) => n + 1);
    } catch (err) {
      setErrorMsg((err as ApiErrorPayload).message || 'Failed to submit feedback');
    } finally {
      setBusy(false);
    }
  }

  if (authLoading) return <ConsoleLoading label={t.common.loading} />;

  return (
    <div className="space-y-5">
      <ConsolePageHeader
        eyebrow="District Network"
        title="Feedback & Issue Reporting"
        subtitle="Report farmer/visitor feedback, field quality findings, or district improvement needs to TTPS Staff and Admin."
        icon={<ShieldCheckIcon size={20} weight="duotone" />}
        actions={<ConsoleLinkButton href="/dddp">Assigned Farms</ConsoleLinkButton>}
      />

      {errorMsg && <ConsoleAlert variant="error" description={errorMsg} />}
      {statusMsg && <ConsoleAlert variant="success" description={statusMsg} />}

      <ConsoleSection title="Report Field Feedback or Improvement Need">
        <form onSubmit={handleSubmit} className="space-y-3">
          <div className="grid gap-3 md:grid-cols-3">
            <div className="min-w-0">
              <label className="mb-1 block text-xs font-medium text-kumo-subtle">Category</label>
              <select
                value={kind}
                onChange={(e) =>
                  setKind(e.target.value as (typeof DDDP_FEEDBACK_KINDS)[number])
                }
                className="w-full rounded-lg border border-kumo-fill bg-kumo-base px-3 py-2 text-sm text-kumo-default"
              >
                {DDDP_FEEDBACK_KINDS.map((k) => (
                  <option key={k} value={k}>
                    {formatTicketKindLabel(k)}
                  </option>
                ))}
              </select>
            </div>
            <div className="min-w-0">
              <label className="mb-1 block text-xs font-medium text-kumo-subtle">Priority</label>
              <select
                value={priority}
                onChange={(e) =>
                  setPriority(e.target.value as (typeof GOVERNANCE_PRIORITIES)[number])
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
                Assigned Farm (optional)
              </label>
              <select
                value={farmId}
                onChange={(e) => setFarmId(e.target.value)}
                className="w-full rounded-lg border border-kumo-fill bg-kumo-base px-3 py-2 text-sm text-kumo-default"
              >
                <option value="">General District / Program Feedback</option>
                {farms.map((f) => (
                  <option key={f.farm.id} value={f.farm.id}>
                    {pickBilingualText({ en: f.farm.name, ta: f.farm.nameTa }, locale)}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <Input
            label="Subject"
            type="text"
            required
            placeholder="Brief summary of farmer/customer feedback or safety finding..."
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
          />
          <InputArea
            label="Details"
            rows={3}
            required
            placeholder="Describe field observations, improvement needs, or follow-up recommended for TTPS Staff/Admin..."
            value={description}
            onChange={(e) => setDescription(e.target.value)}
          />
          <Button type="submit" variant="primary" loading={busy} disabled={busy}>
            Submit Feedback
          </Button>
        </form>
      </ConsoleSection>

      <ConsoleSection title={`My Submitted Reports (${tickets.length})`}>
        {loading ? (
          <ConsoleLoading label={t.common.loading} />
        ) : tickets.length === 0 ? (
          <ConsoleEmpty
            icon={<ShieldCheckIcon size={30} className="text-kumo-subtle" />}
            title="No Reports Yet"
            description="Your submitted district feedback and escalation tickets will appear here."
          />
        ) : (
          <div className="space-y-3 text-xs">
            {tickets.map((ticket) => (
              <div
                key={ticket.id}
                className="rounded-lg border border-kumo-fill bg-kumo-elevated p-3.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-semibold text-kumo-strong">
                      {ticket.subject}
                    </span>
                    <Badge variant="secondary">{formatTicketKindLabel(ticket.kind)}</Badge>
                    <Badge
                      variant={
                        ticket.status === 'RESOLVED'
                          ? 'green'
                          : ticket.status === 'DISMISSED'
                            ? 'secondary'
                            : 'orange'
                      }
                    >
                      {formatTicketStatusLabel(ticket.status)}
                    </Badge>
                  </div>
                  <span className="text-kumo-subtle">
                    {new Date(ticket.createdAt).toLocaleDateString()}
                  </span>
                </div>
                <p className="mt-1.5 text-kumo-default">{ticket.description}</p>
                {ticket.farm && (
                  <div className="mt-1 text-kumo-subtle">
                    Farm: {pickBilingualText({ en: ticket.farm.name, ta: ticket.farm.nameTa }, locale)}
                  </div>
                )}
                {ticket.resolutionNotes && (
                  <div className="mt-2 rounded bg-kumo-base px-2.5 py-1.5 text-kumo-strong">
                    Resolution: {ticket.resolutionNotes}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </ConsoleSection>
    </div>
  );
}

export default function DddpFeedbackPage() {
  return (
    <DddpShell>
      {({ locale, accessToken, actor, authLoading }) => (
        <DddpFeedbackInner
          locale={locale}
          accessToken={accessToken}
          actor={actor}
          authLoading={authLoading}
        />
      )}
    </DddpShell>
  );
}
