'use client';

import React, { createContext, useContext, useState, useEffect, useRef } from 'react';
import type { MediaItem } from '@/types/media';

interface WatchlistContextType {
  watchlist: string[];
  savedItems: MediaItem[];
  toggleWatchlist: (item: MediaItem) => void;
  isInWatchlist: (id: string) => boolean;
  toastMessage: string | null;
  triggerToast: (msg: string) => void;
  selectedMedia: MediaItem | null;
  setSelectedMedia: (item: MediaItem | null) => void;
  watchProgress: Record<string, number>;
  updateWatchProgress: (id: string, percent: number) => void;
  clearWatchlist: () => void;
}

const WatchlistContext = createContext<WatchlistContextType | undefined>(undefined);

export const WatchlistProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [watchlist, setWatchlist] = useState<string[]>([]);
  const [savedItems, setSavedItems] = useState<MediaItem[]>([]);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [selectedMedia, setSelectedMedia] = useState<MediaItem | null>(null);
  const [watchProgress, setWatchProgress] = useState<Record<string, number>>({});
  const toastTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Load from localStorage on mount
  useEffect(() => {
    try {
      const stored = localStorage.getItem('togglebox_watchlist');
      const storedItems = localStorage.getItem('togglebox_saved_items');
      const storedProgress = localStorage.getItem('togglebox_watch_progress');

      if (stored) {
        const parsed: unknown = JSON.parse(stored);
        if (Array.isArray(parsed)) {
          setWatchlist(parsed.filter((id): id is string => typeof id === 'string'));
        }
      }
      if (storedItems) {
        const parsed: unknown = JSON.parse(storedItems);
        if (Array.isArray(parsed)) {
          setSavedItems(parsed.filter(
            (item): item is MediaItem =>
              !!item &&
              typeof item === 'object' &&
              typeof (item as MediaItem).id === 'string' &&
              typeof (item as MediaItem).title === 'string'
          ));
        }
      }
      if (storedProgress) {
        const parsed: unknown = JSON.parse(storedProgress);
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          const safeProgress: Record<string, number> = {};
          for (const [id, value] of Object.entries(parsed)) {
            if (typeof value === 'number' && Number.isFinite(value)) {
              safeProgress[id] = Math.min(100, Math.max(0, value));
            }
          }
          setWatchProgress(safeProgress);
        }
      }
    } catch {
      // Ignore storage errors
    }
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimeoutRef.current) clearTimeout(toastTimeoutRef.current);
    };
  }, []);

  const triggerToast = (msg: string) => {
    if (toastTimeoutRef.current) clearTimeout(toastTimeoutRef.current);
    setToastMessage(msg);
    toastTimeoutRef.current = setTimeout(() => {
      setToastMessage((curr) => (curr === msg ? null : curr));
      toastTimeoutRef.current = null;
    }, 2800);
  };

  const updateWatchProgress = (id: string, percent: number) => {
    setWatchProgress((prev) => {
      const updated = { ...prev, [id]: Math.min(100, Math.max(0, percent)) };
      try {
        localStorage.setItem('togglebox_watch_progress', JSON.stringify(updated));
      } catch {
        // Ignore
      }
      return updated;
    });
  };

  const clearWatchlist = () => {
    setWatchlist([]);
    setSavedItems([]);
    setWatchProgress({});
    try {
      localStorage.removeItem('togglebox_watchlist');
      localStorage.removeItem('togglebox_saved_items');
      localStorage.removeItem('togglebox_watch_progress');
    } catch {
      // Ignore
    }
    triggerToast('Watchlist cleared');
  };

  const toggleWatchlist = (item: MediaItem) => {
    const isPresent = watchlist.includes(item.id);
    let updatedList: string[];
    let updatedItems: MediaItem[];

    if (isPresent) {
      updatedList = watchlist.filter((id) => id !== item.id);
      updatedItems = savedItems.filter((it) => it.id !== item.id);
      triggerToast(`Removed "${item.title}" from Watchlist`);
    } else {
      updatedList = [...watchlist, item.id];
      updatedItems = [...savedItems.filter((it) => it.id !== item.id), item];
      triggerToast(`Added "${item.title}" to Watchlist`);
    }

    setWatchlist(updatedList);
    setSavedItems(updatedItems);

    try {
      localStorage.setItem('togglebox_watchlist', JSON.stringify(updatedList));
      localStorage.setItem('togglebox_saved_items', JSON.stringify(updatedItems));
    } catch {
      // Ignore storage errors
    }
  };

  const isInWatchlist = (id: string) => watchlist.includes(id);

  return (
    <WatchlistContext.Provider
      value={{
        watchlist,
        savedItems,
        toggleWatchlist,
        isInWatchlist,
        toastMessage,
        triggerToast,
        selectedMedia,
        setSelectedMedia,
        watchProgress,
        updateWatchProgress,
        clearWatchlist,
      }}
    >
      {children}
    </WatchlistContext.Provider>
  );
};

export const useWatchlist = () => {
  const context = useContext(WatchlistContext);
  if (!context) {
    throw new Error('useWatchlist must be used within a WatchlistProvider');
  }
  return context;
};
