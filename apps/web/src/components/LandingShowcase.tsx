'use client';

import { SupportedLocale, getTranslations } from '@ttps/shared';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import {
  ArrowLeft,
  ArrowRight,
  ChevronDown,
  Globe,
  Heart,
  Home,
  Leaf,
  MapPin,
  Mouse,
  Play,
  ShieldCheck,
  Smartphone,
  Sprout,
  Star,
  Tent,
  Tractor,
  Users,
  Utensils,
  Wheat,
  X,
} from 'lucide-react';
import { MotionConfig, motion } from 'motion/react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import * as React from 'react';
import { PublicDistrictItem, PublicFarmCardItem } from '../lib/public-api';
import { WebHeader } from './WebHeader';
import { Badge } from './ui/badge';
import { buttonClasses } from './ui/button';

const VillageSceneCanvas = dynamic(() => import('./three/VillageSceneCanvas'), {
  ssr: false,
  loading: () => null,
});

gsap.registerPlugin(ScrollTrigger);

export interface ResolvedFeaturedFarm extends PublicFarmCardItem {
  coverUrl: string | null;
  reviewSummary: {
    total: number;
    averageRating: number | null;
  };
  minPricePaise?: number | null;
  experienceCount?: number;
}

interface LandingShowcaseProps {
  locale: SupportedLocale;
  districts: PublicDistrictItem[];
  featuredFarms: ResolvedFeaturedFarm[];
  totalVerifiedFarms: number;
}

