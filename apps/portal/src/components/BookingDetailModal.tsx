'use client';

import { Badge, Button, Input } from '@cloudflare/kumo';
import {
  CheckCircleIcon,
  CurrencyInrIcon,
  QrCodeIcon,
  ShieldCheckIcon,
  SignOutIcon,
  XIcon,
} from '@phosphor-icons/react';
import { SupportedLocale, pickBilingualText } from '@ttps/shared';
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { formatBookingStatusLabel, formatQrPassStatusLabel } from '../lib/ops-labels';
import { portalApiRequest } from '../lib/portal-api';
import { mapQrApiErrorMessage } from '../lib/qr-scanner-utils';
import { BookingStatusBadge, ConsoleAlert, ConsoleLoading } from './KumoConsolePrimitives';

interface GateBookingDetailResponse {
  booking: {
    id: string;
    bookingCode: string;
    status: string;
    endSlotDate?: string | null;
    daysCount?: number;
    guestCount: number;
    subtotalPaise: number;
    platformFeePaise: number;
    farmerNetPaise: number;
    totalPayablePaise: number;
    guestNotes?: string | null;
    cancellationReason?: string | null;
    createdAt: string;
    expiresAt?: string | null;
    farm: {
      id: string;
      name: string;
      nameTa: string | null;
      slug: string;
      district: { id: string; nameEn: string; nameTa: string };
    };
    customer: {
      id: string;
      fullName: string | null;
      email?: string | null;
      phone?: string | null;
    };
    experience: {
      id: string;
      titleEn: string;
      titleTa: string | null;
      durationMinutes: number;
    };
    slot: {
      id: string;
      slotDate: string;
      startTime: string;
      endTime: string;
    };
    qrPass: {
      id: string;
      passCode: string;
      status: string;
      checkedInAt: string | null;
      checkedOutAt: string | null;
    } | null;
    payments: Array<{
      id: string;
      provider: string;
      status: string;
      amountPaise: number;
      receiptReference: string | null;
      createdAt: string;
    }>;
    refunds: Array<{
      id: string;
      amountPaise: number;
      status: string;
      reason: string | null;
      createdAt: string;
    }>;
    review: {
      id: string;
      rating: number;
      comment: string | null;
      moderationStatus: string;
      createdAt: string;
    } | null;
  };
  gate: {
    hasQrPass: boolean;
    valid: boolean;
    visitCompleted?: boolean;
    tooEarlyForCheckIn?: boolean;
    isExpiredDate?: boolean;
    requiresArrivalPayment: boolean;
    nextAction:
      | 'COLLECT_ARRIVAL_AND_CHECK_IN'
      | 'COLLECT_ARRIVAL_ONLY'
      | 'CHECK_IN'
      | 'CHECK_OUT'
      | 'NONE';
    scheduledDate: string;
    isTodayMatch: boolean;
  };
}

