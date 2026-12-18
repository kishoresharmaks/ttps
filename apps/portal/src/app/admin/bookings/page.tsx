'use client';

import { Button, Input, LayerCard, Table } from '@cloudflare/kumo';
import { CalendarCheckIcon, EyeIcon } from '@phosphor-icons/react';
import {
  BOOKING_STATUSES,
  CursorPaginationMeta,
  SupportedLocale,
  getTranslations,
  pickBilingualText,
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
import {
  BookingStatusBadge,
  ConsoleAlert,
  ConsoleLinkButton,
  ConsoleLoading,
  ConsolePageHeader,
  ConsoleSection,
} from '../../../components/KumoConsolePrimitives';
import { OpsActorProfile, OpsShell } from '../../../components/OpsShell';
import { formatBookingStatusLabel, formatQrPassStatusLabel } from '../../../lib/ops-labels';
import { ApiErrorPayload, portalApiRequest } from '../../../lib/portal-api';

interface AdminBookingItem {
  id: string;
  bookingCode: string;
  status: string;
  guestCount: number;
  totalPayablePaise: number;
  createdAt: string;
  customer: { id: string; fullName: string | null; email: string | null; phone: string | null };
  farm: { id: string; name: string; nameTa: string | null; slug: string };
  experience: { id: string; titleEn: string; titleTa: string | null };
  slot: { id: string; slotDate: string; startTime: string; endTime: string };
  qrPass: { id: string; passCode: string; status: string } | null;
}

function AdminBookingsInner({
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
  const [bookings, setBookings] = useState<AdminBookingItem[]>([]);
  const [bookingsPagination, setBookingsPagination] = useState<CursorPaginationMeta | null>(null);
  const [bookingsNav, setBookingsNav] = useState<CursorNavState>(() => resetCursorNav(25));
  const [selectedBookingId, setSelectedBookingId] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState('');
  const [search, setSearch] = useState('');
  const [reason, setReason] = useState('');
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [reloadTick, setReloadTick] = useState(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!accessToken || !actor?.mfaVerified) return;
    let active = true;
    const params = buildCursorQueryParams(bookingsNav, {
      status: statusFilter,
      search,
    });

    Promise.resolve()
      .then(() => {
        if (active) setLoading(true);
        return portalApiRequest<{ items: AdminBookingItem[]; pagination: CursorPaginationMeta }>(
          `/admin/bookings?${params.toString()}`,
          { accessToken }
        );
      })
      .then((bookingRes) => {
        if (!active) return;
        setBookings(bookingRes.items);
        setBookingsPagination(bookingRes.pagination);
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
  }, [accessToken, actor?.mfaVerified, statusFilter, search, bookingsNav, reloadTick]);

  async function handleAdminCancelBooking(bookingId: string) {
    if (!accessToken) return;
    if (reason.trim().length < 3) {
      setErrorMsg('Enter an audit reason (at least 3 characters) before cancelling a booking.');
      return;
    }
    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      await portalApiRequest(`/admin/bookings/${bookingId}/cancel`, {
        method: 'POST',
        accessToken,
        body: { reason: reason.trim() },
      });
      setStatusMsg('Booking cancelled cleanly, seats released, and refund queued if paid.');
      setReason('');
      setReloadTick((n) => n + 1);
    } catch (err) {
      setErrorMsg((err as ApiErrorPayload).message || 'Failed to cancel booking');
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

  return (
    <div className="space-y-5">
      <ConsolePageHeader
        eyebrow={t.opsPortal.adminEyebrow}
        title="Platform Bookings"
        subtitle="Inspect bookings across farms, verify gate passes or check-in/out from booking details, and cancel when needed."
        icon={<CalendarCheckIcon size={20} weight="duotone" />}
        actions={
          <div className="flex flex-wrap gap-2">
            <ConsoleLinkButton href="/admin/qr" variant="secondary">
              QR Check-In Scanner
            </ConsoleLinkButton>
            <ConsoleLinkButton href="/admin/reviews" variant="secondary">
              Guest Reviews
            </ConsoleLinkButton>
          </div>
        }
      />

      {errorMsg && <ConsoleAlert variant="error" description={errorMsg} />}
      {statusMsg && <ConsoleAlert variant="success" description={statusMsg} />}

      <ConsoleSection title="Cancellation Audit Reason (Optional unless cancelling)">
        <Input
          type="text"
          className="w-full"
          placeholder="Required audit reason before cancelling a booking..."
          value={reason}
          onChange={(e) => setReason(e.target.value)}
        />
      </ConsoleSection>

      <ConsoleSection
        title={`Bookings (${bookingsPagination?.total ?? bookings.length})`}
        actions={
          <div className="flex flex-wrap gap-2">
            <select
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value);
                setBookingsNav((prev) => resetCursorNav(prev.limit));
              }}
              className="rounded-lg border border-kumo-fill bg-kumo-base px-2.5 py-1.5 text-xs text-kumo-default"
            >
              <option value="">All Statuses</option>
              {BOOKING_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {formatBookingStatusLabel(s)}
                </option>
              ))}
            </select>
            <Input
              size="sm"
              type="text"
              placeholder="Search code, farm, guest..."
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setBookingsNav((prev) => resetCursorNav(prev.limit));
              }}
            />
          </div>
        }
      >
        {loading && <ConsoleLoading label={t.common.loading} />}

        <LayerCard className="overflow-hidden p-0">
          <Table>
            <Table.Header>
              <Table.Row>
                <Table.Head>Booking</Table.Head>
                <Table.Head>Farm &amp; Schedule</Table.Head>
                <Table.Head>Guest</Table.Head>
                <Table.Head>Amount</Table.Head>
                <Table.Head>Status</Table.Head>
                <Table.Head>Actions</Table.Head>
              </Table.Row>
            </Table.Header>
            <Table.Body>
              {bookings.map((b) => (
                <Table.Row key={b.id}>
                  <Table.Cell>
                    <div className="font-mono text-xs font-semibold text-kumo-strong">
                      {b.bookingCode}
                    </div>
                    <div className="text-xs text-kumo-subtle">
                      {b.qrPass
                        ? `QR: ${formatQrPassStatusLabel(b.qrPass.status)}`
                        : 'No QR issued'}
                    </div>
                  </Table.Cell>
                  <Table.Cell className="text-xs">
                    <Link
                      href={`/admin/farms/${b.farm.id}`}
                      className="font-semibold text-kumo-strong hover:underline"
                    >
                      {pickBilingualText({ en: b.farm.name, ta: b.farm.nameTa }, locale)}
                    </Link>
                    <div className="text-kumo-subtle">
                      {new Date(b.slot.slotDate).toLocaleDateString()} · {b.slot.startTime}–
                      {b.slot.endTime} ({b.guestCount} guest{b.guestCount === 1 ? '' : 's'})
                    </div>
                  </Table.Cell>
                  <Table.Cell className="text-xs">
                    <div className="font-medium text-kumo-strong">
                      {b.customer.fullName || b.customer.email || b.customer.phone}
                    </div>
                    <div className="font-mono text-kumo-subtle">{b.customer.email || b.customer.phone}</div>
                  </Table.Cell>
                  <Table.Cell className="tabular-nums text-xs">
                    ₹{(b.totalPayablePaise / 100).toFixed(2)}
                  </Table.Cell>
                  <Table.Cell>
                    <BookingStatusBadge status={b.status} />
                  </Table.Cell>
                  <Table.Cell>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Button
                        size="xs"
                        variant="secondary"
                        aria-label={`View booking ${b.bookingCode}`}
                        icon={<EyeIcon size={14} />}
                        onClick={() => setSelectedBookingId(b.id)}
                      >
                        View
                      </Button>
                      {(b.status === 'PENDING_PAYMENT' || b.status === 'CONFIRMED') && (
                        <Button
                          size="xs"
                          variant="secondary-destructive"
                          disabled={busy}
                          onClick={() => handleAdminCancelBooking(b.id)}
                        >
                          Cancel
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
          itemCount={bookings.length}
          pagination={bookingsPagination}
          nav={bookingsNav}
          loading={loading}
          itemLabel="bookings"
          onChange={setBookingsNav}
        />
      </ConsoleSection>

      <BookingDetailModal
        bookingId={selectedBookingId}
        accessToken={accessToken}
        locale={locale}
        roleMode="admin"
        onClose={() => setSelectedBookingId(null)}
        onStatusChanged={() => setReloadTick((n) => n + 1)}
      />
    </div>
  );
}

export default function AdminBookingsPage() {
  return (
    <OpsShell mode="admin">
      {({ locale, accessToken, actor, authLoading }) => (
        <AdminBookingsInner
          locale={locale}
          accessToken={accessToken}
          actor={actor}
          authLoading={authLoading}
        />
      )}
    </OpsShell>
  );
}
