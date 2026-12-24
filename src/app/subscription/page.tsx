'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { Navbar } from '@/components/Navbar';
import { Footer } from '@/components/Footer';
import { useWatchlist } from '@/context/WatchlistContext';
import '@/styles/subscription-page.css';

type Plan = 'standard' | 'vip';
const STORAGE_KEY = 'teaplus_membership';
const CHANGE_EVENT = 'teaplus-membership-change';

export default function SubscriptionPage() {
  const { watchlist, triggerToast } = useWatchlist();
  const [plan, setPlan] = useState<Plan>('standard');

  useEffect(() => {
    const sync = () => {
      try {
        setPlan(localStorage.getItem(STORAGE_KEY) === 'vip' ? 'vip' : 'standard');
      } catch {
        /* Use default */
      }
    };
    sync();
    window.addEventListener(CHANGE_EVENT, sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener(CHANGE_EVENT, sync);
      window.removeEventListener('storage', sync);
    };
  }, []);

  const choosePlan = (next: Plan) => {
    setPlan(next);
    try {
      localStorage.setItem(STORAGE_KEY, next);
    } catch {
      /* Keep the current selection */
    }
    window.dispatchEvent(new Event(CHANGE_EVENT));
    triggerToast(next === 'vip' ? 'Member preview selected' : 'Standard preview selected');
  };

  return (
    <div className="account-page subscription-page">
      <Navbar watchlistCount={watchlist.length} />
      <main className="account-main">
        <header className="account-heading">
          <p className="account-kicker">Tea+ account</p>
          <h1>Subscription</h1>
          <p>Manage your current pass and explore available previews.</p>
        </header>
        <div className="account-layout">
          <nav className="account-nav" aria-label="Subscription sections">
            <a href="#current-plan">Current pass</a>
            <a href="#plans">Available passes</a>
            <Link href="/settings">Account settings</Link>
          </nav>
          <div className="account-sections">
            <section id="current-plan" className="account-card">
              <p className="account-kicker">Current pass</p>
              <h2>{plan === 'vip' ? 'Tea+ Member' : 'Standard'}</h2>
              <p>Free preview · Saved on this device</p>
              <a className="subscription-link" href="#plans">
                Manage pass
              </a>
            </section>
            <section id="plans" className="account-card">
              <h2>Available passes</h2>
              <p>Both previews are free to select and can be switched anytime.</p>
              <div className="subscription-options">
                {(
                  [
                    {
                      id: 'standard',
                      name: 'Standard',
                      description: 'The default Tea+ preview pass.',
                    },
                    { id: 'vip', name: 'Tea+ Member', description: 'The member preview pass.' },
                  ] as const
                ).map((option) => (
                  <div
                    className={`subscription-option ${option.id === 'vip' ? 'is-member' : ''}`}
                    key={option.id}
                  >
                    <div className="subscription-option-heading">
                      <span className="subscription-badge">
                        {plan === option.id ? 'Current pass' : 'Preview'}
                      </span>
                      <h3>{option.name}</h3>
                      <p>{option.description}</p>
                    </div>
                    <div className="subscription-price">
                      <strong>$0</strong>
                      <span>Free preview</span>
                    </div>
                    <button
                      type="button"
                      disabled={plan === option.id}
                      aria-pressed={plan === option.id}
                      onClick={() => choosePlan(option.id)}
                    >
                      {plan === option.id ? 'Current pass' : 'Select pass'}
                    </button>
                    <ul className="subscription-features" aria-label={`${option.name} features`}>
                      {[
                        'Catalog discovery',
                        'Personal library',
                        'Playback preferences',
                        'Extension management',
                      ].map((feature) => (
                        <li key={feature}>
                          <span aria-hidden="true">✓</span>
                          {feature}
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
              <p className="subscription-note">
                Both passes currently include the same local features. Playback quality depends on
                the source.
              </p>
            </section>
            <section className="account-card">
              <h2>Need help?</h2>
              <p>Find answers about your profile and viewing preferences.</p>
              <Link className="subscription-link" href="/help">
                Help &amp; Support
              </Link>
            </section>
          </div>
        </div>
      </main>
      <Footer />
    </div>
  );
}
