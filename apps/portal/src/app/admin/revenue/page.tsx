'use client';

import { Badge, Button, Input, LayerCard, Table } from '@cloudflare/kumo';
import {
  ArrowDownIcon,
  CheckCircleIcon,
  CurrencyInrIcon,
  EyeIcon,
  SlidersHorizontalIcon,
  TrendUpIcon,
} from '@phosphor-icons/react';
import {
  AdminRevenueDateField,
  BOOKING_STATUSES,
  CursorPaginationMeta,
  PAYMENT_PROVIDERS,
  SupportedLocale,
  getTranslations,
} from '@ttps/shared';
import type { FormEvent } from 'react';
import { useCallback, useEffect, useState } from 'react';
import { AdminUserFinanceModal } from '../../../components/AdminUserFinanceModal';
import {
  CursorNavState,
  CursorPaginationBar,
  buildCursorQueryParams,
  resetCursorNav,
} from '../../../components/CursorPaginationBar';
import {
  BookingStatusBadge,
  ConsoleAlert,
  ConsoleLinkButton,
  ConsoleLoading,
  ConsolePageHeader,
  ConsoleSection,
} from '../../../components/KumoConsolePrimitives';
import { OpsActorProfile, OpsShell } from '../../../components/OpsShell';
import { RevenueDailyPoint, RevenueTrendChart } from '../../../components/RevenueTrendChart';
import { getFinanceOperationsCapabilities } from '../../../lib/finance-permissions';
import { ApiErrorPayload, getApiBaseUrl, portalApiRequest } from '../../../lib/portal-api';

type DatePreset = 'today' | 'yesterday' | 'last7' | 'thisMonth' | 'last30' | 'all' | 'custom';

