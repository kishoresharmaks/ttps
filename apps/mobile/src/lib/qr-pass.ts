import { todayInIndia } from '@ttps/shared';
import type { MobileBookingItem } from '../mobile-api';

export type QrPassEligibilityState =
  | 'ACTIVE'
  | 'CHECKED_IN'
  | 'COMPLETED'
  | 'EXPIRED'
  | 'REVOKED'
  | 'CANCELLED'
  | 'REFUNDED'
  | 'PENDING_PAYMENT'
  | 'UNAVAILABLE';

export function evaluateBookingQrPassEligibility(
  booking: MobileBookingItem,
  todayIso: string = todayInIndia(),
): QrPassEligibilityState {
  const latestPaymentStatus = booking.payments?.[0]?.status;

  if (booking.status === 'CANCELLED') return 'CANCELLED';
  if (latestPaymentStatus === 'REFUNDED') return 'REFUNDED';
  if (booking.status === 'EXPIRED' || booking.status === 'FAILED') return 'EXPIRED';
  if (booking.status === 'PENDING_PAYMENT') return 'PENDING_PAYMENT';

  const pass = booking.qrPass;
  if (!pass || !pass.passCode || !pass.signature) {
    return 'UNAVAILABLE';
  }

  if (pass.status === 'REVOKED' || pass.status === 'CANCELLED') {
    return 'REVOKED';
  }
  if (booking.status === 'CHECKED_IN' || pass.status === 'CHECKED_IN') {
    return 'CHECKED_IN';
  }
  if (booking.status === 'COMPLETED' || pass.status === 'CHECKED_OUT') {
    return 'COMPLETED';
  }

  const slotDateIso = booking.slot.slotDate.slice(0, 10);
  if (slotDateIso && slotDateIso < todayIso) {
    return 'EXPIRED';
  }

  if (
    pass.status === 'ISSUED' &&
    ((booking.status === 'CONFIRMED' && latestPaymentStatus === 'CAPTURED') ||
      booking.status === 'ARRIVAL_RESERVED')
  ) {
    return 'ACTIVE';
  }

  return 'UNAVAILABLE';
}

export function canShowViewGatePassButton(booking: MobileBookingItem): boolean {
  if (!booking.qrPass) return false;
  return (
    booking.status === 'CONFIRMED' ||
    booking.status === 'ARRIVAL_RESERVED' ||
    booking.status === 'CHECKED_IN' ||
    booking.status === 'COMPLETED'
  );
}

export function buildBackendQrPayload(qrPass: {
  passCode: string;
  signature: string;
}): string {
  return JSON.stringify({
    passCode: qrPass.passCode,
    signature: qrPass.signature,
  });
}
