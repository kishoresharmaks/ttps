import { ImageResponse } from 'next/og';
import { NextRequest } from 'next/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const API_BASE = (
  process.env['NEXT_PUBLIC_API_URL'] ?? 'https://thatha-prod.thathathotam.com'
).replace(/\/+$/, '');

interface ShareContextPayload {
  type: 'farmer' | 'farm' | 'event';
  title: string;
  description: string;
  image: string;
  imageAlt: string;
  canonicalUrl: string;
  location: string;
  eventDate?: string | null;
  venueName?: string | null;
}

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const type = searchParams.get('type') ?? 'farm';
  const id = searchParams.get('id') ?? '';
  const locale = searchParams.get('locale') === 'ta' ? 'ta' : 'en';

  let ctx: ShareContextPayload | null = null;
  if (id && (type === 'farmer' || type === 'farm' || type === 'event')) {
    try {
      const res = await fetch(
        `${API_BASE}/public/share/${type}/${encodeURIComponent(id)}?locale=${locale}`,
        { cache: 'no-store' },
      );
      if (res.ok) {
        ctx = (await res.json()) as ShareContextPayload;
      }
    } catch {
      ctx = null;
    }
  }

  const badge =
    type === 'farmer'
      ? 'VERIFIED TTPS HOST'
      : type === 'event'
        ? ctx?.eventDate
          ? `EVENT · ${ctx.eventDate.toUpperCase()}`
          : 'UPCOMING EVENT'
        : 'VERIFIED FARM EXPERIENCE';

  const heading = (
    ctx?.title?.replace(/\s*[–—|].*$/, '') ||
    'Thatha Thottam · Patti Samayal'
  ).slice(0, 72);

  const subline = (
    ctx?.description ||
    'Discover verified Tamil Nadu farms, authentic village experiences, and Patti Samayal dining.'
  ).slice(0, 145);

  const location = ctx?.location || 'Tamil Nadu, India';
  const imageUrl = ctx?.image && /^https?:\/\//i.test(ctx.image) ? ctx.image : null;

  return new ImageResponse(
    (
      <div
        style={{
          width: '1200px',
          height: '630px',
          display: 'flex',
          backgroundColor: '#133822',
          position: 'relative',
          overflow: 'hidden',
          fontFamily: 'system-ui, -apple-system, sans-serif',
        }}
      >
        {/* Background cover photo (left/full bleed with editorial scrim) */}
        {imageUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={imageUrl}
            alt=""
            style={{
              position: 'absolute',
              top: 0,
              left: 0,
              width: '1200px',
              height: '630px',
              objectFit: 'cover',
              opacity: 0.42,
            }}
          />
        ) : null}

        {/* Editorial gradient scrim for crisp contrast */}
        <div
          style={{
            position: 'absolute',
            inset: 0,
            background:
              'linear-gradient(105deg, rgba(19,56,34,0.96) 0%, rgba(19,56,34,0.84) 55%, rgba(19,56,34,0.45) 100%)',
            display: 'flex',
          }}
        />

        {/* Foreground content */}
        <div
          style={{
            position: 'relative',
            zIndex: 2,
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
            padding: '60px 72px',
            width: '100%',
            height: '100%',
          }}
        >
          {/* Top Brand + Badge row */}
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
              <div
                style={{
                  width: '44px',
                  height: '44px',
                  borderRadius: '12px',
                  backgroundColor: '#E0740F',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: '#FFFFFF',
                  fontWeight: 800,
                  fontSize: '20px',
                }}
              >
                T
              </div>
              <div style={{ display: 'flex', flexDirection: 'column' }}>
                <span style={{ color: '#FFFFFF', fontSize: '22px', fontWeight: 700, letterSpacing: '-0.02em' }}>
                  Thatha Thottam
                </span>
                <span style={{ color: '#D7A85B', fontSize: '13px', fontWeight: 600, letterSpacing: '0.12em' }}>
                  PATTI SAMAYAL
                </span>
              </div>
            </div>

            <div
              style={{
                backgroundColor: 'rgba(255,255,255,0.14)',
                border: '1px solid rgba(255,255,255,0.28)',
                borderRadius: '999px',
                padding: '10px 22px',
                color: '#FAF6EE',
                fontSize: '15px',
                fontWeight: 700,
                letterSpacing: '0.1em',
              }}
            >
              {badge}
            </div>
          </div>

          {/* Center Title & Description */}
          <div style={{ display: 'flex', flexDirection: 'column', maxWidth: '880px', gap: '20px' }}>
            <div
              style={{
                fontSize: '58px',
                fontWeight: 800,
                color: '#FFFFFF',
                lineHeight: 1.08,
                letterSpacing: '-0.03em',
              }}
            >
              {heading}
            </div>
            <div
              style={{
                fontSize: '24px',
                color: '#E5EDE7',
                lineHeight: 1.4,
                fontWeight: 400,
              }}
            >
              {subline}
            </div>
          </div>

          {/* Bottom Location Footer */}
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px', color: '#D7A85B', fontSize: '22px', fontWeight: 600 }}>
              <span>{location}</span>
            </div>
            <div style={{ color: 'rgba(255,255,255,0.72)', fontSize: '19px', fontWeight: 500 }}>
              thathathotam.com
            </div>
          </div>
        </div>
      </div>
    ),
    {
      width: 1200,
      height: 630,
      headers: {
        'Cache-Control': 'public, max-age=3600, s-maxage=3600, stale-while-revalidate=86400',
      },
    },
  );
}
