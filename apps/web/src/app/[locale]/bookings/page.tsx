'use client';

import {
  BookingStatus,
  CursorPaginationDirection,
  CursorPaginationMeta,
  getTranslations,
  pickBilingualText,
  resolveLocale,
} from '@ttps/shared';
import {
  AlertCircle,
  CalendarClock,
  CheckCircle2,
  Clock,
  LogOut,
  ShieldCheck,
  Sprout,
  Star,
  TicketCheck,
} from 'lucide-react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useEffect, useMemo, useRef, useState } from 'react';
import { CustomerAuthForm } from '../../../components/CustomerAuthForm';
import {
  CustomerHeader,
  CustomerMeadowFooter,
  CustomerMobileBottomBar,
  CustomerPageHero,
} from '../../../components/CustomerChrome';
import { formatBookingDateRange } from '../../../components/DateRangeSlotCalendar';
import { QrPassCard } from '../../../components/QrPassCard';
import { Badge } from '../../../components/ui/badge';
import { Button } from '../../../components/ui/button';
import {
  clearWebCustomerTokens,
  customerApiRequest,
  logoutCustomerSession,
  readWebCustomerTokens,
} from '../../../lib/public-api';
import { openRazorpayCheckoutAndVerify } from '../../../lib/razorpay-checkout';

interface CustomerBookingItem {
  id: string;
  bookingCode: string;
  status: BookingStatus;
  expiresAt: string | null;
  endSlotDate?: string | null;
  daysCount?: number;
  guestCount: number;
  subtotalPaise: number;
  platformFeePaise: number;
  totalPayablePaise: number;
  fullRefundNoticeHours: number;
  farm: { id: string; slug: string; name: string; nameTa: string | null; city: string | null };
  experience: { id: string; titleEn: string; titleTa: string | null };
  slot: { slotDate: string; startTime: string; endTime: string };
  qrPass: { passCode: string; signature: string; status: string } | null;
  payments?: Array<{
    id: string;
    provider: 'RAZORPAY' | 'SANDBOX' | 'OFFLINE';
    status: string;
    amountPaise: number;
    receiptReference?: string | null;
  }>;
  refunds: Array<{ id: string; amountPaise: number; status: string; reason: string }>;
  review: { id: string; rating: number; comment: string | null } | null;
}

type BookingTab = 'ALL' | 'UPCOMING' | 'COMPLETED' | 'CLOSED';

function formatInr(paise: number): string {
  return `₹${(paise / 100).toFixed(2)}`;
}

function formatHoldRemaining(expiresAt: string | null, nowMs: number): { label: string; expired: boolean } | null {
  if (!expiresAt) return null;
  const diffMs = new Date(expiresAt).getTime() - nowMs;
  if (!Number.isFinite(diffMs)) return null;
  if (diffMs <= 0) return { label: '00:00', expired: true };
  const totalSecs = Math.ceil(diffMs / 1000);
  const mins = Math.floor(totalSecs / 60);
  const secs = totalSecs % 60;
  return {
    label: `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`,
    expired: false,
  };
}

function getEffectiveStatus(b: CustomerBookingItem, nowMs: number): BookingStatus {
  if (b.status === 'PENDING_PAYMENT' && b.expiresAt && new Date(b.expiresAt).getTime() <= nowMs) {
    return 'EXPIRED';
  }
  return b.status;
}

function formatBookingStatus(status: BookingStatus): string {
  switch (status) {
    case 'CONFIRMED':
      return 'Confirmed';
    case 'PENDING_PAYMENT':
      return 'Awaiting Payment';
    case 'ARRIVAL_RESERVED':
      return 'Reserved · Pay at Farm';
    case 'CHECKED_IN':
      return 'Checked In';
    case 'COMPLETED':
      return 'Completed';
    case 'CANCELLED':
      return 'Cancelled';
    case 'EXPIRED':
      return 'Expired';
    case 'FAILED':
      return 'Failed';
    default:
      return status;
  }
}

