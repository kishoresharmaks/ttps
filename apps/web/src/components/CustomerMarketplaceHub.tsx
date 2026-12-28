'use client';

import {
  FarmEventDto,
  SupportedLocale,
  getTranslations,
  pickBilingualText,
} from '@ttps/shared';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import {
  ArrowLeft,
  ArrowRight,
  ChevronDown,
  Heart,
  MapPin,
  Search,
  Star,
} from 'lucide-react';
import { MotionConfig } from 'motion/react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import * as React from 'react';
import {
  CustomerAuthMeResponse,
  PublicDistrictItem,
} from '../lib/public-api';
import {
  CustomerHeader,
  CustomerMeadowFooter,
  CustomerMobileBottomBar,
  useSavedFarms,
} from './CustomerChrome';
import type { ResolvedFeaturedFarm } from './LandingShowcase';
import { HomeEventsShowcase } from './PublicEventsShowcase';

gsap.registerPlugin(ScrollTrigger);

interface CustomerMarketplaceHubProps {
  locale: SupportedLocale;
  districts: PublicDistrictItem[];
  featuredFarms: ResolvedFeaturedFarm[];
  totalVerifiedFarms: number;
  events?: FarmEventDto[];
  initialDistrictId?: string;
  customerUser: CustomerAuthMeResponse;
  onSignedOut: () => void;
}

