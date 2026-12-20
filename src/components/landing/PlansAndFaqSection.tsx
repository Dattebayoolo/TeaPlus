'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  ConnectedButtonGroup,
  type ConnectedButtonItem,
} from '@/components/m3/ConnectedButtonGroup';
import { CheckIcon, PlusIcon, ChevronRightIcon } from '@/components/Icons';
import { useWatchlist } from '@/context/WatchlistContext';

type BillingCadence = 'monthly' | 'annual';
type MembershipTier = 'standard' | 'vip';

const MEMBERSHIP_STORAGE_KEY = 'teaplus_membership';
const MEMBERSHIP_CHANGE_EVENT = 'teaplus-membership-change';

const BILLING_OPTIONS: ConnectedButtonItem<BillingCadence>[] = [
  { value: 'monthly', label: 'Monthly' },
  { value: 'annual', label: 'Annual', badge: '-25%' },
];

const ROWS: Array<{ label: string; standard: boolean | string; member: boolean | string }> = [
  { label: 'Movies, TV Shows, and Anime', standard: true, member: true },
  { label: 'Watchlist & resume progress', standard: true, member: true },
  { label: 'Community extensions', standard: true, member: true },
  { label: '33+ languages & RTL support', standard: true, member: true },
  { label: 'Video quality', standard: '1080p HD', member: '4K HDR10+' },
  { label: 'Audio', standard: 'Stereo / 5.1', member: 'Dolby Atmos' },
  { label: 'Mirror failover & packet checks', standard: false, member: true },
  { label: 'Custom repositories', standard: false, member: true },
];

const FAQS = [
  {
    id: 'what',
    q: 'What is Tea+?',
    a: 'Tea+ is a streaming platform for movies, TV shows, and anime with a fast dark interface, adaptive HLS playback, and optional extensions.',
  },
  {
    id: 'extensions',
    q: 'How do extensions work?',
    a: 'You can enable community providers or add your own repository URL in the Extensions page anytime.',
  },
  {
    id: 'where',
    q: 'Where can I watch?',
    a: 'Tea+ runs in current desktop and mobile browsers. Open a title, press play, and keep subtitles and your watchlist in the same session.',
  },
  {
    id: 'switch',
    q: 'Can I switch passes later?',
    a: 'Yes. Switch between Standard and Member anytime from your profile menu—changes sync immediately.',
  },
];

