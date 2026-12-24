'use client';

import React, { createContext, useContext, useState, useEffect, useCallback, useRef } from 'react';
import type {
  ZangetsuSource,
  ZangetsuManifest,
  InstalledProvider,
  ProviderSearchResult,
  ProviderEpisode,
  ProviderVideoSource,
} from '@/types/provider';

const STORAGE_KEY_INSTALLED = 'tea_plus_installed_providers';
const STORAGE_KEY_CUSTOM_REPOS = 'tea_plus_custom_repos';
const STORAGE_KEY_DEFAULTS_SEEDED = 'tea_plus_defaults_seeded';
const STREAM_CACHE_STORAGE_KEY = 'tea_plus_stream_cache';

type CachedStream = { result: any; ts: number };

/**
 * Client-side stream result cache — avoids re-hitting the API for the same
 * title+episode. Backed by sessionStorage so results survive a page reload
 * (previously the cache was a plain in-memory Map that was wiped on refresh,
 * forcing expensive scraper re-runs for recently watched titles).
 */
let STREAM_RESULT_CACHE = new Map<string, CachedStream>();
let streamCacheHydrated = false;
const STREAM_CACHE_TTL = 1000 * 60 * 10; // 10 minutes

function hydrateStreamCache() {
  if (streamCacheHydrated) return;
  streamCacheHydrated = true;
  if (typeof window === 'undefined') return;
  try {
    const raw = window.sessionStorage.getItem(STREAM_CACHE_STORAGE_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw) as Record<string, CachedStream>;
    STREAM_RESULT_CACHE = new Map(Object.entries(parsed));
  } catch {
    STREAM_RESULT_CACHE = new Map();
  }
}

function persistStreamCache() {
  if (typeof window === 'undefined') return;
  try {
    const obj: Record<string, CachedStream> = {};
    for (const [key, value] of STREAM_RESULT_CACHE) obj[key] = value;
    window.sessionStorage.setItem(STREAM_CACHE_STORAGE_KEY, JSON.stringify(obj));
  } catch {
    // Ignore serialization / quota errors — the in-memory cache still works.
  }
}

function getCachedStream(key: string): CachedStream | null {
  hydrateStreamCache();
  const hit = STREAM_RESULT_CACHE.get(key);
  if (!hit) return null;
  if (Date.now() - hit.ts >= STREAM_CACHE_TTL) {
    STREAM_RESULT_CACHE.delete(key);
    return null;
  }
  return hit;
}

function setCachedStream(key: string, value: CachedStream) {
  hydrateStreamCache();
  STREAM_RESULT_CACHE.set(key, value);
  persistStreamCache();
}

function clearStreamCache() {
  STREAM_RESULT_CACHE = new Map();
  if (typeof window !== 'undefined') {
    try {
      window.sessionStorage.removeItem(STREAM_CACHE_STORAGE_KEY);
    } catch {
      // ignore
    }
  }
}

function streamCacheKey(providerId: string, title: string, type: 'movie' | 'tv', episode: number) {
  return `${providerId}::${type}::${title.toLowerCase().trim()}::${episode}`;
}

/** Pure persistence helper — never touches React state, safe to call from updaters. */
function persistInstalledProviders(updated: InstalledProvider[]) {
  try {
    localStorage.setItem(STORAGE_KEY_INSTALLED, JSON.stringify(updated));
  } catch (e) {
    console.warn('Failed to persist installed providers', e);
  }
}

