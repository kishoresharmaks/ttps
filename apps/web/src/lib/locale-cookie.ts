import { SupportedLocale } from '@ttps/shared';

export function persistLocalePreference(locale: SupportedLocale): void {
  if (typeof document !== 'undefined') {
    document.cookie = `ttps_locale=${locale}; path=/; max-age=31536000; SameSite=Lax`;
  }
}
