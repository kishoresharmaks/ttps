import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const secureStoreMap = new Map<string, string>();

vi.mock('expo-secure-store', () => ({
  getItemAsync: vi.fn(async (key: string) => secureStoreMap.get(key) ?? null),
  setItemAsync: vi.fn(async (key: string, value: string) => {
    secureStoreMap.set(key, value);
  }),
  deleteItemAsync: vi.fn(async (key: string) => {
    secureStoreMap.delete(key);
  }),
}));

vi.mock('react-native', () => ({
  Platform: {
    OS: 'android',
    select: (spec: Record<string, unknown>) => spec['android'] ?? spec['default'],
  },
}));

import * as SecureStore from 'expo-secure-store';
import {
  clearMobileTokens,
  readMobileTokens,
  saveMobileTokens,
} from '../lib/session-storage';
import {
  confirmEmailVerification,
  confirmPasswordReset,
  fetchAuthMe,
  loginCustomer,
  logoutCustomerSession,
  mobileCustomerRequest,
  onMobileSessionExpired,
  registerCustomer,
  requestPasswordReset,
} from '../mobile-api';

describe('mobile auth, SecureStore, and refresh rotation security', () => {
  const originalFetch = globalThis.fetch;

  beforeEach(async () => {
    secureStoreMap.clear();
    await clearMobileTokens();
    vi.clearAllMocks();
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  it('stores and clears tokens via expo-secure-store on Android', async () => {
    await saveMobileTokens({ accessToken: 'acc-1', refreshToken: 'ref-1' });
    expect(SecureStore.setItemAsync).toHaveBeenCalledTimes(1);
    expect(await readMobileTokens()).toEqual({ accessToken: 'acc-1', refreshToken: 'ref-1' });

    await clearMobileTokens();
    expect(SecureStore.deleteItemAsync).toHaveBeenCalledTimes(1);
    expect(await readMobileTokens()).toBeNull();
  });

  it('logs in, persists tokens, and sends Bearer Authorization header on /auth/me', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({
          accessToken: 'acc-login',
          refreshToken: 'ref-login',
          expiresIn: 900,
          user: { id: 'u1', email: 'c@example.com', roles: ['CUSTOMER'], emailVerified: true, mfaEnabled: false },
        }),
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({ userId: 'u1', roles: ['CUSTOMER'] }),
      });

    globalThis.fetch = fetchMock as unknown as typeof fetch;

    await loginCustomer('c@example.com', 'DemoPass!123');
    const actor = await fetchAuthMe();

    expect(actor.userId).toBe('u1');
    expect((fetchMock.mock.calls[1]?.[1] as RequestInit).headers).toMatchObject({
      Authorization: 'Bearer acc-login',
    });
  });

  it('registers CUSTOMER account and supports email verification & password reset contracts', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        status: 201,
        json: async () => ({
          accessToken: 'acc-reg',
          refreshToken: 'ref-reg',
          expiresIn: 900,
          user: { id: 'u2', email: 'new@example.com', roles: ['CUSTOMER'], emailVerified: false, mfaEnabled: false },
        }),
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({ verified: true }),
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({ message: 'Reset sent' }),
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({ message: 'Password updated' }),
      });

    globalThis.fetch = fetchMock as unknown as typeof fetch;

    const reg = await registerCustomer({
      fullName: 'Test Customer',
      email: 'new@example.com',
      password: 'Password123!',
    });
    expect(reg.user.emailVerified).toBe(false);
    expect(JSON.parse(String((fetchMock.mock.calls[0]?.[1] as RequestInit).body))).toMatchObject({
      role: 'CUSTOMER',
      email: 'new@example.com',
    });

    await expect(confirmEmailVerification('tok-1')).resolves.toMatchObject({ verified: true });
    await expect(requestPasswordReset('new@example.com')).resolves.toMatchObject({ message: 'Reset sent' });
    await expect(confirmPasswordReset('reset-tok', 'NewPass123!')).resolves.toMatchObject({
      message: 'Password updated',
    });
  });

  it('coordinates concurrent 401 requests into a single refresh and persists rotated tokens', async () => {
    await saveMobileTokens({ accessToken: 'expired-acc', refreshToken: 'ref-old' });

    let refreshCalls = 0;
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      const auth = (init?.headers as Record<string, string> | undefined)?.['Authorization'];
      if (url.endsWith('/auth/refresh')) {
        refreshCalls += 1;
        return {
          ok: true,
          status: 200,
          json: async () => ({ accessToken: 'acc-rotated', refreshToken: 'ref-rotated' }),
        };
      }
      if (auth === 'Bearer expired-acc') {
        return { ok: false, status: 401, json: async () => ({ message: 'Expired' }) };
      }
      return { ok: true, status: 200, json: async () => ({ ok: true }) };
    });

    globalThis.fetch = fetchMock as unknown as typeof fetch;

    const [r1, r2] = await Promise.all([
      mobileCustomerRequest<{ ok: boolean }>('/customer/bookings'),
      mobileCustomerRequest<{ ok: boolean }>('/customer/profile'),
    ]);

    expect(r1.ok).toBe(true);
    expect(r2.ok).toBe(true);
    expect(refreshCalls).toBe(1);
    expect(await readMobileTokens()).toEqual({
      accessToken: 'acc-rotated',
      refreshToken: 'ref-rotated',
    });
  });

  it('clears tokens, notifies session expiration, and avoids infinite retry on refresh failure', async () => {
    await saveMobileTokens({ accessToken: 'expired-acc', refreshToken: 'revoked-ref' });
    const expiredListener = vi.fn();
    const unsub = onMobileSessionExpired(expiredListener);

    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({ ok: false, status: 401, json: async () => ({ message: 'Expired' }) })
      .mockResolvedValueOnce({ ok: false, status: 401, json: async () => ({ message: 'Revoked' }) });

    globalThis.fetch = fetchMock as unknown as typeof fetch;

    await expect(mobileCustomerRequest('/customer/bookings')).rejects.toThrow('Expired');
    expect(fetchMock).toHaveBeenCalledTimes(2); // 1 original + 1 refresh, no infinite loop
    expect(expiredListener).toHaveBeenCalledTimes(1);
    expect(await readMobileTokens()).toBeNull();
    unsub();
  });

  it('refreshes expired access token on logout and clears local tokens even offline', async () => {
    await saveMobileTokens({ accessToken: 'expired-acc', refreshToken: 'ref-1' });

    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({ ok: false, status: 401 })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({ accessToken: 'acc-fresh', refreshToken: 'ref-fresh' }),
      })
      .mockResolvedValueOnce({ ok: true, status: 200 });

    globalThis.fetch = fetchMock as unknown as typeof fetch;
    await logoutCustomerSession();

    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(await readMobileTokens()).toBeNull();

    // Offline logout still clears local tokens
    await saveMobileTokens({ accessToken: 'acc-2', refreshToken: 'ref-2' });
    globalThis.fetch = vi.fn().mockRejectedValue(new Error('Network offline')) as unknown as typeof fetch;
    await logoutCustomerSession();
    expect(await readMobileTokens()).toBeNull();
  });
});