interface ProviderContextValue {
  availableProviders: ZangetsuSource[];
  installedProviders: InstalledProvider[];
  isLoadingManifest: boolean;
  manifestInfo: ZangetsuManifest | null;
  customRepos: string[];
  installProvider: (source: ZangetsuSource) => void;
  uninstallProvider: (providerId: string) => void;
  toggleProvider: (providerId: string) => void;
  setDefaultProvider: (providerId: string) => void;
  addCustomRepo: (url: string) => Promise<{ ok: boolean; error?: string }>;
  removeCustomRepo: (url: string) => void;
  searchAcrossProviders: (
    query: string,
    type?: 'anime' | 'movie' | 'tv',
  ) => Promise<ProviderSearchResult[]>;
  getEpisodes: (providerId: string, url: string) => Promise<ProviderEpisode[]>;
  getVideoSources: (providerId: string, episodeUrl: string) => Promise<ProviderVideoSource[]>;
  resolveProviderStream: (
    providerId: string,
    title: string,
    type: 'movie' | 'tv',
    episodeNumber?: number,
  ) => Promise<{
    sources: ProviderVideoSource[];
    episodes: ProviderEpisode[];
    bestMatchTitle?: string;
  }>;
  /** Race all enabled providers in parallel — resolves with the first winner */
  resolveAllProviders: (
    title: string,
    type: 'movie' | 'tv',
    episodeNumber?: number,
    onProgress?: (providerId: string, index: number, total: number) => void,
    genres?: string[],
  ) => Promise<{
    sources: ProviderVideoSource[];
    episodes: ProviderEpisode[];
    providerId: string;
    bestMatchTitle?: string;
  } | null>;
  executeProvider: (providerId: string, method: string, args?: any[]) => Promise<any>;
}

const ProviderContext = createContext<ProviderContextValue | null>(null);

