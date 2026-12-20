'use client';

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { ChevronLeftIcon, ChevronRightIcon } from '@/components/Icons';
import { getLandingSpotlight } from '@/services/tmdb';
import type { MediaItem } from '@/types/media';

export const SpotlightSection: React.FC = () => {
  const railRef = useRef<HTMLDivElement>(null);
  const [titles, setTitles] = useState<MediaItem[]>([]);
  const [status, setStatus] = useState<'loading' | 'ready' | 'empty'>('loading');

  useEffect(() => {
    let active = true;
    getLandingSpotlight()
      .then((items) => {
        if (!active) return;
        setTitles(items);
        setStatus(items.length > 0 ? 'ready' : 'empty');
      })
      .catch(() => {
        if (active) setStatus('empty');
      });
    return () => {
      active = false;
    };
  }, []);

  const scrollRail = (direction: number) => {
    const rail = railRef.current;
    if (!rail) return;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    rail.scrollBy({ left: direction * Math.round(rail.clientWidth * 0.8), behavior: reduced ? 'auto' : 'smooth' });
  };

  return (
    <section id="now" className="lp-section" aria-labelledby="spotlight-heading">
      <div className="lp-container lp-spotlight">
        <div className="lp-spotlight-head">
          <div className="lp-spotlight-copy">
            <p className="lp-kicker">This week</p>
            <h2 id="spotlight-heading" className="lp-section-title">
              Trending now
            </h2>
            <p className="lp-section-lead">
              Current movies and series from the catalog. Open any title to see details and start playback.
            </p>
          </div>
          <div className="lp-spotlight-tools">
            <Link href="/browse" className="lp-link">
              <span>Browse catalog</span>
              <ChevronRightIcon size={15} />
            </Link>
            <div className="lp-rail-nav" hidden={status !== 'ready'}>
              <button type="button" className="lp-rail-btn" onClick={() => scrollRail(-1)} aria-label="Scroll titles left">
                <ChevronLeftIcon size={18} />
              </button>
              <button type="button" className="lp-rail-btn" onClick={() => scrollRail(1)} aria-label="Scroll titles right">
                <ChevronRightIcon size={18} />
              </button>
            </div>
          </div>
        </div>

        {status === 'loading' ? (
          <div className="lp-rail" aria-hidden="true">
            {Array.from({ length: 8 }, (_, index) => (
              <div key={index} className="lp-poster-skeleton" />
            ))}
          </div>
        ) : null}

        {status === 'ready' ? (
          <div className="lp-rail" ref={railRef} tabIndex={0} aria-label="Trending titles">
            {titles.map((item) => (
              <Link key={item.id} href={`/detail/${item.id}`} className="lp-poster">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={item.posterUrl} alt="" width={300} height={450} />
                <span className="lp-poster-title">{item.title}</span>
                <span className="lp-poster-meta">
                  {item.year}
                  {item.genre[0] ? ` · ${item.genre[0]}` : ''}
                </span>
              </Link>
            ))}
          </div>
        ) : null}

        {status === 'empty' ? (
          <p className="lp-spotlight-empty">
            The weekly list is unavailable right now.{' '}
            <Link href="/browse">Open the catalog</Link> to keep browsing.
          </p>
        ) : null}
      </div>
    </section>
  );
};
