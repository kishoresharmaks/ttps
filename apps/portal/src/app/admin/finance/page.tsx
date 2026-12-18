'use client';

import { Badge, Button, Input, LayerCard, Table } from '@cloudflare/kumo';
import {
  CurrencyInrIcon,
  EyeIcon,
  PlusIcon,
  SlidersHorizontalIcon,
} from '@phosphor-icons/react';
import {
  BOOKING_STATUSES,
  CursorPaginationMeta,
  PAYMENT_PROVIDERS,
  PAYMENT_STATUSES,
  PAYOUT_STATUSES,
  REFUND_STATUSES,
  SupportedLocale,
  formatPaiseToRupeesInput,
  getTranslations,
  parseRupeesToPaise,
} from '@ttps/shared';
import type { FormEvent } from 'react';
import { useEffect, useState } from 'react';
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
import { ApiErrorPayload, portalApiRequest } from '../../../lib/portal-api';
import { getFinanceOperationsCapabilities } from '../../../lib/finance-permissions';
import { AdminUserFinanceModal } from '../../../components/AdminUserFinanceModal';

interface FinanceSummaryResponse {
  refunds: {
    waitingCount: number;
    waitingPaise: number;
    processedCount: number;
    processedPaise: number;
    totalCount: number;
  };
  arrivalCommissions: {
    outstandingCount: number;
    outstandingPaise: number;
    settledCount: number;
    settledPaise: number;
  };
  unsettledEarnings: {
    readyPartnersCount: number;
    totalNetReadyPaise: number;
  };
  payments: {
    capturedCount: number;
    capturedPaise: number;
    pendingCount: number;
    pendingPaise: number;
    totalCount: number;
  };
  payouts: Record<
    'PENDING' | 'APPROVED' | 'HELD' | 'FAILED' | 'PAID',
    { count: number; amountPaise: number }
  >;
}

interface PaginatedResult<T> {
  items: T[];
  pagination: CursorPaginationMeta;
}

interface RefundRow {
  id: string;
  amountPaise: number;
  status: string;
  reason: string;
  providerRefundId?: string | null;
  failureReason?: string | null;
  booking: { id: string; bookingCode: string; status: string };
  payment?: { provider: string; amountPaise: number; status: string } | null;
}

interface CommissionReceivableRow {
  id: string;
  amountPaise: number;
  status: 'OUTSTANDING' | 'SETTLED';
  settlementReference: string | null;
  booking: { bookingCode: string; totalPayablePaise: number; status: string };
  farm: { id: string; name: string };
  partner: { id: string; fullName: string | null };
}

interface PayoutReadyPartnerRow {
  partnerUserId: string;
  displayName: string;
  email: string | null;
  roles: string[];
  unsettledPaise: number;
  earningCount: number;
  hasPayoutProfile?: boolean;
  payoutDestinationSummary?: string | null;
}

interface PayoutRow {
  id: string;
  partnerUserId: string;
  requestedByUserId?: string | null;
  grossAmountPaise?: number | null;
  deductionPaise?: number;
  deductionReason?: string | null;
  settledReceivableCount?: number;
  payoutDestinationSummary?: string | null;
  amountPaise: number;
  status: string;
  referenceNote: string | null;
  settlementMethod?: string | null;
  settlementReference?: string | null;
  paidAt?: string | null;
  partnerUser: {
    fullName: string | null;
    email: string | null;
    userRoles?: Array<{ role: { code: string } }>;
    partnerProfile?: { businessBrandName: string; partnerType: string } | null;
    farmerProfile?: { displayName: string } | null;
  };
}

interface PaymentRow {
  id: string;
  bookingId: string;
  provider: 'RAZORPAY' | 'SANDBOX' | 'OFFLINE';
  amountPaise: number;
  status: string;
  receiptReference?: string | null;
  booking: { bookingCode: string; status: string; farm: { id: string; name: string } };
}

type FinanceTab = 'refunds' | 'commissions' | 'payouts' | 'payments';

const REFUND_LABELS: Record<string, { label: string; variant: 'warning' | 'blue' | 'green' | 'red' }> = {
  REQUESTED: { label: 'Waiting Approval', variant: 'warning' },
  APPROVED: { label: 'Awaiting Bank Sync', variant: 'blue' },
  PROCESSED: { label: 'Refunded', variant: 'green' },
  FAILED: { label: 'Failed — Retry', variant: 'red' },
  REJECTED: { label: 'Rejected', variant: 'red' },
};

const PAYOUT_LABELS: Record<string, { label: string; variant: 'warning' | 'blue' | 'green' | 'red' }> = {
  PENDING: { label: 'Pending Batch', variant: 'warning' },
  APPROVED: { label: 'Approved for Transfer', variant: 'blue' },
  HELD: { label: 'On Hold', variant: 'warning' },
  FAILED: { label: 'Failed', variant: 'red' },
  PAID: { label: 'Paid', variant: 'green' },
};

const PAYMENT_STATUS_LABELS: Record<
  string,
  { label: string; variant: 'warning' | 'blue' | 'green' | 'red' | 'neutral' }
> = {
  CREATED: { label: 'Awaiting Payment', variant: 'warning' },
  AUTHORIZED: { label: 'Authorized', variant: 'blue' },
  CAPTURED: { label: 'Captured / Paid', variant: 'green' },
  FAILED: { label: 'Failed', variant: 'red' },
  REFUNDED: { label: 'Refunded', variant: 'neutral' },
};

const PROVIDER_LABELS: Record<'RAZORPAY' | 'OFFLINE' | 'SANDBOX', string> = {
  RAZORPAY: 'Razorpay Online',
  OFFLINE: 'Pay on Arrival (At Farm)',
  SANDBOX: 'Sandbox Test',
};

function formatInr(paise: number): string {
  return `₹${(paise / 100).toFixed(2)}`;
}

