'use client';

import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import type { MediaItem } from '@/types/media';

export interface PlaybackPosition {
  time: number;
  duration: number;
  season: number;
  episode: number;
}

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
  playbackPositions: Record<string, PlaybackPosition>;
  savePlaybackPosition: (id: string, position: PlaybackPosition) => void;
  clearWatchlist: () => void;
  clearWatchProgress: () => void;
}

const WatchlistContext = createContext<WatchlistContextType | undefined>(undefined);

export const WatchlistProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [watchlist, setWatchlist] = useState<string[]>([]);
  const [savedItems, setSavedItems] = useState<MediaItem[]>([]);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [selectedMedia, setSelectedMedia] = useState<MediaItem | null>(null);
  const [watchProgress, setWatchProgress] = useState<Record<string, number>>({});
  const [playbackPositions, setPlaybackPositions] = useState<Record<string, PlaybackPosition>>({});

  // Load from localStorage on mount
  useEffect(() => {
    try {
      const stored = localStorage.getItem('togglebox_watchlist');
      const storedItems = localStorage.getItem('togglebox_saved_items');
      const storedProgress = localStorage.getItem('togglebox_watch_progress');

      if (stored) setWatchlist(JSON.parse(stored));
      if (storedItems) setSavedItems(JSON.parse(storedItems));
      if (storedProgress) setWatchProgress(JSON.parse(storedProgress));
      const positions = localStorage.getItem('togglebox_playback_positions');
      if (positions) setPlaybackPositions(JSON.parse(positions));
    } catch {
      // Ignore storage errors
    }
  }, []);

  const savePlaybackPosition = useCallback((id: string, position: PlaybackPosition) => {
    if (
      !Number.isFinite(position.time) ||
      !Number.isFinite(position.duration) ||
      position.duration <= 0
    )
      return;
    setPlaybackPositions((previous) => {
      const next = { ...previous, [id]: position };
      try {
        localStorage.setItem('togglebox_playback_positions', JSON.stringify(next));
      } catch {
        /* Storage unavailable */
      }
      return next;
    });
    setWatchProgress((previous) => {
      const next = {
        ...previous,
        [id]: Math.min(100, Math.max(0, (position.time / position.duration) * 100)),
      };
      try {
        localStorage.setItem('togglebox_watch_progress', JSON.stringify(next));
      } catch {
        /* Storage unavailable */
      }
      return next;
    });
  }, []);

  const triggerToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => {
      setToastMessage((curr) => (curr === msg ? null : curr));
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
    try {
      localStorage.removeItem('togglebox_watchlist');
      localStorage.removeItem('togglebox_saved_items');
    } catch {
      // Ignore
    }
    triggerToast('Library cleared');
  };

  const clearWatchProgress = () => {
    setWatchProgress({});
    setPlaybackPositions({});
    try {
      localStorage.removeItem('togglebox_watch_progress');
      localStorage.removeItem('togglebox_playback_positions');
    } catch {
      /* Storage unavailable */
    }
    triggerToast('Viewing progress cleared');
  };

  const toggleWatchlist = (item: MediaItem) => {
    const isPresent = watchlist.includes(item.id);
    let updatedList: string[];
    let updatedItems: MediaItem[];

    if (isPresent) {
      updatedList = watchlist.filter((id) => id !== item.id);
      updatedItems = savedItems.filter((it) => it.id !== item.id);
      triggerToast(`Removed "${item.title}" from Library`);
    } else {
      updatedList = [...watchlist, item.id];
      updatedItems = [...savedItems.filter((it) => it.id !== item.id), item];
      triggerToast(`Added "${item.title}" to Library`);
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
        playbackPositions,
        savePlaybackPosition,
        clearWatchlist,
        clearWatchProgress,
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
