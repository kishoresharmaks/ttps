'use client';

import { Badge, Button, Input, LayerCard, Table } from '@cloudflare/kumo';
import {
  CheckCircleIcon,
  ClockIcon,
  CurrencyInrIcon,
  LockKeyIcon,
  WarningCircleIcon,
} from '@phosphor-icons/react';
import { CursorPaginationMeta } from '@ttps/shared';
import type { FormEvent } from 'react';
import { useCallback, useEffect, useState } from 'react';
import { ApiErrorPayload, portalApiRequest } from '../lib/portal-api';
import {
  CursorNavState,
  CursorPaginationBar,
  buildCursorQueryParams,
  resetCursorNav,
} from './CursorPaginationBar';
import {
  BookingStatusBadge,
  ConsoleAlert,
  ConsoleLinkButton,
  ConsoleLoading,
  ConsolePageHeader,
  ConsoleSection,
} from './KumoConsolePrimitives';

type TimeframePreset = 'all' | 'thisMonth' | 'last7' | 'last30' | 'custom';

interface RevenueBookingRow {
  id: string;
  bookingCode: string;
  slotDate: string;
  guestCount: number;
  status: string;
  subtotalPaise: number;
  commissionBps: number;
  platformCommissionPaise: number;
  payoutTaxBps: number;
  payoutTaxPaise: number;
  farmerNetPaise: number;
  totalPayablePaise: number;
  createdAt: string;
  farm: { id: string; name: string; partnerType: string };
  experience: { id: string; titleEn: string };
  slot: { startTime: string; endTime: string } | null;
  paymentProvider: string | null;
  paymentStatus: string | null;
  paidAt: string | null;
  commissionReceivable: { id: string; status: string; amountPaise: number } | null;
  payoutUnlockState:
    | 'DIRECT_AT_GATE'
    | 'CANCELLED'
    | 'INCLUDED_IN_PAYOUT'
    | 'UNLOCKED_FOR_PAYOUT'
    | 'LOCKED_UNTIL_CHECKOUT';
}

interface OwnerPayoutRow {
  id: string;
  requestedByUserId: string | null;
  grossAmountPaise: number | null;
  deductionPaise: number;
  deductionReason: string | null;
  settledReceivableCount: number;
  amountPaise: number;
  status: string;
  referenceNote: string | null;
  settlementMethod: string | null;
  settlementReference: string | null;
  payoutDestinationSummary: string | null;
  paidAt: string | null;
  createdAt: string;
}

interface OwnerRevenueResponse {
  payoutProfile: {
    configured: boolean;
    preferredMethod: string | null;
    destinationSummary: string | null;
  };
  farms: Array<{
    id: string;
    name: string;
    partnerType: string;
    status: string;
    district: { nameEn: string } | null;
  }>;
  walletSummary: {
    availableForPayoutPaise: number;
    rawUnsettledNetPaise: number;
    unlockedEarningCount: number;
    pendingVisitHoldPaise: number;
    pendingVisitHoldGrossPaise: number;
    pendingVisitHoldCount: number;
    inProgressPayoutPaise: number;
    inProgressPayoutCount: number;
    lifetimePaidPaise: number;
    lifetimePaidCount: number;
    lifetimeDeductionPaise: number;
    outstandingCommissionReceivablePaise: number;
    outstandingCommissionReceivableCount: number;
  };
  timeframeSummary: {
    totalBookingCount: number;
    completedVisitCount: number;
    upcomingVisitCount: number;
    grossBookingPaise: number;
    onlineGrossPaise: number;
    onlineCommissionPaise: number;
    onlineTaxPaise: number;
    onlineNetEarningsPaise: number;
    onlineUnlockedNetPaise: number;
    onlinePendingHoldNetPaise: number;
    payOnArrivalCollectedPaise: number;
    payOnArrivalPendingPaise: number;
    payOnArrivalCommissionPaise: number;
  };
  bookingsPage: {
    items: RevenueBookingRow[];
    pagination: CursorPaginationMeta;
  };
  payouts: OwnerPayoutRow[];
}