function AdminFinanceInner({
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
  const { canRead, canRefund, canPayout, canViewSettings } = getFinanceOperationsCapabilities(
    actor?.permissions,
  );

  const [activeTab, setActiveTab] = useState<FinanceTab>('refunds');
  const [summary, setSummary] = useState<FinanceSummaryResponse | null>(null);

  // Tab 1: Refunds
  const [refundStatusFilter, setRefundStatusFilter] = useState('');
  const [refundSearch, setRefundSearch] = useState('');
  const [refundNav, setRefundNav] = useState<CursorNavState>(() => resetCursorNav(15));
  const [refundsData, setRefundsData] = useState<PaginatedResult<RefundRow> | null>(null);
  const [showManualRefundForm, setShowManualRefundForm] = useState(false);
  const [capturedForRefundOptions, setCapturedForRefundOptions] = useState<PaymentRow[]>([]);
  const [manualRefundBookingId, setManualRefundBookingId] = useState('');
  const [manualRefundRupees, setManualRefundRupees] = useState('');
  const [manualRefundReason, setManualRefundReason] = useState('');
  const [refundActionTarget, setRefundActionTarget] = useState<{
    refundId: string;
    decision: 'PROCESSED' | 'REJECTED';
  } | null>(null);
  const [refundActionReason, setRefundActionReason] = useState('');

  // Tab 2: Arrival Commissions
  const [commStatusFilter, setCommStatusFilter] = useState<'OUTSTANDING' | 'SETTLED' | ''>('OUTSTANDING');
  const [commSearch, setCommSearch] = useState('');
  const [commNav, setCommNav] = useState<CursorNavState>(() => resetCursorNav(15));
  const [commData, setCommData] = useState<PaginatedResult<CommissionReceivableRow> | null>(null);
  const [settlingCommId, setSettlingCommId] = useState<string | null>(null);
  const [commRefInput, setCommRefInput] = useState('');
  const [commReasonInput, setCommReasonInput] = useState('');

  // Tab 3: Partner Payouts
  const [payoutStatusFilter, setPayoutStatusFilter] = useState('');
  const [payoutSearch, setPayoutSearch] = useState('');
  const [payoutNav, setPayoutNav] = useState<CursorNavState>(() => resetCursorNav(15));
  const [payoutsData, setPayoutsData] = useState<PaginatedResult<PayoutRow> | null>(null);
  const [readyPartners, setReadyPartners] = useState<PaginatedResult<PayoutReadyPartnerRow> | null>(null);
  const [readyPartnerSearch, setReadyPartnerSearch] = useState('');
  const [payoutPartnerId, setPayoutPartnerId] = useState('');
  const [payoutBatchNote, setPayoutBatchNote] = useState('');
  const [settlingPayoutId, setSettlingPayoutId] = useState<string | null>(null);
  const [settlementMethod, setSettlementMethod] = useState<
    'MANUAL_BANK_TRANSFER' | 'UPI' | 'TEST_SANDBOX'
  >('MANUAL_BANK_TRANSFER');
  const [settlementRefInput, setSettlementRefInput] = useState('');
  const [payoutStatusNote, setPayoutStatusNote] = useState('');
  const [inspectFinanceTarget, setInspectFinanceTarget] = useState<{
    userId: string;
    payoutId?: string;
  } | null>(null);

  // Tab 4: Payments History
  const [payProviderFilter, setPayProviderFilter] = useState('');
  const [payStatusFilter, setPayStatusFilter] = useState('');
  const [bookingStatusFilter, setBookingStatusFilter] = useState('');
  const [paySearch, setPaySearch] = useState('');
  const [payNav, setPayNav] = useState<CursorNavState>(() => resetCursorNav(20));
  const [paymentsData, setPaymentsData] = useState<PaginatedResult<PaymentRow> | null>(null);
  const [reconcilingPayment, setReconcilingPayment] = useState<PaymentRow | null>(null);
  const [reconcileReceiptRef, setReconcileReceiptRef] = useState('');
  const [reconcileRupees, setReconcileRupees] = useState('');
  const [reconcileReason, setReconcileReason] = useState('');

  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [reloadTick, setReloadTick] = useState(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!accessToken || !actor?.mfaVerified || !canRead) return;
    let active = true;
    portalApiRequest<FinanceSummaryResponse>('/admin/finance/summary', { accessToken })
      .then((res) => {
        if (active) setSummary(res);
      })
      .catch((err) => {
        if (active) setErrorMsg((err as ApiErrorPayload).message || 'Unable to load finance summary');
      });
    return () => {
      active = false;
    };
  }, [accessToken, actor?.mfaVerified, canRead, reloadTick]);

  useEffect(() => {
    if (!accessToken || !actor?.mfaVerified || !canRead) return;
    let active = true;

    const loadActive = async () => {
      if (active) setLoading(true);
      if (activeTab === 'refunds') {
        const params = buildCursorQueryParams(refundNav, {
          status: refundStatusFilter,
          search: refundSearch,
        });
        const [refRes, capRes] = await Promise.all([
          portalApiRequest<PaginatedResult<RefundRow>>(
            `/admin/finance/refunds?${params.toString()}`,
            { accessToken }
          ),
          canRefund
            ? portalApiRequest<PaginatedResult<PaymentRow>>(
                '/admin/finance/payments?paymentStatus=CAPTURED&limit=30',
                { accessToken }
              ).catch(() => null)
            : Promise.resolve(null),
        ]);
        if (!active) return;
        setRefundsData(refRes);
        if (capRes) setCapturedForRefundOptions(capRes.items);
      } else if (activeTab === 'commissions') {
        const params = buildCursorQueryParams(commNav, {
          status: commStatusFilter,
          search: commSearch,
        });
        const res = await portalApiRequest<PaginatedResult<CommissionReceivableRow>>(
          `/admin/finance/commission-receivables?${params.toString()}`,
          { accessToken }
        );
        if (active) setCommData(res);
      } else if (activeTab === 'payouts') {
        const params = buildCursorQueryParams(payoutNav, {
          status: payoutStatusFilter,
          search: payoutSearch,
        });

        const rpParams = new URLSearchParams({ limit: '25' });
        if (readyPartnerSearch.trim()) rpParams.set('search', readyPartnerSearch.trim());

        const [payRes, readyRes] = await Promise.all([
          portalApiRequest<PaginatedResult<PayoutRow>>(
            `/admin/finance/payouts?${params.toString()}`,
            { accessToken }
          ),
          portalApiRequest<PaginatedResult<PayoutReadyPartnerRow>>(
            `/admin/finance/payout-ready-partners?${rpParams.toString()}`,
            { accessToken }
          ),
        ]);
        if (!active) return;
        setPayoutsData(payRes);
        setReadyPartners(readyRes);
      } else {
        const params = buildCursorQueryParams(payNav, {
          provider: payProviderFilter,
          paymentStatus: payStatusFilter,
          bookingStatus: bookingStatusFilter,
          search: paySearch,
        });
        const res = await portalApiRequest<PaginatedResult<PaymentRow>>(
          `/admin/finance/payments?${params.toString()}`,
          { accessToken }
        );
        if (active) setPaymentsData(res);
      }
    };

    loadActive()
      .catch((err) => {
        if (active) setErrorMsg((err as ApiErrorPayload).message || 'Unable to load finance records');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [
    accessToken,
    actor?.mfaVerified,
    canRead,
    canRefund,
    activeTab,
    refundNav,
    refundStatusFilter,
    refundSearch,
    commNav,
    commStatusFilter,
    commSearch,
    payoutNav,
    payoutStatusFilter,
    payoutSearch,
    readyPartnerSearch,
    payNav,
    payProviderFilter,
    payStatusFilter,
    bookingStatusFilter,
    paySearch,
    reloadTick,
  ]);

  async function handleCreateManualRefund(event: FormEvent) {
    event.preventDefault();
    if (!accessToken || !canRefund) return;
    setErrorMsg(null);
    setStatusMsg(null);

    if (!manualRefundBookingId.trim()) {
      setErrorMsg('Select a captured booking first.');
      return;
    }
    const parsedAmount = parseRupeesToPaise(manualRefundRupees, {
      minPaise: 1,
      maxPaise: 100_000_000,
      label: 'Refund Amount (₹)',
    });
    if (!parsedAmount.ok) {
      setErrorMsg(parsedAmount.error);
      return;
    }
    if (manualRefundReason.trim().length < 3) {
      setErrorMsg('Enter an audit reason (at least 3 characters).');
      return;
    }

    setBusy(true);
    try {
      await portalApiRequest(`/admin/finance/bookings/${manualRefundBookingId.trim()}/refunds`, {
        method: 'POST',
        accessToken,
        body: {
          amountPaise: parsedAmount.value,
          reason: manualRefundReason.trim(),
        },
      });
      setManualRefundBookingId('');
      setManualRefundRupees('');
      setManualRefundReason('');
      setShowManualRefundForm(false);
      setStatusMsg('Refund request queued and ready for provider execution.');
      setReloadTick((n) => n + 1);
    } catch (err) {
      setErrorMsg((err as ApiErrorPayload).message || 'Failed to queue refund');
    } finally {
      setBusy(false);
    }
  }

  async function handleConfirmRefundAction() {
    if (!accessToken || !canRefund || !refundActionTarget) return;
    if (refundActionReason.trim().length < 3) {
      setErrorMsg('Enter an audit reason (at least 3 characters) before confirming.');
      return;
    }
    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const updated = await portalApiRequest<{
        status: string;
        providerRefundId?: string | null;
        failureReason?: string | null;
      }>(`/admin/finance/refunds/${refundActionTarget.refundId}/process`, {
        method: 'POST',
        accessToken,
        body: {
          decision: refundActionTarget.decision,
          reason: refundActionReason.trim(),
        },
      });
      setRefundActionTarget(null);
      setRefundActionReason('');
      setStatusMsg(
        `Refund status is now ${updated.status}${
          updated.providerRefundId ? ` (Provider Ref: ${updated.providerRefundId})` : ''
        }${updated.failureReason ? ` — ${updated.failureReason}` : ''}.`
      );
      setReloadTick((n) => n + 1);
    } catch (err) {
      setErrorMsg((err as ApiErrorPayload).message || 'Refund execution failed');
    } finally {
      setBusy(false);
    }
  }

  async function handleSyncRefund(refundId: string) {
    if (!accessToken || !canRefund) return;
    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const updated = await portalApiRequest<{ status: string }>(
        `/admin/finance/refunds/${refundId}/sync`,
        { method: 'POST', accessToken }
      );
      setStatusMsg(`Synced provider refund status: ${updated.status}.`);
      setReloadTick((n) => n + 1);
    } catch (err) {
      setErrorMsg((err as ApiErrorPayload).message || 'Unable to sync provider refund status');
    } finally {
      setBusy(false);
    }
  }

  async function handleSettleCommission(id: string) {
    if (!accessToken || !canPayout) return;
    if (commRefInput.trim().length < 3 || commReasonInput.trim().length < 3) {
      setErrorMsg('Enter both a payout/invoice reference and audit reason (min 3 characters).');
      return;
    }
    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      await portalApiRequest(`/admin/finance/commission-receivables/${id}/settle`, {
        method: 'POST',
        accessToken,
        body: {
          settlementReference: commRefInput.trim(),
          reason: commReasonInput.trim(),
        },
      });
      setSettlingCommId(null);
      setCommRefInput('');
      setCommReasonInput('');
      setStatusMsg('Arrival commission settlement recorded and audited.');
      setReloadTick((n) => n + 1);
    } catch (err) {
      setErrorMsg((err as ApiErrorPayload).message || 'Failed to settle commission receivable');
    } finally {
      setBusy(false);
    }
  }

  async function handleCreatePayoutBatch(event: FormEvent) {
    event.preventDefault();
    if (!accessToken || !canPayout || !payoutPartnerId.trim()) return;
    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      await portalApiRequest('/admin/finance/payouts', {
        method: 'POST',
        accessToken,
        body: {
          partnerUserId: payoutPartnerId.trim(),
          referenceNote: payoutBatchNote.trim() || undefined,
        },
      });
      setPayoutPartnerId('');
      setPayoutBatchNote('');
      setStatusMsg('Payout batch created (status: PENDING). Approve and record transfer reference to complete.');
      setReloadTick((n) => n + 1);
    } catch (err) {
      setErrorMsg((err as ApiErrorPayload).message || 'Failed to create payout batch');
    } finally {
      setBusy(false);
    }
  }

  async function handleTransitionPayout(
    payoutId: string,
    nextStatus: 'APPROVED' | 'HELD' | 'FAILED' | 'PAID'
  ) {
    if (!accessToken || !canPayout) return;
    if (nextStatus === 'PAID' && settlementRefInput.trim().length < 4) {
      setErrorMsg('Enter an authoritative UTR / bank transfer reference (min 4 characters) before marking PAID.');
      return;
    }
    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      await portalApiRequest(`/admin/finance/payouts/${payoutId}/status`, {
        method: 'PATCH',
        accessToken,
        body:
          nextStatus === 'PAID'
            ? {
                status: 'PAID',
                settlementMethod,
                settlementReference: settlementRefInput.trim(),
                referenceNote: payoutStatusNote.trim() || undefined,
              }
            : {
                status: nextStatus,
                referenceNote: payoutStatusNote.trim() || undefined,
              },
      });
      setSettlingPayoutId(null);
      setSettlementRefInput('');
      setPayoutStatusNote('');
      setStatusMsg(`Payout batch status updated to ${nextStatus}.`);
      setReloadTick((n) => n + 1);
    } catch (err) {
      setErrorMsg((err as ApiErrorPayload).message || 'Failed to update payout batch status');
    } finally {
      setBusy(false);
    }
  }

  async function handleReconcileOfflinePayment(event: FormEvent) {
    event.preventDefault();
    if (!accessToken || !canPayout || !reconcilingPayment) return;
    setErrorMsg(null);
    setStatusMsg(null);

    const parsedRupees = parseRupeesToPaise(reconcileRupees, {
      minPaise: 1,
      maxPaise: 100_000_000,
      label: 'Collected Amount (₹)',
    });
    if (!parsedRupees.ok) {
      setErrorMsg(parsedRupees.error);
      return;
    }
    if (reconcileReceiptRef.trim().length < 3 || reconcileReason.trim().length < 3) {
      setErrorMsg('Enter both a receipt reference and audit reason (min 3 characters).');
      return;
    }

    setBusy(true);
    try {
      await portalApiRequest(`/admin/finance/payments/${reconcilingPayment.id}/reconcile-offline`, {
        method: 'POST',
        accessToken,
        body: {
          receiptReference: reconcileReceiptRef.trim(),
          amountPaise: parsedRupees.value,
          currency: 'INR',
          receivedAt: new Date().toISOString(),
          reason: reconcileReason.trim(),
        },
      });
      setReconcilingPayment(null);
      setReconcileReceiptRef('');
      setReconcileRupees('');
      setReconcileReason('');
      setStatusMsg('Offline payment receipt verified and marked CAPTURED.');
      setReloadTick((n) => n + 1);
    } catch (err) {
      setErrorMsg((err as ApiErrorPayload).message || 'Offline payment reconciliation failed');
    } finally {
      setBusy(false);
    }
  }

  if (authLoading) return <ConsoleLoading label={t.common.loading} />;
  if (!accessToken || !actor || !actor.mfaVerified) {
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
        title="Finance Read Access Required"
        description="You need finance.read permission to view Finance Operations."
      />
    );
  }

  return (
    <div className="space-y-5">
      <ConsolePageHeader
        eyebrow={t.opsPortal.adminEyebrow}
        title="Finance Operations"
        subtitle="Handle daily refunds, arrival commission collections, partner payout batches, and payment receipts."
        icon={<CurrencyInrIcon size={20} weight="duotone" />}
        actions={
          canViewSettings ? (
            <ConsoleLinkButton href="/admin/settings" variant="secondary">
              <SlidersHorizontalIcon size={15} />
              <span>Settings &amp; Rules</span>
            </ConsoleLinkButton>
          ) : undefined
        }
      />

      {errorMsg && <ConsoleAlert variant="error" description={errorMsg} />}
      {statusMsg && <ConsoleAlert variant="success" description={statusMsg} />}

      {/* Server-Computed Summary Cards */}
      {summary && (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <LayerCard className="p-4">
            <div className="text-xs font-medium text-kumo-subtle">Refunds Needing Action</div>
            <div className="mt-1 text-2xl font-bold tabular-nums text-kumo-strong">
              {summary.refunds.waitingCount}
            </div>
            <div className="mt-0.5 text-xs text-kumo-subtle tabular-nums">
              {formatInr(summary.refunds.waitingPaise)} pending · {summary.refunds.processedCount}{' '}
              refunded
            </div>
          </LayerCard>
          <LayerCard className="p-4">
            <div className="text-xs font-medium text-kumo-subtle">Arrival Commissions Owed</div>
            <div className="mt-1 text-2xl font-bold tabular-nums text-kumo-strong">
              {formatInr(summary.arrivalCommissions.outstandingPaise)}
            </div>
            <div className="mt-0.5 text-xs text-kumo-subtle tabular-nums">
              {summary.arrivalCommissions.outstandingCount} outstanding ·{' '}
              {summary.arrivalCommissions.settledCount} settled
            </div>
          </LayerCard>
          <LayerCard className="p-4">
            <div className="text-xs font-medium text-kumo-subtle">Ready for Payout Batches</div>
            <div className="mt-1 text-2xl font-bold tabular-nums text-kumo-strong">
              {formatInr(summary.unsettledEarnings.totalNetReadyPaise)}
            </div>
            <div className="mt-0.5 text-xs text-kumo-subtle tabular-nums">
              {summary.unsettledEarnings.readyPartnersCount} partner(s) ·{' '}
              {summary.payouts.PENDING.count + summary.payouts.APPROVED.count} open batch(es)
            </div>
          </LayerCard>
          <LayerCard className="p-4">
            <div className="text-xs font-medium text-kumo-subtle">Captured Payments</div>
            <div className="mt-1 text-2xl font-bold tabular-nums text-kumo-strong">
              {formatInr(summary.payments.capturedPaise)}
            </div>
            <div className="mt-0.5 text-xs text-kumo-subtle tabular-nums">
              {summary.payments.capturedCount} captured · {summary.payments.pendingCount} awaiting
            </div>
          </LayerCard>
        </div>
      )}

      {/* Focused 4-Tab Bar */}
      <div className="flex flex-wrap gap-2 border-b border-kumo-fill pb-3">
        {(
          [
            ['refunds', `1. Refunds Queue (${summary?.refunds.totalCount ?? 0})`],
            [
              'commissions',
              `2. Arrival Commissions (${summary?.arrivalCommissions.outstandingCount ?? 0} owed)`,
            ],
            [
              'payouts',
              `3. Partner Payouts (${summary?.unsettledEarnings.readyPartnersCount ?? 0} ready)`,
            ],
            ['payments', `4. Payments History (${summary?.payments.totalCount ?? 0})`],
          ] as const
        ).map(([key, label]) => (
          <Button
            key={key}
            size="sm"
            variant={activeTab === key ? 'primary' : 'secondary'}
            onClick={() => setActiveTab(key)}
          >
            {label}
          </Button>
        ))}
      </div>

      {loading && <ConsoleLoading label={t.common.loading} />}

      {/* TAB 1: REFUNDS QUEUE */}
      {activeTab === 'refunds' && (
        <ConsoleSection
          title="Refunds Queue"
          description="Approve & execute provider refunds or reject invalid requests. Provider refunds update live via gateway sync."
          actions={
            <div className="flex flex-wrap items-center gap-2">
              <select
                aria-label="Filter refunds by status"
                value={refundStatusFilter}
                onChange={(e) => {
                  setRefundStatusFilter(e.target.value);
                  setRefundNav((prev) => resetCursorNav(prev.limit));
                }}
                className="h-8 rounded-lg border border-kumo-fill bg-kumo-base px-2.5 text-xs text-kumo-default"
              >
                <option value="">All Statuses</option>
                {REFUND_STATUSES.map((st) => (
                  <option key={st} value={st}>
                    {REFUND_LABELS[st]?.label ?? st}
                  </option>
                ))}
              </select>
              <Input
                size="sm"
                type="text"
                placeholder="Search booking code or reason..."
                value={refundSearch}
                onChange={(e) => {
                  setRefundSearch(e.target.value);
                  setRefundNav((prev) => resetCursorNav(prev.limit));
                }}
              />
              {canRefund && (
                <Button
                  size="xs"
                  variant={showManualRefundForm ? 'secondary' : 'primary'}
                  icon={<PlusIcon size={13} />}
                  onClick={() => setShowManualRefundForm((v) => !v)}
                >
                  {showManualRefundForm ? 'Close Form' : 'New Refund'}
                </Button>
              )}
            </div>
          }
        >
          {canRefund && showManualRefundForm && (
            <form
              onSubmit={handleCreateManualRefund}
              className="mb-4 space-y-3 rounded-lg border border-kumo-fill bg-kumo-elevated p-3.5 text-xs"
            >
              <div className="font-semibold text-kumo-strong">
                Queue Partial or Full Refund (Rupees ₹)
              </div>
              <div className="grid gap-3 sm:grid-cols-3 items-end">
                <div>
                  <label className="mb-1 block text-xs font-medium text-kumo-subtle">
                    Captured Booking
                  </label>
                  <select
                    required
                    value={manualRefundBookingId}
                    onChange={(e) => {
                      const bId = e.target.value;
                      setManualRefundBookingId(bId);
                      const chosen = capturedForRefundOptions.find((p) => p.bookingId === bId);
                      if (chosen) {
                        setManualRefundRupees(formatPaiseToRupeesInput(chosen.amountPaise));
                      }
                    }}
                    className="h-9 w-full rounded-lg border border-kumo-fill bg-kumo-base px-2.5 text-xs text-kumo-default"
                  >
                    <option value="">Select captured booking...</option>
                    {capturedForRefundOptions.map((p) => (
                      <option key={p.id} value={p.bookingId}>
                        {p.booking.bookingCode} · {formatInr(p.amountPaise)} (
                        {PROVIDER_LABELS[p.provider]})
                      </option>
                    ))}
                  </select>
                </div>
                <Input
                  label="Refund Amount (₹)"
                  type="text"
                  inputMode="decimal"
                  required
                  placeholder="e.g. 500 or 250.50"
                  value={manualRefundRupees}
                  onChange={(e) => setManualRefundRupees(e.target.value)}
                />
                <Input
                  label="Audit Reason (min 3 chars)"
                  type="text"
                  required
                  placeholder="Why is this refund being issued?"
                  value={manualRefundReason}
                  onChange={(e) => setManualRefundReason(e.target.value)}
                />
              </div>
              <Button type="submit" size="xs" variant="primary" disabled={busy}>
                Queue Refund Request
              </Button>
            </form>
          )}

          {!refundsData || refundsData.items.length === 0 ? (
            <p className="text-xs text-kumo-subtle">No refunds match the current filter.</p>
          ) : (
            <div className="space-y-2.5 text-xs">
              {refundsData.items.map((rf) => {
                const badge = REFUND_LABELS[rf.status] ?? { label: rf.status, variant: 'neutral' as const };
                const isActing = refundActionTarget?.refundId === rf.id;
                return (
                  <div
                    key={rf.id}
                    className="space-y-2 rounded-lg border border-kumo-fill bg-kumo-elevated p-3.5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <span className="font-mono font-semibold text-kumo-strong">
                          {rf.booking.bookingCode}
                        </span>{' '}
                        · <span className="font-bold tabular-nums">{formatInr(rf.amountPaise)}</span>
                        {rf.payment?.provider
                          ? ` · ${PROVIDER_LABELS[rf.payment.provider as keyof typeof PROVIDER_LABELS] ?? rf.payment.provider}`
                          : ''}
                      </div>
                      <Badge variant={badge.variant}>{badge.label}</Badge>
                    </div>
                    <div className="text-kumo-subtle">{rf.reason}</div>
                    {rf.providerRefundId && (
                      <div className="font-mono text-[11px] text-emerald-800">
                        Provider Refund ID: {rf.providerRefundId}
                      </div>
                    )}
                    {rf.failureReason && (
                      <div className="text-[11px] text-red-700">
                        Provider Error: {rf.failureReason}
                      </div>
                    )}

                    {canRefund && isActing ? (
                      <div className="flex flex-wrap items-center gap-2 border-t border-kumo-fill pt-2">
                        <input
                          type="text"
                          value={refundActionReason}
                          onChange={(e) => setRefundActionReason(e.target.value)}
                          placeholder="Required audit reason (min 3 chars)"
                          className="h-8 flex-1 min-w-[220px] rounded border border-kumo-fill bg-kumo-base px-2.5 text-xs text-kumo-default"
                        />
                        <Button
                          size="xs"
                          variant={refundActionTarget.decision === 'REJECTED' ? 'destructive' : 'primary'}
                          disabled={busy}
                          onClick={handleConfirmRefundAction}
                        >
                          {refundActionTarget.decision === 'REJECTED'
                            ? 'Confirm Reject'
                            : 'Confirm Execute'}
                        </Button>
                        <Button
                          size="xs"
                          variant="secondary"
                          onClick={() => {
                            setRefundActionTarget(null);
                            setRefundActionReason('');
                          }}
                        >
                          Cancel
                        </Button>
                      </div>
                    ) : (
                      canRefund && (
                        <div className="flex flex-wrap gap-2">
                          {(rf.status === 'REQUESTED' || rf.status === 'FAILED') && (
                            <>
                              <Button
                                size="xs"
                                variant="primary"
                                disabled={busy}
                                onClick={() => {
                                  setRefundActionTarget({ refundId: rf.id, decision: 'PROCESSED' });
                                  setRefundActionReason('');
                                }}
                              >
                                Execute Provider Refund
                              </Button>
                              <Button
                                size="xs"
                                variant="secondary-destructive"
                                disabled={busy}
                                onClick={() => {
                                  setRefundActionTarget({ refundId: rf.id, decision: 'REJECTED' });
                                  setRefundActionReason('');
                                }}
                              >
                                Reject
                              </Button>
                            </>
                          )}
                          {rf.status === 'APPROVED' && (
                            <Button
                              size="xs"
                              variant="secondary"
                              disabled={busy}
                              onClick={() => handleSyncRefund(rf.id)}
                            >
                              Sync Bank Status
                            </Button>
                          )}
                        </div>
                      )
                    )}
                  </div>
                );
              })}

              <CursorPaginationBar
                itemCount={refundsData.items.length}
                pagination={refundsData.pagination}
                nav={refundNav}
                loading={loading}
                pageSizeOptions={[10, 15, 25, 50]}
                itemLabel="refunds"
                onChange={setRefundNav}
              />
            </div>
          )}
        </ConsoleSection>
      )}

      {/* TAB 2: PAY ON ARRIVAL COMMISSIONS */}
      {activeTab === 'commissions' && (
        <ConsoleSection
          title="Pay on Arrival Commission Settlement"
          description="When a farm collects cash/UPI on arrival, TTPS commission is tracked here until reconciled via payout deduction or invoice receipt."
          actions={
            <div className="flex flex-wrap items-center gap-2">
              {(
                [
                  ['OUTSTANDING', 'Owed Only'],
                  ['SETTLED', 'Settled'],
                  ['', 'All'],
                ] as const
              ).map(([st, label]) => (
                <Button
                  key={label}
                  size="xs"
                  variant={commStatusFilter === st ? 'primary' : 'secondary'}
                  onClick={() => {
                    setCommStatusFilter(st);
                    setCommNav((prev) => resetCursorNav(prev.limit));
                  }}
                >
                  {label}
                </Button>
              ))}
              <Input
                size="sm"
                type="text"
                placeholder="Search booking, farm, or partner..."
                value={commSearch}
                onChange={(e) => {
                  setCommSearch(e.target.value);
                  setCommNav((prev) => resetCursorNav(prev.limit));
                }}
              />
            </div>
          }
        >
          {!commData || commData.items.length === 0 ? (
            <p className="text-xs text-kumo-subtle">
              No Pay on Arrival commission receivables match the filter.
            </p>
          ) : (
            <div className="space-y-2.5 text-xs">
              {commData.items.map((item) => {
                const isSettling = settlingCommId === item.id;
                return (
                  <div
                    key={item.id}
                    className="space-y-2 rounded-lg border border-kumo-fill bg-kumo-elevated p-3.5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <span className="font-mono font-semibold text-kumo-strong">
                          {item.booking.bookingCode}
                        </span>{' '}
                        · {item.farm.name} · {item.partner.fullName || 'Partner'} ·{' '}
                        <span className="font-bold tabular-nums">{formatInr(item.amountPaise)}</span>
                      </div>
                      <Badge variant={item.status === 'SETTLED' ? 'green' : 'warning'}>
                        {item.status === 'SETTLED'
                          ? `Settled${item.settlementReference ? ` · ${item.settlementReference}` : ''}`
                          : 'Owed to TTPS'}
                      </Badge>
                    </div>

                    {canPayout && item.status === 'OUTSTANDING' && (
                      isSettling ? (
                        <div className="grid gap-2 sm:grid-cols-4 items-end border-t border-kumo-fill pt-2">
                          <Input
                            label="Invoice / Settlement Ref"
                            value={commRefInput}
                            onChange={(e) => setCommRefInput(e.target.value)}
                          />
                          <Input
                            label="Audit Reason"
                            value={commReasonInput}
                            onChange={(e) => setCommReasonInput(e.target.value)}
                          />
                          <Button
                            size="xs"
                            variant="primary"
                            disabled={busy}
                            onClick={() => handleSettleCommission(item.id)}
                          >
                            Confirm Settled
                          </Button>
                          <Button
                            size="xs"
                            variant="secondary"
                            onClick={() => {
                              setSettlingCommId(null);
                              setCommRefInput('');
                              setCommReasonInput('');
                            }}
                          >
                            Cancel
                          </Button>
                        </div>
                      ) : (
                        <Button
                          size="xs"
                          variant="secondary"
                          disabled={busy}
                          onClick={() => {
                            setSettlingCommId(item.id);
                            setCommRefInput('');
                            setCommReasonInput('');
                          }}
                        >
                          Record Commission Settlement
                        </Button>
                      )
                    )}
                  </div>
                );
              })}

              <CursorPaginationBar
                itemCount={commData.items.length}
                pagination={commData.pagination}
                nav={commNav}
                loading={loading}
                pageSizeOptions={[10, 15, 25, 50]}
                itemLabel="commissions"
                onChange={setCommNav}
              />
            </div>
          )}
        </ConsoleSection>
      )}

      {/* TAB 3: PARTNER PAYOUTS */}
      {activeTab === 'payouts' && (
        <ConsoleSection
          title="Partner Payout Batches"
          description="Creating a payout batch claims unsettled earnings into a PENDING batch. Batches only become Paid after recording bank/UPI settlement evidence."
        >
          <div className="space-y-4 text-xs">
            {canPayout && (
              <form
                onSubmit={handleCreatePayoutBatch}
                className="space-y-3 rounded-lg border border-kumo-fill bg-kumo-elevated p-3.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="font-semibold text-kumo-strong">
                    Create Payout Batch ({readyPartners?.pagination.total ?? 0} partners have ready balance)
                  </div>
                  <Input
                    size="sm"
                    type="text"
                    placeholder="Filter ready partners..."
                    value={readyPartnerSearch}
                    onChange={(e) => setReadyPartnerSearch(e.target.value)}
                  />
                </div>
                <div className="grid gap-3 sm:grid-cols-3 items-end">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-kumo-subtle">
                      Partner / Farmer with Ready Balance
                    </label>
                    <select
                      required
                      value={payoutPartnerId}
                      onChange={(e) => setPayoutPartnerId(e.target.value)}
                      className="h-9 w-full rounded-lg border border-kumo-fill bg-kumo-base px-2.5 text-xs text-kumo-default"
                    >
                      <option value="">
                        {readyPartners && readyPartners.items.length === 0
                          ? 'No positive unsettled earnings waiting'
                          : 'Select partner balance to batch...'}
                      </option>
                      {readyPartners?.items.map((rp) => (
                        <option key={rp.partnerUserId} value={rp.partnerUserId}>
                          {rp.displayName} — {formatInr(rp.unsettledPaise)} ready ({rp.earningCount}{' '}
                          entries)
                        </option>
                      ))}
                    </select>
                  </div>
                  <Input
                    label="Batch Note (optional)"
                    type="text"
                    placeholder="e.g. Weekly Friday batch"
                    value={payoutBatchNote}
                    onChange={(e) => setPayoutBatchNote(e.target.value)}
                  />
                  <div className="flex flex-wrap gap-2">
                    <Button
                      type="submit"
                      variant="primary"
                      loading={busy}
                      disabled={busy || !payoutPartnerId}
                    >
                      Create Payout Batch
                    </Button>
                    {payoutPartnerId && (
                      <Button
                        type="button"
                        variant="secondary"
                        icon={<EyeIcon size={14} />}
                        onClick={() => setInspectFinanceTarget({ userId: payoutPartnerId })}
                      >
                        Inspect Partner Finance
                      </Button>
                    )}
                  </div>
                </div>
              </form>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap gap-1.5">
                <Button
                  size="xs"
                  variant={payoutStatusFilter === '' ? 'primary' : 'secondary'}
                  onClick={() => {
                    setPayoutStatusFilter('');
                    setPayoutNav((prev) => resetCursorNav(prev.limit));
                  }}
                >
                  All
                </Button>
                {PAYOUT_STATUSES.map((st) => (
                  <Button
                    key={st}
                    size="xs"
                    variant={payoutStatusFilter === st ? 'primary' : 'secondary'}
                    onClick={() => {
                      setPayoutStatusFilter(st);
                      setPayoutNav((prev) => resetCursorNav(prev.limit));
                    }}
                  >
                    {PAYOUT_LABELS[st]?.label ?? st}
                  </Button>
                ))}
              </div>
              <Input
                size="sm"
                type="text"
                placeholder="Search partner or UTR..."
                value={payoutSearch}
                onChange={(e) => {
                  setPayoutSearch(e.target.value);
                  setPayoutNav((prev) => resetCursorNav(prev.limit));
                }}
              />
            </div>

            {!payoutsData || payoutsData.items.length === 0 ? (
              <p className="text-kumo-subtle">No payout batches match the filter.</p>
            ) : (
              <div className="space-y-2.5">
                {payoutsData.items.map((p) => {
                  const badge = PAYOUT_LABELS[p.status] ?? { label: p.status, variant: 'neutral' as const };
                  const isSettlingThis = settlingPayoutId === p.id;
                  return (
                    <div
                      key={p.id}
                      className="space-y-2 rounded-lg border border-kumo-fill bg-kumo-elevated p-3.5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <div className="flex flex-wrap items-center gap-2 font-semibold tabular-nums text-kumo-strong">
                            <span>
                              {p.partnerUser.partnerProfile?.businessBrandName ||
                                p.partnerUser.farmerProfile?.displayName ||
                                p.partnerUser.fullName ||
                                p.partnerUser.email}{' '}
                              · {formatInr(p.amountPaise)}
                            </span>
                            {p.requestedByUserId && <Badge variant="blue">Host Request</Badge>}
                          </div>
                          <div className="text-kumo-subtle">
                            {p.grossAmountPaise && (p.deductionPaise ?? 0) > 0
                              ? `Gross ${formatInr(p.grossAmountPaise)} − Deduction ${formatInr(
                                  p.deductionPaise ?? 0
                                )}${p.deductionReason ? ` (${p.deductionReason})` : ''} · `
                              : ''}
                            {p.payoutDestinationSummary ? `${p.payoutDestinationSummary} · ` : ''}
                            {p.settlementMethod && p.settlementReference
                              ? `${p.settlementMethod} (${p.settlementReference})`
                              : p.referenceNote || 'Awaiting batch approval and bank transfer'}
                          </div>
                        </div>
                        <div className="flex items-center gap-2">
                          <Button
                            size="xs"
                            variant="secondary"
                            icon={<EyeIcon size={13} />}
                            onClick={() =>
                              setInspectFinanceTarget({ userId: p.partnerUserId, payoutId: p.id })
                            }
                          >
                            View User Finance
                          </Button>
                          <Badge variant={badge.variant}>{badge.label}</Badge>
                        </div>
                      </div>

                      {canPayout && p.status !== 'PAID' && p.status !== 'FAILED' && (
                        <div className="space-y-2 border-t border-kumo-fill pt-2">
                          {p.status === 'PENDING' && (
                            <div className="flex flex-wrap gap-2">
                              <Button
                                size="xs"
                                variant="primary"
                                disabled={busy}
                                onClick={() => handleTransitionPayout(p.id, 'APPROVED')}
                              >
                                Approve Batch
                              </Button>
                              <Button
                                size="xs"
                                variant="secondary"
                                disabled={busy}
                                onClick={() => handleTransitionPayout(p.id, 'HELD')}
                              >
                                Place on Hold
                              </Button>
                            </div>
                          )}

                          {(p.status === 'APPROVED' || p.status === 'HELD') &&
                            (isSettlingThis ? (
                              <div className="flex flex-wrap items-end gap-2">
                                <div>
                                  <label className="mb-1 block text-[11px] font-medium text-kumo-subtle">
                                    Transfer Method
                                  </label>
                                  <select
                                    value={settlementMethod}
                                    onChange={(e) =>
                                      setSettlementMethod(e.target.value as typeof settlementMethod)
                                    }
                                    className="h-8 rounded-lg border border-kumo-fill bg-kumo-base px-2 text-xs text-kumo-default"
                                  >
                                    <option value="MANUAL_BANK_TRANSFER">
                                      Bank Transfer (NEFT / IMPS)
                                    </option>
                                    <option value="UPI">UPI Transfer</option>
                                    <option value="TEST_SANDBOX">Sandbox Test Only</option>
                                  </select>
                                </div>
                                <Input
                                  size="sm"
                                  label="UTR / Reference"
                                  placeholder="Required (min 4 chars)"
                                  value={settlementRefInput}
                                  onChange={(e) => setSettlementRefInput(e.target.value)}
                                />
                                <Input
                                  size="sm"
                                  label="Note (optional)"
                                  value={payoutStatusNote}
                                  onChange={(e) => setPayoutStatusNote(e.target.value)}
                                />
                                <Button
                                  size="xs"
                                  variant="primary"
                                  disabled={busy}
                                  onClick={() => handleTransitionPayout(p.id, 'PAID')}
                                >
                                  Record Paid
                                </Button>
                                <Button
                                  size="xs"
                                  variant="secondary"
                                  onClick={() => {
                                    setSettlingPayoutId(null);
                                    setSettlementRefInput('');
                                    setPayoutStatusNote('');
                                  }}
                                >
                                  Cancel
                                </Button>
                              </div>
                            ) : (
                              <div className="flex flex-wrap gap-2">
                                <Button
                                  size="xs"
                                  variant="primary"
                                  disabled={busy}
                                  onClick={() => {
                                    setSettlingPayoutId(p.id);
                                    setSettlementRefInput('');
                                    setPayoutStatusNote('');
                                  }}
                                >
                                  Record Bank Transfer &amp; Mark Paid
                                </Button>
                                {p.status === 'HELD' ? (
                                  <Button
                                    size="xs"
                                    variant="secondary"
                                    disabled={busy}
                                    onClick={() => handleTransitionPayout(p.id, 'APPROVED')}
                                  >
                                    Release Hold (Approve)
                                  </Button>
                                ) : (
                                  <Button
                                    size="xs"
                                    variant="secondary"
                                    disabled={busy}
                                    onClick={() => handleTransitionPayout(p.id, 'HELD')}
                                  >
                                    Place on Hold
                                  </Button>
                                )}
                                <Button
                                  size="xs"
                                  variant="secondary-destructive"
                                  disabled={busy}
                                  onClick={() => handleTransitionPayout(p.id, 'FAILED')}
                                >
                                  Mark Failed
                                </Button>
                              </div>
                            ))}
                        </div>
                      )}
                    </div>
                  );
                })}

                <CursorPaginationBar
                  itemCount={payoutsData.items.length}
                  pagination={payoutsData.pagination}
                  nav={payoutNav}
                  loading={loading}
                  pageSizeOptions={[10, 15, 25, 50]}
                  itemLabel="payout batches"
                  onChange={setPayoutNav}
                />
              </div>
            )}
          </div>
        </ConsoleSection>
      )}

      {/* TAB 4: PAYMENTS HISTORY */}
      {activeTab === 'payments' && (
        <ConsoleSection
          title="Payments History"
          description="Filter by payment method, payment transaction state, and booking lifecycle state separately."
          actions={
            <div className="flex flex-wrap items-center gap-2">
              <select
                aria-label="Filter by payment method"
                value={payProviderFilter}
                onChange={(e) => {
                  setPayProviderFilter(e.target.value);
                  setPayNav((prev) => resetCursorNav(prev.limit));
                }}
                className="h-8 rounded-lg border border-kumo-fill bg-kumo-base px-2.5 text-xs text-kumo-default"
              >
                <option value="">All Methods</option>
                {PAYMENT_PROVIDERS.map((pr) => (
                  <option key={pr} value={pr}>
                    {PROVIDER_LABELS[pr]}
                  </option>
                ))}
              </select>

              <select
                aria-label="Filter by payment status"
                value={payStatusFilter}
                onChange={(e) => {
                  setPayStatusFilter(e.target.value);
                  setPayNav((prev) => resetCursorNav(prev.limit));
                }}
                className="h-8 rounded-lg border border-kumo-fill bg-kumo-base px-2.5 text-xs text-kumo-default"
              >
                <option value="">All Payment States</option>
                {PAYMENT_STATUSES.map((st) => (
                  <option key={st} value={st}>
                    {PAYMENT_STATUS_LABELS[st]?.label ?? st}
                  </option>
                ))}
              </select>

              <select
                aria-label="Filter by booking status"
                value={bookingStatusFilter}
                onChange={(e) => {
                  setBookingStatusFilter(e.target.value);
                  setPayNav((prev) => resetCursorNav(prev.limit));
                }}
                className="h-8 rounded-lg border border-kumo-fill bg-kumo-base px-2.5 text-xs text-kumo-default"
              >
                <option value="">All Booking States</option>
                {BOOKING_STATUSES.map((bst) => (
                  <option key={bst} value={bst}>
                    {bst}
                  </option>
                ))}
              </select>

              <Input
                size="sm"
                type="text"
                placeholder="Search booking, farm, receipt..."
                value={paySearch}
                onChange={(e) => {
                  setPaySearch(e.target.value);
                  setPayNav((prev) => resetCursorNav(prev.limit));
                }}
              />
            </div>
          }
        >
          {reconcilingPayment && (
            <form
              onSubmit={handleReconcileOfflinePayment}
              className="mb-4 space-y-3 rounded-lg border border-amber-300 bg-amber-50/70 p-4 text-xs"
            >
              <p className="font-semibold text-kumo-strong">
                Confirm Cash / Farm UPI Receipt for {reconcilingPayment.booking.bookingCode} (Expected{' '}
                {formatInr(reconcilingPayment.amountPaise)})
              </p>
              <div className="grid gap-3 sm:grid-cols-3">
                <Input
                  label="Receipt Reference"
                  required
                  placeholder="Receipt or UPI reference"
                  value={reconcileReceiptRef}
                  onChange={(e) => setReconcileReceiptRef(e.target.value)}
                />
                <Input
                  label="Collected Amount (₹)"
                  type="text"
                  inputMode="decimal"
                  required
                  value={reconcileRupees}
                  onChange={(e) => setReconcileRupees(e.target.value)}
                />
                <Input
                  label="Audit Reason"
                  required
                  placeholder="Min 3 characters"
                  value={reconcileReason}
                  onChange={(e) => setReconcileReason(e.target.value)}
                />
              </div>
              <div className="flex gap-2">
                <Button type="submit" size="xs" variant="primary" disabled={busy}>
                  Verify &amp; Mark Paid
                </Button>
                <Button
                  type="button"
                  size="xs"
                  variant="secondary"
                  onClick={() => setReconcilingPayment(null)}
                >
                  Cancel
                </Button>
              </div>
            </form>
          )}

          {!paymentsData || paymentsData.items.length === 0 ? (
            <p className="text-xs text-kumo-subtle">No payments match the selected filters.</p>
          ) : (
            <div className="space-y-3 text-xs">
              <LayerCard className="overflow-hidden p-0">
                <Table>
                  <Table.Header>
                    <Table.Row>
                      <Table.Head>Booking</Table.Head>
                      <Table.Head>Farm</Table.Head>
                      <Table.Head>Method</Table.Head>
                      <Table.Head>Amount</Table.Head>
                      <Table.Head>Payment Status</Table.Head>
                      <Table.Head>Booking Status</Table.Head>
                      <Table.Head>Receipt / Action</Table.Head>
                    </Table.Row>
                  </Table.Header>
                  <Table.Body>
                    {paymentsData.items.map((pm) => {
                      const pBadge = PAYMENT_STATUS_LABELS[pm.status] ?? {
                        label: pm.status,
                        variant: 'neutral' as const,
                      };
                      return (
                        <Table.Row key={pm.id}>
                          <Table.Cell className="font-mono">{pm.booking.bookingCode}</Table.Cell>
                          <Table.Cell>{pm.booking.farm.name}</Table.Cell>
                          <Table.Cell>{PROVIDER_LABELS[pm.provider] ?? pm.provider}</Table.Cell>
                          <Table.Cell className="font-semibold tabular-nums">
                            {formatInr(pm.amountPaise)}
                          </Table.Cell>
                          <Table.Cell>
                            <Badge variant={pBadge.variant}>{pBadge.label}</Badge>
                          </Table.Cell>
                          <Table.Cell>
                            <BookingStatusBadge status={pm.booking.status} />
                          </Table.Cell>
                          <Table.Cell>
                            {canPayout && pm.provider === 'OFFLINE' && pm.status === 'CREATED' ? (
                              <Button
                                size="xs"
                                variant="secondary"
                                onClick={() => {
                                  setReconcilingPayment(pm);
                                  setReconcileRupees(formatPaiseToRupeesInput(pm.amountPaise));
                                  setReconcileReceiptRef('');
                                  setReconcileReason('');
                                }}
                              >
                                Reconcile Receipt
                              </Button>
                            ) : pm.receiptReference ? (
                              <span className="font-mono text-[11px] text-kumo-subtle">
                                {pm.receiptReference}
                              </span>
                            ) : (
                              '—'
                            )}
                          </Table.Cell>
                        </Table.Row>
                      );
                    })}
                  </Table.Body>
                </Table>
              </LayerCard>

              <CursorPaginationBar
                itemCount={paymentsData.items.length}
                pagination={paymentsData.pagination}
                nav={payNav}
                loading={loading}
                pageSizeOptions={[10, 20, 25, 50]}
                itemLabel="payments"
                onChange={setPayNav}
              />
            </div>
          )}
        </ConsoleSection>
      )}

      <AdminUserFinanceModal
        key={`${inspectFinanceTarget?.userId ?? 'closed'}-${inspectFinanceTarget?.payoutId ?? ''}`}
        partnerUserId={inspectFinanceTarget?.userId ?? null}
        initialPayoutId={inspectFinanceTarget?.payoutId ?? null}
        accessToken={accessToken}
        canPayout={canPayout}
        onClose={() => setInspectFinanceTarget(null)}
        onMutated={(msg) => {
          setStatusMsg(msg);
          setReloadTick((n) => n + 1);
        }}
      />
    </div>
  );
}

export default function AdminFinancePage() {
  return (
    <OpsShell mode="admin">
      {({ locale, accessToken, actor, authLoading }) => (
        <AdminFinanceInner
          locale={locale}
          accessToken={accessToken}
          actor={actor}
          authLoading={authLoading}
        />
      )}
    </OpsShell>
  );
}
