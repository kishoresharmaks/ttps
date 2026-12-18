'use client';

import { Badge, Button, Input, LayerCard } from '@cloudflare/kumo';
import { CalendarCheckIcon, EyeIcon, QrCodeIcon } from '@phosphor-icons/react';
import {
  BOOKING_STATUSES,
  CursorPaginationMeta,
  SupportedLocale,
  pickBilingualText,
  todayInIndia,
} from '@ttps/shared';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { BookingDetailModal } from '../../../components/BookingDetailModal';
import {
  CursorNavState,
  CursorPaginationBar,
  buildCursorQueryParams,
  resetCursorNav,
} from '../../../components/CursorPaginationBar';
import { FarmerShell } from '../../../components/FarmerShell';
import {
  BookingStatusBadge,
  ConsoleAlert,
  ConsoleEmpty,
  ConsoleLinkButton,
  ConsoleLoading,
  ConsolePageHeader,
  ConsoleSection,
} from '../../../components/KumoConsolePrimitives';
import { formatBookingStatusLabel, formatQrPassStatusLabel } from '../../../lib/ops-labels';
import { ApiErrorPayload, portalApiRequest } from '../../../lib/portal-api';

interface FarmerFarmOption {
  id: string;
  name: string;
  nameTa: string | null;
}

interface OwnerBookingRow {
  id: string;
  bookingCode: string;
  status: string;
  guestCount: number;
  farmerNetPaise: number;
  totalPayablePaise: number;
  customer: { id: string; fullName: string | null };
  farm: { id: string; name: string; nameTa: string | null };
  experience: { id: string; titleEn: string; titleTa: string | null };
  slot: { slotDate: string; startTime: string; endTime: string };
  qrPass: { passCode: string; status: string } | null;
  payments?: Array<{ provider: string; status: string; amountPaise: number }>;
}

