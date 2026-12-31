'use client';

import {
  FARM_EVENT_CATEGORIES,
  FARM_EVENT_CATEGORY_LABELS,
  FarmEventCategory,
  FarmEventDto,
  SupportedLocale,
  pickBilingualText,
} from '@ttps/shared';
import {
  ArrowRight,
  Calendar,
  Leaf,
  MapPin,
  MessageCircle,
  Phone,
  Sparkles,
  Users,
  X,
} from 'lucide-react';
import Link from 'next/link';
import * as React from 'react';
import { PublicDistrictItem, resolvePublicMediaUrl } from '../lib/public-api';

function formatInr(paise: number | null): string {
  if (paise === null) return '';
  if (paise === 0) return 'Free Entry';
  return `₹${Math.round(paise / 100)} / person`;
}

function EventsJsonLd({
  events,
  locale,
}: {
  events: FarmEventDto[];
  locale: SupportedLocale;
}) {
  if (events.length === 0) return null;
  const siteBase = (process.env.NEXT_PUBLIC_SITE_URL || 'https://thathathotam.com').replace(
    /\/+$/,
    '',
  );
  const graph = events.slice(0, 20).map((ev) => {
    const imgUrl = ev.imageUrl ? resolvePublicMediaUrl(ev.imageUrl) : undefined;
    const startIso = ev.startTime ? `${ev.eventDate}T${ev.startTime}:00+05:30` : ev.eventDate;
    const endDate = ev.endDate ?? ev.eventDate;
    const endIso = ev.endTime ? `${endDate}T${ev.endTime}:00+05:30` : endDate;
    return {
      '@type': 'Event',
      name: pickBilingualText({ en: ev.titleEn, ta: ev.titleTa }, locale),
      description: pickBilingualText({ en: ev.descriptionEn, ta: ev.descriptionTa }, locale),
      startDate: startIso,
      endDate: endIso,
      eventAttendanceMode: 'https://schema.org/OfflineEventAttendanceMode',
      eventStatus:
        ev.status === 'CANCELLED'
          ? 'https://schema.org/EventCancelled'
          : 'https://schema.org/EventScheduled',
      ...(imgUrl ? { image: [imgUrl] } : {}),
      url: `${siteBase}/${locale}/farms/${ev.farmSlug}`,
      location: {
        '@type': 'Place',
        name: pickBilingualText({ en: ev.farmName, ta: ev.farmNameTa }, locale),
        address: {
          '@type': 'PostalAddress',
          addressLocality: ev.districtNameEn,
          addressRegion: 'Tamil Nadu',
          addressCountry: 'IN',
        },
      },
      organizer: {
        '@type': 'Organization',
        name: pickBilingualText({ en: ev.farmName, ta: ev.farmNameTa }, locale),
        url: `${siteBase}/${locale}/farms/${ev.farmSlug}`,
      },
      ...(ev.entryFeePaise !== null
        ? {
            offers: {
              '@type': 'Offer',
              price: (ev.entryFeePaise / 100).toFixed(2),
              priceCurrency: 'INR',
              availability: 'https://schema.org/InStock',
              url: `${siteBase}/${locale}/farms/${ev.farmSlug}`,
            },
          }
        : {}),
    };
  });

  return (
    <script
      type="application/ld+json"
      // Safe structured data serialized from typed DB DTOs
      dangerouslySetInnerHTML={{
        __html: JSON.stringify({ '@context': 'https://schema.org', '@graph': graph }).replace(/</g, '\\u003c'),
      }}
    />
  );
}