function formatPassStatus(status: string): string {
  switch (status) {
    case 'ISSUED':
      return 'Active Pass';
    case 'CHECKED_IN':
      return 'Checked In';
    case 'CHECKED_OUT':
      return 'Completed';
    case 'REVOKED':
      return 'Cancelled';
    default:
      return status;
  }
}

function formatRefundStatus(status: string): string {
  switch (status) {
    case 'PROCESSED':
      return 'Refunded';
    case 'REQUESTED':
      return 'Refund Requested (Pending)';
    case 'APPROVED':
      return 'Approved — Pending Provider';
    case 'INITIATED':
      return 'Processing with Provider';
    case 'FAILED':
      return 'Failed — Contact Support';
    default:
      return status;
  }
}

export default function CustomerBookingsPage() {
  const params = useParams<{ locale: string }>();
  const locale = resolveLocale(params.locale);
  const t = getTranslations(locale);
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [bookings, setBookings] = useState<CustomerBookingItem[]>([]);
  const [bookingsPagination, setBookingsPagination] = useState<CursorPaginationMeta | null>(null);
  const [cursorNav, setCursorNav] = useState<{
    cursor?: string;
    direction: CursorPaginationDirection;
    limit: number;
  }>({ direction: 'next', limit: 20 });
  const [activeTab, setActiveTab] = useState<BookingTab>('ALL');
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [reloadTick, setReloadTick] = useState(0);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const [cancelReasons, setCancelReasons] = useState<Record<string, string>>({});
  const [reviewRatings, setReviewRatings] = useState<Record<string, number>>({});
  const [reviewComments, setReviewComments] = useState<Record<string, string>>({});
  const expiredRefetchedIdsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    const tokens = readWebCustomerTokens();
    if (tokens?.accessToken) {
      Promise.resolve().then(() => setAccessToken(tokens.accessToken));
    }
  }, []);

  useEffect(() => {
    if (!accessToken) return;
    let active = true;
    const qp = new URLSearchParams({ limit: String(cursorNav.limit) });
    if (cursorNav.cursor) {
      qp.set('cursor', cursorNav.cursor);
      qp.set('direction', cursorNav.direction);
    }
    Promise.resolve()
      .then(() => {
        if (active) setLoading(true);
        return customerApiRequest<{ items: CustomerBookingItem[]; pagination: CursorPaginationMeta }>(
          `/customer/bookings?${qp.toString()}`,
          { accessToken }
        );
      })
      .then((res) => {
        if (!active) return;
        setBookings(res.items);
        setBookingsPagination(res.pagination);
      })
      .catch((err) => {
        if (!active) return;
        const status = (err as { status?: number })?.status;
        if (status === 401 || (err instanceof Error && /expired|invalid/i.test(err.message))) {
          clearWebCustomerTokens();
          setAccessToken(null);
          setBookings([]);
          setErrorMsg(null);
          return;
        }
        setErrorMsg(err instanceof Error ? err.message : 'Unable to load bookings');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [accessToken, cursorNav, reloadTick]);

  const hasPendingHold = useMemo(
    () => bookings.some((b) => b.status === 'PENDING_PAYMENT' && Boolean(b.expiresAt)),
    [bookings],
  );

  useEffect(() => {
    if (!hasPendingHold) return;
    const timer = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [hasPendingHold]);

  useEffect(() => {
    const newlyExpired = bookings.filter(
      (b) =>
        b.status === 'PENDING_PAYMENT' &&
        b.expiresAt &&
        new Date(b.expiresAt).getTime() <= nowMs &&
        !expiredRefetchedIdsRef.current.has(b.id),
    );
    if (newlyExpired.length > 0) {
      for (const b of newlyExpired) {
        expiredRefetchedIdsRef.current.add(b.id);
      }
      const timeout = window.setTimeout(() => setReloadTick((n) => n + 1), 1200);
      return () => window.clearTimeout(timeout);
    }
    return undefined;
  }, [bookings, nowMs]);

  const filteredBookings = useMemo(() => {
    return bookings.filter((b) => {
      const effective = getEffectiveStatus(b, nowMs);
      if (activeTab === 'ALL') return true;
      if (activeTab === 'UPCOMING') {
        return effective === 'PENDING_PAYMENT' || effective === 'ARRIVAL_RESERVED' || effective === 'CONFIRMED' || effective === 'CHECKED_IN';
      }
      if (activeTab === 'COMPLETED') {
        return effective === 'COMPLETED';
      }
      return effective === 'CANCELLED' || effective === 'EXPIRED' || effective === 'FAILED';
    });
  }, [bookings, activeTab, nowMs]);

  async function handleConfirmPayment(booking: CustomerBookingItem) {
    if (!accessToken) return;
    const provider = booking.payments?.[0]?.provider ?? 'SANDBOX';
    if (provider === 'OFFLINE') {
      setErrorMsg(
        'Offline payment is awaiting authorized finance receipt verification and cannot be self-confirmed.',
      );
      return;
    }

    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      if (provider === 'RAZORPAY') {
        await openRazorpayCheckoutAndVerify({
          accessToken,
          bookingId: booking.id,
          farmName: booking.farm.name,
        });
      } else {
        await customerApiRequest(`/customer/bookings/${booking.id}/pay-sandbox`, {
          method: 'POST',
          accessToken,
          body: { outcome: 'CAPTURED' },
        });
      }
      setStatusMsg('Payment confirmed! Your scannable QR gate pass is now ready.');
      setReloadTick((n) => n + 1);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Payment confirmation failed');
      setReloadTick((n) => n + 1);
    } finally {
      setBusy(false);
    }
  }

  async function handleCancel(bookingId: string) {
    if (!accessToken) return;
    const reason = (cancelReasons[bookingId] || 'Customer requested cancellation').trim();
    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      await customerApiRequest(`/customer/bookings/${bookingId}/cancel`, {
        method: 'POST',
        accessToken,
        body: { reason },
      });
      setStatusMsg('Booking cancelled cleanly and the farm date has been reopened.');
      setReloadTick((n) => n + 1);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Cancellation failed');
    } finally {
      setBusy(false);
    }
  }

  async function handleReview(bookingId: string) {
    if (!accessToken) return;
    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      await customerApiRequest(`/customer/bookings/${bookingId}/review`, {
        method: 'POST',
        accessToken,
        body: {
          rating: reviewRatings[bookingId] ?? 5,
          comment: (reviewComments[bookingId] || '').trim() || undefined,
        },
      });
      setStatusMsg('Thank you! Your verified review has been published.');
      setReloadTick((n) => n + 1);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Review submission failed');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex min-h-screen flex-col bg-[#ffffff] text-[#222222] pb-16 md:pb-0">
      <div className="no-print">
        <CustomerHeader
          locale={locale}
          onSignedOut={() => {
            setAccessToken(null);
            setBookings([]);
            setErrorMsg(null);
            setStatusMsg(null);
          }}
        />
      </div>

      <div className="no-print">
        <CustomerPageHero
          eyebrow={t.common.brandShort}
          title="My Farm Bookings & QR Visit Passes"
          subtitle="Manage your scheduled farm visits, 15-minute payment holds, scannable QR gate passes, refunds, and verified post-visit reviews."
          actions={
            accessToken ? (
              <div className="flex flex-wrap items-center gap-2">
                <Link
                  href={`/${locale}/account`}
                  className="inline-flex min-h-[42px] items-center gap-2 rounded-full border border-[#dfd8c8] bg-white px-4 text-xs font-semibold text-[#222222] hover:bg-[#faf5ea]"
                >
                  <span>{t.web.customerHub.accountSettings}</span>
                </Link>
                <button
                  type="button"
                  onClick={async () => {
                    if (accessToken) {
                      await logoutCustomerSession(accessToken);
                    } else {
                      clearWebCustomerTokens();
                    }
                    setAccessToken(null);
                    setBookings([]);
                    setErrorMsg(null);
                    setStatusMsg(null);
                  }}
                  className="inline-flex min-h-[42px] items-center gap-2 rounded-full border border-[#dfd8c8] bg-white px-4 text-xs font-semibold text-[#222222] hover:bg-[#faf5ea]"
                >
                  <LogOut className="h-4 w-4 text-[#79543B]" />
                  <span>{t.common.logout}</span>
                </button>
              </div>
            ) : undefined
          }
        />
      </div>

      <main className="mx-auto w-full max-w-5xl flex-1 px-5 py-8 sm:px-8 sm:py-10 space-y-6">
        {errorMsg && (
          <div
            role="alert"
            className="no-print flex items-start gap-2.5 rounded-xl border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-900"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-700" />
            <span>{errorMsg}</span>
          </div>
        )}
        {statusMsg && (
          <div
            role="status"
            className="no-print flex items-start gap-2.5 rounded-xl border border-[#518a36]/30 bg-[#eef3e8] px-4 py-3 text-sm text-[#244B35]"
          >
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#518a36]" />
            <span>{statusMsg}</span>
          </div>
        )}

        {!accessToken ? (
          <div className="mx-auto max-w-lg rounded-2xl border border-[#ece3d0] bg-white p-6 sm:p-8 shadow-sm">
            <CustomerAuthForm
              locale={locale}
              initialMode="login"
              onSuccess={(tokens) => {
                setAccessToken(tokens.accessToken);
                setErrorMsg(null);
              }}
            />
          </div>
        ) : (
          <>
            {/* Status Filter Tabs */}
            <div className="no-print flex flex-wrap items-center gap-2 border-b border-[#ece3d0] pb-3">
              {(
                [
                  { id: 'ALL', label: `All (${bookings.length})` },
                  {
                    id: 'UPCOMING',
                    label: `Upcoming & Pending (${
                      bookings.filter((b) => {
                        const s = getEffectiveStatus(b, nowMs);
                        return s === 'PENDING_PAYMENT' || s === 'CONFIRMED' || s === 'CHECKED_IN';
                      }).length
                    })`,
                  },
                  {
                    id: 'COMPLETED',
                    label: `Completed (${
                      bookings.filter((b) => getEffectiveStatus(b, nowMs) === 'COMPLETED').length
                    })`,
                  },
                  {
                    id: 'CLOSED',
                    label: `Cancelled & Expired (${
                      bookings.filter((b) => {
                        const s = getEffectiveStatus(b, nowMs);
                        return s === 'CANCELLED' || s === 'EXPIRED' || s === 'FAILED';
                      }).length
                    })`,
                  },
                ] as Array<{ id: BookingTab; label: string }>
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`rounded-full px-4 py-1.5 text-xs font-semibold transition ${
                    activeTab === tab.id
                      ? 'bg-[#244B35] text-white'
                      : 'border border-[#e5decb] bg-[#fcfbf8] text-[#555555] hover:bg-[#faf5ea]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {loading && (
              <div className="space-y-4">
                <div className="h-32 animate-pulse rounded-2xl border border-[#ece3d0] bg-[#faf5ea]/60" />
                <div className="h-32 animate-pulse rounded-2xl border border-[#ece3d0] bg-[#faf5ea]/60" />
              </div>
            )}

            {!loading && filteredBookings.length === 0 && (
              <div className="rounded-2xl border border-[#ece3d0] bg-[#faf5ea] p-8 text-center space-y-4">
                <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#eef3e8] text-[#244B35]">
                  <TicketCheck className="h-6 w-6" />
                </span>
                <div className="space-y-1">
                  <p className="text-base font-bold text-[#4b2e13]">
                    {bookings.length === 0 ? 'No bookings yet' : 'No bookings in this view'}
                  </p>
                  <p className="text-xs text-[#555555]">
                    Explore verified Tamil Nadu farms and reserve an exclusive date for your group.
                  </p>
                </div>
                <div>
                  <Link
                    href={`/${locale}/farms`}
                    className="inline-flex min-h-[44px] items-center gap-2 rounded-full bg-[#e0740f] px-6 text-sm font-semibold text-white hover:bg-[#c8640a]"
                  >
                    <Sprout className="h-4 w-4" />
                    <span>{t.web.discoverCta}</span>
                  </Link>
                </div>
              </div>
            )}

            <div className="space-y-5">
              {filteredBookings.map((b) => {
                const effectiveStatus = getEffectiveStatus(b, nowMs);
                const holdTimer =
                  b.status === 'PENDING_PAYMENT' ? formatHoldRemaining(b.expiresAt, nowMs) : null;
                const isPendingHoldActive = effectiveStatus === 'PENDING_PAYMENT';
                const farmDisplayName = pickBilingualText(
                  { en: b.farm.name, ta: b.farm.nameTa },
                  locale,
                );
                const experienceDisplayTitle = pickBilingualText(
                  { en: b.experience.titleEn, ta: b.experience.titleTa },
                  locale,
                );
                const slotDisplayLabel = `${formatBookingDateRange(b.slot.slotDate, b.endSlotDate, b.daysCount)} · ${b.slot.startTime}–${b.slot.endTime}`;

                return (
                  <div
                    key={b.id}
                    className="rounded-2xl border border-[#ece3d0] bg-white p-5 sm:p-6 shadow-xs space-y-4"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="space-y-1">
                        <Link
                          href={`/${locale}/farms/${b.farm.slug}`}
                          className="text-lg font-bold text-[#222222] hover:text-[#244B35] hover:underline"
                        >
                          {farmDisplayName}
                        </Link>
                        <p className="text-xs font-medium text-[#79543B] tabular-nums">
                          {b.bookingCode} · Total {formatInr(b.totalPayablePaise)} (Subtotal{' '}
                          {formatInr(b.subtotalPaise)} + Fee {formatInr(b.platformFeePaise)}) ·{' '}
                          {b.guestCount} guest(s)
                        </p>
                      </div>
                      <Badge variant={effectiveStatus === 'CONFIRMED' ? 'forest' : 'cream'}>
                        {formatBookingStatus(effectiveStatus)}
                      </Badge>
                    </div>

                    <p className="inline-flex items-center gap-2 text-xs font-medium text-[#555555] tabular-nums">
                      <CalendarClock className="h-4 w-4 text-[#518a36]" />
                      <span>
                        {experienceDisplayTitle} · {slotDisplayLabel}
                      </span>
                    </p>

                    {b.qrPass &&
                      (effectiveStatus === 'ARRIVAL_RESERVED' || effectiveStatus === 'CONFIRMED' || effectiveStatus === 'CHECKED_IN' ? (
                        <QrPassCard
                          locale={locale}
                          passCode={b.qrPass.passCode}
                          signature={b.qrPass.signature}
                          statusLabel={formatPassStatus(b.qrPass.status)}
                          bookingCode={b.bookingCode}
                          farmName={farmDisplayName}
                          experienceTitle={experienceDisplayTitle}
                          slotLabel={slotDisplayLabel}
                          guestCount={b.guestCount}
                          totalPayablePaise={b.totalPayablePaise}
                          paymentLabel={effectiveStatus === 'ARRIVAL_RESERVED' ? 'Due at farm' : 'Paid'}
                        />
                      ) : (
                        <div className="rounded-xl border border-[#eee4d0] bg-[#faf5ea] px-4 py-3 text-xs flex flex-wrap items-center justify-between gap-2">
                          <span className="font-mono font-semibold text-[#555555]">
                            Gate Pass: {b.qrPass.passCode}
                          </span>
                          <span className="rounded-full bg-white px-2.5 py-0.5 text-[11px] font-semibold text-[#4b2e13]">
                            {formatPassStatus(b.qrPass.status)}
                          </span>
                        </div>
                      ))}

                    {b.refunds.length > 0 && (
                      <div className="rounded-xl border border-[#eee4d0] bg-[#faf5ea] px-3.5 py-2 text-xs font-medium text-[#4b2e13] tabular-nums">
                        Refund: {formatRefundStatus(b.refunds[0]?.status ?? '')} ·{' '}
                        {formatInr(b.refunds[0]?.amountPaise ?? 0)}
                      </div>
                    )}

                    {(isPendingHoldActive || effectiveStatus === 'ARRIVAL_RESERVED' || effectiveStatus === 'CONFIRMED') && (
                      <div className="no-print space-y-3 border-t border-[#ececec] pt-3">
                        {isPendingHoldActive && (
                          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#e0740f]/30 bg-[#faf5ea] px-4 py-3">
                            <div className="space-y-0.5">
                              <p className="flex items-center gap-1.5 text-xs font-bold text-[#4b2e13]">
                                <Clock className="h-3.5 w-3.5 text-[#e0740f]" />
                                <span>
                                  {b.payments?.[0]?.provider === 'OFFLINE'
                                    ? 'Pay on Arrival · Payment Due'
                                    : 'Payment hold active'}
                                  {holdTimer && !holdTimer.expired ? ` · Expires in ${holdTimer.label}` : ''}
                                </span>
                              </p>
                              <p className="text-[11px] text-[#717171]">
                                {b.payments?.[0]?.provider === 'OFFLINE'
                                  ? `Your reservation is confirmed. Pay ${formatInr(b.totalPayablePaise)} at the farm by cash or Farm UPI.`
                                  : 'Complete payment before the 15-minute timer ends to issue your QR gate pass.'}
                              </p>
                            </div>
                            {b.payments?.[0]?.provider !== 'OFFLINE' && (
                              <button
                                type="button"
                                disabled={busy || Boolean(holdTimer?.expired)}
                                onClick={() => void handleConfirmPayment(b)}
                                className="inline-flex min-h-[40px] items-center gap-2 rounded-full bg-[#244B35] px-4 text-xs font-semibold text-white transition hover:bg-[#1b3827] disabled:opacity-50"
                              >
                                <ShieldCheck className="h-4 w-4 text-[#D7A85B]" />
                                <span>
                                  {b.payments?.[0]?.provider === 'RAZORPAY'
                                    ? 'Pay with Razorpay'
                                    : 'Complete Sandbox Test Payment'}
                                </span>
                              </button>
                            )}
                          </div>
                        )}

                        <div className="flex flex-wrap items-center gap-2.5">
                          <input
                            type="text"
                            placeholder="Cancellation reason..."
                            value={cancelReasons[b.id] || ''}
                            onChange={(e) =>
                              setCancelReasons({ ...cancelReasons, [b.id]: e.target.value })
                            }
                            className="min-h-[40px] flex-1 rounded-xl border border-[#dcd4c3] bg-white px-3 text-xs text-[#222222]"
                          />
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleCancel(b.id)}
                            className="min-h-[40px] rounded-full border border-red-700/40 bg-white px-4 text-xs font-semibold text-red-700 transition hover:bg-red-50 disabled:opacity-50"
                          >
                            Cancel Booking
                          </button>
                        </div>
                      </div>
                    )}

                    {effectiveStatus === 'COMPLETED' && !b.review && (
                      <div className="no-print flex flex-wrap items-center gap-2.5 border-t border-[#ececec] pt-3">
                        <select
                          value={reviewRatings[b.id] ?? 5}
                          onChange={(e) =>
                            setReviewRatings({ ...reviewRatings, [b.id]: Number(e.target.value) })
                          }
                          className="min-h-[40px] rounded-xl border border-[#dcd4c3] bg-white px-3 text-xs font-semibold text-[#222222]"
                        >
                          {[5, 4, 3, 2, 1].map((n) => (
                            <option key={n} value={n}>
                              ★ {n}
                            </option>
                          ))}
                        </select>
                        <input
                          type="text"
                          placeholder="Share your experience..."
                          value={reviewComments[b.id] || ''}
                          onChange={(e) =>
                            setReviewComments({ ...reviewComments, [b.id]: e.target.value })
                          }
                          className="min-h-[40px] flex-1 rounded-xl border border-[#dcd4c3] bg-white px-3 text-xs text-[#222222]"
                        />
                        <Button
                          type="button"
                          variant="forest"
                          size="sm"
                          disabled={busy}
                          onClick={() => void handleReview(b.id)}
                        >
                          <Star className="h-3.5 w-3.5 text-[#D7A85B]" />
                          <span>Post Verified Review</span>
                        </Button>
                      </div>
                    )}

                    {b.review && (
                      <div className="rounded-xl border border-[#518a36]/25 bg-[#eef3e8]/70 px-4 py-3 text-xs space-y-1">
                        <div className="flex items-center gap-1.5 font-bold text-[#244B35]">
                          <Star className="h-3.5 w-3.5 fill-[#D7A85B] text-[#D7A85B]" />
                          <span>Your Verified Review · {b.review.rating}/5</span>
                        </div>
                        {b.review.comment && (
                          <p className="text-[#25342B]/85">{b.review.comment}</p>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {bookingsPagination &&
              (bookingsPagination.hasPrev || bookingsPagination.hasNext || bookings.length > 0) && (
                <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-[#ece3d0] pt-4 text-xs text-[#555555]">
                  <span>
                    Showing <strong className="text-[#222222] tabular-nums">{bookings.length}</strong>{' '}
                    bookings
                    {typeof bookingsPagination.total === 'number'
                      ? ` (${bookingsPagination.total} total)`
                      : ''}
                  </span>
                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      aria-label="Bookings per page"
                      value={cursorNav.limit}
                      disabled={loading}
                      onChange={(e) =>
                        setCursorNav({ direction: 'next', limit: Number(e.target.value) })
                      }
                      className="h-9 rounded-full border border-[#d4cdc0] bg-white px-3 text-xs font-medium text-[#222222]"
                    >
                      {[10, 20, 50].map((sz) => (
                        <option key={sz} value={sz}>
                          {sz} / page
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      disabled={
                        loading || !bookingsPagination.hasPrev || !bookingsPagination.prevCursor
                      }
                      onClick={() =>
                        setCursorNav((prev) =>
                          bookingsPagination.prevCursor
                            ? {
                                cursor: bookingsPagination.prevCursor,
                                direction: 'prev',
                                limit: prev.limit,
                              }
                            : prev
                        )
                      }
                      className="inline-flex h-9 items-center rounded-full border border-[#d4cdc0] bg-white px-4 font-semibold text-[#222222] disabled:opacity-40 hover:bg-[#faf5ea]"
                    >
                      ← Previous
                    </button>
                    <button
                      type="button"
                      disabled={
                        loading || !bookingsPagination.hasNext || !bookingsPagination.nextCursor
                      }
                      onClick={() =>
                        setCursorNav((prev) =>
                          bookingsPagination.nextCursor
                            ? {
                                cursor: bookingsPagination.nextCursor,
                                direction: 'next',
                                limit: prev.limit,
                              }
                            : prev
                        )
                      }
                      className="inline-flex h-9 items-center rounded-full bg-[#244B35] px-4 font-semibold text-white disabled:opacity-40 hover:bg-[#1c3b2a]"
                    >
                      Next →
                    </button>
                  </div>
                </div>
              )}
          </>
        )}
      </main>

      <div className="no-print">
        <CustomerMeadowFooter locale={locale} />
        <CustomerMobileBottomBar locale={locale} />
      </div>
    </div>
  );
}
