'use client';

import {
  FarmEventDto,
  SupportedLocale,
  getTranslations,
  pickBilingualText,
} from '@ttps/shared';
import {
  ArrowLeft,
  Car,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Heart,
  Home,
  Images,
  MapPin,
  Share2,
  ShieldCheck,
  Star,
  Utensils,
  X,
} from 'lucide-react';
import Link from 'next/link';
import * as React from 'react';
import {
  PublicFarmAvailability,
  PublicFarmDetail,
  PublicFarmReviewsResponse,
  resolvePublicMediaUrl,
  trackPublicAnalyticsEvent,
} from '../lib/public-api';
import {
  CustomerHeader,
  CustomerMeadowFooter,
  CustomerMobileBottomBar,
  useSavedFarms,
} from './CustomerChrome';
import { PublicBookingPanel } from './PublicBookingPanel';
import { PublicFarmActions } from './PublicFarmActions';

export interface ResolvedFarmPhoto {
  id: string;
  resolvedUrl: string;
  isCover: boolean;
}

import { FarmEventsSection } from './PublicEventsShowcase';

interface FarmDetailShowcaseProps {
  locale: SupportedLocale;
  farm: PublicFarmDetail;
  photos: ResolvedFarmPhoto[];
  availability: PublicFarmAvailability | null;
  reviewsData: PublicFarmReviewsResponse;
  farmEvents?: FarmEventDto[];
}

function getSafeExternalHttpUrl(raw: string | null | undefined): string | null {
  if (!raw) return null;
  try {
    const parsed = new URL(raw.trim());
    return parsed.protocol === 'http:' || parsed.protocol === 'https:' ? parsed.toString() : null;
  } catch {
    return null;
  }
}

