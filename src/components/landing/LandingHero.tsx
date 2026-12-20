'use client';

import React from 'react';
import Link from 'next/link';
import { PlayIcon } from '@/components/Icons';

export function LandingHero() {
  return (
    <section id="overview" className="lp-hero" aria-labelledby="landing-hero-heading">
      <svg className="lp-flame-defs" aria-hidden="true" focusable="false">
        <defs>
          <filter id="lp-flame-distortion" x="-30%" y="-60%" width="160%" height="220%">
            <feTurbulence
              type="fractalNoise"
              baseFrequency="0.025 0.055"
              numOctaves="2"
              seed="8"
              x="0"
              y="0"
              width="160"
              height="160"
              stitchTiles="stitch"
              result="noiseTile"
            />
            <feTile in="noiseTile" x="-160" y="-320" width="480" height="800" result="tiledNoise" />
            <feOffset in="tiledNoise" dy="0" result="risingNoise">
              <animate attributeName="dy" from="0" to="-160" dur="2s" repeatCount="indefinite" />
            </feOffset>
            <feMorphology in="SourceAlpha" operator="dilate" radius="3" result="expanded" />
            <feComposite in="expanded" in2="SourceAlpha" operator="out" result="edge" />
            <feDisplacementMap
              in="edge"
              in2="risingNoise"
              scale="10"
              xChannelSelector="R"
              yChannelSelector="G"
              result="flameEdge"
            />
            <feFlood floodColor="#ff4058" result="flameColor" />
            <feComposite in="flameColor" in2="flameEdge" operator="in" result="coloredEdge" />
            <feGaussianBlur in="coloredEdge" stdDeviation="4" result="glow" />
            <feMerge>
              <feMergeNode in="glow" />
              <feMergeNode in="coloredEdge" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>
      </svg>
      <div className="lp-container">
        <div className="lp-hero-inner">
          <div className="lp-hero-copy">
            <p className="lp-kicker">
              <span className="lp-live-dot" /> Your streaming hub
            </p>
            <h1 id="landing-hero-heading" className="lp-hero-title">
              <span className="lp-title-word">Find</span>{' '}
              <span className="lp-title-word">your</span>{' '}
              <span className="lp-title-word">next</span>{' '}
              <span className="lp-title-word">
                watch<span className="lp-accent">.</span>
              </span>
            </h1>
            <p className="lp-hero-subtitle">
              Discover movies, TV shows, and anime in one beautifully simple browser experience.
              Save your favorites and pick up where you left off.
            </p>
            <div className="lp-hero-actions">
              <Link href="/browse" className="lp-btn-primary">
                <PlayIcon size={17} /> <span>Explore catalog</span>
              </Link>
              <Link href="#plans" className="lp-btn-secondary">
                See plans
              </Link>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
