import { resolveLocale } from '@ttps/shared';
import { HomeExperienceSwitcher } from '../../components/HomeExperienceSwitcher';
import { ResolvedFeaturedFarm } from '../../components/LandingShowcase';
import { HomeEventsShowcase } from '../../components/PublicEventsShowcase';
import {
  fetchLiveDistricts,
  fetchPublicEvents,
  fetchPublicFarmAvailability,
  fetchPublicFarmReviews,
  fetchPublicFarms,
  resolvePublicMediaUrl,
} from '../../lib/public-api';

export const dynamic = 'force-dynamic';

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

  const [districts, featured, events] = await Promise.all([
    fetchLiveDistricts(),
    fetchPublicFarms(selectedDistrictId ? { districtId: selectedDistrictId } : {}),
    fetchPublicEvents({ districtId: selectedDistrictId, limit: 40 }),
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

  return (
    <>
      <HomeExperienceSwitcher
        locale={locale}
        districts={districts}
        featuredFarms={featuredFarms}
        totalVerifiedFarms={featured.pagination.total ?? featuredFarms.length}
      />
      <div className="bg-[#faf6ee]">
        <HomeEventsShowcase
          locale={locale}
          events={events}
          districtId={selectedDistrictId}
          districtLabel={
            selectedDistrictObj
              ? locale === 'ta'
                ? selectedDistrictObj.nameTa
                : selectedDistrictObj.nameEn
              : null
          }
        />
      </div>
    </>
  );
}