function FarmerAllBookingsInner({
  locale,
  accessToken,
}: {
  locale: SupportedLocale;
  accessToken: string | null;
}) {
  const todayIso = todayInIndia();
  const [farms, setFarms] = useState<FarmerFarmOption[]>([]);
  const [bookings, setBookings] = useState<OwnerBookingRow[]>([]);
  const [pagination, setPagination] = useState<CursorPaginationMeta | null>(null);
  const [nav, setNav] = useState<CursorNavState>(() => resetCursorNav(20));

  const [farmFilter, setFarmFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [search, setSearch] = useState('');
  const [datePreset, setDatePreset] = useState<'all' | 'today' | 'upcoming' | 'custom'>(() => {
    if (typeof window === 'undefined') return 'all';
    const p = new URLSearchParams(window.location.search).get('preset');
    return p === 'today' || p === 'upcoming' ? p : 'all';
  });
  const [fromDate, setFromDate] = useState(() => {
    if (typeof window === 'undefined') return '';
    const p = new URLSearchParams(window.location.search).get('preset');
    return p === 'today' || p === 'upcoming' ? todayInIndia() : '';
  });
  const [toDate, setToDate] = useState(() => {
    if (typeof window === 'undefined') return '';
    const p = new URLSearchParams(window.location.search).get('preset');
    return p === 'today' ? todayInIndia() : '';
  });
  const [hostCancelReason, setHostCancelReason] = useState('');
  const [selectedBookingId, setSelectedBookingId] = useState<string | null>(null);

  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [reloadTick, setReloadTick] = useState(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  function applyDatePreset(preset: 'all' | 'today' | 'upcoming') {
    setDatePreset(preset);
    if (preset === 'all') {
      setFromDate('');
      setToDate('');
    } else if (preset === 'today') {
      setFromDate(todayIso);
      setToDate(todayIso);
    } else {
      setFromDate(todayIso);
      setToDate('');
    }
    setNav((prev) => resetCursorNav(prev.limit));
  }

  useEffect(() => {
    if (!accessToken) return;
    let active = true;
    portalApiRequest<FarmerFarmOption[]>('/farmer/farms', { accessToken })
      .then((rows) => {
        if (active) setFarms(rows);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [accessToken]);

  useEffect(() => {
    if (!accessToken) return;
    let active = true;
    const validRange = !fromDate || !toDate || toDate >= fromDate;
    if (!validRange) {
      Promise.resolve().then(() => {
        if (active) setErrorMsg('End date must be on or after start date.');
      });
      return () => {
        active = false;
      };
    }

    const params = buildCursorQueryParams(nav, {
      farmId: farmFilter,
      status: statusFilter,
      search,
      fromDate,
      toDate,
    });
    Promise.resolve()
      .then(() => {
        if (active) {
          setErrorMsg(null);
          setLoading(true);
        }
        return portalApiRequest<{ items: OwnerBookingRow[]; pagination: CursorPaginationMeta }>(
          `/owner/bookings?${params.toString()}`,
          { accessToken }
        );
      })
      .then((res) => {
        if (!active) return;
        setBookings(res.items);
        setPagination(res.pagination);
      })
      .catch((err) => {
        if (active) setErrorMsg((err as ApiErrorPayload).message || 'Unable to load bookings');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [accessToken, farmFilter, statusFilter, search, fromDate, toDate, nav, reloadTick]);

  async function handleCancelBooking(booking: OwnerBookingRow) {
    if (!accessToken) return;
    const reason = hostCancelReason.trim();
    if (reason.length < 3) {
      setErrorMsg('Enter a cancellation reason (at least 3 characters) before cancelling.');
      return;
    }
    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      await portalApiRequest(`/owner/bookings/${booking.id}/cancel`, {
        method: 'POST',
        accessToken,
        body: { reason },
      });
      setHostCancelReason('');
      setStatusMsg(
        booking.status === 'CONFIRMED'
          ? 'Booking cancelled and refund queued.'
          : 'Reservation cancelled and farm date reopened.'
      );
      setReloadTick((n) => n + 1);
    } catch (err) {
      setErrorMsg((err as ApiErrorPayload).message || 'Unable to cancel booking');
    } finally {
      setBusy(false);
    }
  }

  if (!accessToken) return <ConsoleLoading label="Loading bookings..." />;

  return (
    <div className="space-y-5">
      <ConsolePageHeader
        eyebrow="Guest Visits"
        title="All Farm Bookings"
        subtitle="Track upcoming and past guest reservations across your farms, view full details, or verify gate check-in."
        icon={<CalendarCheckIcon size={20} weight="duotone" />}
        actions={
          <div className="flex flex-wrap gap-2">
            <ConsoleLinkButton href="/farmer/slots" variant="secondary">
              <span>Packages &amp; Slots</span>
            </ConsoleLinkButton>
            <ConsoleLinkButton href="/farmer/qr" variant="primary">
              <QrCodeIcon size={14} weight="duotone" />
              <span>QR Check-In Scanner</span>
            </ConsoleLinkButton>
          </div>
        }
      />

      {errorMsg && <ConsoleAlert variant="error" description={errorMsg} />}
      {statusMsg && <ConsoleAlert variant="success" description={statusMsg} />}

      <ConsoleSection
        title={`Bookings (${pagination?.total ?? bookings.length})`}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Filter by farm"
              value={farmFilter}
              onChange={(e) => {
                setFarmFilter(e.target.value);
                setNav((prev) => resetCursorNav(prev.limit));
              }}
              className="rounded-lg border border-kumo-fill bg-kumo-base px-2.5 py-1.5 text-xs text-kumo-default"
            >
              <option value="">All My Farms</option>
              {farms.map((f) => (
                <option key={f.id} value={f.id}>
                  {pickBilingualText({ en: f.name, ta: f.nameTa }, locale)}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter by booking stage"
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value);
                setNav((prev) => resetCursorNav(prev.limit));
              }}
              className="rounded-lg border border-kumo-fill bg-kumo-base px-2.5 py-1.5 text-xs text-kumo-default"
            >
              <option value="">All Stages</option>
              {BOOKING_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {formatBookingStatusLabel(s)}
                </option>
              ))}
            </select>

            <Input
              size="sm"
              type="text"
              placeholder="Search code, guest, or farm..."
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setNav((prev) => resetCursorNav(prev.limit));
              }}
            />
          </div>
        }
      >
        <div className="mb-3 flex flex-wrap items-end justify-between gap-3 rounded-xl border border-kumo-fill bg-kumo-elevated px-3.5 py-2.5 text-xs">
          <div className="flex flex-wrap items-center gap-1.5">
            <Button
              type="button"
              size="xs"
              variant={datePreset === 'all' ? 'primary' : 'secondary'}
              onClick={() => applyDatePreset('all')}
            >
              All Dates
            </Button>
            <Button
              type="button"
              size="xs"
              variant={datePreset === 'today' ? 'primary' : 'secondary'}
              onClick={() => applyDatePreset('today')}
            >
              Today
            </Button>
            <Button
              type="button"
              size="xs"
              variant={datePreset === 'upcoming' ? 'primary' : 'secondary'}
              onClick={() => applyDatePreset('upcoming')}
            >
              Upcoming
            </Button>
          </div>

          <div className="flex flex-wrap items-end gap-2">
            <div>
              <label htmlFor="farmer-bookings-from" className="mb-1 block text-[11px] font-medium text-kumo-subtle">
                Visit From
              </label>
              <input
                id="farmer-bookings-from"
                type="date"
                value={fromDate}
                onChange={(e) => {
                  setDatePreset('custom');
                  setFromDate(e.target.value);
                  setNav((prev) => resetCursorNav(prev.limit));
                }}
                className="rounded-lg border border-kumo-fill bg-kumo-base px-2.5 py-1 text-xs text-kumo-default"
              />
            </div>
            <div>
              <label htmlFor="farmer-bookings-to" className="mb-1 block text-[11px] font-medium text-kumo-subtle">
                Visit To
              </label>
              <input
                id="farmer-bookings-to"
                type="date"
                value={toDate}
                onChange={(e) => {
                  setDatePreset('custom');
                  setToDate(e.target.value);
                  setNav((prev) => resetCursorNav(prev.limit));
                }}
                className="rounded-lg border border-kumo-fill bg-kumo-base px-2.5 py-1 text-xs text-kumo-default"
              />
            </div>
            {(fromDate || toDate) && (
              <Button type="button" size="xs" variant="outline" onClick={() => applyDatePreset('all')}>
                Clear Dates
              </Button>
            )}
          </div>
        </div>
        {bookings.length > 0 && (
          <div className="mb-3">
            <Input
              label="Host Cancellation Reason (only needed if cancelling)"
              type="text"
              placeholder="Enter reason before clicking Cancel on a booking..."
              value={hostCancelReason}
              onChange={(e) => setHostCancelReason(e.target.value)}
            />
          </div>
        )}

        {loading && <ConsoleLoading label="Loading bookings..." />}

        {!loading && bookings.length === 0 ? (
          <ConsoleEmpty
            icon={<CalendarCheckIcon size={28} className="text-kumo-subtle" />}
            title="No Matching Bookings"
            description="Open availability slots under Packages & Slots so visitors can book dates on your published farms."
            action={
              <ConsoleLinkButton href="/farmer/slots" variant="primary">
                Manage Packages &amp; Slots
              </ConsoleLinkButton>
            }
          />
        ) : (
          <div className="space-y-2.5 text-xs">
            {bookings.map((b) => {
              const latestPay = b.payments?.[0];
              const arrivalDue = b.status === 'ARRIVAL_RESERVED';
              const isClosedBooking =
                b.status === 'CANCELLED' || b.status === 'EXPIRED' || b.status === 'FAILED';
              const isPaidActive = !arrivalDue && !isClosedBooking && latestPay?.status === 'CAPTURED';
              const isRefunded = latestPay?.status === 'REFUNDED' || latestPay?.status === 'PARTIAL_REFUNDED';
              return (
                <LayerCard key={b.id} className="p-0">
                  <div className="flex flex-wrap items-center justify-between gap-3 p-3.5">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2 font-semibold text-kumo-strong tabular-nums">
                        <span className="font-mono">{b.bookingCode}</span>
                        <BookingStatusBadge status={b.status} />
                        {arrivalDue && <Badge variant="orange">Pay at Gate Due</Badge>}
                        {isPaidActive && <Badge variant="green">Paid</Badge>}
                        {isRefunded && <Badge variant="neutral">Refunded</Badge>}
                        <span>
                          · {b.customer.fullName || 'Guest'} ({b.guestCount} guest
                          {b.guestCount === 1 ? '' : 's'})
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-2 text-kumo-subtle">
                        <Link
                          href={`/farmer/farms/${b.farm.id}/bookings`}
                          className="font-medium text-kumo-strong hover:underline"
                        >
                          {pickBilingualText({ en: b.farm.name, ta: b.farm.nameTa }, locale)}
                        </Link>
                        <span>·</span>
                        <span>
                          {pickBilingualText(
                            { en: b.experience.titleEn, ta: b.experience.titleTa },
                            locale
                          )}
                        </span>
                        <span>·</span>
                        <span className="font-mono">
                          {b.slot.slotDate.slice(0, 10)} {b.slot.startTime}–{b.slot.endTime}
                        </span>
                        <span>·</span>
                        <span className="font-medium tabular-nums text-kumo-default">
                          Net ₹{(b.farmerNetPaise / 100).toFixed(2)}
                        </span>
                        {b.qrPass && (
                          <>
                            <span>·</span>
                            <span>Pass: {formatQrPassStatusLabel(b.qrPass.status)}</span>
                          </>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      <Button
                        type="button"
                        size="xs"
                        variant="secondary"
                        aria-label={`View booking ${b.bookingCode}`}
                        icon={<EyeIcon size={14} />}
                        onClick={() => setSelectedBookingId(b.id)}
                      >
                        View
                      </Button>
                      {(b.status === 'PENDING_PAYMENT' ||
                        b.status === 'ARRIVAL_RESERVED' ||
                        b.status === 'CONFIRMED') && (
                        <Button
                          type="button"
                          size="xs"
                          variant="destructive"
                          disabled={busy}
                          onClick={() => void handleCancelBooking(b)}
                        >
                          Cancel
                        </Button>
                      )}
                    </div>
                  </div>
                </LayerCard>
              );
            })}
          </div>
        )}

        <CursorPaginationBar
          itemCount={bookings.length}
          pagination={pagination}
          nav={nav}
          loading={loading}
          itemLabel="bookings"
          onChange={setNav}
        />
      </ConsoleSection>

      <BookingDetailModal
        bookingId={selectedBookingId}
        accessToken={accessToken}
        locale={locale}
        roleMode="owner"
        onClose={() => setSelectedBookingId(null)}
        onStatusChanged={() => setReloadTick((n) => n + 1)}
      />
    </div>
  );
}

export default function FarmerBookingsIndexPage() {
  return (
    <FarmerShell>
      {({ locale, accessToken }) => (
        <FarmerAllBookingsInner locale={locale} accessToken={accessToken} />
      )}
    </FarmerShell>
  );
}
