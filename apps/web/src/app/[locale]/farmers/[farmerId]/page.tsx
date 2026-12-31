import { pickBilingualText, resolveLocale } from '@ttps/shared';
import { ArrowLeft, MapPin, ShieldCheck, Sprout, Star } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import {
  CustomerHeader,
  CustomerMeadowFooter,
  CustomerMobileBottomBar,
} from '../../../../components/CustomerChrome';
import { ShareButton } from '../../../../components/SocialShare';
import {
  fetchPublicFarmerProfile,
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
  params: Promise<{ locale: string; farmerId: string }>;
}): Promise<Metadata> {
  const { locale: rawLocale, farmerId } = await params;
  const locale = resolveLocale(rawLocale);
  const farmer = await fetchPublicFarmerProfile(farmerId);
  if (!farmer) {
    return { title: 'Farmer Not Found | TTPS' };
  }

  const title = `Discover ${farmer.displayName} – Verified Farmer at TTPS`;
  const description = (
    farmer.bio?.trim() ||
    `Meet ${farmer.displayName}, explore their agricultural journey, farming practices, farm experiences, and available activities through Thatha Thottam Patti Samayal.`
  ).slice(0, 160);
  const canonicalUrl = `${SITE_URL}/${locale}/farmers/${farmerId}`;
  const ogImageUrl = `${SITE_URL}/api/og?type=farmer&id=${encodeURIComponent(farmerId)}&locale=${locale}`;

  return {
    title,
    description,
    robots: { index: true, follow: true },
    alternates: {
      canonical: canonicalUrl,
      languages: {
        en: `${SITE_URL}/en/farmers/${farmerId}`,
        ta: `${SITE_URL}/ta/farmers/${farmerId}`,
        'x-default': `${SITE_URL}/en/farmers/${farmerId}`,
      },
    },
    openGraph: {
      type: 'profile',
      url: canonicalUrl,
      siteName: 'TTPS — Thatha Thottam · Patti Samayal',
      locale: locale === 'ta' ? 'ta_IN' : 'en_IN',
      title,
      description,
      images: [
        {
          url: ogImageUrl,
          secureUrl: ogImageUrl,
          width: 1200,
          height: 630,
          alt: `${farmer.displayName} — TTPS Verified Host`,
        },
      ],
    },
    twitter: {
      card: 'summary_large_image',
      title,
      description,
      images: [ogImageUrl],
    },
  };
}

