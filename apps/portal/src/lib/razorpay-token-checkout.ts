'use client';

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

export async function openRazorpayTokenCheckout(params: {
  keyId: string;
  orderId: string;
  amountPaise: number;
  currency: string;
  packName: string;
  prefill?: { name?: string; email?: string; contact?: string };
}): Promise<RazorpaySuccessResponse> {
  await loadRazorpayCheckoutScript();
  const RazorpayCtor = window.Razorpay;
  if (!RazorpayCtor) {
    throw new Error('Razorpay Checkout SDK unavailable');
  }

  return new Promise((resolve, reject) => {
    let settled = false;
    const rzp = new RazorpayCtor({
      key: params.keyId,
      amount: params.amountPaise,
      currency: params.currency,
      name: 'TTPS Promotion Wallet',
      description: `Token Pack: ${params.packName}`,
      order_id: params.orderId,
      prefill: params.prefill,
      theme: { color: '#1F4E3D' },
      handler: (response: RazorpaySuccessResponse) => {
        if (!settled) {
          settled = true;
          resolve(response);
        }
      },
      modal: {
        ondismiss: () => {
          if (!settled) {
            settled = true;
            reject(new Error('Payment cancelled before completion. No tokens were deducted or charged.'));
          }
        },
      },
    });

    rzp.on('payment.failed', (failure) => {
      if (!settled) {
        settled = true;
        reject(new Error(failure.error?.description || 'Razorpay payment failed. Please try again.'));
      }
    });

    rzp.open();
  });
}
