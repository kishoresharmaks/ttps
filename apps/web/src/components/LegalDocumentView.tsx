import { SupportedLocale, getTranslations } from '@ttps/shared';
import { FileText, Mail, RefreshCcw, ShieldCheck, Trash2, Users } from 'lucide-react';
import Link from 'next/link';
import {
  CustomerHeader,
  CustomerMeadowFooter,
  CustomerMobileBottomBar,
  CustomerPageHero,
} from './CustomerChrome';
import { LEGAL_NAV_ITEMS, type LegalDocumentDto } from '../lib/legal-api';

function getIcon(slug: string) {
  switch (slug) {
    case 'privacy':
      return ShieldCheck;
    case 'refund-policy':
      return RefreshCcw;
    case 'delete-account':
      return Trash2;
    case 'contact':
      return Mail;
    case 'community-guidelines':
      return Users;
    default:
      return FileText;
  }
}

function renderRichText(text: string) {
  const parts = text.split(/(support@thathathotam\.com|https:\/\/[^\s),]+)/g);
  return parts.map((part, idx) => {
    if (part === 'support@thathathotam.com') {
      return (
        <a
          key={idx}
          href="mailto:support@thathathotam.com"
          className="font-semibold text-[#244B35] underline underline-offset-2"
        >
          {part}
        </a>
      );
    }
    if (/^https:\/\/[^\s),]+$/.test(part)) {
      const cleaned = part.replace(/\.$/, '');
      const trailing = part.endsWith('.') ? '.' : '';
      return (
        <span key={idx}>
          <a
            href={cleaned}
            className="font-semibold text-[#244B35] underline underline-offset-2"
          >
            {cleaned}
          </a>
          {trailing}
        </span>
      );
    }
    return <span key={idx}>{part}</span>;
  });
}

export function LegalDocumentView({
  locale,
  doc,
}: {
  locale: SupportedLocale;
  doc: LegalDocumentDto;
}) {
  const t = getTranslations(locale);
  const Icon = getIcon(doc.slug);

  return (
    <div className="flex min-h-screen flex-col bg-[#ffffff] text-[#222222] pb-16 md:pb-0">
      <CustomerHeader locale={locale} />

      <CustomerPageHero
        eyebrow={t.common.brandShort}
        title={doc.title}
        subtitle={doc.subtitle ?? ''}
      />

      <main className="mx-auto w-full max-w-6xl flex-1 px-5 py-10 sm:px-8">
        <div className="grid gap-8 lg:grid-cols-[240px_1fr] lg:items-start">
          {/* Sidebar Navigation */}
          <nav
            aria-label="Legal documents"
            className="flex flex-wrap gap-2 lg:sticky lg:top-24 lg:flex-col lg:gap-1"
          >
            {LEGAL_NAV_ITEMS.map((item) => {
              const active = item.slug === doc.slug;
              return (
                <Link
                  key={item.slug}
                  href={`/${locale}/${item.slug}`}
                  className={`rounded-xl px-3.5 py-2 text-xs font-semibold transition-colors ${
                    active
                      ? 'bg-[#133822] text-white'
                      : 'text-[#4a554c] hover:bg-[#f4f1ea] hover:text-[#133822]'
                  }`}
                >
                  {locale === 'ta' ? item.labelTa : item.labelEn}
                </Link>
              );
            })}
            <Link
              href={`/${locale}/licenses`}
              className="rounded-xl px-3.5 py-2 text-xs font-semibold text-[#4a554c] transition-colors hover:bg-[#f4f1ea] hover:text-[#133822]"
            >
              {locale === 'ta' ? 'திறந்த மூல உரிமங்கள்' : 'Open-Source Licenses'}
            </Link>
          </nav>

          {/* Document Card */}
          <article className="rounded-2xl border border-[#ece3d0] bg-white p-6 shadow-xs sm:p-8 space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#f0e9da] pb-4">
              <div className="flex items-center gap-2.5 text-[#244B35]">
                <Icon className="h-5 w-5 shrink-0 text-[#518a36]" />
                <h2 className="text-lg font-bold tracking-tight">{doc.title}</h2>
              </div>
              <div className="flex flex-wrap items-center gap-2 text-xs text-[#6a6357]">
                {doc.effectiveDate && (
                  <span className="rounded-full bg-[#faf5ea] px-3 py-1 font-medium">
                    {locale === 'ta' ? 'நடைமுறை: ' : 'Effective: '}
                    {doc.effectiveDate}
                  </span>
                )}
                <span className="rounded-full bg-[#eef5ec] px-3 py-1 font-medium text-[#244B35]">
                  v{doc.version}
                </span>
              </div>
            </div>

            {doc.sections.map((section) => (
              <section key={section.heading} className="space-y-2.5">
                <h3 className="text-base font-semibold text-[#244B35]">{section.heading}</h3>
                {section.body?.map((para, i) => (
                  <p
                    key={i}
                    className="max-w-[65ch] text-sm leading-relaxed text-[#4b514c]"
                  >
                    {renderRichText(para)}
                  </p>
                ))}
                {section.bullets && section.bullets.length > 0 && (
                  <ul className="list-disc pl-5 space-y-1.5 max-w-[65ch] text-sm leading-relaxed text-[#4b514c]">
                    {section.bullets.map((bullet, i) => (
                      <li key={i}>{renderRichText(bullet)}</li>
                    ))}
                  </ul>
                )}
              </section>
            ))}

            <div className="border-t border-[#f0e9da] pt-4 text-xs text-[#777777]">
              {locale === 'ta'
                ? 'சட்ட அல்லது தரவு தொடர்பான கேள்விகளுக்கு: '
                : 'For legal, privacy, or support inquiries: '}
              <a
                href="mailto:support@thathathotam.com"
                className="font-semibold text-[#244B35] underline underline-offset-2"
              >
                support@thathathotam.com
              </a>
            </div>
          </article>
        </div>
      </main>

      <CustomerMeadowFooter locale={locale} />
      <CustomerMobileBottomBar locale={locale} />
    </div>
  );
}
