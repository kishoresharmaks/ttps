'use client';

import { SupportedLocale } from '@ttps/shared';
import { useEffect } from 'react';
import { trackPublicAnalyticsEvent } from '../lib/public-api';

export function PublicSearchTracker({
  locale,
  searchQuery,
  districtId,
}: {
  locale: SupportedLocale;
  searchQuery?: string;
  districtId?: string;
}) {
  useEffect(() => {
    if (!searchQuery && !districtId) return;
    trackPublicAnalyticsEvent({
      eventType: 'search',
      locale,
      searchQuery: searchQuery || undefined,
      districtId: districtId || undefined,
    });
  }, [locale, searchQuery, districtId]);

  return null;
}
