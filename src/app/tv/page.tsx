'use client';

import React, { Suspense, useState, useEffect, useMemo } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import type { MediaItem, CategoryRow } from '@/types/media';
import { getLiveTvRows, searchTmdb } from '@/services/tmdb';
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

function TvPageContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const {
    watchlist,
    toggleWatchlist,
    toastMessage,
  } = useWatchlist();

  const [tvRows, setTvRows] = useState<CategoryRow[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const selectedGenre = searchParams.get('genre')?.trim() || '';

  const {
    query: searchQuery,
    setQuery: setSearchQuery,
    results: searchResults,
    isSearching,
  } = useDebouncedSearch<MediaItem>((q) => searchTmdb(q).then((res) => res.filter((i) => i.type === 'tv')));

  useEffect(() => {
    let isMounted = true;
    setIsLoading(true);

    getLiveTvRows()
      .then((rows) => {
        if (isMounted) setTvRows(rows);
      })
      .catch(console.error)
      .finally(() => {
        if (isMounted) setIsLoading(false);
      });

    return () => {
      isMounted = false;
    };
  }, []);

  const genreFilteredRows = useMemo(() => {
    if (!selectedGenre) return tvRows;

    return tvRows
      .map((row) => ({
        ...row,
        items: row.items.filter((item) => item.genre.includes(selectedGenre)),
      }))
      .filter((row) => row.items.length > 0);
  }, [tvRows, selectedGenre]);

  const carouselShows = useMemo(() => pickCarouselItems(genreFilteredRows), [genreFilteredRows]);

  const displayedRows = useMemo(() => {
    if (searchQuery.trim()) {
      return [
        {
          id: 'tv-search-results',
          title: `TV Show Results for "${searchQuery}" (${searchResults.length})`,
          items: searchResults,
        },
      ];
    }
    return genreFilteredRows;
  }, [searchQuery, searchResults, genreFilteredRows]);

  return (
    <div className="toggle-box-app">
      <Navbar
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        watchlistCount={watchlist.length}
      />

      {/* Featured TV Animated Hero Carousel */}
      {!searchQuery && !isLoading && carouselShows.length > 0 && (
        <HeroCarousel
          items={carouselShows}
          badgePrefix="Featured Series"
        />
      )}

      {/* Line Divider (replaces genre strip) */}
      {!searchQuery && !isLoading && carouselShows.length > 0 && (
        <div className="hero-section-divider" aria-hidden="true" />
      )}

      <main className="main-content">
        {isLoading ? (
          <CategorySkeleton />
        ) : displayedRows.length === 0 ? (
          <CategoryEmptyState
            title={
              isSearching
                ? 'Searching series...'
                : selectedGenre
                  ? `No matching ${selectedGenre.toLowerCase()} TV shows found`
                  : 'No matching TV shows found'
            }
            copy={
              selectedGenre
                ? 'Try another genre from the dropdown or browse all TV shows.'
                : 'Try searching for another show or title.'
            }
            showClear={!!searchQuery}
            onClear={() => setSearchQuery('')}
          />
        ) : (
          displayedRows.map((row) => (
            <MediaRow
              key={row.id}
              row={row}
              watchlist={watchlist}
              onToggleWatchlist={toggleWatchlist}
              onSelectMedia={(item) => router.push(`/detail/${item.id}`)}
            />
          ))
        )}
      </main>

      <Footer />
      <Toast message={toastMessage} />
    </div>
  );
}

export default function TvPage() {
  return (
    <Suspense fallback={null}>
      <TvPageContent />
    </Suspense>
  );
}
