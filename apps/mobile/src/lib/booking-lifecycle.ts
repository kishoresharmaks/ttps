import type { MobileBookingItem } from '../mobile-api';

export function canCancelBooking(booking: MobileBookingItem): boolean {
  return (
    booking.status === 'PENDING_PAYMENT' ||
    booking.status === 'ARRIVAL_RESERVED' ||
    booking.status === 'CONFIRMED'
  );
}

export function canReviewBooking(booking: MobileBookingItem): boolean {
  return booking.status === 'COMPLETED' && !booking.review;
}

export function hasRefundRecord(booking: MobileBookingItem): boolean {
  return Array.isArray(booking.refunds) && booking.refunds.length > 0;
}

export function describeRefundStatus(status: string): {
  label: string;
  description: string;
  tone: 'warning' | 'success' | 'error' | 'neutral';
} {
  switch (status) {
    case 'REQUESTED':
      return {
        label: 'Refund Requested',
        description:
          'Cancellation recorded and refund request queued for finance processing.',
        tone: 'warning',
      };
    case 'APPROVED':
      return {
        label: 'Refund Processing',
        description:
          'Refund has been approved and is awaiting final provider settlement.',
        tone: 'warning',
      };
    case 'PROCESSED':
      return {
        label: 'Refund Successful',
        description: 'Refund has been processed by the payment provider.',
        tone: 'success',
      };
    case 'FAILED':
      return {
        label: 'Refund Failed',
        description:
          'The refund attempt failed at the provider. Contact support or refresh status.',
        tone: 'error',
      };
    case 'REJECTED':
      return {
        label: 'Refund Rejected',
        description: 'This refund request was rejected after review.',
        tone: 'error',
      };
    default:
      return {
        label: status || 'Unknown',
        description: 'Refund status is currently unavailable.',
        tone: 'neutral',
      };
  }
}
