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

import {
  canCancelBooking,
  canReviewBooking,
  describeRefundStatus,
  hasRefundRecord,
} from './booking-lifecycle';
import { saveMobileTokens } from './session-storage';
import {
  MobileApiError,
  MobileBookingItem,
  cancelCustomerBooking,
  submitCustomerBookingReview,
} from '../mobile-api';

function makeBooking(overrides: Partial<MobileBookingItem> = {}): MobileBookingItem {
  return {
    id: 'b-life-1',
    bookingCode: 'TTPS-LIFE1',
    status: 'CONFIRMED',
    guestCount: 2,
    totalPayablePaise: 150000,
    farm: { name: 'Vayal Farm', nameTa: null, slug: 'vayal-farm' },
    experience: { titleEn: 'Day Visit', titleTa: null },
    slot: { slotDate: '2026-12-26', startTime: '09:00', endTime: '12:00' },
    qrPass: null,
    payments: [{ id: 'p-1', status: 'CAPTURED', provider: 'RAZORPAY', amountPaise: 150000, currency: 'INR' }],
    refunds: [],
    review: null,
    ...overrides,
  };
}

describe('mobile cancellation, refund status, and verified review lifecycle', () => {
  const originalFetch = globalThis.fetch;

  beforeEach(async () => {
    vi.clearAllMocks();
    await saveMobileTokens({ accessToken: 'acc-life', refreshToken: 'ref-life' });
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  it('evaluates cancellation, review, and refund eligibility accurately', () => {
    expect(canCancelBooking(makeBooking({ status: 'PENDING_PAYMENT' }))).toBe(true);
    expect(canCancelBooking(makeBooking({ status: 'ARRIVAL_RESERVED' }))).toBe(true);
    expect(canCancelBooking(makeBooking({ status: 'CONFIRMED' }))).toBe(true);
    expect(canCancelBooking(makeBooking({ status: 'CHECKED_IN' }))).toBe(false);
    expect(canCancelBooking(makeBooking({ status: 'COMPLETED' }))).toBe(false);
    expect(canCancelBooking(makeBooking({ status: 'CANCELLED' }))).toBe(false);

    expect(canReviewBooking(makeBooking({ status: 'CONFIRMED' }))).toBe(false);
    expect(canReviewBooking(makeBooking({ status: 'CHECKED_IN' }))).toBe(false);
    expect(canReviewBooking(makeBooking({ status: 'COMPLETED' }))).toBe(true);
    expect(
      canReviewBooking(
        makeBooking({ status: 'COMPLETED', review: { id: 'r-1', rating: 5, comment: 'Great' } }),
      ),
    ).toBe(false);

    expect(hasRefundRecord(makeBooking())).toBe(false);
    expect(
      hasRefundRecord(
        makeBooking({
          refunds: [
            {
              id: 'ref-1',
              amountPaise: 150000,
              status: 'REQUESTED',
              createdAt: '2026-12-18T10:00:00Z',
              updatedAt: '2026-12-18T10:00:00Z',
            },
          ],
        }),
      ),
    ).toBe(true);
  });

  it('describes all backend refund lifecycle statuses distinctly', () => {
    expect(describeRefundStatus('REQUESTED').label).toBe('Refund Requested');
    expect(describeRefundStatus('APPROVED').label).toBe('Refund Processing');
    expect(describeRefundStatus('PROCESSED').label).toBe('Refund Successful');
    expect(describeRefundStatus('FAILED').label).toBe('Refund Failed');
    expect(describeRefundStatus('REJECTED').label).toBe('Refund Rejected');
    expect(describeRefundStatus('UNKNOWN_X').tone).toBe('neutral');
  });

  it('submits cancellation and distinguishes cancelled booking from pending refund + handles 409', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({
          booking: makeBooking({ status: 'CANCELLED' }),
          refund: {
            id: 'rf-1',
            amountPaise: 150000,
            status: 'REQUESTED',
            reason: 'Change of travel plans',
            createdAt: '2026-12-18T10:00:00Z',
            updatedAt: '2026-12-18T10:00:00Z',
          },
        }),
      })
      .mockResolvedValueOnce({
        ok: false,
        status: 409,
        json: async () => ({
          code: 'BOOKING_NOT_CANCELLABLE',
          message: 'Booking in status CANCELLED cannot be cancelled',
        }),
      });
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    const cancelled = await cancelCustomerBooking('b-life-1', 'Change of travel plans');
    expect(cancelled.booking.status).toBe('CANCELLED');
    expect(cancelled.refund?.status).toBe('REQUESTED');

    await expect(cancelCustomerBooking('b-life-1', 'Duplicate cancel')).rejects.toMatchObject({
      status: 409,
      code: 'BOOKING_NOT_CANCELLABLE',
    } satisfies Partial<MobileApiError>);
  });

  it('submits verified review and rejects duplicate review 409', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        status: 201,
        json: async () => ({
          id: 'rev-1',
          rating: 5,
          comment: 'Peaceful farm visit',
          moderationStatus: 'PUBLISHED',
        }),
      })
      .mockResolvedValueOnce({
        ok: false,
        status: 409,
        json: async () => ({
          code: 'BOOKING_ALREADY_REVIEWED',
          message: 'A review has already been submitted for this booking',
        }),
      });
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    const review = await submitCustomerBookingReview('b-life-1', {
      rating: 5,
      comment: 'Peaceful farm visit',
    });
    expect(review.rating).toBe(5);
    expect(review.moderationStatus).toBe('PUBLISHED');

    await expect(
      submitCustomerBookingReview('b-life-1', { rating: 4 }),
    ).rejects.toMatchObject({
      status: 409,
      code: 'BOOKING_ALREADY_REVIEWED',
    } satisfies Partial<MobileApiError>);
  });
});
