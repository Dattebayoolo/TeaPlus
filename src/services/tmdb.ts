import type {
  MediaItem,
  CategoryRow,
  EpisodeItem,
  MediaCredits,
  BadgeType,
  FullMediaDetail,
} from '@/types/media';
import { DUPAHIYA_RECOMMENDATIONS } from '@/data/fallbackMedia';
import { DEFAULT_LANGUAGE_CODE, findLanguage } from '@/data/languages';

// TMDB API key is injected via NEXT_PUBLIC_TMDB_API_KEY or TMDB_API_KEY.
const TMDB_API_KEY =
  process.env.NEXT_PUBLIC_TMDB_API_KEY ||
  process.env.TMDB_API_KEY ||
  'aa2cc9486c0a47e331576c9a49f07050';
const BASE_URL = 'https://api.themoviedb.org/3';
const IMAGE_BASE_W780 = 'https://image.tmdb.org/t/p/w780';
const IMAGE_BASE_W500 = 'https://image.tmdb.org/t/p/w500';
const IMAGE_BASE_W300 = 'https://image.tmdb.org/t/p/w300';

/** Display name → TMDB region code, shared by the home and Top-10 fetchers. */
const REGION_CODES: Record<string, string> = {
  Pakistan: 'PK',
  'United States': 'US',
  'United Kingdom': 'GB',
  Global: '',
  India: 'IN',
};

const GENRE_MAP: Record<number, string> = {
  28: 'Action',
  12: 'Adventure',
  16: 'Animation',
  35: 'Comedy',
  80: 'Crime',
  99: 'Documentary',
  18: 'Drama',
  10751: 'Family',
  14: 'Fantasy',
  36: 'History',
  27: 'Horror',
  10402: 'Music',
  9648: 'Mystery',
  10749: 'Romance',
  878: 'Sci-Fi',
  10770: 'TV Movie',
  53: 'Thriller',
  10752: 'War',
  37: 'Western',
  10759: 'Action & Adventure',
  10762: 'Kids',
  10763: 'News',
  10764: 'Reality',
  10765: 'Sci-Fi & Fantasy',
  10766: 'Soap',
  10767: 'Talk',
  10768: 'War & Politics',
};

// Helper: Transform raw TMDB response to MediaItem
function formatTmdbItem(
  raw: any,
  forcedType?: 'movie' | 'tv',
  rank?: number,
  customBadge?: BadgeType,
): MediaItem {
  const isMovie = forcedType
    ? forcedType === 'movie'
    : raw.title !== undefined || raw.media_type === 'movie';
  const type: 'movie' | 'tv' = isMovie ? 'movie' : 'tv';
  const title = raw.title || raw.name || raw.original_title || raw.original_name || 'Untitled';
  const releaseDate = raw.release_date || raw.first_air_date || '';
  const year = releaseDate ? new Date(releaseDate).getFullYear() : 2025;

  const genres: string[] = (raw.genre_ids || [])
    .map((gid: number) => GENRE_MAP[gid])
    .filter(Boolean)
    .slice(0, 3);

  if (genres.length === 0) {
    genres.push(type === 'movie' ? 'Feature Film' : 'TV Series');
  }

  // Derive badge if not provided
  let badge = customBadge;
  if (!badge) {
    if (rank) {
      badge = 'TOP 10';
    } else if (raw.popularity > 600) {
      badge = type === 'movie' ? 'NEW MOVIE' : 'NEW SEASON';
    } else if (raw.vote_average >= 8.0) {
      badge = 'MOST LIKED';
    } else if (
      releaseDate &&
      new Date(releaseDate).getTime() > Date.now() - 90 * 24 * 60 * 60 * 1000
    ) {
      badge = type === 'movie' ? 'NEW MOVIE' : 'RECENTLY ADDED';
    }
  }

  const backdropPath = raw.backdrop_path || raw.poster_path;
  const posterPath = raw.poster_path || raw.backdrop_path;

  const backdropUrl = backdropPath
    ? `${IMAGE_BASE_W780}${backdropPath}`
    : 'https://images.unsplash.com/photo-1489599849927-2ee91cede3ba?q=80&w=780&auto=format&fit=crop';

  const posterUrl = posterPath ? `${IMAGE_BASE_W500}${posterPath}` : backdropUrl;

  const voteAvg = raw.vote_average || 7.0;
  const matchScore = Math.min(99, Math.max(82, Math.round(voteAvg * 10) + 5));

  const rating = raw.adult ? '18+' : voteAvg >= 8.0 ? '16+' : voteAvg >= 7.0 ? '13+' : 'All';

  const isAnime =
    ((raw.genre_ids || []).includes(16) || genres.includes('Animation')) &&
    (raw.original_language === 'ja' || (raw.origin_country || []).includes('JP'));

  let duration = raw.duration;
  if (!duration) {
    if (type === 'movie') {
      if (raw.runtime) {
        const h = Math.floor(raw.runtime / 60);
        const m = raw.runtime % 60;
        duration = h > 0 ? (m > 0 ? `${h}h ${m}m` : `${h}h`) : `${m}m`;
      } else {
        duration = '2h 14m';
      }
    } else {
      if (raw.number_of_seasons) {
        duration = `${raw.number_of_seasons} Season${raw.number_of_seasons > 1 ? 's' : ''}`;
      } else {
        duration = 'Season 1';
      }
    }
  }

  return {
    id: `${type}-${raw.id}`,
    tmdbId: raw.id,
    title,
    subtitle: raw.tagline || (genres[0] ? `${genres[0]} • ${year}` : undefined),
    badge,
    rating,
    duration,
    year,
    genre: genres,
    quality: ['4K UHD', 'HDR', '5.1 Audio'],
    synopsis: raw.overview || 'No synopsis available for this title.',
    backdropUrl,
    posterUrl,
    type,
    rank,
    isOriginal: raw.vote_count > 1000,
    isAnime,
    matchScore,
    voteAverage: voteAvg,
  };
}

