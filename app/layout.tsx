import type { Metadata } from 'next';
import localFont from 'next/font/local';
import './globals.css';

const plusJakarta = localFont({
  src: './fonts/plus-jakarta-sans.woff2',
  weight: '500 700',
  variable: '--font-display',
  display: 'swap',
  fallback: ['system-ui', 'sans-serif'],
});

const dmSans = localFont({
  src: './fonts/dm-sans.woff2',
  weight: '400 700',
  variable: '--font-sans',
  display: 'swap',
  fallback: ['system-ui', 'sans-serif'],
});

const jetbrainsMono = localFont({
  src: './fonts/jetbrains-mono.woff2',
  weight: '400 600',
  variable: '--font-mono',
  display: 'swap',
  fallback: ['ui-monospace', 'monospace'],
  adjustFontFallback: false,
});

export const metadata: Metadata = {
  title: 'Xavinex Project Planner',
  description:
    'Lightweight company-level project and resource planning dashboard for Xavinex leadership.',
  openGraph: {
    title: 'Xavinex Project Planner',
    description:
      'Lightweight company-level project and resource planning dashboard for Xavinex leadership.',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Xavinex Project Planner',
    description:
      'Lightweight company-level project and resource planning dashboard for Xavinex leadership.',
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="en"
      className={`${plusJakarta.variable} ${dmSans.variable} ${jetbrainsMono.variable}`}
      suppressHydrationWarning
    >
      <body
        className="bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100 antialiased selection:bg-indigo-500/20 selection:text-indigo-700 dark:selection:text-indigo-300"
        suppressHydrationWarning
      >
        {children}
      </body>
    </html>
  );
}
