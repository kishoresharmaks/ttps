import { describe, expect, it } from 'vitest';
import { buildAnalyticsReportCsv, AnalyticsReportSummary } from './analytics-report';

const summary: AnalyticsReportSummary = {
  filters: { from: '2026-12-01', to: '2026-12-17', districtId: null },
  generatedAt: '2026-12-17T12:00:00.000Z',
  totals: {
    totalEvents: 3,
    totalViews: 1,
    totalCallClicks: 1,
    totalWhatsappClicks: 1,
    totalContactIntentClicks: 2,
    viewToContactIntentRatio: 2,
  },
  countsByEventType: [{ eventType: 'call_clicked', count: 1, intentOnly: true }],
  countsByDistrict: [],
  dailySeries: [],
  topFarms: [],
  farmsByLifecycleStatus: [{ status: 'PUBLISHED', count: 1 }],
  publishedFarmsByDistrict: [],
  marketplaceOperations: {
    bookingsByStatus: [{ status: 'CONFIRMED', count: 2 }],
    capturedPaymentsCount: 2,
    capturedPaymentsPaise: 1999,
    processedRefundsCount: 0,
    processedRefundsPaise: 0,
    settledPayoutsCount: 1,
    settledPayoutsPaise: 9500,
    payoutDistrictScopeNote: 'Platform-wide',
  },
};

describe('category analytics reports', () => {
  it('exports only the selected category with its period, timezone, and district metadata', () => {
    const csv = buildAnalyticsReportCsv(summary, 'farms');
    expect(csv).toContain('"Farm Network & Verification","2026-12-01","2026-12-17","Asia/Kolkata","all"');
    expect(csv).toContain('"Farm lifecycle","PUBLISHED","1","farms"');
    expect(csv).not.toContain('Captured payments');
    expect(csv).not.toContain('Call clicks');
  });

  it('marks contact clicks as intent and excludes district attribution from global payouts', () => {
    const discovery = buildAnalyticsReportCsv(summary, 'discovery');
    const marketplace = buildAnalyticsReportCsv(summary, 'marketplace');
    expect(discovery).toContain('"Call clicks","Selected period","1","clicks","Contact intent only; not a completed call"');
    expect(marketplace).toContain('"Captured payments","Selected period","19.99","INR"');
    expect(marketplace).toContain('"Settled payouts","Platform-wide","95.00","INR","Platform-wide; payouts are not district-scoped"');
    expect(marketplace).not.toContain('Contact intent only');
  });

  it('neutralizes formula-like values from persisted labels', () => {
    const csv = buildAnalyticsReportCsv({
      ...summary,
      countsByEventType: [{ eventType: '=IMPORTXML("x")', count: 1, intentOnly: false }],
    }, 'discovery');
    expect(csv).toContain(`"'=IMPORTXML(""x"")"`);
  });
});
