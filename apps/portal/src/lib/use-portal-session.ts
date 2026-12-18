'use client';

import type { SupportedLocale } from '@ttps/shared';
import { DEFAULT_LOCALE } from '@ttps/shared';
import { useCallback, useEffect, useState } from 'react';
import { persistPortalLocale, readStoredLocale } from './locale-storage';
import {
  PORTAL_AUTH_EVENT,
  PortalActorSummary,
  clearPortalTokens,
  fetchVerifiedPortalActor,
  logoutPortalSession,
  readPortalTokens,
} from './portal-api';

interface PortalSessionState {
  accessToken: string | null;
  actor: PortalActorSummary | null;
  loading: boolean;
}

export function usePortalSession() {
  const [locale, setLocaleState] = useState<SupportedLocale>(DEFAULT_LOCALE);
  const [state, setState] = useState<PortalSessionState>({
    accessToken: null,
    actor: null,
    loading: true,
  });
  const [tick, setTick] = useState(0);

  useEffect(() => {
    let active = true;
    const storedLocale = readStoredLocale();
    const tokens = readPortalTokens();

    if (!tokens?.accessToken) {
      Promise.resolve().then(() => {
        if (!active) return;
        if (storedLocale !== DEFAULT_LOCALE) setLocaleState(storedLocale);
        setState({ accessToken: null, actor: null, loading: false });
      });
      return () => {
        active = false;
      };
    }

    fetchVerifiedPortalActor(tokens.accessToken).then((verified) => {
      if (!active) return;
      if (storedLocale !== DEFAULT_LOCALE) setLocaleState(storedLocale);
      if (!verified) {
        clearPortalTokens();
        setState({ accessToken: null, actor: null, loading: false });
        return;
      }
      setState({
        accessToken: verified.accessToken,
        actor: verified.actor,
        loading: false,
      });
    });

    return () => {
      active = false;
    };
  }, [tick]);

  useEffect(() => {
    const sync = () => setTick((n) => n + 1);
    window.addEventListener(PORTAL_AUTH_EVENT, sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener(PORTAL_AUTH_EVENT, sync);
      window.removeEventListener('storage', sync);
    };
  }, []);

  const setLocale = useCallback((next: SupportedLocale) => {
    setLocaleState(next);
    persistPortalLocale(next);
  }, []);

  const refreshAuth = useCallback(() => {
    setState((prev) => ({ ...prev, loading: true }));
    setTick((n) => n + 1);
  }, []);

  const logout = useCallback(async () => {
    await logoutPortalSession();
    setState({ accessToken: null, actor: null, loading: false });
  }, []);

  return {
    locale,
    setLocale,
    accessToken: state.accessToken,
    actor: state.actor,
    authLoading: state.loading,
    refreshAuth,
    logout,
  };
}
