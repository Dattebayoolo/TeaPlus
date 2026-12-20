import { NextResponse } from 'next/server';
import { safeFetch } from '@/services/providerRunner';

const MAX_HEADERS_LENGTH = 8_192;
const MAX_PLAYLIST_BYTES = 2 * 1024 * 1024;
const MAX_PROXY_DEPTH = 5;
const SAFE_HEADERS = new Set(['accept', 'accept-language', 'origin', 'referer', 'user-agent']);

function parseHeaders(raw: string | null): Record<string, string> {
  const headers: Record<string, string> = {
    accept: '*/*',
    'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/124.0 Safari/537.36',
  };
  if (!raw) return headers;
  if (raw.length > MAX_HEADERS_LENGTH) throw new Error('Headers payload too large.');

  const parsed: unknown = JSON.parse(raw);
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('Headers must be a JSON object.');
  }
  const entries = Object.entries(parsed as Record<string, unknown>);
  if (entries.length > 24) throw new Error('Too many request headers.');

  for (const [name, value] of entries) {
    const key = name.toLowerCase();
    // Do not put bearer tokens, cookies, or arbitrary provider headers into
    // rewritten playlist URLs where they would be visible to the browser.
    if (!SAFE_HEADERS.has(key)) continue;
    if (typeof value !== 'string' || value.length > 2_048 || /[\r\n]/.test(value)) {
      throw new Error(`Invalid forwarded header: ${name}`);
    }
    headers[key] = value;
  }
  return headers;
}

function unwrapProxyUrl(input: string, origin: string): string {
  let current = input;
  for (let depth = 0; depth < MAX_PROXY_DEPTH; depth += 1) {
    let parsed: URL;
    try {
      parsed = new URL(current, origin);
    } catch {
      break;
    }
    if (parsed.origin !== origin || parsed.pathname !== '/api/providers/proxy') break;
    const nested = parsed.searchParams.get('url');
    if (!nested || nested === current) break;
    current = nested;
  }
  return current;
}

async function readPlaylist(response: Response): Promise<string> {
  if (!response.body) return '';
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let bytes = 0;
  let text = '';
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      bytes += value.byteLength;
      if (bytes > MAX_PLAYLIST_BYTES) {
        await reader.cancel();
        throw new Error('Playlist exceeds size limit.');
      }
      text += decoder.decode(value, { stream: true });
    }
    return text + decoder.decode();
  } finally {
    reader.releaseLock();
  }
}

function proxyChild(url: string, headers: Record<string, string>): string {
  const params = new URLSearchParams({ url, headers: JSON.stringify(headers) });
  return `/api/providers/proxy?${params.toString()}`;
}

function rewritePlaylist(text: string, baseUrl: string, origin: string, headers: Record<string, string>) {
  return text.split(/\r?\n/).map((line) => {
    const trimmed = line.trim();
    if (!trimmed) return line;
    const rewrite = (uri: string) => {
      const absolute = new URL(uri, baseUrl);
      if (absolute.origin === origin && absolute.pathname === '/api/providers/proxy') return uri;
      return proxyChild(absolute.toString(), headers);
    };
    if (trimmed.startsWith('#')) {
      return line.replace(/URI=(?:"([^"]+)"|'([^']+)'|([^,\s]+))/g,
        (_match, doubleQuoted: string, singleQuoted: string, bare: string) =>
          `URI="${rewrite(doubleQuoted || singleQuoted || bare)}"`);
    }
    return rewrite(trimmed);
  }).join('\n');
}

export async function GET(request: Request) {
  const requestUrl = new URL(request.url);
  const requestedUrl = requestUrl.searchParams.get('url');
  if (!requestedUrl || requestedUrl.length > 8_192) {
    return new NextResponse('Missing or invalid target URL', { status: 400 });
  }

  try {
    const targetUrl = unwrapProxyUrl(requestedUrl, requestUrl.origin);
    const target = new URL(targetUrl);
    if (target.protocol !== 'https:' && target.protocol !== 'http:') {
      return new NextResponse('Only HTTP(S) media sources are supported', { status: 400 });
    }

    const headers = parseHeaders(requestUrl.searchParams.get('headers'));
    if (!headers.referer) headers.referer = `${target.origin}/`;
    if (!headers.origin) headers.origin = target.origin;

    const range = request.headers.get('range');
    if (range && /^bytes=\d*-\d*(,\s*\d*-\d*)*$/.test(range)) headers.range = range;

    const upstream = await safeFetch(target.toString(), {
      method: 'GET',
      headers,
      signal: AbortSignal.timeout(20_000),
    }, { allowHttp: true, maxRedirects: 5, followRedirects: true });

    if (!upstream.ok && upstream.status !== 206) {
      return new NextResponse('Upstream media request failed', { status: upstream.status });
    }

    const contentType = (upstream.headers.get('content-type') || '').toLowerCase();
    const finalUrl = upstream.url || target.toString();
    const isPlaylist = finalUrl.toLowerCase().includes('.m3u8') ||
      contentType.includes('mpegurl') || contentType.includes('vnd.apple');

    if (isPlaylist) {
      const text = await readPlaylist(upstream);
      if (!text.includes('#EXTM3U')) return new NextResponse('Invalid HLS playlist', { status: 502 });
      const rewritten = rewritePlaylist(text, finalUrl, requestUrl.origin, headers);
      return new NextResponse(rewritten, {
        status: upstream.status,
        headers: {
          'Content-Type': 'application/vnd.apple.mpegurl',
          'Cache-Control': 'private, no-store',
          'X-Content-Type-Options': 'nosniff',
        },
      });
    }

    const responseHeaders = new Headers({
      'Content-Type': upstream.headers.get('content-type') || 'application/octet-stream',
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
    });
    for (const name of ['content-length', 'content-range', 'accept-ranges']) {
      const value = upstream.headers.get(name);
      if (value) responseHeaders.set(name, value);
    }

    // Return the upstream body stream directly to preserve backpressure and
    // avoid buffering entire media segments in application memory.
    return new NextResponse(upstream.body, { status: upstream.status, headers: responseHeaders });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Stream proxy failed';
    console.error('Stream proxy rejected request:', message);
    return new NextResponse('Stream proxy failed validation or upstream request', {
      status: /size limit|too large/i.test(message) ? 413 : 502,
      headers: { 'Cache-Control': 'no-store' },
    });
  }
}
