'use client';

import { SupportedLocale, getTranslations } from '@ttps/shared';
import { MapPin, MessageCircle, Phone, X } from 'lucide-react';
import { type FormEvent, useEffect, useState } from 'react';
import {
  getPublicApiBaseUrl,
  readWebCustomerTokens,
  trackPublicAnalyticsEvent,
} from '../lib/public-api';
import { ShareButton } from './SocialShare';

const GUEST_STORAGE_KEY = 'ttps_guest_lead_contact';
const GEO_CACHE_KEY = 'ttps_visitor_geo';

function readCachedCoords(): Promise<{ latitude: number; longitude: number } | null> {
  if (typeof window === 'undefined') return Promise.resolve(null);
  try {
    const cached = window.sessionStorage.getItem(GEO_CACHE_KEY);
    if (cached) {
      const parsed = JSON.parse(cached) as { latitude?: number; longitude?: number };
      if (typeof parsed.latitude === 'number' && typeof parsed.longitude === 'number') {
        return Promise.resolve({ latitude: parsed.latitude, longitude: parsed.longitude });
      }
    }
  } catch {
    // ignore storage errors
  }

  if (!navigator.geolocation) return Promise.resolve(null);
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(null), 4000);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        clearTimeout(timer);
        const coords = {
          latitude: Number(pos.coords.latitude.toFixed(4)),
          longitude: Number(pos.coords.longitude.toFixed(4)),
        };
        try {
          window.sessionStorage.setItem(GEO_CACHE_KEY, JSON.stringify(coords));
        } catch {
          // ignore
        }
        resolve(coords);
      },
      () => {
        clearTimeout(timer);
        resolve(null);
      },
      { enableHighAccuracy: false, timeout: 3500, maximumAge: 600_000 },
    );
  });
}

interface GuestLeadDraft {
  name: string;
  phone: string;
  location: string;
}

function readSavedGuest(): GuestLeadDraft {
  if (typeof window === 'undefined') return { name: '', phone: '', location: '' };
  try {
    const raw = window.localStorage.getItem(GUEST_STORAGE_KEY);
    if (!raw) return { name: '', phone: '', location: '' };
    const parsed = JSON.parse(raw) as Partial<GuestLeadDraft>;
    return {
      name: parsed.name ?? '',
      phone: parsed.phone ?? '',
      location: parsed.location ?? '',
    };
  } catch {
    return { name: '', phone: '', location: '' };
  }
}

async function sendFarmLead(payload: {
  farmId: string;
  action: 'profile_viewed' | 'call_clicked' | 'whatsapp_clicked';
  guestName?: string;
  guestPhone?: string;
  guestLocation?: string;
}) {
  const tokens = readWebCustomerTokens();
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  let coords: { latitude: number; longitude: number } | null = null;
  if (tokens?.accessToken) {
    headers['Authorization'] = `Bearer ${tokens.accessToken}`;
    if (!payload.guestLocation) {
      coords = await readCachedCoords();
    }
  }
  await fetch(`${getPublicApiBaseUrl()}/public/farms/lead`, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      ...payload,
      ...(coords ? { latitude: coords.latitude, longitude: coords.longitude } : {}),
      platform: 'web',
    }),
  }).catch(() => {});
}