export default async function PublicFarmerProfilePage({
  params,
}: Readonly<{
  params: Promise<{ locale: string; farmerId: string }>;
}>) {
  const { locale: rawLocale, farmerId } = await params;
  const locale = resolveLocale(rawLocale);
  const farmer = await fetchPublicFarmerProfile(farmerId);

  if (!farmer) {
    notFound();
  }

  const initials = farmer.displayName
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? '')
    .join('') || 'TF';

  const memberYear = new Date(farmer.memberSince).getFullYear();
  const { averageRating, totalReviews, breakdown } = farmer.ratingSummary;

  return (
    <div className="min-h-screen bg-[#F5F4F0] text-[#18241C] flex flex-col">
      <CustomerHeader locale={locale} />

      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-8 sm:px-6 lg:px-8 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link
            href={`/${locale}/farms`}
            className="inline-flex items-center gap-1.5 text-sm font-medium text-[#647068] transition hover:text-[#18241C]"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>{locale === 'ta' ? 'பண்ணைகளுக்குத் திரும்பு' : 'Back to farms'}</span>
          </Link>
          <ShareButton
            title={`Discover ${farmer.displayName} – Verified Farmer at TTPS`}
            description={
              farmer.bio?.trim().slice(0, 140) ||
              `Meet ${farmer.displayName} and explore their verified farms and experiences on Thatha Thottam Patti Samayal.`
            }
            canonicalUrl={`${SITE_URL}/${locale}/farmers/${farmerId}`}
            previewImage={
              farmer.farms[0]?.coverUrl ? resolvePublicMediaUrl(farmer.farms[0].coverUrl) : null
            }
            label="Share Profile"
            variant="pill"
          />
        </div>

        {/* Hero Identity Card — Apple Grouped Editorial */}
        <section className="rounded-3xl border border-[#E8E5DC] bg-white p-6 sm:p-8 shadow-[0_1px_2px_rgba(0,0,0,0.03)]">
          <div className="flex flex-col gap-6 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-5">
              <div className="flex h-20 w-20 shrink-0 items-center justify-center rounded-full bg-[#244B35] text-2xl font-bold tracking-tight text-white shadow-sm">
                {initials}
              </div>
              <div className="space-y-1.5">
                <span className="inline-flex items-center gap-1 rounded-full bg-[#EBF2ED] px-2.5 py-0.5 text-[11px] font-semibold tracking-wide text-[#244B35]">
                  <ShieldCheck className="h-3.5 w-3.5" />
                  {locale === 'ta' ? 'சரிபார்க்கப்பட்ட TTPS விவசாயி' : 'Verified TTPS Host'}
                </span>
                <h1 className="text-2xl sm:text-3xl font-bold tracking-[-0.02em] text-[#18241C]">
                  {farmer.displayName}
                </h1>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-medium text-[#647068]">
                  <span>
                    {locale === 'ta' ? `${memberYear} முதல் உறுப்பினர்` : `Hosting since ${memberYear}`}
                  </span>
                  {farmer.districts.length > 0 ? (
                    <span className="inline-flex items-center gap-1">
                      <MapPin className="h-3.5 w-3.5 text-[#244B35]" />
                      {farmer.districts
                        .map((d) => pickBilingualText({ en: d.nameEn, ta: d.nameTa }, locale))
                        .join(', ')}
                    </span>
                  ) : null}
                </div>
              </div>
            </div>

            {/* 3-Stat Apple Summary Pill */}
            <div className="grid grid-cols-3 divide-x divide-[#ECEAE4] rounded-2xl border border-[#ECEAE4] bg-[#FAF9F6] px-2 py-3 sm:min-w-[290px]">
              <div className="px-4 text-center">
                <div className="text-xl font-bold tabular-nums text-[#18241C]">
                  {farmer.totalFarms}
                </div>
                <div className="text-[11px] font-medium text-[#647068]">
                  {farmer.totalFarms === 1 ? 'Farm' : 'Farms'}
                </div>
              </div>
              <div className="px-4 text-center">
                <div className="inline-flex items-center gap-1 text-xl font-bold tabular-nums text-[#18241C]">
                  {averageRating !== null ? averageRating.toFixed(1) : '—'}
                  <Star className="h-4 w-4 fill-amber-400 text-amber-400" />
                </div>
                <div className="text-[11px] font-medium text-[#647068]">Overall</div>
              </div>
              <div className="px-4 text-center">
                <div className="text-xl font-bold tabular-nums text-[#18241C]">
                  {totalReviews}
                </div>
                <div className="text-[11px] font-medium text-[#647068]">
                  {totalReviews === 1 ? 'Review' : 'Reviews'}
                </div>
              </div>
            </div>
          </div>

          {farmer.bio ? (
            <p className="mt-6 max-w-[68ch] border-t border-[#ECEAE4] pt-5 text-[15px] leading-relaxed text-[#3A4740]">
              {farmer.bio}
            </p>
          ) : null}
        </section>

        {/* Farms by This Farmer */}
        <section className="space-y-4">
          <h2 className="text-xl font-bold tracking-[-0.015em] text-[#18241C]">
            {locale === 'ta'
              ? `${farmer.displayName} அவர்களின் பண்ணைகள்`
              : `Farms by ${farmer.displayName}`}
          </h2>

          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {farmer.farms.map((farm) => {
              const title = pickBilingualText({ en: farm.name, ta: farm.nameTa }, locale);
              const distLabel = pickBilingualText(
                { en: farm.district.nameEn, ta: farm.district.nameTa },
                locale,
              );
              const cover = farm.coverUrl ? resolvePublicMediaUrl(farm.coverUrl) : null;
              return (
                <Link
                  key={farm.id}
                  href={`/${locale}/farms/${farm.slug}`}
                  className="group overflow-hidden rounded-3xl border border-[#E8E5DC] bg-white transition-all duration-300 hover:border-[#244B35]/35 hover:shadow-[0_8px_24px_rgba(24,36,28,0.06)]"
                >
                  <div className="relative aspect-[4/3] w-full overflow-hidden bg-[#EBF2ED]">
                    {cover ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={cover}
                        alt={title}
                        className="h-full w-full object-cover transition-transform duration-500 ease-out group-hover:scale-[1.04]"
                      />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center text-[#244B35]">
                        <Sprout className="h-8 w-8 opacity-75" />
                      </div>
                    )}
                  </div>
                  <div className="p-4 space-y-1">
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="truncate text-[15px] font-bold tracking-tight text-[#18241C] group-hover:text-[#244B35]">
                        {title}
                      </h3>
                      {farm.averageRating !== null && farm.reviewCount > 0 ? (
                        <span className="inline-flex shrink-0 items-center gap-0.5 text-xs font-bold text-[#244B35]">
                          <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" />
                          {farm.averageRating.toFixed(1)}
                        </span>
                      ) : null}
                    </div>
                    <p className="truncate text-xs text-[#647068]">
                      {[farm.villageArea || farm.city, distLabel].filter(Boolean).join(', ')}
                    </p>
                    <p className="pt-1 text-[11px] font-medium text-[#647068]">
                      {[
                        farm.hasFarmStay ? 'Farm Stay' : null,
                        farm.hasDining ? 'Patti Samayal' : null,
                        farm.approvedCapacity ? `Up to ${farm.approvedCapacity} guests` : null,
                      ]
                        .filter(Boolean)
                        .join(' · ') || 'Verified Farm Visit'}
                    </p>
                  </div>
                </Link>
              );
            })}
          </div>
        </section>

        {/* Overall Ratings & Breakdown */}
        <section className="rounded-3xl border border-[#E8E5DC] bg-white p-6 sm:p-8 space-y-6">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <h2 className="text-xl font-bold tracking-[-0.015em] text-[#18241C]">
                {locale === 'ta' ? 'ஒட்டுமொத்த மதிப்பீடு' : 'Overall Host Rating'}
              </h2>
              <p className="mt-0.5 text-xs text-[#647068]">
                Aggregated from verified completed visits across all {farmer.totalFarms}{' '}
                {farmer.totalFarms === 1 ? 'farm' : 'farms'}.
              </p>
            </div>
          </div>

          <div className="grid gap-6 md:grid-cols-3">
            <div className="flex flex-col items-start justify-center rounded-2xl bg-[#FAF9F6] border border-[#ECEAE4] p-5">
              <div className="text-5xl font-bold tracking-tight tabular-nums text-[#18241C]">
                {averageRating !== null ? averageRating.toFixed(1) : '—'}
              </div>
              <div className="mt-2 flex items-center gap-1">
                {[1, 2, 3, 4, 5].map((s) => (
                  <Star
                    key={s}
                    className={`h-4 w-4 ${
                      averageRating !== null && s <= Math.round(averageRating)
                        ? 'fill-amber-400 text-amber-400'
                        : 'text-[#D6D3CB]'
                    }`}
                  />
                ))}
              </div>
              <p className="mt-1.5 text-xs font-medium text-[#647068]">
                {totalReviews} verified {totalReviews === 1 ? 'review' : 'reviews'}
              </p>
            </div>

            <div className="md:col-span-2 flex flex-col justify-center space-y-2.5">
              {[5, 4, 3, 2, 1].map((star) => {
                const count = breakdown[star] ?? 0;
                const pct = totalReviews > 0 ? Math.round((count / totalReviews) * 100) : 0;
                return (
                  <div key={star} className="flex items-center gap-3 text-xs">
                    <span className="w-8 font-semibold text-[#18241C] tabular-nums">{star} ★</span>
                    <div className="h-2 flex-1 overflow-hidden rounded-full bg-[#ECEAE4]">
                      <div
                        className="h-full rounded-full bg-[#244B35] transition-all duration-500"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                    <span className="w-10 text-right text-[#647068] tabular-nums">{count}</span>
                  </div>
                );
              })}
            </div>
          </div>

          {farmer.recentReviews.length > 0 ? (
            <div className="space-y-4 border-t border-[#ECEAE4] pt-6">
              <h3 className="text-sm font-bold uppercase tracking-wider text-[#647068]">
                Recent Verified Guest Reviews
              </h3>
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                {farmer.recentReviews.map((rev) => (
                  <article
                    key={rev.id}
                    className="rounded-2xl border border-[#ECEAE4] bg-[#FAF9F6] p-4 space-y-2"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="text-sm font-bold text-[#18241C]">{rev.reviewerName}</div>
                        <Link
                          href={`/${locale}/farms/${rev.farmSlug}`}
                          className="text-xs font-medium text-[#244B35] hover:underline"
                        >
                          {pickBilingualText({ en: rev.farmName, ta: rev.farmNameTa }, locale)}
                        </Link>
                      </div>
                      <span className="inline-flex items-center gap-0.5 text-xs font-bold text-[#18241C]">
                        <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" />
                        {rev.rating}.0
                      </span>
                    </div>
                    {rev.comment ? (
                      <p className="text-sm leading-relaxed text-[#3A4740]">{rev.comment}</p>
                    ) : null}
                    {rev.hostReply ? (
                      <div className="rounded-xl bg-[#EBF2ED] px-3 py-2 text-xs text-[#18241C]">
                        <span className="font-bold text-[#244B35]">Host reply: </span>
                        {rev.hostReply}
                      </div>
                    ) : null}
                  </article>
                ))}
              </div>
            </div>
          ) : null}
        </section>
      </main>

      <CustomerMeadowFooter locale={locale} />
      <CustomerMobileBottomBar locale={locale} />
    </div>
  );
}
