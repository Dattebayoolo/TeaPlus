'use client';

import React from 'react';
import Link from 'next/link';
import { ChevronRightIcon } from '@/components/Icons';

const FACTS = ['Movies', 'Series', 'Anime', 'Extensions'];

const PILLARS = [
  {
    index: '01',
    title: 'Canvas',
    body: 'True black so posters, titles, and the cyan plus stay sharp on the page.',
  },
  {
    index: '02',
    title: 'Catalog',
    body: 'Movies, full seasons, and anime share one browse path and one detail page.',
  },
  {
    index: '03',
    title: 'Player',
    body: 'Adaptive playback, subtitles, and a watchlist that stays in this browser.',
  },
  {
    index: '04',
    title: 'Plus',
    body: 'Turn on community extensions, or add a repository when you want another source.',
  },
];

const SCREENS = [
  {
    id: 'laptop',
    name: 'Laptop',
    detail: 'The full catalog, detail pages, and playback in a desktop browser.',
    frame: 'lp-frame lp-frame-laptop',
  },
  {
    id: 'phone',
    name: 'Phone',
    detail: 'The same library on a smaller screen, still opened in the browser.',
    frame: 'lp-frame lp-frame-phone',
  },
  {
    id: 'tv',
    name: 'TV',
    detail: 'A TV or console browser, or Cast and AirPlay from the page already playing.',
    frame: 'lp-frame lp-frame-tv',
  },
];

export const BrandMarkSection: React.FC = () => {
  return (
    <section id="brand" className="lp-section lp-brand" aria-labelledby="brand-heading">
      <div className="lp-container lp-brand-inner">
        <p className="lp-kicker">The mark</p>
        <h2 id="brand-heading" className="lp-brand-word">
          Tea<span className="lp-accent">+</span>
        </h2>
        <p className="lp-brand-line">
          A black canvas, a cyan plus, and a catalog that stays in the browser.
        </p>
        <ul className="lp-brand-facts">
          {FACTS.map((fact) => (
            <li key={fact}>{fact}</li>
          ))}
        </ul>
      </div>
    </section>
  );
};

export const BrandPillarsSection: React.FC = () => {
  return (
    <section id="signature" className="lp-section" aria-labelledby="signature-heading">
      <div className="lp-container">
        <div className="lp-section-head">
          <p className="lp-kicker">Signature</p>
          <h2 id="signature-heading" className="lp-section-title">
            What the plus stands for
          </h2>
          <p className="lp-section-lead">
            Four parts of the Tea+ mark: the page, the library, the player, and the sources you add.
          </p>
        </div>

        <div className="lp-pillars">
          {PILLARS.map((pillar) => (
            <article key={pillar.index} className="lp-pillar">
              <span className="lp-pillar-index">{pillar.index}</span>
              <h3 className="lp-pillar-title">{pillar.title}</h3>
              <p className="lp-pillar-body">{pillar.body}</p>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
};

export const BrandScreensSection: React.FC = () => {
  return (
    <section id="screens" className="lp-section lp-section-alt" aria-labelledby="screens-heading">
      <div className="lp-container">
        <div className="lp-screens-head">
          <div>
            <p className="lp-kicker">Everywhere the browser is</p>
            <h2 id="screens-heading" className="lp-section-title">
              Same mark on every screen
            </h2>
            <p className="lp-section-lead lp-screens-lead">
              Tea+ is the page. Open it on a laptop, a phone, or a TV and the catalog follows.
            </p>
          </div>
          <Link href="/browse" className="lp-link">
            <span>Open the catalog</span>
            <ChevronRightIcon size={15} />
          </Link>
        </div>

        <div className="lp-screens">
          {SCREENS.map((screen) => (
            <article key={screen.id} className="lp-screen">
              <div className={screen.frame} aria-hidden="true">
                <span className="lp-frame-mark">
                  Tea<span>+</span>
                </span>
              </div>
              <h3 className="lp-screen-name">{screen.name}</h3>
              <p className="lp-screen-detail">{screen.detail}</p>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
};
