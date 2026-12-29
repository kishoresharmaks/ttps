import { fetchLiveDistricts, fetchPublicFarms } from '../../lib/public-api';

export const dynamic = 'force-dynamic';

const SITE_URL = (process.env['NEXT_PUBLIC_SITE_URL'] ?? 'https://thathathotam.com').replace(
  /\/+$/,
  '',
);

export async function GET(): Promise<Response> {
  const [districts, farms] = await Promise.all([
    fetchLiveDistricts().catch(() => []),
    fetchPublicFarms({ limit: 50 }).catch(() => ({ items: [] })),
  ]);

  const lines: string[] = [
    '# TTPS — Thatha Thottam · Patti Samayal',
    '',
    '> Verified Tamil Nadu rural farm experiences, farm stays, traditional Patti Samayal village dining, and hands-on farming workshops.',
    '',
    '## Key Pages',
    `- [Home (English)](${SITE_URL}/en)`,
    `- [Home (Tamil)](${SITE_URL}/ta)`,
    `- [Verified Farms Directory](${SITE_URL}/en/farms)`,
    `- [Upcoming Farm Events & Workshops](${SITE_URL}/en/events)`,
    `- [Help & Visitor Guide](${SITE_URL}/en/help)`,
    `- [Sitemap](${SITE_URL}/sitemap.xml)`,
    '',
  ];

  if (districts.length > 0) {
    lines.push('## Live Districts in Tamil Nadu');
    for (const d of districts) {
      lines.push(`- ${d.nameEn} (${d.nameTa}): ${SITE_URL}/en/farms?districtId=${d.id}`);
    }
    lines.push('');
  }

  if (farms.items.length > 0) {
    lines.push('## Featured Verified Farms');
    for (const farm of farms.items.slice(0, 20)) {
      lines.push(`- [${farm.name}](${SITE_URL}/en/farms/${farm.slug}) — ${farm.district.nameEn}, Tamil Nadu`);
    }
    lines.push('');
  }

  return new Response(lines.join('\n'), {
    headers: {
      'Content-Type': 'text/plain; charset=utf-8',
      'Cache-Control': 'public, max-age=3600',
    },
  });
}