/**
 * Shared row builder: turns a raw TMDB `results` array into MediaItems.
 * Drops entries without backdrop artwork, caps the row length, and applies an
 * optional static or per-index badge. Replaces the repeated
 * `.filter(backdrop_path).slice(n).map(formatTmdbItem)` blocks used by every
 * row fetcher.
 */
function buildRow(
  results: any[] | undefined,
  type: 'movie' | 'tv',
  badge?: BadgeType | ((idx: number) => BadgeType | undefined),
  limit = 10,
): MediaItem[] {
  return (results || [])
    .filter((i: any) => i.backdrop_path)
    .slice(0, limit)
    .map((i: any, idx: number) =>
      formatTmdbItem(i, type, undefined, typeof badge === 'function' ? badge(idx) : badge),
    );
}

// High-performance client-side memory cache with TTL & in-flight promise de-duplication
const TMDB_CACHE = new Map<string, { data: any; expiry: number }>();
const IN_FLIGHT_REQUESTS = new Map<string, Promise<any>>();
const CACHE_TTL_MS = 10 * 60 * 1000; // 10 minutes client-side TTL

// Fetch helper with caching, in-flight deduplication and error tolerance
async function fetchTmdb(endpoint: string, params: Record<string, string> = {}) {
  const activeKey =
    TMDB_API_KEY ||
    (typeof process !== 'undefined'
      ? process.env.NEXT_PUBLIC_TMDB_API_KEY || process.env.TMDB_API_KEY
      : undefined);

  if (!activeKey) {
    throw new Error(
      'TMDB_API_KEY is not set. Create a .env.local file (copy .env.example) and add your TMDB API key.',
    );
  }

  let locale = 'en-US';
  if (typeof window !== 'undefined') {
    try {
      const code = window.localStorage.getItem('togglebox_language') || DEFAULT_LANGUAGE_CODE;
      const language = findLanguage(code);
      locale = language.code === 'EN' ? 'en-US' : language.locale;
    } catch {
      /* Use the default locale */
    }
  }

  // Include the language so cached titles cannot cross language preferences.
  const paramKey = Object.entries(params)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([k, v]) => `${k}=${v}`)
    .join('&');
  const cacheKey = `${endpoint}?${paramKey}&locale=${locale}`;

  // 1. Return fresh in-memory cached data if available (instant 0ms response)
  const cached = TMDB_CACHE.get(cacheKey);
  const now = Date.now();
  if (cached && cached.expiry > now) {
    return cached.data;
  }

  // 2. Reuse in-flight promise if an identical request is currently active
  if (IN_FLIGHT_REQUESTS.has(cacheKey)) {
    return IN_FLIGHT_REQUESTS.get(cacheKey);
  }

  const url = new URL(`${BASE_URL}${endpoint}`);
  url.searchParams.set('api_key', activeKey);
  url.searchParams.set('language', locale);
  Object.entries(params).forEach(([k, v]) => url.searchParams.set(k, v));

  const fetchPromise = (async () => {
    try {
      const res = await fetch(url.toString(), {
        next: { revalidate: 3600 },
      });

      if (!res.ok) {
        throw new Error(`TMDB error ${res.status}: ${res.statusText}`);
      }
      const data = await res.json();
      TMDB_CACHE.set(cacheKey, { data, expiry: Date.now() + CACHE_TTL_MS });
      return data;
    } finally {
      IN_FLIGHT_REQUESTS.delete(cacheKey);
    }
  })();

  IN_FLIGHT_REQUESTS.set(cacheKey, fetchPromise);
  return fetchPromise;
}

