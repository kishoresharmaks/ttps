import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

export interface ActiveHoldContext {
  bookingId: string;
  farmSlug: string;
  farmName: string;
}

const HOLD_CONTEXT_KEY = 'ttps_mobile_active_hold_v1';
let memoryHoldFallback: ActiveHoldContext | null = null;

function canUseSecureStore(): boolean {
  return Platform.OS === 'android' || Platform.OS === 'ios';
}

export async function saveActiveHoldContext(ctx: ActiveHoldContext): Promise<void> {
  memoryHoldFallback = ctx;
  if (canUseSecureStore()) {
    await SecureStore.setItemAsync(HOLD_CONTEXT_KEY, JSON.stringify(ctx)).catch(() => {});
  }
}

export async function readActiveHoldContext(): Promise<ActiveHoldContext | null> {
  if (canUseSecureStore()) {
    try {
      const raw = await SecureStore.getItemAsync(HOLD_CONTEXT_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as Partial<ActiveHoldContext>;
      if (parsed.bookingId && parsed.farmSlug && parsed.farmName) {
        return {
          bookingId: parsed.bookingId,
          farmSlug: parsed.farmSlug,
          farmName: parsed.farmName,
        };
      }
      return null;
    } catch {
      return null;
    }
  }
  return memoryHoldFallback;
}

export async function clearActiveHoldContext(): Promise<void> {
  memoryHoldFallback = null;
  if (canUseSecureStore()) {
    await SecureStore.deleteItemAsync(HOLD_CONTEXT_KEY).catch(() => {});
  }
}
