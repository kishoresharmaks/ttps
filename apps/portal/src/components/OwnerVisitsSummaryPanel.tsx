'use client';

import { Badge, Button, LayerCard, Surface } from '@cloudflare/kumo';
import {
  ArrowRightIcon,
  CalendarCheckIcon,
  CheckCircleIcon,
  ClockIcon,
  CurrencyInrIcon,
  EyeIcon,
  QrCodeIcon,
  UsersIcon,
} from '@phosphor-icons/react';
import { SupportedLocale, pickBilingualText } from '@ttps/shared';
import Link from 'next/link';
import { AnimatedStatNumber } from './FarmerMotion';
import { BookingStatusBadge, ConsoleLinkButton } from './KumoConsolePrimitives';

export interface OwnerBookingsSummaryResponse {
  todayDate: string;
  todayVisitsCount: number;
  upcomingVisitsCount: number;
  checkedInNowCount: number;
  completedVisitsCount: number;
  arrivalDueCount: number;
  arrivalDuePaise: number;
  nextVisits: Array<{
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
  }>;
}

export function OwnerVisitsSummaryPanel({
  summary,
  locale,
  qrHref,
  allBookingsHref,
  onInspectBooking,
}: {
  summary: OwnerBookingsSummaryResponse;
  locale: SupportedLocale;
  qrHref: string;
  allBookingsHref?: string;
  onInspectBooking: (bookingId: string) => void;
}) {
  const kpiCards = [
    {
      key: 'today',
      label: 'Visiting Today',
      value: summary.todayVisitsCount,
      note:
        summary.checkedInNowCount > 0
          ? `${summary.checkedInNowCount} currently checked in`
          : `Scheduled for ${summary.todayDate}`,
      Icon: CalendarCheckIcon,
      variant: 'green' as const,
      href: allBookingsHref ? `${allBookingsHref}?preset=today` : undefined,
    },
    {
      key: 'upcoming',
      label: 'Upcoming Visits',
      value: summary.upcomingVisitsCount,
      note: 'Future dates confirmed or reserved',
      Icon: ClockIcon,
      variant: 'neutral' as const,
      href: allBookingsHref ? `${allBookingsHref}?preset=upcoming` : undefined,
    },
    {
      key: 'arrivalDue',
      label: 'Pay at Gate Due',
      value: summary.arrivalDueCount,
      note: `₹${(summary.arrivalDuePaise / 100).toFixed(0)} collect on arrival`,
      Icon: CurrencyInrIcon,
      variant: summary.arrivalDueCount > 0 ? ('orange' as const) : ('neutral' as const),
      href: undefined,
    },
    {
      key: 'completed',
      label: 'Completed Visits',
      value: summary.completedVisitsCount,
      note: 'Checked out & finished',
      Icon: CheckCircleIcon,
      variant: 'green' as const,
      href: undefined,
    },
  ];

  return (
    <LayerCard>
      <LayerCard.Secondary className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-sm font-semibold text-kumo-strong">Visits &amp; Gate Readiness</p>
          <p className="text-xs text-kumo-subtle">
            Today ({summary.todayDate}) and upcoming farm visits needing arrival or gate check-in
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {allBookingsHref && (
            <ConsoleLinkButton href={allBookingsHref} variant="secondary">
              <CalendarCheckIcon size={14} weight="duotone" />
              <span>Filter by Date</span>
            </ConsoleLinkButton>
          )}
          <ConsoleLinkButton href={qrHref} variant="primary">
            <QrCodeIcon size={14} weight="duotone" />
            <span>Open QR Scanner</span>
          </ConsoleLinkButton>
        </div>
      </LayerCard.Secondary>

      <LayerCard.Primary className="space-y-4">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {kpiCards.map(({ key, label, value, note, Icon, variant, href }) => {
            const cardInner = (
              <Surface className="h-full rounded-lg border border-kumo-fill bg-kumo-elevated p-3.5 transition hover:border-emerald-700/40">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-kumo-subtle">{label}</span>
                  <Badge variant={variant}>
                    <Icon size={13} weight="duotone" />
                  </Badge>
                </div>
                <p className="mt-2 text-2xl font-bold text-kumo-strong tabular-nums">
                  <AnimatedStatNumber value={value} />
                </p>
                <p className="mt-1 flex items-center justify-between gap-1 text-[11px] text-kumo-subtle">
                  <span>{note}</span>
                  {href && <ArrowRightIcon size={11} className="shrink-0 text-emerald-700" />}
                </p>
              </Surface>
            );
            return href ? (
              <Link key={key} href={href} className="block">
                {cardInner}
              </Link>
            ) : (
              <div key={key}>{cardInner}</div>
            );
          })}
        </div>

        <div className="border-t border-kumo-fill pt-4 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-semibold uppercase tracking-wide text-kumo-subtle">
              Today &amp; Next Expected Visits ({summary.nextVisits.length})
            </p>
            {allBookingsHref && summary.nextVisits.length > 0 && (
              <Link
                href={`${allBookingsHref}?preset=upcoming`}
                className="inline-flex items-center gap-1 text-xs font-medium text-emerald-800 hover:underline"
              >
                <span>View all upcoming</span>
                <ArrowRightIcon size={12} />
              </Link>
            )}
          </div>

          {summary.nextVisits.length === 0 ? (
            <div className="rounded-lg border border-dashed border-kumo-fill bg-kumo-elevated px-4 py-5 text-center text-xs text-kumo-subtle">
              No upcoming visits scheduled from today onwards. Add open time slots to receive visitor bookings.
            </div>
          ) : (
            <ul className="space-y-2">
              {summary.nextVisits.map((visit) => {
                const visitDate = visit.slot.slotDate.slice(0, 10);
                const isToday = visitDate === summary.todayDate;
                return (
                  <li
                    key={visit.id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-kumo-fill bg-kumo-elevated px-3.5 py-2.5"
                  >
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        {isToday && <Badge variant="green">Today</Badge>}
                        <span className="font-mono font-semibold text-kumo-strong">
                          {visit.bookingCode}
                        </span>
                        <BookingStatusBadge status={visit.status} />
                        {visit.status === 'ARRIVAL_RESERVED' && (
                          <Badge variant="orange">
                            Collect ₹{(visit.totalPayablePaise / 100).toFixed(0)} at Gate
                          </Badge>
                        )}
                        <span className="inline-flex items-center gap-1 text-kumo-default">
                          <UsersIcon size={12} weight="duotone" />
                          <span>
                            {visit.customer.fullName || 'Guest'} ({visit.guestCount})
                          </span>
                        </span>
                      </div>
                      <div className="text-xs text-kumo-subtle">
                        {visitDate} · {visit.slot.startTime}–{visit.slot.endTime} ·{' '}
                        {pickBilingualText(
                          { en: visit.farm.name, ta: visit.farm.nameTa },
                          locale,
                        )}{' '}
                        —{' '}
                        {pickBilingualText(
                          { en: visit.experience.titleEn, ta: visit.experience.titleTa },
                          locale,
                        )}{' '}
                        · Net ₹{(visit.farmerNetPaise / 100).toFixed(0)}
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <Button
                        size="xs"
                        variant="secondary"
                        icon={<EyeIcon size={14} />}
                        onClick={() => onInspectBooking(visit.id)}
                      >
                        View
                      </Button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </LayerCard.Primary>
    </LayerCard>
  );
}
