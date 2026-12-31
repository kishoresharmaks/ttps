'use client';

import { Badge, Button } from '@cloudflare/kumo';
import {
  CaretDownIcon,
  CaretRightIcon,
  HouseIcon,
  ListIcon,
  SidebarSimpleIcon,
  SignOutIcon,
  XIcon,
} from '@phosphor-icons/react';
import { SUPPORTED_LOCALES, SupportedLocale, getTranslations } from '@ttps/shared';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';
import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from 'react';

import { PortalNotificationBell } from './PortalNotificationBell';

export interface SidebarNavItem {
  href: string;
  label: string;
  icon: ReactNode;
  badge?: string;
}

export interface SidebarCategoryGroup {
  id: string;
  label: string;
  defaultOpen?: boolean;
  items: SidebarNavItem[];
}

interface ConsoleSidebarLayoutProps {
  locale: SupportedLocale;
  onLocaleChange: (next: SupportedLocale) => void;
  brandTitle: string;
  brandHref: string;
  brandIcon: ReactNode;
  eyebrow?: string;
  groups: SidebarCategoryGroup[];
  actorLabel?: string | null;
  actorBadgeVariant?: 'green' | 'orange' | 'neutral';
  showLogout?: boolean;
  onLogout?: () => void;
  children: ReactNode;
}

const SIDEBAR_STORAGE_KEY = 'ttps.portal.sidebarCollapsed';
const SIDEBAR_GROUPS_STORAGE_KEY = 'ttps.portal.sidebarGroups';
const SIDEBAR_EVENT = 'ttps-portal-sidebar';
const SIDEBAR_GROUPS_EVENT = 'ttps-portal-sidebar-groups';