export const PlansAndFaqSection: React.FC = () => {
  const { triggerToast } = useWatchlist();
  const [cadence, setCadence] = useState<BillingCadence>('annual');
  const [activeTier, setActiveTier] = useState<MembershipTier>('standard');
  const [openFaq, setOpenFaq] = useState<string>(FAQS[0].id);

  useEffect(() => {
    const sync = () => {
      try {
        setActiveTier(localStorage.getItem(MEMBERSHIP_STORAGE_KEY) === 'vip' ? 'vip' : 'standard');
      } catch {
        // Ignore storage errors
      }
    };
    sync();
    window.addEventListener(MEMBERSHIP_CHANGE_EVENT, sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener(MEMBERSHIP_CHANGE_EVENT, sync);
      window.removeEventListener('storage', sync);
    };
  }, []);

  const chooseTier = (tier: MembershipTier) => {
    setActiveTier(tier);
    try {
      localStorage.setItem(MEMBERSHIP_STORAGE_KEY, tier);
    } catch {
      // Ignore storage errors
    }
    window.dispatchEvent(new Event(MEMBERSHIP_CHANGE_EVENT));
    triggerToast(tier === 'vip' ? 'Tea+ Member activated' : 'Switched to Standard Pass');
  };

  const renderCell = (val: boolean | string) => {
    if (typeof val === 'string') return <span className="lp-table-text">{val}</span>;
    return val ? (
      <span className="lp-table-check" aria-label="Included">
        <CheckIcon size={17} />
      </span>
    ) : (
      <span className="lp-table-dash" aria-label="Not included">
        —
      </span>
    );
  };

  return (
    <>
      <section id="plans" className="lp-section" aria-labelledby="plans-heading">
        <div className="lp-container lp-plans">
          <div className="lp-section-head">
            <p className="lp-kicker">Plans</p>
            <h2 id="plans-heading" className="lp-section-title">
              Choose your pass
            </h2>
            <p className="lp-section-lead">Both preview passes are free to try and switch anytime.</p>
          </div>

          <ConnectedButtonGroup
            items={BILLING_OPTIONS}
            value={cadence}
            onChange={setCadence}
            ariaLabel="Billing preview toggle"
          />

          <div className="lp-table" role="table" aria-label="Pass comparison">
            <div className="lp-table-head" role="row">
              <div className="lp-table-feature-col" role="columnheader" />
              <div className="lp-table-tier" role="columnheader">
                <span className="lp-tier-name">Standard</span>
                <span className="lp-tier-price">$0</span>
                <span className="lp-tier-sub">Free preview</span>
                <button
                  type="button"
                  className={
                    activeTier === 'standard'
                      ? 'lp-btn-secondary lp-tier-btn is-selected'
                      : 'lp-btn-secondary lp-tier-btn'
                  }
                  onClick={() => chooseTier('standard')}
                  aria-pressed={activeTier === 'standard'}
                >
                  {activeTier === 'standard' ? 'Active' : 'Choose'}
                </button>
              </div>
              <div className="lp-table-tier lp-table-tier-featured" role="columnheader">
                <span className="lp-tier-badge">Best quality</span>
                <span className="lp-tier-name">Member</span>
                <span className="lp-tier-price">$0</span>
                <span className="lp-tier-sub">
                  Free access · <s>{cadence === 'annual' ? '$6.75' : '$9'}/mo</s>
                </span>
                <button
                  type="button"
                  className="lp-btn-primary lp-tier-btn"
                  onClick={() => chooseTier('vip')}
                  aria-pressed={activeTier === 'vip'}
                >
                  {activeTier === 'vip' ? 'Active' : 'Join Tea+'}
                </button>
              </div>
            </div>

            <div role="rowgroup">
              {ROWS.map((row) => (
                <div key={row.label} className="lp-table-row" role="row">
                  <div className="lp-table-label" role="rowheader">
                    {row.label}
                  </div>
                  <div className="lp-table-cell" role="cell">
                    {renderCell(row.standard)}
                  </div>
                  <div className="lp-table-cell lp-table-cell-featured" role="cell">
                    {renderCell(row.member)}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      <section id="faq" className="lp-section lp-section-alt" aria-labelledby="faq-heading">
        <div className="lp-container lp-faq-wrap">
          <div className="lp-section-head">
            <p className="lp-kicker">Help</p>
            <h2 id="faq-heading" className="lp-section-title">
              FAQ
            </h2>
          </div>

          <div className="lp-faq-list">
            {FAQS.map((item) => {
              const isOpen = openFaq === item.id;
              const panelId = `faq-panel-${item.id}`;
              return (
                <div key={item.id} className={`lp-faq-item${isOpen ? ' is-open' : ''}`}>
                  <button
                    type="button"
                    className="lp-faq-trigger"
                    aria-expanded={isOpen}
                    aria-controls={panelId}
                    onClick={() => setOpenFaq(isOpen ? '' : item.id)}
                  >
                    <span>{item.q}</span>
                    <span className="lp-faq-icon" aria-hidden="true">
                      <PlusIcon size={18} />
                    </span>
                  </button>
                  {isOpen ? (
                    <p id={panelId} className="lp-faq-answer">
                      {item.a}
                    </p>
                  ) : null}
                </div>
              );
            })}
          </div>
        </div>
      </section>

      <section className="lp-closing" aria-labelledby="closing-heading">
        <div className="lp-container lp-closing-inner">
          <p className="lp-kicker">Tea+</p>
          <h2 id="closing-heading" className="lp-closing-title">
            Ready when you are.
          </h2>
          <p className="lp-closing-copy">
            Open the catalog and start with a movie, a series, or an anime title.
          </p>
          <div className="lp-hero-actions">
            <Link href="/browse" className="lp-btn-primary">
              <span>Start watching</span>
              <ChevronRightIcon size={17} />
            </Link>
            <Link href="/providers" className="lp-btn-secondary">
              <span>Extensions</span>
            </Link>
          </div>
        </div>
      </section>
    </>
  );
};
