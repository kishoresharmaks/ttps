import type { Metadata } from 'next';
import { Noto_Sans, Noto_Sans_Tamil } from 'next/font/google';
import type { ReactNode } from 'react';
import { DEFAULT_SITE_BRANDING, SiteBrandingConfigDto } from '@ttps/shared';
import './globals.css';

const notoSans = Noto_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-sans',
  display: 'swap',
});

const notoTamil = Noto_Sans_Tamil({
  subsets: ['tamil'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-tamil',
  display: 'swap',
});

function resolveAssetUrl(apiUrl: string, url: string | null | undefined): string | undefined {
  if (!url) return undefined;
  if (/^https?:\/\//i.test(url)) return url;
  return `${apiUrl}${url.startsWith('/') ? '' : '/'}${url}`;
}

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  const apiUrl = (process.env['NEXT_PUBLIC_API_URL'] ?? 'http://localhost:4000').replace(/\/+$/, '');
  let branding: SiteBrandingConfigDto = DEFAULT_SITE_BRANDING;
  try {
    const res = await fetch(`${apiUrl}/public/site-branding`, {
      cache: 'no-store',
    });
    if (res.ok) {
      branding = (await res.json()) as SiteBrandingConfigDto;
    }
  } catch {
    // Graceful fallback to defaults during static build / API downtime
  }

  const siteUrl = (
    branding.canonicalBaseUrl ||
    process.env['NEXT_PUBLIC_SITE_URL'] ||
    'https://thathathotam.com'
  ).replace(/\/+$/, '');
  const rawTitle = branding.siteTitle?.trim() || 'TTPS';
  const title =
    rawTitle.length < 20
      ? `${rawTitle} — Thatha Thottam · Tamil Nadu Farm Experiences`
      : rawTitle;
  const description =
    branding.metaDescription?.trim() ||
    'Discover verified Tamil Nadu farms, book village experiences and farm stays, enjoy Patti Samayal dining, and connect directly with local farmers.';
  const favicon = resolveAssetUrl(apiUrl, branding.faviconUrl) || `${siteUrl}/icon.svg`;
  const ogImage = resolveAssetUrl(apiUrl, branding.ogImageUrl) || `${siteUrl}/images/hero-village.jpg`;

  return {
    title,
    description,
    ...(branding.metaKeywords
      ? { keywords: branding.metaKeywords.split(',').map((k) => k.trim()).filter(Boolean) }
      : {
          keywords: [
            'Tamil Nadu farm stay',
            'village experience Tamil Nadu',
            'Thatha Thottam',
            'Patti Samayal',
            'organic farm visit',
            'farm events Tamil Nadu',
          ],
        }),
    metadataBase: new URL(siteUrl),
    robots: {
      index: true,
      follow: true,
      googleBot: {
        index: true,
        follow: true,
        'max-image-preview': 'large',
        'max-snippet': -1,
      },
    },
    icons: { icon: favicon, shortcut: favicon, apple: favicon },
    openGraph: {
      type: 'website',
      siteName: 'TTPS — Thatha Thottam · Patti Samayal',
      title,
      description,
      images: [{ url: ogImage, alt: 'TTPS verified Tamil Nadu farm experience' }],
    },
    twitter: {
      card: 'summary_large_image',
      title,
      description,
      images: [ogImage],
    },
  };
}

export default function RootLayout({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <html lang="en" className={`${notoSans.variable} ${notoTamil.variable}`}>
      <body className="min-h-screen bg-[#FAF6EE] text-[#1C271E] font-sans antialiased selection:bg-[#1B5E3F]/15 selection:text-[#144830]">
        {children}
      </body>
    </html>
  );
}
