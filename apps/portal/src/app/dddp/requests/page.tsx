'use client';

import { Badge, Table } from '@cloudflare/kumo';
import { ClipboardTextIcon } from '@phosphor-icons/react';
import {
  FarmStatus,
  SupportedLocale,
  getTranslations,
  pickBilingualText,
} from '@ttps/shared';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { DddpActor, DddpShell } from '../../../components/DddpShell';
import {
  ConsoleAlert,
  ConsoleEmpty,
  ConsoleLinkButton,
  ConsoleLoading,
  ConsolePageHeader,
  ConsoleSection,
  FarmStatusBadge,
} from '../../../components/KumoConsolePrimitives';
import { formatAuditActionLabel } from '../../../lib/ops-labels';
import { ApiErrorPayload, portalApiRequest } from '../../../lib/portal-api';

interface DistrictSupportRequestRow {
  id: string;
  status: string;
  notes: string | null;
  createdAt: string;
  farm: {
    id: string;
    name: string;
    nameTa: string | null;
    city: string | null;
    status: FarmStatus;
  };
  requestedByName: string;
  assignedDddpCode: string | null;
  assignedToMe: boolean;
}

interface DddpHistoryPayload {
  profile: {
    dddpCode: string;
    district: { nameEn: string; nameTa: string };
  };
  assignments: Array<{
    id: string;
    isActive: boolean;
    assignedAt: string;
    endedAt: string | null;
    endReason: string | null;
    farm: {
      id: string;
      name: string;
      nameTa: string | null;
      city: string | null;
      status: FarmStatus;
    };
  }>;
  activities: Array<{
    id: string;
    action: string;
    targetType: string;
    targetId: string | null;
    farmName?: string | null;
    farmNameTa?: string | null;
    createdAt: string;
  }>;
}

function renderRequestBadge(row: DistrictSupportRequestRow) {
  if (!row.assignedDddpCode) {
    return <Badge variant="orange">Waiting for Coordinator</Badge>;
  }
  if (row.assignedToMe) {
    return (
      <Badge variant={row.status === 'PENDING' ? 'blue' : 'green'}>
        {row.status === 'PENDING' ? 'Help Requested · Assigned to You' : 'Assigned to You'}
      </Badge>
    );
  }
  return <Badge variant="secondary">Assigned to {row.assignedDddpCode}</Badge>;
}

