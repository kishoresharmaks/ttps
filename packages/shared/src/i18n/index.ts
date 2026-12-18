import { DEFAULT_LOCALE, SUPPORTED_LOCALES, SupportedLocale } from '../locales';
import { en, type TranslationDictionary } from './en';
import { ta } from './ta';

export type { TranslationDictionary } from './en';

const DICTIONARIES: Record<SupportedLocale, TranslationDictionary> = {
  en,
  ta,
};

export function isSupportedLocale(value: unknown): value is SupportedLocale {
  return typeof value === 'string' && (SUPPORTED_LOCALES as readonly string[]).includes(value);
}

export function resolveLocale(value: unknown): SupportedLocale {
  return isSupportedLocale(value) ? value : DEFAULT_LOCALE;
}

export function getTranslations(locale: unknown): TranslationDictionary {
  return DICTIONARIES[resolveLocale(locale)];
}

/**
 * DISTRICTS_AND_LANGUAGES.md:
 * Farmer-written content needs at least one language; show it as written if the other is missing.
 */
export function pickBilingualText(
  content: { en?: string | null; ta?: string | null },
  locale: unknown
): string {
  const preferred = resolveLocale(locale);
  const enText = content.en?.trim() || null;
  const taText = content.ta?.trim() || null;

  if (preferred === 'ta') {
    return taText ?? enText ?? '';
  }
  return enText ?? taText ?? '';
}
