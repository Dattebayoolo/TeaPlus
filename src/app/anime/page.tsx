'use client';

import React, { Suspense, useState, useEffect, useMemo } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import type { MediaItem, CategoryRow } from '@/types/media';
import { getLiveAnimeRows, searchAnime } from '@/services/tmdb';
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

function AnimePageContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { watchlist, toggleWatchlist, toastMessage } = useWatchlist();

  const [animeRows, setAnimeRows] = useState<CategoryRow[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const selectedGenre = searchParams.get('genre')?.trim() || '';

  const {
    query: searchQuery,
    setQuery: setSearchQuery,
    results: searchResults,
    isSearching,
  } = useDebouncedSearch<MediaItem>((q) => searchAnime(q));

  useEffect(() => {
    let isMounted = true;
    setIsLoading(true);

    getLiveAnimeRows()
      .then((rows) => {
        if (isMounted) setAnimeRows(rows);
      })
      .catch((err) => {
        console.error('Failed to load anime rows:', err);
      })
      .finally(() => {
        if (isMounted) setIsLoading(false);
      });

    return () => {
      isMounted = false;
    };
  }, []);

  const genreFilteredRows = useMemo(() => {
    if (!selectedGenre) return animeRows;

    return animeRows
      .map((row) => ({
        ...row,
        items: row.items.filter((item) =>
          item.genre.some((g) => g.toLowerCase() === selectedGenre.toLowerCase())
        ),
      }))
      .filter((row) => row.items.length > 0);
  }, [animeRows, selectedGenre]);

  const carouselAnime = useMemo(() => pickCarouselItems(genreFilteredRows), [genreFilteredRows]);

  const displayedRows = useMemo(() => {
    if (searchQuery.trim()) {
      return [
        {
          id: 'anime-search-results',
          title: `Anime Results for "${searchQuery}" (${searchResults.length})`,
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

      {/* Featured Anime Animated Hero Carousel */}
      {!searchQuery && !isLoading && carouselAnime.length > 0 && (
        <HeroCarousel
          items={carouselAnime}
          badgePrefix="Featured Anime"
        />
      )}

      {/* Line Divider */}
      {!searchQuery && !isLoading && carouselAnime.length > 0 && (
        <div className="hero-section-divider" aria-hidden="true" />
      )}

      <main className="main-content">
        {isLoading ? (
          <CategorySkeleton />
        ) : displayedRows.length === 0 ? (
          <CategoryEmptyState
            title={
              isSearching
                ? 'Searching anime...'
                : selectedGenre
                  ? `No matching ${selectedGenre.toLowerCase()} anime found`
                  : 'No matching anime found'
            }
            copy={
              selectedGenre
                ? 'Try another genre from the dropdown or browse all anime.'
                : 'Try searching for another anime title.'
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

export default function AnimePage() {
  return (
    <Suspense fallback={null}>
      <AnimePageContent />
    </Suspense>
  );
}
