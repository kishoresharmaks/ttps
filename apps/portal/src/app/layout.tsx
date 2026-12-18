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
  title: `${TTPS_PLATFORM.shortName} Portals`,
  description: 'Farmer, Staff, Admin, DDDP, and Partner Website Portals',
};

export default function RootLayout({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <html lang="en" className={`${notoSans.variable} ${notoTamil.variable}`}>
      <body className="min-h-screen bg-kumo-elevated text-kumo-default font-sans antialiased selection:bg-emerald-700/15 selection:text-emerald-900">
        {children}
      </body>
    </html>
  );
}
