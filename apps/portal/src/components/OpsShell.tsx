'use client';

import {
  CalendarCheckIcon,
  ChartBarIcon,
  ClipboardTextIcon,
  CoinsIcon,
  CurrencyInrIcon,
  EyeIcon,
  FileTextIcon,
  HandshakeIcon,
  HeartbeatIcon,
  MapPinIcon,
  MegaphoneIcon,
  NotePencilIcon,
  QrCodeIcon,
  ShieldCheckIcon,
  SlidersHorizontalIcon,
  StarIcon,
  TagIcon,
  TrendUpIcon,
  UserGearIcon,
  UsersIcon,
  UsersThreeIcon,
  WarningCircleIcon,
} from '@phosphor-icons/react';
import { SupportedLocale, getTranslations } from '@ttps/shared';
import { usePathname, useRouter } from 'next/navigation';
import type { ReactNode } from 'react';
import { useEffect } from 'react';
import {
  PortalActorSummary,
  buildLoginUrl,
  resolveSafeRedirectPath,
} from '../lib/portal-api';
import { usePortalSession } from '../lib/use-portal-session';
import { getFinanceNavVisibility } from '../lib/finance-permissions';
import { ConsoleSidebarLayout, SidebarCategoryGroup } from './ConsoleSidebarLayout';
import { ConsoleLoading, PortalAccessDenied } from './KumoConsolePrimitives';

export type OpsActorProfile = PortalActorSummary;

interface OpsShellProps {
  mode: 'admin' | 'staff';
  children: (ctx: {
    locale: SupportedLocale;
    onLocaleChange: (next: SupportedLocale) => void;
    accessToken: string | null;
    actor: OpsActorProfile | null;
    authLoading: boolean;
    refreshAuth: () => void;
  }) => ReactNode;
}

