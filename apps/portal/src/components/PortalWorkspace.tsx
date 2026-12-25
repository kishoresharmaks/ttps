'use client';

import { Badge, Button } from '@cloudflare/kumo';
import {
  ArrowRightIcon,
  ArrowSquareOutIcon,
  BuildingsIcon,
  HandshakeIcon,
  ShieldCheckIcon,
  SignOutIcon,
  TractorIcon,
  TranslateIcon,
  UserGearIcon,
  UsersThreeIcon,
} from '@phosphor-icons/react';
import {
  DEFAULT_SITE_BRANDING,
  PORTAL_ROUTE_PREFIXES,
  SUPPORTED_LOCALES,
  SiteBrandingConfigDto,
  getTranslations,
} from '@ttps/shared';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { getApiBaseUrl } from '../lib/portal-api';
import { usePortalSession } from '../lib/use-portal-session';
import { TtpsLogoMark } from './TtpsLogoMark';

type PortalKey = keyof typeof PORTAL_ROUTE_PREFIXES;

const PORTAL_META: Record<
  PortalKey,
  {
    group: 'hosts' | 'operations';
    badge: string;
    description: string;
    accent: string;
    Icon: typeof ShieldCheckIcon;
  }
> = {
  farmer: {
    group: 'hosts',
    badge: 'Farm Hosts',
    description: 'Manage your farm listings, experiences, availability slots, bookings, and payouts.',
    accent: 'bg-emerald-50 text-emerald-800 border-emerald-200/80',
    Icon: TractorIcon,
  },
  dddp: {
    group: 'hosts',
    badge: 'District Field Support',
    description: 'Coordinate assigned district farms, review support requests, and add field notes.',
    accent: 'bg-teal-50 text-teal-800 border-teal-200/80',
    Icon: UsersThreeIcon,
  },
  franchise: {
    group: 'hosts',
    badge: 'Franchise Network',
    description: 'Operate TTPS franchise properties, offerings, schedules, bookings, and earnings.',
    accent: 'bg-amber-50 text-amber-800 border-amber-200/80',
    Icon: BuildingsIcon,
  },
  partner: {
    group: 'hosts',
    badge: 'Independent Brand',
    description: 'Publish farms under your own brand identity with direct booking and revenue tools.',
    accent: 'bg-sky-50 text-sky-800 border-sky-200/80',
    Icon: HandshakeIcon,
  },
  staff: {
    group: 'operations',
    badge: 'Operations Team',
    description: 'Review farm submissions, moderate media, manage DDDP assignments, and check-ins.',
    accent: 'bg-indigo-50 text-indigo-800 border-indigo-200/80',
    Icon: UserGearIcon,
  },
  admin: {
    group: 'operations',
    badge: 'Platform Governance',
    description: 'Overview metrics, finance, users, districts, site branding & SEO, and security.',
    accent: 'bg-emerald-950 text-emerald-50 border-emerald-900',
    Icon: ShieldCheckIcon,
  },
};

function resolveAssetUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  if (/^https?:\/\//i.test(url)) return url;
  return `${getApiBaseUrl().replace(/\/+$/, '')}${url.startsWith('/') ? '' : '/'}${url}`;
}