function EventDetailModal({
  event,
  locale,
  onClose,
}: {
  event: FarmEventDto | null;
  locale: SupportedLocale;
  onClose: () => void;
}) {
  if (!event) return null;
  const imgUrl = event.imageUrl ? resolvePublicMediaUrl(event.imageUrl) : null;
  const title = pickBilingualText({ en: event.titleEn, ta: event.titleTa }, locale);
  const desc = pickBilingualText({ en: event.descriptionEn, ta: event.descriptionTa }, locale);
  const farmName = pickBilingualText({ en: event.farmName, ta: event.farmNameTa }, locale);
  const district = pickBilingualText(
    { en: event.districtNameEn, ta: event.districtNameTa },
    locale,
  );

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-xs"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
    >
      <div
        className="relative max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-3xl border border-[#ece3d0] bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="relative h-60 w-full bg-[#e7efe9]">
          {imgUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={imgUrl} alt={title} className="h-full w-full object-cover" />
          ) : null}
          <button
            type="button"
            onClick={onClose}
            aria-label="Close event details"
            className="absolute right-3 top-3 inline-flex h-9 w-9 items-center justify-center rounded-full bg-black/60 text-white transition hover:bg-black/80"
          >
            <X className="h-4 w-4" />
          </button>
          <span className="absolute left-3 top-3 rounded-full bg-white/95 px-3 py-1 text-xs font-bold text-[#133822] shadow-xs">
            {pickBilingualText(FARM_EVENT_CATEGORY_LABELS[event.category], locale)}
          </span>
        </div>

        <div className="space-y-4 p-6">
          <div className="flex flex-wrap items-center gap-3 text-xs font-medium text-[#5c645e]">
            <span className="inline-flex items-center gap-1">
              <Calendar className="h-3.5 w-3.5 text-[#518a36]" />
              {event.eventDate}
              {event.endDate ? ` – ${event.endDate}` : ''}
              {event.startTime ? ` · ${event.startTime}` : ''}
            </span>
            <span className="inline-flex items-center gap-1">
              <MapPin className="h-3.5 w-3.5 text-[#518a36]" />
              {district}
            </span>
          </div>

          <div>
            <h3 className="text-xl font-bold text-[#133822]">{title}</h3>
            <p className="mt-1 text-sm font-semibold text-[#518a36]">{farmName}</p>
          </div>

          <p className="text-sm leading-relaxed text-[#424d45]">{desc}</p>

          {(event.entryFeePaise !== null || event.maxCapacity !== null) && (
            <div className="grid grid-cols-2 gap-3 rounded-2xl border border-[#ece3d0] bg-[#faf6ee] p-3.5 text-sm">
              {event.entryFeePaise !== null && (
                <div>
                  <p className="text-xs text-[#68736b]">Entry Fee</p>
                  <p className="font-bold text-[#133822]">{formatInr(event.entryFeePaise)}</p>
                </div>
              )}
              {event.maxCapacity !== null && (
                <div>
                  <p className="text-xs text-[#68736b]">Capacity</p>
                  <p className="inline-flex items-center gap-1 font-bold text-[#133822]">
                    <Users className="h-3.5 w-3.5" /> Up to {event.maxCapacity}
                  </p>
                </div>
              )}
            </div>
          )}

          <p className="rounded-xl border border-[#eee4d0] bg-[#fcfaf5] px-3.5 py-2.5 text-xs leading-relaxed text-[#5c4727]">
            <strong className="font-semibold">
              Status:{' '}
              {event.status === 'CANCELLED' ? 'Cancelled' : 'Scheduled — confirm with host'}
            </strong>
            . Date, time, and seat availability should be confirmed directly with the farm host
            before travel. No online payment is collected on this page.
          </p>

          {event.highlights && (
            <div className="rounded-2xl bg-[#eef5ec] p-3.5">
              <p className="text-xs font-bold text-[#133822]">Highlights</p>
              <p className="mt-0.5 text-sm text-[#2c3a2f]">{event.highlights}</p>
            </div>
          )}

          <div className="flex flex-wrap gap-2.5 pt-2">
            <Link
              href={`/${locale}/farms/${event.farmSlug}`}
              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#133822] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-[#1b5e3f]"
            >
              Visit Farm <ArrowRight className="h-4 w-4" />
            </Link>
            {event.contactPhone && (
              <a
                href={`tel:${event.contactPhone}`}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#dfd8c8] bg-white px-4 py-2.5 text-sm font-semibold text-[#133822] transition hover:bg-[#faf6ee]"
              >
                <Phone className="h-4 w-4" /> Call
              </a>
            )}
            {event.contactWhatsapp && (
              <a
                href={`https://wa.me/${event.contactWhatsapp.replace(/\D/g, '')}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#c9e2cc] bg-[#eef5ec] px-4 py-2.5 text-sm font-semibold text-[#1d6b42] transition hover:bg-[#dfeee0]"
              >
                <MessageCircle className="h-4 w-4" /> WhatsApp
              </a>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function EventCard({
  event,
  locale,
  onSelect,
}: {
  event: FarmEventDto;
  locale: SupportedLocale;
  onSelect: (ev: FarmEventDto) => void;
}) {
  const imgUrl = event.imageUrl ? resolvePublicMediaUrl(event.imageUrl) : null;
  const title = pickBilingualText({ en: event.titleEn, ta: event.titleTa }, locale);
  const farmName = pickBilingualText({ en: event.farmName, ta: event.farmNameTa }, locale);

  return (
    <button
      type="button"
      onClick={() => onSelect(event)}
      className="group flex flex-col overflow-hidden rounded-2xl border border-[#e5ded0] bg-white text-left transition-all duration-200 hover:-translate-y-0.5 hover:border-[#133822]/40 hover:shadow-lg"
    >
      <div className="relative h-48 w-full overflow-hidden bg-[#e7efe9]">
        {imgUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={imgUrl}
            alt={title}
            className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
          />
        ) : null}
        <span className="absolute left-3 top-3 rounded-full bg-white/95 px-2.5 py-1 text-[11px] font-bold text-[#133822] shadow-xs">
          {event.eventDate}
        </span>
        {event.entryFeePaise !== null && (
          <span className="absolute bottom-3 right-3 rounded-full bg-[#133822]/90 px-2.5 py-1 text-[11px] font-semibold text-white">
            {event.entryFeePaise === 0 ? 'Free' : `₹${Math.round(event.entryFeePaise / 100)}`}
          </span>
        )}
      </div>

      <div className="flex flex-1 flex-col p-4">
        <span className="text-[11px] font-bold uppercase tracking-wide text-[#518a36]">
          {pickBilingualText(FARM_EVENT_CATEGORY_LABELS[event.category], locale)}
        </span>
        <h3 className="mt-1 line-clamp-1 text-base font-bold text-[#133822]">{title}</h3>
        <p className="mt-1 inline-flex items-center gap-1 text-xs font-medium text-[#5c645e]">
          <MapPin className="h-3 w-3 shrink-0" />
          <span className="truncate">
            {farmName} · {event.districtNameEn}
          </span>
        </p>
        <p className="mt-2 line-clamp-2 text-xs leading-relaxed text-[#68736b]">
          {pickBilingualText({ en: event.descriptionEn, ta: event.descriptionTa }, locale)}
        </p>
      </div>
    </button>
  );
}

export function HomeEventsShowcase({
  locale,
  events,
  districtId,
  districtLabel,
  section = 'all',
}: {
  locale: SupportedLocale;
  events: FarmEventDto[];
  districtId?: string;
  districtLabel?: string | null;
  section?: 'all' | 'events' | 'workshops';
}) {
  const [selected, setSelected] = React.useState<FarmEventDto | null>(null);
  const showEvents = section === 'all' || section === 'events';
  const showWorkshops = section === 'all' || section === 'workshops';
  const farmEvents = showEvents
    ? events.filter((e) => e.category !== 'WORKSHOP').slice(0, 4)
    : [];
  const workshops = showWorkshops
    ? events.filter((e) => e.category === 'WORKSHOP').slice(0, 4)
    : [];
  const districtQs = districtId ? `districtId=${encodeURIComponent(districtId)}` : '';

  if (farmEvents.length === 0 && workshops.length === 0) {
    return null;
  }

  return (
    <section
      aria-label={
        section === 'events'
          ? 'Upcoming farm events'
          : section === 'workshops'
            ? 'Learn farming workshops'
            : 'Farm events and workshops'
      }
      className="mx-auto w-full max-w-7xl space-y-12 px-5 py-10 sm:px-8"
    >
      <EventsJsonLd events={[...farmEvents, ...workshops]} locale={locale} />
      {farmEvents.length > 0 && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="inline-flex h-11 w-11 items-center justify-center rounded-2xl bg-[#fee4e2] text-[#b42318]">
                <Calendar className="h-5 w-5" />
              </div>
              <div>
                <h2 className="text-2xl font-bold tracking-tight text-[#133822]">
                  {locale === 'ta' ? 'பண்ணை நிகழ்வுகள்' : 'Upcoming Farm Events'}
                  {districtLabel ? ` · ${districtLabel}` : ''}
                </h2>
                <p className="text-sm text-[#5c645e]">
                  {locale === 'ta'
                    ? 'கிராமிய திருவிழாக்கள், 90ஸ் விளையாட்டுகள் மற்றும் சிறப்பு விருந்துகள்'
                    : "Festivals, 90's village games, Keda Virundhu feasts & seasonal celebrations"}
                </p>
              </div>
            </div>
            <Link
              href={`/${locale}/events${districtQs ? `?${districtQs}` : ''}`}
              className="inline-flex items-center gap-1.5 rounded-full border border-[#dfd8c8] bg-white px-4 py-2 text-xs font-bold text-[#133822] transition hover:border-[#133822]"
            >
              {locale === 'ta' ? 'அனைத்தையும் காண்க' : 'See All Events'}
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {farmEvents.map((ev) => (
              <EventCard key={ev.id} event={ev} locale={locale} onSelect={setSelected} />
            ))}
          </div>
        </div>
      )}

      {workshops.length > 0 && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="inline-flex h-11 w-11 items-center justify-center rounded-2xl bg-[#e7efe9] text-[#2e7d32]">
                <Leaf className="h-5 w-5" />
              </div>
              <div>
                <h2 className="text-2xl font-bold tracking-tight text-[#133822]">
                  {locale === 'ta' ? 'விவசாயம் கற்க' : 'Learn Farming Workshops'}
                  {districtLabel ? ` · ${districtLabel}` : ''}
                </h2>
                <p className="text-sm text-[#5c645e]">
                  {locale === 'ta'
                    ? 'இயற்கை விவசாயம், வீட்டுத் தோட்டம் மற்றும் நேரடி பண்ணைப் பயிற்சிகள்'
                    : 'Hands-on organic farming, native cattle care, kitchen gardens & kids training'}
                </p>
              </div>
            </div>
            <Link
              href={`/${locale}/events?category=WORKSHOP${districtQs ? `&${districtQs}` : ''}`}
              className="inline-flex items-center gap-1.5 rounded-full border border-[#dfd8c8] bg-white px-4 py-2 text-xs font-bold text-[#133822] transition hover:border-[#133822]"
            >
              {locale === 'ta' ? 'பயிற்சிகள் அனைத்தும்' : 'See All Workshops'}
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {workshops.map((ev) => (
              <EventCard key={ev.id} event={ev} locale={locale} onSelect={setSelected} />
            ))}
          </div>
        </div>
      )}

      <EventDetailModal event={selected} locale={locale} onClose={() => setSelected(null)} />
    </section>
  );
}

export function FarmEventsSection({
  locale,
  events,
}: {
  locale: SupportedLocale;
  events: FarmEventDto[];
}) {
  const [selected, setSelected] = React.useState<FarmEventDto | null>(null);
  if (events.length === 0) return null;

  return (
    <section
      aria-label="Upcoming events at this farm"
      className="mx-auto w-full max-w-6xl px-5 pb-12 sm:px-8"
    >
      <EventsJsonLd events={events} locale={locale} />
      <div className="space-y-5 rounded-3xl border border-[#e5ded0] bg-white p-6 sm:p-8 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-[#fee4e2] text-[#b42318]">
              <Calendar className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-xl font-bold text-[#133822]">
                {locale === 'ta' ? 'வரவிருக்கும் நிகழ்வுகள் & பயிற்சிகள்' : 'Upcoming Events & Workshops'}
              </h2>
              <p className="text-xs text-[#5c645e]">
                {locale === 'ta'
                  ? 'இந்தப் பண்ணையில் நடைபெறும் சிறப்பு நிகழ்வுகள்'
                  : 'Special festivals, feasts & hands-on sessions hosted at this farm'}
              </p>
            </div>
          </div>
          <Link
            href={`/${locale}/events`}
            className="inline-flex items-center gap-1 text-xs font-bold text-[#133822] hover:underline"
          >
            All Events <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {events.map((ev) => (
            <EventCard key={ev.id} event={ev} locale={locale} onSelect={setSelected} />
          ))}
        </div>
      </div>

      <EventDetailModal event={selected} locale={locale} onClose={() => setSelected(null)} />
    </section>
  );
}

export function EventsDirectoryClient({
  locale,
  initialEvents,
  districts,
  initialCategory,
  initialDistrictId,
}: {
  locale: SupportedLocale;
  initialEvents: FarmEventDto[];
  districts: PublicDistrictItem[];
  initialCategory?: FarmEventCategory;
  initialDistrictId?: string;
}) {
  const [selected, setSelected] = React.useState<FarmEventDto | null>(null);
  const [category, setCategory] = React.useState<FarmEventCategory | ''>(initialCategory ?? '');
  const [districtId, setDistrictId] = React.useState<string>(initialDistrictId ?? '');

  const filtered = React.useMemo(
    () =>
      initialEvents.filter((ev) => {
        if (category && ev.category !== category) return false;
        if (districtId && ev.districtId !== districtId) return false;
        return true;
      }),
    [initialEvents, category, districtId],
  );

  return (
    <div className="space-y-6">
      <EventsJsonLd events={filtered} locale={locale} />
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#e5ded0] bg-white p-4">
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setCategory('')}
            className={`rounded-full border px-3.5 py-1.5 text-xs font-bold transition ${
              category === ''
                ? 'border-[#133822] bg-[#133822] text-white'
                : 'border-[#dfd8c8] bg-white text-[#18241c] hover:border-[#133822]'
            }`}
          >
            All Events
          </button>
          {FARM_EVENT_CATEGORIES.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategory(cat)}
              className={`rounded-full border px-3.5 py-1.5 text-xs font-bold transition ${
                category === cat
                  ? 'border-[#133822] bg-[#133822] text-white'
                  : 'border-[#dfd8c8] bg-white text-[#18241c] hover:border-[#133822]'
              }`}
            >
              {pickBilingualText(FARM_EVENT_CATEGORY_LABELS[cat], locale)}
            </button>
          ))}
        </div>

        <select
          value={districtId}
          onChange={(e) => setDistrictId(e.target.value)}
          className="rounded-xl border border-[#dfd8c8] bg-[#faf6ee] px-3 py-2 text-xs font-semibold text-[#133822]"
        >
          <option value="">All Districts</option>
          {districts.map((d) => (
            <option key={d.id} value={d.id}>
              {pickBilingualText({ en: d.nameEn, ta: d.nameTa }, locale)}
            </option>
          ))}
        </select>
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-2xl border border-[#e5ded0] bg-white p-12 text-center">
          <Sparkles className="mx-auto h-8 w-8 text-[#518a36]" />
          <p className="mt-3 text-base font-bold text-[#133822]">No matching events found</p>
          <p className="mt-1 text-sm text-[#5c645e]">
            Try clearing your filters to see all upcoming farm events and workshops.
          </p>
        </div>
      ) : (
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {filtered.map((ev) => (
            <EventCard key={ev.id} event={ev} locale={locale} onSelect={setSelected} />
          ))}
        </div>
      )}

      <EventDetailModal event={selected} locale={locale} onClose={() => setSelected(null)} />
    </div>
  );
}
