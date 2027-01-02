'use client';

import { SupportedLocale, getTranslations } from '@ttps/shared';
import {
  Compass,
  Heart,
  HelpCircle,
  Home,
  LogIn,
  LogOut,
  Menu,
  Sprout,
  TicketCheck,
  User,
  UserPlus,
} from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import * as React from 'react';
import {
  CUSTOMER_AUTH_EVENT,
  CustomerAuthMeResponse,
  clearWebCustomerTokens,
  fetchCustomerMe,
  logoutCustomerSession,
  readWebCustomerTokens,
} from '../lib/public-api';
import { LanguageSwitcher } from './LanguageSwitcher';

const SAVED_FARMS_KEY = 'ttps.savedFarms';
const SAVED_FARMS_EVENT = 'ttps-saved-farms';
const EMPTY_SAVED: Record<string, boolean> = {};
let cachedSavedRaw: string | null = null;
let cachedSavedObj: Record<string, boolean> = EMPTY_SAVED;

function getSavedFarmsSnapshot(): Record<string, boolean> {
  if (typeof window === 'undefined') return EMPTY_SAVED;
  try {
    const raw = window.localStorage.getItem(SAVED_FARMS_KEY);
    if (!raw) return EMPTY_SAVED;
    if (raw === cachedSavedRaw) return cachedSavedObj;
    const parsed = JSON.parse(raw) as unknown;
    if (parsed && typeof parsed === 'object') {
      cachedSavedRaw = raw;
      cachedSavedObj = parsed as Record<string, boolean>;
      return cachedSavedObj;
    }
  } catch {
    // ignore storage errors
  }
  return EMPTY_SAVED;
}

function getServerSavedSnapshot(): Record<string, boolean> {
  return EMPTY_SAVED;
}

function subscribeSavedFarms(listener: () => void): () => void {
  if (typeof window === 'undefined') return () => {};
  window.addEventListener(SAVED_FARMS_EVENT, listener);
  window.addEventListener('storage', listener);
  return () => {
    window.removeEventListener(SAVED_FARMS_EVENT, listener);
    window.removeEventListener('storage', listener);
  };
}

export function useSavedFarms() {
  const savedFarms = React.useSyncExternalStore(
    subscribeSavedFarms,
    getSavedFarmsSnapshot,
    getServerSavedSnapshot,
  );
  const toggleSavedFarm = React.useCallback((farmId: string) => {
    const current = getSavedFarmsSnapshot();
    const next = { ...current, [farmId]: !current[farmId] };
    try {
      const serialized = JSON.stringify(next);
      cachedSavedRaw = serialized;
      cachedSavedObj = next;
      window.localStorage.setItem(SAVED_FARMS_KEY, serialized);
      window.dispatchEvent(new Event(SAVED_FARMS_EVENT));
    } catch {
      // ignore storage errors
    }
  }, []);
  const savedCount = React.useMemo(
    () => Object.values(savedFarms).filter(Boolean).length,
    [savedFarms],
  );
  return { savedFarms, savedCount, toggleSavedFarm };
}

interface CustomerHeaderProps {
  locale: SupportedLocale;
  contextTitle?: string;
  savedCount?: number;
  onToggleSaved?: () => void;
  onSignedOut?: () => void;
}

