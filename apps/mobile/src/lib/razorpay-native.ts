import { Platform } from 'react-native';
import type { MobileRazorpayCheckoutSession } from '../mobile-api';
import { colors } from '../theme';

export interface RazorpaySdkSuccessPayload {
  razorpay_payment_id: string;
  razorpay_order_id: string;
  razorpay_signature: string;
}

export interface RazorpayCheckoutOptions {
  key: string;
  amount: string;
  currency: string;
  name: string;
  description: string;
  order_id: string;
  prefill?: {
    name?: string;
    email?: string;
    contact?: string;
  };
  theme?: {
    color?: string;
  };
}

export class RazorpayCheckoutCancelledError extends Error {
  constructor(message = 'Checkout was cancelled before payment completed.') {
    super(message);
    this.name = 'RazorpayCheckoutCancelledError';
  }
}

export class RazorpayCheckoutUnavailableError extends Error {
  constructor(
    message = 'Native Razorpay checkout requires an Android EAS/dev-client build.',
  ) {
    super(message);
    this.name = 'RazorpayCheckoutUnavailableError';
  }
}

export function buildRazorpayCheckoutOptions(
  session: MobileRazorpayCheckoutSession,
  prefill?: { name?: string | null; email?: string | null; phone?: string | null },
): RazorpayCheckoutOptions {
  return {
    key: session.keyId,
    amount: String(session.amountPaise),
    currency: session.currency,
    name: 'TTPS Farm Visits',
    description: `Booking ${session.bookingCode}`,
    order_id: session.orderId,
    prefill: {
      ...(prefill?.name ? { name: prefill.name } : {}),
      ...(prefill?.email ? { email: prefill.email } : {}),
      ...(prefill?.phone ? { contact: prefill.phone } : {}),
    },
    theme: {
      color: colors.deepHarvestGreen,
    },
  };
}

type RazorpayOpener = (options: RazorpayCheckoutOptions) => Promise<RazorpaySdkSuccessPayload>;

function loadNativeOpener(): RazorpayOpener | null {
  if (Platform.OS !== 'android') return null;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const mod = require('react-native-razorpay') as {
      default?: { open?: RazorpayOpener };
      open?: RazorpayOpener;
    };
    const opener = mod.default?.open ?? mod.open;
    return typeof opener === 'function' ? opener : null;
  } catch {
    return null;
  }
}

export async function openNativeRazorpayCheckout(
  session: MobileRazorpayCheckoutSession,
  prefill?: { name?: string | null; email?: string | null; phone?: string | null },
  openerOverride?: RazorpayOpener,
): Promise<RazorpaySdkSuccessPayload> {
  const opener = openerOverride ?? loadNativeOpener();
  if (!opener) {
    throw new RazorpayCheckoutUnavailableError();
  }

  const options = buildRazorpayCheckoutOptions(session, prefill);
  try {
    const result = await opener(options);
    if (
      !result?.razorpay_payment_id ||
      !result?.razorpay_order_id ||
      !result?.razorpay_signature
    ) {
      throw new Error('Incomplete Razorpay checkout response.');
    }
    return result;
  } catch (err) {
    if (err instanceof RazorpayCheckoutCancelledError) throw err;
    const raw = err as { code?: number | string; description?: string; message?: string };
    const desc = raw?.description || raw?.message || 'Payment was not completed.';
    if (
      raw?.code === 0 ||
      raw?.code === '0' ||
      /cancel/i.test(desc)
    ) {
      throw new RazorpayCheckoutCancelledError(desc);
    }
    throw new Error(desc);
  }
}
