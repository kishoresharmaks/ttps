'use client';

import { Badge, Button, Input, LayerCard } from '@cloudflare/kumo';
import {
  CalendarPlusIcon,
  ClockIcon,
  EyeIcon,
  PencilSimpleIcon,
  PlusIcon,
  SparkleIcon,
  TicketIcon,
  XIcon,
} from '@phosphor-icons/react';
import {
  BOOKING_STATUSES,
  BookingStatus,
  CursorPaginationMeta,
  SupportedLocale,
  enumerateDatesInRange,
  pickBilingualText,
  todayInIndia,
} from '@ttps/shared';
import type { FormEvent } from 'react';
import { useEffect, useMemo, useState } from 'react';
import { formatBookingStatusLabel, formatQrPassStatusLabel } from '../lib/ops-labels';
import { ApiErrorPayload, portalApiRequest } from '../lib/portal-api';
import { BookingDetailModal } from './BookingDetailModal';
import {
  CursorNavState,
  CursorPaginationBar,
  buildCursorQueryParams,
  resetCursorNav,
} from './CursorPaginationBar';
import { GatePassCheckInCard } from './GatePassCheckInCard';
import { BookingStatusBadge, ConsoleAlert, ConsoleLoading } from './KumoConsolePrimitives';

interface ExperienceItem {
  id: string;
  titleEn: string;
  titleTa: string | null;
  pricePerPersonPaise: number;
  durationMinutes: number;
  minGuests: number;
  maxGuests: number;
  isActive: boolean;
}

interface SlotItem {
  id: string;
  experienceId: string;
  slotDate: string;
  startTime: string;
  endTime: string;
  totalCapacity: number;
  bookedSeats: number;
  status: 'OPEN' | 'FULL' | 'PAUSED' | 'CANCELLED';
  activeBookingCount?: number;
  completedBookingCount?: number;
  dateReservedByOtherExperience?: boolean;
  dateReservedBookingCode?: string | null;
  experience: { titleEn: string; titleTa: string | null };
}

interface FarmBookingItem {
  id: string;
  bookingCode: string;
  status: BookingStatus;
  guestCount: number;
  farmerNetPaise: number;
  totalPayablePaise?: number;
  customer: { fullName: string | null };
  experience: { titleEn: string; titleTa: string | null };
  slot: { slotDate: string; startTime: string; endTime: string };
  qrPass: { passCode: string; status: string } | null;
  payments?: Array<{ provider: string; status: string; amountPaise: number }>;
}

interface GroupRequestSlotItem {
  id: string;
  slotId: string;
  slotDate: string;
  reservedSeats: number;
  slot?: {
    id: string;
    slotDate: string;
    startTime: string;
    endTime: string;
    totalCapacity: number;
    bookedSeats: number;
    status: string;
    experience?: { id: string; titleEn: string; titleTa: string | null };
  };
}

interface GroupRequestItem {
  id: string;
  programType: string;
  preferredStartDate: string;
  preferredEndDate: string;
  estimatedGuests: number;
  requirements: string | null;
  status: string;
  quotedTotalPaise: number | null;
  quoteExpiresAt?: string | null;
  hostNotes?: string | null;
  slots?: GroupRequestSlotItem[];
  convertedBooking?: { id: string; bookingCode: string; status: string } | null;
}

