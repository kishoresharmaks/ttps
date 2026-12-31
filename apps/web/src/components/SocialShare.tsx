'use client';

import {
  Camera,
  Check,
  Copy,
  Link2,
  MessageCircle,
  Send,
  Share2,
  X,
} from 'lucide-react';
import { useState } from 'react';

export interface SocialShareProps {
  title: string;
  description: string;
  canonicalUrl: string;
  previewImage?: string | null;
  label?: string;
  className?: string;
  variant?: 'default' | 'pill' | 'outline';
}

/**
 * Reusable TTPS ShareButton + ShareDialog (bottom sheet on mobile, centered modal on desktop).
 *
 * CRITICAL INVARIANT: `previewImage` is rendered ONLY inside the visual dialog preview card.
 * It is NEVER included in WhatsApp, Facebook, Telegram, X, Instagram, Native Share, or Copy Link payloads.
 * Only `canonicalUrl` is ever shared as a URL.
 */
export function ShareButton({
  title,
  description,
  canonicalUrl,
  previewImage,
  label = 'Share',
  className = '',
  variant = 'outline',
}: SocialShareProps) {
  const [open, setOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 2600);
  };

  // Strict payload builder: contextual text + canonical page URL ONLY (never image URL)
  const shareMessage = `${title}\n\n${description}\n\n${canonicalUrl}`;
  const textWithoutUrl = `${title}\n\n${description}`;

  const whatsappUrl = `https://wa.me/?text=${encodeURIComponent(shareMessage)}`;
  const facebookUrl = `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(canonicalUrl)}`;
  const telegramUrl = `https://t.me/share/url?url=${encodeURIComponent(canonicalUrl)}&text=${encodeURIComponent(textWithoutUrl)}`;
  const xUrl = `https://twitter.com/intent/tweet?text=${encodeURIComponent(textWithoutUrl)}&url=${encodeURIComponent(canonicalUrl)}`;

  async function handleCopyLink(customMessage = 'Link copied!') {
    try {
      await navigator.clipboard.writeText(canonicalUrl);
      showToast(customMessage);
    } catch {
      // Legacy fallback
      const area = document.createElement('textarea');
      area.value = canonicalUrl;
      area.style.position = 'fixed';
      area.style.opacity = '0';
      document.body.appendChild(area);
      area.select();
      document.execCommand('copy');
      document.body.removeChild(area);
      showToast(customMessage);
    }
  }

  async function handleNativeShare() {
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title,
          text: description,
          url: canonicalUrl,
        });
        setOpen(false);
        return;
      } catch {
        // User cancelled or unsupported — keep dialog open
      }
    } else {
      await handleCopyLink('Link copied to clipboard!');
    }
  }

  const buttonStyles =
    variant === 'pill'
      ? 'inline-flex min-h-[42px] items-center gap-2 rounded-full bg-[#244B35] px-4 text-xs font-semibold text-white transition hover:bg-[#1b3827]'
      : variant === 'default'
        ? 'inline-flex min-h-[40px] items-center gap-2 rounded-xl border border-[#dcd4c3] bg-white px-4 text-sm font-semibold text-[#18241C] transition hover:border-[#244B35]'
        : 'inline-flex min-h-[40px] items-center gap-2 rounded-full border border-[#dcd4c3] bg-white px-4 text-xs font-semibold text-[#222222] transition hover:border-[#244B35]';

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label={label}
        className={`${buttonStyles} ${className}`}
      >
        <Share2 className="h-3.5 w-3.5" />
        <span>{label}</span>
      </button>

      {open ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Share"
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 backdrop-blur-[2px] sm:items-center sm:p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setOpen(false);
          }}
        >
          <div className="w-full max-w-md rounded-t-3xl border border-[#E8E5DC] bg-white p-6 shadow-2xl sm:rounded-3xl space-y-5">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold tracking-tight text-[#18241C]">Share</h3>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Close share dialog"
                className="rounded-full p-1.5 text-[#647068] hover:bg-[#F5F4F0]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Visual preview card (image strictly for UI preview, NEVER placed in share text!) */}
            <div className="flex items-center gap-3.5 rounded-2xl border border-[#ECEAE4] bg-[#FAF9F6] p-3">
              {previewImage ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={previewImage}
                  alt={title}
                  className="h-16 w-24 shrink-0 rounded-xl object-cover border border-[#ECEAE4]"
                />
              ) : null}
              <div className="min-w-0 flex-1">
                <div className="truncate text-sm font-bold text-[#18241C]">{title}</div>
                <p className="mt-0.5 line-clamp-2 text-xs text-[#647068]">{description}</p>
              </div>
            </div>

            {/* Platform grid */}
            <div className="grid grid-cols-3 gap-2.5 text-center">
              <a
                href={whatsappUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="flex flex-col items-center gap-1.5 rounded-2xl border border-[#ECEAE4] bg-white p-3 text-xs font-semibold text-[#18241C] transition hover:border-emerald-300 hover:bg-emerald-50/60"
              >
                <MessageCircle className="h-5 w-5 text-emerald-600" />
                <span>WhatsApp</span>
              </a>

              <a
                href={facebookUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="flex flex-col items-center gap-1.5 rounded-2xl border border-[#ECEAE4] bg-white p-3 text-xs font-semibold text-[#18241C] transition hover:border-blue-300 hover:bg-blue-50/60"
              >
                <Link2 className="h-5 w-5 text-blue-600" />
                <span>Facebook</span>
              </a>

              <a
                href={telegramUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="flex flex-col items-center gap-1.5 rounded-2xl border border-[#ECEAE4] bg-white p-3 text-xs font-semibold text-[#18241C] transition hover:border-sky-300 hover:bg-sky-50/60"
              >
                <Send className="h-5 w-5 text-sky-600" />
                <span>Telegram</span>
              </a>

              <a
                href={xUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="flex flex-col items-center gap-1.5 rounded-2xl border border-[#ECEAE4] bg-white p-3 text-xs font-semibold text-[#18241C] transition hover:border-neutral-400 hover:bg-neutral-50"
              >
                <Share2 className="h-5 w-5 text-neutral-900" />
                <span>X</span>
              </a>

              <button
                type="button"
                onClick={() =>
                  void handleCopyLink('Link copied! Paste it into your Instagram message or bio.')
                }
                className="flex flex-col items-center gap-1.5 rounded-2xl border border-[#ECEAE4] bg-white p-3 text-xs font-semibold text-[#18241C] transition hover:border-pink-300 hover:bg-pink-50/60"
              >
                <Camera className="h-5 w-5 text-pink-600" />
                <span>Instagram</span>
              </button>

              <button
                type="button"
                onClick={() => void handleNativeShare()}
                className="flex flex-col items-center gap-1.5 rounded-2xl border border-[#ECEAE4] bg-white p-3 text-xs font-semibold text-[#18241C] transition hover:border-[#244B35]/40 hover:bg-[#EBF2ED]/60"
              >
                <Share2 className="h-5 w-5 text-[#244B35]" />
                <span>More</span>
              </button>
            </div>

            {/* Copy Link Only */}
            <div className="flex items-center gap-2 rounded-2xl border border-[#ECEAE4] bg-[#FAF9F6] p-2 pl-3.5">
              <span className="min-w-0 flex-1 truncate text-xs text-[#647068]">{canonicalUrl}</span>
              <button
                type="button"
                onClick={() => void handleCopyLink('Link copied!')}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-[#244B35] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#1b3827]"
              >
                <Copy className="h-3.5 w-3.5" />
                <span>Copy Link</span>
              </button>
            </div>

            {toast ? (
              <div className="flex items-center justify-center gap-1.5 rounded-xl bg-emerald-50 border border-emerald-200 px-3 py-2 text-xs font-semibold text-emerald-800">
                <Check className="h-3.5 w-3.5" />
                <span>{toast}</span>
              </div>
            ) : null}
          </div>
        </div>
      ) : null}
    </>
  );
}
