'use client';

import React, { useState, useEffect, useRef } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  ToggleBoxLogo,
  SearchIcon,
  ListIcon,
  CheckIcon,
  SettingsIcon,
  BookmarkIcon,
  HelpIcon,
  LogoutIcon,
  SparklesIcon,
  PuzzleIcon,
} from './Icons';
import { SearchModal } from './SearchModal';
import { LanguageSelector } from './LanguageSelector';
import { useProviders } from '@/context/ProviderContext';

const genreDropdownItems = [
  {
    id: 'action',
    label: 'Action',
    href: '/genres/action',
    description: 'Blockbusters, chases, and big-screen adrenaline.',
  },
  {
    id: 'comedy',
    label: 'Comedy',
    href: '/genres/comedy',
    description: 'Light watches and easy picks for any night.',
  },
  {
    id: 'crime',
    label: 'Crime',
    href: '/genres/crime',
    description: 'Detectives, tension, and sharp mystery series.',
  },
  {
    id: 'drama',
    label: 'Drama',
    href: '/genres/drama',
    description: 'Character-led stories with high-stakes arcs.',
  },
  {
    id: 'scifi',
    label: 'Sci-Fi',
    href: '/genres/scifi',
    description: 'Future worlds, fantasy edges, and epic scale.',
  },
  {
    id: 'romance',
    label: 'Romance',
    href: '/genres/romance',
    description: 'Chemistry, longing, and modern love stories.',
  },
  {
    id: 'horror',
    label: 'Horror',
    href: '/genres/horror',
    description: 'Dark, tense, and built for late-night viewing.',
  },
  {
    id: 'family',
    label: 'Family',
    href: '/genres/family',
    description: 'Family-friendly picks and comfort watches.',
  },
  {
    id: 'docs',
    label: 'Docs',
    href: '/genres/docs',
    description: 'True stories, real people, and standout docs.',
  },
] as const;

const MEMBERSHIP_STORAGE_KEY = 'teaplus_membership';
const MEMBERSHIP_EVENT = 'teaplus-membership-change';

const readMembershipStatus = (): boolean => {
  try {
    return window.localStorage.getItem(MEMBERSHIP_STORAGE_KEY) === 'vip';
  } catch {
    return false;
  }
};

interface NavbarProps {
  searchQuery?: string;
  onSearchChange?: (q: string) => void;
  watchlistCount?: number;
}

