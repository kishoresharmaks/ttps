import type { RoleCode, SupportedLocale } from '@ttps/shared';

export interface PortalSessionTokens {
  accessToken: string;
  refreshToken: string;
}

export interface ApiErrorPayload {
  status: number;
  code?: string;
  message: string;
}

export interface PortalActorSummary {
  userId: string;
  sessionId: string;
  email: string | null;
  phone: string | null;
  fullName: string | null;
  preferredLocale: SupportedLocale;
  roles: RoleCode[];
  permissions: string[];
  districtScopes: string[];
  mfaEnabled: boolean;
  mfaVerified: boolean;
}

const TOKEN_STORAGE_KEY = 'ttps_portal_tokens';
export const PORTAL_AUTH_EVENT = 'ttps-portal-auth-change';

let inflightRefresh: Promise<PortalSessionTokens | null> | null = null;

export function getApiBaseUrl(): string {
  return process.env['NEXT_PUBLIC_API_URL'] ?? 'http://localhost:4000';
}

export function readPortalTokens(): PortalSessionTokens | null {
  if (typeof window === 'undefined') {
    return null;
  }
  const raw = window.localStorage.getItem(TOKEN_STORAGE_KEY);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<PortalSessionTokens>;
    if (parsed.accessToken && parsed.refreshToken) {
      return { accessToken: parsed.accessToken, refreshToken: parsed.refreshToken };
    }
    return null;
  } catch {
    return null;
  }
}

export function savePortalTokens(tokens: PortalSessionTokens): void {
  if (typeof window !== 'undefined') {
    window.localStorage.setItem(TOKEN_STORAGE_KEY, JSON.stringify(tokens));
    window.dispatchEvent(new Event(PORTAL_AUTH_EVENT));
  }
}

export function clearPortalTokens(): void {
  if (typeof window !== 'undefined') {
    window.localStorage.removeItem(TOKEN_STORAGE_KEY);
    window.dispatchEvent(new Event(PORTAL_AUTH_EVENT));
  }
}

/**
 * Prevents open-redirect vulnerabilities by allowing strictly relative internal paths
 * matching one of the permitted portal path prefixes.
 */
export function resolveSafeRedirectPath(
  rawNext: string | null | undefined,
  allowedPrefixes: string[],
  fallback: string,
): string {
  if (!rawNext || typeof rawNext !== 'string') return fallback;
  const trimmed = rawNext.trim();
  if (!trimmed.startsWith('/') || trimmed.startsWith('//') || trimmed.includes('\\')) {
    return fallback;
  }
  const pathOnly = trimmed.split('?')[0]?.split('#')[0] ?? '';
  if (pathOnly.includes(':')) return fallback;
  const allowed = allowedPrefixes.some(
    (prefix) => pathOnly === prefix || pathOnly.startsWith(`${prefix}/`),
  );
  return allowed ? trimmed : fallback;
}

export function buildLoginUrl(loginPath: string, currentPath: string | null | undefined): string {
  if (
    !currentPath ||
    currentPath === loginPath ||
    !currentPath.startsWith('/') ||
    currentPath.startsWith('//')
  ) {
    return loginPath;
  }
  return `${loginPath}?next=${encodeURIComponent(currentPath)}`;
}

/**
 * Single-flight refresh token rotation across concurrent API requests.
 * If rotation fails (expired, reused, or revoked session), clears stored tokens.
 */
export async function refreshPortalSession(): Promise<PortalSessionTokens | null> {
  if (typeof window === 'undefined') return null;
  if (inflightRefresh) return inflightRefresh;

  inflightRefresh = (async () => {
    const current = readPortalTokens();
    if (!current?.refreshToken) {
      return null;
    }

    try {
      const response = await fetch(`${getApiBaseUrl()}/auth/refresh`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refreshToken: current.refreshToken }),
      });
      if (!response.ok) {
        clearPortalTokens();
        return null;
      }
      const data = (await response.json()) as Partial<PortalSessionTokens>;
      if (!data.accessToken || !data.refreshToken) {
        clearPortalTokens();
        return null;
      }
      const next: PortalSessionTokens = {
        accessToken: data.accessToken,
        refreshToken: data.refreshToken,
      };
      savePortalTokens(next);
      return next;
    } catch {
      return null;
    } finally {
      inflightRefresh = null;
    }
  })();

  return inflightRefresh;
}

