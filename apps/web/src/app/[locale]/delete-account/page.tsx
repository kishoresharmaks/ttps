import { getTranslations, resolveLocale } from '@ttps/shared';
import { Trash2 } from 'lucide-react';
import Link from 'next/link';
import {
  CustomerHeader,
  CustomerMeadowFooter,
  CustomerMobileBottomBar,
  CustomerPageHero,
} from '../../../components/CustomerChrome';

export default async function DeleteAccountPage({
  params,
}: Readonly<{ params: Promise<{ locale: string }> }>) {
  const { locale: rawLocale } = await params;
  const locale = resolveLocale(rawLocale);
  const t = getTranslations(locale);

  return (
    <div className="flex min-h-screen flex-col bg-[#ffffff] text-[#222222] pb-16 md:pb-0">
      <CustomerHeader locale={locale} />

      <CustomerPageHero
        eyebrow={t.common.brandShort}
        title="Delete Your TTPS Account"
        subtitle="Request permanent deletion and anonymization of your personal account data."
      />

      <main className="mx-auto w-full max-w-4xl flex-1 px-5 py-10 sm:px-8">
        <div className="rounded-2xl border border-[#ece3d0] bg-white p-6 sm:p-8 shadow-xs space-y-6">
          <div className="flex items-center gap-2.5 text-[#8c2d23]">
            <Trash2 className="h-5 w-5" />
            <h2 className="text-lg font-bold">Account Deletion Options</h2>
          </div>

          <section className="space-y-2">
            <h3 className="text-base font-semibold text-[#244B35]">Option 1 — Inside the Android App</h3>
            <ol className="list-decimal pl-5 space-y-1.5 text-sm leading-relaxed text-[#555555]">
              <li>Sign in to the TTPS Android app.</li>
              <li>Open the <strong>Profile</strong> tab.</li>
              <li>Scroll to <strong>Legal &amp; Privacy</strong> and tap <strong>Delete Account</strong>.</li>
              <li>Enter your password (if applicable), type <strong>DELETE</strong>, and confirm.</li>
            </ol>
          </section>

          <section className="space-y-2">
            <h3 className="text-base font-semibold text-[#244B35]">Option 2 — Email Request (Web)</h3>
            <p className="max-w-[65ch] text-sm leading-relaxed text-[#555555]">
              If you no longer have access to the app, send an email from your registered email
              address to{' '}
              <a
                href="mailto:support@thathathotam.com?subject=TTPS%20Account%20Deletion%20Request"
                className="font-semibold text-[#244B35] underline underline-offset-2"
              >
                support@thathathotam.com
              </a>{' '}
              with the subject <strong>TTPS Account Deletion Request</strong>. We will verify
              ownership and process deletion within 7 business days.
            </p>
          </section>

          <section className="space-y-2">
            <h3 className="text-base font-semibold text-[#244B35]">What Is Deleted vs. Retained</h3>
            <ul className="list-disc pl-5 space-y-1.5 text-sm leading-relaxed text-[#555555]">
              <li>
                <strong>Deleted / anonymized immediately:</strong> name, email address, phone
                number, password hash, Google sign-in link, MFA secret, and all active sessions.
              </li>
              <li>
                <strong>Retained strictly for legal compliance:</strong> anonymized booking,
                payment, refund, and audit ledger entries required for tax and financial accounting.
              </li>
            </ul>
          </section>

          <div className="pt-2 text-sm">
            <Link
              href={`/${locale}/privacy`}
              className="font-semibold text-[#244B35] underline underline-offset-2"
            >
              Read full Privacy Policy
            </Link>
          </div>
        </div>
      </main>

      <CustomerMeadowFooter locale={locale} />
      <CustomerMobileBottomBar locale={locale} />
    </div>
  );
}
