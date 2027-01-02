import type { SupportedLocale } from '@ttps/shared';

export interface LegalSection {
  heading: string;
  body?: string[];
  bullets?: string[];
}

export interface LegalDocumentDto {
  slug: string;
  locale: string;
  title: string;
  subtitle: string | null;
  summary: string | null;
  effectiveDate: string | null;
  version: string;
  updatedAt: string | null;
  sections: LegalSection[];
}

export const LEGAL_NAV_ITEMS: Array<{ slug: string; labelEn: string; labelTa: string }> = [
  { slug: 'privacy', labelEn: 'Privacy Policy', labelTa: 'தனியுரிமைக் கொள்கை' },
  { slug: 'terms', labelEn: 'Terms of Service', labelTa: 'சேவை விதிமுறைகள்' },
  { slug: 'refund-policy', labelEn: 'Cancellation & Refund', labelTa: 'ரத்து & பணத் திரும்பல்' },
  { slug: 'delete-account', labelEn: 'Delete Account', labelTa: 'கணக்கு நீக்கம்' },
  { slug: 'contact', labelEn: 'Contact & Grievance', labelTa: 'தொடர்பு & குறைதீர்ப்பு' },
  { slug: 'community-guidelines', labelEn: 'Safety Guidelines', labelTa: 'பாதுகாப்பு வழிகாட்டல்கள்' },
];

const FALLBACK_DOCS: Record<string, LegalDocumentDto> = {
  privacy: {
    slug: 'privacy',
    locale: 'en',
    title: 'Privacy Policy',
    subtitle: 'How TTPS collects, protects, uses, and deletes personal data across web and Android.',
    summary: null,
    effectiveDate: 'January 2027',
    version: '1.1',
    updatedAt: null,
    sections: [
      {
        heading: '1. Data We Collect & Location',
        body: [
          'TTPS collects account details (name, email, optional phone, language) and booking records. On Android, optional foreground location permission is used only when you request nearby farm discovery and never in the background.',
        ],
      },
      {
        heading: '2. Payments & Security',
        body: [
          'Online payments are processed through Razorpay. Traffic is encrypted over HTTPS/TLS, passwords use Argon2id, session tokens are SHA-256 hashed, and MFA secrets are encrypted with AES-256-GCM.',
        ],
      },
      {
        heading: '3. Deletion & Contact',
        body: [
          'Delete your account inside the Android app (Profile -> Legal & Privacy -> Delete Account) or visit https://thathathotam.com/en/delete-account. Questions: support@thathathotam.com.',
        ],
      },
    ],
  },
  terms: {
    slug: 'terms',
    locale: 'en',
    title: 'Terms of Service',
    subtitle: 'Platform guidelines governing farm discovery, direct contact events, bookings, and approved capacities.',
    summary: null,
    effectiveDate: 'January 2027',
    version: '1.1',
    updatedAt: null,
    sections: [
      {
        heading: '1. Platform Role & Verification',
        body: [
          'Public farm listings represent Admin-verified farms within LIVE Tamil Nadu districts. Independent Network Partners retain their own independent business identities.',
        ],
      },
      {
        heading: '2. Bookings & Contact',
        body: [
          'For discovery-only listings, displayed capacity is informational only and does not reserve a place. Call/WhatsApp clicks record contact intent only. Questions: support@thathathotam.com.',
        ],
      },
    ],
  },
  'refund-policy': {
    slug: 'refund-policy',
    locale: 'en',
    title: 'Cancellation & Refund Policy',
    subtitle: 'Clear refund tiers, cancellation steps, and Razorpay settlement timelines.',
    summary: null,
    effectiveDate: 'January 2027',
    version: '1.0',
    updatedAt: null,
    sections: [
      {
        heading: 'Standard Cancellation Tiers',
        bullets: [
          '24 hours or more before visit start: 100% refund.',
          '6 to 24 hours before visit start: 50% partial refund.',
          'Less than 6 hours before visit start: non-refundable.',
        ],
      },
      {
        heading: 'Processing Timeline',
        body: [
          'Approved refunds return to the original payment method via Razorpay within 5–7 business days. Contact support@thathathotam.com with your Booking Code for assistance.',
        ],
      },
    ],
  },
  'delete-account': {
    slug: 'delete-account',
    locale: 'en',
    title: 'Delete Your TTPS Account',
    subtitle: 'Request permanent deletion and anonymization of your personal account data.',
    summary: null,
    effectiveDate: 'January 2027',
    version: '1.0',
    updatedAt: null,
    sections: [
      {
        heading: 'Inside the Android App or by Email',
        body: [
          'Open Profile -> Legal & Privacy -> Delete Account inside the Android app, or email support@thathathotam.com from your registered address with subject "TTPS Account Deletion Request".',
        ],
      },
    ],
  },
  contact: {
    slug: 'contact',
    locale: 'en',
    title: 'Contact & Grievance Redressal',
    subtitle: 'Support channels, response timelines, booking assistance, and grievance escalation.',
    summary: null,
    effectiveDate: 'January 2027',
    version: '1.0',
    updatedAt: null,
    sections: [
      {
        heading: 'Support & Grievance Contact',
        body: [
          'Email: support@thathathotam.com. We acknowledge inquiries within 48 business hours and target resolution within 7 business days.',
        ],
      },
    ],
  },
  'community-guidelines': {
    slug: 'community-guidelines',
    locale: 'en',
    title: 'Visitor Conduct & Farm Safety Guidelines',
    subtitle: 'Shared respect and safety expectations for visiting rural farms in Tamil Nadu.',
    summary: null,
    effectiveDate: 'January 2027',
    version: '1.0',
    updatedAt: null,
    sections: [
      {
        heading: 'Respect Hosts & Stay Safe',
        body: [
          'Respect rural families, animals, crops, and local customs. Ask permission before taking photos, supervise children near tools and cooking fires, and keep farms plastic-free.',
        ],
      },
    ],
  },
};

export async function fetchLegalDocument(
  slug: string,
  locale: SupportedLocale,
): Promise<LegalDocumentDto> {
  const apiUrl = (process.env['NEXT_PUBLIC_API_URL'] ?? 'http://localhost:4000').replace(
    /\/+$/,
    '',
  );

  try {
    const res = await fetch(
      `${apiUrl}/public/legal/${encodeURIComponent(slug)}?locale=${encodeURIComponent(locale)}`,
      { cache: 'no-store' },
    );
    if (res.ok) {
      return (await res.json()) as LegalDocumentDto;
    }
  } catch {
    // Graceful static fallback during build or API outage
  }

  return FALLBACK_DOCS[slug] ?? FALLBACK_DOCS['privacy']!;
}
