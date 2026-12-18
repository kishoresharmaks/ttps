'use client';

import { Badge, Button, LayerCard, Surface } from '@cloudflare/kumo';
import {
  ArrowRightIcon,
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
  PORTAL_ROUTE_PREFIXES,
  SUPPORTED_LOCALES,
  getTranslations,
} from '@ttps/shared';
import Link from 'next/link';
import { usePortalSession } from '../lib/use-portal-session';

type PortalKey = keyof typeof PORTAL_ROUTE_PREFIXES;

const PORTAL_META: Record<
  PortalKey,
  { kind: 'Management Console' | 'Partner Console' | 'Farmer Workspace'; Icon: typeof ShieldCheckIcon }
> = {
  farmer: { kind: 'Farmer Workspace', Icon: TractorIcon },
  dddp: { kind: 'Management Console', Icon: UsersThreeIcon },
  franchise: { kind: 'Partner Console', Icon: BuildingsIcon },
  partner: { kind: 'Partner Console', Icon: HandshakeIcon },
  staff: { kind: 'Management Console', Icon: UserGearIcon },
  admin: { kind: 'Management Console', Icon: ShieldCheckIcon },
};

export function PortalWorkspace() {
  const { locale, setLocale, actor, logout } = usePortalSession();
  const t = getTranslations(locale);
  const portals = Object.entries(PORTAL_ROUTE_PREFIXES) as Array<[PortalKey, string]>;

  return (
    <div lang={locale} className="min-h-screen bg-kumo-elevated text-kumo-default">
      <main className="mx-auto flex min-h-screen max-w-5xl flex-col justify-center px-6 py-12 space-y-6">
        <Surface className="rounded-xl border border-kumo-fill bg-kumo-base p-6 sm:p-8">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-kumo-subtle">
              <ShieldCheckIcon size={16} weight="duotone" className="text-emerald-700" />
              <span>{t.portal.eyebrow}</span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {actor && (
                <div className="flex items-center gap-1.5">
                  <Badge variant="green">
                    {actor.email ?? actor.phone ?? 'Active Session'}
                  </Badge>
                  <Button
                    size="xs"
                    variant="outline"
                    icon={<SignOutIcon size={13} />}
                    onClick={() => void logout()}
                  >
                    {t.common.logout}
                  </Button>
                </div>
              )}
              <div className="flex items-center gap-1.5">
                <TranslateIcon size={15} className="text-kumo-subtle" />
                {SUPPORTED_LOCALES.map((loc) => (
                  <Button
                    key={loc}
                    size="xs"
                    variant={loc === locale ? 'primary' : 'secondary'}
                    onClick={() => setLocale(loc)}
                  >
                    {t.common.languages[loc]}
                  </Button>
                ))}
              </div>
            </div>
          </div>

          <h1 className="mt-4 text-2xl font-semibold tracking-tight text-kumo-strong sm:text-3xl">
            {t.portal.title}
          </h1>
          <p className="mt-2 max-w-2xl text-sm text-kumo-subtle sm:text-base">
            {t.portal.subtitle}
          </p>
        </Surface>

        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {portals.map(([name, route]) => {
            const meta = PORTAL_META[name];
            const Icon = meta.Icon;
            return (
              <li key={name}>
                <Link href={route} className="group block h-full">
                  <LayerCard className="h-full transition hover:ring-emerald-700/40">
                    <LayerCard.Secondary className="flex items-center justify-between">
                      <span className="inline-flex items-center gap-2 text-xs font-medium text-kumo-subtle">
                        <Icon size={16} weight="duotone" className="text-emerald-700" />
                        <span>{meta.kind}</span>
                      </span>
                      <Badge variant={name === 'admin' ? 'blue' : name === 'farmer' ? 'green' : 'neutral'}>
                        {route}
                      </Badge>
                    </LayerCard.Secondary>
                    <LayerCard.Primary className="flex items-center justify-between gap-3">
                      <span className="text-base font-semibold text-kumo-strong group-hover:text-emerald-800">
                        {t.portal.routes[name]}
                      </span>
                      <ArrowRightIcon
                        size={16}
                        className="text-kumo-subtle transition-transform group-hover:translate-x-0.5 group-hover:text-emerald-700"
                      />
                    </LayerCard.Primary>
                  </LayerCard>
                </Link>
              </li>
            );
          })}
        </ul>
      </main>
    </div>
  );
}
