'use client';

export interface RevenueDailyPoint {
  date: string;
  bookingCount: number;
  grossPaidPaise: number;
  platformEarnedPaise: number;
  poaPendingPaise: number;
  hostNetPaise: number;
}

export function computeRevenueBarWidth(valuePaise: number, maxPaise: number): number {
  if (valuePaise <= 0 || maxPaise <= 0) return 0;
  return Math.max(2, Math.min(100, Math.round((valuePaise / maxPaise) * 100)));
}

export function summarizeRevenueTrend(series: RevenueDailyPoint[]) {
  return series.reduce(
    (acc, row) => ({
      bookingCount: acc.bookingCount + row.bookingCount,
      grossPaidPaise: acc.grossPaidPaise + row.grossPaidPaise,
      platformEarnedPaise: acc.platformEarnedPaise + row.platformEarnedPaise,
      poaPendingPaise: acc.poaPendingPaise + row.poaPendingPaise,
      hostNetPaise: acc.hostNetPaise + row.hostNetPaise,
    }),
    {
      bookingCount: 0,
      grossPaidPaise: 0,
      platformEarnedPaise: 0,
      poaPendingPaise: 0,
      hostNetPaise: 0,
    }
  );
}

function formatInrCompact(paise: number): string {
  return `₹${(paise / 100).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function RevenueTrendChart({
  series,
  dateFieldLabel,
}: {
  series: RevenueDailyPoint[];
  dateFieldLabel: string;
}) {
  const maxPaid = series.reduce((m, row) => Math.max(m, row.grossPaidPaise, row.platformEarnedPaise), 0);
  const totals = summarizeRevenueTrend(series);
  const visibleRows = series.slice(-14);

  return (
    <figure className="space-y-3" aria-label="Daily Booking Paid vs Platform Earned">
      <figcaption className="flex flex-wrap items-center justify-between gap-2 text-xs text-kumo-subtle">
        <span>
          Grouped by {dateFieldLabel} ({series.length} active day{series.length === 1 ? '' : 's'}
          {series.length > 14 ? ', showing latest 14 days' : ''})
        </span>
        <div className="flex flex-wrap items-center gap-3 tabular-nums">
          <span className="inline-flex items-center gap-1.5 text-kumo-default">
            <span className="h-2.5 w-2.5 rounded-sm bg-slate-700" aria-hidden="true" />
            Booking Paid: <strong>{formatInrCompact(totals.grossPaidPaise)}</strong>
          </span>
          <span className="inline-flex items-center gap-1.5 text-emerald-800">
            <span className="h-2.5 w-2.5 rounded-sm bg-emerald-600" aria-hidden="true" />
            Platform Earned: <strong>{formatInrCompact(totals.platformEarnedPaise)}</strong>
          </span>
        </div>
      </figcaption>

      {visibleRows.length === 0 ? (
        <div className="rounded-lg border border-dashed border-kumo-fill bg-kumo-elevated/60 px-4 py-6 text-center text-xs text-kumo-subtle">
          No committed or paid bookings fall within the selected date range and filters.
        </div>
      ) : (
        <div className="space-y-2.5" role="list" aria-label="Daily revenue comparison">
          {visibleRows.map((row) => {
            const paidPct = computeRevenueBarWidth(row.grossPaidPaise, maxPaid);
            const earnedPct = computeRevenueBarWidth(row.platformEarnedPaise, maxPaid);
            return (
              <div
                key={row.date}
                role="listitem"
                className="rounded-lg border border-kumo-fill bg-kumo-elevated/60 px-3 py-2 text-xs"
              >
                <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="font-mono font-semibold text-kumo-strong">{row.date}</span>
                    <span className="text-[11px] text-kumo-subtle">
                      ({row.bookingCount} booking{row.bookingCount === 1 ? '' : 's'})
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-3 tabular-nums text-[11px]">
                    <span className="text-kumo-default">
                      Paid: <strong>{formatInrCompact(row.grossPaidPaise)}</strong>
                    </span>
                    <span className="text-emerald-800">
                      Earned: <strong>{formatInrCompact(row.platformEarnedPaise)}</strong>
                    </span>
                    {row.poaPendingPaise > 0 && (
                      <span className="text-amber-800">
                        POA Owed: <strong>{formatInrCompact(row.poaPendingPaise)}</strong>
                      </span>
                    )}
                  </div>
                </div>
                <div className="space-y-1">
                  <div className="h-2 w-full overflow-hidden rounded-full bg-kumo-fill/50">
                    <div
                      className="h-full rounded-full bg-slate-700 transition-all"
                      style={{ width: `${paidPct}%` }}
                    />
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-kumo-fill/50">
                    <div
                      className="h-full rounded-full bg-emerald-600 transition-all"
                      style={{ width: `${earnedPct}%` }}
                    />
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </figure>
  );
}
