import { describe, expect, it } from 'vitest';
import type { MobileBookingItem } from '../mobile-api';
import {
  buildBackendQrPayload,
  canShowViewGatePassButton,
  evaluateBookingQrPassEligibility,
} from './qr-pass';

function makeBooking(overrides: Partial<MobileBookingItem> = {}): MobileBookingItem {
  return {
    id: 'b-qr-1',
    bookingCode: 'TTPS-QR1',
    status: 'CONFIRMED',
    guestCount: 2,
    totalPayablePaise: 150000,
    farm: { name: 'Vayal Farm', nameTa: null, slug: 'vayal-farm' },
    experience: { titleEn: 'Day Visit', titleTa: null },
    slot: { slotDate: '2026-12-26', startTime: '09:00', endTime: '12:00' },
    qrPass: { passCode: 'QR-TTPS-QR1-AABBCC', signature: 'hmac-sig-test', status: 'ISSUED' },
    payments: [
      { id: 'p-1', status: 'CAPTURED', provider: 'RAZORPAY', amountPaise: 150000, currency: 'INR' },
    ],
    review: null,
    ...overrides,
  };
}

describe('mobile QR gate pass eligibility and payload', () => {
  it('builds exact backend-issued QR JSON payload without sensitive fields', () => {
    const payload = buildBackendQrPayload({
      passCode: 'QR-TTPS-QR1-AABBCC',
      signature: 'hmac-sig-test',
    });
    expect(JSON.parse(payload)).toEqual({
      passCode: 'QR-TTPS-QR1-AABBCC',
      signature: 'hmac-sig-test',
    });
  });

  it('marks CONFIRMED+CAPTURED and ARRIVAL_RESERVED passes ACTIVE on or before visit date', () => {
    expect(evaluateBookingQrPassEligibility(makeBooking(), '2026-12-26')).toBe('ACTIVE');

    const arrival = makeBooking({
      status: 'ARRIVAL_RESERVED',
      payments: [{ id: 'p-2', status: 'PENDING_ARRIVAL', provider: 'OFFLINE', amountPaise: 150000, currency: 'INR' }],
    });
    expect(evaluateBookingQrPassEligibility(arrival, '2026-12-20')).toBe('ACTIVE');
  });

  it('blocks active QR for unpaid, missing, expired, revoked, checked-in, cancelled, and refunded states', () => {
    expect(evaluateBookingQrPassEligibility(makeBooking({ status: 'PENDING_PAYMENT' }), '2026-12-20')).toBe('PENDING_PAYMENT');
    expect(evaluateBookingQrPassEligibility(makeBooking({ status: 'CANCELLED' }), '2026-12-20')).toBe('CANCELLED');
    expect(
      evaluateBookingQrPassEligibility(
        makeBooking({
          payments: [{ id: 'p-1', status: 'REFUNDED', provider: 'RAZORPAY', amountPaise: 150000, currency: 'INR' }],
        }),
        '2026-12-20',
      ),
    ).toBe('REFUNDED');
    expect(
      evaluateBookingQrPassEligibility(
        makeBooking({
          payments: [{ id: 'p-1', status: 'INITIATED', provider: 'RAZORPAY', amountPaise: 150000, currency: 'INR' }],
        }),
        '2026-12-20',
      ),
    ).toBe('UNAVAILABLE');
    expect(evaluateBookingQrPassEligibility(makeBooking({ qrPass: null }), '2026-12-20')).toBe('UNAVAILABLE');
    expect(
      evaluateBookingQrPassEligibility(
        makeBooking({ qrPass: { passCode: 'QR-1', signature: 'sig', status: 'REVOKED' } }),
        '2026-12-20',
      ),
    ).toBe('REVOKED');
    expect(evaluateBookingQrPassEligibility(makeBooking({ status: 'CHECKED_IN' }), '2026-12-26')).toBe('CHECKED_IN');
    expect(evaluateBookingQrPassEligibility(makeBooking({ status: 'COMPLETED' }), '2026-12-26')).toBe('COMPLETED');
    expect(evaluateBookingQrPassEligibility(makeBooking(), '2026-12-27')).toBe('EXPIRED');
  });

  it('shows View Gate Pass button only for eligible booking states with qrPass', () => {
    expect(canShowViewGatePassButton(makeBooking())).toBe(true);
    expect(canShowViewGatePassButton(makeBooking({ status: 'PENDING_PAYMENT', qrPass: null }))).toBe(false);
    expect(canShowViewGatePassButton(makeBooking({ status: 'CANCELLED' }))).toBe(false);
    expect(canShowViewGatePassButton(makeBooking({ status: 'CHECKED_IN' }))).toBe(true);
  });
});
