import { getTranslations, resolveLocale } from '@ttps/shared';
import { ShieldCheck } from 'lucide-react';
import {
  CustomerHeader,
  CustomerMeadowFooter,
  CustomerMobileBottomBar,
  CustomerPageHero,
} from '../../../components/CustomerChrome';

export default async function PrivacyPage({
  params,
}: Readonly<{ params: Promise<{ locale: string }> }>) {
  const { locale: rawLocale } = await params;
  const locale = resolveLocale(rawLocale);
  const t = getTranslations(locale);

  return (
    <div className="flex min-h-screen flex-col bg-[#ffffff] text-[#222222] pb-16 md:pb-0">
      <CustomerHeader locale={locale} />

      <CustomerPageHero
        eyebrow={t.common.brandShort}
        title={t.web.privacyTitle}
        subtitle="How TTPS safeguards farmer personal contact details, customer bookings, and public listing transparency."
      />

      <main className="mx-auto w-full max-w-4xl flex-1 px-5 py-10 sm:px-8">
        <div className="rounded-2xl border border-[#ece3d0] bg-white p-6 sm:p-8 shadow-xs space-y-5">
          <div className="flex items-center gap-2.5 text-[#244B35]">
            <ShieldCheck className="h-5 w-5 text-[#518a36]" />
            <h2 className="text-lg font-bold">Privacy & Consent Commitments</h2>
          </div>
          <p className="max-w-[65ch] text-sm leading-relaxed text-[#555555]">
            TTPS never publishes private farmer email addresses or private login numbers on public
            farm listings. Public call and WhatsApp buttons are shown only when a farmer explicitly
            provides public contact consent.
          </p>
          <p className="max-w-[65ch] text-sm leading-relaxed text-[#555555]">
            Aggregate search, farm profile view, and direct contact-intent events help verified
            farmers and district teams understand visitor interest while keeping individual personal
            records confidential.
          </p>
        </div>
      </main>

      <CustomerMeadowFooter locale={locale} />
      <CustomerMobileBottomBar locale={locale} />
    </div>
  );
}
