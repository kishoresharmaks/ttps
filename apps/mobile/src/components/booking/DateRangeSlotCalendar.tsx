import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { MobileSlotItem } from '../../mobile-api';
import { colors, radius } from '../../theme';

interface DateRangeSlotCalendarProps {
  slots: MobileSlotItem[];
  selectedSlotIds: string[];
  onChangeSlotIds: (nextSlotIds: string[]) => void;
  isSlotBookable: (slot: MobileSlotItem) => boolean;
}

const WEEKDAYS = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];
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

export function formatMobileShortDate(iso: string): string {
  const dt = parseIsoDate(iso);
  return dt.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', timeZone: 'UTC' });
}

export function formatMobileDateRange(
  slotDate: string,
  endSlotDate?: string | null,
  daysCount?: number | null,
): string {
  const start = slotDate.slice(0, 10);
  const end = endSlotDate?.slice(0, 10);
  const days = daysCount && daysCount > 0 ? daysCount : 1;
  if (!end || end === start || days <= 1) {
    return formatMobileShortDate(start);
  }
  return `${formatMobileShortDate(start)} → ${formatMobileShortDate(end)} · ${days} days`;
}

export function DateRangeSlotCalendar({
  slots,
  selectedSlotIds,
  onChangeSlotIds,
  isSlotBookable,
}: DateRangeSlotCalendarProps) {
  const [hint, setHint] = useState<string | null>(null);

  const slotByDate = useMemo(() => {
    const map = new Map<string, MobileSlotItem>();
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

  function handleDayPress(iso: string) {
    const clickedSlot = slotByDate.get(iso);
    if (!clickedSlot || !isSlotBookable(clickedSlot)) return;
    setHint(null);

    if (!startIso || selectedSlotsOrdered.length > 1 || iso <= startIso) {
      onChangeSlotIds([clickedSlot.id]);
      return;
    }

    const startDt = parseIsoDate(startIso);
    const endDt = parseIsoDate(iso);
    const diffDays = Math.round((endDt.getTime() - startDt.getTime()) / 86_400_000);
    if (diffDays <= 0) {
      onChangeSlotIds([clickedSlot.id]);
      return;
    }
    if (diffDays + 1 > 30) {
      setHint('Maximum multi-date booking is 30 consecutive days.');
      return;
    }

    const rangeIds: string[] = [];
    for (let i = 0; i <= diffDays; i += 1) {
      const cur = new Date(startDt.getTime() + i * 86_400_000);
      const curIso = cur.toISOString().slice(0, 10);
      const s = slotByDate.get(curIso);
      if (!s || !isSlotBookable(s)) {
        setHint(`${formatMobileShortDate(curIso)} is unavailable — select consecutive open dates.`);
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
    <View style={styles.wrap}>
      <View style={styles.monthBar}>
        <Pressable onPress={() => shiftMonth(-1)} hitSlop={10} style={styles.navBtn}>
          <Text style={styles.navText}>‹</Text>
        </Pressable>
        <Text style={styles.monthTitle}>
          {MONTHS[viewMonth]} {viewYear}
        </Text>
        <Pressable onPress={() => shiftMonth(1)} hitSlop={10} style={styles.navBtn}>
          <Text style={styles.navText}>›</Text>
        </Pressable>
      </View>

      <View style={styles.weekRow}>
        {WEEKDAYS.map((wd) => (
          <Text key={wd} style={styles.weekLabel}>
            {wd}
          </Text>
        ))}
      </View>

      <View style={styles.grid}>
        {cells.map((cell) => {
          if (!cell.iso || !cell.day) {
            return <View key={cell.key} style={styles.cellWrap} />;
          }
          const slot = slotByDate.get(cell.iso);
          const bookable = Boolean(slot && isSlotBookable(slot));
          const isStart = cell.iso === startIso;
          const isEnd = cell.iso === endIso;
          const isInRange =
            Boolean(startIso && endIso && cell.iso > startIso && cell.iso < endIso);

          return (
            <View key={cell.key} style={styles.cellWrap}>
              <Pressable
                disabled={!bookable}
                onPress={() => handleDayPress(cell.iso!)}
                style={[
                  styles.dayBtn,
                  isStart || isEnd
                    ? styles.dayBtnEdge
                    : isInRange
                      ? styles.dayBtnRange
                      : bookable
                        ? styles.dayBtnOpen
                        : styles.dayBtnOff,
                ]}
              >
                <Text
                  style={[
                    styles.dayText,
                    isStart || isEnd
                      ? styles.dayTextEdge
                      : isInRange
                        ? styles.dayTextRange
                        : bookable
                          ? styles.dayTextOpen
                          : styles.dayTextOff,
                  ]}
                >
                  {cell.day}
                </Text>
              </Pressable>
            </View>
          );
        })}
      </View>

      <View style={styles.footerMeta}>
        <Text style={styles.tipText}>
          Tap 1 date for a day visit, or tap a later date for multi-day stay.
        </Text>
        {selectedSlotsOrdered.length > 1 ? (
          <Pressable
            onPress={() => {
              if (selectedSlotsOrdered[0]) onChangeSlotIds([selectedSlotsOrdered[0].id]);
              setHint(null);
            }}
          >
            <Text style={styles.resetText}>Reset to 1 day</Text>
          </Pressable>
        ) : null}
      </View>

      {hint ? (
        <View style={styles.hintBox}>
          <Text style={styles.hintText}>{hint}</Text>
        </View>
      ) : null}

      {selectedSlotsOrdered.length > 0 ? (
        <View style={styles.summaryBox}>
          <Text style={styles.summaryRange}>
            {formatMobileDateRange(
              selectedSlotsOrdered[0]!.slotDate,
              selectedSlotsOrdered[selectedSlotsOrdered.length - 1]!.slotDate,
              selectedSlotsOrdered.length,
            )}
          </Text>
          <Text style={styles.summarySub}>
            {selectedSlotsOrdered[0]!.startTime}–{selectedSlotsOrdered[0]!.endTime} · up to {minSeats} seats
          </Text>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 10 },
  monthBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  navBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#dfd8c8',
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  navText: { fontSize: 18, fontWeight: '700', color: colors.deepHarvestGreen, lineHeight: 20 },
  monthTitle: { fontSize: 14, fontWeight: '700', color: colors.deepHarvestGreen },
  weekRow: { flexDirection: 'row' },
  weekLabel: {
    width: '14.2857%',
    textAlign: 'center',
    fontSize: 11,
    fontWeight: '600',
    color: colors.textMuted,
  },
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  cellWrap: { width: '14.2857%', padding: 2 },
  dayBtn: {
    height: 38,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dayBtnOpen: { backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#e3dccb' },
  dayBtnRange: { backgroundColor: '#dce8d4' },
  dayBtnEdge: { backgroundColor: colors.deepHarvestGreen },
  dayBtnOff: { backgroundColor: 'transparent' },
  dayText: { fontSize: 13, fontWeight: '600' },
  dayTextOpen: { color: colors.textPrimary },
  dayTextRange: { color: colors.deepHarvestGreen },
  dayTextEdge: { color: '#FFFFFF', fontWeight: '700' },
  dayTextOff: { color: '#c2beb5', textDecorationLine: 'line-through' },
  footerMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    flexWrap: 'wrap',
  },
  tipText: { fontSize: 11, color: colors.textMuted, flex: 1 },
  resetText: { fontSize: 11, fontWeight: '700', color: colors.terracottaAccent },
  hintBox: {
    backgroundColor: '#fff4e5',
    borderRadius: radius.md,
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  hintText: { fontSize: 11, fontWeight: '600', color: '#7c3f00' },
  summaryBox: {
    backgroundColor: '#eef3e8',
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: '#d6e2cd',
    paddingHorizontal: 12,
    paddingVertical: 9,
    gap: 2,
  },
  summaryRange: { fontSize: 13, fontWeight: '700', color: colors.deepHarvestGreen },
  summarySub: { fontSize: 11, fontWeight: '500', color: colors.deepHarvestGreen },
});
