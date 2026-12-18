import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import {
  AnalyticsBarChart,
  DailyActivityChart,
  computeBarPercent,
  summarizeDailySeriesTotals,
} from './AnalyticsCharts';

describe('Admin AnalyticsCharts helpers and rendering', () => {
  it('computes safe bar widths and reconciles daily series totals', () => {
    expect(computeBarPercent(0, 10)).toBe(0);
    expect(computeBarPercent(5, 10)).toBe(50);
    expect(computeBarPercent(1, 500)).toBe(2);

    const totals = summarizeDailySeriesTotals([
      { date: '2026-12-10', searches: 4, views: 10, contactIntentClicks: 3, otherEvents: 1, total: 18 },
      { date: '2026-12-11', searches: 2, views: 5, contactIntentClicks: 1, otherEvents: 0, total: 8 },
    ]);
    expect(totals).toEqual({
      searches: 6,
      views: 15,
      contactIntentClicks: 4,
      otherEvents: 1,
      total: 26,
    });
  });

  it('renders empty state cleanly for zero-data datasets and intent-only legends for series', () => {
    const emptyHtml = renderToStaticMarkup(
      createElement(AnalyticsBarChart, {
        title: 'Farm Lifecycle Statuses',
        caption: 'Snapshot',
        items: [],
        emptyMessage: 'No farms in selected scope',
      })
    );
    expect(emptyHtml).toContain('Total: 0');
    expect(emptyHtml).toContain('No farms in selected scope');

    const chartHtml = renderToStaticMarkup(
      createElement(DailyActivityChart, {
        series: [
          { date: '2026-12-16', searches: 3, views: 7, contactIntentClicks: 2, otherEvents: 0, total: 12 },
        ],
        emptyMessage: 'Empty',
      })
    );
    expect(chartHtml).toContain('Call/WhatsApp Clicks — Intent Only (2)');
    expect(chartHtml).toContain('Total Events: 12');
    expect(chartHtml).toContain('<svg');
  });
});