interface PlatformRevenueResponse {
  generatedAt: string;
  filters: {
    dateField: AdminRevenueDateField;
    fromDate: string | null;
    toDate: string | null;
    districtId: string | null;
    partnerType: string | null;
    provider: string | null;
    status: string | null;
    search: string | null;
  };
  summary: {
    committedBookingsCount: number;
    committedGrossPaise: number;
    committedGuestPayablePaise: number;
    pendingPaymentHoldsCount: number;
    cancelledOrExpiredCount: number;
    totalPaidCount: number;
    totalPaidPaise: number;
    totalPaidSubtotalPaise: number;
    onlinePaidCount: number;
    onlinePaidPaise: number;
    poaCollectedCount: number;
    poaCollectedPaise: number;
    awaitingArrivalCount: number;
    awaitingArrivalPaise: number;
    realizedPlatformEarnedPaise: number;
    onlineCommissionPaise: number;
    onlineServiceFeePaise: number;
    poaSettledCommissionPaise: number;
    poaOutstandingReceivableCount: number;
    poaOutstandingReceivablePaise: number;
    hostNetTotalPaise: number;
    hostPendingVisitHoldPaise: number;
    hostUnlockedUnsettledPaise: number;
    hostAwaitingPayoutBatchPaise: number;
    hostPaidOutPaise: number;
    taxWithheldPaise: number;
    refundedCount: number;
    refundedPaise: number;
  };
  dailySeries: RevenueDailyPoint[];
  hostBreakdown: Array<{
    userId: string;
    displayName: string;
    roles: string[];
    partnerType: string;
    farmCount: number;
    bookingCount: number;
    grossPaidPaise: number;
    platformEarnedPaise: number;
    hostNetPaise: number;
    poaOutstandingPaise: number;
    outstandingReceivableCount: number;
    firstOutstandingReceivableId: string | null;
    hasOpenPayout: boolean;
  }>;
  districts: Array<{ id: string; nameEn: string; nameTa: string; state: string }>;
  bookingsPage: {
    items: Array<{
      id: string;
      bookingCode: string;
      createdAt: string;
      slotDate: string;
      guestCount: number;
      status: string;
      subtotalPaise: number;
      platformFeePaise: number;
      commissionBps: number;
      platformCommissionPaise: number;
      payoutTaxBps: number;
      payoutTaxPaise: number;
      farmerNetPaise: number;
      totalPayablePaise: number;
      platformEarnedPaise: number;
      farm: {
        id: string;
        name: string;
        partnerType: string;
        district: { id: string; nameEn: string };
      };
      host: {
        userId: string;
        displayName: string;
        roles: string[];
      };
      experience: { id: string; titleEn: string };
      slot: { startTime: string; endTime: string } | null;
      paymentProvider: string | null;
      paymentStatus: string | null;
      paidAt: string | null;
      commissionReceivable: { id: string; status: string; amountPaise: number } | null;
      refundedPaise: number;
    }>;
    pagination: CursorPaginationMeta;
  };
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

function computePresetRange(preset: DatePreset): { fromDate: string; toDate: string } {
  if (preset === 'all' || preset === 'custom') return { fromDate: '', toDate: '' };
  const now = new Date();
  const today = formatIstDate(now);
  if (preset === 'today') return { fromDate: today, toDate: today };
  if (preset === 'yesterday') {
    const yday = formatIstDate(new Date(now.getTime() - 86_400_000));
    return { fromDate: yday, toDate: yday };
  }
  if (preset === 'thisMonth') {
    return { fromDate: `${today.slice(0, 7)}-01`, toDate: today };
  }
  const days = preset === 'last7' ? 6 : 29;
  const start = formatIstDate(new Date(now.getTime() - days * 86_400_000));
  return { fromDate: start, toDate: today };
}

const HOST_TYPE_LABELS: Record<string, string> = {
  NONE: 'Farmer',
  FRANCHISE: 'Franchise Partner',
  INDEPENDENT: 'Independent Brand',
};

const PROVIDER_LABELS: Record<string, string> = {
  RAZORPAY: 'Razorpay Online',
  OFFLINE: 'Pay on Arrival',
  SANDBOX: 'Sandbox Test',
};

function AdminPlatformRevenueInner({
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
  const { canRead, canPayout, canViewSettings } = getFinanceOperationsCapabilities(
    actor?.permissions
  );

  const [preset, setPreset] = useState<DatePreset>('thisMonth');
  const [dateField, setDateField] = useState<AdminRevenueDateField>('BOOKED_AT');
  const [fromDate, setFromDate] = useState(() => computePresetRange('thisMonth').fromDate);
  const [toDate, setToDate] = useState(() => computePresetRange('thisMonth').toDate);
  const [districtId, setDistrictId] = useState('');
  const [partnerType, setPartnerType] = useState('');
  const [provider, setProvider] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [searchInput, setSearchInput] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [nav, setNav] = useState<CursorNavState>(() => resetCursorNav(20));

  const [data, setData] = useState<PlatformRevenueResponse | null>(null);
  const [showDailyTable, setShowDailyTable] = useState(false);
  const [loading, setLoading] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  // User Finance inspection modal
  const [inspectUserId, setInspectUserId] = useState<string | null>(null);

  // Inline POA Commission Settlement form
  const [settlingReceivable, setSettlingReceivable] = useState<{
    id: string;
    label: string;
    amountPaise: number;
  } | null>(null);
  const [poaRefInput, setPoaRefInput] = useState('');
  const [poaReasonInput, setPoaReasonInput] = useState('');

  const fetchRevenue = useCallback(async () => {
    if (!accessToken || !actor?.mfaVerified || !canRead) return;
    if (fromDate && toDate && toDate < fromDate) {
      setErrorMsg('End date must be on or after start date.');
      return;
    }
    setLoading(true);
    setErrorMsg(null);
    try {
      const qs = buildCursorQueryParams(nav, {
        dateField,
        fromDate: fromDate || undefined,
        toDate: toDate || undefined,
        districtId: districtId || undefined,
        partnerType: partnerType || undefined,
        provider: provider || undefined,
        status: statusFilter || undefined,
        search: searchQuery || undefined,
      }).toString();
      const res = await portalApiRequest<PlatformRevenueResponse>(
        `/admin/finance/platform-revenue?${qs}`,
        { accessToken }
      );
      setData(res);
    } catch (err) {
      setErrorMsg(
        (err as ApiErrorPayload).message || 'Unable to load Admin Platform Revenue dashboard.'
      );
    } finally {
      setLoading(false);
    }
  }, [
    accessToken,
    actor?.mfaVerified,
    canRead,
    dateField,
    districtId,
    fromDate,
    nav,
    partnerType,
    provider,
    searchQuery,
    statusFilter,
    toDate,
  ]);

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (active) {
        void fetchRevenue();
      }
    });
    return () => {
      active = false;
    };
  }, [fetchRevenue]);

  function handlePresetChange(nextPreset: DatePreset) {
    setPreset(nextPreset);
    if (nextPreset !== 'custom') {
      const range = computePresetRange(nextPreset);
      setFromDate(range.fromDate);
      setToDate(range.toDate);
      setNav((prev) => resetCursorNav(prev.limit));
    }
  }

  async function handleExportCsv() {
    if (!accessToken) return;
    setExporting(true);
    setErrorMsg(null);
    try {
      const params = new URLSearchParams({ dateField });
      if (fromDate) params.set('fromDate', fromDate);
      if (toDate) params.set('toDate', toDate);
      if (districtId) params.set('districtId', districtId);
      if (partnerType) params.set('partnerType', partnerType);
      if (provider) params.set('provider', provider);
      if (statusFilter) params.set('status', statusFilter);
      if (searchQuery) params.set('search', searchQuery);

      const response = await fetch(
        `${getApiBaseUrl()}/admin/finance/platform-revenue/export.csv?${params.toString()}`,
        { headers: { Authorization: `Bearer ${accessToken}` } }
      );
      if (!response.ok) {
        throw new Error('Could not download platform revenue CSV.');
      }
      const blobUrl = URL.createObjectURL(await response.blob());
      const link = document.createElement('a');
      link.href = blobUrl;
      link.download = `ttps-platform-revenue-${fromDate || 'all'}-to-${toDate || 'now'}.csv`;
      document.body.append(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(blobUrl), 1000);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to export CSV.');
    } finally {
      setExporting(false);
    }
  }

  async function handleSettleReceivable(event: FormEvent) {
    event.preventDefault();
    if (!accessToken || !settlingReceivable) return;
    if (poaRefInput.trim().length < 3 || poaReasonInput.trim().length < 3) {
      setErrorMsg('Enter both a settlement reference and an audit reason (min 3 characters).');
      return;
    }
    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      await portalApiRequest(`/admin/finance/commission-receivables/${settlingReceivable.id}/settle`, {
        method: 'POST',
        accessToken,
        body: {
          settlementReference: poaRefInput.trim(),
          reason: poaReasonInput.trim(),
        },
      });
      setStatusMsg(
        `Settled Pay-on-Arrival commission (${formatInr(settlingReceivable.amountPaise)}) for ${settlingReceivable.label}.`
      );
      setSettlingReceivable(null);
      setPoaRefInput('');
      setPoaReasonInput('');
      await fetchRevenue();
    } catch (err) {
      setErrorMsg(
        (err as ApiErrorPayload).message || 'Unable to settle Pay-on-Arrival commission.'
      );
    } finally {
      setBusy(false);
    }
  }

  if (authLoading) return <ConsoleLoading label={t.common.loading} />;

  if (!accessToken || !actor?.mfaVerified) {
    return (
      <ConsoleLinkButton href="/admin/login" variant="primary">
        {t.opsPortal.signInCta}
      </ConsoleLinkButton>
    );
  }

  if (!canRead) {
    return (
      <ConsoleAlert
        variant="error"
        title="Platform Revenue Access Required"
        description="Your Admin account needs finance.read permission to view platform earnings and booking revenue totals."
      />
    );
  }

  const s = data?.summary;
  const dateFieldLabel = dateField === 'BOOKED_AT' ? 'Booked / Payment Date (IST)' : 'Visit Date';

  return (
    <div className="space-y-5">
      <ConsolePageHeader
        eyebrow={t.opsPortal.adminEyebrow}
        title="Platform Revenue & Earnings"
        subtitle="Track total bookings received, guest payments collected, realized TTPS platform earnings, pending Pay-on-Arrival commissions, and host payout escrow on selected dates."
        icon={<TrendUpIcon size={20} weight="duotone" />}
        actions={
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="secondary"
              disabled={exporting || loading}
              loading={exporting}
              icon={<ArrowDownIcon size={14} />}
              onClick={handleExportCsv}
            >
              Export CSV
            </Button>
            <ConsoleLinkButton href="/admin/finance" variant="secondary">
              <CurrencyInrIcon size={15} />
              <span>Finance Operations</span>
            </ConsoleLinkButton>
            {canViewSettings && (
              <ConsoleLinkButton href="/admin/settings" variant="secondary">
                <SlidersHorizontalIcon size={15} />
                <span>Settings &amp; Rates</span>
              </ConsoleLinkButton>
            )}
          </div>
        }
      />

      <ConsoleAlert
        variant="info"
        title="How Platform Earnings Are Calculated"
        description="Realized Platform Earned = Online Commission + Customer Service Fee + Settled Pay-on-Arrival Commissions. Cancelled/refunded bookings are excluded from Platform Earned, and Host Tax/TDS is tracked separately for tax remittance."
      />

      {errorMsg && <ConsoleAlert variant="error" description={errorMsg} />}
      {statusMsg && <ConsoleAlert variant="success" description={statusMsg} />}

      {/* Date Range & Filters */}
      <LayerCard>
        <LayerCard.Primary className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  ['today', 'Today'],
                  ['yesterday', 'Yesterday'],
                  ['last7', 'Last 7 Days'],
                  ['thisMonth', 'This Month'],
                  ['last30', 'Last 30 Days'],
                  ['all', 'All Time'],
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

            <div className="inline-flex items-center gap-1 rounded-lg border border-kumo-fill bg-kumo-elevated p-1 text-xs">
              <button
                type="button"
                onClick={() => {
                  setDateField('BOOKED_AT');
                  setNav((prev) => resetCursorNav(prev.limit));
                }}
                className={`rounded-md px-2.5 py-1 font-medium transition-colors ${
                  dateField === 'BOOKED_AT'
                    ? 'bg-emerald-700 text-white'
                    : 'text-kumo-default hover:text-kumo-strong'
                }`}
              >
                Booked Date (IST)
              </button>
              <button
                type="button"
                onClick={() => {
                  setDateField('VISIT_DATE');
                  setNav((prev) => resetCursorNav(prev.limit));
                }}
                className={`rounded-md px-2.5 py-1 font-medium transition-colors ${
                  dateField === 'VISIT_DATE'
                    ? 'bg-emerald-700 text-white'
                    : 'text-kumo-default hover:text-kumo-strong'
                }`}
              >
                Visit Date
              </button>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-6 items-end">
            <Input
              size="sm"
              label="From Date"
              type="date"
              value={fromDate}
              onChange={(e) => {
                setPreset('custom');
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
                setPreset('custom');
                setToDate(e.target.value);
                setNav((prev) => resetCursorNav(prev.limit));
              }}
            />
            <div className="space-y-1">
              <label className="block text-[11px] font-medium text-kumo-subtle">District</label>
              <select
                value={districtId}
                onChange={(e) => {
                  setDistrictId(e.target.value);
                  setNav((prev) => resetCursorNav(prev.limit));
                }}
                className="h-8 w-full rounded-lg border border-kumo-fill bg-kumo-base px-2.5 text-xs text-kumo-default outline-none focus:border-emerald-700"
              >
                <option value="">All Districts</option>
                {data?.districts.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.nameEn}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <label className="block text-[11px] font-medium text-kumo-subtle">Host Type</label>
              <select
                value={partnerType}
                onChange={(e) => {
                  setPartnerType(e.target.value);
                  setNav((prev) => resetCursorNav(prev.limit));
                }}
                className="h-8 w-full rounded-lg border border-kumo-fill bg-kumo-base px-2.5 text-xs text-kumo-default outline-none focus:border-emerald-700"
              >
                <option value="">All Hosts</option>
                <option value="NONE">Farmers</option>
                <option value="FRANCHISE">Franchise Partners</option>
                <option value="INDEPENDENT">Independent Brands</option>
              </select>
            </div>
            <div className="space-y-1">
              <label className="block text-[11px] font-medium text-kumo-subtle">Channel</label>
              <select
                value={provider}
                onChange={(e) => {
                  setProvider(e.target.value);
                  setNav((prev) => resetCursorNav(prev.limit));
                }}
                className="h-8 w-full rounded-lg border border-kumo-fill bg-kumo-base px-2.5 text-xs text-kumo-default outline-none focus:border-emerald-700"
              >
                <option value="">All Channels</option>
                {PAYMENT_PROVIDERS.map((p) => (
                  <option key={p} value={p}>
                    {PROVIDER_LABELS[p] ?? p}
                  </option>
                ))}
              </select>
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                setSearchQuery(searchInput.trim());
                setNav((prev) => resetCursorNav(prev.limit));
              }}
              className="flex items-end gap-1.5"
            >
              <div className="flex-1">
                <Input
                  size="sm"
                  label="Search"
                  placeholder="Code, farm, host..."
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                />
              </div>
              <Button type="submit" size="sm" variant="secondary">
                Apply
              </Button>
            </form>
          </div>
        </LayerCard.Primary>
      </LayerCard>

      {loading && !data && <ConsoleLoading label="Calculating platform revenue..." />}

      {s && (
        <>
          {/* 6 KPI Summary Cards */}
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            <LayerCard>
              <LayerCard.Primary className="space-y-1">
                <div className="flex items-center justify-between text-xs font-medium text-kumo-subtle">
                  <span>1. Bookings Received</span>
                  <Badge variant="blue">{s.committedBookingsCount} bookings</Badge>
                </div>
                <div className="text-2xl font-bold text-kumo-strong tabular-nums">
                  {formatInr(s.committedGrossPaise)}
                </div>
                <p className="text-[11px] text-kumo-subtle tabular-nums">
                  Guest Total Payable: {formatInr(s.committedGuestPayablePaise)} · {s.pendingPaymentHoldsCount}{' '}
                  unpaid 15m holds · {s.cancelledOrExpiredCount} cancelled/expired
                </p>
              </LayerCard.Primary>
            </LayerCard>

            <LayerCard>
              <LayerCard.Primary className="space-y-1">
                <div className="flex items-center justify-between text-xs font-medium text-kumo-subtle">
                  <span>2. Total Booking Paid</span>
                  <Badge variant="green">{s.totalPaidCount} paid</Badge>
                </div>
                <div className="text-2xl font-bold text-kumo-strong tabular-nums">
                  {formatInr(s.totalPaidPaise)}
                </div>
                <p className="text-[11px] text-kumo-subtle tabular-nums">
                  Online Paid: {formatInr(s.onlinePaidPaise)} ({s.onlinePaidCount}) · Gate POA Paid:{' '}
                  {formatInr(s.poaCollectedPaise)} ({s.poaCollectedCount}) · Awaiting Arrival:{' '}
                  {formatInr(s.awaitingArrivalPaise)} ({s.awaitingArrivalCount})
                </p>
              </LayerCard.Primary>
            </LayerCard>

            <LayerCard>
              <LayerCard.Primary className="space-y-1 border-l-4 border-emerald-700 pl-3">
                <div className="flex items-center justify-between text-xs font-medium text-emerald-900">
                  <span>3. Platform Earned (Net Realized)</span>
                  <Badge variant="green">TTPS Profit</Badge>
                </div>
                <div className="text-2xl font-bold text-emerald-800 tabular-nums">
                  {formatInr(s.realizedPlatformEarnedPaise)}
                </div>
                <p className="text-[11px] text-kumo-subtle tabular-nums">
                  Online Comm: {formatInr(s.onlineCommissionPaise)} + Service Fee:{' '}
                  {formatInr(s.onlineServiceFeePaise)} + Settled POA:{' '}
                  {formatInr(s.poaSettledCommissionPaise)}
                </p>
              </LayerCard.Primary>
            </LayerCard>

            <LayerCard>
              <LayerCard.Primary className="space-y-1">
                <div className="flex items-center justify-between text-xs font-medium text-kumo-subtle">
                  <span>4. Pending Platform Commission (POA Owed)</span>
                  <Badge variant={s.poaOutstandingReceivableCount > 0 ? 'warning' : 'neutral'}>
                    {s.poaOutstandingReceivableCount} open
                  </Badge>
                </div>
                <div className="text-2xl font-bold text-amber-800 tabular-nums">
                  {formatInr(s.poaOutstandingReceivablePaise)}
                </div>
                <p className="text-[11px] text-kumo-subtle">
                  Commission owed by hosts who collected Pay-on-Arrival cash/UPI directly at the gate.
                </p>
              </LayerCard.Primary>
            </LayerCard>

            <LayerCard>
              <LayerCard.Primary className="space-y-1">
                <div className="flex items-center justify-between text-xs font-medium text-kumo-subtle">
                  <span>5. Host Net &amp; Payout Escrow</span>
                  <Badge variant="neutral">Online Pool</Badge>
                </div>
                <div className="text-2xl font-bold text-kumo-strong tabular-nums">
                  {formatInr(s.hostNetTotalPaise)}
                </div>
                <p className="text-[11px] text-kumo-subtle tabular-nums">
                  Paid Out: {formatInr(s.hostPaidOutPaise)} · In Batch:{' '}
                  {formatInr(s.hostAwaitingPayoutBatchPaise)} · Unlocked:{' '}
                  {formatInr(s.hostUnlockedUnsettledPaise)} · Locked Visit Hold:{' '}
                  {formatInr(s.hostPendingVisitHoldPaise)}
                </p>
              </LayerCard.Primary>
            </LayerCard>

            <LayerCard>
              <LayerCard.Primary className="space-y-1">
                <div className="flex items-center justify-between text-xs font-medium text-kumo-subtle">
                  <span>6. Tax / TDS &amp; Refunds (Separate)</span>
                  <Badge variant={s.refundedCount > 0 ? 'red' : 'neutral'}>
                    {s.refundedCount} refunded
                  </Badge>
                </div>
                <div className="text-2xl font-bold text-kumo-strong tabular-nums">
                  {formatInr(s.taxWithheldPaise)}
                </div>
                <p className="text-[11px] text-kumo-subtle tabular-nums">
                  Withheld Host Tax/TDS: {formatInr(s.taxWithheldPaise)} · Processed Refunds:{' '}
                  {formatInr(s.refundedPaise)} ({s.refundedCount})
                </p>
              </LayerCard.Primary>
            </LayerCard>
          </div>

          {/* Inline POA Commission Settlement Drawer */}
          {settlingReceivable && (
            <div className="rounded-xl border border-amber-300 bg-amber-50/75 p-4 text-xs space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="font-semibold text-amber-950">
                  Settle Pay-on-Arrival Commission — {settlingReceivable.label} (
                  {formatInr(settlingReceivable.amountPaise)})
                </div>
                <Button
                  type="button"
                  size="xs"
                  variant="secondary"
                  onClick={() => setSettlingReceivable(null)}
                >
                  Cancel
                </Button>
              </div>
              <form onSubmit={handleSettleReceivable} className="grid gap-3 sm:grid-cols-3 items-end">
                <Input
                  size="sm"
                  label="Receipt / Bank Reference *"
                  required
                  placeholder="e.g. UPI-SETTLE-1029"
                  value={poaRefInput}
                  onChange={(e) => setPoaRefInput(e.target.value)}
                />
                <Input
                  size="sm"
                  label="Audit Reason *"
                  required
                  placeholder="e.g. Received host commission via UPI"
                  value={poaReasonInput}
                  onChange={(e) => setPoaReasonInput(e.target.value)}
                />
                <Button
                  type="submit"
                  size="sm"
                  variant="primary"
                  disabled={busy}
                  loading={busy}
                  icon={<CheckCircleIcon size={14} />}
                >
                  Confirm Commission Settled
                </Button>
              </form>
            </div>
          )}

          {/* Daily Revenue Trend */}
          <ConsoleSection
            title="Daily Booking Paid vs Platform Earned"
            description={`Reconciled over all bookings matching the active filter (${data.generatedAt.slice(0, 19).replace('T', ' ')} UTC).`}
            actions={
              <Button
                type="button"
                size="xs"
                variant="secondary"
                onClick={() => setShowDailyTable((prev) => !prev)}
              >
                {showDailyTable ? 'Show Trend Bars' : 'Show Daily Table'}
              </Button>
            }
          >
            {showDailyTable ? (
              data.dailySeries.length === 0 ? (
                <p className="text-xs text-kumo-subtle">No active days in this selection.</p>
              ) : (
                <LayerCard>
                  <Table>
                    <Table.Header>
                      <Table.Row>
                        <Table.Head>Date ({dateFieldLabel})</Table.Head>
                        <Table.Head>Bookings</Table.Head>
                        <Table.Head>Total Paid</Table.Head>
                        <Table.Head>Platform Earned</Table.Head>
                        <Table.Head>POA Owed</Table.Head>
                        <Table.Head>Host Net</Table.Head>
                      </Table.Row>
                    </Table.Header>
                    <Table.Body>
                      {data.dailySeries.map((day) => (
                        <Table.Row key={day.date}>
                          <Table.Cell className="font-mono text-xs font-medium">
                            {day.date}
                          </Table.Cell>
                          <Table.Cell className="tabular-nums text-xs">{day.bookingCount}</Table.Cell>
                          <Table.Cell className="tabular-nums text-xs font-semibold">
                            {formatInr(day.grossPaidPaise)}
                          </Table.Cell>
                          <Table.Cell className="tabular-nums text-xs font-semibold text-emerald-700">
                            {formatInr(day.platformEarnedPaise)}
                          </Table.Cell>
                          <Table.Cell className="tabular-nums text-xs text-amber-800">
                            {formatInr(day.poaPendingPaise)}
                          </Table.Cell>
                          <Table.Cell className="tabular-nums text-xs">
                            {formatInr(day.hostNetPaise)}
                          </Table.Cell>
                        </Table.Row>
                      ))}
                    </Table.Body>
                  </Table>
                </LayerCard>
              )
            ) : (
              <RevenueTrendChart series={data.dailySeries} dateFieldLabel={dateFieldLabel} />
            )}
          </ConsoleSection>

          {/* Host / Partner Earnings Summary */}
          <ConsoleSection
            title={`Host & Partner Earnings Breakdown (${data.hostBreakdown.length})`}
            description="Inspect host bank/UPI payout profiles, unlocked balances, or settle Pay-on-Arrival commissions directly."
          >
            {data.hostBreakdown.length === 0 ? (
              <div className="rounded-lg border border-kumo-fill bg-kumo-elevated px-4 py-5 text-center text-xs text-kumo-subtle">
                No host or partner activity in the selected dates.
              </div>
            ) : (
              <LayerCard>
                <Table>
                  <Table.Header>
                    <Table.Row>
                      <Table.Head>Host / Brand</Table.Head>
                      <Table.Head>Type</Table.Head>
                      <Table.Head>Bookings</Table.Head>
                      <Table.Head>Guest Paid</Table.Head>
                      <Table.Head>Platform Earned</Table.Head>
                      <Table.Head>Host Net (Online)</Table.Head>
                      <Table.Head>POA Owed</Table.Head>
                      <Table.Head>Actions</Table.Head>
                    </Table.Row>
                  </Table.Header>
                  <Table.Body>
                    {data.hostBreakdown.map((host) => (
                      <Table.Row key={host.userId}>
                        <Table.Cell>
                          <div className="text-xs font-semibold text-kumo-strong">
                            {host.displayName}
                          </div>
                          <div className="mt-0.5 flex flex-wrap gap-1">
                            <span className="text-[11px] text-kumo-subtle">
                              {host.farmCount} farm{host.farmCount === 1 ? '' : 's'}
                            </span>
                            {host.hasOpenPayout && <Badge variant="blue">Open Payout</Badge>}
                          </div>
                        </Table.Cell>
                        <Table.Cell className="text-xs">
                          {HOST_TYPE_LABELS[host.partnerType] ?? host.partnerType}
                        </Table.Cell>
                        <Table.Cell className="tabular-nums text-xs">{host.bookingCount}</Table.Cell>
                        <Table.Cell className="tabular-nums text-xs font-medium">
                          {formatInr(host.grossPaidPaise)}
                        </Table.Cell>
                        <Table.Cell className="tabular-nums text-xs font-semibold text-emerald-700">
                          {formatInr(host.platformEarnedPaise)}
                        </Table.Cell>
                        <Table.Cell className="tabular-nums text-xs">
                          {formatInr(host.hostNetPaise)}
                        </Table.Cell>
                        <Table.Cell className="tabular-nums text-xs font-medium text-amber-800">
                          {host.poaOutstandingPaise > 0
                            ? `${formatInr(host.poaOutstandingPaise)} (${host.outstandingReceivableCount})`
                            : '₹0.00'}
                        </Table.Cell>
                        <Table.Cell>
                          <div className="flex flex-wrap gap-1.5">
                            <Button
                              type="button"
                              size="xs"
                              variant="secondary"
                              icon={<EyeIcon size={13} />}
                              onClick={() => setInspectUserId(host.userId)}
                            >
                              User Finance
                            </Button>
                            {canPayout && host.firstOutstandingReceivableId && (
                              <Button
                                type="button"
                                size="xs"
                                variant="primary"
                                onClick={() => {
                                  setSettlingReceivable({
                                    id: host.firstOutstandingReceivableId!,
                                    label: host.displayName,
                                    amountPaise: host.poaOutstandingPaise,
                                  });
                                  setPoaRefInput('');
                                  setPoaReasonInput('');
                                }}
                              >
                                Settle POA
                              </Button>
                            )}
                          </div>
                        </Table.Cell>
                      </Table.Row>
                    ))}
                  </Table.Body>
                </Table>
              </LayerCard>
            )}
          </ConsoleSection>

          {/* Booking Earnings Ledger */}
          <ConsoleSection
            title={`Booking Earnings Ledger (${data.bookingsPage.pagination.total})`}
            description="Individual bookings in the selected dates showing booking subtotal, customer fee, TTPS commission, tax withheld, host net, and realized platform profit."
            actions={
              <select
                aria-label="Filter table by booking status"
                value={statusFilter}
                onChange={(e) => {
                  setStatusFilter(e.target.value);
                  setNav((prev) => resetCursorNav(prev.limit));
                }}
                className="h-8 rounded-lg border border-kumo-fill bg-kumo-base px-2.5 text-xs text-kumo-default outline-none focus:border-emerald-700"
              >
                <option value="">All Booking Statuses</option>
                {BOOKING_STATUSES.map((st) => (
                  <option key={st} value={st}>
                    {st.replace(/_/g, ' ')}
                  </option>
                ))}
              </select>
            }
          >
            {data.bookingsPage.items.length === 0 ? (
              <div className="rounded-lg border border-kumo-fill bg-kumo-elevated px-4 py-6 text-center text-xs text-kumo-subtle">
                No bookings matched the active revenue filters.
              </div>
            ) : (
              <>
                <LayerCard>
                  <Table>
                    <Table.Header>
                      <Table.Row>
                        <Table.Head>Booking</Table.Head>
                        <Table.Head>Dates</Table.Head>
                        <Table.Head>Farm &amp; Host</Table.Head>
                        <Table.Head>Payment</Table.Head>
                        <Table.Head>Guest Paid</Table.Head>
                        <Table.Head>Comm + Fee</Table.Head>
                        <Table.Head>Tax / TDS</Table.Head>
                        <Table.Head>Host Net</Table.Head>
                        <Table.Head>Platform Earned</Table.Head>
                        <Table.Head>Manage</Table.Head>
                      </Table.Row>
                    </Table.Header>
                    <Table.Body>
                      {data.bookingsPage.items.map((b) => (
                        <Table.Row key={b.id}>
                          <Table.Cell>
                            <div className="font-mono text-xs font-semibold text-kumo-strong">
                              {b.bookingCode}
                            </div>
                            <div className="mt-0.5">
                              <BookingStatusBadge status={b.status} />
                            </div>
                          </Table.Cell>
                          <Table.Cell className="text-[11px] text-kumo-subtle tabular-nums">
                            <div>Booked: {formatIstDate(new Date(b.createdAt))}</div>
                            <div>Visit: {b.slotDate.slice(0, 10)}</div>
                          </Table.Cell>
                          <Table.Cell className="text-xs">
                            <div className="font-medium text-kumo-strong">{b.farm.name}</div>
                            <div className="text-[11px] text-kumo-subtle">
                              {b.host.displayName} · {b.farm.district.nameEn}
                            </div>
                          </Table.Cell>
                          <Table.Cell className="text-xs">
                            <div>{PROVIDER_LABELS[b.paymentProvider ?? ''] ?? b.paymentProvider ?? '—'}</div>
                            <div className="text-[11px] text-kumo-subtle">
                              {b.paymentStatus ?? 'NONE'}
                            </div>
                          </Table.Cell>
                          <Table.Cell className="tabular-nums text-xs font-medium">
                            {formatInr(b.totalPayablePaise)}
                            <div className="text-[11px] text-kumo-subtle">
                              Sub {formatInr(b.subtotalPaise)}
                            </div>
                          </Table.Cell>
                          <Table.Cell className="tabular-nums text-xs">
                            <div>Comm {formatInr(b.platformCommissionPaise)}</div>
                            <div className="text-[11px] text-kumo-subtle">
                              Fee {formatInr(b.platformFeePaise)}
                            </div>
                          </Table.Cell>
                          <Table.Cell className="tabular-nums text-xs">
                            {formatInr(b.payoutTaxPaise)}
                          </Table.Cell>
                          <Table.Cell className="tabular-nums text-xs">
                            {formatInr(b.farmerNetPaise)}
                          </Table.Cell>
                          <Table.Cell className="tabular-nums text-xs font-bold text-emerald-700">
                            {formatInr(b.platformEarnedPaise)}
                            {b.commissionReceivable?.status === 'OUTSTANDING' && (
                              <div className="text-[11px] font-medium text-amber-800">
                                POA Owed {formatInr(b.commissionReceivable.amountPaise)}
                              </div>
                            )}
                            {b.refundedPaise > 0 && (
                              <div className="text-[11px] font-medium text-rose-700">
                                Refunded {formatInr(b.refundedPaise)}
                              </div>
                            )}
                          </Table.Cell>
                          <Table.Cell>
                            <div className="flex flex-wrap gap-1.5">
                              <Button
                                type="button"
                                size="xs"
                                variant="secondary"
                                icon={<EyeIcon size={13} />}
                                onClick={() => setInspectUserId(b.host.userId)}
                              >
                                Host
                              </Button>
                              {canPayout && b.commissionReceivable?.status === 'OUTSTANDING' && (
                                <Button
                                  type="button"
                                  size="xs"
                                  variant="primary"
                                  onClick={() => {
                                    setSettlingReceivable({
                                      id: b.commissionReceivable!.id,
                                      label: b.bookingCode,
                                      amountPaise: b.commissionReceivable!.amountPaise,
                                    });
                                    setPoaRefInput('');
                                    setPoaReasonInput('');
                                  }}
                                >
                                  Settle
                                </Button>
                              )}
                            </div>
                          </Table.Cell>
                        </Table.Row>
                      ))}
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
        </>
      )}

      <AdminUserFinanceModal
        key={inspectUserId ?? 'closed'}
        partnerUserId={inspectUserId}
        accessToken={accessToken}
        canPayout={canPayout}
        onClose={() => setInspectUserId(null)}
        onMutated={(msg) => {
          setStatusMsg(msg);
          void fetchRevenue();
        }}
      />
    </div>
  );
}

export default function AdminPlatformRevenuePage() {
  return (
    <OpsShell mode="admin">
      {({ locale, accessToken, actor, authLoading }) => (
        <AdminPlatformRevenueInner
          locale={locale}
          accessToken={accessToken}
          actor={actor}
          authLoading={authLoading}
        />
      )}
    </OpsShell>
  );
}