export function CustomerHeader({
  locale,
  contextTitle,
  savedCount,
  onToggleSaved,
  onSignedOut,
}: CustomerHeaderProps) {
  const t = getTranslations(locale);
  const hub = t.web.customerHub;
  const portalUrl = process.env.NEXT_PUBLIC_PORTAL_URL || 'http://localhost:3001';
  const [menuOpen, setMenuOpen] = React.useState(false);
  const [customerUser, setCustomerUser] = React.useState<CustomerAuthMeResponse | null>(null);
  const { savedCount: localSavedCount } = useSavedFarms();

  React.useEffect(() => {
    let active = true;

    async function syncSession() {
      const tokens = readWebCustomerTokens();
      if (!tokens?.accessToken) {
        if (active) setCustomerUser(null);
        return;
      }
      const me = await fetchCustomerMe(tokens.accessToken);
      if (!active) return;
      if (!me) {
        clearWebCustomerTokens();
        setCustomerUser(null);
        return;
      }
      setCustomerUser(me);
    }

    void syncSession();
    const onAuthChange = () => void syncSession();
    window.addEventListener(CUSTOMER_AUTH_EVENT, onAuthChange);
    window.addEventListener('storage', onAuthChange);
    return () => {
      active = false;
      window.removeEventListener(CUSTOMER_AUTH_EVENT, onAuthChange);
      window.removeEventListener('storage', onAuthChange);
    };
  }, []);

  async function handleSignOut() {
    setMenuOpen(false);
    const tokens = readWebCustomerTokens();
    if (tokens?.accessToken) {
      await logoutCustomerSession(tokens.accessToken);
    } else {
      clearWebCustomerTokens();
    }
    setCustomerUser(null);
    onSignedOut?.();
  }

  const displayFirstName =
    customerUser?.fullName?.split(' ')[0] ||
    customerUser?.email?.split('@')[0] ||
    t.web.landing.myAccountCta;
  const avatarInitial = displayFirstName.slice(0, 1).toUpperCase();

  return (
    <header className="glass-chrome sticky top-0 z-40">
      <div className="mx-auto flex h-[58px] max-w-7xl items-center justify-between gap-4 px-5 sm:px-8">
        <div className="flex min-w-0 items-center gap-4">
          <Link
            href={`/${locale}`}
            className="group flex shrink-0 items-center gap-2.5 transition-[transform] duration-150 ease-[var(--ease-out)] active:scale-[0.97] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#244B35]"
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/logo.png"
              alt="Thatha Thottam Patti Samayal"
              width={38}
              height={38}
              className="h-[38px] w-[38px] shrink-0 object-contain transition-transform duration-200 group-hover:scale-105"
            />
            <span className="flex items-baseline gap-1.5">
              <span className="text-lg font-extrabold tracking-tight text-[#244B35]">
                {t.common.brandShort}
              </span>
              <span className="hidden text-xs font-medium text-[#79543B] lg:inline">
                Thatha Thottam · Patti Samayal
              </span>
            </span>
          </Link>

          {contextTitle && (
            <span className="hidden truncate border-l border-[#ece3d0] pl-4 text-sm font-medium text-[#555555] md:inline">
              {contextTitle}
            </span>
          )}
        </div>

        <div className="relative flex shrink-0 items-center gap-2.5">
          <a
            href={`${portalUrl}/farmer/register`}
            className="group hidden h-9 items-center gap-2 whitespace-nowrap rounded-full border border-[#244B35]/20 bg-[#FAF6EE]/95 pl-1.5 pr-3.5 text-xs font-bold text-[#244B35] shadow-xs transition-[background-color,border-color,color,transform] duration-150 ease-[var(--ease-out)] hover:border-[#244B35] hover:bg-[#244B35] hover:text-[#FAF6EE] active:scale-[0.97] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#244B35] sm:inline-flex"
          >
            <span className="flex h-6 w-6 items-center justify-center rounded-full bg-[#244B35] text-[#D7A85B] transition-colors duration-150 group-hover:bg-[#D7A85B] group-hover:text-[#18291F]">
              <Sprout className="h-3.5 w-3.5" strokeWidth={2.2} />
            </span>
            <span>{locale === 'ta' ? 'விவசாயி பதிவு' : 'Farmer Register'}</span>
          </a>

          <LanguageSwitcher currentLocale={locale} variant="light" />

          <button
            type="button"
            onClick={() => setMenuOpen((prev) => !prev)}
            aria-expanded={menuOpen}
            aria-label="Open customer account menu"
            className="inline-flex h-10 items-center gap-2.5 rounded-full border border-[#dfd8c8] bg-white/95 px-3 text-xs font-semibold text-[#222222] shadow-xs transition-[box-shadow,border-color,transform] duration-150 ease-[var(--ease-out)] hover:border-[#244B35]/40 hover:shadow-md active:scale-[0.96] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#244B35]"
          >
            <Menu className="h-4 w-4 text-[#444444]" />
            {customerUser ? (
              <>
                <span className="hidden text-xs font-semibold text-[#25342B] sm:inline">
                  {displayFirstName}
                </span>
                <span className="flex h-7 w-7 items-center justify-center rounded-full bg-[#244B35] text-xs font-bold text-[#F5F1E7]">
                  {avatarInitial}
                </span>
              </>
            ) : (
              <span className="flex h-7 w-7 items-center justify-center rounded-full bg-[#ece3d0] text-[#4b2e13]">
                <User className="h-4 w-4" />
              </span>
            )}
          </button>

          {menuOpen && (
            <div
              onMouseLeave={() => setMenuOpen(false)}
              className="absolute right-0 top-full mt-2.5 w-72 rounded-2xl border border-[#ece3d0] bg-white p-2.5 shadow-[0_16px_42px_rgba(37,52,43,0.16)]"
            >
              {customerUser ? (
                <div className="border-b border-[#ececec] px-3 py-2.5">
                  <p className="text-xs font-bold text-[#25342B]">
                    {hub.menuWelcome}, {displayFirstName}
                  </p>
                  <p className="truncate text-[11px] text-[#717171]">
                    {customerUser.email || customerUser.phone || t.web.verifiedBadge}
                  </p>
                </div>
              ) : (
                <div className="border-b border-[#ececec] px-3 py-2.5 space-y-2">
                  <p className="text-xs font-bold text-[#25342B]">{t.common.brandFull}</p>
                  <div className="flex gap-2">
                    <Link
                      href={`/${locale}/login`}
                      onClick={() => setMenuOpen(false)}
                      className="inline-flex h-9 flex-1 items-center justify-center gap-1.5 rounded-full bg-[#244B35] text-xs font-semibold text-white hover:bg-[#1b3827]"
                    >
                      <LogIn className="h-3.5 w-3.5" />
                      <span>{t.web.landing.signInCta}</span>
                    </Link>
                    <Link
                      href={`/${locale}/register`}
                      onClick={() => setMenuOpen(false)}
                      className="inline-flex h-9 flex-1 items-center justify-center gap-1.5 rounded-full bg-[#e0740f] text-xs font-semibold text-white hover:bg-[#c8640a]"
                    >
                      <UserPlus className="h-3.5 w-3.5" />
                      <span>{t.web.landing.signUpCta}</span>
                    </Link>
                  </div>
                </div>
              )}

              <div className="py-1.5 space-y-0.5">
                {customerUser && (
                  <Link
                    href={`/${locale}/account`}
                    onClick={() => setMenuOpen(false)}
                    className="flex items-center gap-3 rounded-xl px-3 py-2.5 text-xs font-semibold text-[#222222] hover:bg-[#faf5ea]"
                  >
                    <User className="h-4 w-4 text-[#244B35]" />
                    <span>{hub.accountSettings}</span>
                  </Link>
                )}

                {customerUser && (
                  <Link
                    href={`/${locale}/my-experiences`}
                    onClick={() => setMenuOpen(false)}
                    className="flex items-center gap-3 rounded-xl px-3 py-2.5 text-xs font-semibold text-[#222222] hover:bg-[#faf5ea]"
                  >
                    <Sprout className="h-4 w-4 text-[#244B35]" />
                    <span>My Experiences & Visit Points</span>
                  </Link>
                )}

                <Link
                  href={`/${locale}/bookings`}
                  onClick={() => setMenuOpen(false)}
                  className="flex items-center gap-3 rounded-xl px-3 py-2.5 text-xs font-semibold text-[#222222] hover:bg-[#faf5ea]"
                >
                  <TicketCheck className="h-4 w-4 text-[#244B35]" />
                  <span>{t.web.myBookings}</span>
                </Link>

                <Link
                  href={`/${locale}/farms`}
                  onClick={() => setMenuOpen(false)}
                  className="flex items-center gap-3 rounded-xl px-3 py-2.5 text-xs font-medium text-[#222222] hover:bg-[#faf5ea]"
                >
                  <Compass className="h-4 w-4 text-[#518a36]" />
                  <span>{t.web.discoverCta}</span>
                </Link>

                {onToggleSaved ? (
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      onToggleSaved();
                    }}
                    className="flex w-full items-center justify-between rounded-xl px-3 py-2.5 text-left text-xs font-medium text-[#222222] hover:bg-[#faf5ea]"
                  >
                    <span className="inline-flex items-center gap-3">
                      <Heart className="h-4 w-4 text-[#e0740f]" />
                      <span>{hub.menuSaved}</span>
                    </span>
                    <span className="rounded-full bg-[#faf5ea] px-2 py-0.5 text-[11px] font-semibold text-[#4b2e13] tabular-nums">
                      {savedCount ?? localSavedCount}
                    </span>
                  </button>
                ) : (
                  <Link
                    href={`/${locale}?saved=true#vy-listings`}
                    onClick={() => setMenuOpen(false)}
                    className="flex w-full items-center justify-between rounded-xl px-3 py-2.5 text-left text-xs font-medium text-[#222222] hover:bg-[#faf5ea]"
                  >
                    <span className="inline-flex items-center gap-3">
                      <Heart className="h-4 w-4 text-[#e0740f]" />
                      <span>{hub.menuSaved}</span>
                    </span>
                    <span className="rounded-full bg-[#faf5ea] px-2 py-0.5 text-[11px] font-semibold text-[#4b2e13] tabular-nums">
                      {savedCount ?? localSavedCount}
                    </span>
                  </Link>
                )}
              </div>

              <div className="border-t border-[#ececec] py-1.5 space-y-0.5">
                <Link
                  href={`/${locale}/help`}
                  onClick={() => setMenuOpen(false)}
                  className="flex items-center gap-3 rounded-xl px-3 py-2 text-xs font-medium text-[#555555] hover:bg-[#faf5ea]"
                >
                  <HelpCircle className="h-4 w-4 text-[#717171]" />
                  <span>{t.web.helpTitle}</span>
                </Link>
              </div>

              <div className="border-t border-[#ececec] py-1.5">
                <a
                  href={`${portalUrl}/farmer`}
                  className="flex items-center justify-between gap-2 rounded-xl px-3 py-2.5 hover:bg-[#faf5ea]"
                >
                  <div>
                    <p className="text-xs font-semibold text-[#25342B]">{hub.menuListFarmTitle}</p>
                    <p className="text-[11px] text-[#717171]">{hub.menuListFarmDesc}</p>
                  </div>
                  <Sprout className="h-5 w-5 shrink-0 text-[#244B35]" />
                </a>
              </div>

              {customerUser && (
                <div className="border-t border-[#ececec] pt-1.5">
                  <button
                    type="button"
                    onClick={() => void handleSignOut()}
                    className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-xs font-semibold text-[#79543B] hover:bg-[#faf5ea]"
                  >
                    <LogOut className="h-4 w-4" />
                    <span>{t.common.logout}</span>
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </header>
  );
}

export function CustomerMeadowFooter({ locale }: { locale: SupportedLocale }) {
  const t = getTranslations(locale);
  const hub = t.web.customerHub;
  const portalUrl = process.env.NEXT_PUBLIC_PORTAL_URL || 'http://localhost:3001';

  return (
    <>
      <div className="relative w-full overflow-hidden bg-gradient-to-b from-[#ffffff] to-[#e9f2dc]">
        <svg
          viewBox="0 0 1440 150"
          fill="none"
          preserveAspectRatio="none"
          className="block h-28 w-full sm:h-36"
          aria-hidden="true"
        >
          <path
            d="M0 95C240 60 540 115 840 80C1120 48 1290 78 1440 65V150H0V95Z"
            fill="#b8d094"
          />
          <path
            d="M0 115C310 85 680 128 1020 96C1220 78 1340 94 1440 105V150H0V115Z"
            fill="#8bb163"
          />
          <path
            d="M480 150C515 120 465 98 430 82H460C505 102 560 124 535 150H480Z"
            fill="#d9c6a5"
          />
          <rect x="372" y="54" width="66" height="32" rx="2" fill="#f5efe2" />
          <path d="M364 56L405 32L446 56H364Z" fill="#c96b38" />
          <rect x="398" y="67" width="14" height="19" rx="1" fill="#79543B" />
          <path d="M980 120Q986 78 982 38" stroke="#456f2b" strokeWidth="5" strokeLinecap="round" />
          <path
            d="M982 38C962 28 946 36 938 46"
            stroke="#518a36"
            strokeWidth="4"
            strokeLinecap="round"
          />
          <path
            d="M982 38C1004 28 1018 35 1026 46"
            stroke="#518a36"
            strokeWidth="4"
            strokeLinecap="round"
          />
          <path
            d="M982 38C970 18 955 18 944 24"
            stroke="#6F8F48"
            strokeWidth="3.5"
            strokeLinecap="round"
          />
          <path
            d="M982 38C996 18 1012 18 1022 25"
            stroke="#6F8F48"
            strokeWidth="3.5"
            strokeLinecap="round"
          />
          <ellipse cx="645" cy="108" rx="20" ry="12" fill="#f5efe2" />
          <circle cx="624" cy="112" r="7" fill="#79543B" />
          <rect x="633" y="116" width="3" height="11" fill="#79543B" />
          <rect x="653" y="116" width="3" height="11" fill="#79543B" />
        </svg>
      </div>

      <footer className="border-t border-[#ece3d0] bg-[#faf5ea] text-[#555555]">
        <div className="mx-auto max-w-7xl px-5 py-12 sm:px-8">
          <div className="mb-10 max-w-sm space-y-2">
            <div className="inline-flex items-center gap-2.5 text-base font-extrabold text-[#244B35]">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/logo.png"
                alt="Thatha Thottam Patti Samayal"
                width={32}
                height={32}
                className="h-8 w-8 shrink-0 object-contain"
              />
              <span>{t.common.brandFull}</span>
            </div>
            <p className="text-xs font-semibold text-[#c98a2e]">{hub.footerTagline}</p>
            <p className="text-xs leading-relaxed text-[#717171]">{t.web.landing.promiseLine}</p>
          </div>

          <div className="grid grid-cols-2 gap-8 border-t border-[#ece3d0] pt-8 sm:grid-cols-4">
            <div className="space-y-2.5 text-xs">
              <p className="font-bold tracking-wider text-[#222222] uppercase">Explore</p>
              <div className="flex flex-col gap-2">
                <Link href={`/${locale}/farms`} className="hover:text-[#244B35]">
                  {t.web.discoverCta}
                </Link>
                <Link href={`/${locale}/farms?hasFarmStay=true`} className="hover:text-[#244B35]">
                  {t.web.farmStayBadge}
                </Link>
                <Link href={`/${locale}/farms?hasDining=true`} className="hover:text-[#244B35]">
                  {t.web.diningBadge}
                </Link>
              </div>
            </div>

            <div className="space-y-2.5 text-xs">
              <p className="font-bold tracking-wider text-[#222222] uppercase">For Farms</p>
              <div className="flex flex-col gap-2">
                <a href={`${portalUrl}/farmer/register`} className="hover:text-[#244B35]">
                  {hub.menuListFarmTitle}
                </a>
                <a href={`${portalUrl}/farmer`} className="hover:text-[#244B35]">
                  {t.portal.routes.farmer}
                </a>
                <a href={portalUrl} className="hover:text-[#244B35]">
                  {t.web.landing.navPartner}
                </a>
              </div>
            </div>

            <div className="space-y-2.5 text-xs">
              <p className="font-bold tracking-wider text-[#222222] uppercase">
                {t.common.brandShort}
              </p>
              <div className="flex flex-col gap-2">
                <Link href={`/${locale}/help`} className="hover:text-[#244B35]">
                  {t.web.helpTitle}
                </Link>
                <Link href={`/${locale}/bookings`} className="hover:text-[#244B35]">
                  {t.web.myBookings}
                </Link>
              </div>
            </div>

            <div className="space-y-2.5 text-xs">
              <p className="font-bold tracking-wider text-[#222222] uppercase">Help & Legal</p>
              <div className="flex flex-col gap-2">
                <Link href={`/${locale}/privacy`} className="hover:text-[#244B35]">
                  {t.web.privacyTitle}
                </Link>
                <Link href={`/${locale}/terms`} className="hover:text-[#244B35]">
                  {t.web.termsTitle}
                </Link>
                <Link href={`/${locale}/refund-policy`} className="hover:text-[#244B35]">
                  {locale === 'ta' ? 'ரத்து & பணத் திரும்பல்' : 'Cancellation & Refund'}
                </Link>
                <Link href={`/${locale}/delete-account`} className="hover:text-[#244B35]">
                  {locale === 'ta' ? 'கணக்கு நீக்கம்' : 'Delete Account'}
                </Link>
                <Link href={`/${locale}/contact`} className="hover:text-[#244B35]">
                  {locale === 'ta' ? 'தொடர்பு & குறைதீர்ப்பு' : 'Contact & Grievance'}
                </Link>
                <Link href={`/${locale}/community-guidelines`} className="hover:text-[#244B35]">
                  {locale === 'ta' ? 'பாதுகாப்பு வழிகாட்டல்கள்' : 'Safety Guidelines'}
                </Link>
                <Link href={`/${locale}/licenses`} className="hover:text-[#244B35]">
                  {locale === 'ta' ? 'உரிமங்கள்' : 'Licenses'}
                </Link>
              </div>
            </div>
          </div>

          <div className="mt-8 border-t border-[#ece3d0] pt-6 text-xs text-[#8a7f6b]">
            © 2026 {t.common.brandFull} · Tamil Nadu Rural Experience Network
          </div>
        </div>
      </footer>
    </>
  );
}

export function CustomerMobileBottomBar({ locale }: { locale: SupportedLocale }) {
  const t = getTranslations(locale);
  const pathname = usePathname();
  const isHome = pathname === `/${locale}` || pathname === `/${locale}/`;
  const isFarms = pathname?.startsWith(`/${locale}/farms`);
  const isBookings = pathname?.startsWith(`/${locale}/bookings`);
  const [signedIn, setSignedIn] = React.useState(false);

  React.useEffect(() => {
    const sync = () => setSignedIn(Boolean(readWebCustomerTokens()?.accessToken));
    sync();
    window.addEventListener(CUSTOMER_AUTH_EVENT, sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener(CUSTOMER_AUTH_EVENT, sync);
      window.removeEventListener('storage', sync);
    };
  }, []);

  return (
    <nav
      aria-label="Mobile bottom navigation"
      className="glass-chrome-bottom fixed inset-x-0 bottom-0 z-40 grid min-h-[60px] grid-cols-4 md:hidden"
    >
      <Link
        href={`/${locale}`}
        aria-current={isHome ? 'page' : undefined}
        className={`flex min-h-[58px] flex-col items-center justify-center gap-0.5 text-[11px] tracking-[0.01em] transition-[color,transform] duration-150 ease-[var(--ease-out)] active:scale-[0.94] ${
          isHome ? 'font-bold text-[#1f422f]' : 'font-medium text-[#4a524c]'
        }`}
      >
        <Home className="h-4 w-4" strokeWidth={isHome ? 2.3 : 1.9} />
        <span>{t.web.landing.navHome}</span>
      </Link>
      <Link
        href={`/${locale}/farms`}
        aria-current={isFarms ? 'page' : undefined}
        className={`flex min-h-[58px] flex-col items-center justify-center gap-0.5 text-[11px] tracking-[0.01em] transition-[color,transform] duration-150 ease-[var(--ease-out)] active:scale-[0.94] ${
          isFarms ? 'font-bold text-[#1f422f]' : 'font-medium text-[#4a524c]'
        }`}
      >
        <Sprout className="h-4 w-4" strokeWidth={isFarms ? 2.3 : 1.9} />
        <span>{t.web.discoverCta.split(' ')[0]}</span>
      </Link>
      <Link
        href={`/${locale}/bookings`}
        aria-current={isBookings ? 'page' : undefined}
        className={`flex min-h-[58px] flex-col items-center justify-center gap-0.5 text-[11px] tracking-[0.01em] transition-[color,transform] duration-150 ease-[var(--ease-out)] active:scale-[0.94] ${
          isBookings ? 'font-bold text-[#1f422f]' : 'font-medium text-[#4a524c]'
        }`}
      >
        <TicketCheck className="h-4 w-4" strokeWidth={isBookings ? 2.3 : 1.9} />
        <span>{t.web.myBookings}</span>
      </Link>
      <Link
        href={signedIn ? `/${locale}/account` : `/${locale}/login`}
        className="flex min-h-[58px] flex-col items-center justify-center gap-0.5 text-[11px] font-medium tracking-[0.01em] text-[#4a524c] transition-[color,transform] duration-150 ease-[var(--ease-out)] active:scale-[0.94]"
      >
        <User className="h-4 w-4" strokeWidth={1.9} />
        <span>{signedIn ? t.web.landing.myAccountCta : t.web.landing.signInCta}</span>
      </Link>
    </nav>
  );
}

interface CustomerPageHeroProps {
  eyebrow?: string;
  title: string;
  subtitle?: string;
  breadcrumb?: React.ReactNode;
  badge?: React.ReactNode;
  actions?: React.ReactNode;
}

export function CustomerPageHero({
  eyebrow,
  title,
  subtitle,
  breadcrumb,
  badge,
  actions,
}: CustomerPageHeroProps) {
  return (
    <section className="border-b border-[#ece3d0] bg-gradient-to-b from-[#faf5ea] to-[#fcfbf8]">
      <div className="mx-auto max-w-7xl px-5 py-8 sm:px-8 sm:py-10">
        {breadcrumb && <div className="mb-3">{breadcrumb}</div>}
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div className="max-w-3xl space-y-1.5">
            {eyebrow && (
              <p className="text-[11px] font-bold tracking-[0.18em] text-[#518a36] uppercase">
                {eyebrow}
              </p>
            )}
            <div className="flex flex-wrap items-center gap-3">
              <h1 className="text-2xl font-bold tracking-tight text-[#4b2e13] sm:text-3xl">
                {title}
              </h1>
              {badge}
            </div>
            {subtitle && (
              <p className="max-w-[65ch] text-sm leading-relaxed text-[#555555]">{subtitle}</p>
            )}
          </div>
          {actions && <div className="shrink-0">{actions}</div>}
        </div>
      </div>
    </section>
  );
}
