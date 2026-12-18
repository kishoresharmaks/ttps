import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  buildLoginUrl,
  logoutPortalSession,
  readPortalTokens,
  resolveSafeRedirectPath,
  savePortalTokens,
} from './portal-api';

describe('portal auth redirect safety', () => {
  it('allows internal relative paths within allowed portal prefixes', () => {
    expect(resolveSafeRedirectPath('/admin/finance', ['/admin', '/admin/qr', '/staff/qr'], '/admin')).toBe(
      '/admin/finance',
    );
    expect(resolveSafeRedirectPath('/admin/qr', ['/admin', '/admin/qr', '/staff/qr'], '/admin')).toBe(
      '/admin/qr',
    );
    expect(resolveSafeRedirectPath('/franchise/qr', ['/franchise', '/franchise/qr'], '/franchise')).toBe(
      '/franchise/qr',
    );
    expect(resolveSafeRedirectPath('/partner/qr', ['/partner', '/partner/qr'], '/partner')).toBe(
      '/partner/qr',
    );
    expect(
      resolveSafeRedirectPath('/farmer/qr', ['/farmer', '/farmer/qr'], '/farmer'),
    ).toBe('/farmer/qr');
  });

  it('rejects protocol-relative, external, backslash, or cross-portal redirects', () => {
    expect(resolveSafeRedirectPath('//evil.com/admin', ['/admin'], '/admin')).toBe('/admin');
    expect(resolveSafeRedirectPath('https://evil.com/admin', ['/admin'], '/admin')).toBe('/admin');
    expect(resolveSafeRedirectPath('/\\evil.com', ['/admin'], '/admin')).toBe('/admin');
    expect(resolveSafeRedirectPath('/javascript:alert(1)', ['/admin'], '/admin')).toBe('/admin');
    expect(resolveSafeRedirectPath('/farmer', ['/admin'], '/admin')).toBe('/admin');
  });

  it('builds safe login URLs with next return target', () => {
    expect(buildLoginUrl('/admin/login', '/admin/finance')).toBe(
      '/admin/login?next=%2Fadmin%2Ffinance',
    );
    expect(buildLoginUrl('/admin/login', '/admin/login')).toBe('/admin/login');
    expect(buildLoginUrl('/farmer/login', '//evil.com')).toBe('/farmer/login');
  });
});

describe('logoutPortalSession refresh fallback', () => {
  const originalWindow = globalThis.window;
  const originalFetch = globalThis.fetch;

  afterEach(() => {
    vi.restoreAllMocks();
    if (originalWindow === undefined) {
      // @ts-expect-error test cleanup for node environment
      delete globalThis.window;
    } else {
      globalThis.window = originalWindow;
    }
    globalThis.fetch = originalFetch;
  });

  function installMockWindow() {
    const store = new Map<string, string>();
    const mockWindow = {
      localStorage: {
        getItem: (key: string) => store.get(key) ?? null,
        setItem: (key: string, value: string) => {
          store.set(key, value);
        },
        removeItem: (key: string) => {
          store.delete(key);
        },
      },
      dispatchEvent: vi.fn(),
    };
    // @ts-expect-error minimal browser mock for unit test
    globalThis.window = mockWindow;
    // @ts-expect-error Event constructor for node environment
    globalThis.Event = class MockEvent {
      constructor(public type: string) {}
    };
  }

  it('refreshes and retries /auth/logout when the access token is expired (401)', async () => {
    installMockWindow();
    savePortalTokens({ accessToken: 'expired-access', refreshToken: 'valid-refresh' });

    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({ ok: false, status: 401 })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({
          accessToken: 'fresh-access',
          refreshToken: 'fresh-refresh',
        }),
      })
      .mockResolvedValueOnce({ ok: true, status: 204 });

    globalThis.fetch = fetchMock as unknown as typeof fetch;

    await logoutPortalSession();

    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(fetchMock.mock.calls[0]?.[0]).toMatch(/\/auth\/logout$/);
    expect(fetchMock.mock.calls[1]?.[0]).toMatch(/\/auth\/refresh$/);
    expect(fetchMock.mock.calls[2]?.[0]).toMatch(/\/auth\/logout$/);
    expect((fetchMock.mock.calls[2]?.[1] as RequestInit).headers).toMatchObject({
      Authorization: 'Bearer fresh-access',
    });
    expect(readPortalTokens()).toBeNull();
  });
});
