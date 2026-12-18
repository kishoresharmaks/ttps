'use client';

import {
  fetchRazorpayCheckoutSession,
  verifyRazorpayBookingPayment,
} from './public-api';

interface RazorpaySuccessResponse {
  razorpay_order_id: string;
  razorpay_payment_id: string;
  razorpay_signature: string;
}

interface RazorpayInstance {
  open: () => void;
  on: (event: string, handler: (err: { error?: { description?: string } }) => void) => void;
}

declare global {
  interface Window {
    Razorpay?: new (options: Record<string, unknown>) => RazorpayInstance;
  }
}

let razorpayScriptPromise: Promise<void> | null = null;

export function loadRazorpayCheckoutScript(): Promise<void> {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('Razorpay checkout requires a browser environment'));
  }
  if (window.Razorpay) {
    return Promise.resolve();
  }
  if (razorpayScriptPromise) {
    return razorpayScriptPromise;
  }

  razorpayScriptPromise = new Promise<void>((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(
      'script[src="https://checkout.razorpay.com/v1/checkout.js"]',
    );
    if (existing) {
      existing.addEventListener('load', () => resolve(), { once: true });
      existing.addEventListener(
        'error',
        () => {
          razorpayScriptPromise = null;
          reject(new Error('Unable to load Razorpay Checkout script'));
        },
        { once: true },
      );
      return;
    }

    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => {
      razorpayScriptPromise = null;
      reject(new Error('Unable to load Razorpay Checkout script'));
    };
    document.head.appendChild(script);
  });

  return razorpayScriptPromise;
}

export async function openRazorpayCheckoutAndVerify(params: {
  accessToken: string;
  bookingId: string;
  farmName?: string;
  prefill?: { name?: string; email?: string; contact?: string };
}): Promise<{
  booking: {
    id: string;
    bookingCode: string;
    status: string;
    expiresAt?: string | null;
    totalPayablePaise: number;
  };
  qrPass: { passCode: string; signature: string; status: string } | null;
}> {
  const session = await fetchRazorpayCheckoutSession(params.accessToken, params.bookingId);
  await loadRazorpayCheckoutScript();

  const RazorpayCtor = window.Razorpay;
  if (!RazorpayCtor) {
    throw new Error('Razorpay Checkout SDK unavailable');
  }

  return new Promise((resolve, reject) => {
    let settled = false;
    const rzp = new RazorpayCtor({
      key: session.keyId,
      amount: session.amountPaise,
      currency: session.currency,
      name: params.farmName || 'TTPS Rural Experiences',
      description: `Reservation ${session.bookingCode}`,
      order_id: session.orderId,
      prefill: params.prefill,
      theme: { color: '#244B35' },
      handler: (response: RazorpaySuccessResponse) => {
        void verifyRazorpayBookingPayment(params.accessToken, params.bookingId, {
          razorpayOrderId: response.razorpay_order_id,
          razorpayPaymentId: response.razorpay_payment_id,
          razorpaySignature: response.razorpay_signature,
        })
          .then((verified) => {
            if (!settled) {
              settled = true;
              resolve(verified);
            }
          })
          .catch((err) => {
            if (!settled) {
              settled = true;
              reject(err);
            }
          });
      },
      modal: {
        ondismiss: () => {
          if (!settled) {
            settled = true;
            reject(new Error('Razorpay checkout was dismissed before completion. Your hold remains active until expiry.'));
          }
        },
      },
    });

    rzp.on('payment.failed', (failure) => {
      if (!settled) {
        settled = true;
        reject(
          new Error(
            failure.error?.description || 'Payment failed in Razorpay checkout. You can retry while your hold is active.',
          ),
        );
      }
    });

    rzp.open();
  });
}
