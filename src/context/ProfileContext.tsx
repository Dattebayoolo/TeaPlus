'use client';

import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';

export const PROFILE_AVATARS = ['slate', 'violet', 'rose', 'teal', 'amber', 'blue'] as const;
export type ProfileAvatar = (typeof PROFILE_AVATARS)[number];
export const SUBTITLE_DEFAULTS = ['off', 'en', 'es', 'hi', 'ur', 'ar', 'fr'] as const;
export type SubtitleDefault = (typeof SUBTITLE_DEFAULTS)[number];
export type MotionPreference = 'system' | 'reduced' | 'full';
export type LibraryView = 'grid' | 'showcase';
export type LibrarySort = 'recent' | 'rating' | 'year' | 'alphabetical';
export interface ProfileSettings {
  name: string;
  avatar: ProfileAvatar;
  autoplayNext: boolean;
  defaultVolume: number;
  subtitleDefault: SubtitleDefault;
  motion: MotionPreference;
  libraryView: LibraryView;
  librarySort: LibrarySort;
}

export const DEFAULT_PROFILE: ProfileSettings = {
  name: 'Kazam Mahmood',
  avatar: 'slate',
  autoplayNext: true,
  defaultVolume: 1,
  subtitleDefault: 'off',
  motion: 'system',
  libraryView: 'grid',
  librarySort: 'recent',
};
const STORAGE_KEY = 'teaplus_profile_settings';

function parseProfile(raw: string | null): ProfileSettings {
  if (!raw) return DEFAULT_PROFILE;
  try {
    const value = JSON.parse(raw);
    return {
      name:
        typeof value.name === 'string' && value.name.trim()
          ? value.name.trim().slice(0, 60)
          : DEFAULT_PROFILE.name,
      avatar: PROFILE_AVATARS.includes(value.avatar) ? value.avatar : DEFAULT_PROFILE.avatar,
      autoplayNext:
        typeof value.autoplayNext === 'boolean' ? value.autoplayNext : DEFAULT_PROFILE.autoplayNext,
      defaultVolume:
        typeof value.defaultVolume === 'number' && Number.isFinite(value.defaultVolume)
          ? Math.max(0, Math.min(1, value.defaultVolume))
          : DEFAULT_PROFILE.defaultVolume,
      subtitleDefault: SUBTITLE_DEFAULTS.includes(value.subtitleDefault)
        ? value.subtitleDefault
        : DEFAULT_PROFILE.subtitleDefault,
      motion: ['system', 'reduced', 'full'].includes(value.motion)
        ? value.motion
        : DEFAULT_PROFILE.motion,
      libraryView: ['grid', 'showcase'].includes(value.libraryView)
        ? value.libraryView
        : DEFAULT_PROFILE.libraryView,
      librarySort: ['recent', 'rating', 'year', 'alphabetical'].includes(value.librarySort)
        ? value.librarySort
        : DEFAULT_PROFILE.librarySort,
    };
  } catch {
    return DEFAULT_PROFILE;
  }
}

export function profileInitials(name: string) {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => Array.from(part)[0] || '')
    .join('')
    .toUpperCase();
}

const ProfileContext = createContext<{
  profile: ProfileSettings;
  updateProfile: (profile: ProfileSettings) => void;
} | null>(null);

export function ProfileProvider({ children }: { children: React.ReactNode }) {
  const [profile, setProfile] = useState(DEFAULT_PROFILE);
  useEffect(() => {
    const sync = () => {
      try {
        setProfile(parseProfile(localStorage.getItem(STORAGE_KEY)));
      } catch {
        /* Storage unavailable */
      }
    };
    sync();
    const onStorage = (event: StorageEvent) => {
      if (event.key === STORAGE_KEY || event.key === null) sync();
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);
  useEffect(() => {
    document.documentElement.dataset.motion = profile.motion;
    return () => {
      delete document.documentElement.dataset.motion;
    };
  }, [profile.motion]);
  const updateProfile = useCallback((next: ProfileSettings) => {
    const normalized = parseProfile(JSON.stringify(next));
    setProfile(normalized);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(normalized));
    } catch {
      /* Storage unavailable */
    }
  }, []);
  return (
    <ProfileContext.Provider value={{ profile, updateProfile }}>{children}</ProfileContext.Provider>
  );
}

export function useProfile() {
  const context = useContext(ProfileContext);
  if (!context) throw new Error('useProfile must be used within ProfileProvider');
  return context;
}
