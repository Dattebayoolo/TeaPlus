'use client';

import React from 'react';
import Link from 'next/link';
import { ChevronRightIcon } from '@/components/Icons';
import { LANGUAGES } from '@/data/languages';

const STEPS = [
  {
    n: '01',
    title: 'Find a title',
    body: 'Browse movies, series, and anime, or search by name and open the detail page.',
  },
  {
    n: '02',
    title: 'Save it',
    body: 'Add titles to your watchlist and pick up from the point you left off.',
  },
  {
    n: '03',
    title: 'Press play',
    body: 'Watch in the browser. Quality adjusts to the connection, with subtitles when a source provides them.',
  },
];

const POINTS = [
  { label: 'Playback', value: 'Adaptive streaming with mirror failover' },
  { label: 'Languages', value: `${LANGUAGES.length} display languages, including right-to-left` },
  { label: 'Library', value: 'Watchlist and progress stay in this browser' },
  { label: 'Sources', value: 'Enable extensions, or add your own repository' },
];

export const WatchingSection: React.FC = () => {
  return (
    <section id="watch" className="lp-section lp-section-alt" aria-labelledby="watch-heading">
      <div className="lp-container lp-watch">
        <div className="lp-watch-intro">
          <p className="lp-kicker">Watching</p>
          <h2 id="watch-heading" className="lp-section-title">
            Three steps, then you are in
          </h2>
          <p className="lp-section-lead">
            Tea+ stays in the browser. No separate app, no extra device setup.
          </p>
          <Link href="/browse" className="lp-link">
            <span>Start with the catalog</span>
            <ChevronRightIcon size={15} />
          </Link>
        </div>

        <ol className="lp-steps">
          {STEPS.map((step) => (
            <li key={step.n} className="lp-step">
              <span className="lp-step-index">{step.n}</span>
              <h3 className="lp-step-title">{step.title}</h3>
              <p className="lp-step-body">{step.body}</p>
            </li>
          ))}
        </ol>

        <dl className="lp-points">
          {POINTS.map((point) => (
            <div key={point.label} className="lp-point">
              <dt>{point.label}</dt>
              <dd>{point.value}</dd>
            </div>
          ))}
        </dl>
      </div>
    </section>
  );
};
