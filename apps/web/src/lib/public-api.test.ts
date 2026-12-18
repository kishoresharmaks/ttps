import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  CustomerApiError,
  customerApiRequest,
  fetchPublicFarmAvailability,
  fetchPublicFarms,
  getPublicApiBaseUrl,
  resolvePublicMediaUrl,
  resolveSafeCustomerRedirectPath,
} from './public-api';

describe('public-api client helpers', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('resolves relative and absolute media URLs cleanly', () => {
    const base = getPublicApiBaseUrl();
    expect(resolvePublicMediaUrl('/uploads/farms/a.jpg')).toBe(`${base}/uploads/farms/a.jpg`);
    expect(resolvePublicMediaUrl('https://cdn.example.com/x.png')).toBe('https://cdn.example.com/x.png');
  });

  it('fetches public farms with query params and availability paymentOptions', async () => {
    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ items: [], pagination: { page: 1, limit: 18, total: 0, totalPages: 1 } }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        )
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            farmId: 'f-1',
            slug: 'farm-1',
            approvedCapacity: 15,
            paymentOptions: { razorpayEnabled: true, sandboxEnabled: false, offlineEnabled: false },
            experiences: [],
            slots: [],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        )
      );

    await fetchPublicFarms({
      search: 'coconut',
      districtId: 'dist-1',
      categoryCode: 'coconut-orchard',
      hasDining: 'true',
    });
    expect(String(fetchMock.mock.calls[0]?.[0])).toContain(
      '/public/farms?search=coconut&districtId=dist-1&categoryCode=coconut-orchard&hasDining=true'
    );

    const avail = await fetchPublicFarmAvailability('farm-1');
    expect(avail?.paymentOptions?.razorpayEnabled).toBe(true);
    expect(avail?.paymentOptions?.offlineEnabled).toBe(false);
  });

  it('preserves structured code and details on failed customer API requests', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({
          code: 'DUPLICATE_PENDING_BOOKING',
          message: 'Active hold exists',
          details: { existingBooking: { id: 'b-1' } },
        }),
        { status: 409, headers: { 'Content-Type': 'application/json' } }
      )
    );

    await expect(
      customerApiRequest('/customer/bookings', { method: 'POST', body: {} })
    ).rejects.toMatchObject({
      status: 409,
      code: 'DUPLICATE_PENDING_BOOKING',
      message: 'Active hold exists',
      details: { existingBooking: { id: 'b-1' } },
    } satisfies Partial<CustomerApiError>);
  });

  it('rejects protocol-relative and off-origin next redirect targets', () => {
    expect(resolveSafeCustomerRedirectPath('/en/bookings', 'en')).toBe('/en/bookings');
    expect(resolveSafeCustomerRedirectPath('//attacker.example', 'en')).toBe('/en');
    expect(resolveSafeCustomerRedirectPath('/\\attacker.example', 'ta')).toBe('/ta');
    expect(resolveSafeCustomerRedirectPath('https://attacker.example', 'en')).toBe('/en');
    expect(resolveSafeCustomerRedirectPath('javascript:alert(1)', 'en')).toBe('/en');
  });
});
