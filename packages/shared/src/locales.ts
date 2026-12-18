export const SUPPORTED_LOCALES = ['en', 'ta'] as const;

export type SupportedLocale = (typeof SUPPORTED_LOCALES)[number];

export const DEFAULT_LOCALE: SupportedLocale = 'en';

export const TTPS_PLATFORM = {
  shortName: 'TTPS',
  fullName: 'Thatha Thottam Patti Samayal',
  activePhase: 1,
} as const;
