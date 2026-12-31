'use client';

import {
  BuildingsIcon,
  ClipboardTextIcon,
  KeyIcon,
  MapPinIcon,
  ShieldCheckIcon,
  UsersThreeIcon,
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
import { ConsoleSidebarLayout, SidebarCategoryGroup } from './ConsoleSidebarLayout';
import { ConsoleLoading, PortalAccessDenied } from './KumoConsolePrimitives';

export type DddpActor = PortalActorSummary;

export function DddpShell({
  children,
}: {
  children: (ctx: {
    locale: SupportedLocale;
    accessToken: string | null;
    actor: DddpActor | null;
    authLoading: boolean;
    refreshAuth: () => void;
  }) => ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const { locale, setLocale, accessToken, actor, authLoading, refreshAuth, logout } =
    usePortalSession();
  const t = getTranslations(locale);

  const isPublicAuthRoute =
    pathname === '/dddp/login' || pathname === '/dddp/forgot-password';
  const hasDddpRole = Boolean(actor?.roles.includes('DDDP'));

  useEffect(() => {
    if (authLoading) return;
    if (isPublicAuthRoute) {
      if (pathname === '/dddp/login' && accessToken && hasDddpRole) {
        const rawNext =
          typeof window !== 'undefined'
            ? new URLSearchParams(window.location.search).get('next')
            : null;
        router.replace(resolveSafeRedirectPath(rawNext, ['/dddp'], '/dddp'));
      }
      return;
    }

    if (!accessToken || !actor) {
      const fullPath =
        typeof window !== 'undefined' ? `${pathname}${window.location.search}` : pathname;
      router.replace(buildLoginUrl('/dddp/login', fullPath));
    }
  }, [accessToken, actor, authLoading, hasDddpRole, isPublicAuthRoute, pathname, router]);

  const farmMatch = pathname.match(/^\/dddp\/farms\/([^/]+)$/);
  const activeFarmId = farmMatch?.[1];

  const groups: SidebarCategoryGroup[] = isPublicAuthRoute
    ? [
        {
          id: 'dddp-access',
          label: 'Field Partner Access',
          defaultOpen: true,
          items: [
            {
              href: '/dddp/login',
              label: 'DDDP Sign In',
              icon: <KeyIcon size={15} weight="duotone" />,
            },
            {
              href: '/dddp/forgot-password',
              label: t.web.landing.forgotPasswordCta,
              icon: <KeyIcon size={15} weight="duotone" />,
            },
          ],
        },
      ]
    : [
        {
          id: 'farm-management',
          label: 'Farm Management',
          defaultOpen: true,
          items: [
            {
              href: '/dddp/verifications',
              label: 'District Farms',
              icon: <MapPinIcon size={15} weight="duotone" />,
            },
            {
              href: '/dddp/verifications?status=PENDING_DDDP_VERIFICATION',
              label: 'Pending Verification',
              icon: <ClipboardTextIcon size={15} weight="duotone" />,
            },
            {
              href: '/dddp/verifications?status=INSPECTION_SCHEDULED',
              label: 'Inspection Scheduled',
              icon: <ClipboardTextIcon size={15} weight="duotone" />,
            },
            {
              href: '/dddp/verifications?status=INSPECTION_IN_PROGRESS',
              label: 'Inspection In Progress',
              icon: <ClipboardTextIcon size={15} weight="duotone" />,
            },
            {
              href: '/dddp/verifications?status=DDDP_APPROVED_PENDING_ADMIN',
              label: 'DDDP Approved',
              icon: <ShieldCheckIcon size={15} weight="duotone" />,
            },
            {
              href: '/dddp/verifications?status=DDDP_REJECTED',
              label: 'DDDP Rejected',
              icon: <ClipboardTextIcon size={15} weight="duotone" />,
            },
            {
              href: '/dddp/verifications?status=PENDING_REINSPECTION',
              label: 'Reinspection Required',
              icon: <ClipboardTextIcon size={15} weight="duotone" />,
            },
          ],
        },
        {
          id: 'field-support',
          label: 'Field Support',
          defaultOpen: true,
          items: [
            {
              href: '/dddp',
              label: 'Assigned Farms',
              icon: <UsersThreeIcon size={15} weight="duotone" />,
            },
            {
              href: '/dddp/requests',
              label: 'Requests & History',
              icon: <ClipboardTextIcon size={15} weight="duotone" />,
            },
          ],
        },
        {
          id: 'district-network',
          label: 'District Network',
          defaultOpen: true,
          items: [
            {
              href: '/dddp/directory',
              label: 'Profile & Directory',
              icon: <MapPinIcon size={15} weight="duotone" />,
            },
            {
              href: '/dddp/feedback',
              label: 'Feedback & Issues',
              icon: <ShieldCheckIcon size={15} weight="duotone" />,
            },
          ],
        },
        ...(activeFarmId
          ? [
              {
                id: 'active-assignment',
                label: 'Active Farm Support',
                defaultOpen: true,
                items: [
                  {
                    href: `/dddp/farms/${activeFarmId}`,
                    label: 'Readiness & Field Notes',
                    icon: <BuildingsIcon size={15} weight="duotone" />,
                  },
                ],
              },
            ]
          : []),
      ];

  if (!isPublicAuthRoute) {
    if (authLoading || !accessToken || !actor) {
      return (
        <div className="flex min-h-screen items-center justify-center bg-kumo-elevated p-6">
          <ConsoleLoading
            label={authLoading ? t.common.loading : 'Redirecting to sign in...'}
          />
        </div>
      );
    }

    if (!hasDddpRole) {
      return (
        <div className="min-h-screen bg-kumo-elevated px-6">
          <PortalAccessDenied
            title="DDDP Role Required"
            description="This workspace is restricted to active District Digital Development Partner accounts."
            signedInAs={actor.email ?? actor.phone}
            onSwitchAccount={async () => {
              await logout();
              router.replace(buildLoginUrl('/dddp/login', pathname));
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
      brandTitle={t.portal.routes.dddp}
      brandHref="/dddp"
      brandIcon={<UsersThreeIcon size={16} weight="duotone" />}
      eyebrow="District Digital Development Partner"
      groups={groups}
      actorLabel={!isPublicAuthRoute ? (actor?.email ?? actor?.phone ?? null) : null}
      actorBadgeVariant="green"
      showLogout={!isPublicAuthRoute && Boolean(accessToken)}
      onLogout={async () => {
        await logout();
        router.replace('/dddp/login');
      }}
    >
      {children({
        locale,
        accessToken,
        actor,
        authLoading,
        refreshAuth,
      })}
    </ConsoleSidebarLayout>
  );
}
