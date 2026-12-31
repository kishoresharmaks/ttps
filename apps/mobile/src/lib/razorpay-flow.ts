import {
  MobileApiError,
  MobileBookingItem,
  computeRemainingHoldSeconds,
  fetchCustomerBookingById,
  getRazorpayCheckoutSession,
  verifyRazorpayPayment,
} from '../mobile-api';
import {
  RazorpayCheckoutCancelledError,
  RazorpaySdkSuccessPayload,
  openNativeRazorpayCheckout,
} from './razorpay-native';

export type PaymentFlowOutcome =
  | { kind: 'CONFIRMED'; booking: MobileBookingItem; message: string }
  | { kind: 'VERIFICATION_PENDING'; booking: MobileBookingItem | null; message: string }
  | { kind: 'CANCELLED'; booking: MobileBookingItem | null; message: string }
  | { kind: 'EXPIRED'; booking: MobileBookingItem | null; message: string }
  | { kind: 'FAILED'; booking: MobileBookingItem | null; message: string };

export interface PaymentFlowDeps {
  fetchBooking?: typeof fetchCustomerBookingById;
  createSession?: typeof getRazorpayCheckoutSession;
  openSdk?: (
    session: Awaited<ReturnType<typeof getRazorpayCheckoutSession>>,
    prefill?: { name?: string | null; email?: string | null; phone?: string | null },
  ) => Promise<RazorpaySdkSuccessPayload>;
  verifyPayment?: typeof verifyRazorpayPayment;
}

export async function executeNativeRazorpayPaymentFlow(
  bookingId: string,
  prefill?: { name?: string | null; email?: string | null; phone?: string | null },
  deps: PaymentFlowDeps = {},
): Promise<PaymentFlowOutcome> {
  const fetchBooking = deps.fetchBooking ?? fetchCustomerBookingById;
  const createSession = deps.createSession ?? getRazorpayCheckoutSession;
  const openSdk = deps.openSdk ?? openNativeRazorpayCheckout;
  const verify = deps.verifyPayment ?? verifyRazorpayPayment;

  // 1. Always verify latest authoritative booking state first
  const current = await fetchBooking(bookingId);
  if (current.status === 'CONFIRMED' || current.payments?.[0]?.status === 'CAPTURED') {
    return {
      kind: 'CONFIRMED',
      booking: current,
      message: 'This booking is already paid and confirmed.',
    };
  }
  if (current.status === 'EXPIRED' || computeRemainingHoldSeconds(current.expiresAt) === 0) {
    return {
      kind: 'EXPIRED',
      booking: current,
      message: 'This reservation hold has expired. Please book another date.',
    };
  }
  if (current.status !== 'PENDING_PAYMENT') {
    return {
      kind: 'FAILED',
      booking: current,
      message: `Booking in status ${current.status} is not eligible for online payment.`,
    };
  }

  // 2. Request server-created Razorpay order & checkout params
  let session: Awaited<ReturnType<typeof getRazorpayCheckoutSession>>;
  try {
    session = await createSession(bookingId);
  } catch (err) {
    const latest = await fetchBooking(bookingId).catch(() => current);
    if (err instanceof MobileApiError && err.code === 'BOOKING_HOLD_EXPIRED') {
      return { kind: 'EXPIRED', booking: latest, message: err.message };
    }
    return {
      kind: 'FAILED',
      booking: latest,
      message: err instanceof Error ? err.message : 'Unable to start Razorpay checkout.',
    };
  }

  // 3. Launch native Razorpay SDK
  let sdkResult: RazorpaySdkSuccessPayload;
  try {
    sdkResult = await openSdk(session, prefill);
  } catch (err) {
    const latest = await fetchBooking(bookingId).catch(() => null);
    if (err instanceof RazorpayCheckoutCancelledError) {
      return {
        kind: 'CANCELLED',
        booking: latest,
        message: 'Checkout was cancelled. You can retry payment while your hold is active.',
      };
    }
    return {
      kind: 'FAILED',
      booking: latest,
      message: err instanceof Error ? err.message : 'Payment was not completed.',
    };
  }

  // 4. Send SDK response to backend for authoritative HMAC signature verification
  try {
    await verify(bookingId, {
      razorpayOrderId: sdkResult.razorpay_order_id,
      razorpayPaymentId: sdkResult.razorpay_payment_id,
      razorpaySignature: sdkResult.razorpay_signature,
    });
  } catch (err) {
    const latest = await fetchBooking(bookingId).catch(() => null);
    if (latest?.status === 'CONFIRMED' || latest?.payments?.[0]?.status === 'CAPTURED') {
      return {
        kind: 'CONFIRMED',
        booking: latest,
        message: 'Payment verified and booking confirmed.',
      };
    }
    if (err instanceof MobileApiError && err.status >= 400 && err.status < 500) {
      return {
        kind: 'FAILED',
        booking: latest,
        message: err.message,
      };
    }
    return {
      kind: 'VERIFICATION_PENDING',
      booking: latest,
      message:
        'Payment submitted, but verification is pending due to a network issue. Refresh status to confirm.',
    };
  }

  // 5. Re-fetch authoritative booking state from backend
  const confirmed = await fetchBooking(bookingId).catch(() => null);
  if (confirmed && (confirmed.status === 'CONFIRMED' || confirmed.payments?.[0]?.status === 'CAPTURED')) {
    return {
      kind: 'CONFIRMED',
      booking: confirmed,
      message: 'Payment verified and booking confirmed.',
    };
  }

  return {
    kind: 'VERIFICATION_PENDING',
    booking: confirmed,
    message: 'Payment received; awaiting final confirmation from the server.',
  };
}
