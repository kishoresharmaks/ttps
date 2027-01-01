'use client';

import { SupportedLocale, getTranslations } from '@ttps/shared';
import {
  ChevronDown,
  Home,
  LogIn,
  LogOut,
  Menu,
  Sprout,
  TicketCheck,
  User,
  UserPlus,
  Utensils,
  Wheat,
  X,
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
import { WebNotificationBell } from './WebNotificationBell';
import { buttonClasses } from './ui/button';

export interface NavExperienceShortcut {
  id: string;
  label: string;
  href: string;
}

interface WebHeaderProps {
  locale: SupportedLocale;
  variant?: 'solid' | 'overlay';
  onOpenAbout?: () => void;
}

export function WebHeader({ locale, variant = 'solid', onOpenAbout }: WebHeaderProps) {
  const t = getTranslations(locale);
  const pathname = usePathname();
  const [menuOpen, setMenuOpen] = React.useState(false);
  const [expDropdownOpen, setExpDropdownOpen] = React.useState(false);
  const [accountMenuOpen, setAccountMenuOpen] = React.useState(false);
  const [scrolled, setScrolled] = React.useState(false);
  const [customerUser, setCustomerUser] = React.useState<CustomerAuthMeResponse | null>(null);
  const portalUrl = process.env.NEXT_PUBLIC_PORTAL_URL || 'http://localhost:3001';

  const experienceLinks: NavExperienceShortcut[] = React.useMemo(
    () => [
      { id: 'activities', label: t.web.landing.exp1Title, href: `/${locale}/farms` },
      { id: 'dining', label: t.web.landing.exp2Title, href: `/${locale}/farms?hasDining=true` },
      { id: 'animals', label: t.web.landing.exp3Title, href: `/${locale}/farms` },
      { id: 'stay', label: t.web.landing.exp4Title, href: `/${locale}/farms?hasFarmStay=true` },
      { id: 'crafts', label: t.web.landing.exp5Title, href: `/${locale}/farms` },
      {
        id: 'group',
        label: t.web.landing.exp6Title,
        href: `/${locale}/farms?groupVisitSuitable=true`,
      },
    ],
    [locale, t],
  );

  React.useEffect(() => {
    if (variant !== 'overlay') return;
    const onScroll = () => setScrolled(window.scrollY > 36);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, [variant]);

  React.useEffect(() => {
    let active = true;

    async function syncAuthState() {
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

    void syncAuthState();
    const onAuthChange = () => void syncAuthState();
    window.addEventListener(CUSTOMER_AUTH_EVENT, onAuthChange);
    window.addEventListener('storage', onAuthChange);
    return () => {
      active = false;
      window.removeEventListener(CUSTOMER_AUTH_EVENT, onAuthChange);
      window.removeEventListener('storage', onAuthChange);
    };
  }, []);

  async function handleSignOut() {
    const tokens = readWebCustomerTokens();
    setAccountMenuOpen(false);
    setMenuOpen(false);
    if (tokens?.accessToken) {
      await logoutCustomerSession(tokens.accessToken);
    } else {
      clearWebCustomerTokens();
    }
    setCustomerUser(null);
  }

  const isHomeActive = pathname === `/${locale}` || pathname === `/${locale}/`;
  const isFarmsActive = pathname?.startsWith(`/${locale}/farms`);
  const isBookingsActive = pathname?.startsWith(`/${locale}/bookings`);
  const isHelpActive = pathname?.startsWith(`/${locale}/help`);

  const headerClass =
    variant === 'overlay'
      ? `fixed inset-x-0 top-0 z-40 transition-all duration-300 ${
          scrolled
            ? 'border-b border-white/10 bg-[#1A3324]/95 shadow-lg shadow-black/15 backdrop-blur-md'
            : 'border-b border-white/10 bg-gradient-to-b from-[#13261A]/85 via-[#13261A]/45 to-transparent'
        }`
      : 'sticky top-0 z-40 border-b border-white/10 bg-[#1A3324]/95 shadow-sm backdrop-blur-md';

  const accountLabel =
    customerUser?.fullName?.split(' ')[0] ||
    customerUser?.email?.split('@')[0] ||
    t.web.landing.myAccountCta;

  return (
    <header className={`${headerClass} text-white`}>
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
        {/* Left: Brand Identity */}
        <Link
          href={`/${locale}`}
          className="group flex shrink-0 items-center gap-2.5 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#D7A85B]"
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/logo.png"
            alt="Thatha Thottam Patti Samayal"
            width={40}
            height={40}
            className="h-10 w-10 shrink-0 object-contain drop-shadow-sm transition-transform duration-200 group-hover:scale-105"
          />
          <span className="flex flex-col leading-tight">
            <span className="text-base font-bold tracking-tight text-white">
              {t.common.brandShort}
            </span>
            <span className="hidden text-[10px] font-medium text-[#F5F1E7]/75 2xl:block">
              {locale === 'ta' ? 'தாத்தா தோட்டம் · பாட்டி சமையல்' : 'Thatha Thottam · Patti Samayal'}
            </span>
          </span>
        </Link>

        {/* Center: Floating Pill Navigation Rail */}
        <nav
          className="hidden items-center gap-0.5 rounded-full border border-white/15 bg-white/[0.07] p-1 backdrop-blur-md lg:flex"
          aria-label="Primary navigation"
        >
          <Link
            href={`/${locale}`}
            onClick={() => setExpDropdownOpen(false)}
            className={`whitespace-nowrap rounded-full px-3 py-1.5 text-xs font-medium transition ${
              isHomeActive
                ? 'bg-white/15 text-[#D7A85B] font-semibold'
                : 'text-white/85 hover:bg-white/10 hover:text-white'
            }`}
          >
            {t.web.landing.navHome}
          </Link>

          <Link
            href={`/${locale}/farms`}
            onClick={() => setExpDropdownOpen(false)}
            className={`inline-flex whitespace-nowrap items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium transition ${
              isFarmsActive
                ? 'bg-white/15 text-[#D7A85B] font-semibold'
                : 'text-white/85 hover:bg-white/10 hover:text-white'
            }`}
          >
            <Sprout className="h-3.5 w-3.5 text-[#D7A85B]" />
            <span>{t.web.discoverCta}</span>
          </Link>

          <div className="relative">
            <button
              type="button"
              onClick={() => {
                setAccountMenuOpen(false);
                setExpDropdownOpen((prev) => !prev);
              }}
              aria-expanded={expDropdownOpen}
              className="inline-flex whitespace-nowrap items-center gap-1 rounded-full px-2.5 py-1.5 text-xs font-medium text-white/85 transition hover:bg-white/10 hover:text-white xl:px-3"
            >
              <span>{t.web.landing.navExperiences}</span>
              <ChevronDown className="h-3.5 w-3.5" />
            </button>
            {expDropdownOpen && (
              <div
                onMouseLeave={() => setExpDropdownOpen(false)}
                className="absolute left-0 top-full mt-2.5 w-64 rounded-2xl border border-white/15 bg-[#25342B]/98 p-2 shadow-2xl backdrop-blur-md"
              >
                {experienceLinks.map((item) => (
                  <Link
                    key={item.id}
                    href={item.href}
                    onClick={() => setExpDropdownOpen(false)}
                    className="flex items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-medium text-[#F5F1E7]/90 transition hover:bg-white/10 hover:text-[#D7A85B]"
                  >
                    {item.id === 'dining' ? (
                      <Utensils className="h-3.5 w-3.5 text-[#D7A85B]" />
                    ) : item.id === 'stay' ? (
                      <Home className="h-3.5 w-3.5 text-[#D7A85B]" />
                    ) : item.id === 'activities' || item.id === 'animals' ? (
                      <Sprout className="h-3.5 w-3.5 text-[#D7A85B]" />
                    ) : (
                      <Wheat className="h-3.5 w-3.5 text-[#D7A85B]" />
                    )}
                    <span>{item.label}</span>
                  </Link>
                ))}
              </div>
            )}
          </div>

          {onOpenAbout ? (
            <button
              type="button"
              onClick={() => {
                setExpDropdownOpen(false);
                onOpenAbout();
              }}
              className="whitespace-nowrap rounded-full px-3 py-1.5 text-xs font-medium text-white/85 transition hover:bg-white/10 hover:text-white"
            >
              {t.web.landing.navAbout}
            </button>
          ) : (
            <Link
              href={`/${locale}/help`}
              onClick={() => setExpDropdownOpen(false)}
              className={`whitespace-nowrap rounded-full px-3 py-1.5 text-xs font-medium transition ${
                isHelpActive
                  ? 'bg-white/15 text-[#D7A85B] font-semibold'
                  : 'text-white/85 hover:bg-white/10 hover:text-white'
              }`}
            >
              {t.web.landing.navAbout}
            </Link>
          )}

          <a
            href={portalUrl}
            onClick={() => setExpDropdownOpen(false)}
            className="whitespace-nowrap rounded-full px-3 py-1.5 text-xs font-medium text-white/85 transition hover:bg-white/10 hover:text-[#D7A85B]"
          >
            {t.web.landing.navPartner}
          </a>
        </nav>

        {/* Right: Language + Farmer Register + Live Customer Auth Actions */}
        <div className="flex shrink-0 items-center gap-2">
          <a
            href={`${portalUrl}/farmer/register`}
            className="group hidden h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border border-[#D7A85B]/55 bg-[#D7A85B]/14 px-3.5 text-xs font-semibold text-[#F6E4BE] backdrop-blur-xs transition-all duration-200 hover:border-[#D7A85B] hover:bg-[#D7A85B] hover:text-[#18291F] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D7A85B] xl:inline-flex"
          >
            <Sprout className="h-3.5 w-3.5 shrink-0 text-[#D7A85B] transition-transform duration-200 group-hover:scale-110 group-hover:text-[#18291F]" />
            <span>{locale === 'ta' ? 'விவசாயி பதிவு' : 'Farmer Register'}</span>
          </a>

          <LanguageSwitcher currentLocale={locale} variant="darkGlass" />

          {customerUser ? (
            <div className="relative hidden items-center gap-2 md:flex">
              <WebNotificationBell />

              <Link
                href={`/${locale}/bookings`}
                className={`inline-flex h-9 items-center gap-1.5 rounded-full border px-3.5 text-xs font-medium transition ${
                  isBookingsActive
                    ? 'border-[#D7A85B] bg-[#D7A85B]/20 text-[#D7A85B]'
                    : 'border-white/20 bg-white/10 text-white hover:bg-white/15'
                }`}
              >
                <TicketCheck className="h-3.5 w-3.5 text-[#D7A85B]" />
                <span>{t.web.myBookings}</span>
              </Link>

              <button
                type="button"
                onClick={() => setAccountMenuOpen((prev) => !prev)}
                className="inline-flex h-9 items-center gap-1.5 rounded-full border border-[#D7A85B]/50 bg-[#D7A85B] px-3.5 text-xs font-semibold text-[#25342B] transition hover:bg-[#e1b771]"
              >
                <User className="h-3.5 w-3.5" />
                <span className="max-w-[96px] truncate">{accountLabel}</span>
                <ChevronDown className="h-3 w-3" />
              </button>

              {accountMenuOpen && (
                <div
                  onMouseLeave={() => setAccountMenuOpen(false)}
                  className="absolute right-0 top-full mt-2 w-48 rounded-2xl border border-white/15 bg-[#25342B]/98 p-2 shadow-2xl backdrop-blur-md"
                >
                  <Link
                    href={`/${locale}/account`}
                    onClick={() => setAccountMenuOpen(false)}
                    className="flex items-center gap-2 rounded-xl px-3 py-2 text-xs font-medium text-white hover:bg-white/10"
                  >
                    <User className="h-3.5 w-3.5 text-[#D7A85B]" />
                    <span>{t.web.customerHub.accountSettings}</span>
                  </Link>
                  <Link
                    href={`/${locale}/bookings`}
                    onClick={() => setAccountMenuOpen(false)}
                    className="flex items-center gap-2 rounded-xl px-3 py-2 text-xs font-medium text-white hover:bg-white/10"
                  >
                    <TicketCheck className="h-3.5 w-3.5 text-[#D7A85B]" />
                    <span>{t.web.myBookings}</span>
                  </Link>
                  <button
                    type="button"
                    onClick={() => void handleSignOut()}
                    className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-xs font-medium text-red-200 hover:bg-white/10"
                  >
                    <LogOut className="h-3.5 w-3.5" />
                    <span>{t.common.logout}</span>
                  </button>
                </div>
              )}
            </div>
          ) : (
            <div className="hidden shrink-0 items-center gap-1.5 md:flex">
              <Link
                href={`/${locale}/login`}
                className="inline-flex h-9 whitespace-nowrap items-center gap-1.5 rounded-full border border-white/25 bg-white/5 px-3 text-xs font-medium text-white transition hover:bg-white/15"
              >
                <LogIn className="h-3.5 w-3.5 shrink-0 text-[#D7A85B]" />
                <span>{t.web.landing.signInCta}</span>
              </Link>
              <Link
                href={`/${locale}/register`}
                className={buttonClasses('gold', 'sm', 'whitespace-nowrap px-3.5 text-xs font-semibold')}
              >
                <UserPlus className="h-3.5 w-3.5 shrink-0" />
                <span>{t.web.landing.signUpCta}</span>
              </Link>
            </div>
          )}

          {/* Mobile Drawer Trigger */}
          <button
            type="button"
            onClick={() => setMenuOpen((prev) => !prev)}
            aria-label="Toggle navigation menu"
            className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-white/20 bg-white/5 text-white lg:hidden"
          >
            {menuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>

      {/* Responsive Mobile Navigation Drawer */}
      {menuOpen && (
        <div className="border-t border-white/10 bg-[#25342B] px-6 py-4 lg:hidden">
          <nav className="flex flex-col gap-2.5" aria-label="Mobile navigation">
            <Link
              href={`/${locale}`}
              onClick={() => setMenuOpen(false)}
              className="py-1.5 text-sm font-medium text-white/90"
            >
              {t.web.landing.navHome}
            </Link>
            <Link
              href={`/${locale}/farms`}
              onClick={() => setMenuOpen(false)}
              className="py-1.5 text-sm font-semibold text-[#D7A85B]"
            >
              {t.web.discoverCta}
            </Link>
            <Link
              href={`/${locale}/bookings`}
              onClick={() => setMenuOpen(false)}
              className="py-1.5 text-sm font-medium text-white/90"
            >
              {t.web.myBookings}
            </Link>
            <Link
              href={`/${locale}/help`}
              onClick={() => setMenuOpen(false)}
              className="py-1.5 text-sm font-medium text-white/80"
            >
              {t.web.helpTitle}
            </Link>
            <a href={portalUrl} className="py-1.5 text-sm font-medium text-white/80">
              {t.web.landing.navPartner}
            </a>

            <div className="mt-2 border-t border-white/15 pt-3">
              {customerUser ? (
                <div className="flex flex-wrap items-center gap-2.5">
                  <Link
                    href={`/${locale}/account`}
                    onClick={() => setMenuOpen(false)}
                    className={buttonClasses('outlineLight', 'sm')}
                  >
                    <User className="h-3.5 w-3.5 text-[#D7A85B]" />
                    <span>{t.web.landing.myAccountCta}</span>
                  </Link>
                  <Link
                    href={`/${locale}/bookings`}
                    onClick={() => setMenuOpen(false)}
                    className={buttonClasses('gold', 'sm')}
                  >
                    <TicketCheck className="h-3.5 w-3.5" />
                    <span>{t.web.myBookings}</span>
                  </Link>
                  <button
                    type="button"
                    onClick={() => void handleSignOut()}
                    className={buttonClasses('outlineLight', 'sm')}
                  >
                    <LogOut className="h-3.5 w-3.5" />
                    <span>{t.common.logout}</span>
                  </button>
                </div>
              ) : (
                <div className="flex flex-wrap items-center gap-2.5">
                  <Link
                    href={`/${locale}/login`}
                    onClick={() => setMenuOpen(false)}
                    className={buttonClasses('outlineLight', 'sm')}
                  >
                    <LogIn className="h-3.5 w-3.5 text-[#D7A85B]" />
                    <span>{t.web.landing.signInCta}</span>
                  </Link>
                  <Link
                    href={`/${locale}/register`}
                    onClick={() => setMenuOpen(false)}
                    className={buttonClasses('gold', 'sm')}
                  >
                    <UserPlus className="h-3.5 w-3.5" />
                    <span>{t.web.landing.signUpCta}</span>
                  </Link>
                </div>
              )}

              <a
                href={`${portalUrl}/farmer/register`}
                onClick={() => setMenuOpen(false)}
                className="mt-3 flex items-center justify-between rounded-2xl border border-[#D7A85B]/45 bg-[#D7A85B]/15 px-4 py-3 text-xs font-semibold text-[#F6E4BE] transition hover:bg-[#D7A85B] hover:text-[#18291F]"
              >
                <span className="inline-flex items-center gap-2">
                  <Sprout className="h-4 w-4 text-[#D7A85B]" />
                  <span>
                    {locale === 'ta'
                      ? 'விவசாயியா? உங்கள் பண்ணையைப் பதிவு செய்க'
                      : 'Are you a Farmer? Register your farm'}
                  </span>
                </span>
                <span aria-hidden="true">→</span>
              </a>
            </div>
          </nav>
        </div>
      )}
    </header>
  );
}