function formatInr(paise: number): string {
  return `₹${(paise / 100).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function formatIstDate(date: Date): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date);
}

function computePresetDates(preset: TimeframePreset): { fromDate: string; toDate: string } {
  if (preset === 'all' || preset === 'custom') return { fromDate: '', toDate: '' };
  const now = new Date();
  const today = formatIstDate(now);
  if (preset === 'thisMonth') {
    return { fromDate: `${today.slice(0, 7)}-01`, toDate: today };
  }
  const days = preset === 'last7' ? 6 : 29;
  const start = new Date(now.getTime() - days * 86_400_000);
  return { fromDate: formatIstDate(start), toDate: today };
}

const UNLOCK_BADGE: Record<
  RevenueBookingRow['payoutUnlockState'],
  { label: string; variant: 'green' | 'warning' | 'blue' | 'neutral' | 'red' }
> = {
  UNLOCKED_FOR_PAYOUT: { label: 'Unlocked (Ready)', variant: 'green' },
  LOCKED_UNTIL_CHECKOUT: { label: 'Locked Until Check-out', variant: 'warning' },
  INCLUDED_IN_PAYOUT: { label: 'Included in Payout', variant: 'blue' },
  DIRECT_AT_GATE: { label: 'Collected at Gate', variant: 'neutral' },
  CANCELLED: { label: 'Cancelled', variant: 'red' },
};

const PAYOUT_STATUS_BADGE: Record<
  string,
  { label: string; variant: 'warning' | 'blue' | 'green' | 'red' }
> = {
  PENDING: { label: 'Pending Finance Review', variant: 'warning' },
  APPROVED: { label: 'Approved for Transfer', variant: 'blue' },
  HELD: { label: 'On Hold', variant: 'warning' },
  FAILED: { label: 'Failed (Released)', variant: 'red' },
  PAID: { label: 'Paid', variant: 'green' },
};

export function OwnerRevenueWorkspace({
  mode,
  accessToken,
}: {
  mode: 'farmer' | 'franchise' | 'partner';
  accessToken: string | null;
}) {
  const profileHref =
    mode === 'farmer' ? '/farmer/profile' : mode === 'franchise' ? '/franchise/profile' : '/partner/profile';
  const partnerTypeFilter =
    mode === 'franchise' ? 'FRANCHISE' : mode === 'partner' ? 'INDEPENDENT' : undefined;

  const [preset, setPreset] = useState<TimeframePreset>('all');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [farmId, setFarmId] = useState('');
  const [nav, setNav] = useState<CursorNavState>(() => resetCursorNav(20));

  const [data, setData] = useState<OwnerRevenueResponse | null>(null);
  const [requestNote, setRequestNote] = useState('');
  const [loading, setLoading] = useState(false);
  const [requesting, setRequesting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const loadRevenue = useCallback(async () => {
    if (!accessToken) return;
    if (fromDate && toDate && toDate < fromDate) {
      setErrorMsg('End date must be on or after start date.');
      return;
    }
    setLoading(true);
    setErrorMsg(null);
    try {
      const qs = buildCursorQueryParams(nav, {
        farmId: farmId || undefined,
        partnerType: partnerTypeFilter,
        fromDate: fromDate || undefined,
        toDate: toDate || undefined,
      }).toString();
      const res = await portalApiRequest<OwnerRevenueResponse>(`/owner/finance/revenue?${qs}`, {
        accessToken,
      });
      setData(res);
    } catch (err) {
      setErrorMsg((err as ApiErrorPayload).message || 'Unable to load revenue and payout details.');
    } finally {
      setLoading(false);
    }
  }, [accessToken, farmId, fromDate, nav, partnerTypeFilter, toDate]);

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (active) {
        void loadRevenue();
      }
    });
    return () => {
      active = false;
    };
  }, [loadRevenue]);

  function handlePresetChange(nextPreset: TimeframePreset) {
    setPreset(nextPreset);
    if (nextPreset !== 'custom') {
      const range = computePresetDates(nextPreset);
      setFromDate(range.fromDate);
      setToDate(range.toDate);
      setNav((prev) => resetCursorNav(prev.limit));
    }
  }

  async function handleRequestPayout(event: FormEvent) {
    event.preventDefault();
    if (!accessToken) return;
    setErrorMsg(null);
    setStatusMsg(null);
    setRequesting(true);
    try {
      await portalApiRequest('/owner/payouts/request', {
        method: 'POST',
        accessToken,
        body: {
          referenceNote: requestNote.trim() || undefined,
        },
      });
      setRequestNote('');
      setStatusMsg(
        'Payout request submitted to TTPS Finance. Your unlocked balance is now in the Pending Finance Review batch.'
      );
      await loadRevenue();
    } catch (err) {
      setErrorMsg((err as ApiErrorPayload).message || 'Unable to submit payout request.');
    } finally {
      setRequesting(false);
    }
  }

  const wallet = data?.walletSummary;
  const tf = data?.timeframeSummary;
  const hasOpenPayout = Boolean(
    data?.payouts.some((p) => p.status === 'PENDING' || p.status === 'APPROVED' || p.status === 'HELD')
  );
  const canRequestPayout = Boolean(
    data?.payoutProfile.configured &&
      wallet &&
      wallet.availableForPayoutPaise > 0 &&
      !hasOpenPayout &&
      !requesting
  );

  const eyebrow =
    mode === 'farmer'
      ? 'Farmer Finance'
      : mode === 'franchise'
        ? 'Franchise Partner Finance'
        : 'Independent Brand Finance';

  return (
    <div className="space-y-5">
      <ConsolePageHeader
        eyebrow={eyebrow}
        title="Revenue, Tax & Payouts"
        subtitle="Track gross bookings, commission and tax deductions, online payout readiness after visit completion, and Pay-on-Arrival cash collected directly at your gate."
        icon={<CurrencyInrIcon size={20} weight="duotone" />}
        actions={
          <ConsoleLinkButton href={profileHref} variant="secondary">
            <span>{data?.payoutProfile.configured ? 'Update Bank / UPI Details' : 'Setup Bank / UPI Details'}</span>
          </ConsoleLinkButton>
        }
      />

      {data && !data.payoutProfile.configured && (
        <ConsoleAlert
          variant="alert"
          title="Payout Bank / UPI Details Required"
          description="Save your bank account or UPI ID on your Profile page before requesting a payout from TTPS Finance."
        />
      )}

      {data?.payoutProfile.configured && data.payoutProfile.destinationSummary && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-emerald-200 bg-emerald-50/70 px-4 py-2.5 text-xs text-emerald-950">
          <div className="flex items-center gap-2">
            <CheckCircleIcon size={16} weight="fill" className="text-emerald-700 shrink-0" />
            <span>
              Payouts will be sent to: <strong>{data.payoutProfile.destinationSummary}</strong>
            </span>
          </div>
          <ConsoleLinkButton href={profileHref} variant="secondary">
            Edit Payout Profile
          </ConsoleLinkButton>
        </div>
      )}

      {errorMsg && <ConsoleAlert variant="error" description={errorMsg} />}
      {statusMsg && <ConsoleAlert variant="success" description={statusMsg} />}
      {loading && !data && <ConsoleLoading label="Loading revenue ledger..." />}

      {wallet && tf && (
        <>
          {/* 4 Wallet KPI Cards */}
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <LayerCard>
              <LayerCard.Primary className="space-y-1">
                <div className="flex items-center justify-between text-xs font-medium text-kumo-subtle">
                  <span>Available to Payout</span>
                  <Badge variant={wallet.availableForPayoutPaise > 0 ? 'green' : 'neutral'}>
                    Unlocked
                  </Badge>
                </div>
                <div className="text-2xl font-bold text-kumo-strong tabular-nums">
                  {formatInr(wallet.availableForPayoutPaise)}
                </div>
                <p className="text-[11px] text-kumo-subtle">
                  From {wallet.unlockedEarningCount} completed online visit ledger entries.
                </p>
              </LayerCard.Primary>
            </LayerCard>

            <LayerCard>
              <LayerCard.Primary className="space-y-1">
                <div className="flex items-center justify-between text-xs font-medium text-kumo-subtle">
                  <span>Pending Visit Hold</span>
                  <Badge variant="warning">Locked Until Check-out</Badge>
                </div>
                <div className="text-2xl font-bold text-kumo-strong tabular-nums">
                  {formatInr(wallet.pendingVisitHoldPaise)}
                </div>
                <p className="text-[11px] text-kumo-subtle">
                  {wallet.pendingVisitHoldCount} upcoming/active online booking(s). Unlocks on QR check-out.
                </p>
              </LayerCard.Primary>
            </LayerCard>

            <LayerCard>
              <LayerCard.Primary className="space-y-1">
                <div className="flex items-center justify-between text-xs font-medium text-kumo-subtle">
                  <span>Gate Cash &amp; Commission Owed</span>
                  <Badge
                    variant={wallet.outstandingCommissionReceivablePaise > 0 ? 'warning' : 'neutral'}
                  >
                    Pay on Arrival
                  </Badge>
                </div>
                <div className="text-2xl font-bold text-kumo-strong tabular-nums">
                  {formatInr(tf.payOnArrivalCollectedPaise)}
                </div>
                <p className="text-[11px] text-kumo-subtle">
                  Collected directly at gate · Commission owed:{' '}
                  <strong className="text-kumo-strong">
                    {formatInr(wallet.outstandingCommissionReceivablePaise)}
                  </strong>{' '}
                  ({wallet.outstandingCommissionReceivableCount})
                </p>
              </LayerCard.Primary>
            </LayerCard>

            <LayerCard>
              <LayerCard.Primary className="space-y-1">
                <div className="flex items-center justify-between text-xs font-medium text-kumo-subtle">
                  <span>Total Payouts Settled</span>
                  <Badge variant={wallet.inProgressPayoutCount > 0 ? 'blue' : 'green'}>
                    {wallet.inProgressPayoutCount > 0 ? '1 Batch Active' : 'Settled'}
                  </Badge>
                </div>
                <div className="text-2xl font-bold text-kumo-strong tabular-nums">
                  {formatInr(wallet.lifetimePaidPaise)}
                </div>
                <p className="text-[11px] text-kumo-subtle">
                  {wallet.lifetimePaidCount} paid batch(es)
                  {wallet.inProgressPayoutPaise > 0
                    ? ` · ${formatInr(wallet.inProgressPayoutPaise)} in review`
                    : ''}
                </p>
              </LayerCard.Primary>
            </LayerCard>
          </div>

          {/* Payout Request Box */}
          <ConsoleSection
            title="Request Payout to Bank / UPI"
            description="Only completed online-paid visits unlock into your available payout balance. Confirm your Bank / UPI details in Profile before requesting."
          >
            {hasOpenPayout ? (
              <div className="flex items-center gap-2 rounded-lg border border-blue-200 bg-blue-50/70 px-3.5 py-2.5 text-xs text-blue-950">
                <ClockIcon size={16} className="shrink-0 text-blue-700" />
                <span>
                  You have an active payout request ({formatInr(wallet.inProgressPayoutPaise)})
                  awaiting TTPS Finance approval and transfer. New payout requests unlock once that
                  batch finishes.
                </span>
              </div>
            ) : (
              <form onSubmit={handleRequestPayout} className="flex flex-wrap items-end gap-3">
                <div className="flex-1 min-w-[240px]">
                  <Input
                    label="Note for Finance Team (Optional)"
                    type="text"
                    placeholder="e.g. Monthly December harvest visit settlement"
                    value={requestNote}
                    onChange={(e) => setRequestNote(e.target.value)}
                  />
                </div>
                <Button type="submit" variant="primary" disabled={!canRequestPayout} loading={requesting}>
                  {requesting
                    ? 'Submitting Request...'
                    : `Request Payout (${formatInr(wallet.availableForPayoutPaise)})`}
                </Button>
              </form>
            )}
            {!data.payoutProfile.configured && (
              <p className="mt-2 flex items-center gap-1.5 text-xs text-amber-800">
                <LockKeyIcon size={13} />
                <span>Add your bank account or UPI ID in Profile to enable payout requests.</span>
              </p>
            )}
          </ConsoleSection>

          {/* Timeframe & Farm Filter + Summary */}
          <ConsoleSection
            title="Booking Revenue & Deductions Summary"
            description="Filter by date window or farm to inspect gross bookings, platform commission, and withholding tax (TDS)."
          >
            <div className="mb-4 flex flex-wrap items-end gap-3">
              <div className="flex flex-wrap gap-1.5">
                {(
                  [
                    ['all', 'All Time'],
                    ['thisMonth', 'This Month'],
                    ['last7', 'Last 7 Days'],
                    ['last30', 'Last 30 Days'],
                    ['custom', 'Custom Dates'],
                  ] as const
                ).map(([key, label]) => (
                  <Button
                    key={key}
                    type="button"
                    size="xs"
                    variant={preset === key ? 'primary' : 'secondary'}
                    onClick={() => handlePresetChange(key)}
                  >
                    {label}
                  </Button>
                ))}
              </div>

              {data.farms.length > 1 && (
                <div className="space-y-1">
                  <label className="block text-[11px] font-medium text-kumo-subtle">Farm</label>
                  <select
                    value={farmId}
                    onChange={(e) => {
                      setFarmId(e.target.value);
                      setNav((prev) => resetCursorNav(prev.limit));
                    }}
                    className="rounded-lg border border-kumo-fill bg-kumo-base px-2.5 py-1.5 text-xs text-kumo-default outline-none focus:border-emerald-700"
                  >
                    <option value="">All My Farms ({data.farms.length})</option>
                    {data.farms.map((f) => (
                      <option key={f.id} value={f.id}>
                        {f.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {preset === 'custom' && (
                <div className="flex flex-wrap items-end gap-2">
                  <Input
                    size="sm"
                    label="From Date"
                    type="date"
                    value={fromDate}
                    onChange={(e) => {
                      setFromDate(e.target.value);
                      setNav((prev) => resetCursorNav(prev.limit));
                    }}
                  />
                  <Input
                    size="sm"
                    label="To Date"
                    type="date"
                    value={toDate}
                    onChange={(e) => {
                      setToDate(e.target.value);
                      setNav((prev) => resetCursorNav(prev.limit));
                    }}
                  />
                </div>
              )}
            </div>

            <div className="mb-4 grid gap-2 sm:grid-cols-5 rounded-lg border border-kumo-fill bg-kumo-elevated p-3 text-xs tabular-nums">
              <div>
                <div className="text-kumo-subtle">Gross Bookings ({tf.totalBookingCount})</div>
                <div className="mt-0.5 text-base font-semibold text-kumo-strong">
                  {formatInr(tf.grossBookingPaise)}
                </div>
                <div className="text-[11px] text-kumo-subtle">
                  {tf.completedVisitCount} completed · {tf.upcomingVisitCount} upcoming
                </div>
              </div>
              <div>
                <div className="text-kumo-subtle">Online Booking Gross</div>
                <div className="mt-0.5 text-base font-semibold text-kumo-strong">
                  {formatInr(tf.onlineGrossPaise)}
                </div>
              </div>
              <div>
                <div className="text-kumo-subtle">Platform Commission</div>
                <div className="mt-0.5 text-base font-semibold text-rose-700">
                  − {formatInr(tf.onlineCommissionPaise)}
                </div>
              </div>
              <div>
                <div className="text-kumo-subtle">Tax / TDS Deducted</div>
                <div className="mt-0.5 text-base font-semibold text-amber-800">
                  − {formatInr(tf.onlineTaxPaise)}
                </div>
              </div>
              <div>
                <div className="text-kumo-subtle">Host Net (Online)</div>
                <div className="mt-0.5 text-base font-bold text-emerald-700">
                  {formatInr(tf.onlineNetEarningsPaise)}
                </div>
                <div className="text-[11px] text-kumo-subtle">
                  {formatInr(tf.onlineUnlockedNetPaise)} unlocked
                </div>
              </div>
            </div>

            {/* Bookings Ledger */}
            {data.bookingsPage.items.length === 0 ? (
              <div className="rounded-lg border border-kumo-fill bg-kumo-elevated px-4 py-6 text-center text-xs text-kumo-subtle">
                No confirmed, completed, or cancelled bookings matched this filter.
              </div>
            ) : (
              <>
                <LayerCard>
                  <Table>
                    <Table.Header>
                      <Table.Row>
                        <Table.Head>Booking</Table.Head>
                        <Table.Head>Farm &amp; Visit Date</Table.Head>
                        <Table.Head>Payment Mode</Table.Head>
                        <Table.Head>Gross</Table.Head>
                        <Table.Head>Commission</Table.Head>
                        <Table.Head>Tax / TDS</Table.Head>
                        <Table.Head>Your Net</Table.Head>
                        <Table.Head>Payout Eligibility</Table.Head>
                      </Table.Row>
                    </Table.Header>
                    <Table.Body>
                      {data.bookingsPage.items.map((row) => {
                        const unlockInfo = UNLOCK_BADGE[row.payoutUnlockState];
                        const isOffline = row.paymentProvider === 'OFFLINE';
                        return (
                          <Table.Row key={row.id}>
                            <Table.Cell>
                              <div className="font-mono text-xs font-semibold text-kumo-strong">
                                {row.bookingCode}
                              </div>
                              <div className="mt-0.5">
                                <BookingStatusBadge status={row.status} />
                              </div>
                            </Table.Cell>
                            <Table.Cell>
                              <div className="text-xs font-medium text-kumo-strong">
                                {row.farm.name}
                              </div>
                              <div className="text-[11px] text-kumo-subtle">
                                {row.experience.titleEn} · {row.slotDate.slice(0, 10)} ({row.guestCount}{' '}
                                guest{row.guestCount === 1 ? '' : 's'})
                              </div>
                            </Table.Cell>
                            <Table.Cell className="text-xs">
                              {isOffline
                                ? 'Pay on Arrival'
                                : row.paymentProvider === 'RAZORPAY'
                                  ? 'Razorpay Online'
                                  : row.paymentProvider || 'Online'}
                            </Table.Cell>
                            <Table.Cell className="tabular-nums text-xs font-medium">
                              {formatInr(row.subtotalPaise)}
                            </Table.Cell>
                            <Table.Cell className="tabular-nums text-xs text-rose-700">
                              {row.platformCommissionPaise > 0
                                ? `− ${formatInr(row.platformCommissionPaise)}`
                                : '₹0.00'}
                            </Table.Cell>
                            <Table.Cell className="tabular-nums text-xs text-amber-800">
                              {row.payoutTaxPaise > 0 ? `− ${formatInr(row.payoutTaxPaise)}` : '₹0.00'}
                            </Table.Cell>
                            <Table.Cell className="tabular-nums text-xs font-semibold text-kumo-strong">
                              {formatInr(row.farmerNetPaise)}
                            </Table.Cell>
                            <Table.Cell>
                              <Badge variant={unlockInfo.variant}>{unlockInfo.label}</Badge>
                            </Table.Cell>
                          </Table.Row>
                        );
                      })}
                    </Table.Body>
                  </Table>
                </LayerCard>

                <CursorPaginationBar
                  itemCount={data.bookingsPage.items.length}
                  pagination={data.bookingsPage.pagination}
                  nav={nav}
                  loading={loading}
                  pageSizeOptions={[10, 20, 50]}
                  itemLabel="bookings"
                  onChange={setNav}
                />
              </>
            )}
          </ConsoleSection>

          {/* Payout History */}
          <ConsoleSection
            title="Payout Requests & Settlement History"
            description="Shows every payout request, Finance deductions or Pay-on-Arrival commission offsets, and verified bank/UPI references."
          >
            {data.payouts.length === 0 ? (
              <div className="flex items-center gap-2 rounded-lg border border-kumo-fill bg-kumo-elevated px-4 py-4 text-xs text-kumo-subtle">
                <WarningCircleIcon size={15} />
                <span>No payouts requested or issued yet.</span>
              </div>
            ) : (
              <div className="space-y-2.5">
                {data.payouts.map((p) => {
                  const statusInfo = PAYOUT_STATUS_BADGE[p.status] ?? {
                    label: p.status,
                    variant: 'neutral' as const,
                  };
                  return (
                    <div
                      key={p.id}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-kumo-fill bg-kumo-base px-4 py-3 text-xs"
                    >
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-bold text-kumo-strong tabular-nums">
                            {formatInr(p.amountPaise)}
                          </span>
                          <Badge variant={statusInfo.variant}>{statusInfo.label}</Badge>
                          {p.requestedByUserId && <Badge variant="blue">Host Request</Badge>}
                        </div>
                        <div className="text-kumo-subtle tabular-nums">
                          {p.grossAmountPaise !== null && p.deductionPaise > 0 ? (
                            <>
                              Gross {formatInr(p.grossAmountPaise)} − Deductions{' '}
                              <span className="text-rose-700 font-medium">
                                {formatInr(p.deductionPaise)}
                              </span>
                              {p.deductionReason ? ` (${p.deductionReason})` : ''} ·{' '}
                            </>
                          ) : null}
                          {p.payoutDestinationSummary
                            ? `Destination: ${p.payoutDestinationSummary}`
                            : 'Destination saved in Finance'}
                        </div>
                        {p.referenceNote && (
                          <div className="text-[11px] text-kumo-subtle">Note: {p.referenceNote}</div>
                        )}
                      </div>

                      <div className="text-right text-[11px] text-kumo-subtle tabular-nums">
                        <div>Requested {new Date(p.createdAt).toLocaleDateString()}</div>
                        {p.settlementReference && (
                          <div className="mt-0.5 font-mono text-emerald-800">
                            Ref: {p.settlementReference}
                          </div>
                        )}
                        {p.paidAt && (
                          <div>Paid on {new Date(p.paidAt).toLocaleDateString()}</div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </ConsoleSection>
        </>
      )}
    </div>
  );
}
