import { describe, expect, it } from 'vitest';
import { AnalyticsReportSummary, buildAnalyticsReportRows } from './analytics-reports';

const summary: AnalyticsReportSummary = {
  filters: { from: '2026-12-01', to: '2026-12-17', districtId: null },
  generatedAt: '2026-12-17T12:00:00.000Z',
  totals: { totalEvents: 3, totalViews: 1, totalCallClicks: 1, totalWhatsappClicks: 1, totalContactIntentClicks: 2, viewToContactIntentRatio: 2 },
  countsByEventType: [{ eventType: 'call_clicked', count: 1, intentOnly: true }],
  countsByDistrict: [],
  dailySeries: [{ date: '2026-12-17', searches: 1, views: 1, contactIntentClicks: 1, otherEvents: 0, total: 3 }],
  topFarms: [{ farm: { name: 'Orchard', nameTa: null }, metrics: { views: 1, contactIntentClicks: 1 } }],
  farmsByLifecycleStatus: [{ status: 'PUBLISHED', count: 5 }],
  publishedFarmsByDistrict: [],
  marketplaceOperations: {
    bookingsByStatus: [{ status: 'CONFIRMED', count: 2 }],
    capturedPaymentsCount: 2,
    capturedPaymentsPaise: 1999,
    processedRefundsCount: 1,
    processedRefundsPaise: 500,
    settledPayoutsCount: 1,
    settledPayoutsPaise: 9500,
    payoutDistrictScopeNote: 'Payouts are platform-wide.',
  },
};

describe('Analytics report previews', () => {
  it('keeps report categories separate and labels contact activity as intent', () => {
    const discovery = buildAnalyticsReportRows(summary, 'discovery');
    const farms = buildAnalyticsReportRows(summary, 'farms');
    const marketplace = buildAnalyticsReportRows(summary, 'marketplace');

    expect(discovery.some((row) => row.metric === 'Contact clicks' && row.context.includes('Intent only'))).toBe(true);
    expect(farms).toHaveLength(1);
    expect(farms[0]?.context).toContain('Current snapshot');
    expect(marketplace.find((row) => row.metric === 'Captured payments')?.value).toBe('₹19.99');
    expect(marketplace.find((row) => row.metric === 'Settled payouts')?.dimension).toBe('Platform-wide');
  });
});
