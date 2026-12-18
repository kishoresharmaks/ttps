import { DEFAULT_LOCALE, SupportedLocale, resolveLocale } from '@ttps/shared';

export function readStoredLocale(): SupportedLocale {
  if (typeof window === 'undefined') {
    return DEFAULT_LOCALE;
  }
  return resolveLocale(window.localStorage.getItem('ttps_locale'));
}

export function persistPortalLocale(locale: SupportedLocale): void {
  if (typeof window !== 'undefined') {
    window.localStorage.setItem('ttps_locale', locale);
  }
  if (typeof document !== 'undefined') {
    document.cookie = `ttps_locale=${locale}; path=/; max-age=31536000; SameSite=Lax`;
  }
}
