import {
  DEFAULT_LOCALE,
  SUPPORTED_LOCALES,
  SupportedLocale,
  TTPS_PLATFORM,
  getTranslations,
} from '@ttps/shared';

export function getMobileAppMetadata(locale: SupportedLocale = DEFAULT_LOCALE) {
  return {
    name: TTPS_PLATFORM.shortName,
    fullName: TTPS_PLATFORM.fullName,
    activePhase: TTPS_PLATFORM.activePhase,
    defaultLocale: DEFAULT_LOCALE,
    supportedLocales: [...SUPPORTED_LOCALES],
    translations: getTranslations(locale),
  };
}
