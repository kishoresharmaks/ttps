'use client';

import { Badge, Button, Input, LayerCard, Table } from '@cloudflare/kumo';
import {
  CheckCircleIcon,
  CurrencyInrIcon,
  LockKeyIcon,
  WarningCircleIcon,
  XIcon,
} from '@phosphor-icons/react';
import {
  CursorPaginationMeta,
  PAYOUT_SETTLEMENT_METHODS,
  PayoutSettlementMethod,
  parseRupeesToPaise,
} from '@ttps/shared';
import { useCallback, useEffect, useState } from 'react';
import { ApiErrorPayload, portalApiRequest } from '../lib/portal-api';
import {
  CursorNavState,
  CursorPaginationBar,
  buildCursorQueryParams,
  resetCursorNav,
} from './CursorPaginationBar';
import { BookingStatusBadge, ConsoleAlert, ConsoleLoading } from './KumoConsolePrimitives';

interface AdminPartnerFinanceDetailsResponse {
  recipient: {
    userId: string;
    fullName: string | null;
    email: string | null;
    phone: string | null;
    status: string;
    roles: string[];
    displayName: string;
    partnerProfile: { partnerType: string; businessBrandName: string } | null;
    farmerProfile: { displayName: string } | null;
  };
  commercialTerms: {
    effectiveCommissionBps: number;
    effectivePlatformFeePaise: number;
    effectivePayoutTaxBps: number;
    hasOverride: boolean;
  };
  payoutProfile: {
    configured: boolean;
    destinationSummary: string | null;
    profile: {
      id: string;
      preferredMethod: string;
      accountHolderName: string;
      bankName: string | null;
      accountNumber: string | null;
      accountNumberMasked?: string | null;
      ifscCode: string | null;
      upiId: string | null;
      panNumber: string | null;
      panMasked?: string | null;
      updatedAt: string;
    } | null;
  };
  farms: Array<{ id: string; name: string; partnerType: string; status: string }>;
  walletSummary: {
    availableForPayoutPaise: number;
    unlockedEarningCount: number;
    pendingVisitHoldPaise: number;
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
    payOnArrivalCollectedPaise: number;
  };
  bookingsPage: {
    items: Array<{
      id: string;
      bookingCode: string;
      slotDate: string;
      guestCount: number;
      status: string;
      subtotalPaise: number;
      platformCommissionPaise: number;
      payoutTaxPaise: number;
      farmerNetPaise: number;
      farm: { name: string };
      experience: { titleEn: string };
      paymentProvider: string | null;
      payoutUnlockState: string;
    }>;
    pagination: CursorPaginationMeta;
  };
  payouts: Array<{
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
  }>;
  outstandingReceivables: Array<{
    id: string;
    amountPaise: number;
    createdAt: string;
    booking: { bookingCode: string; slotDate: string };
    farm: { name: string };
  }>;
}