export function CustomerMarketplaceHub({
  locale,
  districts,
  featuredFarms,
  totalVerifiedFarms,
  events = [],
  initialDistrictId = '',
  customerUser: _customerUser,
  onSignedOut,
}: CustomerMarketplaceHubProps) {
  void _customerUser;
  const t = getTranslations(locale);
  const hub = t.web.customerHub;
  const router = useRouter();
  const rootRef = React.useRef<HTMLDivElement>(null);
  const portalUrl = process.env.NEXT_PUBLIC_PORTAL_URL || 'http://localhost:3001';

  const [searchQuery, setSearchQuery] = React.useState('');
  const [selectedDistrictId, setSelectedDistrictId] = React.useState(initialDistrictId);
  const [savedOnly, setSavedOnly] = React.useState(
    () =>
      typeof window !== 'undefined' &&
      new URLSearchParams(window.location.search).get('saved') === 'true',
  );
  const { savedFarms: savedFarmIds, toggleSavedFarm: toggleSaved } = useSavedFarms();
  const [carouselIndex, setCarouselIndex] = React.useState(0);
  const [openFaqIndex, setOpenFaqIndex] = React.useState<number | null>(0);

  const diningCount = React.useMemo(
    () => featuredFarms.filter((f) => f.hasDining).length,
    [featuredFarms],
  );
  const stayCount = React.useMemo(
    () => featuredFarms.filter((f) => f.hasFarmStay).length,
    [featuredFarms],
  );

  const visibleFarms = React.useMemo(() => {
    const base = savedOnly ? featuredFarms.filter((f) => savedFarmIds[f.id]) : featuredFarms;
    if (base.length <= 5) return base;
    const sliced: ResolvedFeaturedFarm[] = [];
    for (let i = 0; i < 5; i += 1) {
      const item = base[(carouselIndex + i) % base.length];
      if (item) sliced.push(item);
    }
    return sliced;
  }, [featuredFarms, savedOnly, savedFarmIds, carouselIndex]);

  const districtCounts = React.useMemo(() => {
    const counts = new Map<string, number>();
    for (const farm of featuredFarms) {
      counts.set(farm.district.id, (counts.get(farm.district.id) ?? 0) + 1);
    }
    return counts;
  }, [featuredFarms]);

  React.useEffect(() => {
    if (!rootRef.current || typeof window === 'undefined') return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    const ctx = gsap.context(() => {
      gsap.from('.vy-hero-stagger', {
        y: 18,
        opacity: 0,
        duration: 0.65,
        stagger: 0.08,
        ease: 'power3.out',
        clearProps: 'transform,opacity',
      });

      gsap.from('.vy-bento-card', {
        scale: 0.94,
        y: 22,
        opacity: 0,
        duration: 0.6,
        stagger: 0.08,
        ease: 'power2.out',
        clearProps: 'transform,opacity',
        scrollTrigger: {
          trigger: '#vy-categories',
          start: 'top 84%',
          once: true,
        },
      });

      gsap.from('.vy-listing-card', {
        y: 20,
        opacity: 0,
        duration: 0.55,
        stagger: 0.07,
        ease: 'power2.out',
        clearProps: 'transform,opacity',
        scrollTrigger: {
          trigger: '#vy-listings',
          start: 'top 84%',
          once: true,
        },
      });
    }, rootRef);

    return () => ctx.revert();
  }, []);

  function handleSearchSubmit(event: React.FormEvent) {
    event.preventDefault();
    const qs = new URLSearchParams();
    if (searchQuery.trim()) qs.set('search', searchQuery.trim());
    if (selectedDistrictId) qs.set('districtId', selectedDistrictId);
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    router.push(`/${locale}/farms${suffix}`);
  }

  return (
    <MotionConfig reducedMotion="user">
      <div
        ref={rootRef}
        className="w-full overflow-x-clip bg-[#ffffff] text-[#222222] pb-16 md:pb-0"
      >
        <CustomerHeader
          locale={locale}
          savedCount={Object.values(savedFarmIds).filter(Boolean).length}
          onToggleSaved={() => {
            setSavedOnly((prev) => !prev);
            document.getElementById('vy-listings')?.scrollIntoView({ behavior: 'smooth' });
          }}
          onSignedOut={onSignedOut}
        />

        {/* ================================================================
            BAND 1: CENTERED VAYAL-STYLE HERO + UNIFIED SEARCH PILL
        ================================================================ */}
        <section className="relative overflow-hidden bg-gradient-to-b from-[#faf5ea] via-[#fcfbf8] to-[#ffffff] pt-12 pb-10 sm:pt-16 sm:pb-12">
          <div className="mx-auto max-w-5xl px-6 text-center space-y-5">
            <h1 className="vy-hero-stagger mx-auto max-w-5xl text-[clamp(2rem,4.1vw,3.3rem)] font-bold tracking-tight leading-[1.12] text-[#222222]">
              {hub.heroHeadline}
            </h1>
            <p className="vy-hero-stagger mx-auto max-w-2xl text-sm leading-relaxed text-[#555555] sm:text-base">
              {hub.heroSubtitle}
            </p>

            {/* Unified Pill Search Bar */}
            <form
              onSubmit={handleSearchSubmit}
              className="vy-hero-stagger mx-auto flex max-w-3xl flex-col gap-2 rounded-3xl border border-[#e5decb] bg-white p-2 shadow-[0_10px_30px_rgba(37,52,43,0.08)] sm:flex-row sm:items-center sm:rounded-full"
            >
              <div className="flex flex-1 items-center gap-2.5 px-3">
                <Search className="h-4 w-4 shrink-0 text-[#717171]" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={hub.searchPlaceholder}
                  aria-label={hub.searchPlaceholder}
                  className="h-11 w-full bg-transparent text-sm text-[#222222] placeholder:text-[#717171] focus:outline-none"
                />
              </div>

              <div className="hidden h-7 w-px bg-[#ece3d0] sm:block" aria-hidden="true" />

              <div className="flex items-center gap-2 px-3 sm:w-48">
                <MapPin className="h-4 w-4 shrink-0 text-[#518a36]" />
                <select
                  value={selectedDistrictId}
                  onChange={(e) => setSelectedDistrictId(e.target.value)}
                  aria-label={hub.anywhereLabel}
                  className="w-full bg-transparent py-2.5 text-xs font-semibold text-[#222222] focus:outline-none"
                >
                  <option value="">{hub.anywhereLabel}</option>
                  {districts.map((d) => (
                    <option key={d.id} value={d.id}>
                      {pickBilingualText({ en: d.nameEn, ta: d.nameTa }, locale)}
                    </option>
                  ))}
                </select>
              </div>

              <button
                type="submit"
                className="inline-flex h-11 shrink-0 items-center justify-center gap-2 rounded-full bg-[#e0740f] px-6 text-sm font-semibold text-white shadow-xs transition hover:bg-[#c8640a] active:scale-[0.98]"
              >
                <span>{t.web.searchButton}</span>
                <ArrowRight className="h-4 w-4" />
              </button>
            </form>

            {/* Quick Browse Chips */}
            <div className="vy-hero-stagger flex flex-wrap items-center justify-center gap-2 pt-1">
              <span className="text-xs font-medium text-[#717171]">{hub.browsePrefix}</span>
              {[
                { label: t.web.farmStayBadge, href: `/${locale}/farms?hasFarmStay=true` },
                { label: t.web.diningBadge, href: `/${locale}/farms?hasDining=true` },
                { label: t.web.landing.exp1Title, href: `/${locale}/farms` },
                { label: t.web.groupVisitBadge, href: `/${locale}/farms?groupVisitSuitable=true` },
              ].map((chip) => (
                <Link
                  key={chip.label}
                  href={chip.href}
                  className="rounded-full border border-[#e5decb] bg-white px-3.5 py-1.5 text-xs font-medium text-[#222222] transition hover:border-[#244B35] hover:bg-[#eef3e8] hover:text-[#244B35]"
                >
                  {chip.label}
                </Link>
              ))}
            </div>
          </div>
        </section>

        {/* ================================================================
            BAND 2: 3-COLUMN CATEGORY BENTO ("What would you like to do?")
        ================================================================ */}
        <section id="vy-categories" className="mx-auto max-w-7xl px-5 py-10 sm:px-8 sm:py-12">
          <h2 className="mb-5 text-xl font-bold tracking-tight text-[#4b2e13] sm:text-2xl">
            {hub.categorySectionTitle}
          </h2>

          <div className="grid grid-flow-dense grid-cols-1 gap-5 md:grid-cols-3">
            {[
              {
                title: t.web.farmStayBadge,
                count: stayCount,
                desc: hub.catStaysDesc,
                image: '/images/exp-farm-stay.jpg',
                href: `/${locale}/farms?hasFarmStay=true`,
              },
              {
                title: t.web.landing.exp1Title,
                count: totalVerifiedFarms,
                desc: hub.catActivitiesDesc,
                image: '/images/exp-activities.jpg',
                href: `/${locale}/farms`,
              },
              {
                title: t.web.diningBadge,
                count: diningCount,
                desc: hub.catFoodDesc,
                image: '/images/exp-patti-samayal.jpg',
                href: `/${locale}/farms?hasDining=true`,
              },
            ].map((cat) => (
              <Link
                key={cat.title}
                href={cat.href}
                className="vy-bento-card group relative aspect-[4/3] overflow-hidden rounded-2xl bg-[#f2f2f2] shadow-sm transition-shadow hover:shadow-xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#244B35]"
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={cat.image}
                  alt={cat.title}
                  className="h-full w-full object-cover transition-transform duration-700 ease-out group-hover:scale-105"
                />
                <span className="absolute top-3.5 left-3.5 z-10 rounded-full bg-white/95 px-3 py-1 text-xs font-bold text-[#222222] shadow-xs tabular-nums">
                  {cat.count} {hub.listedSuffix}
                </span>
                <div className="absolute inset-x-0 bottom-0 z-10 bg-gradient-to-t from-[#141810]/92 via-[#141810]/80 to-[#141810]/60 px-4 py-3.5 text-white">
                  <h3 className="text-base font-bold text-white">{cat.title}</h3>
                  <p className="mt-0.5 line-clamp-2 text-xs leading-relaxed text-white/95">
                    {cat.desc}
                  </p>
                </div>
              </Link>
            ))}
          </div>
        </section>

        {/* ================================================================
            BAND 3: LISTING CAROUSEL (DYNAMIC VERIFIED FARMS + PRICES)
        ================================================================ */}
        <section id="vy-listings" className="mx-auto max-w-7xl px-5 py-8 sm:px-8 sm:py-12">
          <div className="mb-5 flex items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <Link
                href={`/${locale}/farms`}
                className="inline-flex items-center gap-1.5 text-xl font-bold tracking-tight text-[#4b2e13] hover:text-[#244B35] sm:text-2xl"
              >
                <span>{hub.popularExperiencesTitle}</span>
                <ArrowRight className="h-5 w-5" />
              </Link>
              {savedOnly && (
                <button
                  type="button"
                  onClick={() => setSavedOnly(false)}
                  className="rounded-full bg-[#faf5ea] px-3 py-1 text-xs font-semibold text-[#79543B]"
                >
                  {hub.menuSaved} (Clear)
                </button>
              )}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                aria-label="Previous listings"
                disabled={visibleFarms.length <= 1}
                onClick={() =>
                  setCarouselIndex(
                    (i) => (i - 1 + Math.max(1, featuredFarms.length)) % Math.max(1, featuredFarms.length),
                  )
                }
                className="flex h-9 w-9 items-center justify-center rounded-full border border-[#e0dbd0] bg-white text-[#222222] transition hover:border-[#244B35] disabled:opacity-40"
              >
                <ArrowLeft className="h-4 w-4" />
              </button>
              <button
                type="button"
                aria-label="Next listings"
                disabled={visibleFarms.length <= 1}
                onClick={() =>
                  setCarouselIndex((i) => (i + 1) % Math.max(1, featuredFarms.length))
                }
                className="flex h-9 w-9 items-center justify-center rounded-full border border-[#e0dbd0] bg-white text-[#222222] transition hover:border-[#244B35] disabled:opacity-40"
              >
                <ArrowRight className="h-4 w-4" />
              </button>
            </div>
          </div>

          {visibleFarms.length === 0 ? (
            <div className="rounded-2xl border border-[#ece3d0] bg-[#faf5ea] p-8 text-center text-sm text-[#555555]">
              {t.web.noFarmsFound}
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-5">
              {visibleFarms.map((farm) => {
                const isSaved = Boolean(savedFarmIds[farm.id]);
                const farmTitle = pickBilingualText({ en: farm.name, ta: farm.nameTa }, locale);
                const distTitle = pickBilingualText(
                  { en: farm.district.nameEn, ta: farm.district.nameTa },
                  locale,
                );
                const hasPrice =
                  typeof farm.minPricePaise === 'number' && farm.minPricePaise > 0;

                return (
                  <article key={farm.id} className="vy-listing-card group flex flex-col gap-2.5">
                    <div className="relative aspect-square w-full overflow-hidden rounded-2xl bg-[#f2f2f2]">
                      <Link href={`/${locale}/farms/${farm.slug}`} className="block h-full w-full">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={farm.coverUrl || '/images/hero-village.jpg'}
                          alt={farmTitle}
                          className="h-full w-full object-cover transition-transform duration-500 ease-out group-hover:scale-105"
                        />
                      </Link>
                      <div className="pointer-events-none absolute top-3 left-3 flex flex-wrap gap-1.5">
                        <span className="rounded-full bg-white/95 px-2.5 py-0.5 text-[11px] font-bold text-[#222222] shadow-xs">
                          {t.web.verifiedBadge}
                        </span>
                        {farm.partnerType === 'INDEPENDENT' && farm.partnerBrandName ? (
                          <span className="rounded-full bg-[#25342B]/85 px-2.5 py-0.5 text-[11px] font-semibold text-white">
                            {farm.partnerBrandName}
                          </span>
                        ) : farm.partnerType === 'FRANCHISE' ? (
                          <span className="rounded-full bg-[#244B35]/90 px-2.5 py-0.5 text-[11px] font-semibold text-[#D7A85B]">
                            {farm.partnerBrandName || 'TTPS Franchise'}
                          </span>
                        ) : null}
                      </div>
                      <button
                        type="button"
                        onClick={() => toggleSaved(farm.id)}
                        aria-label={`Save ${farmTitle}`}
                        aria-pressed={isSaved}
                        className="absolute top-3 right-3 flex h-8 w-8 items-center justify-center rounded-full bg-black/35 text-white backdrop-blur-xs transition hover:bg-black/55"
                      >
                        <Heart
                          className={`h-4 w-4 ${isSaved ? 'fill-[#e0740f] text-[#e0740f]' : ''}`}
                        />
                      </button>
                    </div>

                    <Link href={`/${locale}/farms/${farm.slug}`} className="space-y-0.5">
                      <div className="flex items-start justify-between gap-2">
                        <h3 className="line-clamp-2 text-sm font-semibold leading-snug text-[#222222] group-hover:text-[#244B35]">
                          {farmTitle}
                        </h3>
                        {farm.reviewSummary.averageRating !== null && (
                          <span className="inline-flex shrink-0 items-center gap-0.5 text-xs font-semibold text-[#222222] tabular-nums">
                            <Star className="h-3 w-3 fill-[#222222]" />
                            <span>{farm.reviewSummary.averageRating.toFixed(1)}</span>
                          </span>
                        )}
                      </div>
                      <p className="truncate text-xs text-[#717171]">
                        {farm.city ? `${farm.city}, ` : ''}
                        {distTitle}
                      </p>
                      <p className="pt-0.5 text-xs font-semibold text-[#222222] tabular-nums">
                        {hasPrice
                          ? `₹${Math.round((farm.minPricePaise ?? 0) / 100)} ${hub.perGuestLabel}`
                          : hub.directContactLabel}
                      </p>
                    </Link>
                  </article>
                );
              })}
            </div>
          )}
        </section>

        {/* ================================================================
            BAND 4: CREAM REGIONAL DISTRICT EXPLORER ("Where the farms are")
        ================================================================ */}
        <section className="bg-[#faf5ea] py-12 sm:py-16">
          <div className="mx-auto max-w-7xl px-5 sm:px-8 space-y-6">
            <div>
              <h2 className="text-xl font-bold tracking-tight text-[#4b2e13] sm:text-2xl">
                {hub.whereFarmsTitle}
              </h2>
              <p className="mt-1 text-sm text-[#555555]">{hub.whereFarmsSubtitle}</p>
            </div>

            <div className="border-b border-[#ece3d0]">
              <span className="inline-block border-b-2 border-[#244B35] pb-2.5 text-sm font-semibold text-[#222222]">
                {hub.stateTabLabel}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-3 md:grid-cols-6">
              {districts.map((dist) => {
                const count = districtCounts.get(dist.id) ?? 0;
                const distLabel = pickBilingualText(
                  { en: dist.nameEn, ta: dist.nameTa },
                  locale,
                );
                return (
                  <Link
                    key={dist.id}
                    href={`/${locale}/farms?districtId=${dist.id}`}
                    className="group space-y-0.5 rounded-xl p-2 -mx-2 transition hover:bg-white/70"
                  >
                    <p className="text-sm font-semibold text-[#222222] group-hover:text-[#244B35]">
                      {distLabel}
                    </p>
                    <p className="text-xs text-[#717171] tabular-nums">
                      {count} {hub.listedSuffix}
                    </p>
                  </Link>
                );
              })}
            </div>

            <div>
              <Link
                href={`/${locale}/farms`}
                className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#244B35] hover:underline"
              >
                <span>{hub.seeAllFarmsLink}</span>
                <ArrowRight className="h-4 w-4" />
              </Link>
            </div>
          </div>
        </section>

        {/* ================================================================
            BAND 5: HOW TTPS WORKS
        ================================================================ */}
        <section className="mx-auto max-w-7xl px-5 py-12 sm:px-8 sm:py-14">
          <h2 className="mb-7 text-xl font-bold tracking-tight text-[#4b2e13] sm:text-2xl">
            {hub.howWorksTitle}
          </h2>
          <div className="grid gap-8 md:grid-cols-3">
            {[
              { n: 1, title: t.web.landing.step1Title, desc: t.web.landing.step1Desc },
              { n: 2, title: t.web.landing.step2Title, desc: t.web.landing.step2Desc },
              { n: 3, title: t.web.landing.step3Title, desc: t.web.landing.step3Desc },
            ].map((step) => (
              <div key={step.n} className="space-y-3">
                <span className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-[#eef3e8] text-xs font-bold text-[#244B35] tabular-nums">
                  {step.n}
                </span>
                <h3 className="text-base font-bold text-[#222222]">{step.title}</h3>
                <p className="text-sm leading-relaxed text-[#555555]">{step.desc}</p>
              </div>
            ))}
          </div>
        </section>

        {/* ================================================================
            BAND 6 & 7: UPCOMING FARM EVENTS + LEARN FARMING WORKSHOPS
        ================================================================ */}
        {events.length > 0 && (() => {
          const filteredEvents = selectedDistrictId
            ? events.filter((ev) => ev.districtId === selectedDistrictId)
            : events;
          const activeDistrict = selectedDistrictId
            ? districts.find((d) => d.id === selectedDistrictId)
            : undefined;
          const districtLabel = activeDistrict
            ? pickBilingualText(
                { en: activeDistrict.nameEn, ta: activeDistrict.nameTa },
                locale,
              )
            : null;
          return (
            <>
              <HomeEventsShowcase
                locale={locale}
                events={filteredEvents}
                districtId={selectedDistrictId || undefined}
                districtLabel={districtLabel}
                section="events"
              />
              <HomeEventsShowcase
                locale={locale}
                events={filteredEvents}
                districtId={selectedDistrictId || undefined}
                districtLabel={districtLabel}
                section="workshops"
              />
            </>
          );
        })()}

        {/* ================================================================
            BAND 8: RUN A FARM? HOST WITH US BANNER
        ================================================================ */}
        <section className="mx-auto max-w-7xl px-5 py-8 sm:px-8 sm:py-12">
          <div className="flex flex-col justify-between gap-6 rounded-3xl bg-[#244B35] px-7 py-8 text-white sm:flex-row sm:items-center sm:px-10 sm:py-10">
            <div className="max-w-xl space-y-2">
              <h2 className="text-2xl font-bold tracking-tight text-white">
                {hub.hostBannerTitle}
              </h2>
              <p className="text-sm leading-relaxed text-[#F5F1E7]/85">{hub.hostBannerSubtitle}</p>
            </div>
            <a
              href={`${portalUrl}/farmer`}
              className="inline-flex h-11 shrink-0 items-center justify-center gap-2 rounded-full bg-[#e0740f] px-6 text-sm font-semibold text-white shadow-sm transition hover:bg-[#c8640a]"
            >
              <span>{hub.hostBannerCta}</span>
              <ArrowRight className="h-4 w-4" />
            </a>
          </div>
        </section>

        {/* ================================================================
            BAND 9: COMMON QUESTIONS (FAQ ACCORDION)
        ================================================================ */}
        <section className="mx-auto max-w-4xl px-5 pb-14 sm:px-8">
          <h2 className="mb-5 text-xl font-bold tracking-tight text-[#4b2e13] sm:text-2xl">
            {hub.faqTitle}
          </h2>
          <div className="divide-y divide-[#ececec] border-t border-b border-[#ececec]">
            {[
              { q: hub.faq1Q, a: hub.faq1A },
              { q: hub.faq2Q, a: hub.faq2A },
              { q: hub.faq3Q, a: hub.faq3A },
            ].map((item, idx) => {
              const open = openFaqIndex === idx;
              return (
                <div key={item.q}>
                  <button
                    type="button"
                    onClick={() => setOpenFaqIndex(open ? null : idx)}
                    aria-expanded={open}
                    className="flex w-full items-center justify-between gap-4 py-4 text-left text-sm font-semibold text-[#222222] hover:text-[#244B35]"
                  >
                    <span>{item.q}</span>
                    <ChevronDown
                      className={`h-4 w-4 shrink-0 text-[#717171] transition-transform ${
                        open ? 'rotate-180' : ''
                      }`}
                    />
                  </button>
                  {open && (
                    <p className="pb-4 text-sm leading-relaxed text-[#555555]">{item.a}</p>
                  )}
                </div>
              );
            })}
          </div>
        </section>

        {/* BAND 10: FOOTER */}
        <CustomerMeadowFooter locale={locale} />
        <CustomerMobileBottomBar locale={locale} />
      </div>
    </MotionConfig>
  );
}
