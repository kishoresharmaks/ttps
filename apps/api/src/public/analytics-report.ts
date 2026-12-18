import { escapeAnalyticsCsvCell } from './analytics-csv';

export const ANALYTICS_REPORT_CATEGORIES = ['overview', 'discovery', 'farms', 'marketplace'] as const;
export type AnalyticsReportCategory = (typeof ANALYTICS_REPORT_CATEGORIES)[number];

export interface AnalyticsReportSummary {
  filters: { from: string; to: string; districtId: string | null };
  generatedAt: string;
  totals: {
    totalEvents: number;
    totalViews: number;
    totalCallClicks: number;
    totalWhatsappClicks: number;
    totalContactIntentClicks: number;
    viewToContactIntentRatio: number | null;
  };
  countsByEventType: Array<{ eventType: string; count: number; intentOnly: boolean }>;
  countsByDistrict: Array<{
    districtId: string | null;
    district: { nameEn: string; nameTa: string } | null;
    count: number;
  }>;
  dailySeries: Array<{
    date: string;
    searches: number;
    views: number;
    contactIntentClicks: number;
    otherEvents: number;
    total: number;
  }>;
  topFarms: Array<{
    farm: { name: string; nameTa: string | null } | null;
    count: number;
    metrics: { views: number; contactIntentClicks: number } | null;
  }>;
  farmsByLifecycleStatus: Array<{ status: string; count: number }>;
  publishedFarmsByDistrict: Array<{
    districtId: string;
    district: { nameEn: string; nameTa: string; state: string } | null;
    count: number;
  }>;
  marketplaceOperations: {
    bookingsByStatus: Array<{ status: string; count: number }>;
    capturedPaymentsCount: number;
    capturedPaymentsPaise: number;
    processedRefundsCount: number;
    processedRefundsPaise: number;
    settledPayoutsCount: number;
    settledPayoutsPaise: number;
    payoutDistrictScopeNote: string;
  };
}

type CsvRow = [string, string, string, string, string, string, string, string, string, string];

function paiseToInr(paise: number): string {
  const whole = Math.trunc(paise / 100);
  const fraction = String(Math.abs(paise % 100)).padStart(2, '0');
  return `${whole}.${fraction}`;
}

export function buildAnalyticsReportCsv(
  summary: AnalyticsReportSummary,
  category: AnalyticsReportCategory,
): string {
  const labels: Record<AnalyticsReportCategory, string> = {
    overview: 'Analytics Overview',
    discovery: 'Discovery & Contact Intent',
    farms: 'Farm Network & Verification',
    marketplace: 'Bookings & Payments',
  };
  const rows: CsvRow[] = [[
    'report', 'period_from', 'period_to', 'timezone', 'district_id',
    'metric', 'dimension', 'value', 'unit', 'meaning',
  ]];
  const add = (metric: string, dimension: string, value: string | number, unit: string, meaning: string) => {
    rows.push([
      labels[category], summary.filters.from, summary.filters.to, 'Asia/Kolkata',
      summary.filters.districtId ?? 'all', metric, dimension, String(value), unit, meaning,
    ]);
  };

  if (category === 'overview' || category === 'discovery') {
    add('Tracked events', 'Selected period', summary.totals.totalEvents, 'events', 'Persisted analytics events');
    add('Farm profile views', 'Selected period', summary.totals.totalViews, 'views', 'Persisted farm profile view events');
    add('Call clicks', 'Selected period', summary.totals.totalCallClicks, 'clicks', 'Contact intent only; not a completed call');
    add('WhatsApp clicks', 'Selected period', summary.totals.totalWhatsappClicks, 'clicks', 'Contact intent only; not a completed message');
    add('Contact intent clicks', 'Selected period', summary.totals.totalContactIntentClicks, 'clicks', 'Call and WhatsApp button clicks only');
    add('View to contact-intent ratio', 'Selected period', summary.totals.viewToContactIntentRatio ?? '', 'ratio', 'Intent ratio; not a booking conversion rate');
    for (const event of summary.countsByEventType) {
      add('Events by type', event.eventType, event.count, 'events', event.intentOnly ? 'Contact intent only' : 'Persisted event count');
    }
    for (const point of summary.dailySeries) {
      add('Daily total', point.date, point.total, 'events', 'Asia/Kolkata calendar day');
      add('Daily searches', point.date, point.searches, 'events', 'Persisted search events');
      add('Daily profile views', point.date, point.views, 'events', 'Persisted profile views');
      add('Daily contact intent', point.date, point.contactIntentClicks, 'clicks', 'Call and WhatsApp clicks only');
    }
    for (const district of summary.countsByDistrict) {
      add('Events by district', district.district?.nameEn ?? 'Unassigned', district.count, 'events', 'Persisted event count');
    }
    for (const farm of summary.topFarms) {
      add('Top farm views', farm.farm?.name ?? 'Farm', farm.metrics?.views ?? 0, 'views', 'Persisted profile views');
      add('Top farm contact intent', farm.farm?.name ?? 'Farm', farm.metrics?.contactIntentClicks ?? 0, 'clicks', 'Call and WhatsApp clicks only');
    }
  }

  if (category === 'overview' || category === 'farms') {
    for (const item of summary.farmsByLifecycleStatus) {
      add('Farm lifecycle', item.status, item.count, 'farms', 'Current snapshot; not a historical period count');
    }
    for (const item of summary.publishedFarmsByDistrict) {
      add('Published farms', item.district?.nameEn ?? 'District', item.count, 'farms', 'Current published listing snapshot');
    }
  }

  if (category === 'overview' || category === 'marketplace') {
    for (const item of summary.marketplaceOperations.bookingsByStatus) {
      add('Bookings by status', item.status, item.count, 'bookings', 'Bookings created in selected period');
    }
    add('Captured payments', 'Selected period', paiseToInr(summary.marketplaceOperations.capturedPaymentsPaise), 'INR', 'Provider-confirmed captured amount');
    add('Captured payment count', 'Selected period', summary.marketplaceOperations.capturedPaymentsCount, 'payments', 'Provider-confirmed captured payments');
    add('Processed refunds', 'Selected period', paiseToInr(summary.marketplaceOperations.processedRefundsPaise), 'INR', 'Provider-confirmed processed refund amount');
    add('Processed refund count', 'Selected period', summary.marketplaceOperations.processedRefundsCount, 'refunds', 'Provider-confirmed processed refunds');
    add('Settled payouts', 'Platform-wide', paiseToInr(summary.marketplaceOperations.settledPayoutsPaise), 'INR', 'Platform-wide; payouts are not district-scoped');
    add('Settled payout count', 'Platform-wide', summary.marketplaceOperations.settledPayoutsCount, 'payouts', 'Platform-wide; payouts are not district-scoped');
  }

  return rows.map((row) => row.map(escapeAnalyticsCsvCell).join(',')).join('\r\n');
}
