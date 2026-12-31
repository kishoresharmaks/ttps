'use client';

import {
  CalendarCheckIcon,
  ChartBarIcon,
  ClockIcon,
  CoinsIcon,
  EyeIcon,
  ImagesIcon,
  KeyIcon,
  LockKeyIcon,
  MegaphoneIcon,
  PencilSimpleIcon,
  PlusCircleIcon,
  QrCodeIcon,
  SparkleIcon,
  TicketIcon,
  TractorIcon,
  UserCircleIcon,
  UserPlusIcon,
  UsersThreeIcon,
  WarningCircleIcon,
  CurrencyInrIcon,
} from '@phosphor-icons/react';
import { SupportedLocale, getTranslations } from '@ttps/shared';
import { usePathname, useRouter } from 'next/navigation';
import type { ReactNode } from 'react';
import { useEffect } from 'react';
import { PortalActorSummary, buildLoginUrl, resolveSafeRedirectPath } from '../lib/portal-api';
import { usePortalSession } from '../lib/use-portal-session';
import { ConsoleSidebarLayout, SidebarCategoryGroup } from './ConsoleSidebarLayout';
import { PortalMotionProvider } from './FarmerMotion';
import { ConsoleLoading, PortalAccessDenied } from './KumoConsolePrimitives';

const ALLOWED_FARMER_REDIRECTS = [
  '/farmer/finance/revenue',
  '/farmer/tokens',
  '/farmer/promotions',
  '/farmer/promotions/new',
  '/farmer',
  '/farmer/events',
  '/farmer/analytics',
  '/farmer/bookings',
  '/farmer/slots',
  '/farmer/qr',
  '/farmer/check-in',
  '/farmer/profile',
  '/farmer/security',
  '/farmer/support',
  '/farmer/farms/new',
];

interface FarmerShellProps {
  children: (ctx: {
    locale: SupportedLocale;
    onLocaleChange: (next: SupportedLocale) => void;
    accessToken: string | null;
    actor: PortalActorSummary | null;
    refreshAuth: () => void;
  }) => ReactNode;
}

