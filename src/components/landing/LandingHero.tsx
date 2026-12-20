'use client';

import React from 'react';
import Link from 'next/link';
import { ChevronRightIcon } from '@/components/Icons';

const PORTALS = [
  {
    title: 'Movies',
    description: 'Feature films in 4K HDR.',
    href: '/movies',
  },
  {
    title: 'TV Shows',
    description: 'Full seasons and episode guides.',
    href: '/tv',
  },
  {
    title: 'Anime',
    description: 'Seasonal series in sub and dub.',
    href: '/anime',
  },
  {
    title: 'Extensions',
    description: 'Connect and manage stream sources.',
    href: '/providers',
  },
];

export const LandingHero: React.FC = () => {
  return (
    <section id="overview" className="lp-hero" aria-labelledby="landing-hero-heading">
      <div className="lp-hero-glow" aria-hidden="true" />

      <div className="lp-container lp-hero-inner">
        <div className="lp-hero-copy">
          <p className="lp-kicker">Streaming</p>
          <h1 id="landing-hero-heading" className="lp-hero-title">
            Movies, TV, and anime.
            <br />
            <span className="lp-accent">All in one place.</span>
          </h1>

          <p className="lp-hero-subtitle">
            Browse movies, series, and anime, then watch in the browser with subtitles, a watchlist,
            and playback that follows your connection.
          </p>

          <div className="lp-hero-actions">
            <Link href="/browse" className="lp-btn-primary">
              <span>Start watching</span>
              <ChevronRightIcon size={17} />
            </Link>
            <Link href="#plans" className="lp-btn-secondary">
              <span>See plans</span>
            </Link>
          </div>

          <ul className="lp-hero-meta">
            <li>Browser playback</li>
            <li>Subtitles</li>
            <li>Watchlist</li>
          </ul>
        </div>

        <nav className="lp-portals" aria-label="Browse Tea+ sections">
          {PORTALS.map((portal) => (
            <Link key={portal.href} href={portal.href} className="lp-portal-card">
              <div className="lp-portal-text">
                <h2 className="lp-portal-title">{portal.title}</h2>
                <p className="lp-portal-desc">{portal.description}</p>
              </div>
              <span className="lp-portal-arrow" aria-hidden="true">
                <ChevronRightIcon size={18} />
              </span>
            </Link>
          ))}
        </nav>
      </div>
    </section>
  );
};