/** A short trending set for the landing page, without loading the full catalog. */
export async function getLandingSpotlight(): Promise<MediaItem[]> {
  const data = await fetchTmdb('/trending/all/week');
  return (data.results || [])
    .filter(
      (raw: { media_type?: string; poster_path?: string }) =>
        (raw.media_type === 'movie' || raw.media_type === 'tv') && Boolean(raw.poster_path),
    )
    .slice(0, 12)
    .map((raw: { media_type: 'movie' | 'tv' }) => formatTmdbItem(raw, raw.media_type));
}

/**
 * Fetch all initial streaming rows directly from TMDB (Home)
 */
export async function getLiveStreamingRows(region: string = 'Pakistan'): Promise<CategoryRow[]> {
  const regCode = REGION_CODES[region] || 'PK';

  try {
    const [
      top10Data,
      featuredData,
      topTvData,
      comedyData,
      mysteryData,
      topMoviesData,
      horrorData,
      actionTvData,
      dramaData,
      romanceData,
      awardData,
      scifiData,
      crimeData,
      kidsData,
      animeData,
    ] = await Promise.all([
      fetchTmdb('/movie/popular', regCode ? { region: regCode } : {}),
      fetchTmdb('/trending/all/day'),
      fetchTmdb('/tv/top_rated'),
      fetchTmdb('/discover/tv', { with_genres: '35', sort_by: 'popularity.desc' }),
      fetchTmdb('/discover/tv', { with_genres: '9648,80,53', sort_by: 'popularity.desc' }),
      fetchTmdb('/movie/top_rated'),
      fetchTmdb('/discover/movie', { with_genres: '27,53', sort_by: 'popularity.desc' }),
      fetchTmdb('/discover/tv', { with_genres: '10759', sort_by: 'popularity.desc' }),
      fetchTmdb('/discover/tv', { with_genres: '18', sort_by: 'popularity.desc' }),
      fetchTmdb('/discover/movie', { with_genres: '10749,18', sort_by: 'popularity.desc' }),
      fetchTmdb('/discover/movie', {
        with_genres: '18,36',
        sort_by: 'vote_average.desc',
        'vote_count.gte': '500',
      }),
      fetchTmdb('/discover/movie', { with_genres: '878,14', sort_by: 'popularity.desc' }),
      fetchTmdb('/discover/movie', { with_genres: '80,53', sort_by: 'popularity.desc' }),
      fetchTmdb('/discover/movie', { with_genres: '10751,16', sort_by: 'popularity.desc' }),
      fetchTmdb('/discover/tv', { with_genres: '16', sort_by: 'popularity.desc' }),
    ]);

    const top10Items = (top10Data.results || [])
      .filter((i: any) => i.backdrop_path || i.poster_path)
      .slice(0, 10)
      .map((i: any, idx: number) => {
        const topBadges: BadgeType[] = ['NEW MOVIE', 'NEW SEASON', 'NEW SERIES', 'NEW SERIES'];
        return formatTmdbItem(i, 'movie', idx + 1, topBadges[idx % topBadges.length] || 'TOP 10');
      });

    const featuredItems: MediaItem[] = (featuredData.results || [])
      .filter((i: any) => i.poster_path || i.backdrop_path)
      .slice(0, 12)
      .map((i: any, idx: number) => {
        const badges: BadgeType[] = [
          'NEW SEASON',
          'NEW SERIES',
          'RECENTLY ADDED',
          'NEW SERIES',
          'NEW SERIES',
          'MOST LIKED',
        ];
        return formatTmdbItem(i, undefined, undefined, badges[idx % badges.length]);
      });

    const topTvItems = buildRow(
      topTvData.results,
      'tv',
      (idx) => (idx < 2 ? 'NEW SERIES' : undefined),
      12,
    );

    const comedyItems = buildRow(comedyData.results, 'tv', undefined, 12);

    const mysteryItems = buildRow(mysteryData.results, 'tv', undefined, 12);

    const topMoviesItems = buildRow(
      topMoviesData.results,
      'movie',
      (idx) => (idx < 4 ? 'NEW MOVIE' : undefined),
      12,
    );

    const horrorItems = buildRow(horrorData.results, 'movie', undefined, 12);

    const actionTvItems = buildRow(
      actionTvData.results,
      'tv',
      (idx) => (idx < 2 ? 'NEW SERIES' : undefined),
      12,
    );

    const dramaItems = buildRow(dramaData.results, 'tv', undefined, 12);

    const romanceItems = buildRow(
      romanceData.results,
      'movie',
      (idx) => (idx < 2 ? 'NEW MOVIE' : undefined),
      12,
    );

    const awardItems = buildRow(awardData.results, 'movie', 'MOST LIKED', 12);

    const scifiItems = buildRow(scifiData.results, 'movie', undefined, 12);

    const crimeItems = buildRow(crimeData.results, 'movie', 'NEW MOVIE', 12);

    const kidsItems = buildRow(kidsData.results, 'movie', undefined, 12);

    const animeItems = buildRow(
      animeData.results,
      'tv',
      (idx) => (idx < 2 ? 'NEW SERIES' : undefined),
      12,
    );

    return [
      {
        id: 'november-spotlights',
        title: 'November 2026 Spotlights & Fresh Drops',
        seeMoreLink: '/movies',
        cardLayout: 'portrait',
        items: featuredItems.slice(0, 10).map((item, idx) => ({
          ...item,
          badge: (idx === 0
            ? 'TOP 10'
            : idx < 3
              ? 'NEW THIS MONTH'
              : 'RECENTLY ADDED') as BadgeType,
        })),
      },
      {
        id: 'top-10',
        title: `Top 10 in ${region}`,
        isTop10: true,
        region,
        cardLayout: 'landscape',
        items: top10Items,
      },
      {
        id: 'featured-originals',
        title: 'Featured Originals and Exclusives',
        seeMoreLink: '/movies',
        cardLayout: 'portrait',
        items: featuredItems,
      },
      {
        id: 'top-tv',
        title: 'Top TV',
        seeMoreLink: '/tv',
        cardLayout: 'landscape',
        items: topTvItems,
      },
      {
        id: 'comedy-tv',
        title: 'Comedy TV',
        seeMoreLink: '/tv',
        cardLayout: 'landscape',
        items: comedyItems,
      },
      {
        id: 'mystery-thriller-tv',
        title: 'Mystery and thriller TV',
        seeMoreLink: '/tv',
        cardLayout: 'landscape',
        items: mysteryItems,
      },
      {
        id: 'top-movies',
        title: 'Top movies',
        seeMoreLink: '/movies',
        cardLayout: 'landscape',
        items: topMoviesItems,
      },
      {
        id: 'horror-movies',
        title: 'Horror & Thriller Movies',
        seeMoreLink: '/movies',
        cardLayout: 'landscape',
        items: horrorItems,
      },
      {
        id: 'action-adventure-tv',
        title: 'Action & Adventure TV',
        seeMoreLink: '/tv',
        cardLayout: 'landscape',
        items: actionTvItems,
      },
      {
        id: 'drama-tv',
        title: 'Drama TV',
        seeMoreLink: '/tv',
        cardLayout: 'landscape',
        items: dramaItems,
      },
      {
        id: 'romance-movies',
        title: 'Romance & Drama Movies',
        seeMoreLink: '/movies',
        cardLayout: 'landscape',
        items: romanceItems,
      },
      {
        id: 'award-winners',
        title: 'Award Winners & Acclaimed',
        seeMoreLink: '/movies',
        cardLayout: 'landscape',
        items: awardItems,
      },
      {
        id: 'scifi-fantasy',
        title: 'Sci-Fi & Fantasy',
        seeMoreLink: '/movies',
        cardLayout: 'landscape',
        items: scifiItems,
      },
      {
        id: 'crime-movies',
        title: 'Crime & Thriller Movies',
        seeMoreLink: '/movies',
        cardLayout: 'landscape',
        items: crimeItems,
      },
      {
        id: 'kids-family',
        title: 'Kids & Family',
        seeMoreLink: '/movies',
        cardLayout: 'landscape',
        items: kidsItems,
      },
      {
        id: 'anime-animation',
        title: 'Anime & Animation',
        seeMoreLink: '/anime',
        cardLayout: 'landscape',
        items: animeItems,
      },
    ];
  } catch (error) {
    console.error('Failed to load TMDB streaming data:', error);
    return getFallbackStreamingRows(region);
  }
}

