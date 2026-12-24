'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import { Navbar } from '@/components/Navbar';
import { Footer } from '@/components/Footer';
import { SearchIcon } from '@/components/Icons';
import { useWatchlist } from '@/context/WatchlistContext';
import '@/styles/help-page.css';

const topics = [
  {
    category: 'Getting started',
    questions: [
      [
        'What is Tea+?',
        'Tea+ helps you discover movies, TV shows and anime, organize your library and play titles using available extensions.',
      ],
      [
        'How do I find a title?',
        'Use the search button in the navigation bar to search by title, or browse the Movies, TV and Anime pages.',
      ],
    ],
  },
  {
    category: 'Playback',
    questions: [
      [
        'Why is a video not playing?',
        'Try another available source in the player. Check that an extension is enabled and responding. Some formats require FFmpeg conversion on the server.',
      ],
      [
        'How do I change playback defaults?',
        'Open Account & Settings to adjust the default volume and automatic next episode playback. Save your changes to apply them.',
      ],
      [
        'How do I enable subtitles?',
        'When a source provides subtitles, open the subtitles menu in the player and choose a language.',
      ],
    ],
  },
  {
    category: 'Extensions',
    questions: [
      [
        'How do I manage extensions?',
        'Open Extensions to install, enable or disable sources. Use the connection test on an installed extension to check whether it responds.',
      ],
      [
        'How do I add a repository?',
        'On the Extensions page, select Add repository and enter the repository or manifest URL.',
      ],
    ],
  },
  {
    category: 'Profile & library',
    questions: [
      [
        'How do I save a title?',
        'Select the library button on a title card or detail page. Open Library from your profile menu to see saved titles and viewing progress.',
      ],
      [
        'Where are my settings saved?',
        'Your local profile, library and preferences are saved in this browser on this device. You can edit your profile or clear your library in Account & Settings.',
      ],
    ],
  },
];

export default function HelpPage() {
  const { watchlist } = useWatchlist();
  const [category, setCategory] = useState('All topics');
  const [query, setQuery] = useState('');
  const results = useMemo(() => {
    const term = query.trim().toLowerCase();
    return topics
      .filter((topic) => category === 'All topics' || topic.category === category)
      .map((topic) => ({
        ...topic,
        questions: topic.questions.filter(
          ([question, answer]) =>
            !term || `${topic.category} ${question} ${answer}`.toLowerCase().includes(term),
        ),
      }))
      .filter((topic) => topic.questions.length > 0);
  }, [category, query]);

  return (
    <div className="account-page help-page">
      <Navbar watchlistCount={watchlist.length} />
      <main className="account-main">
        <header className="account-heading">
          <p className="account-kicker">Tea+ support</p>
          <h1>Help &amp; Support</h1>
          <p>Find answers and guidance for using Tea+.</p>
        </header>
        <div className="account-layout">
          <nav className="account-nav help-nav" aria-label="Help topics">
            {['All topics', ...topics.map((topic) => topic.category)].map((item) => (
              <button
                key={item}
                type="button"
                className={category === item ? 'is-current' : ''}
                aria-pressed={category === item}
                onClick={() => setCategory(item)}
              >
                {item}
              </button>
            ))}
          </nav>
          <div className="help-content">
            <label className="help-search">
              <SearchIcon size={18} />
              <input
                type="search"
                placeholder="Search help topics"
                aria-label="Search help topics"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
              />
            </label>
            {results.length ? (
              results.map((topic) => (
                <section className="account-card help-topic" key={topic.category}>
                  <h2>{topic.category}</h2>
                  {topic.questions.map(([question, answer]) => (
                    <details key={question}>
                      <summary>{question}</summary>
                      <p>{answer}</p>
                    </details>
                  ))}
                </section>
              ))
            ) : (
              <div className="help-empty">
                <p>No matching help topics.</p>
                <button
                  type="button"
                  onClick={() => {
                    setQuery('');
                    setCategory('All topics');
                  }}
                >
                  Clear filters
                </button>
              </div>
            )}
            <div className="help-links" aria-label="Quick links">
              <Link href="/settings">Account &amp; Settings</Link>
              <Link href="/library">Library</Link>
              <Link href="/providers">Extensions</Link>
            </div>
          </div>
        </div>
      </main>
      <Footer />
    </div>
  );
}
