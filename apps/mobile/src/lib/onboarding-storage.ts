import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

const ONBOARDING_SEEN_KEY = 'ttps_onboarding_seen_v2';
let memorySeenFallback = false;

function isNativeSecureStoreAvailable(): boolean {
  return Platform.OS === 'android' || Platform.OS === 'ios';
}

export async function hasSeenWelcomeOnboarding(): Promise<boolean> {
  if (isNativeSecureStoreAvailable()) {
    try {
      const value = await SecureStore.getItemAsync(ONBOARDING_SEEN_KEY);
      return value === '1';
    } catch {
      return memorySeenFallback;
    }
  }
  return memorySeenFallback;
}

export async function markWelcomeOnboardingSeen(): Promise<void> {
  memorySeenFallback = true;
  if (isNativeSecureStoreAvailable()) {
    try {
      await SecureStore.setItemAsync(ONBOARDING_SEEN_KEY, '1');
    } catch {
      // Keep in-memory fallback so onboarding still dismisses cleanly
    }
  }
}

export async function clearWelcomeOnboardingSeen(): Promise<void> {
  memorySeenFallback = false;
  if (isNativeSecureStoreAvailable()) {
    try {
      await SecureStore.deleteItemAsync(ONBOARDING_SEEN_KEY);
    } catch {
      // Ignore storage deletion errors
    }
  }
}

export function resetWelcomeOnboardingMemory(): void {
  memorySeenFallback = false;
}
