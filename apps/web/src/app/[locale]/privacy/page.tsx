import { getTranslations, resolveLocale } from '@ttps/shared';
import { ShieldCheck } from 'lucide-react';
import Link from 'next/link';
import {
  CustomerHeader,
  CustomerMeadowFooter,
  CustomerMobileBottomBar,
  CustomerPageHero,
} from '../../../components/CustomerChrome';

export default async function PrivacyPage({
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
        title={t.web.privacyTitle}
        subtitle="How TTPS collects, protects, uses, and deletes personal data across web and Android."
      />

      <main className="mx-auto w-full max-w-4xl flex-1 px-5 py-10 sm:px-8">
        <div className="rounded-2xl border border-[#ece3d0] bg-white p-6 sm:p-8 shadow-xs space-y-6">
          <div className="flex items-center gap-2.5 text-[#244B35]">
            <ShieldCheck className="h-5 w-5 text-[#518a36]" />
            <h2 className="text-lg font-bold">Privacy & Data Protection Policy</h2>
          </div>

          <section className="space-y-2">
            <h3 className="text-base font-semibold text-[#244B35]">1. Data We Collect</h3>
            <p className="max-w-[65ch] text-sm leading-relaxed text-[#555555]">
              When you create an account or book a farm experience, we collect your name, email
              address, optional phone number, preferred language, and booking details. On Android,
              optional foreground location permission (`ACCESS_COARSE_LOCATION` /
              `ACCESS_FINE_LOCATION`) is used only when you request nearby farm discovery and is
              never tracked in the background.
            </p>
          </section>

          <section className="space-y-2">
            <h3 className="text-base font-semibold text-[#244B35]">2. Payments & Third-Party Services</h3>
            <p className="max-w-[65ch] text-sm leading-relaxed text-[#555555]">
              Online payments are processed through Razorpay. TTPS does not store your raw card,
              UPI PIN, or bank account password. When a booking is confirmed, only necessary visit
              details are shared with the verified farm host. We do not sell personal data.
            </p>
          </section>

          <section className="space-y-2">
            <h3 className="text-base font-semibold text-[#244B35]">3. Farmer Listing Privacy</h3>
            <p className="max-w-[65ch] text-sm leading-relaxed text-[#555555]">
              TTPS never publishes private farmer email addresses or private login numbers on public
              farm listings. Public call and WhatsApp buttons are displayed only when a farmer
              explicitly grants public contact consent.
            </p>
          </section>

          <section className="space-y-2">
            <h3 className="text-base font-semibold text-[#244B35]">4. Security & Encryption</h3>
            <p className="max-w-[65ch] text-sm leading-relaxed text-[#555555]">
              All traffic between the web app, Android app, and API is encrypted in transit over
              HTTPS/TLS. Passwords are hashed using Argon2id, opaque session tokens are stored as
              SHA-256 hashes, and MFA secrets are encrypted at rest with AES-256-GCM.
            </p>
          </section>

          <section className="space-y-2">
            <h3 className="text-base font-semibold text-[#244B35]">5. Account & Data Deletion</h3>
            <p className="max-w-[65ch] text-sm leading-relaxed text-[#555555]">
              You may permanently delete your account inside the TTPS Android app (Profile &rarr;
              Legal &amp; Privacy &rarr; Delete Account) or review our web deletion instructions at{' '}
              <Link
                href={`/${locale}/delete-account`}
                className="font-semibold text-[#244B35] underline underline-offset-2"
              >
                thathathotam.com/{locale}/delete-account
              </Link>
              . Deleting your account immediately anonymizes your personal identifiers and revokes
              all active sessions. Transaction ledger records may be retained strictly as required
              for accounting and tax compliance.
            </p>
          </section>

          <section className="space-y-2">
            <h3 className="text-base font-semibold text-[#244B35]">6. Contact</h3>
            <p className="max-w-[65ch] text-sm leading-relaxed text-[#555555]">
              For privacy questions or data requests, email{' '}
              <a
                href="mailto:support@thathathotam.com"
                className="font-semibold text-[#244B35] underline underline-offset-2"
              >
                support@thathathotam.com
              </a>
              . View our{' '}
              <Link
                href={`/${locale}/terms`}
                className="font-semibold text-[#244B35] underline underline-offset-2"
              >
                Terms of Service
              </Link>{' '}
              and{' '}
              <Link
                href={`/${locale}/licenses`}
                className="font-semibold text-[#244B35] underline underline-offset-2"
              >
                Open-Source Licenses
              </Link>
              .
            </p>
          </section>

          <p className="text-xs text-[#777777]">Last updated: December 2026</p>
        </div>
      </main>

      <CustomerMeadowFooter locale={locale} />
      <CustomerMobileBottomBar locale={locale} />
    </div>
  );
}