function readCollapsedSnapshot(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.localStorage.getItem(SIDEBAR_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

function getServerCollapsedSnapshot(): boolean {
  return false;
}

function subscribeCollapsed(listener: () => void): () => void {
  if (typeof window === 'undefined') return () => {};
  window.addEventListener(SIDEBAR_EVENT, listener);
  window.addEventListener('storage', listener);
  return () => {
    window.removeEventListener(SIDEBAR_EVENT, listener);
    window.removeEventListener('storage', listener);
  };
}

function readGroupsSnapshotRaw(): string {
  if (typeof window === 'undefined') return '{}';
  try {
    return window.localStorage.getItem(SIDEBAR_GROUPS_STORAGE_KEY) ?? '{}';
  } catch {
    return '{}';
  }
}

function getServerGroupsSnapshotRaw(): string {
  return '{}';
}

function subscribeGroups(listener: () => void): () => void {
  if (typeof window === 'undefined') return () => {};
  window.addEventListener(SIDEBAR_GROUPS_EVENT, listener);
  window.addEventListener('storage', listener);
  return () => {
    window.removeEventListener(SIDEBAR_GROUPS_EVENT, listener);
    window.removeEventListener('storage', listener);
  };
}

export function ConsoleSidebarLayout({
  locale,
  onLocaleChange,
  brandTitle,
  brandHref,
  brandIcon,
  eyebrow,
  groups,
  actorLabel,
  actorBadgeVariant = 'green',
  showLogout = false,
  onLogout,
  children,
}: ConsoleSidebarLayoutProps) {
  const pathname = usePathname();
  const t = getTranslations(locale);

  const collapsed = useSyncExternalStore(
    subscribeCollapsed,
    readCollapsedSnapshot,
    getServerCollapsedSnapshot,
  );
  const storedGroupsRaw = useSyncExternalStore(
    subscribeGroups,
    readGroupsSnapshotRaw,
    getServerGroupsSnapshotRaw,
  );

  const storedGroupPrefs = useMemo<Record<string, boolean>>(() => {
    try {
      const parsed = JSON.parse(storedGroupsRaw) as unknown;
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
        ? (parsed as Record<string, boolean>)
        : {};
    } catch {
      return {};
    }
  }, [storedGroupsRaw]);

  const [mobileOpen, setMobileOpen] = useState(false);
  const [sessionGroupOverrides, setSessionGroupOverrides] = useState<Record<string, boolean>>({});

  const toggleCollapsed = useCallback(() => {
    const next = !readCollapsedSnapshot();
    try {
      window.localStorage.setItem(SIDEBAR_STORAGE_KEY, next ? '1' : '0');
      window.dispatchEvent(new Event(SIDEBAR_EVENT));
    } catch {
      // ignore storage errors
    }
  }, []);

  useEffect(() => {
    if (!mobileOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMobileOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [mobileOpen]);

  const activeGroupIds = useMemo(() => {
    const set = new Set<string>();
    for (const g of groups) {
      if (g.items.some((item) => pathname === item.href)) {
        set.add(g.id);
      }
    }
    return set;
  }, [groups, pathname]);

  function isGroupOpen(group: SidebarCategoryGroup): boolean {
    if (group.id in sessionGroupOverrides) {
      return Boolean(sessionGroupOverrides[group.id]);
    }
    if (activeGroupIds.has(group.id)) return true;
    if (group.id in storedGroupPrefs) {
      return Boolean(storedGroupPrefs[group.id]);
    }
    return group.defaultOpen ?? true;
  }

  function toggleGroup(group: SidebarCategoryGroup) {
    const nextOpen = !isGroupOpen(group);
    setSessionGroupOverrides((prev) => ({
      ...prev,
      [group.id]: nextOpen,
    }));
    try {
      const nextStored = { ...storedGroupPrefs, [group.id]: nextOpen };
      window.localStorage.setItem(SIDEBAR_GROUPS_STORAGE_KEY, JSON.stringify(nextStored));
      window.dispatchEvent(new Event(SIDEBAR_GROUPS_EVENT));
    } catch {
      // ignore storage errors
    }
  }

  function renderSidebarBody(isMobileDrawer: boolean) {
    const iconOnly = !isMobileDrawer && collapsed;

    return (
      <div className="flex h-full flex-col bg-kumo-base">
        {/* Sidebar Brand & Collapse Row */}
        <div
          className={`flex h-14 shrink-0 items-center border-b border-kumo-fill px-3 ${
            iconOnly ? 'justify-center' : 'justify-between gap-2'
          }`}
        >
          {!iconOnly && (
            <Link
              href={brandHref}
              onClick={() => setMobileOpen(false)}
              className="flex min-w-0 items-center gap-2 rounded-lg px-1.5 py-1 hover:bg-kumo-elevated"
            >
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-kumo-fill bg-kumo-elevated text-emerald-700">
                {brandIcon}
              </span>
              <span className="truncate text-xs font-semibold text-kumo-strong">
                {brandTitle}
              </span>
            </Link>
          )}

          {iconOnly && (
            <Link
              href={brandHref}
              title={brandTitle}
              className="flex h-8 w-8 items-center justify-center rounded-md border border-kumo-fill bg-kumo-elevated text-emerald-700"
            >
              {brandIcon}
            </Link>
          )}

          {isMobileDrawer ? (
            <button
              type="button"
              onClick={() => setMobileOpen(false)}
              aria-label="Close sidebar"
              className="flex h-8 w-8 items-center justify-center rounded-lg border border-kumo-fill text-kumo-subtle hover:bg-kumo-elevated hover:text-kumo-strong"
            >
              <XIcon size={16} />
            </button>
          ) : (
            !iconOnly && (
              <button
                type="button"
                onClick={toggleCollapsed}
                aria-label="Collapse sidebar"
                title="Collapse sidebar"
                className="hidden h-7 w-7 shrink-0 items-center justify-center rounded-md text-kumo-subtle transition hover:bg-kumo-elevated hover:text-kumo-strong lg:inline-flex"
              >
                <SidebarSimpleIcon size={16} />
              </button>
            )
          )}
        </div>

        {/* Categorized Navigation Groups */}
        <nav
          aria-label="Workspace navigation"
          className="flex-1 space-y-2.5 overflow-y-auto px-2.5 py-3"
        >
          {groups.map((group, groupIndex) => {
            const open = isGroupOpen(group);
            return (
              <div
                key={group.id}
                className={`space-y-1 ${
                  groupIndex > 0 ? 'border-t border-kumo-fill/70 pt-2.5' : ''
                }`}
              >
                {!iconOnly ? (
                  <button
                    type="button"
                    onClick={() => toggleGroup(group)}
                    aria-expanded={open}
                    className="flex w-full items-center justify-between gap-2 rounded-md px-2 py-1 text-[11px] font-semibold tracking-wider text-kumo-subtle uppercase transition hover:bg-kumo-elevated hover:text-kumo-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600/40"
                  >
                    <span className="truncate">{group.label}</span>
                    {open ? (
                      <CaretDownIcon size={12} className="shrink-0 opacity-75" />
                    ) : (
                      <CaretRightIcon size={12} className="shrink-0 opacity-75" />
                    )}
                  </button>
                ) : (
                  groupIndex > 0 && (
                    <div className="mx-auto my-1.5 h-px w-6 bg-kumo-fill" aria-hidden="true" />
                  )
                )}

                {(open || iconOnly) && (
                  <ul className="space-y-0.5">
                    {group.items.map((item) => {
                      const active = pathname === item.href;
                      return (
                        <li key={`${group.id}:${item.href}`}>
                          <Link
                            href={item.href}
                            onClick={() => setMobileOpen(false)}
                            title={iconOnly ? item.label : undefined}
                            aria-current={active ? 'page' : undefined}
                            className={`relative flex items-center rounded-lg px-2.5 py-2 text-xs font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600/40 ${
                              iconOnly ? 'justify-center' : 'justify-between gap-2'
                            } ${
                              active
                                ? 'bg-emerald-700/12 font-semibold text-emerald-800 before:absolute before:top-1.5 before:bottom-1.5 before:left-0 before:w-[3px] before:rounded-r-full before:bg-emerald-700'
                                : 'text-kumo-default hover:bg-kumo-elevated hover:text-kumo-strong'
                            }`}
                          >
                            <span className="flex min-w-0 items-center gap-2.5">
                              <span
                                className={`shrink-0 ${
                                  active ? 'text-emerald-700' : 'text-kumo-subtle'
                                }`}
                              >
                                {item.icon}
                              </span>
                              {!iconOnly && <span className="truncate">{item.label}</span>}
                            </span>
                            {!iconOnly && item.badge && (
                              <span className="rounded bg-kumo-elevated px-1.5 py-0.5 text-[10px] font-semibold text-kumo-subtle">
                                {item.badge}
                              </span>
                            )}
                          </Link>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            );
          })}
        </nav>

        {/* Bottom Portal Home & Sign Out Footer */}
        <div className="shrink-0 space-y-2 border-t border-kumo-fill p-2.5">
          {!iconOnly && actorLabel && (
            <div className="rounded-lg border border-kumo-fill bg-kumo-elevated px-2.5 py-2">
              <p className="truncate text-[11px] font-medium text-kumo-strong">{actorLabel}</p>
            </div>
          )}

          <Link
            href="/"
            onClick={() => setMobileOpen(false)}
            title={iconOnly ? t.common.backHome : undefined}
            className={`flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs font-medium text-kumo-subtle transition hover:bg-kumo-elevated hover:text-kumo-strong ${
              iconOnly ? 'justify-center' : ''
            }`}
          >
            <HouseIcon size={15} className="shrink-0" />
            {!iconOnly && <span className="truncate">{t.common.backHome}</span>}
          </Link>

          {showLogout && onLogout && (
            <button
              type="button"
              onClick={() => {
                setMobileOpen(false);
                onLogout();
              }}
              title={iconOnly ? t.common.logout : undefined}
              className={`flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs font-medium text-red-700 transition hover:bg-red-50 ${
                iconOnly ? 'justify-center' : ''
              }`}
            >
              <SignOutIcon size={15} className="shrink-0" />
              {!iconOnly && <span className="truncate">{t.common.logout}</span>}
            </button>
          )}
        </div>
      </div>
    );
  }

  return (
    <div lang={locale} className="flex min-h-screen bg-kumo-elevated text-kumo-default">
      {/* Desktop Vertical Collapsible Sidebar */}
      <aside
        aria-label="Sidebar"
        className={`hidden shrink-0 border-r border-kumo-fill bg-kumo-base transition-[width] duration-200 lg:sticky lg:top-0 lg:block lg:h-screen ${
          collapsed ? 'lg:w-[68px]' : 'lg:w-64'
        }`}
      >
        {renderSidebarBody(false)}
      </aside>

      {/* Mobile Slide-Over Sidebar Drawer */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-50 flex lg:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Sidebar navigation drawer"
        >
          <div
            className="fixed inset-0 bg-black/45 backdrop-blur-[1px]"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="relative z-10 h-full w-72 max-w-[85vw] border-r border-kumo-fill bg-kumo-base shadow-xl">
            {renderSidebarBody(true)}
          </aside>
        </div>
      )}

      {/* Main Content Area + Top Utility Header */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-14 shrink-0 items-center justify-between gap-3 border-b border-kumo-fill bg-kumo-base/95 px-4 backdrop-blur-md sm:px-6">
          <div className="flex min-w-0 items-center gap-2.5">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Open navigation menu"
              aria-expanded={mobileOpen}
              className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-kumo-fill bg-kumo-elevated text-kumo-strong lg:hidden"
            >
              <ListIcon size={16} />
            </button>

            <button
              type="button"
              onClick={toggleCollapsed}
              aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              aria-expanded={!collapsed}
              className="hidden h-8 shrink-0 items-center gap-1.5 rounded-lg border border-kumo-fill bg-kumo-elevated px-2.5 text-xs font-medium text-kumo-strong transition hover:bg-kumo-base lg:inline-flex"
            >
              <SidebarSimpleIcon size={15} />
              <span>{collapsed ? 'Open menu' : 'Hide menu'}</span>
            </button>

            <span className="truncate text-xs font-semibold text-kumo-subtle">
              {eyebrow ?? brandTitle}
            </span>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            {showLogout && <PortalNotificationBell />}
            {actorLabel && (
              <div className="hidden md:inline-flex">
                <Badge variant={actorBadgeVariant}>{actorLabel}</Badge>
              </div>
            )}
            <div className="flex items-center gap-1" role="group" aria-label={t.common.languageLabel}>
              {SUPPORTED_LOCALES.map((loc) => (
                <Button
                  key={loc}
                  size="xs"
                  variant={loc === locale ? 'primary' : 'secondary'}
                  onClick={() => onLocaleChange(loc)}
                >
                  {t.common.languages[loc]}
                </Button>
              ))}
            </div>
            {showLogout && onLogout && (
              <div className="hidden sm:inline-flex">
                <Button
                  size="xs"
                  variant="outline"
                  icon={<SignOutIcon size={14} />}
                  onClick={onLogout}
                >
                  {t.common.logout}
                </Button>
              </div>
            )}
          </div>
        </header>

        <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:px-6 lg:px-8">
          {children}
        </main>
      </div>
    </div>
  );
}
