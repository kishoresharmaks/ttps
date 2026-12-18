import { getTranslations, resolveLocale } from '@ttps/shared';
import { ArrowRight, Compass, PhoneCall, QrCode, Sprout } from 'lucide-react';
import Link from 'next/link';
import {
  CustomerHeader,
  CustomerMeadowFooter,
  CustomerMobileBottomBar,
  CustomerPageHero,
} from '../../../components/CustomerChrome';

export default async function HelpPage({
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
        title={t.web.helpTitle}
        subtitle={t.web.landing.howSubtitle}
      />

      <main className="mx-auto w-full max-w-5xl flex-1 px-5 py-10 sm:px-8 space-y-8">
        <div className="grid gap-6 md:grid-cols-3">
          {[
            { Icon: Compass, title: t.web.landing.step1Title, desc: t.web.landing.step1Desc },
            { Icon: PhoneCall, title: t.web.landing.step2Title, desc: t.web.landing.step2Desc },
            { Icon: QrCode, title: t.web.landing.step3Title, desc: t.web.landing.step3Desc },
          ].map((step) => (
            <div
              key={step.title}
              className="rounded-2xl border border-[#ece3d0] bg-white p-6 shadow-xs space-y-3"
            >
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#eef3e8] text-[#244B35]">
                <step.Icon className="h-5 w-5" />
              </span>
              <h2 className="text-base font-bold text-[#222222]">{step.title}</h2>
              <p className="text-sm leading-relaxed text-[#555555]">{step.desc}</p>
            </div>
          ))}
        </div>

        <div className="flex flex-col gap-4 rounded-2xl border border-[#eee4d0] bg-[#faf5ea] p-6 sm:flex-row sm:items-center sm:justify-between">
          <p className="max-w-[60ch] text-sm text-[#4b2e13]">{t.web.capacityNotice}</p>
          <Link
            href={`/${locale}/farms`}
            className="inline-flex min-h-[44px] shrink-0 items-center gap-2 rounded-full bg-[#e0740f] px-6 text-sm font-semibold text-white hover:bg-[#c8640a]"
          >
            <Sprout className="h-4 w-4" />
            <span>{t.web.discoverCta}</span>
            <ArrowRight className="h-4 w-4" />
          </Link>
        </div>
      </main>

      <CustomerMeadowFooter locale={locale} />
      <CustomerMobileBottomBar locale={locale} />
    </div>
  );
}
