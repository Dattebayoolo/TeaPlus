'use client';

import React, { Suspense, useState, useEffect, useMemo } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import type { MediaItem, CategoryRow } from '@/types/media';
import { getLiveMovieRows, searchTmdb } from '@/services/tmdb';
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

function MoviesPageContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const {
    watchlist,
    toggleWatchlist,
    toastMessage,
  } = useWatchlist();

  const [movieRows, setMovieRows] = useState<CategoryRow[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const selectedGenre = searchParams.get('genre')?.trim() || '';

  const {
    query: searchQuery,
    setQuery: setSearchQuery,
    results: searchResults,
    isSearching,
  } = useDebouncedSearch<MediaItem>((q) => searchTmdb(q).then((res) => res.filter((i) => i.type === 'movie')));

  useEffect(() => {
    let isMounted = true;
    setIsLoading(true);

    getLiveMovieRows()
      .then((rows) => {
        if (isMounted) setMovieRows(rows);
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
    if (!selectedGenre) return movieRows;

    return movieRows
      .map((row) => ({
        ...row,
        items: row.items.filter((item) => item.genre.includes(selectedGenre)),
      }))
      .filter((row) => row.items.length > 0);
  }, [movieRows, selectedGenre]);

  const carouselMovies = useMemo(() => pickCarouselItems(genreFilteredRows), [genreFilteredRows]);

  const displayedRows = useMemo(() => {
    if (searchQuery.trim()) {
      return [
        {
          id: 'movie-search-results',
          title: `Movie Results for "${searchQuery}" (${searchResults.length})`,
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

      {/* Featured Movie Animated Hero Carousel */}
      {!searchQuery && !isLoading && carouselMovies.length > 0 && (
        <HeroCarousel
          items={carouselMovies}
          badgePrefix="Featured Movie"
        />
      )}

      {/* Line Divider (replaces genre strip) */}
      {!searchQuery && !isLoading && carouselMovies.length > 0 && (
        <div className="hero-section-divider" aria-hidden="true" />
      )}

      <main className="main-content">
        {isLoading ? (
          <CategorySkeleton />
        ) : displayedRows.length === 0 ? (
          <CategoryEmptyState
            title={
              isSearching
                ? 'Searching movies...'
                : selectedGenre
                  ? `No matching ${selectedGenre.toLowerCase()} movies found`
                  : 'No matching movies found'
            }
            copy={
              selectedGenre
                ? 'Try another genre from the dropdown or browse all movies.'
                : 'Try searching for another movie title.'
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

export default function MoviesPage() {
  return (
    <Suspense fallback={null}>
      <MoviesPageContent />
    </Suspense>
  );
}