export function PortalWorkspace() {
  const { locale, setLocale, actor, logout } = usePortalSession();
  const t = getTranslations(locale);
  const [branding, setBranding] = useState<SiteBrandingConfigDto>(DEFAULT_SITE_BRANDING);

  useEffect(() => {
    let active = true;
    fetch(`${getApiBaseUrl().replace(/\/+$/, '')}/public/site-branding`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data: SiteBrandingConfigDto | null) => {
        if (active && data?.siteTitle) {
          setBranding(data);
        }
      })
      .catch(() => {
        // Fallback to defaults when API is unreachable
      });
    return () => {
      active = false;
    };
  }, []);

  const entries = Object.entries(PORTAL_ROUTE_PREFIXES) as Array<[PortalKey, string]>;
  const hostPortals = entries.filter(([k]) => PORTAL_META[k].group === 'hosts');
  const opsPortals = entries.filter(([k]) => PORTAL_META[k].group === 'operations');
  const logoSrc = resolveAssetUrl(branding.logoUrl);

  const renderCard = ([key, href]: [PortalKey, string]) => {
    const meta = PORTAL_META[key];
    const title = t.portal.routes[key];
    const Icon = meta.Icon;
    return (
      <Link
        key={key}
        href={href}
        className="group relative flex flex-col justify-between rounded-2xl border border-[#e3dfd3] bg-white p-5 transition-all duration-200 hover:-translate-y-0.5 hover:border-[#133822]/40 hover:shadow-md focus:outline-none focus-visible:ring-2 focus-visible:ring-[#133822]"
      >
        <div>
          <div className="flex items-start justify-between gap-3">
            <div className={`inline-flex h-11 w-11 items-center justify-center rounded-xl border ${meta.accent}`}>
              <Icon size={22} weight="duotone" />
            </div>
            <span className="rounded-full bg-[#f4f1ea] px-2.5 py-1 text-[11px] font-medium text-[#4a554c]">
              {meta.badge}
            </span>
          </div>
          <h3 className="mt-4 text-base font-semibold text-[#133822] group-hover:text-[#1b5e3f]">
            {title}
          </h3>
          <p className="mt-1.5 text-sm leading-relaxed text-[#5c645e]">{meta.description}</p>
        </div>
        <div className="mt-5 inline-flex items-center gap-1.5 text-xs font-semibold text-[#133822]">
          <span>Open workspace</span>
          <ArrowRightIcon
            size={14}
            weight="bold"
            className="transition-transform duration-200 group-hover:translate-x-0.5"
          />
        </div>
      </Link>
    );
  };

  return (
    <div
      lang={locale}
      className="min-h-screen bg-[#f7f4ec] text-[#1c271e] flex flex-col"
    >
      {/* Top Identity Bar */}
      <header className="sticky top-0 z-20 border-b border-[#e6e0d2] bg-white/90 backdrop-blur-sm">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-5 py-3.5 sm:px-8">
          <Link href="/" className="flex items-center gap-3">
            <TtpsLogoMark logoUrl={logoSrc} size={38} />
            <div className="leading-tight">
              <p className="text-sm font-bold tracking-tight text-[#133822]">TTPS Identity</p>
              <p className="text-[11px] text-[#5c645e]">Thatha Thottam · Patti Samayal</p>
            </div>
          </Link>

          <div className="flex flex-wrap items-center gap-2">
            {actor ? (
              <div className="hidden sm:flex items-center gap-2">
                <Badge variant="green">{actor.email ?? actor.phone ?? 'Active Session'}</Badge>
                <Button
                  size="xs"
                  variant="outline"
                  icon={<SignOutIcon size={13} />}
                  onClick={() => void logout()}
                >
                  {t.common.logout}
                </Button>
              </div>
            ) : null}

            <div className="flex items-center gap-1 rounded-full border border-[#e3dfd3] bg-[#f7f4ec] p-1">
              <TranslateIcon size={14} className="ml-1.5 text-[#5c645e]" />
              {SUPPORTED_LOCALES.map((loc) => (
                <button
                  key={loc}
                  type="button"
                  onClick={() => setLocale(loc)}
                  className={`rounded-full px-2.5 py-1 text-xs font-medium transition-colors ${
                    loc === locale
                      ? 'bg-[#133822] text-white'
                      : 'text-[#4a554c] hover:text-[#133822]'
                  }`}
                >
                  {t.common.languages[loc]}
                </button>
              ))}
            </div>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto w-full max-w-6xl flex-1 px-5 py-10 sm:px-8 sm:py-14 space-y-10">
        {/* Hero */}
        <section className="relative overflow-hidden rounded-3xl border border-[#133822]/15 bg-[#133822] px-6 py-10 text-white sm:px-10 sm:py-12">
          <div className="pointer-events-none absolute -right-16 -top-16 h-64 w-64 rounded-full bg-[#e3b34c]/15 blur-3xl" />
          <div className="pointer-events-none absolute -bottom-20 left-1/3 h-64 w-64 rounded-full bg-[#6eb45c]/20 blur-3xl" />

          <div className="relative max-w-2xl space-y-4">
            <div className="inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/10 px-3 py-1 text-[11px] font-semibold uppercase tracking-wider text-[#f3dfb0]">
              <ShieldCheckIcon size={14} weight="duotone" />
              <span>{t.portal.eyebrow}</span>
            </div>
            <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">
              {branding.portalTitle}
            </h1>
            <p className="text-sm leading-relaxed text-emerald-50/85 sm:text-base">
              Secure role-based access for verified Tamil Nadu farmers, field coordinators,
              franchise &amp; independent network partners, and platform operations teams.
            </p>
            <div className="flex flex-wrap items-center gap-3 pt-1">
              <a
                href={branding.canonicalBaseUrl || 'https://thathathotam.com'}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#e3b34c] px-4 py-2 text-xs font-semibold text-[#133822] transition-colors hover:bg-[#ecc265]"
              >
                <span>Visit Customer Website</span>
                <ArrowSquareOutIcon size={14} weight="bold" />
              </a>
              <span className="text-xs text-emerald-100/75">
                Protected by TLS, RBAC &amp; optional TOTP MFA
              </span>
            </div>
          </div>
        </section>

        {/* Host & Partner Portals */}
        <section className="space-y-4">
          <div>
            <h2 className="text-lg font-semibold text-[#133822]">Hosts &amp; Partner Workspaces</h2>
            <p className="text-sm text-[#5c645e]">
              Manage farm listings, experiences, bookings, field notes, and partner revenue.
            </p>
          </div>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {hostPortals.map(renderCard)}
          </div>
        </section>

        {/* Operations & Governance */}
        <section className="space-y-4">
          <div>
            <h2 className="text-lg font-semibold text-[#133822]">Operations &amp; Governance</h2>
            <p className="text-sm text-[#5c645e]">
              Verification queues, district rollout, finance, analytics, and platform security.
            </p>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            {opsPortals.map(renderCard)}
          </div>
        </section>
      </main>

      {/* Footer */}
      <footer className="border-t border-[#e6e0d2] bg-white">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-3 px-5 py-6 text-xs text-[#5c645e] sm:flex-row sm:px-8">
          <div className="flex items-center gap-2">
            <TtpsLogoMark logoUrl={logoSrc} size={22} />
            <span>© {new Date().getFullYear()} TTPS · Thatha Thottam · Patti Samayal</span>
          </div>
          <div className="flex flex-wrap items-center gap-4">
            <a
              href="https://thathathotam.com/en/privacy"
              className="hover:text-[#133822] hover:underline"
            >
              Privacy Policy
            </a>
            <a
              href="https://thathathotam.com/en/terms"
              className="hover:text-[#133822] hover:underline"
            >
              Terms of Service
            </a>
            <a
              href="https://thathathotam.com/en/help"
              className="hover:text-[#133822] hover:underline"
            >
              Support
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
}
