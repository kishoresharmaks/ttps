import type { MetadataRoute } from 'next';

const SITE_URL = (process.env['NEXT_PUBLIC_SITE_URL'] ?? 'https://thathathotam.com').replace(
  /\/+$/,
  '',
);

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: '*',
        allow: ['/', '/api/og'],
        disallow: [
          '/api/health',
          '/en/account',
          '/ta/account',
          '/en/bookings',
          '/ta/bookings',
          '/en/my-experiences',
          '/ta/my-experiences',
          '/en/delete-account',
          '/ta/delete-account',
          '/en/login',
          '/ta/login',
          '/en/register',
          '/ta/register',
          '/en/forgot-password',
          '/ta/forgot-password',
          '/en/verify-email',
          '/ta/verify-email',
        ],
      },
    ],
    sitemap: `${SITE_URL}/sitemap.xml`,
    host: SITE_URL,
  };
}
