import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const secureStoreMap = new Map<string, string>();

vi.mock('expo-secure-store', () => ({
  getItemAsync: vi.fn(async (key: string) => secureStoreMap.get(key) ?? null),
  setItemAsync: vi.fn(async (key: string, value: string) => {
    secureStoreMap.set(key, value);
  }),
  deleteItemAsync: vi.fn(async (key: string) => {
    secureStoreMap.delete(key);
  }),
}));

vi.mock('react-native', () => ({
  Platform: {
    OS: 'android',
    select: (spec: Record<string, unknown>) => spec['android'] ?? spec['default'],
  },
}));

import {
  clearActiveHoldContext,
  readActiveHoldContext,
  saveActiveHoldContext,
} from '../../lib/booking-recovery';
import { saveMobileTokens } from '../../lib/session-storage';
import {
  MobileApiError,
  computeRemainingHoldSeconds,
  createCustomerBooking,
  fetchCustomerBookingById,
  fetchCustomerBookingsPage,
} from '../../mobile-api';

describe('mobile booking holds, 409 conflicts, recovery, and My Bookings API', () => {
  const originalFetch = globalThis.fetch;

  beforeEach(async () => {
    secureStoreMap.clear();
    vi.clearAllMocks();
    await saveMobileTokens({ accessToken: 'acc-test', refreshToken: 'ref-test' });
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  it('computes server-authoritative countdown and handles expired or invalid timestamps', () => {
    const now = Date.UTC(2026, 11, 20, 10, 0, 0);
    const expiresIn15m = new Date(now + 15 * 60_000).toISOString();
    expect(computeRemainingHoldSeconds(expiresIn15m, now)).toBe(900);
    expect(computeRemainingHoldSeconds(expiresIn15m, now, 60_000)).toBe(840);

    const expired = new Date(now - 5_000).toISOString();
    expect(computeRemainingHoldSeconds(expired, now)).toBe(0);
    expect(computeRemainingHoldSeconds(null, now)).toBe(0);
    expect(computeRemainingHoldSeconds('invalid-date', now)).toBe(0);
  });

  it('persists and clears non-sensitive active hold recovery context', async () => {
    await saveActiveHoldContext({
      bookingId: 'b-1',
      farmSlug: 'thatha-coconut',
      farmName: 'Thatha Coconut Farm',
    });
    expect(await readActiveHoldContext()).toEqual({
      bookingId: 'b-1',
      farmSlug: 'thatha-coconut',
      farmName: 'Thatha Coconut Farm',
    });

    await clearActiveHoldContext();
    expect(await readActiveHoldContext()).toBeNull();
  });

  it('creates a booking hold with idempotencyKey and server-calculated pricing', async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce({
      ok: true,
      status: 201,
      json: async () => ({
        idempotentReplay: false,
        booking: {
          id: 'b-123',
          bookingCode: 'TTPS-ABC123',
          status: 'PENDING_PAYMENT',
          slotDate: '2026-12-25',
          expiresAt: '2026-12-20T10:15:00.000Z',
          guestCount: 2,
          subtotalPaise: 150000,
          platformFeePaise: 5000,
          totalPayablePaise: 155000,
          currency: 'INR',
        },
        payment: {
          id: 'p-123',
          status: 'INITIATED',
          provider: 'RAZORPAY',
          amountPaise: 155000,
          currency: 'INR',
        },
      }),
    });

    globalThis.fetch = fetchMock as unknown as typeof fetch;

    const res = await createCustomerBooking({
      farmId: 'f-1',
      experienceId: 'e-1',
      slotId: 's-1',
      guestCount: 2,
      idempotencyKey: 'idem-key-123456',
      provider: 'RAZORPAY',
    });

    expect(res.booking.bookingCode).toBe('TTPS-ABC123');
    expect(res.booking.status).toBe('PENDING_PAYMENT');
    expect(res.booking.totalPayablePaise).toBe(155000);
    expect(JSON.parse(String((fetchMock.mock.calls[0]?.[1] as RequestInit).body))).toMatchObject({
      idempotencyKey: 'idem-key-123456',
      guestCount: 2,
    });
  });

  it('surfaces structured 409 DUPLICATE_PENDING_BOOKING details for hold recovery', async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce({
      ok: false,
      status: 409,
      json: async () => ({
        code: 'DUPLICATE_PENDING_BOOKING',
        message: 'You already have an unpaid reservation (TTPS-OLD1) for this farm.',
        details: {
          existingBooking: {
            id: 'b-existing',
            bookingCode: 'TTPS-OLD1',
            status: 'PENDING_PAYMENT',
            expiresAt: '2026-12-20T10:12:00.000Z',
          },
        },
      }),
    });

    globalThis.fetch = fetchMock as unknown as typeof fetch;

    try {
      await createCustomerBooking({
        farmId: 'f-1',
        experienceId: 'e-1',
        slotId: 's-1',
        guestCount: 1,
        idempotencyKey: 'idem-key-999999',
        provider: 'RAZORPAY',
      });
      expect.unreachable('Expected 409 MobileApiError');
    } catch (err) {
      expect(err).toBeInstanceOf(MobileApiError);
      const apiErr = err as MobileApiError;
      expect(apiErr.status).toBe(409);
      expect(apiErr.code).toBe('DUPLICATE_PENDING_BOOKING');
      expect((apiErr.details?.['existingBooking'] as { id: string }).id).toBe('b-existing');
    }
  });

  it('fetches paginated My Bookings and authoritative booking details', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({
          items: [
            {
              id: 'b-1',
              bookingCode: 'TTPS-1',
              status: 'PENDING_PAYMENT',
              guestCount: 2,
              totalPayablePaise: 120000,
              farm: { name: 'Vayal Farm', nameTa: null },
              experience: { titleEn: 'Walk', titleTa: null },
              slot: { slotDate: '2026-12-25', startTime: '09:00', endTime: '11:00' },
              qrPass: null,
              payments: [{ id: 'p-1', status: 'INITIATED', provider: 'RAZORPAY', amountPaise: 120000, currency: 'INR' }],
              review: null,
            },
          ],
          pagination: { nextCursor: 'cur-b2', prevCursor: null, hasNextPage: true, hasPrevPage: false },
        }),
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({
          id: 'b-1',
          bookingCode: 'TTPS-1',
          status: 'EXPIRED',
          guestCount: 2,
          totalPayablePaise: 120000,
          farm: { name: 'Vayal Farm', nameTa: null, slug: 'vayal-farm' },
          experience: { titleEn: 'Walk', titleTa: null },
          slot: { slotDate: '2026-12-25', startTime: '09:00', endTime: '11:00' },
          qrPass: null,
          payments: [{ id: 'p-1', status: 'FAILED', provider: 'RAZORPAY', amountPaise: 120000, currency: 'INR' }],
          review: null,
        }),
      });

    globalThis.fetch = fetchMock as unknown as typeof fetch;

    const list = await fetchCustomerBookingsPage({ limit: 20 });
    expect(list.items).toHaveLength(1);
    expect(list.pagination.hasNextPage).toBe(true);

    const detail = await fetchCustomerBookingById('b-1');
    expect(detail.status).toBe('EXPIRED');
    expect(detail.payments?.[0]?.status).toBe('FAILED');
  });
});