/**
 * Fetch dedicated Movies page rows
 */
export async function getLiveMovieRows(): Promise<CategoryRow[]> {
  try {
    const [trending, action, topRated, comedy, scifi, horror] = await Promise.all([
      fetchTmdb('/trending/movie/day'),
      fetchTmdb('/discover/movie', { with_genres: '28', sort_by: 'popularity.desc' }),
      fetchTmdb('/movie/top_rated'),
      fetchTmdb('/discover/movie', { with_genres: '35', sort_by: 'popularity.desc' }),
      fetchTmdb('/discover/movie', { with_genres: '878', sort_by: 'popularity.desc' }),
      fetchTmdb('/discover/movie', { with_genres: '27,53', sort_by: 'popularity.desc' }),
    ]);

    return [
      {
        id: 'trending-movies',
        title: 'Trending Movies This Week',
        items: buildRow(trending.results, 'movie', 'NEW MOVIE'),
      },
      {
        id: 'action-movies',
        title: 'Blockbuster Action & Adventure',
        items: buildRow(action.results, 'movie', 'TOP 10'),
      },
      {
        id: 'top-rated-movies',
        title: 'Critically Acclaimed & Award Winners',
        items: buildRow(topRated.results, 'movie', 'MOST LIKED'),
      },
      {
        id: 'comedy-hits',
        title: 'Laugh-Out-Loud Comedies',
        items: buildRow(comedy.results, 'movie'),
      },
      {
        id: 'scifi-movies',
        title: 'Sci-Fi & Cosmic Worlds',
        items: buildRow(scifi.results, 'movie'),
      },
      {
        id: 'thriller-movies',
        title: 'Psychological Thrillers & Mystery',
        items: buildRow(horror.results, 'movie'),
      },
    ];
  } catch (error) {
    console.error('Failed to load movie rows:', error);
    return [];
  }
}

