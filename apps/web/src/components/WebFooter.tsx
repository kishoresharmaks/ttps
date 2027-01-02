import { SupportedLocale, getTranslations } from '@ttps/shared';
import Link from 'next/link';

export function WebFooter({ locale }: { locale: SupportedLocale }) {
  const t = getTranslations(locale);
  const portalUrl = process.env.NEXT_PUBLIC_PORTAL_URL || 'http://localhost:3001';

  return (
    <footer className="border-t border-white/10 bg-[#25342B] text-[#F5F1E7]">
      <div className="mx-auto flex max-w-7xl flex-col gap-5 px-6 py-9 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-1.5">
          <div className="inline-flex items-center gap-2.5 text-sm font-semibold text-white">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/logo.png"
              alt="Thatha Thottam Patti Samayal"
              width={28}
              height={28}
              className="h-7 w-7 shrink-0 object-contain"
            />
            <span>{t.common.brandFull}</span>
          </div>
          <p className="text-xs text-[#F5F1E7]/70">{t.web.landing.promiseLine}</p>
        </div>
        <div className="flex flex-wrap items-center gap-5 text-xs font-medium text-[#F5F1E7]/75">
          <Link href={`/${locale}/farms`} className="transition hover:text-[#D7A85B]">
            {t.web.discoverCta}
          </Link>
          <Link href={`/${locale}/bookings`} className="transition hover:text-[#D7A85B]">
            {t.web.myBookings}
          </Link>
          <a href={portalUrl} className="transition hover:text-[#D7A85B]">
            {t.web.landing.navPartner}
          </a>
          <Link href={`/${locale}/privacy`} className="transition hover:text-white">
            {t.web.privacyTitle}
          </Link>
          <Link href={`/${locale}/terms`} className="transition hover:text-white">
            {t.web.termsTitle}
          </Link>
          <Link href={`/${locale}/refund-policy`} className="transition hover:text-white">
            {locale === 'ta' ? 'பணத் திரும்பல்' : 'Refund Policy'}
          </Link>
          <Link href={`/${locale}/delete-account`} className="transition hover:text-white">
            {locale === 'ta' ? 'கணக்கு நீக்கம்' : 'Delete Account'}
          </Link>
          <Link href={`/${locale}/contact`} className="transition hover:text-white">
            {locale === 'ta' ? 'தொடர்புக்கு' : 'Contact'}
          </Link>
          <Link href={`/${locale}/help`} className="transition hover:text-white">
            {t.web.helpTitle}
          </Link>
        </div>
      </div>
    </footer>
  );
}