export function OwnerBookingManager({
  farmId,
  locale,
  accessToken,
  sectionMode = 'all',
}: {
  farmId: string;
  locale: SupportedLocale;
  accessToken: string | null;
  sectionMode?: 'all' | 'slots' | 'bookings' | 'groups';
}) {
  const showSlotsSection = sectionMode === 'all' || sectionMode === 'slots';
  const showBookingsSection = sectionMode === 'all' || sectionMode === 'bookings';
  const showGroupsSection = sectionMode === 'all' || sectionMode === 'groups';
  const [experiences, setExperiences] = useState<ExperienceItem[]>([]);
  const [slots, setSlots] = useState<SlotItem[]>([]);
  const [slotStatusFilter, setSlotStatusFilter] = useState<'ALL' | 'OPEN' | 'FULL' | 'PAUSED' | 'CANCELLED'>('ALL');
  const [slotUpcomingOnly, setSlotUpcomingOnly] = useState(true);
  const [slotDisplayLimit, setSlotDisplayLimit] = useState<10 | 25 | 100>(10);

  const [bookings, setBookings] = useState<FarmBookingItem[]>([]);
  const [bookingsPagination, setBookingsPagination] = useState<CursorPaginationMeta | null>(null);
  const [bookingsNav, setBookingsNav] = useState<CursorNavState>(() => resetCursorNav(20));
  const [bookingStatusFilter, setBookingStatusFilter] = useState('');
  const [bookingSearch, setBookingSearch] = useState('');
  const [bookingFromDate, setBookingFromDate] = useState('');
  const [bookingToDate, setBookingToDate] = useState('');
  const [groupRequests, setGroupRequests] = useState<GroupRequestItem[]>([]);
  const [groupSlotIds, setGroupSlotIds] = useState<Record<string, string[]>>({});
  const [confirmQuoteId, setConfirmQuoteId] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [showGateCheckIn, setShowGateCheckIn] = useState(false);
  const [selectedBookingId, setSelectedBookingId] = useState<string | null>(null);
  const [reloadTick, setReloadTick] = useState(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const [titleEn, setTitleEn] = useState('');
  const [titleTa, setTitleTa] = useState('');
  const [priceInr, setPriceInr] = useState('500');
  const [durationMins, setDurationMins] = useState('120');

  const [slotExpId, setSlotExpId] = useState('');
  const [slotDate, setSlotDate] = useState(() => todayInIndia());
  const [startTime, setStartTime] = useState('09:00');
  const [endTime, setEndTime] = useState('11:00');
  const [slotCapacity, setSlotCapacity] = useState('10');
  const [bulkFromDate, setBulkFromDate] = useState('');
  const [bulkToDate, setBulkToDate] = useState('');
  const [bulkDays, setBulkDays] = useState<number[]>([0, 6]);
  const [bulkResult, setBulkResult] = useState<string | null>(null);
  const [editingSlot, setEditingSlot] = useState<SlotItem | null>(null);
  const [editSlotExpId, setEditSlotExpId] = useState('');
  const [editSlotDate, setEditSlotDate] = useState('');
  const [editStartTime, setEditStartTime] = useState('09:00');
  const [editEndTime, setEditEndTime] = useState('11:00');
  const [editSlotCapacity, setEditSlotCapacity] = useState('10');
  const [quotesInr, setQuotesInr] = useState<Record<string, string>>({});
  const [hostNotes, setHostNotes] = useState<Record<string, string>>({});
  const [hostCancelReason, setHostCancelReason] = useState('');

  useEffect(() => {
    if (!accessToken) return;
    let active = true;
    const bookingsParams = buildCursorQueryParams(bookingsNav, {
      status: bookingStatusFilter,
      search: bookingSearch,
      fromDate: bookingFromDate,
      toDate: bookingToDate,
    });
    Promise.resolve()
      .then(() => {
        if (active) setLoading(true);
        return Promise.all([
          showSlotsSection || showGroupsSection
            ? portalApiRequest<ExperienceItem[]>(`/owner/farms/${farmId}/experiences`, { accessToken })
            : Promise.resolve([] as ExperienceItem[]),
          showSlotsSection || showGroupsSection
            ? portalApiRequest<SlotItem[]>(`/owner/farms/${farmId}/slots`, { accessToken })
            : Promise.resolve([] as SlotItem[]),
          showBookingsSection
            ? portalApiRequest<{ items: FarmBookingItem[]; pagination: CursorPaginationMeta }>(
                `/owner/farms/${farmId}/bookings?${bookingsParams.toString()}`,
                { accessToken }
              )
            : Promise.resolve({ items: [] as FarmBookingItem[], pagination: null }),
          showGroupsSection
            ? portalApiRequest<GroupRequestItem[]>(`/owner/farms/${farmId}/group-program-requests`, {
                accessToken,
              })
            : Promise.resolve([] as GroupRequestItem[]),
        ]);
      })
      .then(([exps, slotRows, bookRes, groupRows]) => {
        if (!active) return;
        setExperiences(exps);
        setSlots(slotRows);
        setBookings(bookRes.items);
        setBookingsPagination(bookRes.pagination);
        setGroupRequests(groupRows);
        setSlotExpId((prev) => prev || exps[0]?.id || '');
      })
      .catch((err) => {
        if (active) setErrorMsg((err as ApiErrorPayload).message || 'Unable to load booking setup');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [
    accessToken,
    farmId,
    bookingsNav,
    bookingStatusFilter,
    bookingSearch,
    bookingFromDate,
    bookingToDate,
    showSlotsSection,
    showBookingsSection,
    showGroupsSection,
    reloadTick,
  ]);

  const todayIso = todayInIndia();
  const filteredSlots = useMemo(() => {
    return slots.filter((s) => {
      if (slotUpcomingOnly && s.slotDate.slice(0, 10) < todayIso) return false;
      if (slotStatusFilter !== 'ALL' && s.status !== slotStatusFilter) return false;
      return true;
    });
  }, [slots, slotUpcomingOnly, slotStatusFilter, todayIso]);
  const visibleSlots = filteredSlots.slice(0, slotDisplayLimit);

  async function handleCreateExperience(e: FormEvent) {
    e.preventDefault();
    if (!accessToken) return;
    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      await portalApiRequest(`/owner/farms/${farmId}/experiences`, {
        method: 'POST',
        accessToken,
        body: {
          titleEn: titleEn.trim(),
          titleTa: titleTa.trim() || undefined,
          pricePerPersonPaise: Math.round(Number(priceInr) * 100),
          durationMinutes: Number(durationMins),
        },
      });
      setTitleEn('');
      setTitleTa('');
      setStatusMsg('Experience package created.');
      setReloadTick((n) => n + 1);
    } catch (err) {
      setErrorMsg((err as ApiErrorPayload).message || 'Failed to create experience');
    } finally {
      setBusy(false);
    }
  }

  async function handleCreateSlot(e: FormEvent) {
    e.preventDefault();
    if (!accessToken || !slotExpId) return;
    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      await portalApiRequest(`/owner/farms/${farmId}/slots`, {
        method: 'POST',
        accessToken,
        body: {
          experienceId: slotExpId,
          slotDate,
          startTime,
          endTime,
          totalCapacity: Number(slotCapacity),
        },
      });
      setStatusMsg('Availability slot added.');
      setReloadTick((n) => n + 1);
    } catch (err) {
      setErrorMsg((err as ApiErrorPayload).message || 'Failed to add slot');
    } finally {
      setBusy(false);
    }
  }

  async function handleBulkCreateSlots(e: FormEvent) {
    e.preventDefault();
    if (!accessToken || !slotExpId || bulkDays.length === 0) return;
    setBusy(true);
    setBulkResult(null);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const result = await portalApiRequest<{ requested: number; created: number; skippedDuplicates: number }>(
        `/owner/farms/${farmId}/slots/bulk`,
        { method: 'POST', accessToken, body: {
          experienceId: slotExpId, fromDate: bulkFromDate, toDate: bulkToDate,
          daysOfWeek: bulkDays, startTime, endTime, totalCapacity: Number(slotCapacity),
        } },
      );
      setBulkResult(`Created ${result.created} of ${result.requested} dates; skipped ${result.skippedDuplicates} existing slots.`);
      setReloadTick((n) => n + 1);
    } catch (err) {
      setErrorMsg((err as ApiErrorPayload).message || 'Unable to generate slots');
    } finally {
      setBusy(false);
    }
  }

  async function handleGroupResponse(requestId: string, decision: 'QUOTE' | 'DECLINE') {
    if (!accessToken) return;
    const quote = Number(quotesInr[requestId]);
    const selectedSlotIds = groupSlotIds[requestId] ?? [];
    if (decision === 'QUOTE') {
      if (!Number.isFinite(quote) || quote <= 0) {
        setErrorMsg('Enter an all-inclusive group quote greater than ₹0.');
        return;
      }
      if (selectedSlotIds.length === 0) {
        setErrorMsg('Select availability slots covering every date in the requested range.');
        return;
      }
    }
    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      await portalApiRequest(`/owner/farms/group-program-requests/${requestId}/respond`, {
        method: 'POST', accessToken,
        body: {
          decision,
          ...(decision === 'QUOTE' ? { quotedTotalPaise: Math.round(quote * 100), slotIds: selectedSlotIds } : {}),
          hostNotes: hostNotes[requestId]?.trim() || undefined,
        },
      });
      setConfirmQuoteId(null);
      setStatusMsg(decision === 'QUOTE' ? 'All-inclusive quote sent (valid for 72 hours).' : 'Request declined.');
      setReloadTick((n) => n + 1);
    } catch (err) {
      setErrorMsg((err as ApiErrorPayload).message || 'Unable to update group request');
    } finally {
      setBusy(false);
    }
  }

  async function handleToggleExperience(expId: string, isActive: boolean) {
    if (!accessToken) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      await portalApiRequest(`/owner/experiences/${expId}`, {
        method: 'PATCH',
        accessToken,
        body: { isActive },
      });
      setReloadTick((n) => n + 1);
    } catch (err) {
      setErrorMsg((err as ApiErrorPayload).message || 'Failed to update experience');
    } finally {
      setBusy(false);
    }
  }

  async function handleSlotStatus(slotId: string, status: 'OPEN' | 'PAUSED' | 'CANCELLED') {
    if (!accessToken) return;
    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      await portalApiRequest(`/owner/slots/${slotId}/status`, {
        method: 'PATCH',
        accessToken,
        body: { status },
      });
      setStatusMsg(
        status === 'PAUSED'
          ? 'Slot paused. Visitors cannot book it until reopened.'
          : status === 'OPEN'
            ? 'Slot reopened for guest bookings.'
            : 'Empty slot cancelled.'
      );
      setReloadTick((n) => n + 1);
    } catch (err) {
      setErrorMsg((err as ApiErrorPayload).message || 'Failed to update slot status');
    } finally {
      setBusy(false);
    }
  }

  function openEditSlotModal(slot: SlotItem) {
    setErrorMsg(null);
    setStatusMsg(null);
    setEditingSlot(slot);
    setEditSlotExpId(slot.experienceId);
    setEditSlotDate(slot.slotDate.slice(0, 10));
    setEditStartTime(slot.startTime);
    setEditEndTime(slot.endTime);
    setEditSlotCapacity(String(slot.totalCapacity));
  }

  async function handleSaveSlotEdit(event: FormEvent) {
    event.preventDefault();
    if (!accessToken || !editingSlot) return;

    const capacityNum = Number(editSlotCapacity);
    if (!Number.isInteger(capacityNum) || capacityNum < 1) {
      setErrorMsg('Slot total capacity must be a positive whole number.');
      return;
    }

    const hasActiveBookings = (editingSlot.activeBookingCount ?? 0) > 0;
    const body = hasActiveBookings
      ? { totalCapacity: capacityNum }
      : {
          experienceId: editSlotExpId,
          slotDate: editSlotDate,
          startTime: editStartTime,
          endTime: editEndTime,
          totalCapacity: capacityNum,
        };

    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      await portalApiRequest(`/owner/slots/${editingSlot.id}`, {
        method: 'PATCH',
        accessToken,
        body,
      });
      setEditingSlot(null);
      setStatusMsg('Availability slot updated.');
      setReloadTick((n) => n + 1);
    } catch (err) {
      setErrorMsg((err as ApiErrorPayload).message || 'Failed to update availability slot');
    } finally {
      setBusy(false);
    }
  }

  async function handleOwnerCancel(booking: FarmBookingItem) {
    if (!accessToken) return;
    const reason = hostCancelReason.trim();
    if (reason.length < 3) {
      setErrorMsg('Enter a cancellation reason (at least 3 characters) before cancelling a booking.');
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
          ? 'Booking cancelled and refund queued for finance/provider processing.'
          : 'Unpaid reservation hold cancelled and farm date reopened.'
      );
      setReloadTick((n) => n + 1);
    } catch (err) {
      setErrorMsg((err as ApiErrorPayload).message || 'Unable to cancel booking');
    } finally {
      setBusy(false);
    }
  }

  if (!accessToken) {
    return (
      <ConsoleAlert variant="info" description="Sign in to manage farm experiences and bookings." />
    );
  }

  return (
    <div className="space-y-5">
      {errorMsg && <ConsoleAlert variant="error" description={errorMsg} />}
      {statusMsg && <ConsoleAlert variant="success" description={statusMsg} />}
      {loading && <ConsoleLoading label="Loading packages, slots, and bookings..." />}

      {showBookingsSection && (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-kumo-fill bg-kumo-base px-4 py-3 text-xs">
            <span className="font-medium text-kumo-default">
              Welcoming visitors at your farm gate today? Check in their booking pass right here.
            </span>
            <Button
              type="button"
              size="xs"
              variant={showGateCheckIn ? 'secondary' : 'primary'}
              onClick={() => setShowGateCheckIn((v) => !v)}
            >
              {showGateCheckIn ? 'Hide Gate Check-In' : 'Open Guest Gate Check-In'}
            </Button>
          </div>

          {showGateCheckIn && (
            <GatePassCheckInCard
              accessToken={accessToken}
              farmId={farmId}
              onStatusChanged={() => setReloadTick((n) => n + 1)}
            />
          )}
        </>
      )}

      {showSlotsSection && (
        <>
          <div className="grid gap-5 lg:grid-cols-2">
        <LayerCard>
          <LayerCard.Secondary className="flex items-center gap-2 text-sm font-semibold text-kumo-strong">
            <SparkleIcon size={16} weight="duotone" className="text-emerald-700" />
            <span>1. Add Bookable Experience</span>
          </LayerCard.Secondary>
          <LayerCard.Primary>
            <form onSubmit={handleCreateExperience} className="space-y-3">
              <Input
                label="Experience title (English)"
                type="text"
                required
                value={titleEn}
                onChange={(e) => setTitleEn(e.target.value)}
              />
              <Input
                label="Experience title (Tamil, optional)"
                type="text"
                value={titleTa}
                onChange={(e) => setTitleTa(e.target.value)}
              />
              <div className="grid gap-3 sm:grid-cols-2">
                <Input
                  label="Price per guest (₹)"
                  type="number"
                  required
                  min={1}
                  value={priceInr}
                  onChange={(e) => setPriceInr(e.target.value)}
                />
                <Input
                  label="Duration (minutes)"
                  type="number"
                  required
                  min={15}
                  value={durationMins}
                  onChange={(e) => setDurationMins(e.target.value)}
                />
              </div>
              <Button type="submit" variant="primary" size="sm" disabled={busy}>
                <PlusIcon size={14} />
                <span>Create Experience</span>
              </Button>
            </form>
          </LayerCard.Primary>
        </LayerCard>

        <LayerCard>
          <LayerCard.Secondary className="flex items-center gap-2 text-sm font-semibold text-kumo-strong">
            <CalendarPlusIcon size={16} weight="duotone" className="text-emerald-700" />
            <span>2. Add Availability Slot</span>
          </LayerCard.Secondary>
          <LayerCard.Primary>
            <p className="mb-3 rounded-lg border border-kumo-fill bg-kumo-elevated px-3 py-2 text-xs text-kumo-subtle">
              One active booking reserves your entire farm exclusively for that date — any unused seats in that slot are not sold to other groups.
            </p>
            <form onSubmit={handleCreateSlot} className="space-y-3">
              <div className="space-y-1">
                <label className="block text-xs font-medium text-kumo-subtle">Experience</label>
                <select
                  required
                  value={slotExpId}
                  onChange={(e) => setSlotExpId(e.target.value)}
                  className="w-full rounded-lg border border-kumo-fill bg-kumo-base px-3 py-2 text-sm text-kumo-default outline-none focus:border-emerald-700"
                >
                  <option value="">Select Experience...</option>
                  {experiences.map((exp) => (
                    <option key={exp.id} value={exp.id}>
                      {pickBilingualText({ en: exp.titleEn, ta: exp.titleTa }, locale)} (₹
                      {(exp.pricePerPersonPaise / 100).toFixed(2)})
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid gap-2 sm:grid-cols-4">
                <input
                  type="date"
                  required
                  value={slotDate}
                  onChange={(e) => setSlotDate(e.target.value)}
                  className="rounded-lg border border-kumo-fill bg-kumo-base px-3 py-2 text-xs text-kumo-default sm:col-span-2"
                />
                <input
                  type="time"
                  required
                  value={startTime}
                  onChange={(e) => setStartTime(e.target.value)}
                  className="rounded-lg border border-kumo-fill bg-kumo-base px-3 py-2 text-xs text-kumo-default"
                />
                <input
                  type="time"
                  required
                  value={endTime}
                  onChange={(e) => setEndTime(e.target.value)}
                  className="rounded-lg border border-kumo-fill bg-kumo-base px-3 py-2 text-xs text-kumo-default"
                />
              </div>
              <Input
                label="Max guests for this farm stay slot"
                type="number"
                required
                min={1}
                value={slotCapacity}
                onChange={(e) => setSlotCapacity(e.target.value)}
              />
              <Button
                type="submit"
                variant="primary"
                size="sm"
                disabled={busy || experiences.length === 0}
              >
                <PlusIcon size={14} />
                <span>Add Slot</span>
              </Button>
            </form>
          </LayerCard.Primary>
        </LayerCard>
      </div>

      <LayerCard>
        <LayerCard.Secondary className="text-sm font-semibold text-kumo-strong">Generate slots for recurring days</LayerCard.Secondary>
        <LayerCard.Primary>
          <p className="mb-3 text-xs text-kumo-subtle">Choose a date range within the next 90 days. Existing matching slots are skipped; each slot uses the guest capacity entered above.</p>
          <form onSubmit={handleBulkCreateSlots} className="space-y-3">
            <div className="grid gap-2 sm:grid-cols-4">
              <label className="text-xs text-kumo-subtle">From<input aria-label="Bulk slot start date" type="date" required value={bulkFromDate} onChange={(e) => setBulkFromDate(e.target.value)} className="mt-1 w-full rounded-lg border border-kumo-fill bg-kumo-base px-3 py-2" /></label>
              <label className="text-xs text-kumo-subtle">Through<input aria-label="Bulk slot end date" type="date" required value={bulkToDate} onChange={(e) => setBulkToDate(e.target.value)} className="mt-1 w-full rounded-lg border border-kumo-fill bg-kumo-base px-3 py-2" /></label>
              <label className="text-xs text-kumo-subtle">Start time<input aria-label="Bulk slot start time" type="time" required value={startTime} onChange={(e) => setStartTime(e.target.value)} className="mt-1 w-full rounded-lg border border-kumo-fill bg-kumo-base px-3 py-2" /></label>
              <label className="text-xs text-kumo-subtle">End time<input aria-label="Bulk slot end time" type="time" required value={endTime} onChange={(e) => setEndTime(e.target.value)} className="mt-1 w-full rounded-lg border border-kumo-fill bg-kumo-base px-3 py-2" /></label>
            </div>
            <fieldset><legend className="mb-1 text-xs font-medium text-kumo-subtle">Repeat on</legend><div className="flex flex-wrap gap-3">{['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((day, index) => <label key={day} className="flex items-center gap-1 text-xs"><input type="checkbox" checked={bulkDays.includes(index)} onChange={(e) => setBulkDays((days) => e.target.checked ? [...days, index].sort() : days.filter((n) => n !== index))} />{day}</label>)}</div></fieldset>
            <Button type="submit" variant="primary" size="sm" disabled={busy || !slotExpId || !bulkFromDate || !bulkToDate || bulkDays.length === 0}><CalendarPlusIcon size={14} />Generate availability</Button>
          </form>
          {bulkResult && <p role="status" className="mt-3 text-xs text-emerald-800">{bulkResult}</p>}
        </LayerCard.Primary>
      </LayerCard>
        </>
      )}

      {showGroupsSection && (
      <LayerCard>
        <LayerCard.Secondary className="text-sm font-semibold text-kumo-strong">Group visit requests ({groupRequests.length})</LayerCard.Secondary>
        <LayerCard.Primary className="space-y-3">
          {groupRequests.length === 0 && <p className="text-xs text-kumo-subtle">Group requests for this farm will appear here.</p>}
          {groupRequests.map((item) => {
            const startIso = item.preferredStartDate.slice(0, 10);
            const endIso = item.preferredEndDate.slice(0, 10);
            const requiredDates = enumerateDatesInRange(startIso, endIso);
            const eligibleSlots = slots.filter((slot) => {
              const slotIso = slot.slotDate.slice(0, 10);
              return (
                slot.status === 'OPEN' &&
                slotIso >= startIso &&
                slotIso <= endIso &&
                slot.totalCapacity - slot.bookedSeats >= item.estimatedGuests
              );
            });
            const eligibleDateSet = new Set(eligibleSlots.map((s) => s.slotDate.slice(0, 10)));
            const selectedIds = groupSlotIds[item.id] ?? [];
            const coveredDates = new Set(
              eligibleSlots.filter((s) => selectedIds.includes(s.id)).map((s) => s.slotDate.slice(0, 10)),
            );
            const missingDates = requiredDates.filter((d) => !coveredDates.has(d));
            const unselectedDates = missingDates.filter((d) => eligibleDateSet.has(d));
            const blockedDateDetails = missingDates
              .filter((d) => !eligibleDateSet.has(d))
              .map((d) => {
                const daySlots = slots.filter((s) => s.slotDate.slice(0, 10) === d);
                if (daySlots.length === 0) return `${d} (no slot created)`;
                const openDaySlots = daySlots.filter((s) => s.status === 'OPEN');
                if (openDaySlots.length === 0) {
                  return `${d} (${daySlots[0]?.status.toLowerCase() ?? 'closed'})`;
                }
                const maxRemaining = Math.max(
                  ...openDaySlots.map((s) => Math.max(0, s.totalCapacity - s.bookedSeats)),
                );
                return maxRemaining === 0
                  ? `${d} (full/booked)`
                  : `${d} (only ${maxRemaining} seats left, need ${item.estimatedGuests})`;
              });

            return (
              <div
                key={item.id}
                className="space-y-3 rounded-xl border border-[#e2d8c5] bg-[#FAF9F6] p-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <strong className="text-sm text-[#133822]">
                    {item.programType.replaceAll('_', ' ')} · {item.estimatedGuests} guests
                  </strong>
                  <Badge variant={item.status === 'REQUESTED' ? 'orange' : item.status === 'DECLINED' ? 'neutral' : 'green'}>
                    {item.status.replaceAll('_', ' ')}
                  </Badge>
                </div>
                <p className="text-xs text-[#5d5a52]">
                  Requested dates: {startIso} to {endIso} ({requiredDates.length} day{requiredDates.length === 1 ? '' : 's'})
                  {item.requirements ? ` · ${item.requirements}` : ''}
                </p>

                {item.status === 'REQUESTED' && (
                  <div className="space-y-3 rounded-lg border border-[#e5dccb] bg-[#F2ECE1]/60 p-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-[#133822]">
                        Select availability slots covering all {requiredDates.length} date(s)
                      </span>
                      {missingDates.length === 0 ? (
                        <span className="text-xs font-semibold text-emerald-700">
                          All dates covered
                        </span>
                      ) : unselectedDates.length > 0 ? (
                        <span className="text-xs font-medium text-[#133822]">
                          Unselected (tick below): {unselectedDates.join(', ')}
                        </span>
                      ) : null}
                    </div>

                    {blockedDateDetails.length > 0 && (
                      <div className="rounded-md border border-[#D4652F]/40 bg-[#D4652F]/10 px-2.5 py-2 text-xs text-[#7c3d1e]">
                        <strong className="font-semibold">No open slot available for:</strong>{' '}
                        {blockedDateDetails.join('; ')}. Generate or open slots with at least{' '}
                        {item.estimatedGuests} seats above before quoting (or decline this request).
                      </div>
                    )}

                    {eligibleSlots.length === 0 ? (
                      <p className="text-xs text-[#7c3d1e]">
                        No OPEN slots with at least {item.estimatedGuests} available seats found between {startIso} and {endIso}. Create slots above first.
                      </p>
                    ) : (
                      <div className="grid gap-2 sm:grid-cols-2">
                        {eligibleSlots.map((slot) => {
                          const checked = selectedIds.includes(slot.id);
                          const remaining = slot.totalCapacity - slot.bookedSeats;
                          const exp = experiences.find((e) => e.id === slot.experienceId);
                          return (
                            <label
                              key={slot.id}
                              className={`flex cursor-pointer items-start gap-2 rounded-lg border p-2 text-xs transition ${
                                checked
                                  ? 'border-[#133822] bg-white text-[#133822]'
                                  : 'border-[#ddd3c0] bg-[#FAF9F6] text-[#4b4842]'
                              }`}
                            >
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() => {
                                  const next = checked
                                    ? selectedIds.filter((id) => id !== slot.id)
                                    : [...selectedIds, slot.id];
                                  setGroupSlotIds({ ...groupSlotIds, [item.id]: next });
                                  setConfirmQuoteId(null);
                                }}
                                className="mt-0.5"
                              />
                              <span>
                                <strong className="block">{slot.slotDate.slice(0, 10)} · {slot.startTime}–{slot.endTime}</strong>
                                <span className="text-[#6b665d]">
                                  {exp ? pickBilingualText({ en: exp.titleEn, ta: exp.titleTa }, locale) : 'Experience'} · {remaining}/{slot.totalCapacity} seats open
                                </span>
                              </span>
                            </label>
                          );
                        })}
                      </div>
                    )}

                    <div className="flex flex-wrap items-end gap-2">
                      <label className="text-xs font-medium text-[#133822]">
                        All-inclusive quote total (₹)
                        <input
                          aria-label={`Quote for ${item.programType}`}
                          type="number"
                          min="1"
                          step="0.01"
                          value={quotesInr[item.id] ?? ''}
                          onChange={(e) => {
                            setQuotesInr({ ...quotesInr, [item.id]: e.target.value });
                            setConfirmQuoteId(null);
                          }}
                          className="mt-1 block rounded-lg border border-[#d6ccb9] bg-white px-3 py-2 text-sm"
                        />
                      </label>
                      <label className="min-w-44 flex-1 text-xs font-medium text-[#133822]">
                        Host note
                        <input
                          aria-label="Host note"
                          value={hostNotes[item.id] ?? ''}
                          onChange={(e) => setHostNotes({ ...hostNotes, [item.id]: e.target.value })}
                          className="mt-1 w-full rounded-lg border border-[#d6ccb9] bg-white px-3 py-2 text-sm"
                        />
                      </label>

                      {confirmQuoteId === item.id ? (
                        <div className="flex flex-wrap items-center gap-2">
                          <Button
                            type="button"
                            size="sm"
                            disabled={busy || missingDates.length > 0}
                            onClick={() => void handleGroupResponse(item.id, 'QUOTE')}
                          >
                            Confirm &amp; Send 72h Quote
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            disabled={busy}
                            onClick={() => setConfirmQuoteId(null)}
                          >
                            Cancel
                          </Button>
                        </div>
                      ) : (
                        <Button
                          type="button"
                          size="sm"
                          disabled={busy || missingDates.length > 0 || !quotesInr[item.id]}
                          onClick={() => setConfirmQuoteId(item.id)}
                        >
                          Review &amp; Quote
                        </Button>
                      )}
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={busy}
                        onClick={() => void handleGroupResponse(item.id, 'DECLINE')}
                      >
                        Decline
                      </Button>
                    </div>
                  </div>
                )}

                {item.quotedTotalPaise !== null && (
                  <p className="text-xs font-medium text-[#133822]">
                    All-inclusive quote: ₹{(item.quotedTotalPaise / 100).toFixed(2)}
                    {item.quoteExpiresAt ? ` · Valid until ${new Date(item.quoteExpiresAt).toLocaleString()}` : ''}
                    {item.hostNotes ? ` · ${item.hostNotes}` : ''}
                  </p>
                )}
                {(item.slots?.length ?? 0) > 0 && (
                  <p className="text-xs text-[#5d5a52]">
                    Linked slots: {item.slots?.map((gs) => `${gs.slotDate.slice(0, 10)}${gs.slot ? ` (${gs.slot.startTime}–${gs.slot.endTime})` : ''}`).join(', ')}
                  </p>
                )}
                {item.status === 'QUOTED' && (
                  <div>
                    <Button
                      type="button"
                      size="xs"
                      variant="outline"
                      disabled={busy}
                      onClick={() => void handleGroupResponse(item.id, 'DECLINE')}
                    >
                      Withdraw &amp; Decline Quote
                    </Button>
                  </div>
                )}
                {item.convertedBooking && (
                  <p className="text-xs font-semibold text-emerald-800">
                    Booking: {item.convertedBooking.bookingCode} ({item.convertedBooking.status})
                  </p>
                )}
              </div>
            );
          })}
        </LayerCard.Primary>
      </LayerCard>
      )}

      {showSlotsSection && (
        <>
      <LayerCard>
        <LayerCard.Secondary className="text-sm font-semibold text-kumo-strong">
          Experiences ({experiences.length})
        </LayerCard.Secondary>
        <LayerCard.Primary className="space-y-2 text-xs">
          {experiences.map((exp) => (
            <div
              key={exp.id}
              className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-kumo-fill bg-kumo-elevated p-3"
            >
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-medium text-kumo-strong tabular-nums">
                  {pickBilingualText({ en: exp.titleEn, ta: exp.titleTa }, locale)} · ₹
                  {(exp.pricePerPersonPaise / 100).toFixed(2)}
                </span>
                <Badge variant={exp.isActive ? 'green' : 'neutral'}>
                  {exp.isActive ? 'Active' : 'Inactive'}
                </Badge>
              </div>
              <Button
                type="button"
                size="xs"
                variant="outline"
                disabled={busy}
                onClick={() => handleToggleExperience(exp.id, !exp.isActive)}
              >
                {exp.isActive ? 'Deactivate' : 'Activate'}
              </Button>
            </div>
          ))}
        </LayerCard.Primary>
      </LayerCard>

      <LayerCard>
        <LayerCard.Secondary className="flex flex-wrap items-center justify-between gap-2 text-sm font-semibold text-kumo-strong">
          <div className="flex items-center gap-2">
            <ClockIcon size={16} weight="duotone" className="text-emerald-700" />
            <span>
              Scheduled Slots ({filteredSlots.length}
              {filteredSlots.length !== slots.length ? ` of ${slots.length}` : ''})
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-1.5 text-xs font-normal">
            {(['ALL', 'OPEN', 'FULL', 'PAUSED', 'CANCELLED'] as const).map((st) => (
              <Button
                key={st}
                type="button"
                size="xs"
                variant={slotStatusFilter === st ? 'primary' : 'secondary'}
                onClick={() => setSlotStatusFilter(st)}
              >
                {st === 'ALL'
                  ? 'All'
                  : st === 'OPEN'
                    ? 'Open'
                    : st === 'FULL'
                      ? 'Full'
                      : st === 'PAUSED'
                        ? 'Paused'
                        : 'Cancelled'}
              </Button>
            ))}
            <Button
              type="button"
              size="xs"
              variant={slotUpcomingOnly ? 'primary' : 'outline'}
              onClick={() => setSlotUpcomingOnly((v) => !v)}
            >
              {slotUpcomingOnly ? 'Upcoming Only' : 'Including Past'}
            </Button>
          </div>
        </LayerCard.Secondary>
        <LayerCard.Primary className="space-y-2.5 text-xs">
          {filteredSlots.length === 0 ? (
            <p className="rounded-lg border border-dashed border-kumo-fill bg-kumo-elevated p-4 text-center text-kumo-subtle">
              No scheduled slots match this filter. Switch &ldquo;Upcoming Only&rdquo; or create a new slot above.
            </p>
          ) : (
            <>
              {visibleSlots.map((s) => {
                const slotDateIso = s.slotDate.slice(0, 10);
                const isTodaySlot = slotDateIso === todayIso;
                const activeCount = s.activeBookingCount ?? 0;
                const completedCount = s.completedBookingCount ?? 0;
                const isCompletedVisitSlot = completedCount > 0 && activeCount === 0;
                const isDateLockedSlot = activeCount > 0 || Boolean(s.dateReservedByOtherExperience);
                const canEditSlot = s.status !== 'CANCELLED' && completedCount === 0;
                const canCancelEmptySlot = activeCount === 0 && completedCount === 0 && s.status !== 'CANCELLED';
                const statusBadgeLabel =
                  s.status === 'CANCELLED'
                    ? 'Cancelled'
                    : isCompletedVisitSlot
                      ? 'Visit Completed'
                      : isDateLockedSlot || s.status === 'FULL'
                        ? 'Booked (Date Closed)'
                        : s.status === 'PAUSED'
                          ? 'Paused'
                          : 'Open';
                const statusBadgeVariant =
                  s.status === 'CANCELLED'
                    ? 'red'
                    : isCompletedVisitSlot
                      ? 'neutral'
                      : isDateLockedSlot || s.status === 'FULL' || s.status === 'PAUSED'
                        ? 'orange'
                        : 'green';
                const capacitySummary = isCompletedVisitSlot
                  ? `${s.bookedSeats} guest visited (max ${s.totalCapacity}) · ${completedCount} completed visit(s) · Day closed (1 group/day)`
                  : isDateLockedSlot
                    ? `${s.bookedSeats} of ${s.totalCapacity} seats booked · Farm date exclusive${activeCount > 0 ? ` · ${activeCount} active booking(s)` : ''}`
                    : `${s.bookedSeats}/${s.totalCapacity} seats available`;
                return (
                  <div
                    key={s.id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-kumo-fill bg-kumo-elevated p-3"
                  >
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2 font-medium text-kumo-strong">
                        <span>
                          {pickBilingualText(
                            { en: s.experience.titleEn, ta: s.experience.titleTa },
                            locale
                          )}
                        </span>
                        {isTodaySlot && <Badge variant="green">Today</Badge>}
                        {s.dateReservedByOtherExperience && (
                          <Badge variant="orange">
                            Farm Date Reserved ({s.dateReservedBookingCode || 'Another Booking'})
                          </Badge>
                        )}
                      </div>
                      <div className="font-mono text-[11px] text-kumo-subtle">
                        {slotDateIso} · {s.startTime}–{s.endTime} · {capacitySummary}
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Badge variant={statusBadgeVariant}>
                        {statusBadgeLabel}
                      </Badge>
                      {s.status === 'OPEN' && !isCompletedVisitSlot && !isDateLockedSlot && (
                        <Button
                          type="button"
                          size="xs"
                          variant="outline"
                          disabled={busy}
                          onClick={() => void handleSlotStatus(s.id, 'PAUSED')}
                        >
                          Pause
                        </Button>
                      )}
                      {s.status === 'PAUSED' && (
                        <Button
                          type="button"
                          size="xs"
                          variant="outline"
                          disabled={busy}
                          onClick={() => void handleSlotStatus(s.id, 'OPEN')}
                        >
                          Reopen
                        </Button>
                      )}
                      {canEditSlot && (
                        <Button
                          type="button"
                          size="xs"
                          variant="secondary"
                          disabled={busy}
                          icon={<PencilSimpleIcon size={13} />}
                          onClick={() => openEditSlotModal(s)}
                        >
                          Edit
                        </Button>
                      )}
                      {canCancelEmptySlot && (
                        <Button
                          type="button"
                          size="xs"
                          variant="secondary-destructive"
                          disabled={busy}
                          onClick={() => void handleSlotStatus(s.id, 'CANCELLED')}
                        >
                          Cancel Slot
                        </Button>
                      )}
                    </div>
                  </div>
                );
              })}

              {filteredSlots.length > 10 && (
                <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[11px] text-kumo-subtle">
                  <span>
                    Showing {visibleSlots.length} of {filteredSlots.length} matching slots
                  </span>
                  <div className="flex gap-1.5">
                    {([10, 25, 100] as const).map((cap) => (
                      <Button
                        key={cap}
                        type="button"
                        size="xs"
                        variant={slotDisplayLimit === cap ? 'primary' : 'secondary'}
                        onClick={() => setSlotDisplayLimit(cap)}
                      >
                        {cap === 100 ? 'All' : cap}
                      </Button>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}
        </LayerCard.Primary>
      </LayerCard>
        </>
      )}

      {showBookingsSection && (
      <LayerCard>
        <LayerCard.Secondary className="flex flex-wrap items-center justify-between gap-2 text-sm font-semibold text-kumo-strong">
          <div className="flex items-center gap-2">
            <TicketIcon size={16} weight="duotone" className="text-emerald-700" />
            <span>Farm Bookings ({bookingsPagination?.total ?? bookings.length})</span>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs font-normal">
            <select
              aria-label="Filter farm bookings by stage"
              value={bookingStatusFilter}
              onChange={(e) => {
                setBookingStatusFilter(e.target.value);
                setBookingsNav((prev) => resetCursorNav(prev.limit));
              }}
              className="rounded-lg border border-kumo-fill bg-kumo-base px-2.5 py-1.5 text-xs text-kumo-default"
            >
              <option value="">All Stages</option>
              {BOOKING_STATUSES.map((st) => (
                <option key={st} value={st}>
                  {formatBookingStatusLabel(st)}
                </option>
              ))}
            </select>
            <Input
              size="sm"
              type="text"
              placeholder="Search code, guest, pass..."
              value={bookingSearch}
              onChange={(e) => {
                setBookingSearch(e.target.value);
                setBookingsNav((prev) => resetCursorNav(prev.limit));
              }}
            />
          </div>
        </LayerCard.Secondary>
        <LayerCard.Primary className="space-y-2.5 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-kumo-fill bg-kumo-elevated px-3 py-2">
            <div className="flex flex-wrap gap-1.5">
              <Button
                type="button"
                size="xs"
                variant={!bookingFromDate && !bookingToDate ? 'primary' : 'secondary'}
                onClick={() => {
                  setBookingFromDate('');
                  setBookingToDate('');
                  setBookingsNav((prev) => resetCursorNav(prev.limit));
                }}
              >
                All Dates
              </Button>
              <Button
                type="button"
                size="xs"
                variant={bookingFromDate === todayIso && bookingToDate === todayIso ? 'primary' : 'secondary'}
                onClick={() => {
                  setBookingFromDate(todayIso);
                  setBookingToDate(todayIso);
                  setBookingsNav((prev) => resetCursorNav(prev.limit));
                }}
              >
                Today
              </Button>
              <Button
                type="button"
                size="xs"
                variant={bookingFromDate === todayIso && !bookingToDate ? 'primary' : 'secondary'}
                onClick={() => {
                  setBookingFromDate(todayIso);
                  setBookingToDate('');
                  setBookingsNav((prev) => resetCursorNav(prev.limit));
                }}
              >
                Upcoming
              </Button>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="date"
                aria-label="Filter bookings from date"
                value={bookingFromDate}
                onChange={(e) => {
                  setBookingFromDate(e.target.value);
                  setBookingsNav((prev) => resetCursorNav(prev.limit));
                }}
                className="rounded-lg border border-kumo-fill bg-kumo-base px-2 py-1 text-xs text-kumo-default"
              />
              <span className="text-kumo-subtle">to</span>
              <input
                type="date"
                aria-label="Filter bookings to date"
                value={bookingToDate}
                onChange={(e) => {
                  setBookingToDate(e.target.value);
                  setBookingsNav((prev) => resetCursorNav(prev.limit));
                }}
                className="rounded-lg border border-kumo-fill bg-kumo-base px-2 py-1 text-xs text-kumo-default"
              />
            </div>
          </div>
          {bookings.length > 0 && (
            <Input
              label="Host Cancellation Reason"
              type="text"
              placeholder="Enter reason before cancelling any guest booking..."
              value={hostCancelReason}
              onChange={(e) => setHostCancelReason(e.target.value)}
            />
          )}
          {bookings.length === 0 ? (
            <p className="rounded-lg border border-dashed border-kumo-fill bg-kumo-elevated p-4 text-center text-kumo-subtle">
              No bookings match your current filter.
            </p>
          ) : (
            bookings.map((b) => {
              const visitDateIso = b.slot.slotDate.slice(0, 10);
              const isTodayVisit = visitDateIso === todayIso;
              const arrivalDue = b.status === 'ARRIVAL_RESERVED';
              const latestPay = b.payments?.[0];
              const isClosedBooking =
                b.status === 'CANCELLED' || b.status === 'EXPIRED' || b.status === 'FAILED';
              const isPaidActive = !arrivalDue && !isClosedBooking && latestPay?.status === 'CAPTURED';
              const isRefunded = latestPay?.status === 'REFUNDED' || latestPay?.status === 'PARTIAL_REFUNDED';
              return (
                <div
                  key={b.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-kumo-fill bg-kumo-elevated p-3.5"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2 font-semibold text-kumo-strong tabular-nums">
                      <span className="font-mono">{b.bookingCode}</span>
                      <BookingStatusBadge status={b.status} />
                      {isTodayVisit && <Badge variant="green">Today</Badge>}
                      {arrivalDue && <Badge variant="orange">Pay at Gate Due</Badge>}
                      {isPaidActive && <Badge variant="green">Paid</Badge>}
                      {isRefunded && <Badge variant="neutral">Refunded</Badge>}
                      <span>
                        · {b.customer.fullName || 'Guest'} · {b.guestCount} guest
                        {b.guestCount === 1 ? '' : 's'} · Net ₹
                        {(b.farmerNetPaise / 100).toFixed(2)}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 text-[11px] text-kumo-subtle">
                      <span>
                        {pickBilingualText(
                          { en: b.experience.titleEn, ta: b.experience.titleTa },
                          locale
                        )}
                      </span>
                      <span>·</span>
                      <span className="font-mono">
                        {visitDateIso} {b.slot.startTime}–{b.slot.endTime}
                      </span>
                      {b.qrPass && (
                        <>
                          <span>·</span>
                          <span className="font-mono">
                            Pass {b.qrPass.passCode} ({formatQrPassStatusLabel(b.qrPass.status)})
                          </span>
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
                        onClick={() => void handleOwnerCancel(b)}
                      >
                        Cancel Booking
                      </Button>
                    )}
                  </div>
                </div>
              );
            })
          )}
          <CursorPaginationBar
            itemCount={bookings.length}
            pagination={bookingsPagination}
            nav={bookingsNav}
            loading={loading}
            itemLabel="bookings"
            onChange={setBookingsNav}
          />
        </LayerCard.Primary>
      </LayerCard>
      )}

      {editingSlot && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="edit-slot-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 overflow-y-auto"
          onClick={(e) => {
            if (e.target === e.currentTarget && !busy) setEditingSlot(null);
          }}
        >
          <div className="my-auto w-full max-w-lg rounded-2xl border border-kumo-fill bg-kumo-base shadow-xl">
            <div className="flex items-center justify-between border-b border-kumo-fill px-5 py-4">
              <div>
                <h2 id="edit-slot-modal-title" className="text-base font-semibold text-kumo-strong">
                  Edit Availability Slot
                </h2>
                <p className="text-xs text-kumo-subtle">
                  {editingSlot.slotDate.slice(0, 10)} · {editingSlot.startTime}–{editingSlot.endTime}
                </p>
              </div>
              <Button
                type="button"
                size="xs"
                variant="secondary"
                aria-label="Close slot editor"
                disabled={busy}
                onClick={() => setEditingSlot(null)}
              >
                <XIcon size={15} />
              </Button>
            </div>

            <form onSubmit={(e) => void handleSaveSlotEdit(e)} className="space-y-4 p-5 text-xs">
              {(editingSlot.activeBookingCount ?? 0) > 0 && (
                <ConsoleAlert
                  variant="info"
                  description={`This slot has ${editingSlot.activeBookingCount} active booking(s) (${editingSlot.bookedSeats} booked seats). Package, date, and timing are locked; you can still adjust total guest capacity (>= ${editingSlot.bookedSeats}).`}
                />
              )}

              <div>
                <label
                  htmlFor="edit-slot-experience"
                  className="mb-1 block text-xs font-medium text-kumo-subtle"
                >
                  Experience Package
                </label>
                <select
                  id="edit-slot-experience"
                  value={editSlotExpId}
                  disabled={(editingSlot.activeBookingCount ?? 0) > 0 || busy}
                  onChange={(e) => setEditSlotExpId(e.target.value)}
                  className="w-full rounded-lg border border-kumo-fill bg-kumo-elevated px-3 py-2 text-xs text-kumo-default disabled:opacity-60"
                >
                  {experiences.map((exp) => (
                    <option key={exp.id} value={exp.id}>
                      {pickBilingualText({ en: exp.titleEn, ta: exp.titleTa }, locale)} (min{' '}
                      {exp.minGuests})
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <Input
                  label="Visit Date"
                  type="date"
                  required
                  min={todayIso}
                  disabled={(editingSlot.activeBookingCount ?? 0) > 0 || busy}
                  value={editSlotDate}
                  onChange={(e) => setEditSlotDate(e.target.value)}
                />
                <Input
                  label="Total Capacity (Guests)"
                  type="number"
                  required
                  min={Math.max(1, editingSlot.bookedSeats)}
                  disabled={busy}
                  value={editSlotCapacity}
                  onChange={(e) => setEditSlotCapacity(e.target.value)}
                />
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <Input
                  label="Start Time"
                  type="time"
                  required
                  disabled={(editingSlot.activeBookingCount ?? 0) > 0 || busy}
                  value={editStartTime}
                  onChange={(e) => setEditStartTime(e.target.value)}
                />
                <Input
                  label="End Time"
                  type="time"
                  required
                  disabled={(editingSlot.activeBookingCount ?? 0) > 0 || busy}
                  value={editEndTime}
                  onChange={(e) => setEditEndTime(e.target.value)}
                />
              </div>

              <div className="flex items-center justify-end gap-2 border-t border-kumo-fill pt-3">
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  disabled={busy}
                  onClick={() => setEditingSlot(null)}
                >
                  Cancel
                </Button>
                <Button type="submit" size="sm" variant="primary" loading={busy} disabled={busy}>
                  Save Slot Changes
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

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