export const ProviderProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [availableProviders, setAvailableProviders] = useState<ZangetsuSource[]>([]);
  const [installedProviders, setInstalledProviders] = useState<InstalledProvider[]>([]);
  const [manifestInfo, setManifestInfo] = useState<ZangetsuManifest | null>(null);
  const [isLoadingManifest, setIsLoadingManifest] = useState(true);
  const [customRepos, setCustomRepos] = useState<string[]>([]);
  const catalogRef = useRef<{ installed: InstalledProvider[]; available: ZangetsuSource[] }>({
    installed: [],
    available: [],
  });

  useEffect(() => {
    catalogRef.current = { installed: installedProviders, available: availableProviders };
  }, [installedProviders, availableProviders]);

  // Load the official manifest, then every saved repository, and refresh installed scripts.
  useEffect(() => {
    let isMounted = true;
    setIsLoadingManifest(true);

    const readRepos = (): string[] => {
      try {
        const storedRepos = localStorage.getItem(STORAGE_KEY_CUSTOM_REPOS);
        const parsed = storedRepos ? JSON.parse(storedRepos) : [];
        return Array.isArray(parsed) ? parsed.filter((url) => typeof url === 'string') : [];
      } catch (e) {
        console.warn('Failed to parse custom repos from storage', e);
        return [];
      }
    };

    const load = async () => {
      const storedRepos = readRepos();
      if (isMounted) setCustomRepos(storedRepos);

      // Fetch the official manifest and every custom repository in parallel —
      // previously these ran sequentially, so total load time was the sum of
      // all network round-trips instead of the slowest single request.
      const [mainSettled, ...repoSettled] = await Promise.allSettled([
        fetch('/api/providers/manifest').then((res) => res.json()),
        ...storedRepos.map((repo) =>
          fetch(`/api/providers/manifest?repoUrl=${encodeURIComponent(repo)}`).then(
            async (res) => ({ ok: res.ok, data: await res.json(), repo }),
          ),
        ),
      ]);

      const main: ZangetsuManifest & { error?: string } =
        mainSettled.status === 'fulfilled' ? mainSettled.value : {};
      let sources: ZangetsuSource[] = Array.isArray(main.sources) ? main.sources : [];
      const warnings: string[] = [];
      if (main.manifestError) warnings.push(main.manifestError);

      for (let i = 0; i < storedRepos.length; i++) {
        const repo = storedRepos[i];
        const settled = repoSettled[i];
        if (settled.status !== 'fulfilled') {
          warnings.push(`Could not reload ${repo}`);
          continue;
        }
        const { ok, data } = settled.value;
        if (!ok || !Array.isArray(data.sources)) {
          warnings.push(data.error || `Could not reload ${repo}`);
          continue;
        }
        const existing = new Set(sources.map((source) => source.id));
        const incoming = (data.sources as ZangetsuSource[]).filter(
          (source) => !existing.has(source.id),
        );
        sources = [...sources, ...incoming];
      }

      if (!isMounted) return;

      setManifestInfo({
        name: main.name || 'Extensions',
        description: main.description || '',
        sources,
        resolvedManifestUrl: main.resolvedManifestUrl,
        usingFallback: Boolean(main.usingFallback),
        manifestError: warnings.filter(Boolean).join(' ') || undefined,
      });
      setAvailableProviders(sources);

      try {
        const stored = localStorage.getItem(STORAGE_KEY_INSTALLED);
        let next: InstalledProvider[] = [];
        if (stored) {
          const parsed: InstalledProvider[] = JSON.parse(stored);
          next = parsed
            .map((provider): InstalledProvider | null => {
              const fresh = sources.find((source) => source.id === provider.id);
              // Keep the installed copy when a manifest is temporarily unavailable.
              if (!fresh) return provider;
              return {
                ...fresh,
                installedAt: provider.installedAt,
                isEnabled: provider.isEnabled,
                isDefault: provider.isDefault,
              };
            })
            .filter((p): p is InstalledProvider => p !== null);
        }

        // Seed the official extensions once so titles are playable out of the
        // box. Guarded by a flag so a user who intentionally removes every
        // extension is not re-seeded on the next load.
        const alreadySeeded = localStorage.getItem(STORAGE_KEY_DEFAULTS_SEEDED);
        if (next.length === 0 && sources.length > 0 && !alreadySeeded) {
          next = sources
            .filter((source) => !source.nsfw)
            .map((source, index) => ({
              ...source,
              installedAt: Date.now(),
              isEnabled: true,
              isDefault: index === 0,
            }));
        }
        if (sources.length > 0) {
          localStorage.setItem(STORAGE_KEY_DEFAULTS_SEEDED, '1');
        }

        setInstalledProviders(next);
        localStorage.setItem(STORAGE_KEY_INSTALLED, JSON.stringify(next));
      } catch (e) {
        console.warn('Error reading installed providers', e);
      }
    };

    load()
      .catch((err) => console.error('Failed to load manifest', err))
      .finally(() => {
        if (isMounted) setIsLoadingManifest(false);
      });

    return () => {
      isMounted = false;
    };
  }, []);

  const installProvider = useCallback((source: ZangetsuSource) => {
    clearStreamCache();
    setInstalledProviders((prev) => {
      if (prev.some((p) => p.id === source.id)) return prev;
      const newProvider: InstalledProvider = {
        ...source,
        installedAt: Date.now(),
        isEnabled: true,
        isDefault: prev.length === 0,
      };
      const updated = [...prev, newProvider];
      persistInstalledProviders(updated);
      return updated;
    });
  }, []);

  const uninstallProvider = useCallback((providerId: string) => {
    clearStreamCache();
    setInstalledProviders((prev) => {
      const updated = prev.filter((p) => p.id !== providerId);
      persistInstalledProviders(updated);
      return updated;
    });
  }, []);

  const toggleProvider = useCallback((providerId: string) => {
    clearStreamCache();
    setInstalledProviders((prev) => {
      const updated = prev.map((p) =>
        p.id === providerId ? { ...p, isEnabled: !p.isEnabled } : p,
      );
      persistInstalledProviders(updated);
      return updated;
    });
  }, []);

  const setDefaultProvider = useCallback((providerId: string) => {
    setInstalledProviders((prev) => {
      const updated = prev.map((p) => ({
        ...p,
        isDefault: p.id === providerId,
      }));
      persistInstalledProviders(updated);
      return updated;
    });
  }, []);

  const addCustomRepo = useCallback(async (url: string) => {
    try {
      const res = await fetch(`/api/providers/manifest?repoUrl=${encodeURIComponent(url)}`);
      const data = await res.json();
      if (!res.ok || !Array.isArray(data.sources)) {
        return {
          ok: false,
          error: data.error || 'That repository did not return an extension list.',
        };
      }

      const canonical =
        typeof data.resolvedManifestUrl === 'string' ? data.resolvedManifestUrl : url;

      setCustomRepos((prev) => {
        if (prev.includes(canonical)) return prev;
        const next = [...prev, canonical];
        localStorage.setItem(STORAGE_KEY_CUSTOM_REPOS, JSON.stringify(next));
        return next;
      });

      setAvailableProviders((prev) => {
        const existingIds = new Set(prev.map((s) => s.id));
        const newSources = data.sources.filter((s: ZangetsuSource) => !existingIds.has(s.id));
        return [...prev, ...newSources];
      });

      return { ok: true };
    } catch (err) {
      console.error('Failed to add custom repo', err);
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Could not add that repository.',
      };
    }
  }, []);

  const removeCustomRepo = useCallback((url: string) => {
    setCustomRepos((prev) => {
      const next = prev.filter((repo) => repo !== url);
      localStorage.setItem(STORAGE_KEY_CUSTOM_REPOS, JSON.stringify(next));
      return next;
    });
    setAvailableProviders((prev) => prev.filter((source) => source.customRepoUrl !== url));
    setInstalledProviders((prev) => {
      const updated = prev.filter((provider) => provider.customRepoUrl !== url);
      try {
        localStorage.setItem(STORAGE_KEY_INSTALLED, JSON.stringify(updated));
      } catch (e) {
        console.warn('Failed to persist installed providers', e);
      }
      return updated;
    });
  }, []);

  const executeProvider = useCallback(
    async (providerId: string, method: string, args: any[] = []) => {
      const known =
        catalogRef.current.installed.find((provider) => provider.id === providerId) ||
        catalogRef.current.available.find((provider) => provider.id === providerId);
      const res = await fetch('/api/providers/execute', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          providerId,
          method,
          args,
          repoUrl: known?.customRepoUrl,
        }),
      });
      const data = await res.json();
      if (!data.success) {
        throw new Error(data.error || 'Provider execution failed');
      }
      return data.result;
    },
    [],
  );

  const searchAcrossProviders = useCallback(
    async (query: string, type?: 'anime' | 'movie' | 'tv'): Promise<ProviderSearchResult[]> => {
      const active = installedProviders.filter((p) => p.isEnabled);
      if (active.length === 0) return [];

      // Query active providers in parallel
      const promises = active.map(async (provider) => {
        try {
          const results = await executeProvider(provider.id, 'search', [query, 1]);
          if (!Array.isArray(results)) return [];
          return results.map((r: any) => ({
            id: r.id || r.url,
            title: r.title,
            url: r.url,
            cover: r.cover || r.poster,
            type: r.type || provider.type,
            sourceId: provider.id,
            sourceName: provider.name,
            year: r.year,
          }));
        } catch (err) {
          console.warn(`Search failed on provider ${provider.name}:`, err);
          return [];
        }
      });

      const allResults = await Promise.all(promises);
      return allResults.flat();
    },
    [installedProviders, executeProvider],
  );

  const getEpisodes = useCallback(
    async (providerId: string, url: string): Promise<ProviderEpisode[]> => {
      try {
        const eps = await executeProvider(providerId, 'getEpisodes', [url]);
        if (!Array.isArray(eps)) return [];
        return eps.map((ep: any, index: number) => ({
          id: ep.id || `ep-${index + 1}`,
          number: ep.number != null ? Number(ep.number) : index + 1,
          title: ep.title || `Episode ${ep.number || index + 1}`,
          url: ep.url,
          season: ep.season,
        }));
      } catch (err: any) {
        // getEpisodes failing is expected for movie providers — warn only
        console.warn(`[${providerId}] getEpisodes failed:`, err?.message ?? err);
        return [];
      }
    },
    [executeProvider],
  );

  const getVideoSources = useCallback(
    async (providerId: string, episodeUrl: string): Promise<ProviderVideoSource[]> => {
      try {
        const sources = await executeProvider(providerId, 'getVideoSources', [episodeUrl]);
        const provider = installedProviders.find((p) => p.id === providerId);
        if (!Array.isArray(sources)) return [];

        return sources.map((s: any) => {
          let playUrl = s.url;
          // If stream has headers, route through our stream proxy
          if (s.headers && Object.keys(s.headers).length > 0) {
            playUrl = `/api/providers/proxy?url=${encodeURIComponent(s.url)}&headers=${encodeURIComponent(
              JSON.stringify(s.headers),
            )}`;
          }

          return {
            url: playUrl,
            quality: s.quality || 'Auto',
            container: s.container || (playUrl.includes('.m3u8') ? 'hls' : 'mp4'),
            headers: s.headers,
            kind: s.kind,
            audioLang: s.audioLang,
            subtitles: s.subtitles || [],
            providerId,
            providerName: provider?.name || providerId,
            isExtension: true,
          };
        });
      } catch (err: any) {
        // Provider-level failure (no links, timeout) — warn only
        console.warn(`[${providerId}] getVideoSources failed:`, err?.message ?? err);
        return [];
      }
    },
    [installedProviders, executeProvider],
  );

  /**
   * Score how well a provider result title matches the query.
   * Returns 0–1 (1 = perfect match).
   */
  const titleScore = (query: string, candidate: string): number => {
    const norm = (s: string) =>
      s
        .toLowerCase()
        .replace(/[^\p{L}\p{N}\s]/gu, ' ')
        .trim();
    const q = norm(query);
    const c = norm(candidate);
    if (!q || !c) return 0;
    if (q === c) return 1;
    // Word-overlap ratio
    const qWords = new Set(q.split(/\s+/));
    const cWords = c.split(/\s+/);
    const hits = cWords.filter((w) => qWords.has(w)).length;
    return hits / Math.max(qWords.size, cWords.length, 1);
  };

  const resolveProviderStream = useCallback(
    async (
      providerId: string,
      title: string,
      type: 'movie' | 'tv',
      episodeNumber: number = 1,
    ): Promise<{
      sources: ProviderVideoSource[];
      episodes: ProviderEpisode[];
      bestMatchTitle?: string;
    }> => {
      // Check client-side cache first
      const cacheKey = streamCacheKey(providerId, title, type, episodeNumber);
      const cached = getCachedStream(cacheKey);
      if (cached) {
        return cached.result;
      }

      try {
        const results = await executeProvider(providerId, 'search', [title, 1]);
        if (!Array.isArray(results) || results.length === 0) {
          return { sources: [], episodes: [] };
        }

        // Pick the best title match rather than blindly taking results[0].
        // Providers sometimes return loosely ranked lists; a word-overlap score
        // ensures we pick the correct content when the top result is off.
        const scored = results
          .map((r: any) => ({ r, score: titleScore(title, r.title || '') }))
          .sort((a, b) => b.score - a.score);

        // Reject the entire provider result if no match is good enough.
        // A threshold of 0.4 means ≥40% word overlap — low enough for partial
        // titles ("Avengers" matching "Avengers: Endgame") but high enough to
        // reject anime providers returning completely unrelated content.
        const MIN_TITLE_SCORE = 0.4;
        if (scored[0].score < MIN_TITLE_SCORE) {
          return { sources: [], episodes: [] };
        }

        const match = scored[0].r;

        let eps: ProviderEpisode[] = [];
        let sources: ProviderVideoSource[] = [];

        try {
          eps = await getEpisodes(providerId, match.url);
        } catch (e) {
          // movie providers may not have getEpisodes — ignore
        }

        if (eps && eps.length > 0) {
          const targetEp = eps.find((e) => e.number === episodeNumber);
          if (!targetEp) return { sources: [], episodes: eps, bestMatchTitle: match.title };
          sources = await getVideoSources(providerId, targetEp.url);
        } else {
          sources = await getVideoSources(providerId, match.url);
        }

        const result = { sources, episodes: eps, bestMatchTitle: match.title };
        // Cache only when we have sources
        if (sources.length > 0) {
          setCachedStream(cacheKey, { result, ts: Date.now() });
        }
        return result;
      } catch (err: any) {
        // Provider-level failures ("no download links", timeout, etc.) are
        // expected outcomes — downgrade to warn to avoid console noise.
        console.warn(`[${providerId}] stream resolve failed:`, err?.message ?? err);
        return { sources: [], episodes: [] };
      }
    },
    [executeProvider, getEpisodes, getVideoSources],
  );

  /**
   * Race all enabled providers in parallel — calls onProgress for each attempt
   * and resolves as soon as the first provider returns sources.
   *
   * Fix: onProgress is fired via a side-effect tap that is independent of the
   * Promise.any race. Previously, Promise.any short-circuited as soon as the
   * first winner resolved, silently dropping onProgress calls for every other
   * provider still in flight — leaving their status pips permanently "pending".
   */
  const resolveAllProviders = useCallback(
    async (
      title: string,
      type: 'movie' | 'tv',
      episodeNumber: number = 1,
      onProgress?: (providerId: string, index: number, total: number) => void,
      genres: string[] = [],
    ): Promise<{
      sources: ProviderVideoSource[];
      episodes: ProviderEpisode[];
      providerId: string;
      bestMatchTitle?: string;
    } | null> => {
      // Detect anime content from TMDB genres so anime providers only run
      // when the content is actually anime (Animation genre).
      // Without this, anime providers query non-anime titles, find a loosely
      // named anime, and play the wrong content.
      const isAnimeContent = genres.some((g) => g.toLowerCase() === 'animation');

      const active = installedProviders.filter((p) => {
        if (!p.isEnabled) return false;
        // Anime-only providers: only include when the content is actually anime.
        // Previously only blocked for movies; now blocked for all non-anime
        // content (movies AND non-anime tv series like "Breaking Bad").
        if (p.type === 'anime' && !isAnimeContent) return false;
        return true;
      });
      if (active.length === 0) return null;

      const total = active.length;

      // For each provider, build two things:
      //  1. A side-effect promise that fires onProgress as soon as the provider
      //     finishes — completely decoupled from the race below.
      //  2. A "winner" promise that rejects (so Promise.any skips it) if the
      //     provider returned no sources, and resolves with the result otherwise.
      const winnerPromises = active.map((provider, index) => {
        const base = resolveProviderStream(provider.id, title, type, episodeNumber)
          .then((result) => {
            // Always notify progress immediately when this provider is done
            onProgress?.(provider.id, index, total);
            return result;
          })
          .catch(() => {
            // Provider threw — still notify progress
            onProgress?.(provider.id, index, total);
            return { sources: [] as ProviderVideoSource[], episodes: [] as ProviderEpisode[] };
          });

        // Expose a promise for the race: resolves only when sources were found,
        // otherwise rejects so Promise.any continues waiting for other providers.
        return base.then((result) => {
          if (result.sources && result.sources.length > 0) {
            return { ...result, providerId: provider.id };
          }
          throw new Error('no sources');
        });
      });

      try {
        return await Promise.any(winnerPromises);
      } catch {
        // AggregateError — all providers either failed or returned no sources
        return null;
      }
    },
    [installedProviders, resolveProviderStream],
  );

  return (
    <ProviderContext.Provider
      value={{
        availableProviders,
        installedProviders,
        isLoadingManifest,
        manifestInfo,
        customRepos,
        installProvider,
        uninstallProvider,
        toggleProvider,
        setDefaultProvider,
        addCustomRepo,
        removeCustomRepo,
        searchAcrossProviders,
        getEpisodes,
        getVideoSources,
        resolveProviderStream,
        resolveAllProviders,
        executeProvider,
      }}
    >
      {children}
    </ProviderContext.Provider>
  );
};

export const useProviders = () => {
  const context = useContext(ProviderContext);
  if (!context) {
    throw new Error('useProviders must be used within a ProviderProvider');
  }
  return context;
};
