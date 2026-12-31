import { pickBilingualText, resolveLocale } from '@ttps/shared';
import { ArrowLeft, Calendar, Clock, MapPin, Sprout, Users } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import {
  CustomerHeader,
  CustomerMeadowFooter,
  CustomerMobileBottomBar,
} from '../../../../components/CustomerChrome';
import { ShareButton } from '../../../../components/SocialShare';
import { fetchPublicEventById, resolvePublicMediaUrl } from '../../../../lib/public-api';

const SITE_URL = (process.env['NEXT_PUBLIC_SITE_URL'] ?? 'https://thathathotam.com').replace(
  /\/+$/,
  '',
);

export const dynamic = 'force-dynamic';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string; eventId: string }>;
}): Promise<Metadata> {
  const { locale: rawLocale, eventId } = await params;
  const locale = resolveLocale(rawLocale);
  const ev = await fetchPublicEventById(eventId);
  if (!ev) {
    return { title: 'Event Not Found | TTPS' };
  }

  const eventTitle = pickBilingualText({ en: ev.titleEn, ta: ev.titleTa }, locale);
  const farmName = pickBilingualText({ en: ev.farm.name, ta: ev.farm.nameTa }, locale);
  const districtName = pickBilingualText(
    { en: ev.farm.district.nameEn, ta: ev.farm.district.nameTa },
    locale,
  );
  const dateLabel = new Date(ev.eventDate).toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
  const title = `${eventTitle} – ${dateLabel} | TTPS`;
  const description = (
    pickBilingualText({ en: ev.descriptionEn, ta: ev.descriptionTa }, locale) ||
    `Join ${eventTitle} at ${farmName}, ${districtName}. Experience authentic farming and nature.`
  ).slice(0, 160);
  const canonicalUrl = `${SITE_URL}/${locale}/events/${eventId}`;
  const ogImageUrl = `${SITE_URL}/api/og?type=event&id=${encodeURIComponent(eventId)}&locale=${locale}`;

  return {
    title,
    description,
    robots: { index: true, follow: true },
    alternates: {
      canonical: canonicalUrl,
      languages: {
        en: `${SITE_URL}/en/events/${eventId}`,
        ta: `${SITE_URL}/ta/events/${eventId}`,
        'x-default': `${SITE_URL}/en/events/${eventId}`,
      },
    },
    openGraph: {
      type: 'website',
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
          alt: `${eventTitle} at ${farmName}`,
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

export default async function PublicEventDetailPage({
  params,
}: Readonly<{
  params: Promise<{ locale: string; eventId: string }>;
}>) {
  const { locale: rawLocale, eventId } = await params;
  const locale = resolveLocale(rawLocale);
  const ev = await fetchPublicEventById(eventId);
  if (!ev) {
    notFound();
  }

  const eventTitle = pickBilingualText({ en: ev.titleEn, ta: ev.titleTa }, locale);
  const eventDesc = pickBilingualText({ en: ev.descriptionEn, ta: ev.descriptionTa }, locale);
  const farmName = pickBilingualText({ en: ev.farm.name, ta: ev.farm.nameTa }, locale);
  const districtName = pickBilingualText(
    { en: ev.farm.district.nameEn, ta: ev.farm.district.nameTa },
    locale,
  );
  const dateLabel = new Date(ev.eventDate).toLocaleDateString('en-IN', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
  const shortDate = new Date(ev.eventDate).toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });

  const bannerUrl = ev.imageUrl
    ? resolvePublicMediaUrl(ev.imageUrl)
    : ev.farm.coverUrl
      ? resolvePublicMediaUrl(ev.farm.coverUrl)
      : null;

  const canonicalUrl = `${SITE_URL}/${locale}/events/${eventId}`;

  const eventJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'Event',
    name: eventTitle,
    description: eventDesc,
    startDate: ev.eventDate,
    ...(ev.endDate ? { endDate: ev.endDate } : {}),
    ...(bannerUrl ? { image: [bannerUrl] } : {}),
    location: {
      '@type': 'Place',
      name: farmName,
      address: {
        '@type': 'PostalAddress',
        addressLocality: ev.farm.city || districtName,
        addressRegion: ev.farm.district.stateName || 'Tamil Nadu',
        addressCountry: 'IN',
      },
    },
    organizer: {
      '@type': 'Organization',
      name: 'TTPS — Thatha Thottam · Patti Samayal',
      url: SITE_URL,
    },
  };

  return (
    <div className="min-h-screen bg-[#F5F4F0] text-[#18241C] flex flex-col">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(eventJsonLd).replace(/</g, '\\u003c'),
        }}
      />
      <CustomerHeader locale={locale} />

      <main className="mx-auto w-full max-w-4xl flex-1 px-4 py-8 sm:px-6 lg:px-8 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link
            href={`/${locale}/events`}
            className="inline-flex items-center gap-1.5 text-sm font-medium text-[#647068] hover:text-[#18241C]"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>{locale === 'ta' ? 'நிகழ்வுகளுக்குத் திரும்பு' : 'Back to events'}</span>
          </Link>

          <ShareButton
            title={`${eventTitle} – ${shortDate} | TTPS`}
            description={`Join ${eventTitle} at ${farmName}, ${districtName}.`}
            canonicalUrl={canonicalUrl}
            previewImage={bannerUrl}
            label="Share Event"
            variant="pill"
          />
        </div>

        <article className="overflow-hidden rounded-3xl border border-[#E8E5DC] bg-white shadow-xs">
          <div className="relative aspect-[16/9] w-full overflow-hidden bg-[#EBF2ED]">
            {bannerUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={bannerUrl} alt={eventTitle} className="h-full w-full object-cover" />
            ) : (
              <div className="flex h-full w-full items-center justify-center text-[#244B35]">
                <Sprout className="h-12 w-12 opacity-70" />
              </div>
            )}
          </div>

          <div className="p-6 sm:p-8 space-y-6">
            <div className="space-y-2">
              <span className="inline-flex items-center rounded-full bg-[#EBF2ED] px-3 py-1 text-xs font-bold uppercase tracking-wider text-[#244B35]">
                {ev.category.replaceAll('_', ' ')}
              </span>
              <h1 className="text-2xl sm:text-3xl font-bold tracking-[-0.02em] text-[#18241C]">
                {eventTitle}
              </h1>
            </div>

            <div className="grid gap-3 rounded-2xl border border-[#ECEAE4] bg-[#FAF9F6] p-4 sm:grid-cols-3 text-sm">
              <div className="flex items-start gap-2.5">
                <Calendar className="h-4 w-4 mt-0.5 text-[#244B35]" />
                <div>
                  <div className="text-xs font-medium text-[#647068]">Date</div>
                  <div className="font-semibold text-[#18241C]">{dateLabel}</div>
                </div>
              </div>
              <div className="flex items-start gap-2.5">
                <Clock className="h-4 w-4 mt-0.5 text-[#244B35]" />
                <div>
                  <div className="text-xs font-medium text-[#647068]">Timing</div>
                  <div className="font-semibold text-[#18241C]">
                    {[ev.startTime, ev.endTime].filter(Boolean).join(' – ') || 'Confirm with host'}
                  </div>
                </div>
              </div>
              <div className="flex items-start gap-2.5">
                <MapPin className="h-4 w-4 mt-0.5 text-[#244B35]" />
                <div>
                  <div className="text-xs font-medium text-[#647068]">Venue</div>
                  <Link
                    href={`/${locale}/farms/${ev.farm.slug}`}
                    className="font-semibold text-[#244B35] hover:underline"
                  >
                    {farmName}, {districtName}
                  </Link>
                </div>
              </div>
            </div>

            <p className="text-[15px] leading-relaxed text-[#3A4740] whitespace-pre-line">
              {eventDesc}
            </p>

            {ev.highlights ? (
              <div className="rounded-2xl border border-[#ECEAE4] bg-[#FAF9F6] p-4 text-sm text-[#3A4740]">
                <div className="font-bold text-[#18241C] mb-1">Event Highlights</div>
                <p>{ev.highlights}</p>
              </div>
            ) : null}

            <div className="flex flex-wrap items-center justify-between gap-4 border-t border-[#ECEAE4] pt-5">
              <div className="flex items-center gap-4 text-sm">
                <div>
                  <span className="text-xs text-[#647068]">Entry Fee</span>
                  <div className="font-bold text-[#18241C]">
                    {ev.entryFeePaise === null
                      ? 'Confirm with host'
                      : ev.entryFeePaise === 0
                        ? 'Free entry'
                        : `₹${Math.round(ev.entryFeePaise / 100)} / guest`}
                  </div>
                </div>
                {ev.maxCapacity ? (
                  <div className="flex items-center gap-1.5 text-xs font-medium text-[#647068]">
                    <Users className="h-4 w-4 text-[#244B35]" />
                    <span>Up to {ev.maxCapacity} guests</span>
                  </div>
                ) : null}
              </div>

              <Link
                href={`/${locale}/farms/${ev.farm.slug}`}
                className="inline-flex min-h-[44px] items-center rounded-full bg-[#244B35] px-6 text-sm font-semibold text-white hover:bg-[#1b3827]"
              >
                View Hosting Farm →
              </Link>
            </div>
          </div>
        </article>
      </main>

      <CustomerMeadowFooter locale={locale} />
      <CustomerMobileBottomBar locale={locale} />
    </div>
  );
}
