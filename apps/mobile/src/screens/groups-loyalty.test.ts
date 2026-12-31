import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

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

import { saveMobileTokens } from '../lib/session-storage';
import {
  acceptCustomerGroupQuote,
  checkoutCustomerGroupRequest,
  confirmSandboxPayment,
  createCustomerGroupRequest,
  fetchCustomerGroupRequests,
  fetchCustomerLoyaltyAccount,
  linkCustomerGroupBooking,
} from '../mobile-api';

describe('mobile Group Programs and Loyalty APIs', () => {
  const originalFetch = globalThis.fetch;

  beforeEach(async () => {
    vi.clearAllMocks();
    await saveMobileTokens({ accessToken: 'acc-p9b', refreshToken: 'ref-p9b' });
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  it('creates, lists, accepts quote, and links a paid booking for Group Programs', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        status: 201,
        json: async () => ({ id: 'gr-1', status: 'REQUESTED', programType: 'SCHOOL' }),
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => [{ id: 'gr-1', status: 'QUOTED', quotedTotalPaise: 500000 }],
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({ id: 'gr-1', status: 'ACCEPTED' }),
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({ id: 'gr-1', status: 'CONVERTED', convertedBookingId: 'b-99' }),
      });
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    const created = await createCustomerGroupRequest({
      farmId: 'f-1',
      programType: 'SCHOOL',
      preferredStartDate: '2026-12-28',
      preferredEndDate: '2026-12-29',
      estimatedGuests: 30,
      requirements: 'Lunch',
    });
    expect(created.status).toBe('REQUESTED');

    const listed = await fetchCustomerGroupRequests();
    expect(listed[0]?.quotedTotalPaise).toBe(500000);

    const accepted = await acceptCustomerGroupQuote('gr-1');
    expect(accepted.status).toBe('ACCEPTED');

    const linked = await linkCustomerGroupBooking('gr-1', 'b-99');
    expect(linked.status).toBe('CONVERTED');
    expect(linked.convertedBookingId).toBe('b-99');
  });

  it('fetches authoritative customer loyalty balance and ledger entries', async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => ({
        pointsBalance: 150,
        lifetimePoints: 200,
        tier: 'HARVEST',
        entries: [
          {
            id: 'l-1',
            pointsDelta: 150,
            description: 'Completed farm visit',
            createdAt: '2026-12-18T10:00:00Z',
          },
        ],
      }),
    });
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    const loyalty = await fetchCustomerLoyaltyAccount();
    expect(loyalty.pointsBalance).toBe(150);
    expect(loyalty.tier).toBe('HARVEST');
    expect(loyalty.entries).toHaveLength(1);
  });

  it('supports sandbox checkout confirmation and group checkout with selected provider', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        status: 201,
        json: async () => ({
          idempotentReplay: false,
          booking: { id: 'b-grp-1', bookingCode: 'TTPS-GRP-1', status: 'PENDING_PAYMENT', totalPayablePaise: 1000000 },
          payment: { id: 'p-1', provider: 'SANDBOX', status: 'CREATED', providerOrderId: 'sbx_1' },
        }),
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({
          booking: { id: 'b-grp-1', status: 'CONFIRMED' },
          payment: { id: 'p-1', status: 'CAPTURED', provider: 'SANDBOX' },
        }),
      });
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    const checkout = await checkoutCustomerGroupRequest('gr-1', {
      idempotencyKey: 'idem-1',
      provider: 'SANDBOX',
    });
    expect(checkout.payment?.provider).toBe('SANDBOX');
    expect(fetchMock).toHaveBeenNthCalledWith(
      1,
      expect.stringContaining('/customer/group-program-requests/gr-1/checkout'),
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({ idempotencyKey: 'idem-1', provider: 'SANDBOX' }),
      }),
    );

    const settled = await confirmSandboxPayment('b-grp-1', 'CAPTURED');
    expect(settled.payment?.status).toBe('CAPTURED');
    expect(fetchMock).toHaveBeenNthCalledWith(
      2,
      expect.stringContaining('/customer/bookings/b-grp-1/pay-sandbox'),
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({ outcome: 'CAPTURED' }),
      }),
    );
  });
});
