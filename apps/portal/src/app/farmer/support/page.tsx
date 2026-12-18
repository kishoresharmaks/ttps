'use client';

import { Badge, Button, Input, InputArea } from '@cloudflare/kumo';
import { ArrowLeftIcon, PlusIcon, ShieldCheckIcon } from '@phosphor-icons/react';
import {
  GOVERNANCE_PRIORITIES,
  SupportedLocale,
  getTranslations,
  pickBilingualText,
} from '@ttps/shared';
import type { FormEvent } from 'react';
import { useEffect, useState } from 'react';
import { FarmerShell } from '../../../components/FarmerShell';
import {
  ConsoleAlert,
  ConsoleEmpty,
  ConsoleLinkButton,
  ConsoleLoading,
  ConsolePageHeader,
  ConsoleSection,
} from '../../../components/KumoConsolePrimitives';
import {
  formatTicketPriorityLabel,
  formatTicketStatusLabel,
} from '../../../lib/ops-labels';
import { ApiErrorPayload, portalApiRequest } from '../../../lib/portal-api';

const FARMER_TICKET_KINDS = [
  { code: 'MODERATION_APPEAL', label: 'Appeal a Farm Decision / Rejection' },
  { code: 'LISTING_QUALITY', label: 'Help Updating Farm Details or Photos' },
  { code: 'SAFETY_INCIDENT', label: 'Report a Safety Issue or Concern' },
] as const;

const FARMER_KIND_LABELS: Record<string, string> = {
  MODERATION_APPEAL: 'Farm Decision Appeal',
  LISTING_QUALITY: 'Listing / Photo Help',
  SAFETY_INCIDENT: 'Safety Issue',
};

interface FarmerFarmOption {
  id: string;
  name: string;
  nameTa: string | null;
  status: string;
}

