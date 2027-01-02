import type { MetadataRoute } from 'next';
import { fetchPublicFarms } from '../lib/public-api';

const SITE_URL = (process.env['NEXT_PUBLIC_SITE_URL'] ?? 'https://thathathotam.com').replace(
  /\/+$/,
  '',
);

const STATIC_PATHS = [
  '',
  '/farms',
  '/events',
  '/help',
  '/privacy',
  '/terms',
  '/refund-policy',
  '/delete-account',
  '/contact',
  '/community-guidelines',
  '/licenses',
];

export const dynamic = 'force-dynamic';

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const now = new Date();
  const entries: MetadataRoute.Sitemap = [];

  for (const path of STATIC_PATHS) {
    const enUrl = `${SITE_URL}/en${path}`;
    const taUrl = `${SITE_URL}/ta${path}`;
    const priority = path === '' ? 1.0 : path === '/farms' || path === '/events' ? 0.9 : 0.4;
    const changeFrequency =
      path === '' || path === '/farms' || path === '/events' ? 'daily' : 'monthly';

    entries.push({
      url: enUrl,
      lastModified: now,
      changeFrequency,
      priority,
      alternates: {
        languages: {
          en: enUrl,
          ta: taUrl,
          'x-default': enUrl,
        },
      },
    });
    entries.push({
      url: taUrl,
      lastModified: now,
      changeFrequency,
      priority: Math.max(0.3, priority - 0.1),
      alternates: {
        languages: {
          en: enUrl,
          ta: taUrl,
          'x-default': enUrl,
        },
      },
    });
  }

  try {
    const farms = await fetchPublicFarms({ limit: 50 });
    for (const farm of farms.items) {
      const enUrl = `${SITE_URL}/en/farms/${farm.slug}`;
      const taUrl = `${SITE_URL}/ta/farms/${farm.slug}`;
      entries.push({
        url: enUrl,
        lastModified: now,
        changeFrequency: 'weekly',
        priority: 0.85,
        alternates: {
          languages: {
            en: enUrl,
            ta: taUrl,
            'x-default': enUrl,
          },
        },
      });
      entries.push({
        url: taUrl,
        lastModified: now,
        changeFrequency: 'weekly',
        priority: 0.75,
        alternates: {
          languages: {
            en: enUrl,
            ta: taUrl,
            'x-default': enUrl,
          },
        },
      });
    }
  } catch {
    // Keep static sitemap valid even if API is momentarily unreachable
  }

  return entries;
}
