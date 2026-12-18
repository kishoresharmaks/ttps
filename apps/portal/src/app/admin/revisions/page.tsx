'use client';

import { Badge, Button, Input, LayerCard, Table } from '@cloudflare/kumo';
import {
  CheckCircleIcon,
  EyeIcon,
  NotePencilIcon,
  XCircleIcon,
  XIcon,
} from '@phosphor-icons/react';
import {
  CursorPaginatedResult,
  FarmStatus,
  SupportedLocale,
  getTranslations,
  pickBilingualText,
} from '@ttps/shared';
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import {
  CursorNavState,
  CursorPaginationBar,
  buildCursorQueryParams,
  resetCursorNav,
} from '../../../components/CursorPaginationBar';
import {
  ConsoleAlert,
  ConsoleEmpty,
  ConsoleLoading,
  ConsolePageHeader,
  ConsoleSection,
  FarmStatusBadge,
} from '../../../components/KumoConsolePrimitives';
import { OpsActorProfile, OpsShell } from '../../../components/OpsShell';
import { formatRevisionFieldLabel, formatRevisionStatusLabel } from '../../../lib/ops-labels';
import { ApiErrorPayload, portalApiRequest } from '../../../lib/portal-api';

interface DistrictOption {
  id: string;
  nameEn: string;
  nameTa: string;
}

interface AdminRevisionRow {
  id: string;
  farmId: string;
  submittedById: string;
  payload: Record<string, unknown>;
  status: 'PENDING' | 'APPROVED' | 'REJECTED' | string;
  reviewReason: string | null;
  createdAt: string;
  reviewedAt: string | null;
  awaitingFarmerApproval: boolean;
  submittedBy: { id: string; fullName: string | null; email: string | null };
  reviewedBy: { id: string; fullName: string | null } | null;
  farm: {
    id: string;
    name: string;
    nameTa: string | null;
    status: FarmStatus;
    farmerUserId: string;
    city: string | null;
    district: { id: string; code: string; nameEn: string; nameTa: string };
    [key: string]: unknown;
  };
}

function formatRevisionValue(val: unknown): string {
  if (val === null || val === undefined || val === '') return '—';
  if (typeof val === 'boolean') return val ? 'Yes' : 'No';
  return String(val);
}

