'use client';

import React from 'react';
import { Navbar } from '@/components/Navbar';
import { Footer } from '@/components/Footer';
import { Toast } from '@/components/Toast';
import { LandingHero } from '@/components/landing/LandingHero';
import { BrandMarkSection, BrandPillarsSection, BrandScreensSection } from '@/components/landing/BrandSections';
import { SpotlightSection } from '@/components/landing/SpotlightSection';
import { WatchingSection } from '@/components/landing/WatchingSection';
import { PlansAndFaqSection } from '@/components/landing/PlansAndFaqSection';
import { useWatchlist } from '@/context/WatchlistContext';
import '@/styles/m3-expressive.css';

export default function TeaPlusLandingPage() {
  const { watchlist, toastMessage } = useWatchlist();

  return (
    <div className="toggle-box-app m3e-landing">
      <Navbar watchlistCount={watchlist.length} />
      <main>
        <LandingHero />
        <BrandMarkSection />
        <SpotlightSection />
        <BrandPillarsSection />
        <WatchingSection />
        <BrandScreensSection />
        <PlansAndFaqSection />
      </main>
      <Footer />
      <Toast message={toastMessage} />
    </div>
  );
}
