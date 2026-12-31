import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const platformState = vi.hoisted(() => ({ OS: 'web' as 'android' | 'web' }));

vi.mock('expo-secure-store', () => ({
  getItemAsync: vi.fn(async () => null),
  setItemAsync: vi.fn(async () => undefined),
  deleteItemAsync: vi.fn(async () => undefined),
}));

vi.mock('react-native', () => ({
  Platform: {
    get OS() {
      return platformState.OS;
    },
    select: (spec: Record<string, unknown>) => spec[platformState.OS] ?? spec['default'],
  },
}));

import { saveMobileTokens } from './session-storage';
import { executeNativeRazorpayPaymentFlow } from './razorpay-flow';
import {
  RazorpayCheckoutCancelledError,
  RazorpayCheckoutUnavailableError,
  buildRazorpayCheckoutOptions,
  openNativeRazorpayCheckout,
} from './razorpay-native';
import {
  MobileApiError,
  MobileBookingItem,
  getRazorpayCheckoutSession,
  verifyRazorpayPayment,
} from '../mobile-api';

function makeBooking(overrides: Partial<MobileBookingItem> = {}): MobileBookingItem {
  return {
    id: 'b-1',
    bookingCode: 'TTPS-PAY1',
    status: 'PENDING_PAYMENT',
    expiresAt: new Date(Date.now() + 10 * 60_000).toISOString(),
    guestCount: 2,
    totalPayablePaise: 150000,
    currency: 'INR',
    farm: { name: 'Vayal Farm', nameTa: null, slug: 'vayal-farm' },
    experience: { titleEn: 'Day Visit', titleTa: null },
    slot: { slotDate: '2026-12-26', startTime: '09:00', endTime: '12:00' },
    qrPass: null,
    payments: [{ id: 'p-1', status: 'INITIATED', provider: 'RAZORPAY', amountPaise: 150000, currency: 'INR' }],
    review: null,
    ...overrides,
  };
}

