'use client';

import { useEffect, useRef, useState } from 'react';

/**
 * Debounced TMDB-style search shared by the browse / movies / tv / anime catalog
 * pages. Previously every page re-implemented the exact same effect (clear on
 * empty query, 300ms debounce, loading flag).
 *
 * The fetcher is held in a ref so callers can pass an inline closure without
 * retriggering the effect on every render.
 */
export function useDebouncedSearch<T>(
  fetcher: (query: string) => Promise<T[]>,
  delay = 300
) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<T[]>([]);
  const [isSearching, setIsSearching] = useState(false);

  const fetcherRef = useRef(fetcher);
  fetcherRef.current = fetcher;

  useEffect(() => {
    if (!query.trim()) {
      setResults([]);
      setIsSearching(false);
      return;
    }

    let isCurrent = true;
    setIsSearching(true);
    const timeout = setTimeout(() => {
      fetcherRef.current(query)
        .then((res) => { if (isCurrent) setResults(res); })
        .catch((error) => {
          if (isCurrent) {
            console.error('Search failed:', error);
            setResults([]);
          }
        })
        .finally(() => { if (isCurrent) setIsSearching(false); });
    }, delay);

    return () => {
      isCurrent = false;
      clearTimeout(timeout);
    };
  }, [query, delay]);

  return { query, setQuery, results, isSearching };
}