export const Navbar: React.FC<NavbarProps> = ({
  searchQuery = '',
  onSearchChange,
  watchlistCount = 0,
}) => {
  const pathname = usePathname();
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [showProfileMenu, setShowProfileMenu] = useState(false);
  const [showGenresMenu, setShowGenresMenu] = useState(false);
  const [isSubscribed, setIsSubscribed] = useState(false);
  // v0.2: scroll shadow
  const [isScrolled, setIsScrolled] = useState(false);

  const profileRef = useRef<HTMLDivElement>(null);
  const genresRef = useRef<HTMLDivElement>(null);
  const genresTriggerRef = useRef<HTMLButtonElement>(null);
  const genresListRef = useRef<HTMLElement>(null);

  useEffect(() => {
    if (showGenresMenu) {
      const list = genresListRef.current;
      (
        list?.querySelector<HTMLAnchorElement>('a[aria-current="page"]') ??
        list?.querySelector<HTMLAnchorElement>('a')
      )?.focus({ preventScroll: true });
    }
  }, [showGenresMenu]);

  useEffect(() => {
    const handleScroll = () => setIsScrolled(window.scrollY > 60);
    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  // Click outside to close dropdown menus
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (profileRef.current && !profileRef.current.contains(e.target as Node)) {
        setShowProfileMenu(false);
      }
      if (genresRef.current && !genresRef.current.contains(e.target as Node)) {
        setShowGenresMenu(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Sync membership status with localStorage and cross-component/tab events
  useEffect(() => {
    setIsSubscribed(readMembershipStatus());

    const syncMembership = () => {
      setIsSubscribed(readMembershipStatus());
    };

    const handleStorage = (e: StorageEvent) => {
      if (e.key === null || e.key === MEMBERSHIP_STORAGE_KEY) {
        syncMembership();
      }
    };

    window.addEventListener(MEMBERSHIP_EVENT, syncMembership);
    window.addEventListener('storage', handleStorage);
    return () => {
      window.removeEventListener(MEMBERSHIP_EVENT, syncMembership);
      window.removeEventListener('storage', handleStorage);
    };
  }, []);

  const updateMembership = (nextSubscribed: boolean) => {
    setIsSubscribed(nextSubscribed);
    try {
      window.localStorage.setItem(MEMBERSHIP_STORAGE_KEY, nextSubscribed ? 'vip' : 'standard');
    } catch {
      // Ignore storage quota / private-mode errors
    }
    window.dispatchEvent(new Event(MEMBERSHIP_EVENT));
  };

  // Global keyboard shortcut to open search modal (Ctrl+K, Cmd+K, or '/') and Escape menus
  useEffect(() => {
    const handleGlobalKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (genresListRef.current?.contains(document.activeElement)) {
          genresTriggerRef.current?.focus();
        }
        setShowProfileMenu(false);
        setShowGenresMenu(false);
        return;
      }

      const activeEl = document.activeElement as HTMLElement;
      const isInput =
        activeEl &&
        (activeEl.tagName === 'INPUT' ||
          activeEl.tagName === 'TEXTAREA' ||
          activeEl.isContentEditable);

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setIsSearchOpen((prev) => !prev);
      } else if (e.key === '/' && !isInput && !e.metaKey && !e.ctrlKey) {
        e.preventDefault();
        setIsSearchOpen(true);
      }
    };

    window.addEventListener('keydown', handleGlobalKeyDown);
    return () => window.removeEventListener('keydown', handleGlobalKeyDown);
  }, []);

  const { installedProviders } = useProviders();
  const activeProvidersCount = installedProviders.filter((p) => p.isEnabled).length;

  const navLinks: { href: string; label: string; badge?: number; isNew?: boolean }[] = [
    { href: '/', label: 'Home' },
    { href: '/browse', label: 'Browse' },
    { href: '/movies', label: 'Movies' },
    { href: '/tv', label: 'TV Shows' },
    { href: '/anime', label: 'Anime' },
  ];

  return (
    <>
      <header className={`navbar-container${isScrolled ? ' scrolled' : ''}`}>
        <div className="navbar-left">
          {/* Brand Logo */}
          <Link href="/" className="brand-btn" title="Tea+ Home">
            <ToggleBoxLogo height={28} />
          </Link>

          {/* Navigation Links — Prime Video style */}
          <nav className="nav-links" aria-label="Main Navigation">
            {navLinks.map((link) => {
              const isActive =
                link.href === '/' ? pathname === '/' : pathname.startsWith(link.href);

              return (
                <Link
                  key={link.href}
                  href={link.href}
                  className={`nav-link${isActive ? ' nav-link-active' : ''}`}
                >
                  {link.label}
                  {link.isNew && <span className="navbar-new-tag">NEW</span>}
                  {link.badge !== undefined && (
                    <span className="navbar-extensions-badge">{link.badge}</span>
                  )}
                </Link>
              );
            })}
          </nav>
        </div>

        {/* Right Controls */}
        <div className="navbar-right">
          {/* Search Button */}
          <button
            className="icon-action-btn search-nav-btn"
            onClick={() => setIsSearchOpen(true)}
            title="Search"
            aria-label="Search"
            type="button"
          >
            <SearchIcon size={20} />
            <span className="search-nav-label">Search</span>
            <kbd className="search-nav-shortcut" aria-hidden="true">
              /
            </kbd>
          </button>

          {/* Language selector */}
          <LanguageSelector />

          {/* Genres menu */}
          <div className="dropdown-wrapper" ref={genresRef}>
            <button
              ref={genresTriggerRef}
              className={`icon-action-btn genre-apps-trigger${showGenresMenu ? ' is-active' : ''}`}
              title="Browse Genres"
              aria-label="Browse Genres"
              aria-controls={showGenresMenu ? 'genre-list' : undefined}
              aria-expanded={showGenresMenu}
              type="button"
              onClick={() => {
                setShowGenresMenu((prev) => !prev);
                setShowProfileMenu(false);
              }}
            >
              <ListIcon size={18} />
            </button>
            {showGenresMenu && (
              <nav
                id="genre-list"
                ref={genresListRef}
                className="genre-list-panel"
                aria-label="Browse by genre"
                onKeyDown={(event) => {
                  const links = Array.from(
                    event.currentTarget.querySelectorAll<HTMLAnchorElement>('a'),
                  );
                  const index = links.indexOf(document.activeElement as HTMLAnchorElement);
                  let next: number | undefined;
                  if (event.key === 'ArrowDown') next = (index + 1) % links.length;
                  if (event.key === 'ArrowUp') next = (index - 1 + links.length) % links.length;
                  if (event.key === 'Home') next = 0;
                  if (event.key === 'End') next = links.length - 1;
                  if (next !== undefined) {
                    event.preventDefault();
                    links[next]?.focus();
                  }
                }}
              >
                <p className="genre-list-label">Browse by genre</p>
                {genreDropdownItems.map((item) => (
                  <Link
                    key={item.id}
                    href={item.href}
                    className="genre-list-option"
                    aria-current={pathname === item.href ? 'page' : undefined}
                    onClick={() => setShowGenresMenu(false)}
                  >
                    {item.label}
                  </Link>
                ))}
              </nav>
            )}
          </div>

          {/* User profile avatar */}
          <div className="dropdown-wrapper" ref={profileRef}>
            <button
              className={`avatar-btn${showProfileMenu ? ' is-active' : ''}`}
              onClick={() => {
                setShowGenresMenu(false);
                setShowProfileMenu(!showProfileMenu);
              }}
              title="Profile & Settings"
              aria-label="Profile"
              aria-haspopup="menu"
              aria-expanded={showProfileMenu}
              type="button"
            >
              <div className="avatar-circle">
                <span className="avatar-initials">KM</span>
                <span className="avatar-status-dot" />
              </div>
            </button>
            {showProfileMenu && (
              <div className="dropdown-menu profile-menu">
                {/* Profile Header Card */}
                <div className="profile-header-card">
                  <div className="profile-avatar-large">
                    <span aria-hidden="true">KM</span>
                  </div>
                  <div className="profile-details">
                    <span className="profile-eyebrow">Account</span>
                    <strong className="profile-name">Kazam Mahmood</strong>
                    <div className="profile-status-pill">
                      <span className="status-indicator-green" />
                      <span>Primary Profile</span>
                    </div>
                  </div>
                </div>

                {/* Membership Plan — Prime-style subtle row */}
                <div className={`profile-tier-card ${isSubscribed ? 'is-vip' : 'is-free'}`}>
                  <div className="tier-card-left">
                    <SparklesIcon size={16} className="tier-icon-inline" />
                    <div className="tier-text">
                      <span className="tier-title">
                        {isSubscribed ? 'Tea+ Member' : 'Standard Pass'}
                      </span>
                      <span className="tier-desc">
                        {isSubscribed ? 'Ultra HD 4K • Dolby Atmos' : 'Free Preview Mode'}
                      </span>
                    </div>
                  </div>
                  <button
                    type="button"
                    className="tier-toggle-btn"
                    onClick={() => updateMembership(!isSubscribed)}
                    title={isSubscribed ? 'Active membership' : 'Upgrade membership'}
                  >
                    {isSubscribed ? 'Active' : 'Upgrade'}
                  </button>
                </div>

                <div className="menu-divider" />

                {/* Navigation Items — plain text rows, inline icons (Prime style) */}
                <div className="dropdown-items-group">
                  <span className="profile-group-label">Quick links</span>
                  <Link
                    href="/mystuff"
                    className="dropdown-item profile-nav-item"
                    onClick={() => setShowProfileMenu(false)}
                  >
                    <BookmarkIcon size={17} className="profile-nav-icon" />
                    <span className="item-label">My Watchlist</span>
                    {watchlistCount > 0 && (
                      <span className="item-counter-badge">{watchlistCount}</span>
                    )}
                  </Link>

                  <Link
                    href="/providers"
                    className="dropdown-item profile-nav-item"
                    onClick={() => setShowProfileMenu(false)}
                  >
                    <PuzzleIcon size={17} className="profile-nav-icon" />
                    <span className="item-label">Extensions</span>
                    {activeProvidersCount > 0 && (
                      <span className="item-counter-badge">{activeProvidersCount}</span>
                    )}
                  </Link>

                  <Link
                    href="/providers"
                    className="dropdown-item profile-nav-item"
                    onClick={() => setShowProfileMenu(false)}
                  >
                    <SettingsIcon size={17} className="profile-nav-icon" />
                    <span className="item-label">Account &amp; Settings</span>
                  </Link>

                  <Link
                    href="/#faq"
                    className="dropdown-item profile-nav-item"
                    onClick={() => setShowProfileMenu(false)}
                  >
                    <HelpIcon size={17} className="profile-nav-icon" />
                    <span className="item-label">Help &amp; Support</span>
                  </Link>
                </div>

                <div className="menu-divider" />

                {/* Sign out */}
                <button
                  className="dropdown-item profile-nav-item sign-out-item"
                  onClick={() => {
                    updateMembership(false);
                    setShowProfileMenu(false);
                  }}
                  type="button"
                >
                  <LogoutIcon size={17} className="profile-nav-icon" />
                  <span className="item-label">Sign Out</span>
                </button>
              </div>
            )}
          </div>

          {/* Join Tea+ CTA — v0.2 gradient */}
          <button
            className={`join-prime-btn${isSubscribed ? ' subscribed' : ''}`}
            onClick={() => updateMembership(!isSubscribed)}
            type="button"
          >
            {isSubscribed ? (
              <>
                <CheckIcon size={15} /> Member
              </>
            ) : (
              'Join Tea+'
            )}
          </button>
        </div>
      </header>

      {/* Cinematic Big Search Popup Modal */}
      <SearchModal
        isOpen={isSearchOpen}
        onClose={() => setIsSearchOpen(false)}
        searchQuery={searchQuery}
        onSearchChange={onSearchChange}
      />
    </>
  );
};