/**
 * Fetch dedicated TV Shows page rows
 */
export async function getLiveTvRows(): Promise<CategoryRow[]> {
  try {
    const [trending, topRated, onAir, crime, scifi, drama] = await Promise.all([
      fetchTmdb('/trending/tv/day'),
      fetchTmdb('/tv/top_rated'),
      fetchTmdb('/tv/on_the_air'),
      fetchTmdb('/discover/tv', { with_genres: '80,9648', sort_by: 'popularity.desc' }),
      fetchTmdb('/discover/tv', { with_genres: '10765', sort_by: 'popularity.desc' }),
      fetchTmdb('/discover/tv', { with_genres: '18', sort_by: 'popularity.desc' }),
    ]);

    return [
      {
        id: 'trending-tv',
        title: 'Trending Shows Today',
        items: buildRow(trending.results, 'tv', 'NEW SEASON'),
      },
      {
        id: 'top-rated-tv',
        title: 'Prime All-Time Best Series',
        items: buildRow(topRated.results, 'tv', 'MOST LIKED'),
      },
      {
        id: 'airing-tv',
        title: 'New Episodes Airing This Week',
        items: buildRow(onAir.results, 'tv', 'NEW EPISODE'),
      },
      {
        id: 'crime-tv',
        title: 'Gripping Crime & Detective Series',
        items: buildRow(crime.results, 'tv'),
      },
      {
        id: 'scifi-fantasy-tv',
        title: 'Epic Fantasy & Sci-Fi Worlds',
        items: buildRow(scifi.results, 'tv', 'NEW SERIES'),
      },
      {
        id: 'drama-tv',
        title: 'Compelling High-Stakes Dramas',
        items: buildRow(drama.results, 'tv'),
      },
    ];
  } catch (error) {
    console.error('Failed to load TV rows:', error);
    return [];
  }
}

/**
 * Fetch dedicated Anime page rows
 */
export async function getLiveAnimeRows(): Promise<CategoryRow[]> {
  try {
    const [trending, topRated, actionShonen, movies, fantasy, romance] = await Promise.all([
      fetchTmdb('/discover/tv', {
        with_genres: '16',
        with_original_language: 'ja',
        sort_by: 'popularity.desc',
      }),
      fetchTmdb('/discover/tv', {
        with_genres: '16',
        with_original_language: 'ja',
        sort_by: 'vote_average.desc',
        'vote_count.gte': '250',
      }),
      fetchTmdb('/discover/tv', {
        with_genres: '16,10759',
        with_original_language: 'ja',
        sort_by: 'popularity.desc',
      }),
      fetchTmdb('/discover/movie', {
        with_genres: '16',
        with_original_language: 'ja',
        sort_by: 'popularity.desc',
      }),
      fetchTmdb('/discover/tv', {
        with_genres: '16,10765',
        with_original_language: 'ja',
        sort_by: 'popularity.desc',
      }),
      fetchTmdb('/discover/tv', {
        with_genres: '16,35',
        with_original_language: 'ja',
        sort_by: 'popularity.desc',
      }),
    ]);

    return [
      {
        id: 'trending-anime',
        title: 'Trending Anime This Season',
        cardLayout: 'landscape',
        items: buildRow(trending.results, 'tv', 'NEW EPISODE'),
      },
      {
        id: 'top-rated-anime',
        title: 'All-Time Acclaimed Anime Masterpieces',
        cardLayout: 'landscape',
        items: buildRow(topRated.results, 'tv', 'MOST LIKED'),
      },
      {
        id: 'action-shonen-anime',
        title: 'Shonen & Adrenaline Action',
        cardLayout: 'landscape',
        items: buildRow(actionShonen.results, 'tv', 'NEW SEASON'),
      },
      {
        id: 'anime-movies',
        title: 'Top Theatrical Anime Movies',
        cardLayout: 'landscape',
        items: buildRow(movies.results, 'movie', 'NEW MOVIE'),
      },
      {
        id: 'fantasy-isekai-anime',
        title: 'Supernatural, Dark Fantasy & Isekai',
        cardLayout: 'landscape',
        items: buildRow(fantasy.results, 'tv'),
      },
      {
        id: 'romance-comedy-anime',
        title: 'Comedy & Slice of Life',
        cardLayout: 'landscape',
        items: buildRow(romance.results, 'tv'),
      },
    ];
  } catch (error) {
    console.error('Failed to load Anime rows:', error);
    return [];
  }
}

