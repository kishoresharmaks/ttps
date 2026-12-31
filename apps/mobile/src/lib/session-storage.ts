import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

export interface MobileSessionTokens {
  accessToken: string;
  refreshToken: string;
}

const SESSION_KEY = 'ttps_mobile_session_v1';
let memoryFallback: MobileSessionTokens | null = null;

function isNativeSecureStoreAvailable(): boolean {
  return Platform.OS === 'android' || Platform.OS === 'ios';
}

export async function readMobileTokens(): Promise<MobileSessionTokens | null> {
  if (isNativeSecureStoreAvailable()) {
    try {
      const raw = await SecureStore.getItemAsync(SESSION_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as Partial<MobileSessionTokens>;
      if (parsed.accessToken && parsed.refreshToken) {
        return { accessToken: parsed.accessToken, refreshToken: parsed.refreshToken };
      }
      return null;
    } catch {
      return null;
    }
  }
  return memoryFallback;
}

export async function saveMobileTokens(tokens: MobileSessionTokens): Promise<void> {
  memoryFallback = tokens;
  if (isNativeSecureStoreAvailable()) {
    await SecureStore.setItemAsync(SESSION_KEY, JSON.stringify(tokens));
  }
}

export async function clearMobileTokens(): Promise<void> {
  memoryFallback = null;
  if (isNativeSecureStoreAvailable()) {
    await SecureStore.deleteItemAsync(SESSION_KEY).catch(() => {});
  }
}