export function FarmDetailShowcase({
  locale,
  farm,
  photos,
  availability,
  reviewsData,
  farmEvents = [],
}: FarmDetailShowcaseProps) {
  const t = getTranslations(locale);
  const displayName = pickBilingualText({ en: farm.name, ta: farm.nameTa }, locale);
  const districtName = pickBilingualText(
    { en: farm.district.nameEn, ta: farm.district.nameTa },
    locale,
  );
  const locationText = [
    [farm.villageArea, farm.city, farm.taluk].filter(Boolean).join(', '),
    `${districtName}, Tamil Nadu`,
  ]
    .filter(Boolean)
    .join(' · ');

  const [activePhotoIndex, setActivePhotoIndex] = React.useState(0);
  const [lightboxOpen, setLightboxOpen] = React.useState(false);
  const [lightboxMounted, setLightboxMounted] = React.useState(false);
  const [activeSection, setActiveSection] = React.useState<'overview' | 'about' | 'reviews' | 'where'>('overview');
  const { savedFarms, toggleSavedFarm } = useSavedFarms();
  const saved = Boolean(savedFarms[farm.id]);
  const [showFullStory, setShowFullStory] = React.useState(false);
  const [copiedShare, setCopiedShare] = React.useState(false);

  const openLightbox = React.useCallback((index?: number) => {
    if (typeof index === 'number') setActivePhotoIndex(index);
    setLightboxMounted(true);
    window.requestAnimationFrame(() => setLightboxOpen(true));
  }, []);

  const closeLightbox = React.useCallback(() => {
    setLightboxOpen(false);
  }, []);

  React.useEffect(() => {
    if (lightboxOpen || !lightboxMounted) return;
    const timer = window.setTimeout(() => setLightboxMounted(false), 180);
    return () => window.clearTimeout(timer);
  }, [lightboxOpen, lightboxMounted]);

  React.useEffect(() => {
    const ids: Array<'overview' | 'about' | 'reviews' | 'where'> = [
      'overview',
      'about',
      'reviews',
      'where',
    ];
    const elements = ids
      .map((id) => document.getElementById(id))
      .filter((el): el is HTMLElement => Boolean(el));
    if (elements.length === 0 || typeof IntersectionObserver === 'undefined') return;

    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((entry) => entry.isIntersecting)
          .sort((a, b) => b.intersectionRatio - a.intersectionRatio);
        const top = visible[0]?.target?.id;
        if (top && ids.includes(top as typeof ids[number])) {
          setActiveSection(top as typeof ids[number]);
        }
      },
      { rootMargin: '-120px 0px -55% 0px', threshold: [0.1, 0.35, 0.6] },
    );

    for (const el of elements) observer.observe(el);
    return () => observer.disconnect();
  }, []);

  function handleToggleSave() {
    toggleSavedFarm(farm.id);
  }

  const heroPhotos =
    photos.length > 0
      ? photos
      : [{ id: 'fallback', resolvedUrl: '/images/hero-village.jpg', isCover: true }];
  const primaryPhoto = heroPhotos[activePhotoIndex] ?? heroPhotos[0];

  React.useEffect(() => {
    if (!lightboxOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') closeLightbox();
      if (event.key === 'ArrowRight') {
        setActivePhotoIndex((i) => (i + 1) % heroPhotos.length);
      }
      if (event.key === 'ArrowLeft') {
        setActivePhotoIndex((i) => (i - 1 + heroPhotos.length) % heroPhotos.length);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [lightboxOpen, heroPhotos.length, closeLightbox]);

  async function handleTopShare() {
    trackPublicAnalyticsEvent({
      eventType: 'share_clicked',
      farmId: farm.id,
      districtId: farm.district.id,
      locale,
    });
    const shareUrl = window.location.href;
    if (navigator.share) {
      await navigator.share({ title: displayName, url: shareUrl }).catch(() => {});
      return;
    }
    if (navigator.clipboard) {
      await navigator.clipboard.writeText(shareUrl).catch(() => {});
      setCopiedShare(true);
      setTimeout(() => setCopiedShare(false), 2000);
    }
  }

  const includedHighlights = [
    ...farm.activities.map((a) => pickBilingualText({ en: a.nameEn, ta: a.nameTa }, locale)),
    ...farm.foodItems.map((m) => {
      const label = pickBilingualText({ en: m.nameEn, ta: m.nameTa }, locale);
      return m.mealType ? `${label} (${m.mealType})` : label;
    }),
    ...farm.facilities.map((f) => pickBilingualText({ en: f.nameEn, ta: f.nameTa }, locale)),
  ];

  const vehicles = [
    farm.carAccess ? 'Car' : null,
    farm.vanAccess ? 'Van' : null,
    farm.busAccess ? 'Bus' : null,
  ]
    .filter(Boolean)
    .join(', ');

  const safePartnerWebsite =
    farm.partnerType === 'INDEPENDENT'
      ? getSafeExternalHttpUrl(farm.partnerProfile?.websiteUrl)
      : null;

  const hostName =
    farm.partnerType === 'INDEPENDENT' && farm.partnerBrandName
      ? farm.partnerBrandName
      : farm.farmerDisplayName || displayName;
  const hostInitial = hostName.slice(0, 1).toUpperCase();
  const mapsHref =
    farm.latitude !== null && farm.longitude !== null
      ? `https://www.google.com/maps/search/?api=1&query=${farm.latitude},${farm.longitude}`
      : null;

  return (
      <div className="min-h-screen bg-[#ffffff] text-[#222222] pb-24 md:pb-0">
        <CustomerHeader locale={locale} contextTitle={displayName} />

        {/* ================================================================
            VAYAL-STYLE TOP HERO TITLE + PHOTO GALLERY MOSAIC
        ================================================================ */}
        <div className="mx-auto max-w-[1040px] px-5 pt-6 pb-4 sm:px-6">
          <Link
            href={`/${locale}/farms`}
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#717171] transition-[color,transform] duration-150 ease-[var(--ease-out)] hover:text-[#222222] active:scale-[0.97]"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>{t.web.discoverCta}</span>
          </Link>

          <h1 className="mt-3 text-2xl font-bold tracking-tight text-[#222222] sm:text-3xl">
            {displayName}
          </h1>

          <div className="mt-2.5 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2.5 text-sm text-[#555555]">
              <span className="inline-flex items-center gap-1 rounded-full bg-[#eef3e8] px-3 py-1 text-xs font-semibold text-[#244B35]">
                <ShieldCheck className="h-3.5 w-3.5 text-[#518a36]" />
                <span>{t.web.verifiedBadge}</span>
              </span>
              {farm.partnerType === 'INDEPENDENT' && farm.partnerBrandName && (
                <span className="rounded-full border border-[#ece3d0] bg-[#faf5ea] px-3 py-1 text-xs font-semibold text-[#4b2e13]">
                  {farm.partnerBrandName}
                </span>
              )}
              <span>{farm.city || districtName}</span>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleTopShare}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-full px-3 text-xs font-semibold text-[#222222] underline-offset-4 transition-[background-color,color,transform] duration-150 ease-[var(--ease-out)] hover:bg-[#faf5ea] hover:underline active:scale-[0.97]"
              >
                <Share2 className="h-3.5 w-3.5" />
                <span>{copiedShare ? t.web.copiedNotice : t.web.shareAction}</span>
              </button>
              <button
                type="button"
                onClick={handleToggleSave}
                aria-pressed={saved}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-full px-3 text-xs font-semibold text-[#222222] underline-offset-4 transition-[background-color,color,transform] duration-150 ease-[var(--ease-out)] hover:bg-[#faf5ea] hover:underline active:scale-[0.97]"
              >
                <Heart
                  className={`h-3.5 w-3.5 transition-[color,fill,transform] duration-150 ease-[var(--ease-out)] ${
                    saved ? 'fill-[#e0740f] text-[#e0740f]' : ''
                  }`}
                />
                <span>{saved ? 'Saved' : 'Save'}</span>
              </button>
            </div>
          </div>

          {/* Photo Mosaic or Crisp Full-Width Frame */}
          <div className="relative mt-5 overflow-hidden rounded-[18px] bg-[#f2f2f2]">
            {heroPhotos.length === 1 ? (
              <button
                type="button"
                onClick={() => openLightbox(0)}
                className="group block w-full text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#244B35]"
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={heroPhotos[0]?.resolvedUrl || '/images/hero-village.jpg'}
                  alt={displayName}
                  className="photo-tile-zoom h-[280px] w-full object-cover sm:h-[420px]"
                />
              </button>
            ) : (
              <div className="grid grid-cols-1 gap-2 sm:h-[420px] sm:grid-cols-4 sm:grid-rows-2">
                <button
                  type="button"
                  onClick={() => openLightbox(0)}
                  className="group relative overflow-hidden sm:col-span-2 sm:row-span-2"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={heroPhotos[0]?.resolvedUrl || '/images/hero-village.jpg'}
                    alt={displayName}
                    className="photo-tile-zoom h-64 w-full object-cover sm:h-full"
                  />
                </button>
                {heroPhotos.slice(1, 5).map((photo, idx) => (
                  <button
                    key={photo.id}
                    type="button"
                    onClick={() => openLightbox(idx + 1)}
                    className="group relative hidden overflow-hidden sm:block"
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={photo.resolvedUrl}
                      alt={`${displayName} ${idx + 2}`}
                      className="photo-tile-zoom h-full w-full object-cover"
                    />
                  </button>
                ))}
              </div>
            )}

            <button
              type="button"
              onClick={() => openLightbox()}
              className="absolute right-4 bottom-4 inline-flex items-center gap-1.5 rounded-full border border-[#222222]/15 bg-white/95 px-3.5 py-1.5 text-xs font-semibold text-[#222222] shadow-sm transition-[background-color,transform] duration-150 ease-[var(--ease-out)] hover:bg-white active:scale-[0.97]"
            >
              <Images className="h-3.5 w-3.5 text-[#244B35]" />
              <span className="tabular-nums">
                Show all {heroPhotos.length} {heroPhotos.length === 1 ? 'photo' : 'photos'}
              </span>
            </button>
          </div>

          {heroPhotos.length < 4 && (
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#ece3d0] bg-[#fcfaf5] px-4 py-2.5 text-xs text-[#555555]">
              <span>
                <strong className="font-semibold text-[#222222]">
                  {heroPhotos.length} verified photo uploaded so far.
                </strong>{' '}
                Ask the host directly on WhatsApp or phone for extra views (entrance, stay, dining,
                activities, restrooms, surroundings).
              </span>
              <a
                href="#where"
                className="shrink-0 font-semibold text-[#244B35] underline underline-offset-2"
              >
                Request photos
              </a>
            </div>
          )}
        </div>

        {/* ================================================================
            STICKY SECTION TABS BAR
        ================================================================ */}
        <nav
          aria-label="Sections"
          className="glass-chrome sticky top-[58px] z-30"
        >
          <div className="mx-auto flex max-w-[1040px] items-center justify-between gap-4 px-4 sm:px-6">
            <div className="flex items-center gap-4 overflow-x-auto text-xs font-semibold sm:gap-6 sm:text-sm [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              {(
                [
                  { id: 'overview', href: '#overview', label: 'Overview' },
                  { id: 'about', href: '#about', label: 'About', desktopLabel: 'About this farm' },
                  { id: 'reviews', href: '#reviews', label: `Reviews (${reviewsData.total})` },
                  { id: 'where', href: '#where', label: 'Location', desktopLabel: "Where you'll be" },
                ] as Array<{
                  id: 'overview' | 'about' | 'reviews' | 'where';
                  href: string;
                  label: string;
                  desktopLabel?: string;
                }>
              ).map((tab) => {
                const isActive = activeSection === tab.id;
                return (
                  <a
                    key={tab.href}
                    href={tab.href}
                    aria-current={isActive ? 'location' : undefined}
                    onClick={() => setActiveSection(tab.id)}
                    className={`whitespace-nowrap border-b-2 py-3 sm:py-3.5 transition-[color,border-color] duration-150 ease-[var(--ease-out)] ${
                      isActive
                        ? 'border-[#222222] text-[#222222]'
                        : 'border-transparent text-[#717171] hover:text-[#222222]'
                    }`}
                  >
                    {tab.desktopLabel ? (
                      <>
                        <span className="sm:hidden">{tab.label}</span>
                        <span className="hidden sm:inline">{tab.desktopLabel}</span>
                      </>
                    ) : (
                      tab.label
                    )}
                  </a>
                );
              })}
            </div>

            <a
              href="#booking-sidebar"
              className="hidden shrink-0 rounded-full bg-[#e0740f] px-4 py-1.5 text-xs font-semibold text-white transition-[background-color,transform] duration-150 ease-[var(--ease-out)] hover:bg-[#c8640a] active:scale-[0.97] sm:inline-flex"
            >
              Check availability
            </a>
          </div>
        </nav>

        {/* ================================================================
            MAIN 2-COLUMN VAYAL DETAIL BODY + STICKY BOOKING SIDEBAR
        ================================================================ */}
        <main className="mx-auto max-w-[1040px] px-5 py-8 sm:px-6 sm:py-10">
          <div className="grid items-start gap-10 lg:grid-cols-[1fr_380px]">
            {/* Left Column */}
            <div className="space-y-7 min-w-0">
              <section id="overview" className="space-y-4">
                <div>
                  <h2 className="text-xl font-bold tracking-tight text-[#222222] sm:text-2xl">
                    {farm.hasFarmStay ? 'Farm stay' : 'Working farm experience'} in{' '}
                    {farm.city || districtName}, Tamil Nadu
                  </h2>
                  <p className="mt-1 text-sm text-[#555555] tabular-nums">
                    {farm.category
                      ? `${pickBilingualText({ en: farm.category.labelEn, ta: farm.category.labelTa }, locale)} · `
                      : ''}
                    {farm.approvedCapacity !== null
                      ? `Up to ${farm.approvedCapacity} guests`
                      : 'Verified farm visit'}
                    {farm.hasDining ? ` · ${t.web.diningBadge}` : ''}
                    {farm.hasFarmStay ? ` · ${t.web.farmStayBadge}` : ''}
                    {farm.groupVisitSuitable ? ` · ${t.web.groupVisitBadge}` : ''}
                  </p>
                </div>

                {/* Host Summary */}
                <div className="flex items-center gap-3.5 border-t border-[#ececec] pt-5">
                  <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[#518a36] text-base font-bold text-white">
                    {hostInitial}
                  </span>
                  <div className="space-y-0.5">
                    <p className="text-sm font-semibold text-[#518a36]">
                      {farm.farmerId ? (
                        <Link
                          href={`/${locale}/farmers/${farm.farmerId}`}
                          className="hover:underline underline-offset-4"
                        >
                          Hosted by {hostName} →
                        </Link>
                      ) : (
                        <>Hosted by {hostName}</>
                      )}
                    </p>
                    <p className="text-xs text-[#717171] tabular-nums">
                      {districtName}
                      {farm.partnerType === 'INDEPENDENT' && farm.partnerBrandName
                        ? ` · Independent Partner (${farm.partnerBrandName})`
                        : farm.partnerType === 'FRANCHISE'
                          ? ` · ${farm.partnerBrandName || 'TTPS Franchise'}`
                          : ''}
                      {reviewsData.averageRating !== null
                        ? ` · ★ ${reviewsData.averageRating} (${reviewsData.total} verified)`
                        : ` · ${t.web.verifiedBadge}`}
                    </p>
                  </div>
                </div>

                {farm.partnerType === 'INDEPENDENT' &&
                  (farm.partnerProfile?.description || safePartnerWebsite) && (
                    <div className="rounded-xl border border-[#e7e1d5] bg-[#fcfaf5] px-4 py-3 text-xs space-y-1.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-semibold text-[#244B35]">
                          About {farm.partnerProfile?.businessBrandName || farm.partnerBrandName}
                        </span>
                        {safePartnerWebsite && (
                          <a
                            href={safePartnerWebsite}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 font-semibold text-[#244B35] underline-offset-2 hover:underline"
                          >
                            <span>Visit Partner Website</span>
                            <ExternalLink className="h-3.5 w-3.5" />
                          </a>
                        )}
                      </div>
                      {farm.partnerProfile?.description && (
                        <p className="text-[#555555] leading-relaxed">
                          {farm.partnerProfile.description}
                        </p>
                      )}
                    </div>
                  )}

                {/* Warm Cream Notice Box (Booking & Verification Rule) */}
                <div
                  role="note"
                  className="rounded-xl border border-[#eee4d0] bg-[#faf5ea] px-4 py-3 text-xs leading-relaxed text-[#4b2e13]"
                >
                  {(availability?.experiences?.length ?? 0) > 0 ? (
                    <>
                      <strong className="font-bold">
                        Private single-group booking · Priced per guest.
                      </strong>{' '}
                      Your booked date is reserved exclusively for your group (no other groups join
                      your slot), and the total tariff is calculated per guest based on your
                      selected headcount.
                    </>
                  ) : (
                    t.web.capacityNotice
                  )}
                </div>
              </section>

              {/* About This Farm */}
              <section id="about" className="border-t border-[#ececec] pt-6 space-y-3">
                <h2 className="text-xl font-bold tracking-tight text-[#222222]">About this farm</h2>
                <p
                  className={`max-w-[65ch] text-[15px] leading-[1.65] text-[#444444] whitespace-pre-line ${
                    showFullStory ? '' : 'line-clamp-4'
                  }`}
                >
                  {pickBilingualText({ en: farm.description, ta: farm.descriptionTa }, locale) ||
                    '—'}
                  {(farm.story || farm.storyTa) &&
                    `\n\n${pickBilingualText({ en: farm.story, ta: farm.storyTa }, locale)}`}
                </p>
                {(farm.story || (farm.description?.length ?? 0) > 180) && (
                  <button
                    type="button"
                    onClick={() => setShowFullStory((p) => !p)}
                    className="text-sm font-semibold text-[#222222] underline underline-offset-4 hover:text-[#244B35]"
                  >
                    {showFullStory ? 'Show less' : 'Show more'}
                  </button>
                )}

                {/* Numbered Village Highlights & Offerings */}
                <div className="pt-4 space-y-3">
                  <h3 className="text-base font-bold text-[#222222]">
                    What&apos;s included &amp; village highlights
                  </h3>
                  {farm.activities.some((a) => a.imageUrl) ? (
                    <div className="mb-5 grid grid-cols-1 gap-4 sm:grid-cols-2 md:grid-cols-3">
                      {farm.activities.map((act) => {
                        const title = pickBilingualText(
                          { en: act.nameEn, ta: act.nameTa },
                          locale,
                        );
                        const desc = pickBilingualText(
                          { en: act.descriptionEn, ta: act.descriptionTa },
                          locale,
                        );
                        const imgUrl = act.imageUrl
                          ? resolvePublicMediaUrl(act.imageUrl)
                          : null;
                        return (
                          <div key={act.id} className="group flex flex-col gap-2">
                            {imgUrl ? (
                              <div className="relative aspect-[4/3] w-full overflow-hidden rounded-2xl border border-[#ece3d0] bg-[#faf5ea]">
                                {/* eslint-disable-next-line @next/next/no-img-element */}
                                <img
                                  src={imgUrl}
                                  alt={title}
                                  className="h-full w-full object-cover transition-transform duration-500 ease-out group-hover:scale-[1.03]"
                                />
                              </div>
                            ) : null}
                            <div>
                              <div className="text-sm font-semibold text-[#222222]">{title}</div>
                              {desc ? (
                                <p className="mt-0.5 text-xs leading-relaxed text-[#555555]">
                                  {desc}
                                </p>
                              ) : null}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  ) : null}
                  {includedHighlights.length > 0 ? (
                    <ol className="space-y-2.5">
                      {includedHighlights.map((item, idx) => (
                        <li key={`${item}-${idx}`} className="flex items-start gap-3 text-sm text-[#333333]">
                          <span className="flex h-[26px] w-[26px] shrink-0 items-center justify-center rounded-full bg-[#eef3e8] text-xs font-extrabold text-[#518a36] tabular-nums">
                            {idx + 1}
                          </span>
                          <span className="pt-0.5">{item}</span>
                        </li>
                      ))}
                    </ol>
                  ) : (
                    <ol className="space-y-2.5">
                      {[
                        'Guided farm walk with local hosts and seasonal crop introduction',
                        farm.hasDining
                          ? 'Traditional Patti Samayal village meal prepared fresh on the farm'
                          : 'Coordinate traditional village dining preferences directly with the host',
                        farm.hasFarmStay && farm.farmStaySummary
                          ? `Farm stay: ${farm.farmStaySummary}`
                          : 'Verified rural amenities inspected during TTPS onboarding',
                      ].map((line, idx) => (
                        <li key={line} className="flex items-start gap-3 text-sm text-[#333333]">
                          <span className="flex h-[26px] w-[26px] shrink-0 items-center justify-center rounded-full bg-[#eef3e8] text-xs font-extrabold text-[#518a36] tabular-nums">
                            {idx + 1}
                          </span>
                          <span className="pt-0.5">{line}</span>
                        </li>
                      ))}
                    </ol>
                  )}
                </div>
              </section>

              {/* Verified Reviews Section */}
              <section id="reviews" className="border-t border-[#ececec] pt-6 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-xl font-bold tracking-tight text-[#222222] tabular-nums">
                    {reviewsData.averageRating !== null
                      ? `★ ${reviewsData.averageRating} · ${reviewsData.total} verified ${
                          reviewsData.total === 1 ? 'review' : 'reviews'
                        }`
                      : `Verified visitor reviews (${reviewsData.total})`}
                  </h2>
                </div>

                {reviewsData.reviews.length === 0 ? (
                  <div className="rounded-2xl border border-[#ece3d0] bg-[#fcfbf8] p-5 space-y-3">
                    <p className="text-sm font-semibold text-[#222222]">
                      No completed-visit reviews yet
                    </p>
                    <p className="text-xs leading-relaxed text-[#555555]">
                      TTPS never displays seeded or unverified ratings. Reviews and visitor photos
                      are unlocked only after a guest checks in and completes a verified visit.
                    </p>
                    <div className="grid gap-2.5 pt-1 text-xs sm:grid-cols-3">
                      <div className="rounded-xl border border-[#ece3d0] bg-white px-3 py-2">
                        <p className="font-semibold text-[#244B35]">Farm Verified</p>
                        <p className="text-[#555555]">Reviewed by TTPS admin</p>
                      </div>
                      <div className="rounded-xl border border-[#ece3d0] bg-white px-3 py-2">
                        <p className="font-semibold text-[#244B35]">Approved Capacity</p>
                        <p className="text-[#555555]">
                          {farm.approvedCapacity !== null
                            ? `Up to ${farm.approvedCapacity} guests`
                            : 'Confirm with host'}
                        </p>
                      </div>
                      <div className="rounded-xl border border-[#ece3d0] bg-white px-3 py-2">
                        <p className="font-semibold text-[#244B35]">Direct Host Access</p>
                        <p className="text-[#555555]">{hostName}</p>
                      </div>
                    </div>
                  </div>
                ) : (
                  <ul className="grid gap-3.5 sm:grid-cols-2">
                    {reviewsData.reviews.map((r) => (
                      <li
                        key={r.id}
                        className="rounded-2xl border border-[#ece3d0] bg-[#fcfbf8] p-4 space-y-2"
                      >
                        <div className="flex items-center justify-between text-xs font-semibold text-[#222222]">
                          <span className="inline-flex items-center gap-1">
                            <Star className="h-3.5 w-3.5 fill-[#e0740f] text-[#e0740f]" />
                            <span className="tabular-nums">{r.rating}/5</span>
                            <span className="text-[#555555]">· {r.reviewerName}</span>
                          </span>
                          <span className="tabular-nums text-[#717171]">
                            {r.createdAt.slice(0, 10)}
                          </span>
                        </div>
                        {r.comment && (
                          <p className="text-sm leading-relaxed text-[#444444]">{r.comment}</p>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </section>

              {/* Where You'll Be + Direct Contact + Access */}
              <section id="where" className="border-t border-[#ececec] pt-6 space-y-5">
                <div>
                  <h2 className="text-xl font-bold tracking-tight text-[#222222]">
                    Where you&apos;ll be &amp; direct contact
                  </h2>
                  <p className="mt-1 flex items-center gap-1.5 text-sm text-[#555555]">
                    <MapPin className="h-4 w-4 shrink-0 text-[#518a36]" />
                    <span>{locationText}</span>
                  </p>
                </div>

                <PublicFarmActions
                  farmId={farm.id}
                  districtId={farm.district.id}
                  farmName={displayName}
                  locale={locale}
                  publicContactPhone={farm.publicContactPhone}
                  publicContactWhatsapp={farm.publicContactWhatsapp}
                  latitude={farm.latitude}
                  longitude={farm.longitude}
                />

                <div className="grid gap-3 text-sm text-[#444444] sm:grid-cols-2">
                  {farm.roadAccessInfo && (
                    <div className="rounded-xl border border-[#ececec] p-3.5 space-y-1">
                      <p className="flex items-center gap-1.5 text-xs font-bold text-[#222222] uppercase">
                        <MapPin className="h-3.5 w-3.5 text-[#518a36]" />
                        <span>Road Access</span>
                      </p>
                      <p className="text-xs leading-relaxed text-[#555555]">{farm.roadAccessInfo}</p>
                    </div>
                  )}
                  <div className="rounded-xl border border-[#ececec] p-3.5 space-y-1">
                    <p className="flex items-center gap-1.5 text-xs font-bold text-[#222222] uppercase">
                      <Car className="h-3.5 w-3.5 text-[#244B35]" />
                      <span>Vehicle Access &amp; Parking</span>
                    </p>
                    <p className="text-xs leading-relaxed text-[#555555]">
                      {vehicles || 'Check vehicle size directly with host'}
                      {farm.parkingInfo ? ` · ${farm.parkingInfo}` : ''}
                    </p>
                  </div>
                  {farm.hasFarmStay && farm.farmStaySummary && (
                    <div className="rounded-xl border border-[#ececec] p-3.5 space-y-1">
                      <p className="flex items-center gap-1.5 text-xs font-bold text-[#222222] uppercase">
                        <Home className="h-3.5 w-3.5 text-[#518a36]" />
                        <span>Farm Stay</span>
                      </p>
                      <p className="text-xs leading-relaxed text-[#555555]">
                        {farm.farmStaySummary}
                      </p>
                    </div>
                  )}
                  {farm.hasDining && (
                    <div className="rounded-xl border border-[#ececec] p-3.5 space-y-1">
                      <p className="flex items-center gap-1.5 text-xs font-bold text-[#222222] uppercase">
                        <Utensils className="h-3.5 w-3.5 text-[#e0740f]" />
                        <span>Traditional Dining</span>
                      </p>
                      <p className="text-xs leading-relaxed text-[#555555]">
                        {farm.diningAreaInfo || 'Fresh village dining available for visitors.'}
                      </p>
                    </div>
                  )}
                </div>

                {mapsHref && (
                  <a
                    href={mapsHref}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#518a36] hover:underline"
                  >
                    <CheckCircle2 className="h-4 w-4" />
                    <span>Open exact farm coordinates in Google Maps →</span>
                  </a>
                )}
              </section>
            </div>

            {/* Right Sticky Booking Concierge Card */}
            <aside id="booking-sidebar" className="w-full lg:sticky lg:top-28">
              <PublicBookingPanel
                locale={locale}
                farmId={farm.id}
                farmName={displayName}
                experiences={availability?.experiences ?? []}
                slots={availability?.slots ?? []}
                commercialTerms={availability?.commercialTerms}
                paymentOptions={availability?.paymentOptions}
              />
            </aside>
          </div>
        </main>

        <FarmEventsSection locale={locale} events={farmEvents} />

        <CustomerMeadowFooter locale={locale} />
        <CustomerMobileBottomBar locale={locale} />

        {/* Lightbox Photo Gallery Modal */}
        {lightboxMounted && (
          <div
            role="dialog"
            aria-modal="true"
            aria-hidden={!lightboxOpen}
            aria-label={`${displayName} photo gallery`}
            data-open={lightboxOpen ? 'true' : 'false'}
            className="lightbox-backdrop fixed inset-0 z-50 flex items-center justify-center bg-black/88 p-4 backdrop-blur-sm"
            onClick={closeLightbox}
          >
            <div
              className="lightbox-panel relative flex w-full max-w-4xl flex-col items-center gap-4"
              onClick={(e) => e.stopPropagation()}
            >
              <button
                type="button"
                onClick={closeLightbox}
                aria-label="Close gallery"
                className="absolute -top-12 right-0 flex h-10 w-10 items-center justify-center rounded-full border border-white/25 bg-white/10 text-white transition-[background-color,transform] duration-150 ease-[var(--ease-out)] hover:bg-white/20 active:scale-[0.97]"
              >
                <X className="h-5 w-5" />
              </button>

              <div className="relative w-full overflow-hidden rounded-2xl border border-white/15 bg-[#1B3827]">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={primaryPhoto?.resolvedUrl || '/images/hero-village.jpg'}
                  alt={displayName}
                  className="max-h-[75vh] w-full object-contain"
                />
                {heroPhotos.length > 1 && (
                  <>
                    <button
                      type="button"
                      onClick={() =>
                        setActivePhotoIndex((i) => (i - 1 + heroPhotos.length) % heroPhotos.length)
                      }
                      aria-label="Previous photo"
                      className="absolute left-3 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full bg-black/60 text-white transition-[background-color,transform] duration-150 ease-[var(--ease-out)] hover:bg-black/80 active:scale-[0.97]"
                    >
                      <ChevronLeft className="h-5 w-5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setActivePhotoIndex((i) => (i + 1) % heroPhotos.length)}
                      aria-label="Next photo"
                      className="absolute right-3 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full bg-black/60 text-white transition-[background-color,transform] duration-150 ease-[var(--ease-out)] hover:bg-black/80 active:scale-[0.97]"
                    >
                      <ChevronRight className="h-5 w-5" />
                    </button>
                  </>
                )}
              </div>

              <p className="text-xs font-medium text-white/80 tabular-nums">
                {activePhotoIndex + 1} / {heroPhotos.length} — {displayName}
              </p>
            </div>
          </div>
        )}
      </div>
  );
}