/**
 * Search TMDB specifically for Anime
 */
export async function searchAnime(query: string): Promise<MediaItem[]> {
  if (!query.trim()) return [];
  try {
    const data = await fetchTmdb('/search/multi', { query });
    const all = (data.results || []).filter(
      (i: any) =>
        (i.media_type === 'movie' || i.media_type === 'tv') && (i.backdrop_path || i.poster_path),
    );
    const animeFiltered = all.filter(
      (i: any) =>
        (i.genre_ids || []).includes(16) ||
        i.original_language === 'ja' ||
        (i.origin_country || []).includes('JP'),
    );
    const results = animeFiltered.length > 0 ? animeFiltered : all;
    return results.slice(0, 18).map((i: any) => formatTmdbItem(i));
  } catch (error) {
    console.error('Failed to search anime:', error);
    return [];
  }
}

/**
 * Fetch Top 10 specifically when region changes
 */
export async function getTop10ByRegion(region: string): Promise<MediaItem[]> {
  const regCode = REGION_CODES[region] || 'PK';

  try {
    const data = await fetchTmdb('/movie/popular', regCode ? { region: regCode } : {});
    return (data.results || [])
      .filter((i: any) => i.backdrop_path)
      .slice(0, 10)
      .map((i: any, idx: number) => formatTmdbItem(i, 'movie', idx + 1, 'TOP 10'));
  } catch (error) {
    console.error('Failed to fetch top 10 for region:', region, error);
    return [];
  }
}

/**
 * Search TMDB across Movies & TV
 */
export async function searchTmdb(query: string): Promise<MediaItem[]> {
  if (!query.trim()) return [];
  try {
    const data = await fetchTmdb('/search/multi', { query });
    return (data.results || [])
      .filter(
        (i: any) =>
          (i.media_type === 'movie' || i.media_type === 'tv') && (i.backdrop_path || i.poster_path),
      )
      .slice(0, 18)
      .map((i: any) => formatTmdbItem(i));
  } catch (error) {
    console.error('TMDB Search error:', error);
    return [];
  }
}

/**
 * Fetch YouTube trailer video key
 */
export async function getTrailerKey(tmdbId: number, type: 'movie' | 'tv'): Promise<string | null> {
  try {
    const endpoint = `/${type}/${tmdbId}/videos`;
    const data = await fetchTmdb(endpoint);
    const videos = data.results || [];
    const officialTrailer = videos.find(
      (v: any) => v.site === 'YouTube' && v.type === 'Trailer' && v.official,
    );
    const anyTrailer = videos.find(
      (v: any) => v.site === 'YouTube' && (v.type === 'Trailer' || v.type === 'Teaser'),
    );
    const fallback = videos.find((v: any) => v.site === 'YouTube');

    return (officialTrailer || anyTrailer || fallback)?.key || null;
  } catch {
    return null;
  }
}

/**
 * Fetch Cast and Director credits
 */
export async function getMediaCredits(tmdbId: number, type: 'movie' | 'tv'): Promise<MediaCredits> {
  try {
    const endpoint = `/${type}/${tmdbId}/credits`;
    const data = await fetchTmdb(endpoint);
    const cast = (data.cast || []).slice(0, 4).map((c: any) => c.name);
    const directorObj = (data.crew || []).find(
      (c: any) => c.job === 'Director' || c.department === 'Directing',
    );
    return {
      cast,
      director: directorObj?.name || 'Production Team',
    };
  } catch {
    return { cast: ['Ensemble Cast'], director: 'Showrunner' };
  }
}

/**
 * Fetch real TV episodes
 */
export async function getTvEpisodes(
  tmdbId: number,
  seasonNumber: number = 1,
): Promise<EpisodeItem[]> {
  try {
    const endpoint = `/tv/${tmdbId}/season/${seasonNumber}`;
    const data = await fetchTmdb(endpoint);
    return (data.episodes || []).slice(0, 8).map((ep: any) => ({
      num: ep.episode_number,
      title: ep.name || `Episode ${ep.episode_number}`,
      duration: ep.runtime ? `${ep.runtime}m` : '50m',
      desc: ep.overview || 'No description available for this episode.',
      stillUrl: ep.still_path ? `${IMAGE_BASE_W300}${ep.still_path}` : undefined,
    }));
  } catch {
    return [];
  }
}

