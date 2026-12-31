import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('expo-secure-store', () => ({
  getItemAsync: vi.fn(async () => null),
  setItemAsync: vi.fn(async () => undefined),
  deleteItemAsync: vi.fn(async () => undefined),
}));

vi.mock('react-native', () => ({
  Platform: {
    OS: 'android',
    select: (spec: Record<string, unknown>) => spec['android'] ?? spec['default'],
  },
}));
import {
  buildGoogleMapsDirectionsUrl,
  buildPhoneCallUrl,
  buildPublicFarmsQueryString,
  buildWhatsAppUrl,
  fetchMobileCatalogues,
  fetchMobileFarmAvailability,
  fetchMobileFarmBySlug,
  fetchMobileFarmsPage,
  resolveMobileMediaUrl,
} from './mobile-api';

describe('mobile discovery and contact-intent helpers', () => {
  const originalFetch = globalThis.fetch;

  afterEach(() => {
    vi.restoreAllMocks();
    globalThis.fetch = originalFetch;
  });

  it('builds discovery filter query strings including category, group, and cursor pagination', () => {
    expect(
      buildPublicFarmsQueryString({
        search: '  jasmine  ',
        districtId: 'dist-123',
        categoryCode: 'coconut-orchard',
        hasDining: true,
        hasFarmStay: false,
        groupVisitSuitable: true,
        cursor: 'cur-1',
        limit: 10,
      })
    ).toBe(
      'search=jasmine&districtId=dist-123&categoryCode=coconut-orchard&hasDining=true&groupVisitSuitable=true&cursor=cur-1&limit=10'
    );

    expect(resolveMobileMediaUrl('/media/files/farms/1/a.jpg', 'https://api.ttps.test')).toBe(
      'https://api.ttps.test/media/files/farms/1/a.jpg'
    );
    expect(resolveMobileMediaUrl('https://cdn.ttps.test/x.jpg', 'https://api.ttps.test')).toBe(
      'https://cdn.ttps.test/x.jpg'
    );
  });

  it('builds tel, WhatsApp, and Google Maps directions links', () => {
    expect(buildPhoneCallUrl(' +91 9876543210 ')).toBe('tel:+91 9876543210');
    expect(buildWhatsAppUrl('+91 98765-43210')).toBe('https://wa.me/919876543210');
    expect(buildGoogleMapsDirectionsUrl(11.353, 76.7959)).toBe(
      'https://www.google.com/maps/search/?api=1&query=11.353,76.7959'
    );
  });

  it('fetches paginated farms and throws clean error on API failure', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          items: [{ id: 'f1', slug: 'farm-one', name: 'Farm One' }],
          pagination: { nextCursor: 'cur-2', prevCursor: null, hasNextPage: true, hasPrevPage: false, totalCount: 12 },
        }),
      })
      .mockResolvedValueOnce({ ok: false, status: 500 });

    globalThis.fetch = fetchMock as unknown as typeof fetch;

    const page = await fetchMobileFarmsPage({ limit: 10 });
    expect(page.items).toHaveLength(1);
    expect(page.pagination.hasNextPage).toBe(true);
    expect(page.pagination.nextCursor).toBe('cur-2');

    await expect(fetchMobileFarmsPage({ limit: 10 })).rejects.toThrow('Unable to load verified farms');
  });

  it('fetches catalogues, farm detail with missing media, and availability commercial terms', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        json: async () => [
          { id: 'c1', category: 'FARM_CATEGORY', code: 'paddy', labelEn: 'Paddy Farm', labelTa: 'நெல்', sortOrder: 1 },
        ],
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          id: 'f1',
          slug: 'paddy-stay',
          name: 'Paddy Stay',
          media: [],
          activities: [],
          facilities: [],
          foodItems: [],
        }),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          experiences: [{ id: 'e1', titleEn: 'Walk', titleTa: null, pricePerPersonPaise: 50000, durationMinutes: 90 }],
          slots: [],
          commercialTerms: {
            platformFeePaise: 0,
            fullRefundNoticeHours: 24,
            partialRefundNoticeHours: 6,
            partialRefundBps: 5000,
          },
        }),
      });

    globalThis.fetch = fetchMock as unknown as typeof fetch;

    const cats = await fetchMobileCatalogues();
    expect(cats[0]?.code).toBe('paddy');

    const detail = await fetchMobileFarmBySlug('paddy-stay');
    expect(detail.media).toEqual([]);

    const avail = await fetchMobileFarmAvailability('paddy-stay');
    expect(avail.commercialTerms?.fullRefundNoticeHours).toBe(24);
  });
});
