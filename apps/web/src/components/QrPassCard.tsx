'use client';

import { SupportedLocale, getTranslations } from '@ttps/shared';
import { Check, Copy, Printer, QrCode } from 'lucide-react';
import QRCode from 'qrcode';
import * as React from 'react';

interface QrPassCardProps {
  locale: SupportedLocale;
  passCode: string;
  signature: string;
  statusLabel: string;
  bookingCode?: string;
  farmName?: string;
  experienceTitle?: string;
  slotLabel?: string;
  guestCount?: number;
  totalPayablePaise?: number;
  paymentLabel?: string;
  compact?: boolean;
}

function formatInr(paise: number): string {
  return `₹${(paise / 100).toFixed(2)}`;
}

export function QrPassCard({
  locale,
  passCode,
  signature,
  statusLabel,
  bookingCode,
  farmName,
  experienceTitle,
  slotLabel,
  guestCount,
  totalPayablePaise,
  paymentLabel = 'Paid',
  compact = false,
}: QrPassCardProps) {
  const t = getTranslations(locale);
  const hub = t.web.customerHub;
  const [qrSvg, setQrSvg] = React.useState<string>('');
  const [copied, setCopied] = React.useState(false);

  const qrPayload = React.useMemo(
    () => JSON.stringify({ passCode, signature }),
    [passCode, signature],
  );

  React.useEffect(() => {
    let active = true;
    void QRCode.toString(qrPayload, {
      type: 'svg',
      margin: 1,
      width: compact ? 116 : 136,
      color: { dark: '#244B35', light: '#FFFFFF' },
    })
      .then((svg) => {
        if (active) setQrSvg(svg);
      })
      .catch(() => {
        if (active) setQrSvg('');
      });
    return () => {
      active = false;
    };
  }, [qrPayload, compact]);

  async function handleCopy() {
    if (typeof navigator === 'undefined' || !navigator.clipboard) return;
    await navigator.clipboard.writeText(passCode).catch(() => {});
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  }

  function handlePrint() {
    if (typeof window !== 'undefined') {
      window.print();
    }
  }

  return (
    <div className="rounded-xl border border-[#eee4d0] bg-[#faf5ea] p-4 text-xs space-y-3 print:border-black/25 print:bg-white">
      <div className="flex flex-wrap items-center justify-between gap-2 font-semibold text-[#244B35]">
        <span className="inline-flex items-center gap-2">
          <QrCode className="h-4 w-4 text-[#e0740f]" />
          <span>Digital Gate Pass &amp; Receipt</span>
        </span>
        <span className="rounded-full bg-white px-2.5 py-0.5 text-[11px] font-semibold text-[#4b2e13] border border-[#e5decb]">
          {statusLabel}
        </span>
      </div>

      <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
        <div
          aria-label={`Scannable QR code for ${passCode}`}
          className="flex shrink-0 items-center justify-center self-start rounded-xl border border-[#e5decb] bg-white p-2 shadow-2xs"
        >
          {qrSvg ? (
            <div
              className={compact ? 'h-[116px] w-[116px]' : 'h-[136px] w-[136px]'}
              dangerouslySetInnerHTML={{ __html: qrSvg }}
            />
          ) : (
            <div
              className={`flex items-center justify-center text-[#717171] ${
                compact ? 'h-[116px] w-[116px]' : 'h-[136px] w-[136px]'
              }`}
            >
              <QrCode className="h-8 w-8 opacity-40" />
            </div>
          )}
        </div>

        <div className="min-w-0 flex-1 space-y-1.5">
          {bookingCode && (
            <p className="text-[11px] font-semibold text-[#79543B] tabular-nums">
              Booking Ref: {bookingCode}
            </p>
          )}
          <div className="font-mono text-sm font-bold text-[#222222] break-all">{passCode}</div>
          {farmName && <p className="text-xs font-semibold text-[#222222]">{farmName}</p>}
          {(experienceTitle || slotLabel) && (
            <p className="text-[11px] text-[#555555]">
              {[experienceTitle, slotLabel, guestCount ? `${guestCount} guest(s)` : null]
                .filter(Boolean)
                .join(' · ')}
            </p>
          )}
          {typeof totalPayablePaise === 'number' && (
            <p className="text-[11px] font-semibold text-[#244B35] tabular-nums">
              {paymentLabel}: {formatInr(totalPayablePaise)}
            </p>
          )}
          <p className="text-[11px] text-[#717171]">
            Show this scannable QR pass at the farm entrance for gate check-in.
          </p>

          <div className="no-print flex flex-wrap items-center gap-2 pt-1">
            <button
              type="button"
              onClick={() => void handleCopy()}
              className="inline-flex h-8 items-center gap-1.5 rounded-full border border-[#d4cdc0] bg-white px-3 text-[11px] font-semibold text-[#222222] hover:bg-[#f5f1e7]"
            >
              {copied ? (
                <>
                  <Check className="h-3.5 w-3.5 text-[#244B35]" />
                  <span>Copied</span>
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" />
                  <span>Copy Code</span>
                </>
              )}
            </button>
            {!compact && (
              <button
                type="button"
                onClick={handlePrint}
                className="inline-flex h-8 items-center gap-1.5 rounded-full border border-[#244B35]/25 bg-white px-3 text-[11px] font-semibold text-[#244B35] hover:bg-[#eef3e8]"
              >
                <Printer className="h-3.5 w-3.5" />
                <span>{hub.printPassCta}</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