export function getFallbackStreamingRows(region: string = 'Pakistan'): CategoryRow[] {
  return [
    {
      id: 'november-spotlights',
      title: 'November 2026 Spotlights & Fresh Drops',
      seeMoreLink: '/movies',
      cardLayout: 'portrait',
      items: DUPAHIYA_RECOMMENDATIONS.slice(0, 5).map((item) => ({
        ...item,
        badge: 'NEW THIS MONTH' as BadgeType,
      })),
    },
    {
      id: 'top-10',
      title: `Top 10 in ${region}`,
      isTop10: true,
      region,
      cardLayout: 'landscape',
      items: DUPAHIYA_RECOMMENDATIONS.map((item, idx) => ({
        ...item,
        rank: idx + 1,
        badge: (idx === 0 ? 'TOP 10' : idx < 3 ? 'NEW THIS MONTH' : undefined) as
          BadgeType | undefined,
      })),
    },
    {
      id: 'featured-originals',
      title: 'Featured Originals and Exclusives',
      seeMoreLink: '/movies',
      cardLayout: 'portrait',
      items: DUPAHIYA_RECOMMENDATIONS,
    },
    {
      id: 'top-tv',
      title: 'Top TV',
      seeMoreLink: '/tv',
      cardLayout: 'landscape',
      items: DUPAHIYA_RECOMMENDATIONS.filter((i) => i.type === 'tv'),
    },
    {
      id: 'top-movies',
      title: 'Top movies',
      seeMoreLink: '/movies',
      cardLayout: 'landscape',
      items: DUPAHIYA_RECOMMENDATIONS.filter((i) => i.type === 'movie'),
    },
    {
      id: 'comedy-tv',
      title: 'Comedy TV',
      seeMoreLink: '/tv',
      cardLayout: 'landscape',
      items: DUPAHIYA_RECOMMENDATIONS,
    },
    {
      id: 'action-adventure-tv',
      title: 'Action & Adventure TV',
      seeMoreLink: '/tv',
      cardLayout: 'landscape',
      items: DUPAHIYA_RECOMMENDATIONS,
    },
  ];
}

/**
 * Fetch full details for the dedicated Prime Video-style Detail Page
 */
export async function getFullMediaDetails(id: string): Promise<FullMediaDetail> {
  const rawType: 'movie' | 'tv' = id.startsWith('tv-') ? 'tv' : 'movie';
  const rawNumericId = parseInt(id.replace(/\D/g, ''), 10);

  if (!rawNumericId) {
    throw new Error('Invalid media ID');
  }

  try {
    const data = await fetchTmdb(`/${rawType}/${rawNumericId}`, {
      append_to_response: 'credits,recommendations,videos',
    });

    const title = data.title || data.name || 'Untitled';
    const releaseYear =
      data.release_date || data.first_air_date
        ? new Date(data.release_date || data.first_air_date).getFullYear()
        : new Date().getFullYear();
    const duration = data.runtime
      ? `${Math.floor(data.runtime / 60)} h ${data.runtime % 60} min`
      : data.number_of_seasons
        ? `${data.number_of_seasons} seasons`
        : '1 season';
    const imdb = (data.vote_average ? data.vote_average.toFixed(1) : '7.5') + '/10';
    const backdropUrl = data.backdrop_path
      ? `https://image.tmdb.org/t/p/original${data.backdrop_path}`
      : '/images/fallback-backdrop.svg';
    const posterUrl = data.poster_path
      ? `https://image.tmdb.org/t/p/w500${data.poster_path}`
      : 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=500&auto=format&fit=crop';

    const cast = (data.credits?.cast || []).slice(0, 8).map((c: any) => c.name);
    const directors = (data.credits?.crew || [])
      .filter((c: any) => c.job === 'Director')
      .map((c: any) => c.name);
    const producers = (data.credits?.crew || [])
      .filter((c: any) => c.job === 'Producer' || c.job === 'Executive Producer')
      .slice(0, 5)
      .map((c: any) => c.name);

    const trailer =
      (data.videos?.results || []).find((v: any) => v.site === 'YouTube' && v.type === 'Trailer')
        ?.key || null;

    const recs: MediaItem[] = (data.recommendations?.results || [])
      .slice(0, 10)
      .map((r: any) => formatTmdbItem(r, rawType, undefined, 'NEW MOVIE'));

    let episodes: EpisodeItem[] = [];
    if (rawType === 'tv') {
      try {
        episodes = await getTvEpisodes(data.id, 1);
      } catch {
        episodes = [];
      }
    }

    // Languages and subtitles from TMDB
    const audioLangs = (data.spoken_languages || []).map((l: any) => l.english_name || l.name);
    const subLangs = ['English', 'Spanish', 'French', 'Arabic']; // Standard fallbacks

    return {
      id: `${rawType}-${data.id}`,
      tmdbId: data.id,
      title,
      originalTitle: data.original_title || data.original_name,
      tagline: data.tagline || '',
      synopsis: data.overview || 'No synopsis available.',
      backdropUrl,
      posterUrl,
      year: releaseYear,
      duration,
      rating: '13+',
      voteAverage: typeof data.vote_average === 'number' ? data.vote_average : 7.5,
      imdbRating: imdb,
      genres: data.genres?.length ? data.genres.map((g: any) => g.name) : [],
      cast: cast.length ? cast : [],
      directors: directors.length ? directors : [],
      producers: producers.length ? producers : [],
      studio: data.production_companies?.[0]?.name || '',
      trailerKey: trailer,
      advisory: 'violence, substance use, foul language',
      audioLanguages: audioLangs.length ? audioLangs : ['English'],
      subtitles: subLangs,
      recommendations: recs,
      type: rawType,
      isOriginal: false,
      isAnime:
        (data.genres || []).some(
          (g: any) => g.id === 16 || g.name?.toLowerCase() === 'animation',
        ) &&
        (data.original_language === 'ja' || (data.origin_country || []).includes('JP')),
      seasonsCount: data.number_of_seasons || 1,
      currentSeason: 1,
      episodes: episodes,
    };
  } catch (error) {
    console.error('Failed to fetch details:', error);
    throw error;
  }
}