function formatInr(paise: number): string {
  return `₹${(paise / 100).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function BookingDetailModal({
  bookingId,
  accessToken,
  locale,
  roleMode,
  onClose,
  onStatusChanged,
}: {
  bookingId: string | null;
  accessToken: string | null;
  locale: SupportedLocale;
  roleMode: 'admin' | 'staff' | 'owner';
  onClose: () => void;
  onStatusChanged?: () => void;
}) {
  if (!bookingId) return null;
  return (
    <BookingDetailModalBody
      key={bookingId}
      bookingId={bookingId}
      accessToken={accessToken}
      locale={locale}
      roleMode={roleMode}
      onClose={onClose}
      onStatusChanged={onStatusChanged}
    />
  );
}

function BookingDetailModalBody({
  bookingId,
  accessToken,
  locale,
  roleMode,
  onClose,
  onStatusChanged,
}: {
  bookingId: string;
  accessToken: string | null;
  locale: SupportedLocale;
  roleMode: 'admin' | 'staff' | 'owner';
  onClose: () => void;
  onStatusChanged?: () => void;
}) {
  const [detail, setDetail] = useState<GateBookingDetailResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [verifiedNote, setVerifiedNote] = useState<string | null>(null);

  const [arrivalMethod, setArrivalMethod] = useState<'CASH' | 'FARM_UPI'>('CASH');
  const [arrivalReceiptRef, setArrivalReceiptRef] = useState('');
  const [arrivalReason, setArrivalReason] = useState('Collected at farm entrance counter');

  const fetchDetail = useCallback(async () => {
    if (!accessToken) return;
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await portalApiRequest<GateBookingDetailResponse>(`/ops/qr/bookings/${bookingId}`, {
        accessToken,
      });
      setDetail(res);
    } catch (err) {
      setErrorMsg(mapQrApiErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [accessToken, bookingId]);

  useEffect(() => {
    if (!accessToken) return;
    let active = true;
    Promise.resolve()
      .then(() => {
        if (active) setLoading(true);
        return portalApiRequest<GateBookingDetailResponse>(`/ops/qr/bookings/${bookingId}`, {
          accessToken,
        });
      })
      .then((res) => {
        if (active) setDetail(res);
      })
      .catch((err) => {
        if (active) setErrorMsg(mapQrApiErrorMessage(err));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [accessToken, bookingId]);

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose();
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  async function runGateAction(action: 'verify' | 'check-in' | 'check-out') {
    if (!bookingId || !accessToken) return;
    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const res = await portalApiRequest<{
        valid?: boolean;
        visitCompleted?: boolean;
        tooEarlyForCheckIn?: boolean;
        requiresArrivalPayment?: boolean;
        scheduledDate?: string;
      }>(`/ops/qr/bookings/${bookingId}/${action}`, { method: 'POST', accessToken });
      if (action === 'verify') {
        if (res.tooEarlyForCheckIn && res.requiresArrivalPayment) {
          setVerifiedNote(
            `Pass verified for ${res.scheduledDate ?? 'scheduled date'}. You can record advance Pay on Arrival below; gate check-in opens on that visit date.`
          );
        } else if (res.tooEarlyForCheckIn) {
          setVerifiedNote(
            `Pass verified for ${res.scheduledDate ?? 'scheduled date'}. Gate check-in is locked until that visit date.`
          );
        } else if (res.requiresArrivalPayment) {
          setVerifiedNote('Pass verified. Collect Pay on Arrival before gate check-in.');
        } else if (res.visitCompleted) {
          setVerifiedNote('Visit already completed (guest checked out). This pass cannot be reused.');
        } else {
          setVerifiedNote(
            res.valid
              ? 'Pass verified and genuine for entry.'
              : 'Pass was found, but visit date has passed or booking is cancelled/revoked.'
          );
        }
      } else if (action === 'check-in') {
        setStatusMsg('Guest checked in successfully.');
        setVerifiedNote(null);
        onStatusChanged?.();
      } else {
        setStatusMsg('Visit marked completed (guest checked out).');
        setVerifiedNote(null);
        onStatusChanged?.();
      }
      await fetchDetail();
    } catch (err) {
      setErrorMsg(mapQrApiErrorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function handleCollectAndCheckIn() {
    if (!bookingId || !accessToken || !detail) return;
    if (arrivalReceiptRef.trim().length < 3) {
      setErrorMsg('Enter a receipt number or UPI reference (at least 3 characters).');
      return;
    }
    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      await portalApiRequest(`/ops/qr/collect-arrival/${bookingId}`, {
        method: 'POST',
        accessToken,
        body: {
          method: arrivalMethod,
          receiptReference: arrivalReceiptRef.trim(),
          amountPaise: detail.booking.totalPayablePaise,
          reason: arrivalReason.trim() || 'Collected at farm entrance counter',
        },
      });
      if (detail.gate.isTodayMatch) {
        await portalApiRequest(`/ops/qr/bookings/${bookingId}/check-in`, {
          method: 'POST',
          accessToken,
        });
        setStatusMsg('Pay on Arrival collected and guest checked in successfully.');
      } else {
        setStatusMsg(
          `Advance Pay on Arrival recorded and booking confirmed. Guest check-in opens on ${detail.gate.scheduledDate}.`
        );
      }
      setArrivalReceiptRef('');
      onStatusChanged?.();
      await fetchDetail();
    } catch (err) {
      setErrorMsg(mapQrApiErrorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  const b = detail?.booking;
  const g = detail?.gate;
  const latestPayment = b?.payments[0];
  const farmHref =
    roleMode === 'admin'
      ? `/admin/farms/${b?.farm.id ?? ''}`
      : roleMode === 'staff'
        ? `/staff/farms/${b?.farm.id ?? ''}`
        : null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="booking-detail-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 overflow-y-auto"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="my-auto w-full max-w-2xl rounded-2xl border border-kumo-fill bg-kumo-base shadow-xl">
        <div className="flex items-start justify-between gap-3 border-b border-kumo-fill px-5 py-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 id="booking-detail-title" className="text-base font-semibold text-kumo-strong">
                Booking Details
              </h2>
              {b && (
                <span className="rounded bg-kumo-elevated px-2 py-0.5 font-mono text-xs font-semibold text-kumo-strong">
                  {b.bookingCode}
                </span>
              )}
              {b && <BookingStatusBadge status={b.status} />}
            </div>
            {b && (
              <p className="text-xs text-kumo-subtle">
                Booked on {new Date(b.createdAt).toLocaleString()}
              </p>
            )}
          </div>
          <Button
            type="button"
            size="xs"
            variant="secondary"
            aria-label="Close booking details"
            onClick={onClose}
          >
            <XIcon size={15} />
          </Button>
        </div>

        <div className="max-h-[75vh] overflow-y-auto p-5 space-y-4 text-xs">
          {errorMsg && <ConsoleAlert variant="error" description={errorMsg} />}
          {statusMsg && <ConsoleAlert variant="success" description={statusMsg} />}
          {verifiedNote && <ConsoleAlert variant="info" description={verifiedNote} />}

          {loading && !b && <ConsoleLoading label="Loading booking details..." />}

          {b && g && (
            <>
              <div className="grid gap-3 rounded-xl border border-kumo-fill bg-kumo-elevated p-4 sm:grid-cols-2">
                <div>
                  <div className="text-kumo-subtle">Farm &amp; District</div>
                  <div className="mt-0.5 font-semibold text-kumo-strong">
                    {farmHref ? (
                      <Link href={farmHref} className="hover:underline">
                        {pickBilingualText({ en: b.farm.name, ta: b.farm.nameTa }, locale)}
                      </Link>
                    ) : (
                      pickBilingualText({ en: b.farm.name, ta: b.farm.nameTa }, locale)
                    )}
                  </div>
                  <div className="text-kumo-subtle">
                    {pickBilingualText(
                      { en: b.farm.district.nameEn, ta: b.farm.district.nameTa },
                      locale
                    )}
                  </div>
                </div>

                <div>
                  <div className="text-kumo-subtle">Experience</div>
                  <div className="mt-0.5 font-semibold text-kumo-strong">
                    {pickBilingualText(
                      { en: b.experience.titleEn, ta: b.experience.titleTa },
                      locale
                    )}
                  </div>
                  <div className="text-kumo-subtle">{b.experience.durationMinutes} minutes</div>
                </div>

                <div>
                  <div className="text-kumo-subtle">Scheduled Visit</div>
                  <div className="mt-0.5 flex flex-wrap items-center gap-1.5 font-medium text-kumo-strong">
                    <span>
                      {b.endSlotDate && b.daysCount && b.daysCount > 1
                        ? `${b.slot.slotDate.slice(0, 10)} → ${b.endSlotDate.slice(0, 10)} (${b.daysCount} days)`
                        : b.slot.slotDate.slice(0, 10)}{' '}
                      · {b.slot.startTime}–{b.slot.endTime}
                    </span>
                    {g.isTodayMatch && <Badge variant="green">Today</Badge>}
                  </div>
                  <div className="text-kumo-subtle">
                    {b.guestCount} guest{b.guestCount === 1 ? '' : 's'}
                  </div>
                </div>

                <div>
                  <div className="text-kumo-subtle">Guest</div>
                  <div className="mt-0.5 font-semibold text-kumo-strong">
                    {b.customer.fullName || 'Guest'}
                  </div>
                  {(b.customer.email || b.customer.phone) && (
                    <div className="font-mono text-kumo-subtle">
                      {[b.customer.email, b.customer.phone].filter(Boolean).join(' · ')}
                    </div>
                  )}
                </div>

                <div>
                  <div className="text-kumo-subtle">Gate QR Pass</div>
                  {b.qrPass ? (
                    <div className="mt-1 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono font-semibold text-kumo-strong">
                          {b.qrPass.passCode}
                        </span>
                        <Badge
                          variant={
                            b.qrPass.status === 'CHECKED_IN' || b.qrPass.status === 'CHECKED_OUT'
                              ? 'green'
                              : b.qrPass.status === 'REVOKED'
                                ? 'red'
                                : 'blue'
                          }
                        >
                          {formatQrPassStatusLabel(b.qrPass.status)}
                        </Badge>
                      </div>
                      {b.qrPass.checkedInAt && (
                        <div className="text-[11px] text-kumo-subtle">
                          Checked in: {new Date(b.qrPass.checkedInAt).toLocaleString()}
                        </div>
                      )}
                      {b.qrPass.checkedOutAt && (
                        <div className="text-[11px] text-kumo-subtle">
                          Checked out: {new Date(b.qrPass.checkedOutAt).toLocaleString()}
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="mt-0.5 text-kumo-subtle">Pass not issued yet</div>
                  )}
                </div>

                <div>
                  <div className="text-kumo-subtle">Payment Summary</div>
                  <div className="mt-0.5 font-semibold tabular-nums text-kumo-strong">
                    Total {formatInr(b.totalPayablePaise)}
                    {roleMode !== 'staff' && (
                      <span className="font-normal text-kumo-subtle">
                        {' '}
                        (Farmer net {formatInr(b.farmerNetPaise)})
                      </span>
                    )}
                  </div>
                  <div className="text-kumo-subtle">
                    Subtotal {formatInr(b.subtotalPaise)} + Fee {formatInr(b.platformFeePaise)}
                  </div>
                  {latestPayment && (
                    <div className="text-[11px] text-kumo-subtle">
                      {latestPayment.provider} · {latestPayment.status}
                      {latestPayment.receiptReference ? ` · Ref ${latestPayment.receiptReference}` : ''}
                    </div>
                  )}
                </div>
              </div>

              {(b.guestNotes || b.cancellationReason) && (
                <div className="space-y-1.5 rounded-lg border border-kumo-fill bg-kumo-base p-3">
                  {b.guestNotes && (
                    <div>
                      <span className="font-semibold text-kumo-strong">Guest Note: </span>
                      <span className="text-kumo-default">{b.guestNotes}</span>
                    </div>
                  )}
                  {b.cancellationReason && (
                    <div>
                      <span className="font-semibold text-red-700">Cancellation Reason: </span>
                      <span className="text-kumo-default">{b.cancellationReason}</span>
                    </div>
                  )}
                </div>
              )}

              {b.refunds.length > 0 && (
                <div className="rounded-lg border border-kumo-fill bg-kumo-base p-3">
                  <div className="font-semibold text-kumo-strong">
                    Refund History ({b.refunds.length})
                  </div>
                  <div className="mt-1 space-y-1">
                    {b.refunds.map((r) => (
                      <div key={r.id} className="flex items-center justify-between text-kumo-subtle">
                        <span>
                          {formatInr(r.amountPaise)} · {r.status}
                          {r.reason ? ` (${r.reason})` : ''}
                        </span>
                        <span>{new Date(r.createdAt).toLocaleDateString()}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {b.review && (
                <div className="rounded-lg border border-kumo-fill bg-kumo-base p-3">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-kumo-strong">
                      Guest Review: {b.review.rating} / 5
                    </span>
                    <Badge variant={b.review.moderationStatus === 'PUBLISHED' ? 'green' : 'orange'}>
                      {b.review.moderationStatus}
                    </Badge>
                  </div>
                  {b.review.comment && <p className="mt-1 text-kumo-default">{b.review.comment}</p>}
                </div>
              )}

              {g.hasQrPass && (
                <div className="space-y-3 rounded-xl border border-kumo-fill bg-kumo-elevated p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 font-semibold text-kumo-strong">
                      <QrCodeIcon size={16} weight="duotone" className="text-emerald-700" />
                      <span>Gate Verification &amp; Visit Actions</span>
                    </div>
                    <Badge
                      variant={
                        g.valid
                          ? 'green'
                          : g.visitCompleted
                            ? 'neutral'
                            : g.tooEarlyForCheckIn
                              ? 'orange'
                              : 'red'
                      }
                    >
                      {g.valid
                        ? 'Valid for Entry'
                        : g.visitCompleted
                          ? 'Visit Completed (Checked Out)'
                          : g.tooEarlyForCheckIn
                            ? `Check-In Opens ${g.scheduledDate}`
                            : 'Not Valid / Inactive'}
                    </Badge>
                  </div>

                  {g.visitCompleted && (
                    <p className="rounded-lg border border-kumo-fill bg-kumo-base px-3 py-2 text-xs text-kumo-subtle">
                      This booking is completed and checked out. The QR gate pass is closed and cannot be used for re-entry.
                    </p>
                  )}

                  {g.tooEarlyForCheckIn && (
                    <p className="rounded-lg border border-amber-300 bg-amber-50/70 px-3 py-2 text-xs text-amber-950">
                      Visit is scheduled for <span className="font-mono font-semibold">{g.scheduledDate}</span>. Advance check-in before the visit date is disabled.
                      {g.requiresArrivalPayment
                        ? ' You can record advance Cash / Farm UPI collection below.'
                        : ''}
                    </p>
                  )}

                  {(g.valid || g.tooEarlyForCheckIn) && g.requiresArrivalPayment && (
                    <div className="space-y-3 rounded-lg border border-amber-300 bg-amber-50/70 p-3">
                      <div className="flex items-center gap-1.5 font-semibold text-amber-950">
                        <CurrencyInrIcon size={15} weight="duotone" />
                        <span>
                          {g.isTodayMatch
                            ? `Collect Pay on Arrival (${formatInr(b.totalPayablePaise)}) before Check-In`
                            : `Record Advance Pay on Arrival (${formatInr(b.totalPayablePaise)})`}
                        </span>
                      </div>
                      <div className="grid gap-2.5 sm:grid-cols-3">
                        <div>
                          <label
                            htmlFor="modal-arrival-method"
                            className="mb-1 block text-[11px] font-medium text-amber-950"
                          >
                            Method
                          </label>
                          <select
                            id="modal-arrival-method"
                            value={arrivalMethod}
                            onChange={(e) => setArrivalMethod(e.target.value as 'CASH' | 'FARM_UPI')}
                            className="w-full rounded-lg border border-amber-300 bg-white px-2.5 py-1.5 text-xs text-kumo-default"
                          >
                            <option value="CASH">Cash at Gate</option>
                            <option value="FARM_UPI">Farm UPI Transfer</option>
                          </select>
                        </div>
                        <Input
                          label="Receipt / UPI Ref"
                          type="text"
                          placeholder="CASH-102 or UPI ref"
                          value={arrivalReceiptRef}
                          onChange={(e) => setArrivalReceiptRef(e.target.value)}
                        />
                        <Input
                          label="Note"
                          type="text"
                          value={arrivalReason}
                          onChange={(e) => setArrivalReason(e.target.value)}
                        />
                      </div>
                      <Button
                        type="button"
                        size="sm"
                        variant="primary"
                        loading={busy}
                        disabled={busy}
                        icon={<CurrencyInrIcon size={14} />}
                        onClick={() => void handleCollectAndCheckIn()}
                      >
                        {g.isTodayMatch
                          ? `Collect ${formatInr(b.totalPayablePaise)} & Check In`
                          : `Record Advance Payment ${formatInr(b.totalPayablePaise)}`}
                      </Button>
                    </div>
                  )}

                  <div className="flex flex-wrap items-center gap-2">
                    {!g.visitCompleted && (
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        loading={busy}
                        disabled={busy}
                        icon={<ShieldCheckIcon size={14} />}
                        onClick={() => void runGateAction('verify')}
                      >
                        Verify Pass
                      </Button>
                    )}

                    {g.valid && g.nextAction === 'CHECK_IN' && (
                      <Button
                        type="button"
                        size="sm"
                        variant="primary"
                        loading={busy}
                        disabled={busy}
                        icon={<CheckCircleIcon size={14} />}
                        onClick={() => void runGateAction('check-in')}
                      >
                        Check In Guest
                      </Button>
                    )}

                    {g.valid && g.nextAction === 'CHECK_OUT' && (
                      <Button
                        type="button"
                        size="sm"
                        variant="primary"
                        loading={busy}
                        disabled={busy}
                        icon={<SignOutIcon size={14} />}
                        onClick={() => void runGateAction('check-out')}
                      >
                        Complete Visit (Check Out)
                      </Button>
                    )}

                    <span className="text-[11px] text-kumo-subtle">
                      Stage: {formatBookingStatusLabel(b.status)}
                    </span>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