export function LandingShowcase({
  locale,
  districts,
  featuredFarms,
  totalVerifiedFarms,
}: LandingShowcaseProps) {
  const t = getTranslations(locale);
  const rootRef = React.useRef<HTMLDivElement>(null);
  const heroSectionRef = React.useRef<HTMLElement>(null);
  const heroBackdropRef = React.useRef<HTMLDivElement>(null);
  const pointerRef = React.useRef({ x: 0, y: 0 });
  const scrollProgressRef = React.useRef(0);

  const [selectedDistrictId, setSelectedDistrictId] = React.useState<string>('ALL');
  const [carouselOffset, setCarouselOffset] = React.useState(0);
  const [savedFarmIds, setSavedFarmIds] = React.useState<Record<string, boolean>>({});
  const [storyModalOpen, setStoryModalOpen] = React.useState(false);
  const [appModalOpen, setAppModalOpen] = React.useState(false);

  const diningCount = React.useMemo(
    () => featuredFarms.filter((f) => f.hasDining).length,
    [featuredFarms],
  );
  const stayCount = React.useMemo(
    () => featuredFarms.filter((f) => f.hasFarmStay).length,
    [featuredFarms],
  );
  const groupCount = React.useMemo(
    () => featuredFarms.filter((f) => f.groupVisitSuitable).length,
    [featuredFarms],
  );

  const experienceCards = React.useMemo(
    () => [
      {
        id: 'activities',
        title: t.web.landing.exp1Title,
        image: '/images/exp-activities.jpg',
        href: `/${locale}/farms`,
        count: totalVerifiedFarms,
        Icon: Sprout,
      },
      {
        id: 'patti-samayal',
        title: t.web.landing.exp2Title,
        image: '/images/exp-patti-samayal.jpg',
        href: `/${locale}/farms?hasDining=true`,
        count: diningCount,
        Icon: Utensils,
      },
      {
        id: 'animal-care',
        title: t.web.landing.exp3Title,
        image: '/images/exp-animal-care.jpg',
        href: `/${locale}/farms`,
        count: totalVerifiedFarms,
        Icon: Tractor,
      },
      {
        id: 'farm-stay',
        title: t.web.landing.exp4Title,
        image: '/images/exp-farm-stay.jpg',
        href: `/${locale}/farms?hasFarmStay=true`,
        count: stayCount,
        Icon: Home,
      },
      {
        id: 'crafts',
        title: t.web.landing.exp5Title,
        image: '/images/exp-crafts.jpg',
        href: `/${locale}/farms`,
        count: totalVerifiedFarms,
        Icon: Wheat,
      },
      {
        id: 'learn-work',
        title: t.web.landing.exp6Title,
        image: '/images/exp-learn-work.jpg',
        href: `/${locale}/farms?groupVisitSuitable=true`,
        count: groupCount,
        Icon: Users,
      },
    ],
    [locale, t, totalVerifiedFarms, diningCount, stayCount, groupCount],
  );

  const filteredFarms = React.useMemo(() => {
    if (selectedDistrictId === 'ALL') {
      return featuredFarms;
    }
    return featuredFarms.filter((f) => f.district.id === selectedDistrictId);
  }, [featuredFarms, selectedDistrictId]);

  function handleSelectDistrict(districtId: string) {
    setSelectedDistrictId(districtId);
    setCarouselOffset(0);
  }

  const visibleFarms = React.useMemo(() => {
    if (filteredFarms.length <= 4) {
      return filteredFarms;
    }
    const result: ResolvedFeaturedFarm[] = [];
    for (let i = 0; i < 4; i += 1) {
      const candidate = filteredFarms[(carouselOffset + i) % filteredFarms.length];
      if (candidate) {
        result.push(candidate);
      }
    }
    return result;
  }, [filteredFarms, carouselOffset]);

  React.useEffect(() => {
    if (!rootRef.current || typeof window === 'undefined') return;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduced) return;

    const ctx = gsap.context(() => {
      gsap.from('.gsap-hero-reveal', {
        y: 12,
        duration: 0.48,
        stagger: 0.05,
        ease: 'power2.out',
        clearProps: 'transform',
      });

      if (heroSectionRef.current && heroBackdropRef.current) {
        gsap.to(heroBackdropRef.current, {
          yPercent: 10,
          ease: 'none',
          scrollTrigger: {
            trigger: heroSectionRef.current,
            start: 'top top',
            end: 'bottom top',
            scrub: true,
            onUpdate: (self) => {
              scrollProgressRef.current = self.progress;
            },
          },
        });
      }

      gsap.from('.gsap-exp-card', {
        y: 26,
        opacity: 0,
        duration: 0.65,
        stagger: 0.07,
        ease: 'power2.out',
        clearProps: 'transform,opacity',
        scrollTrigger: {
          trigger: '#experiences',
          start: 'top 80%',
          once: true,
        },
      });

      gsap.from('.gsap-farm-card', {
        y: 24,
        opacity: 0,
        duration: 0.65,
        stagger: 0.08,
        ease: 'power2.out',
        clearProps: 'transform,opacity',
        scrollTrigger: {
          trigger: '#featured-farms',
          start: 'top 82%',
          once: true,
        },
      });
    }, rootRef);

    return () => ctx.revert();
  }, []);

  function handleHeroPointerMove(event: React.PointerEvent<HTMLElement>) {
    const rect = event.currentTarget.getBoundingClientRect();
    const nx = ((event.clientX - rect.left) / rect.width) * 2 - 1;
    const ny = -(((event.clientY - rect.top) / rect.height) * 2 - 1);
    pointerRef.current.x = nx;
    pointerRef.current.y = ny;
  }

  function handlePrevCarousel() {
    if (filteredFarms.length <= 1) return;
    setCarouselOffset((prev) => (prev - 1 + filteredFarms.length) % filteredFarms.length);
  }

  function handleNextCarousel() {
    if (filteredFarms.length <= 1) return;
    setCarouselOffset((prev) => (prev + 1) % filteredFarms.length);
  }

  function toggleFavorite(farmId: string) {
    setSavedFarmIds((prev) => ({ ...prev, [farmId]: !prev[farmId] }));
  }

  return (
    <MotionConfig reducedMotion="user">
      <div ref={rootRef} className="w-full overflow-x-clip bg-[#F5F1E7] text-[#25342B]">
        {/* ================================================================
            BAND 1: CINEMATIC HERO + OVERLAY NAVBAR + 3D ATMOSPHERE
        ================================================================ */}
        <section
          ref={heroSectionRef}
          onPointerMove={handleHeroPointerMove}
          className="relative flex min-h-[90dvh] flex-col justify-between overflow-hidden bg-[#1D3928] text-white"
        >
          {/* Photorealistic Tamil Nadu Village Backdrop */}
          <div
            ref={heroBackdropRef}
            className="pointer-events-none absolute -top-6 inset-x-0 bottom-[-12%] will-change-transform"
          >
            <img
              src="/images/hero-village.jpg"
              alt={
                locale === 'ta'
                  ? 'பசுமை வயல்கள் மற்றும் தென்னை மரங்கள் சூழ்ந்த தமிழ்நாடு பாரம்பரியப் பண்ணை வீடு'
                  : 'Sunlit Tamil Nadu heritage farmhouse surrounded by green paddy fields, coconut groves, and lily pond'
              }
              className="h-full w-full object-cover object-center"
            />
          </div>

          {/* Balanced Cinematic Legibility Scrims (Left text contrast + warm top nav backdrop) */}
          <div
            className="pointer-events-none absolute inset-0"
            style={{
              background:
                'linear-gradient(90deg, rgba(19, 39, 27, 0.84) 0%, rgba(19, 39, 27, 0.56) 44%, rgba(19, 39, 27, 0.14) 76%, rgba(19, 39, 27, 0.18) 100%)',
            }}
          />
          <div
            className="pointer-events-none absolute inset-x-0 top-0 h-32"
            style={{
              background:
                'linear-gradient(180deg, rgba(16, 33, 23, 0.78) 0%, rgba(16, 33, 23, 0) 100%)',
            }}
          />

          {/* Isolated Interactive Three.js / R3F Atmospheric Overlay */}
          <VillageSceneCanvas pointerRef={pointerRef} scrollProgressRef={scrollProgressRef} />

          {/* Unified Floating Glass Header */}
          <WebHeader
            locale={locale}
            variant="overlay"
            onOpenAbout={() => setStoryModalOpen(true)}
          />

          {/* Hero Main Typography & CTAs */}
          <div className="relative z-20 mx-auto flex w-full max-w-7xl flex-1 flex-col justify-center px-6 pt-28 pb-12 md:pt-32 md:pb-16">
            <div className="max-w-xl space-y-5">
              <p
                className={`gsap-hero-reveal text-[11px] font-semibold text-[#F5F1E7]/90 ${
                  locale === 'ta' ? 'tracking-normal' : 'tracking-[0.28em] uppercase'
                }`}
              >
                {t.web.landing.heroEyebrow}
              </p>

              <h1 className="gsap-hero-reveal text-4xl font-semibold tracking-tight text-white leading-[1.07] sm:text-5xl lg:text-[3.45rem]">
                {t.web.landing.heroTitle}
              </h1>

              <p className="gsap-hero-reveal text-xl font-medium italic text-[#D7A85B] sm:text-2xl">
                {t.web.landing.heroQuote}
              </p>

              <p className="gsap-hero-reveal max-w-md text-sm leading-relaxed text-[#F5F1E7]/90 sm:text-base">
                {t.web.landing.heroSubtitle}
              </p>

              <div className="gsap-hero-reveal flex flex-wrap items-center gap-3 pt-2 sm:flex-nowrap">
                <Link
                  href={`/${locale}/farms`}
                  className={buttonClasses('gold', 'lg', 'shadow-lg shadow-black/25')}
                >
                  <Sprout className="h-4 w-4" />
                  <span>{t.web.discoverCta}</span>
                  <ArrowRight className="h-4 w-4" />
                </Link>

                <button
                  type="button"
                  onClick={() => setStoryModalOpen(true)}
                  className={buttonClasses('outlineLight', 'lg')}
                >
                  <span className="flex h-5 w-5 items-center justify-center rounded-full border border-white/70">
                    <Play className="ml-0.5 h-2.5 w-2.5 fill-current" />
                  </span>
                  <span>{t.web.landing.watchStoryCta}</span>
                </button>

                <button
                  type="button"
                  onClick={() => setAppModalOpen(true)}
                  className={buttonClasses('ghostLight', 'lg', 'border border-white/20 px-4')}
                >
                  <Smartphone className="h-4 w-4 text-[#D7A85B]" />
                  <span>{t.web.landing.getAppCta}</span>
                </button>
              </div>
            </div>

            {/* Subtle Scroll Cue Anchored Center-Bottom */}
            <a
              href="#experiences"
              className="mt-10 hidden flex-col items-center gap-1 self-center text-[11px] font-medium text-white/80 transition hover:text-[#D7A85B] sm:inline-flex"
            >
              <Mouse className="h-5 w-5" strokeWidth={1.5} />
              <span>{t.web.landing.scrollCue}</span>
              <ChevronDown className="h-3.5 w-3.5 animate-bounce" />
            </a>
          </div>

          {/* 4-Pillar Translucent Strip + Organic Wave Transition */}
          <div className="relative z-20">
            <div className="border-t border-white/15 bg-[#1C3526]/84 backdrop-blur-md">
              <div className="mx-auto grid max-w-7xl grid-cols-2 gap-4 px-6 py-4 md:grid-cols-4 md:gap-6 md:py-5">
                {[
                  {
                    Icon: Leaf,
                    title: t.web.landing.pillar1Title,
                    desc: t.web.landing.pillar1Desc,
                  },
                  {
                    Icon: Utensils,
                    title: t.web.landing.pillar2Title,
                    desc: t.web.landing.pillar2Desc,
                  },
                  {
                    Icon: Tent,
                    title: t.web.landing.pillar3Title,
                    desc: t.web.landing.pillar3Desc,
                  },
                  {
                    Icon: Sprout,
                    title: t.web.landing.pillar4Title,
                    desc: t.web.landing.pillar4Desc,
                  },
                ].map((pillar) => (
                  <div key={pillar.title} className="flex items-start gap-2.5 sm:items-center sm:gap-3">
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[#D7A85B]/35 bg-white/5 text-[#D7A85B] sm:h-10 sm:w-10">
                      <pillar.Icon className="h-4 w-4 sm:h-5 sm:w-5" strokeWidth={1.6} />
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs font-semibold leading-snug text-white sm:text-sm">
                        {pillar.title}
                      </p>
                      <p className="text-[11px] leading-snug text-white/75 sm:text-xs">
                        {pillar.desc}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Organic Wave Edge Into Warm Cream */}
            <div className="pointer-events-none -mb-px w-full overflow-hidden leading-none bg-[#1C3526]/84">
              <svg
                viewBox="0 0 1440 48"
                fill="none"
                preserveAspectRatio="none"
                className="block h-7 w-full sm:h-10"
              >
                <path
                  d="M0 32C240 6 480 4 720 24C960 44 1200 40 1440 12V48H0V32Z"
                  fill="#F5F1E7"
                />
              </svg>
            </div>
          </div>
        </section>

        {/* ================================================================
            BAND 2: EXPERIENCES — WARM CREAM (#F5F1E7) + VILLAGE INK SKETCH
        ================================================================ */}
        <section id="experiences" className="relative bg-[#F5F1E7] pt-10 pb-0 text-[#25342B]">
          <div className="mx-auto grid max-w-7xl gap-8 px-6 lg:grid-cols-12 lg:items-center">
            {/* Left Heading + Monochrome Village Ink Sketch */}
            <div className="space-y-4 lg:col-span-3">
              <p className="text-[11px] font-semibold tracking-[0.26em] text-[#79543B] uppercase">
                {t.web.landing.experiencesEyebrow}
              </p>
              <div className="space-y-2">
                <h2 className="text-3xl font-semibold tracking-tight text-[#25342B] leading-tight">
                  {t.web.landing.experiencesTitle}
                </h2>
                <svg
                  width="112"
                  height="10"
                  viewBox="0 0 112 10"
                  fill="none"
                  aria-hidden="true"
                >
                  <path
                    d="M2 7.5C34 2.5 76 1.5 110 6.5"
                    stroke="#D7A85B"
                    strokeWidth="2.5"
                    strokeLinecap="round"
                  />
                </svg>
              </div>
              <div className="max-w-[260px] pt-1">
                <img
                  src="/images/village-sketch.jpg"
                  alt={
                    locale === 'ta'
                      ? 'தென்னை மரங்கள் அருகே தமிழ்நாடு கிராமியக் குடிசை ஓவியம்'
                      : 'Pen sketch illustration of a traditional Tamil Nadu village hut beside coconut palms'
                  }
                  className="h-auto w-full object-contain mix-blend-multiply contrast-125 brightness-105 opacity-90 [mask-image:radial-gradient(closest-side,black_68%,transparent_100%)]"
                />
              </div>
            </div>

            {/* Right 6-Card Category Showcase Strip */}
            <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-3 lg:col-span-9 xl:grid-cols-6">
              {experienceCards.map((item) => (
                <motion.div
                  key={item.id}
                  whileHover={{ y: -5 }}
                  transition={{ type: 'spring', stiffness: 280, damping: 22 }}
                  className="gsap-exp-card"
                >
                  <Link
                    href={item.href}
                    className="group flex h-full flex-col overflow-hidden rounded-2xl border border-[#25342B]/10 bg-[#25342B] shadow-md transition-shadow hover:shadow-xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#244B35]"
                  >
                    <div className="relative aspect-[4/3] w-full overflow-hidden bg-[#244B35]">
                      <img
                        src={item.image}
                        alt={item.title}
                        className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
                      />
                      <span className="absolute top-2.5 right-2.5 rounded-full bg-[#25342B]/80 px-2 py-0.5 text-[10px] font-semibold text-[#D7A85B] backdrop-blur-xs tabular-nums">
                        {item.count}
                      </span>
                    </div>
                    <div className="flex flex-1 items-center gap-2.5 bg-[#25342B] px-3 py-3 text-white">
                      <item.Icon
                        className="h-4 w-4 shrink-0 text-[#D7A85B]"
                        strokeWidth={1.75}
                      />
                      <span className="text-xs font-semibold leading-snug text-[#F5F1E7]">
                        {item.title}
                      </span>
                    </div>
                  </Link>
                </motion.div>
              ))}
            </div>
          </div>

          {/* Organic Wave Edge Into Deep Forest Green */}
          <div className="pointer-events-none -mb-px mt-10 w-full overflow-hidden bg-[#F5F1E7] leading-none">
            <svg
              viewBox="0 0 1440 52"
              fill="none"
              preserveAspectRatio="none"
              className="block h-8 w-full sm:h-11"
            >
              <path
                d="M0 16C260 44 540 46 840 22C1080 2 1280 8 1440 30V52H0V16Z"
                fill="#244B35"
              />
            </svg>
          </div>
        </section>

        {/* ================================================================
            BAND 3: FEATURED FARMS — DEEP FOREST GREEN (#244B35) DYNAMIC DATA
        ================================================================ */}
        <section id="featured-farms" className="bg-[#244B35] pt-10 pb-16 text-white">
          <div className="mx-auto grid max-w-7xl gap-8 px-6 lg:grid-cols-12 lg:items-start">
            {/* Left Dynamic Header + District Controls + Carousel Arrows */}
            <div className="space-y-5 lg:col-span-3">
              <div className="space-y-2">
                <p className="text-[11px] font-semibold tracking-[0.26em] text-[#D7A85B] uppercase">
                  {t.web.landing.featuredEyebrow}
                </p>
                <h2 className="text-3xl font-semibold tracking-tight text-white leading-tight">
                  {t.web.landing.featuredHeading}
                </h2>
              </div>

              <p className="tabular-nums text-xs font-medium text-[#F5F1E7]/75">
                {locale === 'ta'
                  ? `${districts.length} ${t.web.landing.liveDistrictsStat} · ${totalVerifiedFarms} ${t.web.landing.verifiedFarmsStat}`
                  : `${districts.length} Active ${districts.length === 1 ? 'District' : 'Districts'} · ${totalVerifiedFarms} Verified ${totalVerifiedFarms === 1 ? 'Farm' : 'Farms'}`}
              </p>

              {/* Dynamic District Filter Pills */}
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() => handleSelectDistrict('ALL')}
                  className={`rounded-full px-3 py-1 text-xs font-medium transition ${
                    selectedDistrictId === 'ALL'
                      ? 'bg-[#D7A85B] text-[#25342B] font-semibold'
                      : 'border border-white/20 bg-white/5 text-white/85 hover:bg-white/15'
                  }`}
                >
                  {t.web.landing.allLiveDistricts}
                </button>
                {districts.map((dist) => {
                  const active = selectedDistrictId === dist.id;
                  const distLabel = locale === 'ta' ? dist.nameTa : dist.nameEn;
                  return (
                    <button
                      key={dist.id}
                      type="button"
                      onClick={() => handleSelectDistrict(dist.id)}
                      className={`rounded-full px-3 py-1 text-xs font-medium transition ${
                        active
                          ? 'bg-[#D7A85B] text-[#25342B] font-semibold'
                          : 'border border-white/20 bg-white/5 text-white/85 hover:bg-white/15'
                      }`}
                    >
                      {distLabel}
                    </button>
                  );
                })}
              </div>

              {/* Prev / Next Carousel Buttons */}
              <div className="flex items-center gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={handlePrevCarousel}
                  disabled={filteredFarms.length <= 1}
                  aria-label="Previous farms"
                  className="flex h-10 w-10 items-center justify-center rounded-full border border-white/30 bg-white/10 text-white transition hover:bg-white/20 disabled:cursor-not-allowed disabled:opacity-35"
                >
                  <ArrowLeft className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={handleNextCarousel}
                  disabled={filteredFarms.length <= 1}
                  aria-label="Next farms"
                  className="flex h-10 w-10 items-center justify-center rounded-full bg-[#F5F1E7] text-[#244B35] shadow-sm transition hover:bg-white disabled:cursor-not-allowed disabled:bg-white/10 disabled:text-white/50 disabled:opacity-35"
                >
                  <ArrowRight className="h-4 w-4" />
                </button>
              </div>
            </div>

            {/* Right Dynamic Verified Farm Cards */}
            <div className="lg:col-span-9">
              {visibleFarms.length === 0 ? (
                <div className="flex flex-col items-start justify-between gap-4 rounded-2xl border border-white/15 bg-white/5 p-7 sm:flex-row sm:items-center">
                  <div className="space-y-1">
                    <p className="text-base font-semibold text-white">{t.web.noFarmsFound}</p>
                    <p className="text-xs text-white/75">{t.web.capacityNotice}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleSelectDistrict('ALL')}
                    className={buttonClasses('gold', 'sm')}
                  >
                    {t.web.landing.allLiveDistricts}
                  </button>
                </div>
              ) : (
                <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                  {visibleFarms.map((farm) => {
                    const saved = Boolean(savedFarmIds[farm.id]);
                    const hasReviews =
                      farm.reviewSummary.total > 0 && farm.reviewSummary.averageRating !== null;

                    return (
                      <motion.article
                        key={farm.id}
                        whileHover={{ y: -4 }}
                        transition={{ type: 'spring', stiffness: 280, damping: 24 }}
                        className="gsap-farm-card group flex flex-col overflow-hidden rounded-2xl border border-[#25342B]/10 bg-[#F5F1E7] text-[#25342B] shadow-lg"
                      >
                        {/* Farm Photograph + Real Rating/Verified Pill + Favorite Heart */}
                        <div className="relative aspect-[16/10] w-full overflow-hidden bg-[#1b3827]">
                          <Link href={`/${locale}/farms/${farm.slug}`} className="block h-full w-full">
                            <img
                              src={farm.coverUrl || '/images/hero-village.jpg'}
                              alt={locale === 'ta' && farm.nameTa ? farm.nameTa : farm.name}
                              className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
                            />
                          </Link>

                          <div className="pointer-events-none absolute left-3 top-3 flex flex-wrap gap-1.5">
                            {hasReviews ? (
                              <Badge variant="cream" className="shadow-sm tabular-nums">
                                <Star className="h-3 w-3 fill-[#D7A85B] text-[#D7A85B]" />
                                <span>
                                  {farm.reviewSummary.averageRating?.toFixed(1)} (
                                  {farm.reviewSummary.total})
                                </span>
                              </Badge>
                            ) : (
                              <Badge variant="cream" className="shadow-sm">
                                <ShieldCheck className="h-3 w-3 text-[#244B35]" />
                                <span>{t.web.verifiedBadge}</span>
                              </Badge>
                            )}
                            {farm.partnerType === 'INDEPENDENT' && farm.partnerBrandName ? (
                              <Badge variant="forest" className="shadow-sm">
                                <span>{farm.partnerBrandName}</span>
                              </Badge>
                            ) : farm.partnerType === 'FRANCHISE' ? (
                              <Badge variant="gold" className="shadow-sm">
                                <span>{farm.partnerBrandName || 'TTPS Franchise'}</span>
                              </Badge>
                            ) : null}
                          </div>

                          <button
                            type="button"
                            onClick={() => toggleFavorite(farm.id)}
                            aria-label={`Save ${farm.name}`}
                            aria-pressed={saved}
                            className="absolute right-3 top-3 flex h-8 w-8 items-center justify-center rounded-full bg-[#25342B]/70 text-white backdrop-blur-sm transition hover:bg-[#25342B]"
                          >
                            <Heart
                              className={`h-4 w-4 ${
                                saved ? 'fill-[#D7A85B] text-[#D7A85B]' : 'text-white'
                              }`}
                            />
                          </button>
                        </div>

                        {/* Clean Cream Card Details */}
                        <Link
                          href={`/${locale}/farms/${farm.slug}`}
                          className="flex flex-1 flex-col justify-between gap-2.5 p-4"
                        >
                          <div className="space-y-1">
                            <h3 className="line-clamp-2 text-[15px] font-semibold leading-snug text-[#25342B] group-hover:text-[#244B35]">
                              {locale === 'ta' && farm.nameTa ? farm.nameTa : farm.name}
                            </h3>
                            <p className="flex items-center gap-1 truncate text-xs text-[#79543B]">
                              <MapPin className="h-3.5 w-3.5 shrink-0 text-[#6F8F48]" />
                              <span className="truncate">
                                {farm.city ? `${farm.city}, ` : ''}
                                {locale === 'ta' ? farm.district.nameTa : farm.district.nameEn}
                                {locale === 'ta' ? ', தமிழ்நாடு' : ', TN'}
                              </span>
                            </p>
                          </div>

                          <div className="flex items-center justify-between gap-2 border-t border-[#25342B]/10 pt-2.5 text-[11px] font-medium text-[#25342B]/75">
                            <span className="shrink-0 tabular-nums">
                              {t.web.verifiedBadge}
                            </span>
                            <span className="truncate font-semibold text-[#244B35]">
                              {farm.hasDining
                                ? t.web.diningBadge
                                : farm.hasFarmStay
                                  ? t.web.farmStayBadge
                                  : t.web.verifiedBadge}
                            </span>
                          </div>
                        </Link>
                      </motion.article>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </section>

        {/* ================================================================
            INTERACTIVE DIALOGS: WATCH OUR STORY & GET THE APP
        ================================================================ */}
        {storyModalOpen && (
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="story-modal-title"
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-xs"
            onClick={() => setStoryModalOpen(false)}
          >
            <div
              className="w-full max-w-lg rounded-3xl border border-[#244B35]/15 bg-[#F5F1E7] p-6 text-[#25342B] shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-start justify-between gap-4">
                <div className="space-y-1">
                  <p
                    className={`text-[11px] font-semibold text-[#79543B] ${
                      locale === 'ta' ? 'tracking-normal' : 'tracking-[0.22em] uppercase'
                    }`}
                  >
                    {t.web.landing.eyebrow}
                  </p>
                  <h3 id="story-modal-title" className="text-xl font-semibold text-[#25342B]">
                    {t.web.landing.storyModalTitle}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setStoryModalOpen(false)}
                  aria-label="Close"
                  className="flex h-8 w-8 items-center justify-center rounded-full border border-[#25342B]/15 text-[#25342B]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <p className="mt-4 text-sm leading-relaxed text-[#25342B]/85">
                {t.web.landing.storyModalDesc}
              </p>
              <div className="mt-5 grid gap-2.5 sm:grid-cols-3">
                <div className="rounded-2xl bg-white p-3">
                  <p className="text-xs font-semibold text-[#244B35]">1. {t.web.landing.step1Title}</p>
                </div>
                <div className="rounded-2xl bg-white p-3">
                  <p className="text-xs font-semibold text-[#244B35]">2. {t.web.landing.step2Title}</p>
                </div>
                <div className="rounded-2xl bg-white p-3">
                  <p className="text-xs font-semibold text-[#244B35]">3. {t.web.landing.step3Title}</p>
                </div>
              </div>
              <div className="mt-6 flex justify-end gap-2.5">
                <Link
                  href={`/${locale}/farms`}
                  onClick={() => setStoryModalOpen(false)}
                  className={buttonClasses('forest', 'md')}
                >
                  {t.web.discoverCta}
                  <ArrowRight className="h-4 w-4" />
                </Link>
              </div>
            </div>
          </div>
        )}

        {appModalOpen && (
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="app-modal-title"
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-xs"
            onClick={() => setAppModalOpen(false)}
          >
            <div
              className="w-full max-w-md rounded-3xl border border-[#244B35]/15 bg-[#F5F1E7] p-6 text-[#25342B] shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-start justify-between gap-4">
                <div className="flex items-center gap-2.5">
                  <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#244B35] text-[#D7A85B]">
                    <Globe className="h-5 w-5" />
                  </span>
                  <h3 id="app-modal-title" className="text-lg font-semibold text-[#25342B]">
                    {t.web.landing.appModalTitle}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setAppModalOpen(false)}
                  aria-label="Close"
                  className="flex h-8 w-8 items-center justify-center rounded-full border border-[#25342B]/15 text-[#25342B]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <p className="mt-4 text-sm leading-relaxed text-[#25342B]/85">
                {t.web.landing.appModalDesc}
              </p>
              <div className="mt-6 flex flex-wrap justify-end gap-2.5">
                <Link
                  href={`/${locale}/bookings`}
                  onClick={() => setAppModalOpen(false)}
                  className={buttonClasses('outlineCream', 'md')}
                >
                  {t.web.myBookings}
                </Link>
                <Link
                  href={`/${locale}/farms`}
                  onClick={() => setAppModalOpen(false)}
                  className={buttonClasses('forest', 'md')}
                >
                  {t.web.discoverCta}
                </Link>
              </div>
            </div>
          </div>
        )}
      </div>
    </MotionConfig>
  );
}
