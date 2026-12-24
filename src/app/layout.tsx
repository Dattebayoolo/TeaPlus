import type { Metadata, Viewport } from 'next';
import Script from 'next/script';
import { Outfit } from 'next/font/google';
import './globals.css';
import '@/styles/m3-expressive.css';
import '@/styles/account-settings.css';
import { WatchlistProvider } from '@/context/WatchlistContext';
import { LanguageProvider } from '@/context/LanguageContext';
import { ProviderProvider } from '@/context/ProviderContext';
import { ProfileProvider } from '@/context/ProfileContext';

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
        {/* HLS.js is loaded once for the whole app. Player components (watch page,
            stream modal) rely on window.Hls being present instead of each injecting
            their own <script> tag. */}
        <Script
          src="https://cdn.jsdelivr.net/npm/hls.js@1.5.17/dist/hls.min.js"
          strategy="afterInteractive"
        />
        <WatchlistProvider>
          <LanguageProvider>
            <ProfileProvider>
              <ProviderProvider>{children}</ProviderProvider>
            </ProfileProvider>
          </LanguageProvider>
        </WatchlistProvider>
      </body>
    </html>
  );
}
