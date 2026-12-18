import type { Metadata } from 'next';
import { Noto_Sans, Noto_Sans_Tamil } from 'next/font/google';
import type { ReactNode } from 'react';
import { TTPS_PLATFORM } from '@ttps/shared';
import './globals.css';

const notoSans = Noto_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-sans',
  display: 'swap',
});

const notoTamil = Noto_Sans_Tamil({
  subsets: ['tamil'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-tamil',
  display: 'swap',
});

export const metadata: Metadata = {
  title: `${TTPS_PLATFORM.shortName} — ${TTPS_PLATFORM.fullName}`,
  description:
    'Discover verified Tamil Nadu farms, book village experiences with live availability and QR passes, or connect directly with farmers.',
};

export default function RootLayout({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <html lang="en" className={`${notoSans.variable} ${notoTamil.variable}`}>
      <body className="min-h-screen bg-[#FAF6EE] text-[#1C271E] font-sans antialiased selection:bg-[#1B5E3F]/15 selection:text-[#144830]">
        {children}
      </body>
    </html>
  );
}
