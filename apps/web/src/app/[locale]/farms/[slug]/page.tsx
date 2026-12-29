import { getTranslations, pickBilingualText, resolveLocale } from '@ttps/shared';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { FarmDetailShowcase, ResolvedFarmPhoto } from '../../../../components/FarmDetailShowcase';
import {
  fetchPublicEvents,
  fetchPublicFarmAvailability,
  fetchPublicFarmBySlug,
  fetchPublicFarmReviews,
  resolvePublicMediaUrl,
} from '../../../../lib/public-api';

const SITE_URL = (process.env['NEXT_PUBLIC_SITE_URL'] ?? 'https://thathathotam.com').replace(
  /\/+$/,
  '',
);

export const dynamic = 'force-dynamic';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string; slug: string }>;
}): Promise<Metadata> {
  const { locale: rawLocale, slug } = await params;
  const locale = resolveLocale(rawLocale);
  const farm = await fetchPublicFarmBySlug(slug);
  if (!farm) {
    return { title: 'Farm Not Found | TTPS' };
  }
  const farmName = pickBilingualText({ en: farm.name, ta: farm.nameTa }, locale);
  const districtName = pickBilingualText(
    { en: farm.district.nameEn, ta: farm.district.nameTa },
    locale,
  );
  const title = `${farmName} — ${districtName}, Tamil Nadu | TTPS`;
  const description = (
    pickBilingualText({ en: farm.description, ta: farm.descriptionTa }, locale) ||
    getTranslations(locale).web.subtitle
  ).slice(0, 158);
  const canonicalUrl = `${SITE_URL}/${locale}/farms/${slug}`;
  const ogImage = farm.media[0]
    ? resolvePublicMediaUrl(farm.media[0].url)
    : `${SITE_URL}/images/hero-village.jpg`;

  return {
    title,
    description,
    alternates: {
      canonical: canonicalUrl,
      languages: {
        en: `${SITE_URL}/en/farms/${slug}`,
        ta: `${SITE_URL}/ta/farms/${slug}`,
        'x-default': `${SITE_URL}/en/farms/${slug}`,
      },
    },
    openGraph: {
      type: 'website',
      url: canonicalUrl,
      locale: locale === 'ta' ? 'ta_IN' : 'en_IN',
      title,
      description,
      images: [{ url: ogImage, alt: farmName }],
    },
    twitter: {
      card: 'summary_large_image',
      title,
      description,
      images: [ogImage],
    },
  };
}

export default async function PublicFarmDetailPage({
  params,
}: Readonly<{
  params: Promise<{ locale: string; slug: string }>;
}>) {
  const { locale: rawLocale, slug } = await params;
  const locale = resolveLocale(rawLocale);
  const [farm, availability, reviewsData] = await Promise.all([
    fetchPublicFarmBySlug(slug),
    fetchPublicFarmAvailability(slug),
    fetchPublicFarmReviews(slug),
  ]);
  if (!farm) {
    notFound();
  }
  const farmEvents = await fetchPublicEvents({ farmId: farm.id, limit: 12 });

  const photos: ResolvedFarmPhoto[] = farm.media.map((photo) => ({
    id: photo.id,
    resolvedUrl: resolvePublicMediaUrl(photo.url),
    isCover: photo.isCover,
  }));

  const farmName = pickBilingualText({ en: farm.name, ta: farm.nameTa }, locale);
  const districtName = pickBilingualText(
    { en: farm.district.nameEn, ta: farm.district.nameTa },
    locale,
  );
  const farmJsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Home', item: `${SITE_URL}/${locale}` },
          { '@type': 'ListItem', position: 2, name: 'Farms', item: `${SITE_URL}/${locale}/farms` },
          {
            '@type': 'ListItem',
            position: 3,
            name: farmName,
            item: `${SITE_URL}/${locale}/farms/${slug}`,
          },
        ],
      },
      {
        '@type': 'TouristAttraction',
        name: farmName,
        url: `${SITE_URL}/${locale}/farms/${slug}`,
        description:
          pickBilingualText({ en: farm.description, ta: farm.descriptionTa }, locale) || undefined,
        image: photos.map((p) => p.resolvedUrl),
        address: {
          '@type': 'PostalAddress',
          addressLocality: farm.city || districtName,
          addressRegion: 'Tamil Nadu',
          addressCountry: 'IN',
        },
        ...(farm.latitude !== null && farm.longitude !== null
          ? {
              geo: {
                '@type': 'GeoCoordinates',
                latitude: farm.latitude,
                longitude: farm.longitude,
              },
            }
          : {}),
        ...(farm.approvedCapacity !== null
          ? { maximumAttendeeCapacity: farm.approvedCapacity }
          : {}),
      },
    ],
  };

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(farmJsonLd).replace(/</g, '\\u003c'),
        }}
      />
      <FarmDetailShowcase
        locale={locale}
        farm={farm}
        photos={photos}
        availability={availability}
        reviewsData={reviewsData}
        farmEvents={farmEvents}
      />
    </>
  );
}