export function OpsShell({ mode, children }: OpsShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const { locale, setLocale, accessToken, actor, authLoading, refreshAuth, logout } =
    usePortalSession();

  const t = getTranslations(locale);
  const isLoginRoute = pathname === '/admin/login' || pathname === '/staff/login';
  const isQrRoute = pathname === '/staff/qr' || pathname === '/admin/qr';
  const isAdminActor = Boolean(actor?.roles.includes('ADMIN'));
  const effectiveMode =
    mode === 'admin' || (isQrRoute && isAdminActor) ? 'admin' : mode;
  const baseHref = effectiveMode === 'admin' ? '/admin' : '/staff';
  const loginPath = mode === 'admin' ? '/admin/login' : '/staff/login';
  const eyebrow =
    effectiveMode === 'admin' ? t.opsPortal.adminEyebrow : t.opsPortal.staffEyebrow;

  const hasValidRole = Boolean(
    actor &&
      (mode === 'admin'
        ? actor.roles.includes('ADMIN')
        : actor.roles.some((r) => r === 'STAFF' || r === 'ADMIN')),
  );

  const requiresMfa = Boolean(
    actor && actor.roles.some((r) => r === 'STAFF' || r === 'ADMIN') && actor.mfaEnabled,
  );
  const isAuthorized = Boolean(
    accessToken && actor && hasValidRole && (!requiresMfa || actor.mfaVerified),
  );
  const canReadAudit = actor?.permissions.includes('audit.read') ?? false;

  useEffect(() => {
    if (authLoading) return;
    if (isLoginRoute) {
      if (isAuthorized) {
        const rawNext =
          typeof window !== 'undefined'
            ? new URLSearchParams(window.location.search).get('next')
            : null;
        const allowed =
          mode === 'admin'
            ? ['/admin', '/admin/dashboard', '/admin/revenue', '/admin/finance', '/admin/qr']
            : ['/staff', '/staff/qr'];
        router.replace(resolveSafeRedirectPath(rawNext, allowed, baseHref));
      }
      return;
    }

    if (!accessToken || !actor || (hasValidRole && requiresMfa && !actor.mfaVerified)) {
      const fullPath =
        typeof window !== 'undefined' ? `${pathname}${window.location.search}` : pathname;
      router.replace(buildLoginUrl(loginPath, fullPath));
    }
  }, [
    accessToken,
    actor,
    authLoading,
    baseHref,
    hasValidRole,
    isAuthorized,
    isLoginRoute,
    loginPath,
    mode,
    pathname,
    requiresMfa,
    router,
  ]);

  const farmMatch = pathname.match(/^\/(admin|staff)\/farms\/([^/]+)$/);
  const activeFarmId = farmMatch?.[2];
  const financeNav = getFinanceNavVisibility(actor?.permissions);

  const groups: SidebarCategoryGroup[] =
    isLoginRoute
      ? [
          {
            id: 'ops-access',
            label: effectiveMode === 'admin' ? 'Admin Authentication' : 'Staff Authentication',
            defaultOpen: true,
            items: [
              {
                href: loginPath,
                label: t.opsPortal.signInCta,
                icon: <ShieldCheckIcon size={15} weight="duotone" />,
              },
            ],
          },
        ]
      : effectiveMode === 'admin'
        ? [
            {
              id: 'admin:visits-gate',
              label: 'Daily Visits & Gate',
              defaultOpen: true,
              items: [
                {
                  href: '/admin/dashboard',
                  label: 'Overview Dashboard',
                  icon: <ChartBarIcon size={15} weight="duotone" />,
                },
                {
                  href: '/admin/bookings',
                  label: 'Bookings',
                  icon: <CalendarCheckIcon size={15} weight="duotone" />,
                },
                {
                  href: '/admin/qr',
                  label: 'QR Check-In Scanner',
                  icon: <QrCodeIcon size={15} weight="duotone" />,
                },
                {
                  href: '/admin/reviews',
                  label: 'Guest Reviews',
                  icon: <StarIcon size={15} weight="duotone" />,
                },
              ],
            },
            {
              id: 'admin:farm-onboarding',
              label: 'Farm Onboarding',
              defaultOpen: true,
              items: [
                {
                  href: '/admin/verifications',
                  label: 'Farm Verifications',
                  icon: <ShieldCheckIcon size={15} weight="duotone" />,
                },
                {
                  href: '/admin/verifications/mappings',
                  label: 'District DDDP Mappings',
                  icon: <MapPinIcon size={15} weight="duotone" />,
                },
                {
                  href: '/admin',
                  label: t.opsPortal.actions.queueNav,
                  icon: <ClipboardTextIcon size={15} weight="duotone" />,
                },
                {
                  href: '/admin/revisions',
                  label: 'Farm Edit Requests',
                  icon: <NotePencilIcon size={15} weight="duotone" />,
                },
                ...(activeFarmId
                  ? [
                      {
                        href: `/admin/farms/${activeFarmId}`,
                        label: t.opsPortal.viewFarm,
                        icon: <EyeIcon size={15} weight="duotone" />,
                      },
                    ]
                  : []),
                {
                  href: '/admin/districts',
                  label: 'Districts & Rollout',
                  icon: <MapPinIcon size={15} weight="duotone" />,
                },
                {
                  href: '/admin/catalogues',
                  label: 'Categories & Amenities',
                  icon: <TagIcon size={15} weight="duotone" />,
                },
                {
                  href: '/admin/tickets',
                  label: 'Issues & Appeals',
                  icon: <WarningCircleIcon size={15} weight="duotone" />,
                },
              ],
            },
            {
              id: 'admin:people-partners',
              label: 'People & Partners',
              defaultOpen: false,
              items: [
                {
                  href: '/admin/users',
                  label: 'Users & Invites',
                  icon: <UsersIcon size={15} weight="duotone" />,
                },
                {
                  href: '/admin/staff',
                  label: 'Staff & Access',
                  icon: <UserGearIcon size={15} weight="duotone" />,
                },
                {
                  href: '/admin/dddp',
                  label: 'Field Coordinators (DDDP)',
                  icon: <UsersThreeIcon size={15} weight="duotone" />,
                },
                {
                  href: '/admin/partners',
                  label: 'Partner Network',
                  icon: <HandshakeIcon size={15} weight="duotone" />,
                },
              ],
            },
            {
              id: 'admin:monetization',
              label: 'Monetization',
              defaultOpen: true,
              items: [
                {
                  href: '/admin/monetization/tokens',
                  label: 'Token Management',
                  icon: <CoinsIcon size={15} weight="duotone" />,
                },
                {
                  href: '/admin/monetization/settings',
                  label: 'Promotion Settings',
                  icon: <SlidersHorizontalIcon size={15} weight="duotone" />,
                },
                {
                  href: '/admin/monetization/campaigns',
                  label: 'Campaigns & Reports',
                  icon: <MegaphoneIcon size={15} weight="duotone" />,
                },
              ],
            },
            ...(financeNav.showPlatformRevenue || financeNav.showFinanceOperations || financeNav.showSettingsAndRules
              ? [
                  {
                    id: 'admin:finance-settings',
                    label: 'Finance & Settings',
                    defaultOpen: true,
                    items: [
                      ...(financeNav.showPlatformRevenue
                        ? [
                            {
                              href: '/admin/revenue',
                              label: 'Platform Revenue',
                              icon: <TrendUpIcon size={15} weight="duotone" />,
                            },
                          ]
                        : []),
                      ...(financeNav.showFinanceOperations
                        ? [
                            {
                              href: '/admin/finance',
                              label: 'Finance Operations',
                              icon: <CurrencyInrIcon size={15} weight="duotone" />,
                            },
                          ]
                        : []),
                      ...(financeNav.showSettingsAndRules
                        ? [
                            {
                              href: '/admin/settings',
                              label: 'Settings & Rules',
                              icon: <SlidersHorizontalIcon size={15} weight="duotone" />,
                            },
                            {
                              href: '/admin/branding',
                              label: 'Site Branding & SEO',
                              icon: <TagIcon size={15} weight="duotone" />,
                            },
                          ]
                        : []),
                    ],
                  },
                ]
              : []),
            ...(canReadAudit
              ? [
                  {
                    id: 'admin:insights-audit',
                    label: 'Insights & Audit',
                    defaultOpen: false,
                    items: [
                      {
                        href: '/admin/analytics',
                        label: 'Analytics',
                        icon: <ChartBarIcon size={15} weight="duotone" />,
                      },
                      {
                        href: '/admin/reports',
                        label: 'Reports',
                        icon: <FileTextIcon size={15} weight="duotone" />,
                      },
                      {
                        href: '/admin/audit',
                        label: 'Audit Log',
                        icon: <ShieldCheckIcon size={15} weight="duotone" />,
                      },
                      {
                        href: '/admin/health',
                        label: 'System Health',
                        icon: <HeartbeatIcon size={15} weight="duotone" />,
                      },
                    ],
                  },
                ]
              : []),
          ]
        : [
            {
              id: 'daily-work',
              label: 'Daily Operations',
              defaultOpen: true,
              items: [
                {
                  href: '/staff',
                  label: t.opsPortal.actions.queueNav,
                  icon: <ClipboardTextIcon size={15} weight="duotone" />,
                },
                {
                  href: '/staff/tickets',
                  label: 'Issues & Appeals',
                  icon: <WarningCircleIcon size={15} weight="duotone" />,
                },
                ...(activeFarmId
                  ? [
                      {
                        href: `/staff/farms/${activeFarmId}`,
                        label: t.opsPortal.viewFarm,
                        icon: <EyeIcon size={15} weight="duotone" />,
                      },
                    ]
                  : []),
              ],
            },
            {
              id: 'district-support',
              label: 'District Support',
              defaultOpen: true,
              items: [
                {
                  href: '/staff/districts',
                  label: 'Districts',
                  icon: <MapPinIcon size={15} weight="duotone" />,
                },
                {
                  href: '/staff/dddp',
                  label: 'Field Coordinators',
                  icon: <UsersThreeIcon size={15} weight="duotone" />,
                },
                {
                  href: '/staff/bookings',
                  label: 'Bookings Lookup',
                  icon: <CalendarCheckIcon size={15} weight="duotone" />,
                },
                {
                  href: '/staff/qr',
                  label: 'QR Check-In Scanner',
                  icon: <QrCodeIcon size={15} weight="duotone" />,
                },
              ],
            },
          ];

  if (!isLoginRoute) {
    if (authLoading || !accessToken || !actor || (hasValidRole && requiresMfa && !actor.mfaVerified)) {
      return (
        <div className="flex min-h-screen items-center justify-center bg-kumo-elevated p-6">
          <ConsoleLoading
            label={authLoading ? t.common.loading : 'Redirecting to sign in...'}
          />
        </div>
      );
    }

    if (!hasValidRole) {
      return (
        <div className="min-h-screen bg-kumo-elevated px-6">
          <PortalAccessDenied
            title="Access Denied"
            description={
              mode === 'admin'
                ? 'This console is restricted to Admin accounts.'
                : 'This console requires Staff, Admin, or authorized gate-check-in roles.'
            }
            signedInAs={actor.email ?? actor.phone}
            onSwitchAccount={async () => {
              await logout();
              router.replace(buildLoginUrl(loginPath, pathname));
            }}
          />
        </div>
      );
    }
  }

  return (
    <ConsoleSidebarLayout
      locale={locale}
      onLocaleChange={setLocale}
      brandTitle={eyebrow}
      brandHref={baseHref}
      brandIcon={<ShieldCheckIcon size={16} weight="duotone" />}
      eyebrow={eyebrow}
      groups={groups}
      actorLabel={!isLoginRoute ? (actor?.email ?? null) : null}
      actorBadgeVariant={actor?.mfaVerified ? 'green' : 'orange'}
      showLogout={!isLoginRoute && Boolean(accessToken)}
      onLogout={async () => {
        await logout();
        router.replace(loginPath);
      }}
    >
      {children({
        locale,
        onLocaleChange: setLocale,
        accessToken,
        actor:
          actor && !actor.mfaEnabled
            ? { ...actor, mfaVerified: true }
            : actor,
        authLoading,
        refreshAuth,
      })}
    </ConsoleSidebarLayout>
  );
}