// ── Genre page ────────────────────────────────────────────────────────────────

/** Maps the 9-dots genre slug → { label, movieGenreIds, tvGenreIds } */
const GENRE_SLUG_MAP: Record<string, { label: string; movieIds: string; tvIds: string }> = {
  action: { label: 'Action', movieIds: '28', tvIds: '10759' },
  comedy: { label: 'Comedy', movieIds: '35', tvIds: '35' },
  crime: { label: 'Crime', movieIds: '80', tvIds: '80' },
  drama: { label: 'Drama', movieIds: '18', tvIds: '18' },
  scifi: { label: 'Sci-Fi', movieIds: '878', tvIds: '10765' },
  romance: { label: 'Romance', movieIds: '10749', tvIds: '10749' },
  horror: { label: 'Horror', movieIds: '27', tvIds: '27' },
  family: { label: 'Family', movieIds: '10751', tvIds: '10751' },
  docs: { label: 'Documentary', movieIds: '99', tvIds: '99' },
};

export interface GenrePageData {
  label: string;
  heroItems: MediaItem[];
  movieRow: CategoryRow;
  tvRow: CategoryRow;
}

export async function getGenreResults(slug: string): Promise<GenrePageData | null> {
  const meta = GENRE_SLUG_MAP[slug];
  if (!meta) return null;

  try {
    const [moviesData, tvData, moviesData2, tvData2] = await Promise.all([
      fetchTmdb('/discover/movie', {
        with_genres: meta.movieIds,
        sort_by: 'popularity.desc',
        page: '1',
      }),
      fetchTmdb('/discover/tv', {
        with_genres: meta.tvIds,
        sort_by: 'popularity.desc',
        page: '1',
      }),
      fetchTmdb('/discover/movie', {
        with_genres: meta.movieIds,
        sort_by: 'vote_average.desc',
        'vote_count.gte': '300',
        page: '1',
      }),
      fetchTmdb('/discover/tv', {
        with_genres: meta.tvIds,
        sort_by: 'vote_average.desc',
        'vote_count.gte': '200',
        page: '1',
      }),
    ]);

    const movies: MediaItem[] = (moviesData.results || [])
      .filter((i: any) => i.backdrop_path || i.poster_path)
      .slice(0, 20)
      .map((i: any) => formatTmdbItem(i, 'movie'));

    const topMovies: MediaItem[] = (moviesData2.results || [])
      .filter((i: any) => i.backdrop_path || i.poster_path)
      .slice(0, 10)
      .map((i: any) => formatTmdbItem(i, 'movie', undefined, 'MOST LIKED'));

    const shows: MediaItem[] = (tvData.results || [])
      .filter((i: any) => i.backdrop_path || i.poster_path)
      .slice(0, 20)
      .map((i: any) => formatTmdbItem(i, 'tv'));

    const topShows: MediaItem[] = (tvData2.results || [])
      .filter((i: any) => i.backdrop_path || i.poster_path)
      .slice(0, 10)
      .map((i: any) => formatTmdbItem(i, 'tv', undefined, 'MOST LIKED'));

    // De-duplicate hero pool
    const seen = new Set<string>();
    const heroItems: MediaItem[] = [];
    for (const item of [...movies, ...shows]) {
      if (!seen.has(item.id) && item.backdropUrl) {
        seen.add(item.id);
        heroItems.push(item);
        if (heroItems.length >= 6) break;
      }
    }

    // Merge popular + top-rated, de-duplicate
    const mergeRows = (popular: MediaItem[], top: MediaItem[]): MediaItem[] => {
      const s = new Set<string>(popular.map((i) => i.id));
      return [...popular, ...top.filter((i) => !s.has(i.id))];
    };

    return {
      label: meta.label,
      heroItems,
      movieRow: {
        id: `genre-movies-${slug}`,
        title: `${meta.label} Movies`,
        items: mergeRows(movies, topMovies),
      },
      tvRow: {
        id: `genre-tv-${slug}`,
        title: `${meta.label} TV Shows`,
        items: mergeRows(shows, topShows),
      },
    };
  } catch (err) {
    console.error('getGenreResults error:', err);
    return null;
  }
}
