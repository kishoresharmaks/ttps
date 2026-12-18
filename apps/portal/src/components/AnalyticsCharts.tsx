'use client';

export interface BarDatum {
  key: string;
  label: string;
  value: number;
  tone?: 'forest' | 'gold' | 'blue' | 'orange' | 'neutral';
}

export interface DailySeriesPoint {
  date: string;
  searches: number;
  views: number;
  contactIntentClicks: number;
  otherEvents: number;
  total: number;
}

const TONE_CLASSES: Record<NonNullable<BarDatum['tone']>, string> = {
  forest: 'bg-emerald-700',
  gold: 'bg-amber-600',
  blue: 'bg-sky-700',
  orange: 'bg-orange-600',
  neutral: 'bg-slate-600',
};

export function computeBarPercent(value: number, maxValue: number): number {
  if (value <= 0 || maxValue <= 0) return 0;
  return Math.max(2, Math.min(100, Math.round((value / maxValue) * 100)));
}

export function summarizeDailySeriesTotals(series: DailySeriesPoint[]): {
  searches: number;
  views: number;
  contactIntentClicks: number;
  otherEvents: number;
  total: number;
} {
  return series.reduce(
    (acc, row) => ({
      searches: acc.searches + row.searches,
      views: acc.views + row.views,
      contactIntentClicks: acc.contactIntentClicks + row.contactIntentClicks,
      otherEvents: acc.otherEvents + row.otherEvents,
      total: acc.total + row.total,
    }),
    { searches: 0, views: 0, contactIntentClicks: 0, otherEvents: 0, total: 0 }
  );
}

export function AnalyticsBarChart({
  title,
  caption,
  items,
  emptyMessage,
}: {
  title: string;
  caption: string;
  items: BarDatum[];
  emptyMessage: string;
}) {
  const maxValue = items.reduce((max, item) => Math.max(max, item.value), 0);
  const sumTotal = items.reduce((sum, item) => sum + item.value, 0);

  return (
    <figure className="space-y-3" aria-label={title}>
      <figcaption className="flex flex-wrap items-baseline justify-between gap-2 text-xs text-kumo-subtle">
        <span>{caption}</span>
        <span className="font-semibold tabular-nums text-kumo-default">Total: {sumTotal}</span>
      </figcaption>

      {items.length === 0 || sumTotal === 0 ? (
        <div className="rounded-lg border border-dashed border-kumo-fill bg-kumo-elevated/60 px-3 py-5 text-center text-xs text-kumo-subtle">
          {emptyMessage}
        </div>
      ) : (
        <div className="space-y-2.5" role="list" aria-label={`${title} breakdown`}>
          {items.map((item) => {
            const pct = computeBarPercent(item.value, maxValue);
            const barColor = TONE_CLASSES[item.tone ?? 'forest'];
            return (
              <div key={item.key} role="listitem" className="space-y-1 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate font-medium text-kumo-default">{item.label}</span>
                  <span className="shrink-0 font-semibold tabular-nums text-kumo-strong">
                    {item.value}
                  </span>
                </div>
                <div className="h-2.5 w-full overflow-hidden rounded-full bg-kumo-fill/50">
                  <div
                    className={`h-full rounded-full transition-all ${barColor}`}
                    style={{ width: `${pct}%` }}
                    role="progressbar"
                    aria-label={item.label}
                    aria-valuenow={item.value}
                    aria-valuemin={0}
                    aria-valuemax={Math.max(1, maxValue)}
                  />
                </div>
              </div>
            );
          })}
        </div>
      )}
    </figure>
  );
}

export function DailyActivityChart({
  series,
  emptyMessage,
}: {
  series: DailySeriesPoint[];
  emptyMessage: string;
}) {
  const maxDaily = series.reduce(
    (max, pt) => Math.max(max, pt.searches + pt.views + pt.contactIntentClicks + pt.otherEvents),
    0
  );
  const totals = summarizeDailySeriesTotals(series);

  if (series.length === 0 || totals.total === 0) {
    return (
      <div className="rounded-lg border border-dashed border-kumo-fill bg-kumo-elevated/60 px-4 py-8 text-center text-xs text-kumo-subtle">
        {emptyMessage}
      </div>
    );
  }

  const width = Math.max(420, series.length * 42);
  const height = 180;
  const chartBottom = 148;
  const chartHeight = 128;

  return (
    <figure className="space-y-3" aria-label="Daily discovery and contact-intent chart">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex flex-wrap items-center gap-4">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-xs bg-sky-700" aria-hidden="true" />
            <span>Searches ({totals.searches})</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-xs bg-emerald-700" aria-hidden="true" />
            <span>Farm Profile Views ({totals.views})</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-xs bg-amber-600" aria-hidden="true" />
            <span>Call/WhatsApp Clicks — Intent Only ({totals.contactIntentClicks})</span>
          </span>
        </div>
        <span className="font-semibold tabular-nums text-kumo-strong">
          Total Events: {totals.total}
        </span>
      </div>

      <div className="overflow-x-auto rounded-lg border border-kumo-fill bg-kumo-base p-2">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="h-44 w-full min-w-[400px]"
          role="img"
          aria-label={`Daily activity across ${series.length} days totaling ${totals.total} events`}
        >
          <line
            x1="0"
            y1={chartBottom}
            x2={width}
            y2={chartBottom}
            stroke="currentColor"
            strokeOpacity="0.15"
          />
          {series.map((pt, idx) => {
            const slotW = width / series.length;
            const barW = Math.min(24, Math.max(10, slotW * 0.56));
            const x = idx * slotW + (slotW - barW) / 2;
            const safeMax = Math.max(1, maxDaily);

            const intentH = (pt.contactIntentClicks / safeMax) * chartHeight;
            const viewsH = (pt.views / safeMax) * chartHeight;
            const searchH = (pt.searches / safeMax) * chartHeight;
            const otherH = (pt.otherEvents / safeMax) * chartHeight;

            const yIntent = chartBottom - intentH;
            const yViews = yIntent - viewsH;
            const ySearch = yViews - searchH;
            const yOther = ySearch - otherH;

            return (
              <g key={pt.date}>
                <title>
                  {`${pt.date}: ${pt.searches} searches, ${pt.views} views, ${pt.contactIntentClicks} contact-intent clicks (${pt.total} total)`}
                </title>
                {pt.contactIntentClicks > 0 && (
                  <rect x={x} y={yIntent} width={barW} height={intentH} fill="#d97706" rx="2" />
                )}
                {pt.views > 0 && (
                  <rect x={x} y={yViews} width={barW} height={viewsH} fill="#047857" rx="2" />
                )}
                {pt.searches > 0 && (
                  <rect x={x} y={ySearch} width={barW} height={searchH} fill="#0369a1" rx="2" />
                )}
                {pt.otherEvents > 0 && (
                  <rect x={x} y={yOther} width={barW} height={otherH} fill="#64748b" rx="2" />
                )}
                <text
                  x={x + barW / 2}
                  y={height - 10}
                  textAnchor="middle"
                  fontSize="9"
                  fill="currentColor"
                  opacity="0.7"
                >
                  {pt.date.slice(5)}
                </text>
              </g>
            );
          })}
        </svg>
      </div>
    </figure>
  );
}
