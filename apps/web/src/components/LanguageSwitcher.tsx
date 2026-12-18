'use client';

import { SUPPORTED_LOCALES, SupportedLocale, getTranslations } from '@ttps/shared';
import { Globe } from 'lucide-react';
import { usePathname, useRouter } from 'next/navigation';
import { persistLocalePreference } from '../lib/locale-cookie';

interface LanguageSwitcherProps {
  currentLocale: SupportedLocale;
  variant?: 'light' | 'darkGlass';
}

export function LanguageSwitcher({
  currentLocale,
  variant = 'light',
}: LanguageSwitcherProps) {
  const router = useRouter();
  const pathname = usePathname();
  const t = getTranslations(currentLocale);

  function handleSelect(nextLocale: SupportedLocale) {
    persistLocalePreference(nextLocale);
    if (pathname && (pathname.startsWith('/en') || pathname.startsWith('/ta'))) {
      const rest = pathname.slice(3);
      router.push(`/${nextLocale}${rest}`);
      return;
    }
    router.push(`/${nextLocale}`);
  }

  const wrapperClass =
    variant === 'darkGlass'
      ? 'inline-flex items-center gap-1 rounded-full border border-white/25 bg-[#1B2B21]/75 px-2 py-1 backdrop-blur-md'
      : 'inline-flex items-center gap-1 rounded-full border border-[#25342B]/15 bg-white/85 px-1.5 py-0.5 backdrop-blur-sm';

  return (
    <div className={wrapperClass} aria-label={t.web.switchLanguage} role="group">
      {variant === 'darkGlass' && (
        <Globe className="ml-1 h-3.5 w-3.5 text-white/80" aria-hidden="true" />
      )}
      {SUPPORTED_LOCALES.map((loc) => {
        const active = loc === currentLocale;
        const activeClass =
          variant === 'darkGlass'
            ? 'bg-white/20 text-white font-semibold'
            : 'bg-[#244B35] text-[#F5F1E7] shadow-sm font-semibold';
        const idleClass =
          variant === 'darkGlass'
            ? 'text-white/75 hover:text-white hover:bg-white/10'
            : 'text-[#25342B]/70 hover:bg-[#ebe4d4] hover:text-[#25342B]';

        return (
          <button
            key={loc}
            type="button"
            onClick={() => handleSelect(loc)}
            className={`whitespace-nowrap rounded-full px-2.5 py-1 text-xs transition active:scale-[0.97] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D7A85B] ${
              active ? activeClass : idleClass
            }`}
          >
            <span className="sm:hidden">{loc === 'en' ? 'EN' : 'தமிழ்'}</span>
            <span className="hidden sm:inline">{t.common.languages[loc]}</span>
          </button>
        );
      })}
    </div>
  );
}
