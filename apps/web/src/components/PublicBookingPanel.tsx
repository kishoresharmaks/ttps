'use client';

import { SupportedLocale, getTranslations, pickBilingualText } from '@ttps/shared';
import {
  AlertCircle,
  ArrowRight,
  CalendarClock,
  CheckCircle2,
  Clock,
  Lock,
  Minus,
  Plus,
  ShieldCheck,
  TicketCheck,
  Users,
} from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import type { FormEvent } from 'react';
import { useEffect, useRef, useState } from 'react';
import {
  CUSTOMER_AUTH_EVENT,
  CustomerApiError,
  PublicAvailabilitySlotItem,
  PublicExperienceItem,
  PublicFarmAvailability,
  clearWebCustomerTokens,
  customerApiRequest,
  readWebCustomerTokens,
} from '../lib/public-api';
import { openRazorpayCheckoutAndVerify } from '../lib/razorpay-checkout';
import { CustomerAuthForm } from './CustomerAuthForm';
import { QrPassCard } from './QrPassCard';
import { Badge } from './ui/badge';

function createAttemptUuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  const bytes = new Uint8Array(16);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes);
  }
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

function formatInr(paise: number): string {
  return `₹${(paise / 100).toFixed(2)}`;
}

function formatRemainingTime(expiresAtIso: string | null | undefined, nowMs: number): string | null {
  if (!expiresAtIso) return null;
  const diffMs = new Date(expiresAtIso).getTime() - nowMs;
  if (!Number.isFinite(diffMs) || diffMs <= 0) return '00:00';
  const totalSecs = Math.ceil(diffMs / 1000);
  const mins = Math.floor(totalSecs / 60);
  const secs = totalSecs % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function isSlotBookable(slot: PublicAvailabilitySlotItem): boolean {
  if (typeof slot.bookable === 'boolean') return slot.bookable;
  return !slot.bookedOnDate && slot.status === 'OPEN' && slot.remainingSeats > 0;
}

interface PendingHoldSummary {
  id: string;
  bookingCode: string;
  status: string;
  expiresAt?: string | null;
  totalPayablePaise: number;
  subtotalPaise?: number;
  platformFeePaise?: number;
  fullRefundNoticeHours?: number;
  payments?: Array<{ provider: 'RAZORPAY' | 'SANDBOX' | 'OFFLINE'; status: string }>;
  qrPass?: { passCode: string; signature: string; status: string } | null;
}

export function PublicBookingPanel({
  locale,
  farmId,
  farmName,
  experiences,
  slots,
  commercialTerms,
  paymentOptions,
}: {
  locale: SupportedLocale;
  farmId: string;
  farmName?: string;
  experiences: PublicExperienceItem[];
  slots: PublicAvailabilitySlotItem[];
  commercialTerms?: PublicFarmAvailability['commercialTerms'];
  paymentOptions?: PublicFarmAvailability['paymentOptions'];
}) {
  const t = getTranslations(locale);
  const hub = t.web.customerHub;
  const router = useRouter();
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [selectedExpId, setSelectedExpId] = useState(experiences[0]?.id ?? '');
  const [selectedSlotId, setSelectedSlotId] = useState(
    slots.find((s) => isSlotBookable(s))?.id ?? '',
  );
  const [guestCount, setGuestCount] = useState(1);
  const [guestNotes, setGuestNotes] = useState('');
  const [showAuthStep, setShowAuthStep] = useState(false);
  const draftStorageKey = `ttps_booking_draft_${farmId}`;

  const availableMethods = (
    [
      paymentOptions?.razorpayEnabled ? 'RAZORPAY' : null,
      paymentOptions?.sandboxEnabled ? 'SANDBOX' : null,
      paymentOptions?.offlineEnabled ? 'OFFLINE' : null,
    ] as Array<'RAZORPAY' | 'SANDBOX' | 'OFFLINE' | null>
  ).filter((m): m is 'RAZORPAY' | 'SANDBOX' | 'OFFLINE' => Boolean(m));
  const [selectedProvider, setSelectedProvider] = useState<'RAZORPAY' | 'SANDBOX' | 'OFFLINE'>(
    availableMethods[0] ?? 'SANDBOX',
  );
  const activeProvider: 'RAZORPAY' | 'SANDBOX' | 'OFFLINE' | null =
    availableMethods.length === 0
      ? null
      : availableMethods.includes(selectedProvider)
        ? selectedProvider
        : availableMethods[0]!;

  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [duplicateHold, setDuplicateHold] = useState<PendingHoldSummary | null>(null);
  const [bookingResult, setBookingResult] = useState<{
    booking: PendingHoldSummary;
    qrPass?: { passCode: string; signature: string; status: string } | null;
  } | null>(null);

  const [nowMs, setNowMs] = useState(() => Date.now());
  const attemptKeyRef = useRef<{ signature: string; key: string } | null>(null);

  useEffect(() => {
    const syncToken = () => {
      const tokens = readWebCustomerTokens();
      setAccessToken(tokens?.accessToken ?? null);
    };
    const timer = window.setTimeout(syncToken, 0);
    window.addEventListener(CUSTOMER_AUTH_EVENT, syncToken);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener(CUSTOMER_AUTH_EVENT, syncToken);
    };
  }, []);

  const draftHydratedRef = useRef(false);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      try {
        const raw = window.sessionStorage.getItem(draftStorageKey);
        if (raw) {
          const draft = JSON.parse(raw) as {
            selectedExpId?: string;
            selectedSlotId?: string;
            guestCount?: number;
            guestNotes?: string;
          };
          if (draft.selectedExpId && experiences.some((e) => e.id === draft.selectedExpId)) {
            setSelectedExpId(draft.selectedExpId);
          }
          if (
            draft.selectedSlotId &&
            slots.some((s) => s.id === draft.selectedSlotId && isSlotBookable(s))
          ) {
            setSelectedSlotId(draft.selectedSlotId);
          }
          if (
            typeof draft.guestCount === 'number' &&
            Number.isFinite(draft.guestCount) &&
            draft.guestCount >= 1
          ) {
            setGuestCount(draft.guestCount);
          }
          if (typeof draft.guestNotes === 'string') {
            setGuestNotes(draft.guestNotes);
          }
        }
      } catch {
        // Ignore malformed draft data
      } finally {
        draftHydratedRef.current = true;
      }
    }, 0);
    return () => window.clearTimeout(timer);
  }, [draftStorageKey, experiences, slots]);

  useEffect(() => {
    if (!draftHydratedRef.current) return;
    try {
      window.sessionStorage.setItem(
        draftStorageKey,
        JSON.stringify({ selectedExpId, selectedSlotId, guestCount, guestNotes }),
      );
    } catch {
      // Ignore storage quota / privacy errors
    }
  }, [draftStorageKey, selectedExpId, selectedSlotId, guestCount, guestNotes]);

  const activeHoldExpiry =
    bookingResult?.booking.status === 'PENDING_PAYMENT'
      ? bookingResult.booking.expiresAt
      : duplicateHold?.expiresAt;

  useEffect(() => {
    if (!activeHoldExpiry) return;
    const interval = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(interval);
  }, [activeHoldExpiry]);

  if (experiences.length === 0) {
    return (
      <div className="rounded-2xl border border-[#ece3d0] bg-white p-6 shadow-[0_12px_36px_rgba(37,52,43,0.08)] space-y-3">
        <div className="flex items-start gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#eef3e8] text-[#244B35]">
            <CalendarClock className="h-5 w-5" />
          </span>
          <div className="space-y-1">
            <h2 className="text-lg font-bold text-[#222222]">Enquire directly</h2>
            <p className="text-xs leading-relaxed text-[#555555]">
              This farm has not opened online slot bookings yet. Use the Call or WhatsApp options
              under Direct Contact to coordinate with the farmer.
            </p>
          </div>
        </div>
      </div>
    );
  }

  const slotsForExperience = slots.filter(
    (s) => s.experienceId === selectedExpId && (s.status === 'OPEN' || s.status === 'FULL'),
  );
  const selectedSlot = slotsForExperience.find((s) => s.id === selectedSlotId) ?? null;
  const activeExperience = experiences.find((e) => e.id === selectedExpId) ?? experiences[0];
  const minGuests = activeExperience?.minGuests ?? 1;
  const maxGuests =
    selectedSlot && selectedSlot.remainingSeats > 0
      ? Math.max(minGuests, selectedSlot.remainingSeats)
      : (activeExperience?.maxGuests ?? 25);
  const effectiveGuestCount = Math.min(Math.max(guestCount, minGuests), maxGuests);

  const selectionSignature = `${farmId}:${selectedExpId}:${selectedSlotId}:${effectiveGuestCount}`;

  const unitPrice = activeExperience?.pricePerPersonPaise ?? 0;
  const subtotalPaise = unitPrice * effectiveGuestCount;
  const platformFeePaise = commercialTerms?.platformFeePaise ?? 0;
  const totalPayablePaise = subtotalPaise + platformFeePaise;
  const fullRefundHours = commercialTerms?.fullRefundNoticeHours ?? 24;

  function resolveIdempotencyKey(): string {
    if (
      attemptKeyRef.current &&
      attemptKeyRef.current.signature === selectionSignature
    ) {
      return attemptKeyRef.current.key;
    }
    const fresh = createAttemptUuid();
    attemptKeyRef.current = { signature: selectionSignature, key: fresh };
    return fresh;
  }

  async function handleCreateBooking(event: FormEvent) {
    event.preventDefault();
    if (
      !accessToken ||
      !selectedExpId ||
      !selectedSlotId ||
      !selectedSlot ||
      !isSlotBookable(selectedSlot) ||
      !activeProvider
    ) {
      return;
    }
    setErrorMsg(null);
    setDuplicateHold(null);
    setBusy(true);
    try {
      const idempotencyKey = resolveIdempotencyKey();
      const created = await customerApiRequest<{
        booking: PendingHoldSummary;
        qrPass?: { passCode: string; signature: string; status: string } | null;
        payment?: { provider: 'RAZORPAY' | 'SANDBOX' | 'OFFLINE'; status: string };
      }>('/customer/bookings', {
        method: 'POST',
        accessToken,
        body: {
          farmId,
          experienceId: selectedExpId,
          slotId: selectedSlotId,
          guestCount: effectiveGuestCount,
          idempotencyKey,
          provider: activeProvider,
          guestNotes: guestNotes.trim() || undefined,
        },
      });
      attemptKeyRef.current = null;
      const bookingWithPayment: PendingHoldSummary = {
        ...created.booking,
        payments: created.payment ? [created.payment] : created.booking.payments,
      };
      setBookingResult({ booking: bookingWithPayment, qrPass: created.qrPass ?? created.booking.qrPass ?? null });
      router.refresh();
    } catch (err) {
      const apiErr = err as CustomerApiError;
      if (apiErr.status === 401) {
        clearWebCustomerTokens();
        setAccessToken(null);
        setErrorMsg('Session expired. Please sign in again to complete your booking.');
      } else if (apiErr.code === 'DUPLICATE_PENDING_BOOKING' && apiErr.details?.existingBooking) {
        attemptKeyRef.current = null;
        setDuplicateHold(apiErr.details.existingBooking as PendingHoldSummary);
        setErrorMsg(apiErr.message);
      } else {
        // Keep idempotency key only for transient server/network failures (5xx or undefined status)
        if (apiErr.status && apiErr.status >= 400 && apiErr.status < 500) {
          attemptKeyRef.current = null;
        }
        if (apiErr.code === 'FARM_DATE_ALREADY_BOOKED') {
          router.refresh();
        }
        setErrorMsg(apiErr.message || 'Unable to create booking');
      }
    } finally {
      setBusy(false);
    }
  }

  async function confirmPaymentForBooking(
    targetBookingId: string,
    provider?: 'RAZORPAY' | 'SANDBOX' | 'OFFLINE',
  ) {
    if (!accessToken) return;
    const method = provider ?? activeProvider ?? 'SANDBOX';
    if (method === 'OFFLINE') {
      setErrorMsg(
        'Offline settlement is pending authorized finance verification. Your booking is not marked paid yet.',
      );
      return;
    }

    setErrorMsg(null);
    setBusy(true);
    try {
      const res =
        method === 'RAZORPAY'
          ? await openRazorpayCheckoutAndVerify({
              accessToken,
              bookingId: targetBookingId,
              farmName,
            })
          : await customerApiRequest<{
              booking: PendingHoldSummary;
              qrPass: { passCode: string; signature: string; status: string } | null;
            }>(`/customer/bookings/${targetBookingId}/pay-sandbox`, {
              method: 'POST',
              accessToken,
              body: { outcome: 'CAPTURED' },
            });
      setDuplicateHold(null);
      setBookingResult(res);
      router.refresh();
    } catch (err) {
      const apiErr = err as CustomerApiError;
      setErrorMsg(apiErr.message || 'Payment confirmation failed');
      if (apiErr.code === 'BOOKING_HOLD_EXPIRED') {
        setDuplicateHold(null);
        router.refresh();
      }
    } finally {
      setBusy(false);
    }
  }

  const bookingHoldCountdown = formatRemainingTime(bookingResult?.booking.expiresAt, nowMs);
  const bookingHoldExpired = bookingHoldCountdown === '00:00';
  const duplicateCountdown = formatRemainingTime(duplicateHold?.expiresAt, nowMs);

  return (
    <div className="rounded-2xl border border-[#ece3d0] bg-white p-6 shadow-[0_12px_36px_rgba(37,52,43,0.1)] space-y-5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <p className="text-xl font-bold text-[#222222] tabular-nums">
            {formatInr(unitPrice)}
            <span className="ml-1 text-xs font-normal text-[#717171]">/ guest</span>
          </p>
        </div>
        <Link
          href={`/${locale}/bookings`}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#244B35] hover:underline"
        >
          <TicketCheck className="h-3.5 w-3.5" />
          <span>{t.web.myBookings}</span>
        </Link>
      </div>

      <p className="rounded-xl border border-[#518a36]/20 bg-[#eef3e8]/65 px-3 py-2 text-[11px] leading-relaxed text-[#244B35]">
        {hub.exclusiveFarmNotice}
      </p>

      <ol
        aria-label="Booking steps"
        className="grid grid-cols-3 gap-1.5 rounded-xl bg-[#faf5ea] p-1.5 text-[10px] font-semibold"
      >
        <li className="rounded-lg bg-white px-2 py-1 text-center text-[#244B35] shadow-2xs">
          1. Select visit
        </li>
        <li
          className={`rounded-lg px-2 py-1 text-center ${
            accessToken || showAuthStep
              ? 'bg-white text-[#244B35] shadow-2xs'
              : 'text-[#717171]'
          }`}
        >
          2. {accessToken ? 'Signed in' : 'Sign in'}
        </li>
        <li
          className={`rounded-lg px-2 py-1 text-center ${
            bookingResult ? 'bg-white text-[#244B35] shadow-2xs' : 'text-[#717171]'
          }`}
        >
          3. Confirm &amp; pay
        </li>
      </ol>

      {errorMsg && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-xl border border-red-300 bg-red-50 px-3.5 py-2.5 text-xs text-red-900"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-700" />
          <span>{errorMsg}</span>
        </div>
      )}

      {duplicateHold && !bookingResult && (
        <div className="rounded-2xl border border-[#e0740f]/40 bg-[#faf5ea] p-4 space-y-3 text-xs text-[#4b2e13]">
          <div className="flex items-center justify-between gap-2">
            <span className="font-bold">
              Active Hold: {duplicateHold.bookingCode} · {formatInr(duplicateHold.totalPayablePaise)}
            </span>
            {duplicateCountdown && (
              <span className="inline-flex items-center gap-1 rounded-full bg-white px-2.5 py-0.5 font-semibold text-[#b45309] tabular-nums">
                <Clock className="h-3 w-3" />
                {duplicateCountdown === '00:00' ? 'Expired' : duplicateCountdown}
              </span>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {duplicateHold.payments?.[0]?.provider === 'OFFLINE' ? (
              <p className="w-full rounded-lg bg-white px-3 py-2 text-[11px] font-semibold text-[#79543B]">
                Pay on Arrival reservation is active with payment due at the farm. Manage or cancel it under My Bookings.
              </p>
            ) : (
              <button
                type="button"
                disabled={busy || duplicateCountdown === '00:00'}
                onClick={() =>
                  void confirmPaymentForBooking(
                    duplicateHold.id,
                    duplicateHold.payments?.[0]?.provider,
                  )
                }
                className="inline-flex min-h-[38px] flex-1 items-center justify-center gap-1.5 rounded-full bg-[#244B35] px-4 text-xs font-semibold text-white hover:bg-[#1b3827] disabled:opacity-50"
              >
                <ShieldCheck className="h-3.5 w-3.5 text-[#D7A85B]" />
                <span>
                  {duplicateHold.payments?.[0]?.provider === 'RAZORPAY'
                    ? 'Resume Razorpay Checkout'
                    : hub.resumePaymentCta}
                </span>
              </button>
            )}
            <Link
              href={`/${locale}/bookings`}
              className="inline-flex min-h-[38px] items-center justify-center rounded-full border border-[#dfd8c8] bg-white px-3.5 text-xs font-semibold text-[#222222] hover:bg-[#f5f1e7]"
            >
              Manage
            </Link>
          </div>
        </div>
      )}

      {bookingResult && (
        <div className="rounded-2xl border border-[#518a36]/30 bg-[#eef3e8] p-4 space-y-3 text-sm text-[#222222]">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 font-bold text-[#244B35]">
              <CheckCircle2 className="h-4 w-4 text-[#518a36]" />
              <span className="text-xs tabular-nums">
                {bookingResult.booking.bookingCode} ·{' '}
                {formatInr(bookingResult.booking.totalPayablePaise)}
              </span>
            </div>
            <Badge variant={bookingResult.booking.status === 'CONFIRMED' ? 'forest' : 'gold'}>
              {bookingResult.booking.status === 'CONFIRMED'
                ? 'Confirmed'
                : bookingResult.booking.status === 'ARRIVAL_RESERVED'
                  ? 'Reserved · Pay at Farm'
                : bookingResult.booking.status === 'PENDING_PAYMENT'
                  ? bookingHoldExpired
                    ? 'Expired'
                    : 'Awaiting Payment'
                  : bookingResult.booking.status}
            </Badge>
          </div>

          {bookingResult.booking.status === 'ARRIVAL_RESERVED' && (
            <p className="rounded-lg border border-[#e0740f]/30 bg-white px-3 py-2 text-xs font-semibold text-[#79543B]">
              Reservation confirmed. Payment of {formatInr(bookingResult.booking.totalPayablePaise)} is due at the farm by cash or Farm UPI.
            </p>
          )}

          {bookingResult.booking.status === 'PENDING_PAYMENT' && (
            <>
              {bookingHoldCountdown && (
                <p className="flex items-center gap-1.5 text-xs font-semibold text-[#79543B] tabular-nums">
                  <Clock className="h-3.5 w-3.5 text-[#e0740f]" />
                  <span>
                    {bookingHoldExpired
                      ? 'Your 15-minute reservation hold has expired.'
                      : `Hold reserved for ${bookingHoldCountdown}`}
                  </span>
                </p>
              )}
              {bookingResult.booking.payments?.[0]?.provider === 'OFFLINE' ? (
                <p className="rounded-lg border border-[#e0740f]/30 bg-white px-3 py-2 text-xs font-semibold text-[#79543B]">
                  Pending Verification — Not Paid yet. QR gate pass will be issued only after authorized offline receipt confirmation.
                </p>
              ) : (
                <button
                  type="button"
                  disabled={busy || bookingHoldExpired}
                  onClick={() =>
                    void confirmPaymentForBooking(
                      bookingResult.booking.id,
                      bookingResult.booking.payments?.[0]?.provider,
                    )
                  }
                  className="inline-flex min-h-[42px] w-full items-center justify-center gap-2 rounded-full bg-[#244B35] px-4 text-xs font-semibold text-white hover:bg-[#1b3827] disabled:opacity-50"
                >
                  <ShieldCheck className="h-4 w-4 text-[#D7A85B]" />
                  <span>
                    {bookingResult.booking.payments?.[0]?.provider === 'RAZORPAY'
                      ? 'Pay with Razorpay'
                      : 'Complete Sandbox Test Payment'}
                  </span>
                </button>
              )}
            </>
          )}

          {bookingResult.qrPass && (
            <QrPassCard
              locale={locale}
              compact
              passCode={bookingResult.qrPass.passCode}
              signature={bookingResult.qrPass.signature}
              statusLabel={bookingResult.booking.status === 'ARRIVAL_RESERVED' ? 'Reservation Pass' : 'Active Pass'}
              bookingCode={bookingResult.booking.bookingCode}
              farmName={farmName}
              totalPayablePaise={bookingResult.booking.totalPayablePaise}
              paymentLabel={bookingResult.booking.status === 'ARRIVAL_RESERVED' ? 'Due at farm' : 'Paid'}
            />
          )}
        </div>
      )}

      {/* Grouped Hairline Selector Box */}
      <div className="overflow-hidden rounded-xl border border-[#b0b0b0]">
        <div className="border-b border-[#b0b0b0] px-3.5 py-2.5">
          <label
            htmlFor="booking-experience"
            className="block text-[10px] font-bold tracking-wider text-[#222222] uppercase"
          >
            EXPERIENCE
          </label>
          <select
            id="booking-experience"
            value={selectedExpId}
            onChange={(e) => {
              const nextExp = e.target.value;
              setSelectedExpId(nextExp);
              const firstOpen = slots.find(
                (s) => s.experienceId === nextExp && isSlotBookable(s),
              );
              setSelectedSlotId(firstOpen?.id ?? '');
              setErrorMsg(null);
            }}
            className="mt-0.5 w-full bg-transparent text-xs font-medium text-[#222222] focus:outline-none"
          >
            {experiences.map((exp) => {
              const categoryLabel = (exp.category ?? 'FARM_VISIT').replaceAll('_', ' ').toLowerCase();
              return (
                <option key={exp.id} value={exp.id}>
                  {pickBilingualText({ en: exp.titleEn, ta: exp.titleTa }, locale)} (
                  {exp.durationMinutes} min · {categoryLabel})
                </option>
              );
            })}
          </select>
        </div>

        <div className="border-b border-[#b0b0b0] px-3.5 py-2.5 space-y-2">
          <span className="block text-[10px] font-bold tracking-wider text-[#222222] uppercase">
            VISIT DATES
          </span>
          {slotsForExperience.length === 0 ? (
            <p className="text-xs text-[#717171]">No upcoming visit dates available.</p>
          ) : (
            <div className="space-y-1.5">
              {slotsForExperience.map((slot) => {
                const bookable = isSlotBookable(slot);
                const selected = bookable && slot.id === selectedSlotId;
                const lockedByDate = Boolean(slot.bookedOnDate);
                const completedByDate = Boolean(slot.completedOnDate);

                const disabledReason = completedByDate
                  ? 'visit completed'
                  : lockedByDate
                    ? 'already booked for another group on this date'
                    : slot.status === 'FULL' || slot.remainingSeats <= 0
                      ? 'slot is full'
                      : null;

                return (
                  <button
                    key={slot.id}
                    type="button"
                    disabled={!bookable}
                    aria-label={
                      disabledReason
                        ? `${slot.slotDate.slice(0, 10)} ${slot.startTime} to ${slot.endTime}, unavailable: ${disabledReason}`
                        : `${slot.slotDate.slice(0, 10)} ${slot.startTime} to ${slot.endTime}, available, ${slot.remainingSeats} max guests`
                    }
                    title={disabledReason ? `Unavailable: ${disabledReason}` : undefined}
                    onClick={() => {
                      if (!bookable) return;
                      setSelectedSlotId(slot.id);
                      setErrorMsg(null);
                    }}
                    className={`flex min-h-[40px] w-full items-center justify-between gap-2 rounded-lg border px-2.5 text-left text-xs transition-[background-color,border-color,color,transform] duration-150 ease-[var(--ease-out)] ${
                      !bookable
                        ? 'cursor-not-allowed border-[#e5e5e5] bg-[#f7f7f7] text-[#666666] active:scale-100'
                        : selected
                          ? 'border-[#244B35] bg-[#eef3e8] font-semibold text-[#244B35] active:scale-[0.98]'
                          : 'border-[#ece3d0] bg-white text-[#222222] hover:bg-[#faf5ea] active:scale-[0.98]'
                    }`}
                  >
                    <span className="tabular-nums">
                      {slot.slotDate.slice(0, 10)} · {slot.startTime}–{slot.endTime}
                    </span>
                    {completedByDate ? (
                      <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[#eeeeee] px-2 py-0.5 text-[10px] font-semibold text-[#555555]">
                        <CheckCircle2 className="h-2.5 w-2.5" />
                        <span>Visit completed</span>
                      </span>
                    ) : lockedByDate ? (
                      <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[#f5e7d6] px-2 py-0.5 text-[10px] font-semibold text-[#7c3f00]">
                        <Lock className="h-2.5 w-2.5" />
                        <span>{hub.bookedOnDateLabel}</span>
                      </span>
                    ) : slot.status === 'FULL' || slot.remainingSeats <= 0 ? (
                      <span className="rounded-full bg-[#eeeeee] px-2 py-0.5 text-[10px] font-semibold text-[#666666]">
                        Full
                      </span>
                    ) : (
                      <span className="rounded-full bg-white px-2 py-0.5 text-[10px] font-bold text-[#244B35] tabular-nums shadow-2xs">
                        Available ({slot.remainingSeats} max guests)
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <div className="flex items-center justify-between px-3.5 py-2.5">
          <div>
            <span className="block text-[10px] font-bold tracking-wider text-[#222222] uppercase">
              GUESTS
            </span>
            <span className="text-xs text-[#555555] tabular-nums">
              <Users className="mr-1 inline h-3 w-3 text-[#518a36]" />
              {effectiveGuestCount} guest{effectiveGuestCount === 1 ? '' : 's'} ({minGuests}–{maxGuests})
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              aria-label="Decrease guests"
              onClick={() => setGuestCount(Math.max(minGuests, effectiveGuestCount - 1))}
              className="flex h-8 w-8 items-center justify-center rounded-full border border-[#d4cdc0] bg-white text-[#222222] transition-[background-color,transform] duration-150 ease-[var(--ease-out)] hover:bg-[#faf5ea] active:scale-[0.95]"
            >
              <Minus className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              aria-label="Increase guests"
              onClick={() => setGuestCount(Math.min(maxGuests, effectiveGuestCount + 1))}
              className="flex h-8 w-8 items-center justify-center rounded-full border border-[#d4cdc0] bg-white text-[#222222] transition-[background-color,transform] duration-150 ease-[var(--ease-out)] hover:bg-[#faf5ea] active:scale-[0.95]"
            >
              <Plus className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Itemized Price & Cancellation Summary */}
      <div className="rounded-xl border border-[#ece3d0] bg-[#fcfbf8] p-3.5 text-xs space-y-1.5">
        <div className="flex justify-between text-[#555555] tabular-nums">
          <span>
            {formatInr(unitPrice)} × {effectiveGuestCount} guest{effectiveGuestCount === 1 ? '' : 's'}
          </span>
          <span>{formatInr(subtotalPaise)}</span>
        </div>
        <div className="flex justify-between text-[#555555] tabular-nums">
          <span>Platform service fee</span>
          <span>{formatInr(platformFeePaise)}</span>
        </div>
        <div className="flex justify-between border-t border-[#ece3d0] pt-1.5 font-bold text-[#222222] tabular-nums">
          <span>Total payable</span>
          <span>{formatInr(totalPayablePaise)}</span>
        </div>
        <p className="pt-1 text-[11px] text-[#717171]">
          Free cancellation for full refund up to {fullRefundHours}h before visit.{' '}
          {hub.holdExpiryNotice}
        </p>
      </div>

      {!accessToken ? (
        <div className="space-y-3">
          {!showAuthStep ? (
            <button
              type="button"
              disabled={!selectedSlot || !isSlotBookable(selectedSlot)}
              onClick={() => {
                setErrorMsg(null);
                setShowAuthStep(true);
              }}
              className="inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-full bg-[#e0740f] px-6 text-sm font-semibold text-white shadow-sm transition-[background-color,transform] duration-150 ease-[var(--ease-out)] hover:bg-[#c8640a] active:scale-[0.97] disabled:opacity-50 disabled:active:scale-100"
            >
              <span className="tabular-nums">
                Continue to Reserve ({formatInr(totalPayablePaise)})
              </span>
              <ArrowRight className="h-4 w-4" />
            </button>
          ) : (
            <div className="auth-reveal rounded-2xl border border-[#ece3d0] bg-[#faf5ea] p-4 space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div className="space-y-0.5">
                  <p className="text-xs font-bold text-[#4b2e13]">
                    Sign in or create a free account to reserve
                  </p>
                  <p className="text-[11px] text-[#555555] tabular-nums">
                    Your selection ({selectedSlot ? `${selectedSlot.slotDate.slice(0, 10)}, ` : ''}
                    {effectiveGuestCount} guest{effectiveGuestCount === 1 ? '' : 's'},{' '}
                    {formatInr(totalPayablePaise)}) is saved automatically.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowAuthStep(false)}
                  className="shrink-0 text-[11px] font-semibold text-[#717171] transition-[color,transform] duration-150 ease-[var(--ease-out)] hover:text-[#222222] active:scale-[0.97]"
                >
                  Change
                </button>
              </div>
              <CustomerAuthForm
                locale={locale}
                initialMode="login"
                compact
                onSuccess={(tokens) => {
                  setAccessToken(tokens.accessToken);
                  setShowAuthStep(false);
                  setErrorMsg(null);
                }}
              />
            </div>
          )}
        </div>
      ) : (
        <form onSubmit={handleCreateBooking} className="space-y-3">
          {availableMethods.length > 1 && (
            <div className="space-y-1.5 rounded-xl border border-[#ece3d0] bg-[#fcfbf8] p-3 text-xs">
              <span className="block text-[10px] font-bold tracking-wider text-[#222222] uppercase">
                Payment Method
              </span>
              <div className="flex flex-wrap gap-2">
                {availableMethods.map((method) => (
                  <button
                    key={method}
                    type="button"
                    onClick={() => setSelectedProvider(method)}
                    className={`rounded-full border px-3 py-1 text-[11px] font-semibold transition-[background-color,border-color,color,transform] duration-150 ease-[var(--ease-out)] active:scale-[0.97] ${
                      activeProvider === method
                        ? 'border-[#244B35] bg-[#244B35] text-white'
                        : 'border-[#dfd8c8] bg-white text-[#222222] hover:bg-[#faf5ea]'
                    }`}
                  >
                    {method === 'RAZORPAY'
                      ? 'Razorpay Checkout'
                      : method === 'SANDBOX'
                        ? 'Sandbox (Test Only)'
                      : 'Pay on Arrival'}
                  </button>
                ))}
              </div>
              {activeProvider === 'OFFLINE' && (
                <p className="text-[11px] text-[#79543B]">
                  Reserve your date now and pay the farm by cash or Farm UPI on arrival.
                </p>
              )}
            </div>
          )}

          {availableMethods.length === 0 && (
            <p
              role="note"
              className="rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900"
            >
              Online booking checkout is currently unavailable. Please contact the farm directly.
            </p>
          )}

          <input
            type="text"
            value={guestNotes}
            onChange={(e) => setGuestNotes(e.target.value)}
            placeholder="Arrival notes or preferences (optional)"
            className="h-11 w-full rounded-xl border border-[#dcd4c3] bg-white px-3.5 text-xs text-[#222222] placeholder:text-[#717171] focus:border-[#244B35] focus:outline-none"
          />

          <button
            type="submit"
            disabled={busy || !selectedSlot || !isSlotBookable(selectedSlot) || !activeProvider}
            className="inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-full bg-[#e0740f] px-6 text-sm font-semibold text-white shadow-sm transition-[background-color,transform] duration-150 ease-[var(--ease-out)] hover:bg-[#c8640a] active:scale-[0.97] disabled:opacity-50 disabled:active:scale-100"
          >
            <span className="tabular-nums">
              {activeProvider === 'OFFLINE'
                ? `Reserve & Pay at Farm (${formatInr(totalPayablePaise)})`
                : `Reserve & Pay (${formatInr(totalPayablePaise)})`}
            </span>
            <ArrowRight className="h-4 w-4" />
          </button>
        </form>
      )}
    </div>
  );
}
