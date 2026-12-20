'use client';

import React from 'react';
import Link from 'next/link';
import { ToggleBoxLogo } from './Icons';
import { LanguageSelector } from './LanguageSelector';

interface FooterProps {
  onSeeMore?: () => void;
}

export const Footer: React.FC<FooterProps> = ({ onSeeMore }) => {
  return (
    <footer className="footer-container">
      {/* Sleek feathered line divider above footer */}
      <div className="footer-section-divider" aria-hidden="true" />

      {/* Optional Central "See more" button if provided */}
      {onSeeMore && (
        <div className="footer-see-more-wrapper">
          <button type="button" className="see-more-center-btn" onClick={onSeeMore}>
            See more
          </button>
        </div>
      )}

      <div className="footer-content-wrap">
        {/* Top Tier: Brand Identity, Live Status & Language */}
        <div className="footer-top-tier">
          <div className="footer-brand-col">
            <ToggleBoxLogo height={28} className="footer-logo" />
            <p className="footer-tagline">
              Cinematic streaming entertainment. Watch blockbuster movies and original series in 4K
              HDR.
            </p>
          </div>

          <div className="footer-utility-actions">
            <LanguageSelector variant="button" align="left" />
          </div>
        </div>

        {/* Middle Tier: 4-Column Quick Navigation Grid */}
        <div className="footer-columns-grid">
          <div className="footer-col">
            <h4 className="footer-col-title">Explore</h4>
            <ul className="footer-nav-list">
              <li>
                <Link href="/">Home</Link>
              </li>
              <li>
                <Link href="/browse">Browse Catalog</Link>
              </li>
              <li>
                <Link href="/movies">Movies</Link>
              </li>
              <li>
                <Link href="/tv">TV Shows</Link>
              </li>
              <li>
                <Link href="/mystuff">My Stuff (Watchlist)</Link>
              </li>
              <li>
                <Link href="/browse#top-10">Top 10 Today</Link>
              </li>
            </ul>
          </div>

          <div className="footer-col">
            <h4 className="footer-col-title">Categories</h4>
            <ul className="footer-nav-list">
              <li>
                <Link href="/movies">Featured Originals</Link>
              </li>
              <li>
                <Link href="/tv">Top TV Series</Link>
              </li>
              <li>
                <Link href="/movies">Award Winners & Acclaimed</Link>
              </li>
              <li>
                <Link href="/tv">Mystery & Thriller TV</Link>
              </li>
              <li>
                <Link href="/anime">Anime & Animation</Link>
              </li>
            </ul>
          </div>

          <div className="footer-col">
            <h4 className="footer-col-title">Ways to Watch</h4>
            <ul className="footer-nav-list">
              <li>
                <span className="footer-static-item">Web & Desktop Browsers</span>
              </li>
              <li>
                <span className="footer-static-item">Apple TV & AirPlay 2</span>
              </li>
              <li>
                <span className="footer-static-item">Android TV & Google Cast</span>
              </li>
              <li>
                <span className="footer-static-item">Smart TVs (Samsung & LG)</span>
              </li>
              <li>
                <span className="footer-static-item">PlayStation 5 & Xbox Series</span>
              </li>
            </ul>
          </div>

          <div className="footer-col">
            <h4 className="footer-col-title">Help & Support</h4>
            <ul className="footer-nav-list">
              <li>
                <Link href="/#plans">Account & Billing</Link>
              </li>
              <li>
                <Link href="/#watch">How watching works</Link>
              </li>
              <li>
                <Link href="/providers">Providers & Extensions</Link>
              </li>
              <li>
                <Link href="/#faq">Help & FAQ</Link>
              </li>
              <li>
                <Link href="/mystuff">My Watchlist</Link>
              </li>
            </ul>
          </div>
        </div>

        {/* Bottom Tier: Legal & Attribution Strip */}
        <div className="footer-bottom-strip">
          <nav className="footer-legal-links" aria-label="Legal">
            <Link href="/#plans" className="footer-legal-link">
              Plans &amp; Terms
            </Link>
            <span className="footer-dot-sep" aria-hidden="true" />
            <Link href="/browse" className="footer-legal-link">
              Browse Catalog
            </Link>
            <span className="footer-dot-sep" aria-hidden="true" />
            <Link href="/#faq" className="footer-legal-link">
              Help
            </Link>
            <span className="footer-dot-sep" aria-hidden="true" />
            <Link href="/providers" className="footer-legal-link">
              Extension Settings
            </Link>
          </nav>

          <div className="footer-meta-row">
            <p className="footer-copyright-text">
              © 1996–2026, Tea+, Inc. or its affiliates.
            </p>
            <span className="footer-meta-divider" aria-hidden="true" />
            <a
              href="https://www.themoviedb.org/"
              target="_blank"
              rel="noopener noreferrer"
              className="footer-tmdb-credit"
            >
              <span className="footer-tmdb-badge">TMDb</span>
              <span>API Powered</span>
            </a>
          </div>
        </div>
      </div>
    </footer>
  );
};