export async function fetchVerifiedPortalActor(
  initialToken?: string | null,
): Promise<{ accessToken: string; actor: PortalActorSummary } | null> {
  const token = initialToken ?? readPortalTokens()?.accessToken;
  if (!token) return null;

  try {
    const actor = await portalApiRequest<PortalActorSummary>('/auth/me', {
      accessToken: token,
    });
    const latest = readPortalTokens()?.accessToken ?? token;
    return { accessToken: latest, actor };
  } catch {
    return null;
  }
}

export async function logoutPortalSession(): Promise<void> {
  const current = readPortalTokens();
  const callLogout = (accessToken: string) =>
    fetch(`${getApiBaseUrl()}/auth/logout`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${accessToken}`,
      },
    });

  try {
    if (current?.accessToken) {
      const response = await callLogout(current.accessToken).catch(() => null);
      if (response && response.status === 401 && current.refreshToken) {
        const refreshed = await refreshPortalSession();
        if (refreshed?.accessToken) {
          await callLogout(refreshed.accessToken).catch(() => {});
        }
      }
    } else if (current?.refreshToken) {
      const refreshed = await refreshPortalSession();
      if (refreshed?.accessToken) {
        await callLogout(refreshed.accessToken).catch(() => {});
      }
    }
  } finally {
    clearPortalTokens();
  }
}

export async function portalApiRequest<T>(
  path: string,
  options: {
    method?: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
    body?: unknown;
    accessToken?: string | null;
    skipRefresh?: boolean;
  } = {},
): Promise<T> {
  const execute = async (bearerToken: string | null | undefined) => {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    if (bearerToken) {
      headers['Authorization'] = `Bearer ${bearerToken}`;
    }

    return fetch(`${getApiBaseUrl()}${path}`, {
      method: options.method ?? 'GET',
      headers,
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    });
  };

  let response = await execute(options.accessToken);

  if (
    response.status === 401 &&
    options.accessToken &&
    !options.skipRefresh &&
    !path.startsWith('/auth/login') &&
    !path.startsWith('/auth/refresh')
  ) {
    const rotated = await refreshPortalSession();
    if (rotated?.accessToken) {
      response = await execute(rotated.accessToken);
    }
  }

  const json = (await response.json().catch(() => ({}))) as {
    code?: string;
    message?: string;
  };

  if (!response.ok) {
    if (response.status === 401 && options.accessToken && !options.skipRefresh) {
      clearPortalTokens();
    }
    const error: ApiErrorPayload = {
      status: response.status,
      code: json.code,
      message: json.message ?? `Request failed with status ${response.status}`,
    };
    throw error;
  }

  return json as T;
}

export async function portalUploadRequest<T>(
  path: string,
  formData: FormData,
  accessToken: string,
): Promise<T> {
  const sendUpload = (token: string) =>
    fetch(`${getApiBaseUrl()}${path}`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
      },
      body: formData,
    });

  let response = await sendUpload(accessToken);
  if (response.status === 401) {
    const rotated = await refreshPortalSession();
    if (rotated?.accessToken) {
      response = await sendUpload(rotated.accessToken);
    }
  }

  const json = (await response.json().catch(() => ({}))) as {
    code?: string;
    message?: string;
  };

  if (!response.ok) {
    if (response.status === 401) {
      clearPortalTokens();
    }
    const error: ApiErrorPayload = {
      status: response.status,
      code: json.code,
      message: json.message ?? `Upload failed with status ${response.status}`,
    };
    throw error;
  }

  return json as T;
}

export function resolveMediaUrl(url: string): string {
  if (url.startsWith('http://') || url.startsWith('https://')) {
    return url;
  }
  return `${getApiBaseUrl()}${url}`;
}