function DddpRequestsInner({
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
  const [requests, setRequests] = useState<DistrictSupportRequestRow[]>([]);
  const [history, setHistory] = useState<DddpHistoryPayload | null>(null);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!accessToken || !actor?.roles.includes('DDDP')) return;
    let active = true;
    Promise.resolve()
      .then(() => {
        if (active) setLoading(true);
        return Promise.all([
          portalApiRequest<DistrictSupportRequestRow[]>('/dddp/requests', { accessToken }),
          portalApiRequest<DddpHistoryPayload>('/dddp/history', { accessToken }),
        ]);
      })
      .then(([reqRows, histPayload]) => {
        if (!active) return;
        setRequests(reqRows);
        setHistory(histPayload);
      })
      .catch((err) => {
        if (active) {
          setErrorMsg(
            (err as ApiErrorPayload).message || 'Unable to load support requests and history'
          );
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [accessToken, actor]);

  if (authLoading) return <ConsoleLoading label={t.common.loading} />;

  return (
    <div className="space-y-5">
      <ConsolePageHeader
        eyebrow="Field Support"
        title="Farmer Help Requests & History"
        subtitle={
          history
            ? `${history.profile.dddpCode} · ${pickBilingualText(
                { en: history.profile.district.nameEn, ta: history.profile.district.nameTa },
                locale
              )} — Track farmers asking for help, your farm assignments, and recent visits.`
            : 'Track farmers asking for help in your district, past farm assignments, and your recent notes.'
        }
        icon={<ClipboardTextIcon size={20} weight="duotone" />}
        actions={
          <ConsoleLinkButton href="/dddp">Back to Assigned Farms</ConsoleLinkButton>
        }
      />

      {errorMsg && <ConsoleAlert variant="error" description={errorMsg} />}
      {loading && <ConsoleLoading label={t.common.loading} />}

      <ConsoleSection
        title={`Farmers Asking for Support (${requests.length})`}
        description="District staff or Admin assign farms to coordinators. If a farm is assigned to you, open it directly below."
      >
        {requests.length === 0 ? (
          <ConsoleEmpty
            icon={<ClipboardTextIcon size={30} className="text-kumo-subtle" />}
            title="No Help Requests Yet"
            description="When a farmer in your district asks for coordinator support, it will appear here."
          />
        ) : (
          <div className="overflow-x-auto">
            <Table>
              <Table.Header>
                <Table.Row>
                  <Table.Head>Farm</Table.Head>
                  <Table.Head>Farmer &amp; Message</Table.Head>
                  <Table.Head>Support Status</Table.Head>
                  <Table.Head>Action</Table.Head>
                </Table.Row>
              </Table.Header>
              <Table.Body>
                {requests.map((row) => (
                  <Table.Row key={row.id}>
                    <Table.Cell>
                      <div className="font-semibold text-kumo-strong">
                        {pickBilingualText({ en: row.farm.name, ta: row.farm.nameTa }, locale)}
                      </div>
                      <div className="mt-1 flex items-center gap-2 text-xs text-kumo-subtle">
                        <span>{row.farm.city || '—'}</span>
                        <FarmStatusBadge
                          status={row.farm.status}
                          label={t.farmerPortal.farms.statuses[row.farm.status]}
                        />
                      </div>
                    </Table.Cell>
                    <Table.Cell className="text-xs text-kumo-default">
                      <div className="font-medium">{row.requestedByName}</div>
                      {row.notes && (
                        <div className="mt-0.5 text-kumo-subtle">“{row.notes}”</div>
                      )}
                      <div className="mt-0.5 text-[11px] text-kumo-subtle">
                        {new Date(row.createdAt).toLocaleDateString()}
                      </div>
                    </Table.Cell>
                    <Table.Cell>{renderRequestBadge(row)}</Table.Cell>
                    <Table.Cell>
                      {row.assignedToMe ? (
                        <ConsoleLinkButton href={`/dddp/farms/${row.farm.id}`}>
                          Open Farm
                        </ConsoleLinkButton>
                      ) : (
                        <span className="text-xs text-kumo-subtle">
                          {row.assignedDddpCode
                            ? `Handled by ${row.assignedDddpCode}`
                            : 'Staff reviewing'}
                        </span>
                      )}
                    </Table.Cell>
                  </Table.Row>
                ))}
              </Table.Body>
            </Table>
          </div>
        )}
      </ConsoleSection>

      <div className="grid gap-5 lg:grid-cols-2">
        <ConsoleSection
          title={`My Farm Assignments (${history?.assignments.length ?? 0})`}
          description="All farms currently or previously assigned to you."
        >
          {!history || history.assignments.length === 0 ? (
            <ConsoleEmpty
              icon={<ClipboardTextIcon size={28} className="text-kumo-subtle" />}
              title="No Assignments Yet"
              description="Your active and past farm assignments will appear here."
            />
          ) : (
            <div className="space-y-2.5 text-xs">
              {history.assignments.map((item) => (
                <div
                  key={item.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-kumo-fill bg-kumo-elevated p-3"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-kumo-strong">
                        {pickBilingualText({ en: item.farm.name, ta: item.farm.nameTa }, locale)}
                      </span>
                      <Badge variant={item.isActive ? 'green' : 'secondary'}>
                        {item.isActive ? 'Active' : 'Ended'}
                      </Badge>
                    </div>
                    <div className="text-kumo-subtle">
                      Assigned on {new Date(item.assignedAt).toLocaleDateString()}
                      {item.endedAt
                        ? ` · Ended ${new Date(item.endedAt).toLocaleDateString()}`
                        : ''}
                    </div>
                    {item.endReason && (
                      <div className="text-kumo-default">Note: {item.endReason}</div>
                    )}
                  </div>
                  {item.isActive && (
                    <ConsoleLinkButton href={`/dddp/farms/${item.farm.id}`}>
                      Open
                    </ConsoleLinkButton>
                  )}
                </div>
              ))}
            </div>
          )}
        </ConsoleSection>

        <ConsoleSection
          title={`My Recent Activity (${history?.activities.length ?? 0})`}
          description="Field notes, suggested edits, and photos you saved."
        >
          {!history || history.activities.length === 0 ? (
            <ConsoleEmpty
              icon={<ClipboardTextIcon size={28} className="text-kumo-subtle" />}
              title="No Recent Activity"
              description="Your field notes, photo uploads, and edit suggestions will show up here."
            />
          ) : (
            <div className="space-y-2 text-xs">
              {history.activities.map((entry) => {
                const farmDisplay = entry.farmName
                  ? pickBilingualText(
                      { en: entry.farmName, ta: entry.farmNameTa ?? null },
                      locale
                    )
                  : entry.targetType === 'Farm'
                    ? 'Assigned Farm'
                    : entry.targetType;
                return (
                  <div
                    key={entry.id}
                    className="flex items-center justify-between gap-3 rounded-lg border border-kumo-fill bg-kumo-elevated p-3"
                  >
                    <div>
                      <div className="font-semibold text-kumo-strong">
                        {formatAuditActionLabel(entry.action)}
                      </div>
                      {entry.targetId && entry.farmName ? (
                        <Link
                          href={`/dddp/farms/${entry.targetId}`}
                          className="text-emerald-700 hover:underline"
                        >
                          {farmDisplay}
                        </Link>
                      ) : (
                        <div className="text-kumo-subtle">{farmDisplay}</div>
                      )}
                    </div>
                    <span className="shrink-0 text-kumo-subtle">
                      {new Date(entry.createdAt).toLocaleDateString()}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </ConsoleSection>
      </div>
    </div>
  );
}

export default function DddpRequestsPage() {
  return (
    <DddpShell>
      {({ locale, accessToken, actor, authLoading }) => (
        <DddpRequestsInner
          locale={locale}
          accessToken={accessToken}
          actor={actor}
          authLoading={authLoading}
        />
      )}
    </DddpShell>
  );
}
