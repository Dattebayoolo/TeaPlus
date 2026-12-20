'use client';

import React, { useState, useEffect, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import type { MediaItem, CategoryRow } from '@/types/media';
import { getLiveStreamingRows, searchTmdb } from '@/services/tmdb';
import { Navbar } from '@/components/Navbar';
import { MediaRow } from '@/components/MediaRow';
import { Footer } from '@/components/Footer';
import { Toast } from '@/components/Toast';
import { HeroCarousel } from '@/components/HeroCarousel';
import {
  CategorySkeleton,
  CategoryEmptyState,
  pickCarouselItems,
} from '@/components/CategoryStates';
import { useDebouncedSearch } from '@/hooks/useDebouncedSearch';

import { useWatchlist } from '@/context/WatchlistContext';

export default function BrowseCatalogPage() {
  const router = useRouter();
  const { watchlist, savedItems, toggleWatchlist, toastMessage, triggerToast, watchProgress } =
    useWatchlist();

  const {
    query: searchQuery,
    setQuery: setSearchQuery,
    results: searchResults,
    isSearching,
  } = useDebouncedSearch<MediaItem>((q) => searchTmdb(q));

  const [rows, setRows] = useState<CategoryRow[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [expandedRows, setExpandedRows] = useState(false);

  // Initial load of live TMDB data
  useEffect(() => {
    let isMounted = true;
    setIsLoading(true);

    getLiveStreamingRows()
      .then((data) => {
        if (isMounted) setRows(data);
      })
      .catch((err) => {
        console.error('Error fetching live streaming catalog:', err);
      })
      .finally(() => {
        if (isMounted) setIsLoading(false);
      });

    return () => {
      isMounted = false;
    };
  }, []);

  // Continue watching row
  const continueWatchingItems = useMemo(() => {
    const pool = [...savedItems, ...rows.flatMap((r) => r.items)];
    const seen = new Set<string>();
    const res: MediaItem[] = [];
    for (const item of pool) {
      if (!seen.has(item.id) && (watchProgress[item.id] || 0) > 0) {
        seen.add(item.id);
        res.push(item);
      }
    }
    return res;
  }, [savedItems, rows, watchProgress]);

  // Filtered rows for rendering
  const displayedRows = useMemo(() => {
    if (searchQuery.trim()) {
      return [
        {
          id: 'search-results',
          title: `Search Results for "${searchQuery}" (${searchResults.length})`,
          items: searchResults,
        },
      ];
    }

    const baseRows = !expandedRows && rows.length > 7 ? rows.slice(0, 7) : rows;

    if (continueWatchingItems.length > 0) {
      return [
        {
          id: 'continue-watching',
          title: 'Continue Watching',
          items: continueWatchingItems,
        },
        ...baseRows,
      ];
    }

    return baseRows;
  }, [searchQuery, searchResults, rows, expandedRows, continueWatchingItems]);

  const carouselItems = useMemo(() => pickCarouselItems(rows), [rows]);

  return (
    <div className="toggle-box-app">
      {/* Prime Video Styled Top Navigation Bar */}
      <Navbar
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        watchlistCount={watchlist.length}
      />

      {/* Featured Spotlight Animated Hero Carousel */}
      {!searchQuery && !isLoading && carouselItems.length > 0 && (
        <HeroCarousel
          items={carouselItems}
          badgePrefix="Featured Spotlight"
        />
      )}

      {/* Main Content: Streaming Category Rows */}
      <main className="main-content home-main-content">
        {isLoading ? (
          <CategorySkeleton />
        ) : displayedRows.length === 0 ? (
          <CategoryEmptyState
            title={isSearching ? 'Searching live TMDB catalog…' : 'No titles found'}
            copy="Try searching for another movie or show title."
            showClear
            onClear={() => setSearchQuery('')}
          />
        ) : (
          displayedRows.map((row: CategoryRow) => (
            <MediaRow
              key={row.id}
              row={row}
              watchlist={watchlist}
              onToggleWatchlist={toggleWatchlist}
              onSelectMedia={(item) => router.push(`/detail/${item.id}`)}
            />
          ))
        )}

        {/* See more rows button matching reference */}
        {!expandedRows && rows.length > 7 && !searchQuery && !isLoading && (
          <div className="home-show-more">
            <button
              className="ref-see-more-btn"
              type="button"
              onClick={() => {
                setExpandedRows(true);
                triggerToast(`Loaded full catalog (${rows.length} categories)`);
              }}
            >
              See more
            </button>
          </div>
        )}
      </main>

      {/* Footer */}
      <Footer />

      {/* Tactile Feedback Toast Notification */}
      <Toast message={toastMessage} />
    </div>
  );
}
