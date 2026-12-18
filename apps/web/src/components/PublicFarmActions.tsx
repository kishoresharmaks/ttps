'use client';

import { SupportedLocale, getTranslations } from '@ttps/shared';
import { Check, MapPin, MessageCircle, Phone, Share2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { trackPublicAnalyticsEvent } from '../lib/public-api';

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
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    trackPublicAnalyticsEvent({
      eventType: 'farm_profile_viewed',
      farmId,
      districtId,
      locale,
    });
  }, [farmId, districtId, locale]);

  const mapsHref =
    latitude !== null && longitude !== null
      ? `https://www.google.com/maps/search/?api=1&query=${latitude},${longitude}`
      : null;

  const whatsappDigits = publicContactWhatsapp?.replace(/[^0-9]/g, '') ?? '';

  async function handleShare() {
    trackPublicAnalyticsEvent({ eventType: 'share_clicked', farmId, districtId, locale });
    const shareUrl = window.location.href;
    if (navigator.share) {
      await navigator.share({ title: farmName, url: shareUrl }).catch(() => {});
      return;
    }
    if (navigator.clipboard) {
      await navigator.clipboard.writeText(shareUrl).catch(() => {});
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    }
  }

  return (
    <div className="rounded-2xl border border-[#ece3d0] bg-[#faf5ea] p-5 space-y-3">
      <div className="space-y-0.5">
        <p className="text-[11px] font-bold tracking-[0.18em] text-[#518a36] uppercase">
          {t.web.verifiedBadge}
        </p>
        <h3 className="text-base font-bold text-[#4b2e13]">{t.web.directContactTitle}</h3>
      </div>

      <div className="flex flex-wrap items-center gap-2.5">
        {publicContactPhone && (
          <a
            href={`tel:${publicContactPhone}`}
            onClick={() =>
              trackPublicAnalyticsEvent({
                eventType: 'call_clicked',
                farmId,
                districtId,
                locale,
              })
            }
            className="inline-flex min-h-[42px] items-center gap-2 rounded-full bg-[#244B35] px-4 text-xs font-semibold text-white transition hover:bg-[#1b3827]"
          >
            <Phone className="h-3.5 w-3.5 text-[#D7A85B]" />
            <span>
              {t.web.callAction}: {publicContactPhone}
            </span>
          </a>
        )}

        {whatsappDigits && (
          <a
            href={`https://wa.me/${whatsappDigits}`}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() =>
              trackPublicAnalyticsEvent({
                eventType: 'whatsapp_clicked',
                farmId,
                districtId,
                locale,
              })
            }
            className="inline-flex min-h-[42px] items-center gap-2 rounded-full bg-[#e0740f] px-4 text-xs font-semibold text-white transition hover:bg-[#c8640a]"
          >
            <MessageCircle className="h-3.5 w-3.5" />
            <span>{t.web.whatsappAction}</span>
          </a>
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

        <button
          type="button"
          onClick={handleShare}
          className="inline-flex min-h-[42px] items-center gap-2 rounded-full border border-[#dcd4c3] bg-white px-4 text-xs font-semibold text-[#222222] transition hover:border-[#244B35]"
        >
          {copied ? (
            <Check className="h-3.5 w-3.5 text-[#518a36]" />
          ) : (
            <Share2 className="h-3.5 w-3.5 text-[#79543B]" />
          )}
          <span>{copied ? t.web.copiedNotice : t.web.shareAction}</span>
        </button>
      </div>
    </div>
  );
}
