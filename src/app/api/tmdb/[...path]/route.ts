import { NextResponse } from 'next/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const TMDB_BASE_URL = 'https://api.themoviedb.org/3';
const RATE_WINDOW_MS = 60_000;
const RATE_LIMIT = 120;
const requestBuckets = new Map<string, { count: number; resetAt: number }>();

const ALLOWED_QUERY_KEYS = new Set([
  'language', 'query', 'region', 'with_genres', 'sort_by',
  'with_original_language', 'vote_count.gte', 'page', 'append_to_response',
]);

function allowedEndpoint(path: string): boolean {
  return (
    /^\/trending\/(all|movie|tv)\/(day|week)$/.test(path) ||
    /^\/(movie|tv)\/(popular|top_rated|upcoming|now_playing|latest|on_the_air|airing_today)$/.test(path) ||
    /^\/discover\/(movie|tv)$/.test(path) ||
    path === '/search/multi' ||
    /^\/(movie|tv)\/\d+(\/(credits|videos))?$/.test(path) ||
    /^\/tv\/\d+\/season\/\d+$/.test(path)
  );
}

function validateQuery(params: URLSearchParams): URLSearchParams {
  const safe = new URLSearchParams();
  for (const [key, value] of params.entries()) {
    if (!ALLOWED_QUERY_KEYS.has(key)) throw new Error(`Unsupported TMDB query parameter: ${key}`);
    if (!value || value.length > 200) {
      if (key === 'region' && value === '') continue;
      throw new Error(`Invalid value for TMDB parameter: ${key}`);
    }
    if (key === 'page' || key === 'vote_count.gte') {
      const number = Number(value);
      if (!Number.isInteger(number) || number < 1 || number > 500_000) {
        throw new Error(`Invalid numeric value for TMDB parameter: ${key}`);
      }
    }
    if (key === 'region' && !/^[A-Z]{2}$/.test(value)) throw new Error('TMDB region must be a two-letter country code.');
    if (key === 'with_genres' && !/^\d+(,\d+)*$/.test(value)) throw new Error('Invalid genre filter.');
    if (key === 'with_original_language' && !/^[a-z]{2,3}$/.test(value)) throw new Error('Invalid original-language filter.');
    if (key === 'append_to_response' && !/^(credits|recommendations|videos)(,(credits|recommendations|videos))*$/.test(value)) {
      throw new Error('Unsupported appended TMDB resource.');
    }
    if (key === 'sort_by' && !/^(popularity|vote_average|release_date|first_air_date)\.(asc|desc)$/.test(value)) {
      throw new Error('Unsupported TMDB sort order.');
    }
    safe.set(key, value);
  }
  return safe;
}

function checkRateLimit(request: Request): boolean {
  const address = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim()
    || request.headers.get('x-real-ip') || 'unknown';
  const now = Date.now();
  const current = requestBuckets.get(address);
  if (!current || current.resetAt <= now) {
    requestBuckets.set(address, { count: 1, resetAt: now + RATE_WINDOW_MS });
    return true;
  }
  if (current.count >= RATE_LIMIT) return false;
  current.count += 1;
  if (requestBuckets.size > 5_000) {
    for (const [key, bucket] of requestBuckets) {
      if (bucket.resetAt <= now) requestBuckets.delete(key);
    }
  }
  return true;
}

export async function GET(
  request: Request,
  { params }: { params: Promise<{ path: string[] }> }
) {
  if (!checkRateLimit(request)) {
    return NextResponse.json({ error: 'Too many catalog requests. Please try again shortly.' }, {
      status: 429, headers: { 'Retry-After': '60', 'Cache-Control': 'no-store' },
    });
  }

  const { path } = await params;
  const endpoint = `/${(path || []).join('/')}`;
  if (!allowedEndpoint(endpoint)) {
    return NextResponse.json({ error: 'TMDB endpoint is not allowed.' }, { status: 404 });
  }

  const apiKey = process.env.TMDB_API_KEY;
  if (!apiKey) {
    return NextResponse.json({ error: 'TMDB_API_KEY is not configured on the server.' }, {
      status: 503, headers: { 'Cache-Control': 'no-store' },
    });
  }

  try {
    const query = validateQuery(new URL(request.url).searchParams);
    query.set('api_key', apiKey);
    if (!query.has('language')) query.set('language', 'en-US');
    const upstreamUrl = new URL(`${TMDB_BASE_URL}${endpoint}`);
    upstreamUrl.search = query.toString();

    const upstream = await fetch(upstreamUrl, {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(12_000),
      next: { revalidate: 600 },
    });
    const body = await upstream.json().catch(() => null);
    if (!upstream.ok) {
      const message = body && typeof body.status_message === 'string'
        ? body.status_message : 'TMDB catalog request failed.';
      return NextResponse.json({ error: message }, {
        status: upstream.status, headers: { 'Cache-Control': 'no-store' },
      });
    }
    if (!body || typeof body !== 'object') {
      return NextResponse.json({ error: 'TMDB returned an invalid response.' }, { status: 502 });
    }
    return NextResponse.json(body, {
      headers: { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' },
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'TMDB request failed.';
    const status = /unsupported|invalid|must be|too long/i.test(message) ? 400 : 502;
    return NextResponse.json({ error: message }, { status, headers: { 'Cache-Control': 'no-store' } });
  }
}
