import { getTranslations, pickBilingualText, resolveLocale } from '@ttps/shared';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { FarmDetailShowcase, ResolvedFarmPhoto } from '../../../../components/FarmDetailShowcase';
import { FarmEventsSection } from '../../../../components/PublicEventsShowcase';
import {
  fetchPublicEvents,
  fetchPublicFarmAvailability,
  fetchPublicFarmBySlug,
  fetchPublicFarmReviews,
  resolvePublicMediaUrl,
} from '../../../../lib/public-api';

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
  const title = `${pickBilingualText({ en: farm.name, ta: farm.nameTa }, locale)} — ${pickBilingualText({ en: farm.district.nameEn, ta: farm.district.nameTa }, locale)} | TTPS`;
  const description =
    pickBilingualText({ en: farm.description, ta: farm.descriptionTa }, locale) ||
    getTranslations(locale).web.subtitle;

  return {
    title,
    description,
    openGraph: {
      title,
      description,
      images: farm.media[0] ? [resolvePublicMediaUrl(farm.media[0].url)] : undefined,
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

  return (
    <>
      <FarmDetailShowcase
        locale={locale}
        farm={farm}
        photos={photos}
        availability={availability}
        reviewsData={reviewsData}
      />
      <div className="bg-[#faf6ee]">
        <FarmEventsSection locale={locale} events={farmEvents} />
      </div>
    </>
  );
}
