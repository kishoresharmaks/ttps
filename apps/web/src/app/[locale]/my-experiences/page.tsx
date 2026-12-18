import type { Metadata } from 'next';
import { resolveLocale } from '@ttps/shared';
import { CustomerHeader, CustomerMeadowFooter, CustomerMobileBottomBar, CustomerPageHero } from '../../../components/CustomerChrome';
import { CustomerPhase3Workspace } from '../../../components/CustomerPhase3Workspace';

export const metadata: Metadata = { title: 'My Experiences | TTPS', description: 'Plan farm trips, request group visits, and review visit points.' };

export default async function MyExperiencesPage({ params }: Readonly<{ params: Promise<{ locale: string }> }>) {
  const { locale: rawLocale } = await params;
  const locale = resolveLocale(rawLocale);
  return <main className="min-h-screen bg-[#FAF6EE] pb-20 text-[#1C271E] md:pb-0">
    <CustomerHeader locale={locale} contextTitle="My Experiences" />
    <CustomerPageHero eyebrow="Your TTPS plans" title="My Experiences" subtitle="Plan a farm trip, contact a host about group visits, and keep track of verified visit points." />
    <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6"><CustomerPhase3Workspace /></div>
    <CustomerMeadowFooter locale={locale} />
    <CustomerMobileBottomBar locale={locale} />
  </main>;
}
