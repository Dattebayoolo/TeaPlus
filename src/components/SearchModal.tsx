'use client';

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import type { MediaItem } from '@/types/media';
import { searchTmdb } from '@/services/tmdb';
import { useWatchlist } from '@/context/WatchlistContext';
import {
  SearchIcon,
  CloseIcon,
  PlusIcon,
  CheckIcon,
  ThumbsUpIcon,
} from './Icons';
import '@/styles/search-panel.css';

interface SearchModalProps {
  isOpen: boolean;
  onClose: () => void;
  searchQuery?: string;
  onSearchChange?: (q: string) => void;
}

export function SearchModal({
  isOpen,
  onClose,
  searchQuery = '',
  onSearchChange,
}: SearchModalProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const { toggleWatchlist, isInWatchlist } = useWatchlist();
  const [query, setQuery] = useState(searchQuery);
  const [results, setResults] = useState<MediaItem[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [failed, setFailed] = useState(false);
  const [likedIds, setLikedIds] = useState<Set<string>>(new Set());

  useEffect(() => {
    if (!isOpen) return;
    const previousFocus = document.activeElement as HTMLElement | null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    inputRef.current?.focus();
    return () => {
      document.body.style.overflow = previousOverflow;
      previousFocus?.focus({ preventScroll: true });
    };
  }, [isOpen]);

  useEffect(() => {
    if (isOpen) setQuery(searchQuery);
  }, [isOpen, searchQuery]);

  useEffect(() => {
    if (!isOpen) return;
    const trimmed = query.trim();
    if (!trimmed) {
      setResults([]);
      setIsSearching(false);
      setFailed(false);
      return;
    }
    let active = true;
    setIsSearching(true);
    setFailed(false);
    const timer = setTimeout(() => {
      searchTmdb(trimmed)
        .then((items) => {
          if (active) setResults(items);
        })
        .catch(() => {
          if (active) {
            setResults([]);
            setFailed(true);
          }
        })
        .finally(() => {
          if (active) setIsSearching(false);
        });
    }, 220);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [query, isOpen]);

  const updateQuery = (value: string) => {
    setQuery(value);
    onSearchChange?.(value);
  };

  const toggleLike = (id: string) => {
    setLikedIds((previous) => {
      const next = new Set(previous);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  if (!isOpen) return null;

  return (
    <div
      className="search-panel-overlay"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        className="search-panel"
        role="dialog"
        aria-modal="true"
        aria-label="Search catalog"
        ref={panelRef}
        onKeyDown={(event) => {
          if (event.key === 'Escape') {
            event.preventDefault();
            onClose();
          }
          if (event.key === 'Tab') {
            const elements = Array.from(
              panelRef.current?.querySelectorAll<HTMLElement>(
                'a[href], button:not([disabled]), input:not([disabled])',
              ) ?? [],
            );
            const first = elements[0];
            const last = elements[elements.length - 1];
            if (event.shiftKey && document.activeElement === first) {
              event.preventDefault();
              last?.focus();
            } else if (!event.shiftKey && document.activeElement === last) {
              event.preventDefault();
              first?.focus();
            }
          }
        }}
      >
        <div className="search-panel-field">
          <SearchIcon size={21} />
          <input
            ref={inputRef}
            type="search"
            value={query}
            onChange={(event) => updateQuery(event.target.value)}
            placeholder="Search titles, people, or genres…"
            aria-label="Search catalog"
            autoComplete="off"
            spellCheck={false}
          />
          {isSearching ? (
            <span className="search-panel-spinner" aria-label="Searching" />
          ) : query ? (
            <button
              type="button"
              className="search-panel-clear"
              aria-label="Clear search"
              onClick={() => {
                updateQuery('');
                inputRef.current?.focus();
              }}
            >
              <CloseIcon size={15} />
            </button>
          ) : (
            <kbd>Esc</kbd>
          )}
          <button
            className="search-panel-close"
            type="button"
            onClick={onClose}
            aria-label="Close search"
          >
            <CloseIcon size={18} />
          </button>
        </div>

        <div className="search-panel-body" aria-live="polite">
          {!query.trim() ? null : isSearching ? (
            <p className="search-panel-message">Searching catalog…</p>
          ) : failed ? (
            <p className="search-panel-message">
              Search is unavailable right now. Try again shortly.
            </p>
          ) : results.length ? (
            <>
              <p className="search-panel-label">Results · {results.length} titles</p>
              <ul className="search-panel-results">
                {results.map((item) => (
                  <li key={item.id} className="search-panel-result">
                    <Link
                      href={`/detail/${item.id}`}
                      onClick={onClose}
                      className="search-panel-result-link"
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={item.posterUrl || item.backdropUrl}
                        alt=""
                        width={44}
                        height={62}
                        loading="lazy"
                      />
                      <span>
                        <strong>{item.title}</strong>
                        <small>
                          {item.year} · {item.type === 'movie' ? 'Movie' : 'TV show'}
                          {item.genre[0] ? ` · ${item.genre[0]}` : ''}
                        </small>
                      </span>
                    </Link>
                    <button
                      type="button"
                      className="search-result-action"
                      aria-label={
                        isInWatchlist(item.id)
                          ? `Remove ${item.title} from watchlist`
                          : `Save ${item.title} to watchlist`
                      }
                      aria-pressed={isInWatchlist(item.id)}
                      onClick={() => toggleWatchlist(item)}
                    >
                      {isInWatchlist(item.id) ? <CheckIcon size={17} /> : <PlusIcon size={17} />}
                    </button>
                    <button
                      type="button"
                      className="search-result-action"
                      aria-label={`Like ${item.title}`}
                      aria-pressed={likedIds.has(item.id)}
                      onClick={() => toggleLike(item.id)}
                    >
                      <ThumbsUpIcon size={16} />
                    </button>
                  </li>
                ))}
              </ul>
            </>
          ) : (
            <div className="search-panel-message">
              <strong>No titles found</strong>
              <p>Try another spelling or a different title.</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