interface FarmerTicketItem {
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

function FarmerSupportInner({
  locale,
  accessToken,
}: {
  locale: SupportedLocale;
  accessToken: string | null;
}) {
  const t = getTranslations(locale);
  const [farms, setFarms] = useState<FarmerFarmOption[]>([]);
  const [tickets, setTickets] = useState<FarmerTicketItem[]>([]);
  const [showForm, setShowForm] = useState(true);
  const [kind, setKind] = useState<'MODERATION_APPEAL' | 'LISTING_QUALITY' | 'SAFETY_INCIDENT'>(
    'MODERATION_APPEAL'
  );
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
    if (!accessToken) return;
    let active = true;
    Promise.resolve()
      .then(() => {
        if (active) setLoading(true);
        return Promise.all([
          portalApiRequest<FarmerFarmOption[]>('/farmer/farms', { accessToken }),
          portalApiRequest<FarmerTicketItem[]>('/governance/tickets/mine', { accessToken }),
        ]);
      })
      .then(([farmRows, ticketRows]) => {
        if (!active) return;
        setFarms(farmRows);
        setTickets(ticketRows);
        if (!farmId && farmRows[0]) {
          setFarmId(farmRows[0].id);
        }
        if (ticketRows.length > 0) {
          setShowForm(false);
        }
      })
      .catch((err) => {
        if (active) {
          setErrorMsg((err as ApiErrorPayload).message || 'Unable to load support requests');
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [accessToken, farmId, reloadTick]);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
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
      setShowForm(false);
      setStatusMsg('Your appeal / help request has been sent to the TTPS team.');
      setReloadTick((n) => n + 1);
    } catch (err) {
      setErrorMsg((err as ApiErrorPayload).message || 'Could not send request');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-5">
      <ConsolePageHeader
        eyebrow="Farmer Support"
        title="Appeals & Help Desk"
        subtitle="Appeal a farm hold or rejection, ask for help updating your listing, or report an urgent issue to TTPS staff."
        icon={<ShieldCheckIcon size={20} weight="duotone" />}
        actions={
          <div className="flex flex-wrap gap-2">
            <ConsoleLinkButton href="/farmer" variant="secondary">
              <ArrowLeftIcon size={14} />
              <span>Back to My Farms</span>
            </ConsoleLinkButton>
            <Button
              type="button"
              variant={showForm ? 'secondary' : 'primary'}
              icon={<PlusIcon size={14} />}
              onClick={() => setShowForm((v) => !v)}
            >
              {showForm ? 'Close Form' : 'New Appeal / Help Request'}
            </Button>
          </div>
        }
      />

      {errorMsg && <ConsoleAlert variant="error" description={errorMsg} />}
      {statusMsg && <ConsoleAlert variant="success" description={statusMsg} />}

      {showForm && (
        <ConsoleSection
          title="Send an Appeal or Help Request"
          description="Our district staff and Admin team will check your message and reply here."
        >
          <form onSubmit={handleSubmit} className="space-y-3">
            <div className="grid gap-3 md:grid-cols-3">
              <div className="min-w-0">
                <label className="mb-1 block text-xs font-medium text-kumo-subtle">
                  How Can We Help?
                </label>
                <select
                  value={kind}
                  onChange={(e) =>
                    setKind(
                      e.target.value as 'MODERATION_APPEAL' | 'LISTING_QUALITY' | 'SAFETY_INCIDENT'
                    )
                  }
                  className="w-full rounded-lg border border-kumo-fill bg-kumo-base px-3 py-2 text-sm text-kumo-default"
                >
                  {FARMER_TICKET_KINDS.map((item) => (
                    <option key={item.code} value={item.code}>
                      {item.label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="min-w-0">
                <label className="mb-1 block text-xs font-medium text-kumo-subtle">
                  Which Farm? (Optional)
                </label>
                <select
                  value={farmId}
                  onChange={(e) => setFarmId(e.target.value)}
                  className="w-full rounded-lg border border-kumo-fill bg-kumo-base px-3 py-2 text-sm text-kumo-default"
                >
                  <option value="">General Account Question</option>
                  {farms.map((farm) => (
                    <option key={farm.id} value={farm.id}>
                      {pickBilingualText({ en: farm.name, ta: farm.nameTa }, locale)}
                    </option>
                  ))}
                </select>
              </div>
              <div className="min-w-0">
                <label className="mb-1 block text-xs font-medium text-kumo-subtle">Urgency</label>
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
            </div>

            <Input
              label="Short Title"
              type="text"
              required
              placeholder="Example: Please re-check my farm photos after gate repair"
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
            />
            <InputArea
              label="Details"
              rows={3}
              required
              placeholder="Explain what changes you made or what help you need..."
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
            <Button type="submit" variant="primary" loading={busy} disabled={busy}>
              Send Request
            </Button>
          </form>
        </ConsoleSection>
      )}

      <ConsoleSection title={`My Requests & Appeals (${tickets.length})`}>
        {loading ? (
          <ConsoleLoading label={t.common.loading} />
        ) : tickets.length === 0 ? (
          <ConsoleEmpty
            icon={<ShieldCheckIcon size={30} className="text-kumo-subtle" />}
            title="No Requests Yet"
            description="When you appeal a decision or ask for help, updates from TTPS will show up here."
          />
        ) : (
          <div className="space-y-3 text-xs">
            {tickets.map((tk) => (
              <div
                key={tk.id}
                className="rounded-lg border border-kumo-fill bg-kumo-elevated p-3.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-semibold text-kumo-strong">{tk.subject}</span>
                    <Badge variant="blue">{FARMER_KIND_LABELS[tk.kind] ?? tk.kind}</Badge>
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
                </div>
                <p className="mt-1.5 text-kumo-default">{tk.description}</p>
                {tk.farm && (
                  <div className="mt-1 text-kumo-subtle">
                    Farm: {pickBilingualText({ en: tk.farm.name, ta: tk.farm.nameTa }, locale)}
                  </div>
                )}
                {tk.resolutionNotes && (
                  <div className="mt-2 rounded border border-kumo-fill bg-kumo-base px-2.5 py-1.5 text-kumo-strong">
                    TTPS Reply: {tk.resolutionNotes}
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

export default function FarmerSupportPage() {
  return (
    <FarmerShell>
      {({ locale, accessToken }) => (
        <FarmerSupportInner locale={locale} accessToken={accessToken} />
      )}
    </FarmerShell>
  );
}
