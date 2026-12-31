import { getTranslations, pickBilingualText, resolveLocale } from '@ttps/shared';
import type { Metadata } from 'next';
import { ChevronDown, Home, Search, Sprout, Star, Users, Utensils } from 'lucide-react';
import Link from 'next/link';
import { CategoryPhotoStrip } from '../../../components/CategoryPhotoStrip';
import {
  CustomerHeader,
  CustomerMeadowFooter,
  CustomerMobileBottomBar,
  CustomerPageHero,
} from '../../../components/CustomerChrome';
import { PublicSearchTracker } from '../../../components/PublicSearchTracker';
import {
  fetchLiveDistricts,
  fetchPublicCatalogues,
  fetchPublicFarmAvailability,
  fetchPublicFarmReviews,
  fetchPublicFarms,
  resolvePublicMediaUrl,
} from '../../../lib/public-api';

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
    ? 'சரிபார்க்கப்பட்ட தமிழ்நாடு பண்ணைகள் | தாத்தா தோட்டம்'
    : 'Verified Farms in Tamil Nadu — Stays & Dining | TTPS';
  const description = isTa
    ? 'ஈரோடு, கோயம்புத்தூர், சேலம், தஞ்சாவூர், மதுரை உள்ளிட்ட தமிழ்நாடு மாவட்டங்களில் உள்ள சரிபார்க்கப்பட்ட பண்ணைகளைத் தேடுங்கள்.'
    : 'Browse verified working farms, farm stays, and Patti Samayal village dining across Erode, Coimbatore, Salem, Thanjavur, and Madurai in Tamil Nadu.';
  const canonicalUrl = `${SITE_URL}/${locale}/farms`;
  const ogImage = `${SITE_URL}/images/hero-village.jpg`;

  return {
    title,
    description,
    alternates: {
      canonical: canonicalUrl,
      languages: {
        en: `${SITE_URL}/en/farms`,
        ta: `${SITE_URL}/ta/farms`,
        'x-default': `${SITE_URL}/en/farms`,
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

export default async function PublicFarmsCatalogPage({
  params,
  searchParams,
}: Readonly<{
  params: Promise<{ locale: string }>;
  searchParams: Promise<{
    search?: string;
    districtId?: string;
    categoryCode?: string;
    hasDining?: string;
    hasFarmStay?: string;
    groupVisitSuitable?: string;
    cursor?: string;
    direction?: string;
    limit?: string;
  }>;
}>) {
  const [{ locale: rawLocale }, sp] = await Promise.all([params, searchParams]);
  const locale = resolveLocale(rawLocale);
  const t = getTranslations(locale);
  const hub = t.web.customerHub;
  const parsedLimit = sp.limit ? Math.min(50, Math.max(1, Number.parseInt(sp.limit, 10) || 18)) : 18;

  const [districts, categories, results] = await Promise.all([
    fetchLiveDistricts(),
    fetchPublicCatalogues('FARM_CATEGORY'),
    fetchPublicFarms({
      ...sp,
      direction: sp.direction === 'prev' ? 'prev' : 'next',
      limit: parsedLimit,
    }),
  ]);

  const enrichments = await Promise.all(
    results.items.map(async (farm) => {
      const [rev, avail] = await Promise.all([
        fetchPublicFarmReviews(farm.slug).catch(() => ({
          total: 0,
          averageRating: null,
          reviews: [],
        })),
        fetchPublicFarmAvailability(farm.slug).catch(() => null),
      ]);
      const prices = (avail?.experiences ?? [])
        .map((e) => e.pricePerPersonPaise)
        .filter((p) => typeof p === 'number' && p > 0);
      return {
        averageRating: rev.averageRating,
        reviewCount: rev.total,
        minPricePaise: prices.length > 0 ? Math.min(...prices) : null,
      };
    }),
  );

  const hasActiveFilters = Boolean(
    sp.search ||
      sp.districtId ||
      sp.categoryCode ||
      sp.hasDining === 'true' ||
      sp.hasFarmStay === 'true' ||
      sp.groupVisitSuitable === 'true',
  );

  return (
    <div className="flex min-h-screen flex-col bg-[#ffffff] text-[#222222] pb-16 md:pb-0">
      <CustomerHeader locale={locale} />
      <PublicSearchTracker locale={locale} searchQuery={sp.search} districtId={sp.districtId} />

      <CustomerPageHero
        eyebrow={t.web.landing.featuredEyebrow}
        title={t.web.discoverTitle}
        subtitle={t.web.discoverSubtitle}
        badge={
          <span className="rounded-full border border-[#518a36]/25 bg-[#eef3e8] px-3 py-1 text-xs font-bold text-[#244B35] tabular-nums">
            {results.pagination.total} · {t.web.verifiedBadge}
          </span>
        }
      />

      <main className="mx-auto w-full max-w-7xl flex-1 px-5 py-8 sm:px-8 sm:py-10 space-y-8">
        {/* Elevated Vayal Search Pill Toolbar */}
        <form
          method="GET"
          action={`/${locale}/farms`}
          className="space-y-3 rounded-2xl border border-[#ece3d0] bg-white p-4 shadow-[0_8px_28px_rgba(37,52,43,0.06)]"
        >
          <div className="grid gap-3 md:grid-cols-12 md:items-center">
            <div className="relative md:col-span-4">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#717171]" />
              <input
                type="text"
                name="search"
                defaultValue={sp.search || ''}
                placeholder={t.web.searchPlaceholder}
                aria-label={t.web.searchPlaceholder}
                className="h-11 w-full rounded-xl border border-[#dcd4c3] bg-[#fcfbf8] pr-3.5 pl-10 text-sm text-[#222222] placeholder:text-[#717171] focus:border-[#244B35] focus:bg-white focus:outline-none"
              />
            </div>

            <div className="relative md:col-span-3">
              <select
                name="districtId"
                defaultValue={sp.districtId || ''}
                aria-label={t.web.allDistricts}
                className="ttps-select h-11 w-full appearance-none truncate rounded-xl border border-[#dcd4c3] bg-[#fcfbf8] pr-9 pl-3.5 text-sm leading-normal text-[#222222] focus:border-[#244B35] focus:bg-white focus:outline-none"
              >
                <option value="">{t.web.allDistricts}</option>
                {districts.map((dist) => (
                  <option key={dist.id} value={dist.id}>
                    {pickBilingualText({ en: dist.nameEn, ta: dist.nameTa }, locale)}
                  </option>
                ))}
              </select>
              <ChevronDown
                className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#717171]"
                aria-hidden="true"
              />
            </div>

            <div className="relative md:col-span-3">
              <select
                name="categoryCode"
                defaultValue={sp.categoryCode || ''}
                aria-label="Farm Category"
                className="ttps-select h-11 w-full appearance-none truncate rounded-xl border border-[#dcd4c3] bg-[#fcfbf8] pr-9 pl-3.5 text-sm leading-normal text-[#222222] focus:border-[#244B35] focus:bg-white focus:outline-none"
              >
                <option value="">All Farm Categories</option>
                {categories.map((cat) => (
                  <option key={cat.id} value={cat.code}>
                    {pickBilingualText({ en: cat.labelEn, ta: cat.labelTa }, locale)}
                  </option>
                ))}
              </select>
              <ChevronDown
                className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#717171]"
                aria-hidden="true"
              />
            </div>

            <div className="flex items-center gap-2 md:col-span-2 md:justify-end">
              <button
                type="submit"
                className="inline-flex h-11 w-full items-center justify-center rounded-full bg-[#e0740f] px-5 text-sm font-semibold text-white transition hover:bg-[#c8640a] md:w-auto"
              >
                {t.web.searchButton}
              </button>
              {hasActiveFilters && (
                <Link
                  href={`/${locale}/farms`}
                  className="inline-flex h-11 shrink-0 items-center justify-center rounded-full border border-[#ece3d0] px-3.5 text-xs font-semibold text-[#222222] hover:bg-[#faf5ea]"
                >
                  Reset
                </Link>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <label className="inline-flex h-10 cursor-pointer items-center gap-2 whitespace-nowrap rounded-full border border-[#ece3d0] bg-[#faf5ea]/70 px-3.5 text-xs font-medium text-[#222222] hover:bg-[#faf5ea]">
              <input
                type="checkbox"
                name="hasDining"
                value="true"
                defaultChecked={sp.hasDining === 'true'}
                className="h-4 w-4 accent-[#244B35]"
              />
              <Utensils className="h-3.5 w-3.5 text-[#79543B]" />
              <span>{t.web.diningBadge}</span>
            </label>

            <label className="inline-flex h-10 cursor-pointer items-center gap-2 whitespace-nowrap rounded-full border border-[#ece3d0] bg-[#faf5ea]/70 px-3.5 text-xs font-medium text-[#222222] hover:bg-[#faf5ea]">
              <input
                type="checkbox"
                name="hasFarmStay"
                value="true"
                defaultChecked={sp.hasFarmStay === 'true'}
                className="h-4 w-4 accent-[#244B35]"
              />
              <Home className="h-3.5 w-3.5 text-[#518a36]" />
              <span>{t.web.farmStayBadge}</span>
            </label>

            <label className="inline-flex h-10 cursor-pointer items-center gap-2 whitespace-nowrap rounded-full border border-[#ece3d0] bg-[#faf5ea]/70 px-3.5 text-xs font-medium text-[#222222] hover:bg-[#faf5ea]">
              <input
                type="checkbox"
                name="groupVisitSuitable"
                value="true"
                defaultChecked={sp.groupVisitSuitable === 'true'}
                className="h-4 w-4 accent-[#244B35]"
              />
              <Users className="h-3.5 w-3.5 text-[#244B35]" />
              <span>{t.web.groupVisitBadge}</span>
            </label>
          </div>
        </form>

        <CategoryPhotoStrip
          locale={locale}
          categories={categories}
          activeCategoryCode={sp.categoryCode}
          basePath={`/${locale}/farms`}
          heading={locale === 'ta' ? 'பண்ணை வகை வாரியாகத் தேடுங்கள்' : 'Explore by Farm Style'}
          subtitle={
            locale === 'ta'
              ? 'உங்கள் பயணத்திற்குப் பொருத்தமான பண்ணை வகையைத் தேர்ந்தெடுக்கவும்.'
              : 'Browse verified Tamil Nadu farms by experience and style.'
          }
          showAllOption
        />

        {results.items.length === 0 ? (
          <div className="rounded-2xl border border-[#ece3d0] bg-[#faf5ea] p-10 text-center space-y-4">
            <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#eef3e8] text-[#244B35]">
              <Sprout className="h-6 w-6" />
            </span>
            <div className="space-y-1">
              <p className="text-base font-bold text-[#4b2e13]">{t.web.noFarmsFound}</p>
              <p className="mx-auto max-w-[55ch] text-xs text-[#555555]">{t.web.capacityNotice}</p>
            </div>
            {hasActiveFilters && (
              <div>
                <Link
                  href={`/${locale}/farms`}
                  className="inline-flex h-11 items-center rounded-full bg-[#e0740f] px-6 text-sm font-semibold text-white hover:bg-[#c8640a]"
                >
                  {t.web.allDistricts}
                </Link>
              </div>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {results.items.map((farm, idx) => {
              const title = pickBilingualText({ en: farm.name, ta: farm.nameTa }, locale);
              const districtLabel = pickBilingualText(
                { en: farm.district.nameEn, ta: farm.district.nameTa },
                locale,
              );
              const meta = enrichments[idx];
              const hasPrice = meta && meta.minPricePaise !== null && meta.minPricePaise > 0;

              return (
                <Link
                  key={farm.id}
                  href={`/${locale}/farms/${farm.slug}`}
                  className="group flex flex-col gap-2.5 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#244B35]"
                >
                  <div className="relative aspect-[4/3] w-full overflow-hidden rounded-2xl bg-[#f2f2f2]">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={
                        farm.media[0]
                          ? resolvePublicMediaUrl(farm.media[0].url)
                          : '/images/hero-village.jpg'
                      }
                      alt={title}
                      className="h-full w-full object-cover transition-transform duration-500 ease-out group-hover:scale-105"
                    />
                    <div className="pointer-events-none absolute top-3 left-3 flex flex-wrap gap-1.5">
                      <span className="rounded-full bg-white/95 px-2.5 py-0.5 text-[11px] font-bold text-[#222222] shadow-xs">
                        {t.web.verifiedBadge}
                      </span>
                      {farm.partnerType === 'INDEPENDENT' && farm.partnerBrandName ? (
                        <span className="rounded-full bg-[#25342B]/85 px-2.5 py-0.5 text-[11px] font-semibold text-white backdrop-blur-xs">
                          {farm.partnerBrandName}
                        </span>
                      ) : farm.partnerType === 'FRANCHISE' ? (
                        <span className="rounded-full bg-[#244B35]/90 px-2.5 py-0.5 text-[11px] font-semibold text-[#D7A85B] backdrop-blur-xs">
                          {farm.partnerBrandName || 'TTPS Franchise'}
                        </span>
                      ) : null}
                    </div>
                  </div>

                  <div className="space-y-1">
                    <div className="flex items-start justify-between gap-2">
                      <h2 className="line-clamp-2 text-[15px] font-bold leading-snug text-[#222222] group-hover:text-[#244B35]">
                        {title}
                      </h2>
                      {meta?.averageRating !== null && meta?.averageRating !== undefined && (
                        <span className="inline-flex shrink-0 items-center gap-0.5 text-xs font-semibold text-[#222222] tabular-nums">
                          <Star className="h-3.5 w-3.5 fill-[#222222]" />
                          <span>{meta.averageRating.toFixed(1)}</span>
                        </span>
                      )}
                    </div>

                    <p className="truncate text-xs text-[#717171]">
                      {farm.city ? `${farm.city}, ` : ''}
                      {districtLabel}
                    </p>

                    <div className="flex flex-wrap items-center gap-1.5 pt-0.5 text-[11px] font-medium text-[#555555]">
                      {farm.category && (
                        <span className="rounded-full bg-[#eef3e8] px-2 py-0.5 text-[#244B35]">
                          {pickBilingualText(
                            { en: farm.category.labelEn, ta: farm.category.labelTa },
                            locale,
                          )}
                        </span>
                      )}
                      {farm.hasDining && (
                        <span className="rounded-full bg-[#faf5ea] px-2 py-0.5 text-[#4b2e13]">
                          {t.web.diningBadge}
                        </span>
                      )}
                      {farm.hasFarmStay && (
                        <span className="rounded-full bg-[#eef3e8] px-2 py-0.5 text-[#244B35]">
                          {t.web.farmStayBadge}
                        </span>
                      )}
                      {farm.groupVisitSuitable && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-[#f5f5f5] px-2 py-0.5">
                          <Users className="h-3 w-3" />
                          <span>{t.web.groupVisitBadge}</span>
                        </span>
                      )}
                    </div>

                    <p className="pt-0.5 text-xs font-bold text-[#222222] tabular-nums">
                      {hasPrice
                        ? `₹${Math.round((meta.minPricePaise ?? 0) / 100)} ${hub.perGuestLabel}`
                        : hub.directContactLabel}
                    </p>
                  </div>
                </Link>
              );
            })}
          </div>
        )}

        {(results.pagination.hasPrev || results.pagination.hasNext || results.items.length > 0) && (
          <div className="mt-8 flex flex-wrap items-center justify-between gap-3 border-t border-[#ece3d0] pt-5 text-xs text-[#555555]">
            <span>
              Showing <strong className="text-[#222222] tabular-nums">{results.items.length}</strong>{' '}
              verified farms
              {typeof results.pagination.total === 'number'
                ? ` (${results.pagination.total} total matching)`
                : ''}
            </span>
            <div className="flex flex-wrap items-center gap-2">
              {(() => {
                const makeHref = (cursor: string | null | undefined, direction?: 'next' | 'prev') => {
                  const q = new URLSearchParams();
                  if (sp.search) q.set('search', sp.search);
                  if (sp.districtId) q.set('districtId', sp.districtId);
                  if (sp.categoryCode) q.set('categoryCode', sp.categoryCode);
                  if (sp.hasDining) q.set('hasDining', sp.hasDining);
                  if (sp.hasFarmStay) q.set('hasFarmStay', sp.hasFarmStay);
                  if (sp.groupVisitSuitable) q.set('groupVisitSuitable', sp.groupVisitSuitable);
                  if (sp.limit) q.set('limit', sp.limit);
                  if (cursor) {
                    q.set('cursor', cursor);
                    if (direction) q.set('direction', direction);
                  }
                  const s = q.toString();
                  return `/${locale}/farms${s ? `?${s}` : ''}`;
                };

                return (
                  <>
                    {results.pagination.hasPrev && results.pagination.prevCursor && (
                      <Link
                        href={makeHref(results.pagination.prevCursor, 'prev')}
                        className="inline-flex h-9 items-center rounded-full border border-[#d4cdc0] bg-white px-4 font-semibold text-[#222222] hover:bg-[#faf5ea]"
                      >
                        ← Previous
                      </Link>
                    )}
                    {results.pagination.hasNext && results.pagination.nextCursor && (
                      <Link
                        href={makeHref(results.pagination.nextCursor, 'next')}
                        className="inline-flex h-9 items-center rounded-full bg-[#244B35] px-4 font-semibold text-white hover:bg-[#1c3b2a]"
                      >
                        Next →
                      </Link>
                    )}
                  </>
                );
              })()}
            </div>
          </div>
        )}
      </main>

      <CustomerMeadowFooter locale={locale} />
      <CustomerMobileBottomBar locale={locale} />
    </div>
  );
}
