'use client';

import { getTranslations, resolveLocale } from '@ttps/shared';
import Link from 'next/link';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import { Suspense } from 'react';
import { CustomerAuthForm } from '../../../components/CustomerAuthForm';
import { resolveSafeCustomerRedirectPath } from '../../../lib/public-api';
import {
  CustomerHeader,
  CustomerMeadowFooter,
  CustomerMobileBottomBar,
  CustomerPageHero,
} from '../../../components/CustomerChrome';

function RegisterInner() {
  const params = useParams<{ locale: string }>();
  const searchParams = useSearchParams();
  const router = useRouter();
  const locale = resolveLocale(params.locale);
  const t = getTranslations(locale);

  const nextUrl = searchParams.get('next');
  const safeRedirect = resolveSafeCustomerRedirectPath(nextUrl, locale);

  return (
    <div className="flex min-h-screen flex-col bg-[#ffffff] text-[#222222] pb-16 md:pb-0">
      <CustomerHeader locale={locale} />

      <CustomerPageHero
        eyebrow={t.web.landing.authEyebrow}
        title={t.web.landing.authSignUpTitle}
        subtitle={t.web.landing.authSignUpSubtitle}
      />

      <main className="mx-auto w-full max-w-lg flex-1 px-6 py-10">
        <div className="rounded-2xl border border-[#ece3d0] bg-white p-6 sm:p-8 shadow-sm space-y-5">
          <CustomerAuthForm
            locale={locale}
            initialMode="register"
            compact
            hideModeTabs
            onSuccess={() => {
              router.push(safeRedirect);
              router.refresh();
            }}
          />
          <p className="border-t border-[#ececec] pt-4 text-center text-xs text-[#555555]">
            <Link
              href={`/${locale}/login`}
              className="font-semibold text-[#244B35] underline decoration-[#e0740f] underline-offset-4"
            >
              {t.web.landing.switchToSignIn}
            </Link>
          </p>
        </div>
      </main>

      <CustomerMeadowFooter locale={locale} />
      <CustomerMobileBottomBar locale={locale} />
    </div>
  );
}

export default function CustomerRegisterPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-[#ffffff]" />}>
      <RegisterInner />
    </Suspense>
  );
}
