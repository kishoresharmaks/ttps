import { FARM_EVENT_CATEGORIES, FarmEventCategory, resolveLocale } from '@ttps/shared';
import type { Metadata } from 'next';
import {
  CustomerHeader,
  CustomerMeadowFooter,
  CustomerMobileBottomBar,
  CustomerPageHero,
} from '../../../components/CustomerChrome';
import { EventsDirectoryClient } from '../../../components/PublicEventsShowcase';
import { fetchLiveDistricts, fetchPublicEvents } from '../../../lib/public-api';

const SITE_URL = (process.env['NEXT_PUBLIC_SITE_URL'] ?? 'https://thathathotam.com').replace(
  /\/+$/,
  '',
);

export const dynamic = 'force-dynamic';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale: rawLocale } = await params;
  const locale = resolveLocale(rawLocale);
  const isTa = locale === 'ta';
  const title = isTa
    ? 'பண்ணை நிகழ்வுகள் & விவசாயப் பயிற்சிகள் | தாத்தா தோட்டம்'
    : 'Farm Events & Farming Workshops in Tamil Nadu | TTPS';
  const description = isTa
    ? 'கிராமிய திருவிழாக்கள், 90ஸ் விளையாட்டுகள், கெடா விருந்து மற்றும் நேரடி இயற்கை விவசாயப் பயிற்சிகளைக் கண்டறியுங்கள்.'
    : "Explore village festivals, 90's games, Keda Virundhu feasts, and hands-on organic farming workshops hosted across verified Tamil Nadu farms.";
  const canonicalUrl = `${SITE_URL}/${locale}/events`;
  const ogImage = `${SITE_URL}/images/hero-village.jpg`;

  return {
    title,
    description,
    alternates: {
      canonical: canonicalUrl,
      languages: {
        en: `${SITE_URL}/en/events`,
        ta: `${SITE_URL}/ta/events`,
        'x-default': `${SITE_URL}/en/events`,
      },
    },
    openGraph: {
      type: 'website',
      url: canonicalUrl,
      locale: isTa ? 'ta_IN' : 'en_IN',
      title,
      description,
      images: [{ url: ogImage, alt: title }],
    },
    twitter: {
      card: 'summary_large_image',
      title,
      description,
      images: [ogImage],
    },
  };
}

export default async function EventsPage({
  params,
  searchParams,
}: Readonly<{
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ category?: string; districtId?: string }>;
}>) {
  const { locale: rawLocale } = await params;
  const { category: rawCategory, districtId: rawDistrictId } = await searchParams;
  const locale = resolveLocale(rawLocale);
  const initialCategory =
    rawCategory && (FARM_EVENT_CATEGORIES as readonly string[]).includes(rawCategory)
      ? (rawCategory as FarmEventCategory)
      : undefined;

  const [events, districts] = await Promise.all([
    fetchPublicEvents({ limit: 50 }),
    fetchLiveDistricts(),
  ]);

  return (
    <div className="flex min-h-screen flex-col bg-[#faf6ee] pb-16 text-[#1c271e] md:pb-0">
      <CustomerHeader locale={locale} />
      <CustomerPageHero
        eyebrow="TTPS · Live Schedule"
        title={locale === 'ta' ? 'பண்ணை நிகழ்வுகள் & பயிற்சிகள்' : 'Farm Events & Workshops'}
        subtitle={
          locale === 'ta'
            ? 'அங்கீகரிக்கப்பட்ட தமிழ்நாடு பண்ணைகளில் நடைபெறும் திருவிழாக்கள், விளையாட்டுகள் மற்றும் இயற்கை விவசாயப் பயிற்சிகள்.'
            : "Discover live village festivals, 90's games, Keda Virundhu feasts, and hands-on farming workshops across verified Tamil Nadu farms."
        }
      />
      <main className="mx-auto w-full max-w-7xl flex-1 px-5 py-10 sm:px-8">
        <EventsDirectoryClient
          locale={locale}
          initialEvents={events}
          districts={districts}
          initialCategory={initialCategory}
          initialDistrictId={rawDistrictId?.trim() || undefined}
        />
      </main>
      <CustomerMeadowFooter locale={locale} />
      <CustomerMobileBottomBar locale={locale} />
    </div>
  );
}
