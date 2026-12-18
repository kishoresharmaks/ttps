export type AnalyticsReportCategory = 'discovery' | 'farms' | 'marketplace';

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
  countsByDistrict: Array<{ districtId: string | null; district: { nameEn: string; nameTa: string } | null; count: number }>;
  dailySeries: Array<{ date: string; searches: number; views: number; contactIntentClicks: number; otherEvents: number; total: number }>;
  topFarms: Array<{ farm: { name: string; nameTa: string | null } | null; metrics: { views: number; contactIntentClicks: number } | null }>;
  farmsByLifecycleStatus: Array<{ status: string; count: number }>;
  publishedFarmsByDistrict: Array<{ districtId: string; district: { nameEn: string; nameTa: string; state: string } | null; count: number }>;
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

export interface AnalyticsReportRow {
  metric: string;
  dimension: string;
  value: string;
  unit: string;
  context: string;
}

function formatInr(paise: number): string {
  return `₹${(paise / 100).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export function buildAnalyticsReportRows(
  summary: AnalyticsReportSummary,
  category: AnalyticsReportCategory,
): AnalyticsReportRow[] {
  if (category === 'discovery') {
    return [
      { metric: 'Tracked events', dimension: 'Selected period', value: String(summary.totals.totalEvents), unit: 'events', context: 'Persisted events' },
      { metric: 'Profile views', dimension: 'Selected period', value: String(summary.totals.totalViews), unit: 'views', context: 'Persisted farm profile views' },
      { metric: 'Contact clicks', dimension: 'Selected period', value: String(summary.totals.totalContactIntentClicks), unit: 'clicks', context: 'Intent only; not a completed call or message' },
      { metric: 'View to contact-intent ratio', dimension: 'Selected period', value: summary.totals.viewToContactIntentRatio?.toFixed(2) ?? '—', unit: 'ratio', context: 'Intent ratio; not a booking conversion rate' },
      ...summary.countsByEventType.map((row) => ({ metric: 'Event type', dimension: row.eventType.replaceAll('_', ' '), value: String(row.count), unit: 'events', context: row.intentOnly ? 'Contact intent only' : 'Persisted event count' })),
      ...summary.dailySeries.map((row) => ({ metric: 'Daily activity', dimension: row.date, value: String(row.total), unit: 'events', context: `Searches ${row.searches}; views ${row.views}; contact clicks ${row.contactIntentClicks} (intent only)` })),
      ...summary.countsByDistrict.map((row) => ({ metric: 'Events by district', dimension: row.district?.nameEn ?? 'Unassigned', value: String(row.count), unit: 'events', context: 'Persisted events' })),
      ...summary.topFarms.map((row) => ({ metric: 'Top farm', dimension: row.farm?.name ?? 'Farm', value: String(row.metrics?.views ?? 0), unit: 'views', context: `${row.metrics?.contactIntentClicks ?? 0} contact clicks (intent only)` })),
    ];
  }

  if (category === 'farms') {
    return [
      ...summary.farmsByLifecycleStatus.map((row) => ({ metric: 'Current lifecycle', dimension: row.status.replaceAll('_', ' '), value: String(row.count), unit: 'farms', context: 'Current snapshot; not a historical period count' })),
      ...summary.publishedFarmsByDistrict.map((row) => ({ metric: 'Published farms', dimension: row.district?.nameEn ?? 'District', value: String(row.count), unit: 'farms', context: 'Current published listing snapshot' })),
    ];
  }

  const operations = summary.marketplaceOperations;
  return [
    ...operations.bookingsByStatus.map((row) => ({ metric: 'Bookings by status', dimension: row.status.replaceAll('_', ' '), value: String(row.count), unit: 'bookings', context: 'Bookings created in selected period' })),
    { metric: 'Captured payments', dimension: 'Selected period', value: formatInr(operations.capturedPaymentsPaise), unit: 'INR', context: `${operations.capturedPaymentsCount} provider-confirmed payments` },
    { metric: 'Processed refunds', dimension: 'Selected period', value: formatInr(operations.processedRefundsPaise), unit: 'INR', context: `${operations.processedRefundsCount} provider-confirmed refunds` },
    { metric: 'Settled payouts', dimension: 'Platform-wide', value: formatInr(operations.settledPayoutsPaise), unit: 'INR', context: operations.payoutDistrictScopeNote },
  ];
}
