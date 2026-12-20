import type { Metadata, Viewport } from 'next';
import { Outfit } from 'next/font/google';
import './globals.css';
import '@/styles/m3-expressive.css';
import { WatchlistProvider } from '@/context/WatchlistContext';
import { LanguageProvider } from '@/context/LanguageContext';
import { ProviderProvider } from '@/context/ProviderContext';

const outfit = Outfit({
  subsets: ['latin'],
  variable: '--font-outfit',
  display: 'swap',
  weight: ['300', '400', '500', '600', '700', '800', '900'],
});

export const viewport: Viewport = {
  themeColor: '#00050d',
};

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000'),
  title: 'Tea+ - Stream Movies, TV Shows & Originals',
  description:
    'Experience the best in entertainment on Tea+. Stream blockbuster movies, award-winning series, and exclusive originals.',
  keywords: ['Tea+', 'Tea Plus', 'Streaming', 'Movies', 'TV Shows', 'Watch Online'],
  openGraph: {
    title: 'Tea+ - Stream Movies, TV Shows & Originals',
    description: 'Watch anywhere. Cancel anytime. Start your Tea+ experience.',
    type: 'website',
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={outfit.variable}>
      <body>
        <WatchlistProvider>
          <LanguageProvider>
            <ProviderProvider>{children}</ProviderProvider>
          </LanguageProvider>
        </WatchlistProvider>
      </body>
    </html>
  );
}
