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
export function useDebouncedSearch<T>(fetcher: (query: string) => Promise<T[]>, delay = 300) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<T[]>([]);
  const [isSearching, setIsSearching] = useState(false);

  const fetcherRef = useRef(fetcher);
  useEffect(() => {
    fetcherRef.current = fetcher;
  }, [fetcher]);

  useEffect(() => {
    if (!query.trim()) {
      setResults([]);
      setIsSearching(false);
      return;
    }

    setIsSearching(true);
    let active = true;
    const timeout = setTimeout(() => {
      fetcherRef
        .current(query)
        .then((res) => {
          if (active) setResults(res);
        })
        .catch(console.error)
        .finally(() => {
          if (active) setIsSearching(false);
        });
    }, delay);

    return () => {
      active = false;
      clearTimeout(timeout);
    };
  }, [query, delay]);

  return { query, setQuery, results, isSearching };
}
