import { resolveLocale } from '@ttps/shared';
import type { Metadata } from 'next';
import { HomeExperienceSwitcher } from '../../components/HomeExperienceSwitcher';
import { ResolvedFeaturedFarm } from '../../components/LandingShowcase';
import {
  fetchLiveDistricts,
  fetchPublicCatalogues,
  fetchPublicEvents,
  fetchPublicFarmAvailability,
  fetchPublicFarmReviews,
  fetchPublicFarms,
  resolvePublicMediaUrl,
} from '../../lib/public-api';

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
    ? 'தாத்தா தோட்டம் · பாட்டி சமையல் — தமிழ்நாடு பண்ணை அனுபவங்கள்'
    : 'Thatha Thottam · Patti Samayal — Verified Tamil Nadu Farm Stays';
  const description = isTa
    ? 'சரிபார்க்கப்பட்ட தமிழ்நாடு பண்ணைகளைக் கண்டறியவும், கிராமிய அனுபவங்கள் மற்றும் பாட்டி சமையல் விருந்துகளை முன்பதிவு செய்யவும், விவசாயிகளுடன் நேரடியாகத் தொடர்பு கொள்ளவும்.'
    : 'Discover verified Tamil Nadu farms, book private village experiences with Patti Samayal dining, explore farm events & workshops, or connect directly with farmers.';
  const canonicalUrl = `${SITE_URL}/${locale}`;
  const ogImage = `${SITE_URL}/images/hero-village.jpg`;

  return {
    title,
    description,
    alternates: {
      canonical: canonicalUrl,
      languages: {
        en: `${SITE_URL}/en`,
        ta: `${SITE_URL}/ta`,
        'x-default': `${SITE_URL}/en`,
      },
    },
    openGraph: {
      type: 'website',
      url: canonicalUrl,
      locale: isTa ? 'ta_IN' : 'en_IN',
      siteName: 'TTPS — Thatha Thottam · Patti Samayal',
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

export default async function LocalizedHomePage({
  params,
  searchParams,
}: Readonly<{
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ districtId?: string }>;
}>) {
  const { locale: rawLocale } = await params;
  const { districtId: rawDistrictId } = await searchParams;
  const selectedDistrictId = rawDistrictId?.trim() || undefined;
  const locale = resolveLocale(rawLocale);

  const [districts, featured, events, categories] = await Promise.all([
    fetchLiveDistricts(),
    fetchPublicFarms(selectedDistrictId ? { districtId: selectedDistrictId } : {}),
    fetchPublicEvents({ districtId: selectedDistrictId, limit: 40 }),
    fetchPublicCatalogues('FARM_CATEGORY'),
  ]);
  const selectedDistrictObj = selectedDistrictId
    ? districts.find((d) => d.id === selectedDistrictId)
    : undefined;

  const enrichmentResults = await Promise.all(
    featured.items.map(async (farm) => {
      const [reviewSummary, availability] = await Promise.all([
        fetchPublicFarmReviews(farm.slug)
          .then((res) => ({ total: res.total, averageRating: res.averageRating }))
          .catch(() => ({ total: 0, averageRating: null })),
        fetchPublicFarmAvailability(farm.slug).catch(() => null),
      ]);

      const activePrices = (availability?.experiences ?? [])
        .map((exp) => exp.pricePerPersonPaise)
        .filter((p) => typeof p === 'number' && p > 0);
      const minPricePaise = activePrices.length > 0 ? Math.min(...activePrices) : null;

      return {
        reviewSummary,
        minPricePaise,
        experienceCount: availability?.experiences.length ?? 0,
      };
    }),
  );

  const featuredFarms: ResolvedFeaturedFarm[] = featured.items.map((farm, idx) => ({
    ...farm,
    coverUrl: farm.media[0] ? resolvePublicMediaUrl(farm.media[0].url) : null,
    reviewSummary: enrichmentResults[idx]?.reviewSummary ?? { total: 0, averageRating: null },
    minPricePaise: enrichmentResults[idx]?.minPricePaise ?? null,
    experienceCount: enrichmentResults[idx]?.experienceCount ?? 0,
  }));

  const siteJsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'Organization',
        name: 'TTPS — Thatha Thottam · Patti Samayal',
        url: SITE_URL,
        logo: `${SITE_URL}/icon.svg`,
        areaServed: {
          '@type': 'State',
          name: 'Tamil Nadu',
          containedInPlace: { '@type': 'Country', name: 'India' },
        },
      },
      {
        '@type': 'WebSite',
        name: 'TTPS — Thatha Thottam · Patti Samayal',
        url: `${SITE_URL}/${locale}`,
        inLanguage: locale === 'ta' ? 'ta-IN' : 'en-IN',
        potentialAction: {
          '@type': 'SearchAction',
          target: `${SITE_URL}/${locale}/farms?search={search_term_string}`,
          'query-input': 'required name=search_term_string',
        },
      },
    ],
  };

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(siteJsonLd).replace(/</g, '\\u003c'),
        }}
      />
      <HomeExperienceSwitcher
        locale={locale}
        districts={districts}
        categories={categories}
        featuredFarms={featuredFarms}
        totalVerifiedFarms={featured.pagination.total ?? featuredFarms.length}
        events={events}
        selectedDistrictId={selectedDistrictId}
        selectedDistrictLabel={
          selectedDistrictObj
            ? locale === 'ta'
              ? selectedDistrictObj.nameTa
              : selectedDistrictObj.nameEn
            : null
        }
      />
    </>
  );
}