function formatInr(paise: number): string {
  return `₹${(paise / 100).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function AdminUserFinanceModal({
  partnerUserId,
  initialPayoutId,
  accessToken,
  canPayout,
  onClose,
  onMutated,
}: {
  partnerUserId: string | null;
  initialPayoutId?: string | null;
  accessToken: string | null;
  canPayout: boolean;
  onClose: () => void;
  onMutated: (message: string) => void;
}) {
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [nav, setNav] = useState<CursorNavState>(() => resetCursorNav(10));
  const [details, setDetails] = useState<AdminPartnerFinanceDetailsResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Payout action & deduction form state
  const [manualDeductionRupees, setManualDeductionRupees] = useState('0');
  const [selectedReceivableIds, setSelectedReceivableIds] = useState<string[]>([]);
  const [deductionReason, setDeductionReason] = useState('');
  const [actionNote, setActionNote] = useState('');
  const [settlementMethod, setSettlementMethod] = useState<PayoutSettlementMethod>(
    'MANUAL_BANK_TRANSFER'
  );
  const [settlementReference, setSettlementReference] = useState('');

  const loadDetails = useCallback(async () => {
    if (!partnerUserId || !accessToken) return;
    if (fromDate && toDate && toDate < fromDate) {
      setErrorMsg('End date must be on or after start date.');
      return;
    }
    setLoading(true);
    setErrorMsg(null);
    try {
      const qs = buildCursorQueryParams(nav, {
        fromDate: fromDate || undefined,
        toDate: toDate || undefined,
      }).toString();
      const res = await portalApiRequest<AdminPartnerFinanceDetailsResponse>(
        `/admin/finance/partners/${partnerUserId}/details?${qs}`,
        { accessToken }
      );
      setDetails(res);
      if (res.payoutProfile.profile?.preferredMethod === 'UPI') {
        setSettlementMethod('UPI');
      }
    } catch (err) {
      setErrorMsg((err as ApiErrorPayload).message || 'Unable to load recipient finance profile.');
    } finally {
      setLoading(false);
    }
  }, [accessToken, fromDate, nav, partnerUserId, toDate]);

  useEffect(() => {
    if (!partnerUserId) return;
    let active = true;
    Promise.resolve().then(() => {
      if (active) {
        void loadDetails();
      }
    });
    return () => {
      active = false;
    };
  }, [loadDetails, partnerUserId]);

  useEffect(() => {
    if (!partnerUserId) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose, partnerUserId]);

  if (!partnerUserId) return null;

  const targetPayout =
    details?.payouts.find((p) => p.id === initialPayoutId) ??
    details?.payouts.find((p) => p.status === 'PENDING' || p.status === 'APPROVED' || p.status === 'HELD') ??
    null;

  const parsedManualDeduction = parseRupeesToPaise(manualDeductionRupees || '0', {
    minPaise: 0,
    maxPaise: 100_000_000,
    label: 'Manual Deduction (₹)',
  });
  const offsetSumPaise =
    details?.outstandingReceivables
      .filter((r) => selectedReceivableIds.includes(r.id))
      .reduce((sum, r) => sum + r.amountPaise, 0) ?? 0;

  const baseGrossPaise = targetPayout ? targetPayout.grossAmountPaise ?? targetPayout.amountPaise : 0;
  const effectiveManualPaise = parsedManualDeduction.ok ? parsedManualDeduction.value : 0;
  const previewNetPaise = Math.max(0, baseGrossPaise - effectiveManualPaise - offsetSumPaise);
  const exceedsGross = targetPayout !== null && effectiveManualPaise + offsetSumPaise > baseGrossPaise;

  async function handleCreatePayoutBatch() {
    if (!accessToken || !partnerUserId) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      await portalApiRequest('/admin/finance/payouts', {
        method: 'POST',
        accessToken,
        body: {
          partnerUserId,
          referenceNote: actionNote.trim() || undefined,
        },
      });
      await loadDetails();
      onMutated('Created pending payout batch from unlocked completed-visit earnings.');
    } catch (err) {
      setErrorMsg((err as ApiErrorPayload).message || 'Failed to create payout batch.');
    } finally {
      setBusy(false);
    }
  }

  async function handleTransition(
    status: 'APPROVED' | 'PAID' | 'HELD' | 'FAILED',
    includeOffsets: boolean
  ) {
    if (!accessToken || !targetPayout) return;
    setErrorMsg(null);

    if (includeOffsets || status === 'APPROVED') {
      if (!parsedManualDeduction.ok) {
        setErrorMsg(parsedManualDeduction.error);
        return;
      }
      if (exceedsGross) {
        setErrorMsg('Total deductions and offsets exceed the gross payout balance.');
        return;
      }
    }

    const manualVal = parsedManualDeduction.ok ? parsedManualDeduction.value : 0;
    const applyingAnyDeduction =
      (status === 'APPROVED' && manualVal > 0) ||
      (status === 'PAID' && (manualVal > 0 || (includeOffsets && selectedReceivableIds.length > 0)));

    if (applyingAnyDeduction && deductionReason.trim().length < 3) {
      setErrorMsg('Enter a deduction/offset audit reason (min 3 characters).');
      return;
    }

    if (status === 'PAID' && settlementReference.trim().length < 4) {
      setErrorMsg('Enter the bank UTR / UPI settlement reference (min 4 characters).');
      return;
    }

    setBusy(true);
    try {
      const body: Record<string, unknown> = {
        status,
        referenceNote: actionNote.trim() || undefined,
      };
      if (status === 'APPROVED' && manualVal > 0) {
        body.deductionPaise = manualVal;
        body.deductionReason = deductionReason.trim();
      }
      if (status === 'PAID') {
        body.settlementMethod = settlementMethod;
        body.settlementReference = settlementReference.trim();
        if (manualVal > 0) body.deductionPaise = manualVal;
        if (includeOffsets && selectedReceivableIds.length > 0) {
          body.offsetReceivableIds = selectedReceivableIds;
        }
        if (manualVal > 0 || (includeOffsets && selectedReceivableIds.length > 0)) {
          body.deductionReason = deductionReason.trim();
        }
      }

      await portalApiRequest(`/admin/finance/payouts/${targetPayout.id}/status`, {
        method: 'PATCH',
        accessToken,
        body,
      });

      setManualDeductionRupees('0');
      setSelectedReceivableIds([]);
      setDeductionReason('');
      setSettlementReference('');
      await loadDetails();
      onMutated(`Payout batch updated to ${status}.`);
    } catch (err) {
      setErrorMsg((err as ApiErrorPayload).message || 'Unable to update payout status.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Recipient Finance Details"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 p-4 backdrop-blur-[1px]"
      onClick={onClose}
    >
      <div
        className="max-h-[90vh] w-full max-w-5xl overflow-y-auto rounded-2xl border border-kumo-fill bg-kumo-base shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sticky top-0 z-10 flex items-center justify-between gap-3 border-b border-kumo-fill bg-kumo-base px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <CurrencyInrIcon size={20} weight="duotone" className="text-emerald-700" />
            <div>
              <h2 className="text-base font-semibold text-kumo-strong">
                {details?.recipient.displayName || 'Host Finance Inspection'}
              </h2>
              <p className="text-xs text-kumo-subtle">
                {details?.recipient.email || 'Loading recipient details...'}
                {details?.recipient.phone ? ` · ${details.recipient.phone}` : ''}
              </p>
            </div>
          </div>
          <Button type="button" size="xs" variant="secondary" icon={<XIcon size={14} />} onClick={onClose}>
            Close
          </Button>
        </div>

        <div className="space-y-5 p-5">
          {errorMsg && <ConsoleAlert variant="error" description={errorMsg} />}
          {loading && !details && <ConsoleLoading label="Loading partner finance ledger..." />}

          {details && (
            <>
              {/* Roles & Active Terms */}
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-kumo-fill bg-kumo-elevated px-4 py-2.5 text-xs">
                <div className="flex flex-wrap items-center gap-1.5">
                  {details.recipient.roles.map((r) => (
                    <Badge key={r} variant="blue">
                      {r}
                    </Badge>
                  ))}
                  <span className="text-kumo-subtle">
                    Farms owned: <strong className="text-kumo-strong">{details.farms.length}</strong>
                  </span>
                </div>
                <div className="tabular-nums text-kumo-default">
                  Commission:{' '}
                  <strong>{(details.commercialTerms.effectiveCommissionBps / 100).toFixed(2)}%</strong> ·
                  Tax/TDS:{' '}
                  <strong>{(details.commercialTerms.effectivePayoutTaxBps / 100).toFixed(2)}%</strong>
                  {details.commercialTerms.hasOverride && ' (Custom Override)'}
                </div>
              </div>

              {/* Private Bank / UPI Payout Profile */}
              <div className="rounded-xl border border-kumo-fill bg-kumo-elevated p-4 space-y-2 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 font-semibold text-kumo-strong">
                    <LockKeyIcon size={15} className="text-emerald-700" />
                    <span>Recipient Payout Account (Private Admin Finance View)</span>
                  </div>
                  <Badge variant={details.payoutProfile.configured ? 'green' : 'warning'}>
                    {details.payoutProfile.configured ? 'Ready for Transfer' : 'Not Configured'}
                  </Badge>
                </div>

                {details.payoutProfile.profile ? (
                  <div className="grid gap-3 pt-1 sm:grid-cols-3 text-xs">
                    <div>
                      <div className="text-kumo-subtle">Method &amp; Beneficiary</div>
                      <div className="font-semibold text-kumo-strong">
                        {details.payoutProfile.profile.preferredMethod} —{' '}
                        {details.payoutProfile.profile.accountHolderName}
                      </div>
                    </div>
                    <div>
                      <div className="text-kumo-subtle">Bank / Account / IFSC</div>
                      <div className="font-mono font-medium text-kumo-strong">
                        {details.payoutProfile.profile.bankName || '—'} ·{' '}
                        {details.payoutProfile.profile.accountNumber ||
                          details.payoutProfile.profile.accountNumberMasked ||
                          '—'}{' '}
                        · {details.payoutProfile.profile.ifscCode || '—'}
                      </div>
                    </div>
                    <div>
                      <div className="text-kumo-subtle">UPI ID &amp; PAN</div>
                      <div className="font-mono font-medium text-kumo-strong">
                        UPI: {details.payoutProfile.profile.upiId || '—'} · PAN:{' '}
                        {details.payoutProfile.profile.panNumber ||
                          details.payoutProfile.profile.panMasked ||
                          '—'}
                      </div>
                    </div>
                  </div>
                ) : (
                  <p className="text-amber-800">
                    Host has not saved a Bank Account or UPI ID yet. Ask them to add payout details on their Profile page before settling.
                  </p>
                )}
              </div>

              {/* 4 KPI Summary */}
              <div className="grid gap-3 sm:grid-cols-4 text-xs tabular-nums">
                <LayerCard>
                  <LayerCard.Primary>
                    <div className="text-kumo-subtle">Available Unlocked</div>
                    <div className="mt-1 text-lg font-bold text-kumo-strong">
                      {formatInr(details.walletSummary.availableForPayoutPaise)}
                    </div>
                    <div className="text-[11px] text-kumo-subtle">
                      {details.walletSummary.unlockedEarningCount} completed visit entries
                    </div>
                  </LayerCard.Primary>
                </LayerCard>
                <LayerCard>
                  <LayerCard.Primary>
                    <div className="text-kumo-subtle">Pending Visit Hold</div>
                    <div className="mt-1 text-lg font-bold text-kumo-strong">
                      {formatInr(details.walletSummary.pendingVisitHoldPaise)}
                    </div>
                    <div className="text-[11px] text-kumo-subtle">
                      {details.walletSummary.pendingVisitHoldCount} upcoming online visits
                    </div>
                  </LayerCard.Primary>
                </LayerCard>
                <LayerCard>
                  <LayerCard.Primary>
                    <div className="text-kumo-subtle">POA Commission Owed</div>
                    <div className="mt-1 text-lg font-bold text-rose-700">
                      {formatInr(details.walletSummary.outstandingCommissionReceivablePaise)}
                    </div>
                    <div className="text-[11px] text-kumo-subtle">
                      {details.walletSummary.outstandingCommissionReceivableCount} unpaid arrival fees
                    </div>
                  </LayerCard.Primary>
                </LayerCard>
                <LayerCard>
                  <LayerCard.Primary>
                    <div className="text-kumo-subtle">Lifetime Paid Out</div>
                    <div className="mt-1 text-lg font-bold text-emerald-700">
                      {formatInr(details.walletSummary.lifetimePaidPaise)}
                    </div>
                    <div className="text-[11px] text-kumo-subtle">
                      {details.walletSummary.lifetimePaidCount} paid ·{' '}
                      {formatInr(details.walletSummary.lifetimeDeductionPaise)} deducted
                    </div>
                  </LayerCard.Primary>
                </LayerCard>
              </div>

              {/* Active Payout Approval / Deduction / Settlement Controls */}
              <div className="rounded-xl border border-kumo-fill bg-kumo-base p-4 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-semibold text-kumo-strong">
                      Payout Approval, Deductions &amp; Settlement
                    </h3>
                    <p className="text-xs text-kumo-subtle">
                      Inspect unlocked earnings, deduct Pay-on-Arrival commissions or adjustments, and record verified settlement UTR.
                    </p>
                  </div>
                  {canPayout && !targetPayout && details.walletSummary.availableForPayoutPaise > 0 && (
                    <Button
                      type="button"
                      size="sm"
                      variant="primary"
                      loading={busy}
                      disabled={busy}
                      onClick={handleCreatePayoutBatch}
                    >
                      Create Payout Batch ({formatInr(details.walletSummary.availableForPayoutPaise)})
                    </Button>
                  )}
                </div>

                {targetPayout ? (
                  <div className="space-y-4 rounded-lg border border-kumo-fill bg-kumo-elevated p-3.5 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-[11px] text-kumo-subtle">
                          #{targetPayout.id.slice(0, 8)}
                        </span>
                        <Badge
                          variant={
                            targetPayout.status === 'PAID'
                              ? 'green'
                              : targetPayout.status === 'APPROVED'
                                ? 'blue'
                                : targetPayout.status === 'FAILED'
                                  ? 'red'
                                  : 'warning'
                          }
                        >
                          {targetPayout.status}
                        </Badge>
                        {targetPayout.requestedByUserId && <Badge variant="blue">Host Requested</Badge>}
                      </div>
                      <div className="tabular-nums font-semibold text-kumo-strong">
                        Gross {formatInr(baseGrossPaise)} · Current Net {formatInr(targetPayout.amountPaise)}
                      </div>
                    </div>

                    {targetPayout.status !== 'PAID' && targetPayout.status !== 'FAILED' && canPayout ? (
                      <>
                        {details.outstandingReceivables.length > 0 && (
                          <div className="space-y-1.5 rounded-lg border border-amber-200 bg-amber-50/70 p-3">
                            <div className="font-semibold text-amber-950">
                              Offset Outstanding Pay-on-Arrival Commissions (applied when marking PAID):
                            </div>
                            <div className="grid gap-1.5 sm:grid-cols-2">
                              {details.outstandingReceivables.map((rec) => {
                                const checked = selectedReceivableIds.includes(rec.id);
                                return (
                                  <label
                                    key={rec.id}
                                    className="flex items-center justify-between gap-2 rounded border border-amber-200 bg-white px-2.5 py-1.5 text-xs"
                                  >
                                    <span className="flex items-center gap-2">
                                      <input
                                        type="checkbox"
                                        checked={checked}
                                        onChange={(e) => {
                                          setSelectedReceivableIds((prev) =>
                                            e.target.checked
                                              ? [...prev, rec.id]
                                              : prev.filter((id) => id !== rec.id)
                                          );
                                        }}
                                      />
                                      <span className="font-mono font-medium">{rec.booking.bookingCode}</span>
                                      <span className="text-kumo-subtle">({rec.farm.name})</span>
                                    </span>
                                    <strong className="tabular-nums text-rose-700">
                                      − {formatInr(rec.amountPaise)}
                                    </strong>
                                  </label>
                                );
                              })}
                            </div>
                          </div>
                        )}

                        <div className="grid gap-3 sm:grid-cols-3">
                          <Input
                            size="sm"
                            label="Manual Adjustment / TDS Deduction (₹)"
                            type="text"
                            inputMode="decimal"
                            value={manualDeductionRupees}
                            onChange={(e) => setManualDeductionRupees(e.target.value)}
                          />
                          <Input
                            size="sm"
                            label="Deduction / Audit Reason"
                            placeholder="Required if deduction or offset > ₹0"
                            value={deductionReason}
                            onChange={(e) => setDeductionReason(e.target.value)}
                          />
                          <Input
                            size="sm"
                            label="Finance Note (Optional)"
                            placeholder="Internal settlement note..."
                            value={actionNote}
                            onChange={(e) => setActionNote(e.target.value)}
                          />
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-kumo-fill bg-kumo-base px-3 py-2 tabular-nums">
                          <span>
                            Final Net Transfer Preview:{' '}
                            <strong className={exceedsGross ? 'text-rose-700' : 'text-emerald-700'}>
                              {exceedsGross ? 'Exceeds Gross!' : formatInr(previewNetPaise)}
                            </strong>
                          </span>
                          <span className="text-kumo-subtle">
                            Gross {formatInr(baseGrossPaise)} − Manual {formatInr(effectiveManualPaise)} − POA
                            Offsets {formatInr(offsetSumPaise)}
                          </span>
                        </div>

                        {targetPayout.status === 'PENDING' || targetPayout.status === 'HELD' ? (
                          <div className="flex flex-wrap gap-2">
                            <Button
                              type="button"
                              size="sm"
                              variant="primary"
                              disabled={busy}
                              loading={busy}
                              onClick={() => handleTransition('APPROVED', false)}
                            >
                              Approve Payout Batch
                            </Button>
                            {targetPayout.status === 'PENDING' && (
                              <Button
                                type="button"
                                size="sm"
                                variant="secondary"
                                disabled={busy}
                                onClick={() => handleTransition('HELD', false)}
                              >
                                Place on Hold
                              </Button>
                            )}
                            <Button
                              type="button"
                              size="sm"
                              variant="secondary-destructive"
                              disabled={busy}
                              onClick={() => handleTransition('FAILED', false)}
                            >
                              Reject / Release Earnings
                            </Button>
                          </div>
                        ) : (
                          <div className="flex flex-wrap items-end gap-2">
                            <div className="space-y-1">
                              <label className="block text-[11px] font-medium text-kumo-subtle">
                                Transfer Method
                              </label>
                              <select
                                value={settlementMethod}
                                onChange={(e) =>
                                  setSettlementMethod(e.target.value as PayoutSettlementMethod)
                                }
                                className="rounded-lg border border-kumo-fill bg-kumo-base px-2.5 py-1.5 text-xs text-kumo-default outline-none"
                              >
                                {PAYOUT_SETTLEMENT_METHODS.map((m) => (
                                  <option key={m} value={m}>
                                    {m === 'MANUAL_BANK_TRANSFER'
                                      ? 'Bank Transfer (NEFT/IMPS)'
                                      : m === 'UPI'
                                        ? 'UPI Transfer'
                                        : 'Sandbox Test'}
                                  </option>
                                ))}
                              </select>
                            </div>
                            <div className="flex-1 min-w-[200px]">
                              <Input
                                size="sm"
                                label="Bank UTR / UPI Reference *"
                                placeholder="Required (min 4 chars)"
                                value={settlementReference}
                                onChange={(e) => setSettlementReference(e.target.value)}
                              />
                            </div>
                            <Button
                              type="button"
                              size="sm"
                              variant="primary"
                              disabled={busy || exceedsGross}
                              loading={busy}
                              icon={<CheckCircleIcon size={14} />}
                              onClick={() => handleTransition('PAID', true)}
                            >
                              Record Paid ({formatInr(previewNetPaise)})
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              variant="secondary"
                              disabled={busy}
                              onClick={() => handleTransition('HELD', false)}
                            >
                              Hold
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              variant="secondary-destructive"
                              disabled={busy}
                              onClick={() => handleTransition('FAILED', false)}
                            >
                              Fail &amp; Release
                            </Button>
                          </div>
                        )}
                      </>
                    ) : targetPayout.status === 'PAID' ? (
                      <div className="flex items-center gap-2 text-emerald-800">
                        <CheckCircleIcon size={15} weight="fill" />
                        <span>
                          Settled via {targetPayout.settlementMethod} · Ref:{' '}
                          <strong className="font-mono">{targetPayout.settlementReference}</strong>
                          {targetPayout.deductionPaise > 0
                            ? ` · Deductions: ${formatInr(targetPayout.deductionPaise)}`
                            : ''}
                        </span>
                      </div>
                    ) : (
                      <div className="flex items-center gap-2 text-kumo-subtle">
                        <WarningCircleIcon size={15} />
                        <span>No actionable controls available for this payout batch.</span>
                      </div>
                    )}
                  </div>
                ) : (
                  <p className="text-xs text-kumo-subtle">
                    No open payout batch for this user right now.
                  </p>
                )}
              </div>

              {/* Filterable Booking Breakdown */}
              <div className="space-y-3">
                <div className="flex flex-wrap items-end justify-between gap-3">
                  <div>
                    <h3 className="text-sm font-semibold text-kumo-strong">
                      Recipient Booking Revenue Ledger ({details.timeframeSummary.totalBookingCount} bookings)
                    </h3>
                    <p className="text-xs text-kumo-subtle tabular-nums">
                      Gross {formatInr(details.timeframeSummary.grossBookingPaise)} · Online Commission{' '}
                      {formatInr(details.timeframeSummary.onlineCommissionPaise)} · Tax{' '}
                      {formatInr(details.timeframeSummary.onlineTaxPaise)} · Host Net{' '}
                      {formatInr(details.timeframeSummary.onlineNetEarningsPaise)}
                    </p>
                  </div>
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
                </div>

                {details.bookingsPage.items.length === 0 ? (
                  <div className="rounded-lg border border-kumo-fill bg-kumo-elevated px-4 py-5 text-center text-xs text-kumo-subtle">
                    No bookings found for this recipient in the selected range.
                  </div>
                ) : (
                  <>
                    <LayerCard>
                      <Table>
                        <Table.Header>
                          <Table.Row>
                            <Table.Head>Booking</Table.Head>
                            <Table.Head>Farm &amp; Date</Table.Head>
                            <Table.Head>Gross</Table.Head>
                            <Table.Head>Comm / Tax</Table.Head>
                            <Table.Head>Host Net</Table.Head>
                            <Table.Head>Unlock Status</Table.Head>
                          </Table.Row>
                        </Table.Header>
                        <Table.Body>
                          {details.bookingsPage.items.map((b) => (
                            <Table.Row key={b.id}>
                              <Table.Cell>
                                <div className="font-mono text-xs font-semibold">{b.bookingCode}</div>
                                <BookingStatusBadge status={b.status} />
                              </Table.Cell>
                              <Table.Cell className="text-xs">
                                <div className="font-medium text-kumo-strong">{b.farm.name}</div>
                                <div className="text-[11px] text-kumo-subtle">
                                  {b.experience.titleEn} · {b.slotDate.slice(0, 10)}
                                </div>
                              </Table.Cell>
                              <Table.Cell className="tabular-nums text-xs">
                                {formatInr(b.subtotalPaise)}
                              </Table.Cell>
                              <Table.Cell className="tabular-nums text-[11px] text-kumo-subtle">
                                Comm {formatInr(b.platformCommissionPaise)}
                                {b.payoutTaxPaise > 0 ? ` · Tax ${formatInr(b.payoutTaxPaise)}` : ''}
                              </Table.Cell>
                              <Table.Cell className="tabular-nums text-xs font-semibold text-kumo-strong">
                                {formatInr(b.farmerNetPaise)}
                              </Table.Cell>
                              <Table.Cell className="text-[11px] font-medium">
                                {b.payoutUnlockState.replace(/_/g, ' ')}
                              </Table.Cell>
                            </Table.Row>
                          ))}
                        </Table.Body>
                      </Table>
                    </LayerCard>

                    <CursorPaginationBar
                      itemCount={details.bookingsPage.items.length}
                      pagination={details.bookingsPage.pagination}
                      nav={nav}
                      loading={loading}
                      pageSizeOptions={[10, 20]}
                      itemLabel="bookings"
                      onChange={setNav}
                    />
                  </>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
