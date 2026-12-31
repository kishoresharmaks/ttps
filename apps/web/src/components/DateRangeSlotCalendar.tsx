'use client';

import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useMemo, useState } from 'react';
import type { PublicAvailabilitySlotItem } from '../lib/public-api';

interface DateRangeSlotCalendarProps {
  slots: PublicAvailabilitySlotItem[];
  selectedSlotIds: string[];
  onChangeSlotIds: (nextSlotIds: string[]) => void;
  isSlotBookable: (slot: PublicAvailabilitySlotItem) => boolean;
}

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

function parseIsoDate(iso: string): Date {
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
  return new Date(Date.UTC(y ?? 2026, (m ?? 1) - 1, d ?? 1));
}

function toIsoDate(y: number, mZero: number, d: number): string {
  return `${String(y).padStart(4, '0')}-${String(mZero + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

export function formatShortDate(iso: string): string {
  const dt = parseIsoDate(iso);
  return dt.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    timeZone: 'UTC',
  });
}

export function formatBookingDateRange(
  slotDate: string,
  endSlotDate?: string | null,
  daysCount?: number | null,
): string {
  const start = slotDate.slice(0, 10);
  const end = endSlotDate?.slice(0, 10);
  const days = daysCount && daysCount > 0 ? daysCount : 1;
  if (!end || end === start || days <= 1) {
    return formatShortDate(start);
  }
  return `${formatShortDate(start)} → ${formatShortDate(end)} · ${days} days`;
}

export function DateRangeSlotCalendar({
  slots,
  selectedSlotIds,
  onChangeSlotIds,
  isSlotBookable,
}: DateRangeSlotCalendarProps) {
  const [hint, setHint] = useState<string | null>(null);

  // Map date ISO -> best slot (prefer bookable slot when multiple exist on same day)
  const slotByDate = useMemo(() => {
    const map = new Map<string, PublicAvailabilitySlotItem>();
    for (const s of slots) {
      const iso = s.slotDate.slice(0, 10);
      const existing = map.get(iso);
      if (!existing || (!isSlotBookable(existing) && isSlotBookable(s))) {
        map.set(iso, s);
      }
    }
    return map;
  }, [slots, isSlotBookable]);

  const sortedDates = useMemo(() => Array.from(slotByDate.keys()).sort(), [slotByDate]);

  const selectedSlotsOrdered = useMemo(() => {
    const idSet = new Set(selectedSlotIds);
    return slots
      .filter((s) => idSet.has(s.id))
      .sort((a, b) => a.slotDate.localeCompare(b.slotDate));
  }, [slots, selectedSlotIds]);

  const startIso = selectedSlotsOrdered[0]?.slotDate.slice(0, 10) ?? null;
  const endIso =
    selectedSlotsOrdered.length > 0
      ? selectedSlotsOrdered[selectedSlotsOrdered.length - 1]!.slotDate.slice(0, 10)
      : null;

  const initialAnchor = useMemo(() => {
    const first = startIso ?? sortedDates[0];
    if (first) {
      const dt = parseIsoDate(first);
      return { year: dt.getUTCFullYear(), month: dt.getUTCMonth() };
    }
    const now = new Date();
    return { year: now.getFullYear(), month: now.getMonth() };
  }, [startIso, sortedDates]);

  const [viewYear, setViewYear] = useState(initialAnchor.year);
  const [viewMonth, setViewMonth] = useState(initialAnchor.month);

  const daysInMonth = new Date(Date.UTC(viewYear, viewMonth + 1, 0)).getUTCDate();
  const firstDayWeekday = new Date(Date.UTC(viewYear, viewMonth, 1)).getUTCDay();

  function shiftMonth(delta: number) {
    let m = viewMonth + delta;
    let y = viewYear;
    if (m < 0) {
      m = 11;
      y -= 1;
    } else if (m > 11) {
      m = 0;
      y += 1;
    }
    setViewYear(y);
    setViewMonth(m);
  }

  function handleDayClick(iso: string) {
    const clickedSlot = slotByDate.get(iso);
    if (!clickedSlot || !isSlotBookable(clickedSlot)) return;
    setHint(null);

    // If no start selected, or already a multi-day range, or clicked <= start -> start fresh single-day selection
    if (!startIso || selectedSlotsOrdered.length > 1 || iso <= startIso) {
      onChangeSlotIds([clickedSlot.id]);
      return;
    }

    // Build consecutive date range from startIso to iso
    const startDt = parseIsoDate(startIso);
    const endDt = parseIsoDate(iso);
    const diffDays = Math.round((endDt.getTime() - startDt.getTime()) / 86_400_000);
    if (diffDays <= 0) {
      onChangeSlotIds([clickedSlot.id]);
      return;
    }
    if (diffDays + 1 > 30) {
      setHint('Maximum multi-date booking length is 30 consecutive days.');
      return;
    }

    const rangeIds: string[] = [];
    for (let i = 0; i <= diffDays; i += 1) {
      const cur = new Date(startDt.getTime() + i * 86_400_000);
      const curIso = cur.toISOString().slice(0, 10);
      const s = slotByDate.get(curIso);
      if (!s || !isSlotBookable(s)) {
        setHint(`${formatShortDate(curIso)} is unavailable — select consecutive open dates. Starting from ${formatShortDate(iso)}.`);
        onChangeSlotIds([clickedSlot.id]);
        return;
      }
      rangeIds.push(s.id);
    }

    onChangeSlotIds(rangeIds);
  }

  const cells: Array<{ key: string; iso: string | null; day: number | null }> = [];
  for (let i = 0; i < firstDayWeekday; i += 1) {
    cells.push({ key: `pad-${i}`, iso: null, day: null });
  }
  for (let d = 1; d <= daysInMonth; d += 1) {
    cells.push({ key: `d-${d}`, iso: toIsoDate(viewYear, viewMonth, d), day: d });
  }

  const minSeats =
    selectedSlotsOrdered.length > 0
      ? Math.min(...selectedSlotsOrdered.map((s) => s.remainingSeats))
      : 0;

  return (
    <div className="space-y-2.5">
      <div className="flex items-center justify-between">
        <button
          type="button"
          onClick={() => shiftMonth(-1)}
          aria-label="Previous month"
          className="flex h-7 w-7 items-center justify-center rounded-full border border-[#dfd8c8] bg-white text-[#244B35] hover:bg-[#faf5ea]"
        >
          <ChevronLeft className="h-4 w-4" />
        </button>
        <span className="text-xs font-bold text-[#244B35]">
          {MONTHS[viewMonth]} {viewYear}
        </span>
        <button
          type="button"
          onClick={() => shiftMonth(1)}
          aria-label="Next month"
          className="flex h-7 w-7 items-center justify-center rounded-full border border-[#dfd8c8] bg-white text-[#244B35] hover:bg-[#faf5ea]"
        >
          <ChevronRight className="h-4 w-4" />
        </button>
      </div>

      <div className="grid grid-cols-7 gap-1 text-center text-[10px] font-semibold text-[#717171]">
        {WEEKDAYS.map((wd) => (
          <span key={wd}>{wd}</span>
        ))}
      </div>

      <div className="grid grid-cols-7 gap-1 text-center">
        {cells.map((cell) => {
          if (!cell.iso || !cell.day) {
            return <span key={cell.key} className="h-8" />;
          }
          const slot = slotByDate.get(cell.iso);
          const bookable = Boolean(slot && isSlotBookable(slot));
          const isStart = cell.iso === startIso;
          const isEnd = cell.iso === endIso;
          const isInRange =
            Boolean(startIso && endIso && cell.iso > startIso && cell.iso < endIso);

          return (
            <button
              key={cell.key}
              type="button"
              disabled={!bookable}
              title={
                slot
                  ? bookable
                    ? `${cell.iso} · ${slot.startTime}–${slot.endTime} · ${slot.remainingSeats} seats`
                    : slot.bookedOnDate
                      ? 'Already booked'
                      : slot.completedOnDate
                        ? 'Visit completed'
                        : 'Unavailable'
                  : 'No slot'
              }
              onClick={() => handleDayClick(cell.iso!)}
              className={`h-8 rounded-lg text-[11px] font-semibold tabular-nums transition ${
                isStart || isEnd
                  ? 'bg-[#244B35] text-white shadow-xs'
                  : isInRange
                    ? 'bg-[#dce8d4] text-[#1c3c2a]'
                    : bookable
                      ? 'border border-[#e3dccb] bg-white text-[#222222] hover:border-[#244B35] hover:bg-[#eef3e8]'
                      : 'cursor-not-allowed text-[#c2beb5] line-through'
              }`}
            >
              {cell.day}
            </button>
          );
        })}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] text-[#666666]">
        <span>Tap 1 date for a day visit, or tap a later date for multi-day stay.</span>
        {selectedSlotsOrdered.length > 1 ? (
          <button
            type="button"
            onClick={() => {
              if (selectedSlotsOrdered[0]) onChangeSlotIds([selectedSlotsOrdered[0].id]);
              setHint(null);
            }}
            className="font-semibold text-[#c8640a] hover:underline"
          >
            Reset to 1 day
          </button>
        ) : null}
      </div>

      {hint ? (
        <p className="rounded-lg bg-[#fff4e5] px-2.5 py-1.5 text-[11px] font-medium text-[#7c3f00]">
          {hint}
        </p>
      ) : null}

      {selectedSlotsOrdered.length > 0 ? (
        <div className="flex flex-wrap items-center justify-between gap-1 rounded-lg border border-[#d6e2cd] bg-[#eef3e8] px-2.5 py-1.5 text-[11px] text-[#244B35]">
          <span className="font-bold tabular-nums">
            {formatBookingDateRange(
              selectedSlotsOrdered[0]!.slotDate,
              selectedSlotsOrdered[selectedSlotsOrdered.length - 1]!.slotDate,
              selectedSlotsOrdered.length,
            )}
          </span>
          <span className="tabular-nums text-[10px] font-medium">
            {selectedSlotsOrdered[0]!.startTime}–{selectedSlotsOrdered[0]!.endTime} · up to {minSeats} seats
          </span>
        </div>
      ) : null}
    </div>
  );
}
