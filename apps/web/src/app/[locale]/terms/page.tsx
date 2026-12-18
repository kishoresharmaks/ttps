import { getTranslations, resolveLocale } from '@ttps/shared';
import { FileText } from 'lucide-react';
import {
  CustomerHeader,
  CustomerMeadowFooter,
  CustomerMobileBottomBar,
  CustomerPageHero,
} from '../../../components/CustomerChrome';

export default async function TermsPage({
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
        title={t.web.termsTitle}
        subtitle="Platform guidelines governing farm discovery, direct contact events, experience bookings, and approved capacities."
      />

      <main className="mx-auto w-full max-w-4xl flex-1 px-5 py-10 sm:px-8">
        <div className="rounded-2xl border border-[#ece3d0] bg-white p-6 sm:p-8 shadow-xs space-y-5">
          <div className="flex items-center gap-2.5 text-[#244B35]">
            <FileText className="h-5 w-5 text-[#e0740f]" />
            <h2 className="text-lg font-bold">Platform & Farm Visit Terms</h2>
          </div>
          <p className="max-w-[65ch] text-sm leading-relaxed text-[#555555]">
            Public farm listings represent Admin-verified farms within LIVE Tamil Nadu districts.
            Independent Network Partners listed on TTPS preserve their own independent business
            identities.
          </p>
          <p className="max-w-[65ch] text-sm leading-relaxed text-[#555555]">
            {t.web.capacityNotice} When a farm opens scheduled online booking slots, confirmed
            reservations issue a signed QR visit pass for gate check-in and check-out.
          </p>
        </div>
      </main>

      <CustomerMeadowFooter locale={locale} />
      <CustomerMobileBottomBar locale={locale} />
    </div>
  );
}