export function FarmerShell({ children }: FarmerShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const { locale, setLocale, accessToken, actor, authLoading, refreshAuth, logout } =
    usePortalSession();
  const t = getTranslations(locale);

  const isAuthPage =
    pathname === '/farmer/login' ||
    pathname === '/farmer/register' ||
    pathname === '/farmer/forgot-password';
  const hasFarmerRole = Boolean(actor?.roles.includes('FARMER'));

  useEffect(() => {
    if (authLoading) return;
    if (isAuthPage) {
      if (accessToken && hasFarmerRole && pathname !== '/farmer/forgot-password') {
        const rawNext =
          typeof window !== 'undefined'
            ? new URLSearchParams(window.location.search).get('next')
            : null;
        router.replace(
          resolveSafeRedirectPath(rawNext, ALLOWED_FARMER_REDIRECTS, '/farmer')
        );
      }
      return;
    }

    if (!accessToken || !actor) {
      const fullPath =
        typeof window !== 'undefined' ? `${pathname}${window.location.search}` : pathname;
      router.replace(buildLoginUrl('/farmer/login', fullPath));
    }
  }, [accessToken, actor, authLoading, hasFarmerRole, isAuthPage, pathname, router]);

  const farmMatch = pathname.match(/^\/farmer\/farms\/([^/]+)/);
  const activeFarmId = farmMatch?.[1] && farmMatch[1] !== 'new' ? farmMatch[1] : null;

  const groups: SidebarCategoryGroup[] =
    isAuthPage
      ? [
          {
            id: 'farmer-access',
            label: 'Farmer Account Access',
            defaultOpen: true,
            items: [
              {
                href: '/farmer/login',
                label: t.farmerPortal.goToLogin,
                icon: <KeyIcon size={15} weight="duotone" />,
              },
              {
                href: '/farmer/register',
                label: t.farmerPortal.goToRegister,
                icon: <UserPlusIcon size={15} weight="duotone" />,
              },
              {
                href: '/farmer/forgot-password',
                label: t.web.landing.forgotPasswordTitle,
                icon: <KeyIcon size={15} weight="duotone" />,
              },
            ],
          },
        ]
      : [
          {
            id: 'farmer:farms',
            label: 'My Farms',
            defaultOpen: true,
            items: [
              {
                href: '/farmer',
                label: 'Overview',
                icon: <TractorIcon size={15} weight="duotone" />,
              },
              {
                href: '/farmer/notifications',
                label: 'Visitor Notifications',
                icon: <SparkleIcon size={15} weight="duotone" />,
              },
              {
                href: '/farmer/analytics',
                label: 'Visitor Insights',
                icon: <ChartBarIcon size={15} weight="duotone" />,
              },
              {
                href: '/farmer/farms/new',
                label: t.farmerPortal.farms.addFarmButton,
                icon: <PlusCircleIcon size={15} weight="duotone" />,
              },
            ],
          },
          {
            id: 'farmer:visits',
            label: 'Bookings & Gate Desk',
            defaultOpen: true,
            items: [
              {
                href: '/farmer/bookings',
                label: 'All Bookings',
                icon: <CalendarCheckIcon size={15} weight="duotone" />,
              },
              {
                href: '/farmer/slots',
                label: 'Packages & Slots',
                icon: <ClockIcon size={15} weight="duotone" />,
              },
              {
                href: '/farmer/events',
                label: 'Farm Events',
                icon: <SparkleIcon size={15} weight="duotone" />,
              },
              {
                href: '/farmer/groups',
                label: 'Group Requests',
                icon: <UsersThreeIcon size={15} weight="duotone" />,
              },
              {
                href: '/farmer/qr',
                label: 'QR Check-In Scanner',
                icon: <QrCodeIcon size={15} weight="duotone" />,
              },
            ],
          },
          ...(activeFarmId
            ? [
                {
                  id: 'farmer:active-farm',
                  label: 'Selected Farm Setup',
                  defaultOpen: true,
                  items: [
                    {
                      href: `/farmer/farms/${activeFarmId}`,
                      label: 'Details & Location',
                      icon: <PencilSimpleIcon size={15} weight="duotone" />,
                    },
                    {
                      href: `/farmer/farms/${activeFarmId}/offerings`,
                      label: 'Activities & Food',
                      icon: <SparkleIcon size={15} weight="duotone" />,
                    },
                    {
                      href: `/farmer/farms/${activeFarmId}/photos`,
                      label: 'Photos & Media',
                      icon: <ImagesIcon size={15} weight="duotone" />,
                    },
                    {
                      href: `/farmer/farms/${activeFarmId}/verification`,
                      label: 'Verification Status',
                      icon: <ClockIcon size={15} weight="duotone" />,
                    },
                    {
                      href: `/farmer/farms/${activeFarmId}/reviews`,
                      label: 'Reviews & Ratings',
                      icon: <SparkleIcon size={15} weight="duotone" />,
                    },
                    {
                      href: `/farmer/farms/${activeFarmId}/support`,
                      label: 'Coordinator & History',
                      icon: <UsersThreeIcon size={15} weight="duotone" />,
                    },
                    {
                      href: `/farmer/farms/${activeFarmId}/slots`,
                      label: 'Packages & Slots',
                      icon: <ClockIcon size={15} weight="duotone" />,
                    },
                    {
                      href: `/farmer/farms/${activeFarmId}/bookings`,
                      label: 'Farm Bookings',
                      icon: <TicketIcon size={15} weight="duotone" />,
                    },
                    {
                      href: `/farmer/farms/${activeFarmId}/preview`,
                      label: t.farmerPortal.ui.previewCta,
                      icon: <EyeIcon size={15} weight="duotone" />,
                    },
                  ],
                },
              ]
            : []),
          {
            id: 'farmer:growth',
            label: 'My Growth',
            defaultOpen: true,
            items: [
              {
                href: '/farmer/tokens',
                label: 'Token Wallet',
                icon: <CoinsIcon size={15} weight="duotone" />,
              },
              {
                href: '/farmer/promotions',
                label: 'Farm Promotions',
                icon: <MegaphoneIcon size={15} weight="duotone" />,
              },
              {
                href: '/farmer/promotions/new',
                label: 'Create Campaign',
                icon: <PlusCircleIcon size={15} weight="duotone" />,
              },
            ],
          },
          {
            id: 'farmer:finance',
            label: 'Finance',
            defaultOpen: true,
            items: [
              {
                href: '/farmer/finance/revenue',
                label: 'Revenue & Payouts',
                icon: <CurrencyInrIcon size={15} weight="duotone" />,
              },
            ],
          },
          {
            id: 'farmer:account',
            label: 'Account & Support',
            defaultOpen: true,
            items: [
              {
                href: '/farmer/profile',
                label: t.farmerPortal.goToProfile,
                icon: <UserCircleIcon size={15} weight="duotone" />,
              },
              {
                href: '/farmer/security',
                label: 'Password & Security',
                icon: <LockKeyIcon size={15} weight="duotone" />,
              },
              {
                href: '/farmer/support',
                label: 'Appeals & Help Desk',
                icon: <WarningCircleIcon size={15} weight="duotone" />,
              },
            ],
          },
        ];

  if (!isAuthPage) {
    if (authLoading || !accessToken || !actor) {
      return (
        <div className="flex min-h-screen items-center justify-center bg-kumo-elevated p-6">
          <ConsoleLoading
            label={authLoading ? t.common.loading : 'Redirecting to sign in...'}
          />
        </div>
      );
    }

    if (!hasFarmerRole) {
      return (
        <div className="min-h-screen bg-kumo-elevated px-6">
          <PortalAccessDenied
            title="Farmer Access Required"
            description="Your signed-in account does not have the Farmer role required for this workspace."
            signedInAs={actor.email ?? actor.phone}
            onSwitchAccount={async () => {
              await logout();
              router.replace(buildLoginUrl('/farmer/login', pathname));
            }}
          />
        </div>
      );
    }
  }

  return (
    <PortalMotionProvider>
      <ConsoleSidebarLayout
        locale={locale}
        onLocaleChange={setLocale}
        brandTitle={t.portal.routes.farmer}
        brandHref="/farmer"
        brandIcon={<TractorIcon size={16} weight="duotone" />}
        eyebrow={t.farmerPortal.ui.workspaceEyebrow}
        groups={groups}
        actorLabel={!isAuthPage ? (actor?.email ?? actor?.phone ?? null) : null}
        showLogout={!isAuthPage && Boolean(accessToken)}
        onLogout={async () => {
          await logout();
          router.replace('/farmer/login');
        }}
      >
        {children({ locale, onLocaleChange: setLocale, accessToken, actor, refreshAuth })}
      </ConsoleSidebarLayout>
    </PortalMotionProvider>
  );
}