function AdminRevisionsInner({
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
  const [data, setData] = useState<CursorPaginatedResult<AdminRevisionRow> | null>(null);
  const [districts, setDistricts] = useState<DistrictOption[]>([]);
  const [statusFilter, setStatusFilter] = useState<'PENDING' | 'APPROVED' | 'REJECTED' | ''>('PENDING');
  const [districtFilter, setDistrictFilter] = useState('');
  const [searchInput, setSearchInput] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [nav, setNav] = useState<CursorNavState>(() => resetCursorNav(20));

  const [selected, setSelected] = useState<AdminRevisionRow | null>(null);
  const [reasonInput, setReasonInput] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const canApprove = Boolean(actor?.permissions.includes('farm.approve'));

  useEffect(() => {
    if (!accessToken || !actor?.mfaVerified) return;
    let active = true;
    portalApiRequest<DistrictOption[]>('/admin/districts', { accessToken })
      .then((rows) => {
        if (active) setDistricts(rows);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [accessToken, actor?.mfaVerified]);

  const loadRevisions = useCallback(async () => {
    if (!accessToken || !actor?.mfaVerified) return;
    setLoading(true);
    setErrorMsg(null);
    try {
      const qs = buildCursorQueryParams(nav, {
        status: statusFilter || undefined,
        districtId: districtFilter || undefined,
        search: searchQuery || undefined,
      }).toString();
      const revRes = await portalApiRequest<CursorPaginatedResult<AdminRevisionRow>>(
        `/admin/revisions?${qs}`,
        { accessToken }
      );
      setData(revRes);
      setSelected((prev) =>
        prev ? revRes.items.find((item) => item.id === prev.id) ?? null : null
      );
    } catch (err) {
      setErrorMsg((err as ApiErrorPayload).message || 'Unable to load farm edit requests');
    } finally {
      setLoading(false);
    }
  }, [accessToken, actor?.mfaVerified, districtFilter, nav, searchQuery, statusFilter]);

  useEffect(() => {
    const timer = Promise.resolve().then(() => {
      void loadRevisions();
    });
    void timer;
  }, [loadRevisions]);

  async function handleReview(
    rev: AdminRevisionRow,
    decision: 'APPROVED' | 'REJECTED',
    reasonText?: string
  ) {
    if (!accessToken) return;
    const trimmed = reasonText?.trim() ?? '';
    if (decision === 'REJECTED' && trimmed.length < 3) {
      setErrorMsg('Open View to enter a short reason (min 3 characters) before declining an edit.');
      return;
    }

    setBusyId(rev.id);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      await portalApiRequest(`/admin/farms/${rev.farmId}/revisions/${rev.id}/review`, {
        method: 'POST',
        accessToken,
        body: { decision, reason: trimmed || undefined },
      });
      setStatusMsg(
        decision === 'APPROVED'
          ? `Approved & applied changes to ${rev.farm.name}.`
          : `Declined edit request for ${rev.farm.name}.`
      );
      setReasonInput('');
      setSelected(null);
      await loadRevisions();
    } catch (err) {
      setErrorMsg((err as ApiErrorPayload).message || 'Failed to update edit request');
    } finally {
      setBusyId(null);
    }
  }

  if (authLoading) return <ConsoleLoading label={t.common.loading} />;

  const items = data?.items ?? [];

  return (
    <div className="space-y-5">
      <ConsolePageHeader
        eyebrow={t.opsPortal.adminEyebrow}
        title="Farm Edit Requests"
        subtitle="Quickly review, approve, or decline profile edits submitted by farmers and approved coordinator updates."
        icon={<NotePencilIcon size={20} weight="duotone" />}
      />

      {errorMsg && <ConsoleAlert variant="error" description={errorMsg} />}
      {statusMsg && <ConsoleAlert variant="success" description={statusMsg} />}

      <ConsoleSection title="Filter Edit Requests">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                ['PENDING', 'Pending Review'],
                ['APPROVED', 'Approved'],
                ['REJECTED', 'Declined'],
                ['', 'All'],
              ] as const
            ).map(([code, label]) => (
              <Button
                key={code || 'all'}
                size="sm"
                variant={statusFilter === code ? 'primary' : 'secondary'}
                onClick={() => {
                  setStatusFilter(code);
                  setNav((prev) => resetCursorNav(prev.limit));
                }}
              >
                {label}
              </Button>
            ))}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              setSearchQuery(searchInput.trim());
              setNav((prev) => resetCursorNav(prev.limit));
            }}
            className="flex flex-wrap items-center gap-2"
          >
            <select
              value={districtFilter}
              onChange={(e) => {
                setDistrictFilter(e.target.value);
                setNav((prev) => resetCursorNav(prev.limit));
              }}
              className="h-9 rounded-lg border border-kumo-fill bg-kumo-base px-3 text-sm text-kumo-default outline-none focus:border-emerald-700"
            >
              <option value="">All Districts</option>
              {districts.map((d) => (
                <option key={d.id} value={d.id}>
                  {pickBilingualText({ en: d.nameEn, ta: d.nameTa }, locale)}
                </option>
              ))}
            </select>
            <Input
              aria-label="Search farms"
              type="text"
              placeholder="Search farm or town..."
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
            />
            <Button type="submit" size="sm" variant="secondary">
              Search
            </Button>
            {(searchQuery || districtFilter) && (
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => {
                  setSearchInput('');
                  setSearchQuery('');
                  setDistrictFilter('');
                  setNav((prev) => resetCursorNav(prev.limit));
                }}
              >
                Reset
              </Button>
            )}
          </form>
        </div>
      </ConsoleSection>

      <LayerCard>
        <LayerCard.Secondary className="flex items-center justify-between gap-2">
          <span className="text-sm font-semibold text-kumo-strong">
            Edit Requests ({data?.pagination.total ?? items.length})
          </span>
          <span className="text-xs text-kumo-subtle">
            Click View for full Current vs Proposed field details
          </span>
        </LayerCard.Secondary>

        <LayerCard.Primary className="space-y-3">
          {loading && !data ? (
            <ConsoleLoading label={t.common.loading} />
          ) : items.length === 0 ? (
            <ConsoleEmpty
              icon={<NotePencilIcon size={28} className="text-kumo-subtle" />}
              title="No edit requests match these filters"
              description="Submitted farm profile updates and farmer-accepted coordinator edits will appear here."
            />
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <Table.Header>
                  <Table.Row>
                    <Table.Head>Farm</Table.Head>
                    <Table.Head>Changed Fields</Table.Head>
                    <Table.Head>Status</Table.Head>
                    <Table.Head>Submitted</Table.Head>
                    <Table.Head>Actions</Table.Head>
                  </Table.Row>
                </Table.Header>
                <Table.Body>
                  {items.map((rev) => {
                    const fieldKeys = Object.keys(rev.payload ?? {});
                    const fieldPreview = fieldKeys
                      .slice(0, 3)
                      .map((k) => formatRevisionFieldLabel(k))
                      .join(', ');
                    const remainingFields = fieldKeys.length - 3;

                    return (
                      <Table.Row key={rev.id}>
                        <Table.Cell>
                          <div className="space-y-1">
                            <Link
                              href={`/admin/farms/${rev.farmId}`}
                              className="font-semibold text-kumo-strong hover:underline"
                            >
                              {pickBilingualText(
                                { en: rev.farm.name, ta: rev.farm.nameTa },
                                locale
                              )}
                            </Link>
                            <div className="flex flex-wrap items-center gap-1.5 text-xs text-kumo-subtle">
                              <span>
                                {pickBilingualText(
                                  {
                                    en: rev.farm.district.nameEn,
                                    ta: rev.farm.district.nameTa,
                                  },
                                  locale
                                )}
                                {rev.farm.city ? ` · ${rev.farm.city}` : ''}
                              </span>
                              <FarmStatusBadge
                                status={rev.farm.status}
                                label={t.farmerPortal.farms.statuses[rev.farm.status]}
                              />
                            </div>
                          </div>
                        </Table.Cell>

                        <Table.Cell>
                          <div className="space-y-0.5 text-xs">
                            <Badge variant="neutral">{fieldKeys.length} field(s)</Badge>
                            <p className="text-kumo-subtle">
                              {fieldPreview || '—'}
                              {remainingFields > 0 ? ` +${remainingFields} more` : ''}
                            </p>
                          </div>
                        </Table.Cell>

                        <Table.Cell>
                          {rev.awaitingFarmerApproval ? (
                            <Badge variant="neutral">Waiting on Farmer</Badge>
                          ) : (
                            <Badge
                              variant={
                                rev.status === 'APPROVED'
                                  ? 'green'
                                  : rev.status === 'REJECTED'
                                    ? 'red'
                                    : 'orange'
                              }
                            >
                              {rev.status === 'PENDING'
                                ? 'Ready to Review'
                                : formatRevisionStatusLabel(rev.status)}
                            </Badge>
                          )}
                        </Table.Cell>

                        <Table.Cell className="text-xs text-kumo-subtle">
                          <div className="font-medium text-kumo-default">
                            {rev.submittedBy.fullName || rev.submittedBy.email || '—'}
                          </div>
                          <div>{new Date(rev.createdAt).toLocaleDateString()}</div>
                        </Table.Cell>

                        <Table.Cell>
                          <div className="flex flex-wrap items-center gap-1.5">
                            <Button
                              size="xs"
                              variant="secondary"
                              icon={<EyeIcon size={14} />}
                              onClick={() => {
                                setReasonInput('');
                                setSelected(rev);
                              }}
                            >
                              View
                            </Button>
                            {canApprove &&
                              rev.status === 'PENDING' &&
                              !rev.awaitingFarmerApproval && (
                                <Button
                                  size="xs"
                                  variant="primary"
                                  icon={<CheckCircleIcon size={14} />}
                                  loading={busyId === rev.id}
                                  disabled={busyId !== null}
                                  onClick={() => void handleReview(rev, 'APPROVED')}
                                >
                                  Approve
                                </Button>
                              )}
                          </div>
                        </Table.Cell>
                      </Table.Row>
                    );
                  })}
                </Table.Body>
              </Table>
            </div>
          )}

          <CursorPaginationBar
            itemCount={items.length}
            pagination={data?.pagination}
            nav={nav}
            loading={loading}
            onChange={setNav}
            itemLabel="edit requests"
          />
        </LayerCard.Primary>
      </LayerCard>

      {selected && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="revision-detail-title"
          onClick={() => setSelected(null)}
        >
          <div
            className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-kumo-fill bg-kumo-base shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 border-b border-kumo-fill px-5 py-4">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 id="revision-detail-title" className="text-base font-semibold text-kumo-strong">
                    {pickBilingualText(
                      { en: selected.farm.name, ta: selected.farm.nameTa },
                      locale
                    )}
                  </h2>
                  {selected.awaitingFarmerApproval ? (
                    <Badge variant="neutral">Waiting on Farmer</Badge>
                  ) : (
                    <Badge
                      variant={
                        selected.status === 'APPROVED'
                          ? 'green'
                          : selected.status === 'REJECTED'
                            ? 'red'
                            : 'orange'
                      }
                    >
                      {selected.status === 'PENDING'
                        ? 'Ready to Review'
                        : formatRevisionStatusLabel(selected.status)}
                    </Badge>
                  )}
                </div>
                <p className="text-xs text-kumo-subtle">
                  {pickBilingualText(
                    {
                      en: selected.farm.district.nameEn,
                      ta: selected.farm.district.nameTa,
                    },
                    locale
                  )}{' '}
                  · Submitted by {selected.submittedBy.fullName || selected.submittedBy.email || '—'}{' '}
                  on {new Date(selected.createdAt).toLocaleString()}
                </p>
              </div>
              <button
                type="button"
                aria-label="Close"
                onClick={() => setSelected(null)}
                className="rounded-lg p-1.5 text-kumo-subtle hover:bg-kumo-elevated hover:text-kumo-strong"
              >
                <XIcon size={18} />
              </button>
            </div>

            <div className="space-y-4 p-5 text-xs">
              {selected.awaitingFarmerApproval && (
                <ConsoleAlert
                  variant="info"
                  description="This coordinator suggestion is waiting for the farm owner to accept it before Admin review."
                />
              )}

              <div className="overflow-hidden rounded-xl border border-kumo-fill">
                <table className="w-full text-left border-collapse">
                  <thead className="bg-kumo-elevated text-[11px] font-semibold uppercase text-kumo-subtle">
                    <tr>
                      <th className="px-3 py-2">Field</th>
                      <th className="px-3 py-2">Current Live Value</th>
                      <th className="px-3 py-2">Requested Change</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-kumo-fill bg-kumo-base">
                    {Object.entries(selected.payload ?? {}).map(([fieldKey, nextVal]) => (
                      <tr key={fieldKey}>
                        <td className="px-3 py-2.5 font-semibold text-kumo-strong align-top">
                          {formatRevisionFieldLabel(fieldKey)}
                        </td>
                        <td className="px-3 py-2.5 text-kumo-subtle align-top whitespace-pre-wrap">
                          {formatRevisionValue(selected.farm[fieldKey])}
                        </td>
                        <td className="px-3 py-2.5 font-medium text-emerald-900 align-top whitespace-pre-wrap">
                          {formatRevisionValue(nextVal)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {selected.reviewedAt && (
                <div className="rounded-lg border border-kumo-fill bg-kumo-elevated p-3 text-kumo-subtle">
                  Reviewed by{' '}
                  <span className="font-medium text-kumo-strong">
                    {selected.reviewedBy?.fullName || 'Reviewer'}
                  </span>{' '}
                  on {new Date(selected.reviewedAt).toLocaleString()}
                  {selected.reviewReason ? ` — Reason: ${selected.reviewReason}` : ''}
                </div>
              )}

              {canApprove &&
                selected.status === 'PENDING' &&
                !selected.awaitingFarmerApproval && (
                  <div className="space-y-3 border-t border-kumo-fill pt-4">
                    <Input
                      label="Review Reason (optional for approve, required min 3 chars to decline)"
                      type="text"
                      placeholder="Enter reason if declining..."
                      value={reasonInput}
                      onChange={(e) => setReasonInput(e.target.value)}
                    />
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <Link
                        href={`/admin/farms/${selected.farmId}`}
                        className="text-xs font-medium text-emerald-800 hover:underline"
                      >
                        Open full farm review →
                      </Link>
                      <div className="flex flex-wrap gap-2">
                        <Button
                          size="sm"
                          variant="primary"
                          icon={<CheckCircleIcon size={15} />}
                          loading={busyId === selected.id}
                          disabled={busyId !== null}
                          onClick={() => void handleReview(selected, 'APPROVED', reasonInput)}
                        >
                          Approve &amp; Apply Changes
                        </Button>
                        <Button
                          size="sm"
                          variant="secondary-destructive"
                          icon={<XCircleIcon size={15} />}
                          disabled={busyId !== null}
                          onClick={() => void handleReview(selected, 'REJECTED', reasonInput)}
                        >
                          Decline Edit
                        </Button>
                      </div>
                    </div>
                  </div>
                )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default function AdminRevisionsPage() {
  return (
    <OpsShell mode="admin">
      {({ locale, accessToken, actor, authLoading }) => (
        <AdminRevisionsInner
          locale={locale}
          accessToken={accessToken}
          actor={actor}
          authLoading={authLoading}
        />
      )}
    </OpsShell>
  );
}