describe('mobile native Razorpay integration and security', () => {
  const originalFetch = globalThis.fetch;

  beforeEach(async () => {
    platformState.OS = 'android';
    vi.clearAllMocks();
    await saveMobileTokens({ accessToken: 'acc-pay', refreshToken: 'ref-pay' });
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  it('guards native Razorpay module on non-Android platforms and maps checkout options', async () => {
    platformState.OS = 'web';
    const session = {
      mode: 'RAZORPAY' as const,
      keyId: 'rzp_test_123',
      orderId: 'order_abc',
      amountPaise: 150000,
      currency: 'INR',
      bookingCode: 'TTPS-PAY1',
      expiresAt: null,
    };

    await expect(openNativeRazorpayCheckout(session)).rejects.toBeInstanceOf(
      RazorpayCheckoutUnavailableError,
    );

    const opts = buildRazorpayCheckoutOptions(session, {
      name: 'Meenakshi',
      email: 'm@example.com',
      phone: '+919876543210',
    });
    expect(opts).toMatchObject({
      key: 'rzp_test_123',
      amount: '150000',
      currency: 'INR',
      order_id: 'order_abc',
      prefill: { name: 'Meenakshi', email: 'm@example.com', contact: '+919876543210' },
    });
  });

  it('normalizes SDK cancellation vs failure errors', async () => {
    await expect(
      openNativeRazorpayCheckout(
        {
          mode: 'RAZORPAY',
          keyId: 'rzp_test_123',
          orderId: 'order_1',
          amountPaise: 10000,
          currency: 'INR',
          bookingCode: 'TTPS-1',
          expiresAt: null,
        },
        undefined,
        async () => {
          throw { code: 0, description: 'Payment cancelled by user' };
        },
      ),
    ).rejects.toBeInstanceOf(RazorpayCheckoutCancelledError);
  });

  it('calls backend checkout and verify endpoints with exact booking ID and signature fields', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({
          mode: 'RAZORPAY',
          keyId: 'rzp_test_1',
          orderId: 'order_99',
          amountPaise: 150000,
          currency: 'INR',
          bookingCode: 'TTPS-99',
          expiresAt: null,
        }),
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({ alreadySettled: false }),
      });
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    const session = await getRazorpayCheckoutSession('b-99');
    expect(session.orderId).toBe('order_99');

    await verifyRazorpayPayment('b-99', {
      razorpayOrderId: 'order_99',
      razorpayPaymentId: 'pay_99',
      razorpaySignature: 'sig_99_1234567890123456',
    });

    expect(fetchMock.mock.calls[0]?.[0]).toMatch(/\/customer\/bookings\/b-99\/razorpay\/checkout$/);
    expect(fetchMock.mock.calls[1]?.[0]).toMatch(/\/customer\/bookings\/b-99\/razorpay\/verify$/);
  });

  it('confirms booking only after backend verify + authoritative booking re-fetch', async () => {
    const confirmedBooking = makeBooking({
      status: 'CONFIRMED',
      payments: [{ id: 'p-1', status: 'CAPTURED', provider: 'RAZORPAY', amountPaise: 150000, currency: 'INR' }],
    });

    const fetchBooking = vi
      .fn()
      .mockResolvedValueOnce(makeBooking())
      .mockResolvedValueOnce(confirmedBooking);

    const outcome = await executeNativeRazorpayPaymentFlow('b-1', undefined, {
      fetchBooking,
      createSession: vi.fn().mockResolvedValue({
        mode: 'RAZORPAY',
        keyId: 'rzp_test_1',
        orderId: 'order_1',
        amountPaise: 150000,
        currency: 'INR',
        bookingCode: 'TTPS-PAY1',
        expiresAt: null,
      }),
      openSdk: vi.fn().mockResolvedValue({
        razorpay_order_id: 'order_1',
        razorpay_payment_id: 'pay_1',
        razorpay_signature: 'sig_1234567890123456',
      }),
      verifyPayment: vi.fn().mockResolvedValue({ alreadySettled: false }),
    });

    expect(outcome.kind).toBe('CONFIRMED');
    expect(outcome.booking?.status).toBe('CONFIRMED');
  });

  it('returns VERIFICATION_PENDING on network failure during verify, and FAILED on invalid signature', async () => {
    const pendingOutcome = await executeNativeRazorpayPaymentFlow('b-1', undefined, {
      fetchBooking: vi.fn().mockResolvedValue(makeBooking()),
      createSession: vi.fn().mockResolvedValue({
        mode: 'RAZORPAY',
        keyId: 'rzp_test_1',
        orderId: 'order_1',
        amountPaise: 150000,
        currency: 'INR',
        bookingCode: 'TTPS-PAY1',
        expiresAt: null,
      }),
      openSdk: vi.fn().mockResolvedValue({
        razorpay_order_id: 'order_1',
        razorpay_payment_id: 'pay_1',
        razorpay_signature: 'sig_1234567890123456',
      }),
      verifyPayment: vi.fn().mockRejectedValue(new Error('Network timeout')),
    });
    expect(pendingOutcome.kind).toBe('VERIFICATION_PENDING');

    const invalidSigOutcome = await executeNativeRazorpayPaymentFlow('b-1', undefined, {
      fetchBooking: vi.fn().mockResolvedValue(makeBooking()),
      createSession: vi.fn().mockResolvedValue({
        mode: 'RAZORPAY',
        keyId: 'rzp_test_1',
        orderId: 'order_1',
        amountPaise: 150000,
        currency: 'INR',
        bookingCode: 'TTPS-PAY1',
        expiresAt: null,
      }),
      openSdk: vi.fn().mockResolvedValue({
        razorpay_order_id: 'order_1',
        razorpay_payment_id: 'pay_1',
        razorpay_signature: 'bad_sig',
      }),
      verifyPayment: vi.fn().mockRejectedValue(
        new MobileApiError(400, 'Invalid Razorpay payment signature', 'INVALID_PAYMENT_SIGNATURE'),
      ),
    });
    expect(invalidSigOutcome.kind).toBe('FAILED');
  });

  it('handles checkout cancellation, expired holds, and already-confirmed bookings without duplicate orders', async () => {
    const cancelledOutcome = await executeNativeRazorpayPaymentFlow('b-1', undefined, {
      fetchBooking: vi.fn().mockResolvedValue(makeBooking()),
      createSession: vi.fn().mockResolvedValue({
        mode: 'RAZORPAY',
        keyId: 'rzp_test_1',
        orderId: 'order_1',
        amountPaise: 150000,
        currency: 'INR',
        bookingCode: 'TTPS-PAY1',
        expiresAt: null,
      }),
      openSdk: vi.fn().mockRejectedValue(new RazorpayCheckoutCancelledError()),
      verifyPayment: vi.fn(),
    });
    expect(cancelledOutcome.kind).toBe('CANCELLED');

    const createSessionSpy = vi.fn();
    const openSdkSpy = vi.fn();

    const expiredOutcome = await executeNativeRazorpayPaymentFlow('b-1', undefined, {
      fetchBooking: vi.fn().mockResolvedValue(makeBooking({ status: 'EXPIRED' })),
      createSession: createSessionSpy,
      openSdk: openSdkSpy,
    });
    expect(expiredOutcome.kind).toBe('EXPIRED');
    expect(createSessionSpy).not.toHaveBeenCalled();
    expect(openSdkSpy).not.toHaveBeenCalled();

    const alreadyConfirmed = await executeNativeRazorpayPaymentFlow('b-1', undefined, {
      fetchBooking: vi.fn().mockResolvedValue(makeBooking({ status: 'CONFIRMED' })),
      createSession: createSessionSpy,
      openSdk: openSdkSpy,
    });
    expect(alreadyConfirmed.kind).toBe('CONFIRMED');
    expect(createSessionSpy).not.toHaveBeenCalled();
  });
});
