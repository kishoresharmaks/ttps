import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { DEFAULT_SITE_BRANDING, SiteBrandingConfigDto } from '@ttps/shared';
import './globals.css';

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

  const favicon = resolveAssetUrl(apiUrl, branding.faviconUrl) || '/icon.png';
  const appleIcon = resolveAssetUrl(apiUrl, branding.faviconUrl) || '/apple-icon.png';
  const ogImage = resolveAssetUrl(apiUrl, branding.ogImageUrl);

  return {
    title: branding.portalTitle,
    description: branding.metaDescription,
    ...(branding.metaKeywords
      ? { keywords: branding.metaKeywords.split(',').map((k) => k.trim()).filter(Boolean) }
      : {}),
    icons: {
      icon: [
        { url: favicon },
        { url: '/favicon.ico', sizes: 'any' },
        { url: '/icon.png', type: 'image/png', sizes: '192x192' },
      ],
      shortcut: favicon,
      apple: appleIcon,
    },
    openGraph: {
      title: branding.portalTitle,
      description: branding.metaDescription,
      ...(ogImage ? { images: [{ url: ogImage }] } : {}),
    },
  };
}

export default function RootLayout({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-kumo-elevated text-kumo-default font-sans antialiased selection:bg-emerald-700/15 selection:text-emerald-900">
        {children}
      </body>
    </html>
  );
}
