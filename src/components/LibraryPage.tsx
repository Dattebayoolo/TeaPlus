'use client';

import React, { useState, useMemo, useEffect } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import type { MediaItem } from '@/types/media';
import { getLiveStreamingRows } from '@/services/tmdb';
import { Navbar } from '@/components/Navbar';
import { MediaCard } from '@/components/MediaCard';
import { Footer } from '@/components/Footer';
import { Toast } from '@/components/Toast';
import '@/styles/watchlist-page.css';
import {
  GridIcon,
  ListIcon,
  PlayIcon,
  CheckIcon,
  ChevronDownIcon,
  CloseIcon,
} from '@/components/Icons';
import { useWatchlist } from '@/context/WatchlistContext';
import { useProfile } from '@/context/ProfileContext';

export type MyStuffViewMode = 'grid' | 'showcase' | 'compact';
export type MyStuffSort = 'recent' | 'rating' | 'year' | 'alphabetical';
export type MyStuffTab = 'all' | 'movies' | 'tv' | 'continue';

export default function LibraryPage() {
  const router = useRouter();
  const { profile } = useProfile();
  const {
    watchlist,
    savedItems,
    toggleWatchlist,
    toastMessage,
    watchProgress,
    playbackPositions,
    clearWatchlist,
  } = useWatchlist();

  const [activeTab, setActiveTab] = useState<MyStuffTab>('all');
  const [viewMode, setViewMode] = useState<MyStuffViewMode>('grid');
  const [sortBy, setSortBy] = useState<MyStuffSort>('recent');
  const [recommended, setRecommended] = useState<MediaItem[]>([]);

  useEffect(() => {
    setViewMode(profile.libraryView);
    setSortBy(profile.librarySort);
  }, [profile.libraryView, profile.librarySort]);

  // Fetch recommendations in case watchlist is empty
  useEffect(() => {
    getLiveStreamingRows()
      .then((rows) => {
        if (rows[0]?.items) {
          setRecommended(rows[0].items.slice(0, 8));
        }
      })
      .catch(console.error);
  }, []);

  // Continue Watching pool
  const continueWatchingItems = useMemo(() => {
    return savedItems.filter(
      (item) => (watchProgress[item.id] || 0) > 0 && watchProgress[item.id] < 95,
    );
  }, [savedItems, watchProgress]);

  // Tab filtering
  const tabFilteredItems = useMemo(() => {
    if (activeTab === 'movies') {
      return savedItems.filter((i) => i.type === 'movie');
    }
    if (activeTab === 'tv') {
      return savedItems.filter((i) => i.type === 'tv');
    }
    if (activeTab === 'continue') {
      return continueWatchingItems;
    }
    return savedItems;
  }, [savedItems, activeTab, continueWatchingItems]);

  // Sort logic
  const sortedItems = useMemo(() => {
    const list = [...tabFilteredItems];
    if (sortBy === 'rating') {
      return list.sort((a, b) => (b.voteAverage || 0) - (a.voteAverage || 0));
    }
    if (sortBy === 'year') {
      return list.sort((a, b) => b.year - a.year);
    }
    if (sortBy === 'alphabetical') {
      return list.sort((a, b) => a.title.localeCompare(b.title));
    }
    // Default 'recent' retains original order
    return list;
  }, [tabFilteredItems, sortBy]);

  const savedMoviesCount = useMemo(
    () => savedItems.filter((item) => item.type === 'movie').length,
    [savedItems],
  );
  const savedTvCount = useMemo(
    () => savedItems.filter((item) => item.type === 'tv').length,
    [savedItems],
  );

  return (
    <div className="toggle-box-app watchlist-page account-page">
      <Navbar watchlistCount={watchlist.length} />

      <main className="account-main library-main">
        <header className="account-heading">
          <p className="account-kicker">Tea+ collection</p>
          <h1>Library</h1>
          <p>Your saved titles and viewing progress, together in one place.</p>
        </header>
        <div className="account-layout library-layout">
          <nav className="account-nav library-nav" aria-label="Library sections">
            {(
              [
                ['all', 'All titles', savedItems.length],
                ['movies', 'Movies', savedMoviesCount],
                ['tv', 'TV shows', savedTvCount],
                ['continue', 'In progress', continueWatchingItems.length],
              ] as const
            ).map(([tab, label, count]) => (
              <button
                key={tab}
                type="button"
                className={activeTab === tab ? 'is-current' : ''}
                aria-pressed={activeTab === tab}
                onClick={() => setActiveTab(tab)}
              >
                <span>{label}</span>
                <span>{count}</span>
              </button>
            ))}
            <Link href="/browse">Explore catalog</Link>
          </nav>
          <div className="library-content">
            {/* Header Controls Bar */}
            <div className="mystuff-header library-toolbar">
              <div className="mystuff-toolbar">
                {/* Right Controls: Sort & View Mode Switcher */}
                <div className="mystuff-controls-right">
                  {/* Sort Selector */}
                  <div className="mystuff-sort-box">
                    <span className="mystuff-sort-label">Sort:</span>
                    <div className="mystuff-select-wrap">
                      <select
                        value={sortBy}
                        onChange={(e) => setSortBy(e.target.value as MyStuffSort)}
                        className="mystuff-select"
                        aria-label="Sort library"
                      >
                        <option value="recent">Recently Added</option>
                        <option value="rating">Highest Rated</option>
                        <option value="year">Release Year</option>
                        <option value="alphabetical">Title (A–Z)</option>
                      </select>
                      <ChevronDownIcon size={12} className="select-chevron" />
                    </div>
                  </div>

                  {/* View Switcher Icons */}
                  <div className="mystuff-view-switcher" role="group" aria-label="View Switcher">
                    <button
                      type="button"
                      className={`view-mode-btn ${viewMode === 'grid' ? 'is-active' : ''}`}
                      onClick={() => setViewMode('grid')}
                      title="Cinematic Grid View"
                      aria-label="Grid View"
                    >
                      <GridIcon size={16} />
                    </button>
                    <button
                      type="button"
                      className={`view-mode-btn ${viewMode === 'showcase' ? 'is-active' : ''}`}
                      onClick={() => setViewMode('showcase')}
                      title="Showcase List View"
                      aria-label="List View"
                    >
                      <ListIcon size={16} />
                    </button>
                  </div>

                  {/* Clear List Button */}
                  {savedItems.length > 0 && (
                    <button
                      type="button"
                      className="mystuff-clear-btn"
                      onClick={() => {
                        if (window.confirm('Clear all titles from your library?')) clearWatchlist();
                      }}
                      title="Clear all saved titles"
                    >
                      <CloseIcon size={13} />
                      <span>Clear</span>
                    </button>
                  )}
                </div>
              </div>
            </div>

            {/* Content Rendering by View Mode */}
            {sortedItems.length > 0 ? (
              viewMode === 'grid' ? (
                <div className="mystuff-grid">
                  {sortedItems.map((item) => (
                    <div key={item.id} className="mystuff-card-cell">
                      <MediaCard
                        item={item}
                        isInWatchlist={true}
                        onToggleWatchlist={toggleWatchlist}
                        onSelect={(selected) => router.push(`/detail/${selected.id}`)}
                        watchProgress={watchProgress[item.id]}
                      />
                    </div>
                  ))}
                </div>
              ) : (
                /* Showcase / List View */
                <div className="mystuff-showcase-list">
                  {sortedItems.map((item) => {
                    const progress = watchProgress[item.id] || 0;
                    return (
                      <div
                        key={item.id}
                        className="showcase-item-card"
                        onClick={() => router.push(`/detail/${item.id}`)}
                      >
                        <div className="showcase-poster-box">
                          <img
                            src={item.backdropUrl || item.posterUrl}
                            alt={item.title}
                            className="showcase-img"
                            loading="lazy"
                          />
                          {progress > 0 && (
                            <div className="card-progress-bar-wrap">
                              <div
                                className="card-progress-bar-fill"
                                style={{ width: `${progress}%` }}
                              />
                            </div>
                          )}
                        </div>

                        <div className="showcase-info-box">
                          <div className="showcase-top-row">
                            <div className="showcase-title-group">
                              <h3 className="showcase-title">{item.title}</h3>
                              <div className="showcase-tags">
                                {item.matchScore && (
                                  <span className="card-match-score">{item.matchScore}% Match</span>
                                )}
                                <span className="card-meta-rating">{item.rating}</span>
                                <span className="card-meta-duration">{item.duration}</span>
                                <span className="card-meta-year">{item.year}</span>
                                {item.quality?.[0] && (
                                  <span className="card-quality-tag-inline">{item.quality[0]}</span>
                                )}
                              </div>
                            </div>

                            <div className="showcase-actions" onClick={(e) => e.stopPropagation()}>
                              <button
                                type="button"
                                className="showcase-play-btn"
                                onClick={() => {
                                  const position = playbackPositions[item.id];
                                  router.push(
                                    progress > 0 && progress < 95 && position
                                      ? `/watch/${item.id}?season=${position.season}&episode=${position.episode}`
                                      : `/detail/${item.id}`,
                                  );
                                }}
                              >
                                <PlayIcon size={14} />
                                <span>{progress > 0 && progress < 95 ? 'Resume' : 'Play'}</span>
                              </button>

                              <button
                                type="button"
                                className="showcase-remove-btn"
                                onClick={() => toggleWatchlist(item)}
                                title="Remove from Library"
                              >
                                <CheckIcon size={14} />
                                <span>Saved</span>
                              </button>
                            </div>
                          </div>

                          <p className="showcase-synopsis">{item.synopsis}</p>

                          <div className="showcase-footer">
                            {item.genre && item.genre.length > 0 && (
                              <div className="showcase-genre-chips">
                                {item.genre.map((g) => (
                                  <span key={g} className="showcase-chip">
                                    {g}
                                  </span>
                                ))}
                              </div>
                            )}
                            {progress > 0 && (
                              <span className="showcase-progress-text">{progress}% completed</span>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )
            ) : (
              /* Empty State */
              <div className="mystuff-empty-state">
                {savedItems.length ? (
                  <div className="library-filter-empty">
                    <p>No titles in this view.</p>
                    <button type="button" onClick={() => setActiveTab('all')}>
                      Show all titles
                    </button>
                  </div>
                ) : (
                  <div className="library-empty-shadow" aria-label="Add a title">
                    <span aria-hidden="true">Add a title</span>
                  </div>
                )}

                {/* Recommended additions */}
                {savedItems.length === 0 && recommended.length > 0 && (
                  <div className="empty-recommendations">
                    <h3>Recommended for your list</h3>
                    <div className="mystuff-grid">
                      {recommended.map((item) => (
                        <div key={item.id} className="mystuff-card-cell">
                          <MediaCard
                            item={item}
                            isInWatchlist={watchlist.includes(item.id)}
                            onToggleWatchlist={toggleWatchlist}
                            onSelect={(selected) => router.push(`/detail/${selected.id}`)}
                          />
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </main>

      <Footer />
      <Toast message={toastMessage} />
    </div>
  );
}
