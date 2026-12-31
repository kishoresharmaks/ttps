import { DEFAULT_LOCALE, SupportedLocale } from '@ttps/shared';
import { ReactNode, createContext, useCallback, useContext, useEffect, useState } from 'react';
import { clearMobileTokens, readMobileTokens } from '../lib/session-storage';
import {
  MobileAuthenticatedActor,
  MobileCustomerProfile,
  fetchAuthMe,
  fetchCustomerProfile,
  loginCustomer,
  logoutCustomerSession,
  mobileCustomerRequest,
  onMobileSessionExpired,
  refreshMobileSession,
  registerCustomer,
} from '../mobile-api';

export interface AuthContextValue {
  user: MobileAuthenticatedActor | null;
  profile: MobileCustomerProfile | null;
  accessToken: string | null;
  locale: SupportedLocale;
  setLocale: (next: SupportedLocale) => void;
  isAuthenticated: boolean;
  isLoading: boolean;
  pendingVerificationEmail: string | null;
  setPendingVerificationEmail: (email: string | null) => void;
  login: (identifier: string, password: string) => Promise<void>;
  register: (input: {
    fullName: string;
    email: string;
    phone?: string;
    password: string;
  }) => Promise<{ emailVerified: boolean; email: string | null }>;
  logout: () => Promise<void>;
  refreshSession: () => Promise<boolean>;
  refreshProfile: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<MobileAuthenticatedActor | null>(null);
  const [profile, setProfile] = useState<MobileCustomerProfile | null>(null);
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [locale, setLocaleState] = useState<SupportedLocale>(DEFAULT_LOCALE);
  const [isLoading, setIsLoading] = useState(true);
  const [pendingVerificationEmail, setPendingVerificationEmail] = useState<string | null>(null);

  const setLocale = useCallback(
    (next: SupportedLocale) => {
      setLocaleState(next);
      if (accessToken) {
        void mobileCustomerRequest('/auth/me/locale', {
          method: 'PATCH',
          body: { locale: next },
        }).catch(() => {});
      }
    },
    [accessToken],
  );

  const hydrateCurrentUser = useCallback(async () => {
    const tokens = await readMobileTokens();
    if (!tokens) {
      setUser(null);
      setProfile(null);
      setAccessToken(null);
      return false;
    }

    try {
      const actor = await fetchAuthMe();
      if (!actor.roles.includes('CUSTOMER')) {
        await clearMobileTokens();
        setUser(null);
        setProfile(null);
        setAccessToken(null);
        return false;
      }
      const latestTokens = await readMobileTokens();
      setAccessToken(latestTokens?.accessToken ?? null);
      setUser(actor);
      const custProfile = await fetchCustomerProfile().catch(() => null);
      setProfile(custProfile);
      if (custProfile?.preferredLocale) {
        setLocaleState(custProfile.preferredLocale);
      } else if (actor.preferredLocale) {
        setLocaleState(actor.preferredLocale);
      }
      if (custProfile && !custProfile.emailVerified && custProfile.email) {
        setPendingVerificationEmail(custProfile.email);
      }
      return true;
    } catch {
      await clearMobileTokens();
      setUser(null);
      setProfile(null);
      setAccessToken(null);
      return false;
    }
  }, []);

  useEffect(() => {
    let active = true;
    hydrateCurrentUser().finally(() => {
      if (active) setIsLoading(false);
    });
    const unsubscribe = onMobileSessionExpired(() => {
      setUser(null);
      setProfile(null);
      setAccessToken(null);
    });
    return () => {
      active = false;
      unsubscribe();
    };
  }, [hydrateCurrentUser]);

  async function login(identifier: string, password: string): Promise<void> {
    const res = await loginCustomer(identifier, password);
    if (!res.user.roles.includes('CUSTOMER')) {
      await clearMobileTokens();
      throw new Error('This app is for Customer accounts. Use the web Operations Portal for staff or farm roles.');
    }
    setAccessToken(res.accessToken);
    await hydrateCurrentUser();
  }

  async function register(input: {
    fullName: string;
    email: string;
    phone?: string;
    password: string;
  }): Promise<{ emailVerified: boolean; email: string | null }> {
    const res = await registerCustomer(input);
    setAccessToken(res.accessToken);
    if (!res.user.emailVerified && res.user.email) {
      setPendingVerificationEmail(res.user.email);
    }
    await hydrateCurrentUser();
    return { emailVerified: res.user.emailVerified, email: res.user.email };
  }

  async function logout(): Promise<void> {
    await logoutCustomerSession();
    setUser(null);
    setProfile(null);
    setAccessToken(null);
    setPendingVerificationEmail(null);
  }

  async function refreshSession(): Promise<boolean> {
    const rotated = await refreshMobileSession();
    if (!rotated) {
      setUser(null);
      setProfile(null);
      setAccessToken(null);
      return false;
    }
    setAccessToken(rotated.accessToken);
    return hydrateCurrentUser();
  }

  async function refreshProfile(): Promise<void> {
    const custProfile = await fetchCustomerProfile().catch(() => null);
    if (custProfile) {
      setProfile(custProfile);
      if (custProfile.emailVerified) {
        setPendingVerificationEmail(null);
      }
    }
  }

  return (
    <AuthContext.Provider
      value={{
        user,
        profile,
        accessToken,
        locale,
        setLocale,
        isAuthenticated: Boolean(user),
        isLoading,
        pendingVerificationEmail,
        setPendingVerificationEmail,
        login,
        register,
        logout,
        refreshSession,
        refreshProfile,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}
