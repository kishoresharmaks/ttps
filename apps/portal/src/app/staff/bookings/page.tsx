'use client';

import { Button, Input, LayerCard, Table } from '@cloudflare/kumo';
import { CalendarCheckIcon, EyeIcon } from '@phosphor-icons/react';
import {
  BOOKING_STATUSES,
  SupportedLocale,
  getTranslations,
  pickBilingualText,
} from '@ttps/shared';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { BookingDetailModal } from '../../../components/BookingDetailModal';
import {
  BookingStatusBadge,
  ConsoleAlert,
  ConsoleLinkButton,
  ConsoleLoading,
  ConsolePageHeader,
  ConsoleSection,
} from '../../../components/KumoConsolePrimitives';
import {
  CursorNavState,
  CursorPaginationBar,
  buildCursorQueryParams,
  resetCursorNav,
} from '../../../components/CursorPaginationBar';
import type { CursorPaginationMeta } from '@ttps/shared';
import { OpsActorProfile, OpsShell } from '../../../components/OpsShell';
import { formatBookingStatusLabel, formatQrPassStatusLabel } from '../../../lib/ops-labels';
import { ApiErrorPayload, portalApiRequest } from '../../../lib/portal-api';

interface StaffBookingItem {
  id: string;
  bookingCode: string;
  status: string;
  guestCount: number;
  totalPayablePaise: number;
  customer: { id: string; fullName: string | null };
  farm: {
    id: string;
    name: string;
    nameTa: string | null;
    district: { id: string; nameEn: string; nameTa: string };
  };
  slot: { id: string; slotDate: string; startTime: string; endTime: string };
  qrPass: { id: string; passCode: string; status: string } | null;
}

function StaffBookingsInner({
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
  const [bookings, setBookings] = useState<StaffBookingItem[]>([]);
  const [bookingsPagination, setBookingsPagination] = useState<CursorPaginationMeta | null>(null);
  const [nav, setNav] = useState<CursorNavState>(() => resetCursorNav(25));
  const [selectedBookingId, setSelectedBookingId] = useState<string | null>(null);
  const [reloadTick, setReloadTick] = useState(0);
  const [statusFilter, setStatusFilter] = useState('');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!accessToken || !actor?.mfaVerified) return;
    let active = true;
    const params = buildCursorQueryParams(nav, {
      status: statusFilter,
      search,
    });

    Promise.resolve()
      .then(() => {
        if (active) setLoading(true);
        return portalApiRequest<{ items: StaffBookingItem[]; pagination: CursorPaginationMeta }>(
          `/ops/bookings?${params.toString()}`,
          { accessToken }
        );
      })
      .then((res) => {
        if (!active) return;
        setBookings(res.items);
        setBookingsPagination(res.pagination);
      })
      .catch((err) => {
        if (active)
          setErrorMsg((err as ApiErrorPayload).message || 'Unable to load district bookings');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [accessToken, actor?.mfaVerified, statusFilter, search, nav, reloadTick]);

  if (authLoading) return <ConsoleLoading label={t.common.loading} />;
  if (!accessToken || !actor || !actor.mfaVerified) {
    return (
      <ConsoleLinkButton href="/staff/login" variant="primary">
        {t.opsPortal.signInCta}
      </ConsoleLinkButton>
    );
  }

  return (
    <div className="space-y-5">
      <ConsolePageHeader
        eyebrow={t.opsPortal.staffEyebrow}
        title="District Bookings Lookup"
        subtitle="Check visit dates, booking progress, and gate pass status in your districts. Need help with a booking? Report an issue for follow-up."
        icon={<CalendarCheckIcon size={20} weight="duotone" />}
        actions={
          <ConsoleLinkButton href="/staff/tickets" variant="secondary">
            Report a Booking Issue
          </ConsoleLinkButton>
        }
      />

      {errorMsg && <ConsoleAlert variant="error" description={errorMsg} />}

      <ConsoleSection
        title={`Bookings in Your Districts (${bookingsPagination?.total ?? bookings.length})`}
        actions={
          <div className="flex flex-wrap gap-2">
            <select
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value);
                setNav((prev) => resetCursorNav(prev.limit));
              }}
              className="rounded-lg border border-kumo-fill bg-kumo-base px-2.5 py-1.5 text-xs text-kumo-default"
            >
              <option value="">All Booking Stages</option>
              {BOOKING_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {formatBookingStatusLabel(s)}
                </option>
              ))}
            </select>
            <Input
              size="sm"
              type="text"
              placeholder="Search booking code, farm, or guest..."
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setNav((prev) => resetCursorNav(prev.limit));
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
                <Table.Head>Booking Code &amp; Gate Pass</Table.Head>
                <Table.Head>Farm &amp; District</Table.Head>
                <Table.Head>Visit Date &amp; Visitors</Table.Head>
                <Table.Head>Visitor Name</Table.Head>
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
                        ? `Gate Pass: ${formatQrPassStatusLabel(b.qrPass.status)}`
                        : 'Pass not issued yet'}
                    </div>
                  </Table.Cell>
                  <Table.Cell className="text-xs">
                    <Link
                      href={`/staff/farms/${b.farm.id}`}
                      className="font-semibold text-kumo-strong hover:underline"
                    >
                      {pickBilingualText({ en: b.farm.name, ta: b.farm.nameTa }, locale)}
                    </Link>
                    <div className="text-kumo-subtle">
                      {pickBilingualText(
                        { en: b.farm.district.nameEn, ta: b.farm.district.nameTa },
                        locale
                      )}
                    </div>
                  </Table.Cell>
                  <Table.Cell className="text-xs text-kumo-subtle">
                    {new Date(b.slot.slotDate).toLocaleDateString()} · {b.slot.startTime}–
                    {b.slot.endTime} ({b.guestCount} guests)
                  </Table.Cell>
                  <Table.Cell className="text-xs">{b.customer.fullName || 'Guest'}</Table.Cell>
                  <Table.Cell className="tabular-nums text-xs">
                    ₹{(b.totalPayablePaise / 100).toFixed(2)}
                  </Table.Cell>
                  <Table.Cell>
                    <BookingStatusBadge status={b.status} />
                  </Table.Cell>
                  <Table.Cell>
                    <Button
                      size="xs"
                      variant="secondary"
                      aria-label={`View booking ${b.bookingCode}`}
                      icon={<EyeIcon size={14} />}
                      onClick={() => setSelectedBookingId(b.id)}
                    >
                      View
                    </Button>
                  </Table.Cell>
                </Table.Row>
              ))}
            </Table.Body>
          </Table>
        </LayerCard>
        <CursorPaginationBar
          itemCount={bookings.length}
          pagination={bookingsPagination}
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
        roleMode="staff"
        onClose={() => setSelectedBookingId(null)}
        onStatusChanged={() => setReloadTick((n) => n + 1)}
      />
    </div>
  );
}

export default function StaffBookingsPage() {
  return (
    <OpsShell mode="staff">
      {({ locale, accessToken, actor, authLoading }) => (
        <StaffBookingsInner
          locale={locale}
          accessToken={accessToken}
          actor={actor}
          authLoading={authLoading}
        />
      )}
    </OpsShell>
  );
}
