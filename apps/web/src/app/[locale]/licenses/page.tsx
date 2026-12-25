import { getTranslations, resolveLocale } from '@ttps/shared';
import { FileText } from 'lucide-react';
import {
  CustomerHeader,
  CustomerMeadowFooter,
  CustomerMobileBottomBar,
  CustomerPageHero,
} from '../../../components/CustomerChrome';

const LICENSES = [
  { name: 'React & React Native', license: 'MIT License', author: 'Meta Platforms, Inc.' },
  { name: 'Expo SDK', license: 'MIT License', author: '650 Industries, Inc.' },
  { name: 'Next.js', license: 'MIT License', author: 'Vercel, Inc.' },
  { name: 'NestJS', license: 'MIT License', author: 'Kamil Mysliwiec & Contributors' },
  { name: 'Prisma ORM', license: 'Apache License 2.0', author: 'Prisma Data, Inc.' },
  { name: 'Tailwind CSS', license: 'MIT License', author: 'Tailwind Labs, Inc.' },
  { name: 'Zod', license: 'MIT License', author: 'Colin McDonnell' },
  { name: 'Lucide Icons', license: 'ISC License', author: 'Lucide Contributors' },
  { name: 'Argon2', license: 'MIT License', author: 'Ranieri Althoff & Contributors' },
  { name: 'react-native-qrcode-svg / react-native-svg', license: 'MIT License', author: 'Open-Source Contributors' },
  { name: 'react-native-razorpay', license: 'MIT License', author: 'Razorpay Software Pvt. Ltd.' },
];

export default async function LicensesPage({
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
        title="Open-Source Licenses"
        subtitle="Third-party open-source software notices used across the TTPS platform and Android app."
      />

      <main className="mx-auto w-full max-w-4xl flex-1 px-5 py-10 sm:px-8">
        <div className="rounded-2xl border border-[#ece3d0] bg-white p-6 sm:p-8 shadow-xs space-y-5">
          <div className="flex items-center gap-2.5 text-[#244B35]">
            <FileText className="h-5 w-5 text-[#518a36]" />
            <h2 className="text-lg font-bold">Key Third-Party Libraries</h2>
          </div>

          <div className="divide-y divide-[#ece3d0]">
            {LICENSES.map((item) => (
              <div key={item.name} className="flex flex-col sm:flex-row sm:items-center sm:justify-between py-3 gap-1">
                <div>
                  <p className="text-sm font-semibold text-[#222222]">{item.name}</p>
                  <p className="text-xs text-[#666666]">{item.author}</p>
                </div>
                <span className="inline-flex w-fit rounded-full bg-[#eef5ec] px-3 py-1 text-xs font-medium text-[#244B35]">
                  {item.license}
                </span>
              </div>
            ))}
          </div>
        </div>
      </main>

      <CustomerMeadowFooter locale={locale} />
      <CustomerMobileBottomBar locale={locale} />
    </div>
  );
}