export function PublicFarmActions({
  farmId,
  districtId,
  farmName,
  locale,
  publicContactPhone,
  publicContactWhatsapp,
  latitude,
  longitude,
}: {
  farmId: string;
  districtId: string;
  farmName: string;
  locale: SupportedLocale;
  publicContactPhone: string | null;
  publicContactWhatsapp: string | null;
  latitude: number | null;
  longitude: number | null;
}) {
  const t = getTranslations(locale);

  // Guest contact capture modal state
  const [pendingAction, setPendingAction] = useState<'call' | 'whatsapp' | null>(null);
  const [guestName, setGuestName] = useState('');
  const [guestPhone, setGuestPhone] = useState('');
  const [guestLocation, setGuestLocation] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    trackPublicAnalyticsEvent({
      eventType: 'farm_profile_viewed',
      farmId,
      districtId,
      locale,
    });
    // Notify farm owner if a logged-in customer views this farm (deduplicated 24h server-side)
    if (readWebCustomerTokens()?.accessToken) {
      void sendFarmLead({ farmId, action: 'profile_viewed' });
    }
  }, [farmId, districtId, locale]);

  const mapsHref =
    latitude !== null && longitude !== null
      ? `https://www.google.com/maps/search/?api=1&query=${latitude},${longitude}`
      : null;

  const whatsappDigits = publicContactWhatsapp?.replace(/[^0-9]/g, '') ?? '';

  function openExternalContact(kind: 'call' | 'whatsapp') {
    if (kind === 'call' && publicContactPhone) {
      window.location.href = `tel:${publicContactPhone}`;
    } else if (kind === 'whatsapp' && whatsappDigits) {
      window.open(`https://wa.me/${whatsappDigits}`, '_blank', 'noopener,noreferrer');
    }
  }

  function handleContactClick(kind: 'call' | 'whatsapp') {
    const action = kind === 'call' ? 'call_clicked' : 'whatsapp_clicked';

    const tokens = readWebCustomerTokens();
    if (tokens?.accessToken) {
      void sendFarmLead({ farmId, action });
      openExternalContact(kind);
      return;
    }

    const saved = readSavedGuest();
    setGuestName(saved.name);
    setGuestPhone(saved.phone);
    setGuestLocation(saved.location);
    setFormError(null);
    setPendingAction(kind);
  }

  async function handleGuestSubmit(e: FormEvent) {
    e.preventDefault();
    if (!pendingAction) return;
    const cleanName = guestName.trim();
    const cleanPhone = guestPhone.trim();
    const cleanLocation = guestLocation.trim();
    const digits = cleanPhone.replace(/[^0-9]/g, '');

    if (cleanName.length < 2) {
      setFormError('Please enter your name.');
      return;
    }
    if (digits.length < 10 || digits.length > 15) {
      setFormError('Please enter a valid 10-digit mobile number.');
      return;
    }
    if (cleanLocation.length < 2) {
      setFormError('Please enter your city or location.');
      return;
    }

    setSubmitting(true);
    setFormError(null);
    try {
      window.localStorage.setItem(
        GUEST_STORAGE_KEY,
        JSON.stringify({ name: cleanName, phone: cleanPhone, location: cleanLocation }),
      );
      await sendFarmLead({
        farmId,
        action: pendingAction === 'call' ? 'call_clicked' : 'whatsapp_clicked',
        guestName: cleanName,
        guestPhone: cleanPhone,
        guestLocation: cleanLocation,
      });
      const actionToOpen = pendingAction;
      setPendingAction(null);
      openExternalContact(actionToOpen);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <>
      <div className="rounded-2xl border border-[#ece3d0] bg-[#faf5ea] p-5 space-y-3">
        <div className="space-y-0.5">
          <p className="text-[11px] font-bold tracking-[0.18em] text-[#518a36] uppercase">
            {t.web.verifiedBadge}
          </p>
          <h3 className="text-base font-bold text-[#4b2e13]">{t.web.directContactTitle}</h3>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {publicContactPhone && (
            <button
              type="button"
              onClick={() => handleContactClick('call')}
              className="inline-flex min-h-[42px] items-center gap-2 rounded-full bg-[#244B35] px-4 text-xs font-semibold text-white transition hover:bg-[#1b3827]"
            >
              <Phone className="h-3.5 w-3.5 text-[#D7A85B]" />
              <span>
                {t.web.callAction}: {publicContactPhone}
              </span>
            </button>
          )}

          {whatsappDigits && (
            <button
              type="button"
              onClick={() => handleContactClick('whatsapp')}
              className="inline-flex min-h-[42px] items-center gap-2 rounded-full bg-[#e0740f] px-4 text-xs font-semibold text-white transition hover:bg-[#c8640a]"
            >
              <MessageCircle className="h-3.5 w-3.5" />
              <span>{t.web.whatsappAction}</span>
            </button>
          )}

          {mapsHref && (
            <a
              href={mapsHref}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() =>
                trackPublicAnalyticsEvent({
                  eventType: 'directions_clicked',
                  farmId,
                  districtId,
                  locale,
                })
              }
              className="inline-flex min-h-[42px] items-center gap-2 rounded-full border border-[#dcd4c3] bg-white px-4 text-xs font-semibold text-[#222222] transition hover:border-[#244B35]"
            >
              <MapPin className="h-3.5 w-3.5 text-[#518a36]" />
              <span>{t.web.directionsAction}</span>
            </a>
          )}

          <ShareButton
            title={`${farmName} – Discover Authentic Farm Experiences | TTPS`}
            description={`Explore ${farmName} and discover authentic village experiences on Thatha Thottam Patti Samayal.`}
            canonicalUrl={
              typeof window !== 'undefined'
                ? `${window.location.origin}${window.location.pathname}`
                : `https://thathathotam.com/${locale}/farms`
            }
            label={t.web.shareAction}
            variant="outline"
          />
        </div>
      </div>

      {/* Guest Lead Capture Modal */}
      {pendingAction ? (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-[2px]"
          onClick={(e) => {
            if (e.target === e.currentTarget && !submitting) setPendingAction(null);
          }}
        >
          <div className="w-full max-w-md rounded-3xl border border-[#ece3d0] bg-white p-6 shadow-2xl space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h4 className="text-lg font-bold text-[#222222]">
                  {pendingAction === 'call' ? 'Connect via Phone' : 'Connect via WhatsApp'}
                </h4>
                <p className="mt-0.5 text-xs text-[#666666]">
                  Share your quick details so the host of <strong>{farmName}</strong> knows who is reaching out.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPendingAction(null)}
                aria-label="Close"
                className="rounded-full p-1.5 text-[#666666] hover:bg-[#f5f1e7]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {formError ? (
              <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                {formError}
              </div>
            ) : null}

            <form onSubmit={(e) => void handleGuestSubmit(e)} className="space-y-3">
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#333333]">Your Name *</label>
                <input
                  type="text"
                  required
                  value={guestName}
                  onChange={(e) => setGuestName(e.target.value)}
                  placeholder="e.g. Karthik Raja"
                  className="w-full rounded-xl border border-[#dcd4c3] px-3.5 py-2.5 text-sm outline-none focus:border-[#244B35]"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#333333]">Mobile Number *</label>
                <input
                  type="tel"
                  required
                  value={guestPhone}
                  onChange={(e) => setGuestPhone(e.target.value)}
                  placeholder="e.g. 9876543210"
                  className="w-full rounded-xl border border-[#dcd4c3] px-3.5 py-2.5 text-sm outline-none focus:border-[#244B35]"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#333333]">Your City / Location *</label>
                <input
                  type="text"
                  required
                  value={guestLocation}
                  onChange={(e) => setGuestLocation(e.target.value)}
                  placeholder="e.g. Coimbatore"
                  className="w-full rounded-xl border border-[#dcd4c3] px-3.5 py-2.5 text-sm outline-none focus:border-[#244B35]"
                />
              </div>
              <button
                type="submit"
                disabled={submitting}
                className={`mt-2 w-full rounded-full py-3 text-sm font-semibold text-white transition disabled:opacity-60 ${
                  pendingAction === 'call'
                    ? 'bg-[#244B35] hover:bg-[#1b3827]'
                    : 'bg-[#e0740f] hover:bg-[#c8640a]'
                }`}
              >
                {submitting
                  ? 'Connecting...'
                  : pendingAction === 'call'
                    ? 'Continue to Call'
                    : 'Continue to WhatsApp'}
              </button>
            </form>
          </div>
        </div>
      ) : null}
    </>
  );
}
