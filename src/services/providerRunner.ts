import nodeCrypto from 'node:crypto';
import dns from 'node:dns/promises';
import net from 'node:net';
import vm from 'node:vm';
import type { ZangetsuManifest, ZangetsuSource } from '@/types/provider';

const DEFAULT_REPO_RAW = 'https://raw.githubusercontent.com/Spyou/zangetsu-providers/main';
const DEFAULT_MANIFEST_URL = `${DEFAULT_REPO_RAW}/index.json`;

// ── Timeouts & Limits ─────────────────────────────────────────────────────────
/** Per-HTTP-request timeout inside provider sandbox */
const SANDBOX_FETCH_TIMEOUT_MS = 12_000;
/** Total budget per provider method call (search / getEpisodes / getVideoSources) */
const METHOD_TIMEOUT_MS = 20_000;
/** VM synchronous initialization timeout */
const VM_INIT_TIMEOUT_MS = 2_000;
/** How long manifest / scripts stay cached */
const CACHE_TTL = 1000 * 60 * 30; // 30 min
/** Maximum entries held in scriptCache and providerFnCache */
const MAX_CACHE_SIZE = 50;

export const ALLOWED_PROVIDER_METHODS = new Set([
  'getInfo',
  'getHome',
  'search',
  'popular',
  'getDetail',
  'getEpisodes',
  'getVideoSources',
  'getSettings',
]);

// ── In-process caches ─────────────────────────────────────────────────────────
let cachedManifest: { data: ZangetsuManifest; timestamp: number } | null = null;
const scriptCache = new Map<string, { code: string; timestamp: number }>();

/**
 * Compiled provider function objects — avoids re-eval on every API call.
 * Key: `${customRepoUrl || 'default'}:${providerId}:${scriptVersion}`
 */
const providerFnCache = new Map<string, Record<string, Function | null>>();

function setBoundedCache<K, V>(cache: Map<K, V>, key: K, value: V, maxSize = MAX_CACHE_SIZE): void {
  if (cache.has(key)) {
    cache.delete(key);
  } else if (cache.size >= maxSize) {
    const oldestKey = cache.keys().next().value;
    if (oldestKey !== undefined) {
      cache.delete(oldestKey);
    }
  }
  cache.set(key, value);
}

// Fallback hardcoded manifest (used ONLY when default manifest fails)
export const FALLBACK_MANIFEST: ZangetsuManifest = {
  name: 'Zangetsu Providers',
  description:
    'Streaming sources for movies, series, and anime from the official Zangetsu repository.',
  sources: [
    {
      id: 'anikoto',
      name: 'AniKoto',
      version: '1.0.8',
      type: 'anime',
      lang: 'en',
      file: 'providers/anikoto.js',
      logo: 'https://raw.githubusercontent.com/Spyou/zangetsu-providers/main/icons/anikoto.png',
      nsfw: false,
      description:
        'High-speed anime streaming with Sub and Dub, multiple subtitle tracks and fast HLS playback.',
    },
    {
      id: 'hianime',
      name: 'HiAnime',
      version: '1.2.2',
      type: 'anime',
      lang: 'en',
      file: 'providers/hianime.js',
      logo: 'https://raw.githubusercontent.com/Spyou/zangetsu-providers/main/icons/hianime.png',
      nsfw: false,
      description: 'Extensive anime catalogue with HD streaming, subbed and dubbed releases.',
    },
    {
      id: 'fourkhdhub',
      name: '4K HDHub',
      version: '1.0.6',
      type: 'movie',
      lang: 'en',
      file: 'providers/fourkhdhub.js',
      logo: 'https://raw.githubusercontent.com/Spyou/zangetsu-providers/main/icons/fourkhdhub.png',
      nsfw: false,
      description: 'Movies and TV series up to 2160p 4K HDR quality with clean streams.',
    },
    {
      id: 'hdhub4u',
      name: 'HDHub4u',
      version: '1.2.4',
      type: 'movie',
      lang: 'en',
      file: 'providers/hdhub4u.js',
      logo: 'https://raw.githubusercontent.com/Spyou/zangetsu-providers/main/icons/hdhub4u.png',
      nsfw: false,
      description: 'Hollywood and international blockbusters with high-speed direct streams.',
    },
    {
      id: 'uhdmovies',
      name: 'UHD Movies',
      version: '1.0.3',
      type: 'movie',
      lang: 'en',
      file: 'providers/uhdmovies.js',
      logo: 'https://raw.githubusercontent.com/Spyou/zangetsu-providers/main/icons/uhdmovies.png',
      nsfw: false,
      description: 'Movies and series with high-bitrate video streams and dual audio options.',
    },
    {
      id: 'vegamovies',
      name: 'VegaMovies',
      version: '1.0.4',
      type: 'movie',
      lang: 'hi',
      file: 'providers/vegamovies.js',
      logo: 'https://raw.githubusercontent.com/Spyou/zangetsu-providers/main/icons/vegamovies.png',
      nsfw: false,
      description: 'International and Bollywood cinema releases with multi-quality resolution.',
    },
    {
      id: 'multimovies',
      name: 'MultiMovies',
      version: '1.0.3',
      type: 'movie',
      lang: 'hi',
      file: 'providers/multimovies.js',
      logo: 'https://raw.githubusercontent.com/Spyou/zangetsu-providers/main/icons/multimovies.png',
      nsfw: false,
      description: 'Direct HLS video streaming for movies and select TV series.',
    },
    {
      id: 'animecube',
      name: 'AnimeCube',
      version: '1.0.5',
      type: 'anime',
      lang: 'zh',
      file: 'providers/animecube.js',
      logo: 'https://raw.githubusercontent.com/Spyou/zangetsu-providers/main/icons/animecube.png',
      nsfw: false,
      description: 'Comprehensive Asian anime and animation streaming repository.',
    },
    {
      id: 'torbox',
      name: 'TorBox',
      version: '1.0.0',
      type: 'movie',
      lang: 'en',
      file: 'providers/torbox.js',
      logo: 'https://raw.githubusercontent.com/Spyou/zangetsu-providers/main/icons/torbox.png',
      nsfw: false,
      description:
        'High-speed cached debrid streaming for movies and series via Torrentio discovery.',
    },
  ],
};

// ── SSRF & URL Validation ─────────────────────────────────────────────────────

function isPrivateIpv4(ip: string): boolean {
  const parts = ip.split('.');
  if (parts.length !== 4) return true;
  const nums = parts.map((p) => Number(p));
  if (nums.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return true;

  const [a, b, c] = nums;
  if (a === 0) return true; // 0.0.0.0/8
  if (a === 10) return true; // 10.0.0.0/8 (RFC1918)
  if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 (CGNAT)
  if (a === 127) return true; // 127.0.0.0/8 (loopback)
  if (a === 169 && b === 254) return true; // 169.254.0.0/16 (link-local / metadata)
  if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12 (RFC1918)
  if (a === 192 && b === 0 && c === 0) return true; // 192.0.0.0/24
  if (a === 192 && b === 0 && c === 2) return true; // 192.0.2.0/24
  if (a === 192 && b === 168) return true; // 192.168.0.0/16 (RFC1918)
  if (a === 198 && (b === 18 || b === 19)) return true; // 198.18.0.0/15
  if (a === 198 && b === 51 && c === 100) return true; // 198.51.100.0/24
  if (a === 203 && b === 0 && c === 113) return true; // 203.0.113.0/24
  if (a >= 224) return true; // Multicast & reserved
  return false;
}

function parseIpv6Groups(rawIp: string): number[] | null {
  let ip = rawIp.toLowerCase();
  if (ip.includes('%')) return null;

  // Handle dotted-quad IPv4 suffix (e.g., ::ffff:127.0.0.1)
  const lastColon = ip.lastIndexOf(':');
  if (lastColon !== -1 && ip.slice(lastColon + 1).includes('.')) {
    const ipv4Part = ip.slice(lastColon + 1);
    if (net.isIP(ipv4Part) !== 4) return null;
    const octets = ipv4Part.split('.').map(Number);
    const g1 = ((octets[0] << 8) | octets[1]).toString(16);
    const g2 = ((octets[2] << 8) | octets[3]).toString(16);
    ip = `${ip.slice(0, lastColon)}:${g1}:${g2}`;
  }

  const dblParts = ip.split('::');
  if (dblParts.length > 2) return null;

  const parseSide = (side: string): number[] | null => {
    if (!side) return [];
    const tokens = side.split(':');
    const out: number[] = [];
    for (const t of tokens) {
      if (!/^[0-9a-f]{1,4}$/.test(t)) return null;
      out.push(parseInt(t, 16));
    }
    return out;
  };

  if (dblParts.length === 1) {
    const groups = parseSide(dblParts[0]);
    return groups && groups.length === 8 ? groups : null;
  }

  const left = parseSide(dblParts[0]);
  const right = parseSide(dblParts[1]);
  if (!left || !right) return null;
  const missing = 8 - (left.length + right.length);
  if (missing < 1) return null;
  return [...left, ...new Array<number>(missing).fill(0), ...right];
}

function isPrivateOrReservedIp(ip: string): boolean {
  const clean = ip.replace(/^\[|\]$/g, '');
  const version = net.isIP(clean);
  if (version === 4) {
    return isPrivateIpv4(clean);
  }
  if (version === 6) {
    const groups = parseIpv6Groups(clean);
    if (!groups) return true;
    // Unspecified ::
    if (groups.every((g) => g === 0)) return true;
    // Loopback ::1
    if (groups.slice(0, 7).every((g) => g === 0) && groups[7] === 1) return true;
    // IPv4-mapped ::ffff:0:0/96
    if (groups.slice(0, 5).every((g) => g === 0) && groups[5] === 0xffff) return true;
    // IPv4-compatible ::/96
    if (groups.slice(0, 6).every((g) => g === 0)) return true;
    // Link-local fe80::/10
    if ((groups[0] & 0xffc0) === 0xfe80) return true;
    // Site-local fec0::/10
    if ((groups[0] & 0xffc0) === 0xfec0) return true;
    // ULA fc00::/7
    if ((groups[0] & 0xfe00) === 0xfc00) return true;
    // Multicast ff00::/8
    if ((groups[0] & 0xff00) === 0xff00) return true;
    // Documentation 2001:db8::/32
    if (groups[0] === 0x2001 && groups[1] === 0x0db8) return true;
    return false;
  }
  return true;
}

/**
 * Validate a remote URL against SSRF vectors (protocol allowlist + DNS/IP private range blocking).
 * By default requires `https:`; pass `allowHttp = true` only for stream proxy / sandbox fetch.
 */
export async function assertSafeRemoteUrl(rawUrl: string, allowHttp = false): Promise<URL> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error('Invalid remote URL');
  }

  const allowedProtocol =
    parsed.protocol === 'https:' || (allowHttp && parsed.protocol === 'http:');
  if (!allowedProtocol) {
    throw new Error(`Disallowed URL protocol: ${parsed.protocol}`);
  }

  if (parsed.username || parsed.password) {
    throw new Error('URLs with embedded credentials are not allowed');
  }

  const hostname = parsed.hostname.replace(/^\[|\]$/g, '').toLowerCase();
  if (!hostname) {
    throw new Error('Missing hostname in URL');
  }

  if (
    hostname === 'localhost' ||
    hostname.endsWith('.localhost') ||
    hostname.endsWith('.local') ||
    hostname.endsWith('.internal')
  ) {
    throw new Error(`Blocked local hostname: ${hostname}`);
  }

  if (net.isIP(hostname) !== 0) {
    if (isPrivateOrReservedIp(hostname)) {
      throw new Error(`Blocked private or reserved IP: ${hostname}`);
    }
    return parsed;
  }

  let records: Array<{ address: string; family: number }>;
  try {
    records = await dns.lookup(hostname, { all: true });
  } catch {
    throw new Error(`Failed to resolve hostname: ${hostname}`);
  }

  if (!records || records.length === 0) {
    throw new Error(`No DNS records found for hostname: ${hostname}`);
  }

  for (const record of records) {
    if (isPrivateOrReservedIp(record.address)) {
      throw new Error(`Blocked private or reserved address resolved for ${hostname}`);
    }
  }

  return parsed;
}

/**
 * Perform a fetch while manually validating every redirect target against SSRF rules.
 */
export async function safeFetch(
  rawUrl: string,
  init: RequestInit = {},
  options: { allowHttp?: boolean; maxRedirects?: number; followRedirects?: boolean } = {}
): Promise<Response> {
  const { allowHttp = false, maxRedirects = 5, followRedirects = true } = options;
  let currentUrl = (await assertSafeRemoteUrl(rawUrl, allowHttp)).toString();
  let currentInit: RequestInit = { ...init, redirect: 'manual' };

  for (let hop = 0; hop <= maxRedirects; hop++) {
    const res = await fetch(currentUrl, currentInit);
    const isRedirect = [301, 302, 303, 307, 308].includes(res.status);
    if (!isRedirect || !followRedirects) {
      return res;
    }

    const location = res.headers.get('location');
    if (!location) {
      return res;
    }

    await res.body?.cancel().catch(() => {});

    if (hop === maxRedirects) {
      throw new Error(`Too many redirects while fetching ${rawUrl}`);
    }

    const nextUrl = new URL(location, currentUrl).toString();
    currentUrl = (await assertSafeRemoteUrl(nextUrl, allowHttp)).toString();

    const method = (currentInit.method || 'GET').toUpperCase();
    if ([301, 302, 303].includes(res.status) && method !== 'GET' && method !== 'HEAD') {
      currentInit = {
        ...currentInit,
        method: 'GET',
        body: undefined,
      };
    }
  }

  throw new Error('Redirect handling exhausted');
}

// ── Helpers ───────────────────────────────────────────────────────────────────

/** Race a promise against a rejection timeout and always clear the timer. */
function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeoutPromise = new Promise<T>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`Timeout (${ms}ms) [${label}]`)), ms);
  });
  return Promise.race([promise, timeoutPromise]).finally(() => {
    if (timer !== undefined) {
      clearTimeout(timer);
    }
  });
}

// ── Manifest ──────────────────────────────────────────────────────────────────

export async function getManifest(customRepoUrl?: string): Promise<ZangetsuManifest> {
  if (!customRepoUrl && cachedManifest && Date.now() - cachedManifest.timestamp < CACHE_TTL) {
    return cachedManifest.data;
  }

  const url = customRepoUrl || DEFAULT_MANIFEST_URL;

  try {
    await assertSafeRemoteUrl(url, false);

    const res = await withTimeout(
      safeFetch(
        url,
        {
          headers: { 'User-Agent': 'TeaPlus-ProviderClient/1.0', Accept: 'application/json' },
          next: customRepoUrl ? { revalidate: 0 } : { revalidate: 1800 },
        },
        { allowHttp: false }
      ),
      10_000,
      'getManifest'
    );

    if (!res.ok) {
      if (customRepoUrl) {
        throw new Error(`Failed to fetch custom manifest (HTTP ${res.status})`);
      }
      console.warn(`Failed to fetch manifest from ${url}, using fallback.`);
      return FALLBACK_MANIFEST;
    }

    const data = (await res.json()) as ZangetsuManifest;
    if (!data || !Array.isArray(data.sources)) {
      throw new Error('Invalid manifest format: missing sources array');
    }

    const baseUrl = url.substring(0, url.lastIndexOf('/'));
    data.sources = data.sources.map((s) => {
      const rawLogo = typeof s.logo === 'string' ? s.logo : '';
      const resolvedLogo = rawLogo?.startsWith('http')
        ? rawLogo
        : rawLogo
          ? `${baseUrl}/${rawLogo.replace(/^\//, '')}`
          : '';
      return {
        ...s,
        logo: resolvedLogo,
        sourceRepo: customRepoUrl || 'https://github.com/Spyou/zangetsu-providers',
        description:
          s.description ||
          FALLBACK_MANIFEST.sources.find((fs) => fs.id === s.id)?.description ||
          `${s.name} ${s.type} streaming extension.`,
      };
    });

    if (!customRepoUrl) {
      cachedManifest = { data, timestamp: Date.now() };
    }
    return data;
  } catch (err) {
    if (customRepoUrl) {
      throw err instanceof Error ? err : new Error('Failed to load custom manifest');
    }
    console.warn('Error fetching manifest, returning fallback:', err);
    return FALLBACK_MANIFEST;
  }
}

// ── Script download ───────────────────────────────────────────────────────────

export async function getProviderScript(
  source: ZangetsuSource,
  customRepoUrl?: string
): Promise<string> {
  const cacheKey = `${customRepoUrl || 'default'}:${source.id}:${source.version}`;
  const cached = scriptCache.get(cacheKey);
  if (cached && Date.now() - cached.timestamp < CACHE_TTL) return cached.code;

  let fileUrl = source.file;
  if (!fileUrl.startsWith('http')) {
    const baseRepo = customRepoUrl
      ? customRepoUrl.substring(0, customRepoUrl.lastIndexOf('/'))
      : DEFAULT_REPO_RAW;
    fileUrl = `${baseRepo}/${source.file.replace(/^\//, '')}`;
  }

  await assertSafeRemoteUrl(fileUrl, false);

  const res = await withTimeout(
    safeFetch(
      fileUrl,
      { headers: { 'User-Agent': 'TeaPlus-ProviderClient/1.0', Accept: '*/*' } },
      { allowHttp: false }
    ),
    15_000,
    `download:${source.id}`
  );

  if (!res.ok) {
    throw new Error(`Failed to download provider script from ${fileUrl} (HTTP ${res.status})`);
  }

  const code = await res.text();
  setBoundedCache(scriptCache, cacheKey, { code, timestamp: Date.now() });
  // Invalidate compiled-fn cache when script refreshes
  providerFnCache.delete(cacheKey);
  return code;
}

// ── Provider compilation (cached in node:vm) ──────────────────────────────────

function buildProviderFunctions(
  providerId: string,
  version: string,
  code: string,
  customRepoUrl?: string
): Record<string, Function | null> {
  const fnKey = `${customRepoUrl || 'default'}:${providerId}:${version}`;
  const existing = providerFnCache.get(fnKey);
  if (existing) return existing;

  const host = Object.create(null) as Record<string, any>;
  host.__SOURCE_ID = providerId;
  host.__providers = Object.create(null);
  host.__extractors = Object.create(null);
  host.URL = URL;
  host.URLSearchParams = URLSearchParams;
  host.atob = (s: string) => Buffer.from(String(s), 'base64').toString('binary');
  host.btoa = (s: string) => Buffer.from(String(s), 'binary').toString('base64');

  // Sandboxed fetch with SSRF validation and AbortController timeout kept active through text()
  host.__fetch = async function (_src: string, u: string, opts: any = {}) {
    opts = opts || {};
    const targetUrl = String(u);
    await assertSafeRemoteUrl(targetUrl, true);

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), SANDBOX_FETCH_TIMEOUT_MS);

    const headers = Object.assign(
      {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36',
        Accept: '*/*',
      },
      opts.headers || {}
    );

    const init: RequestInit = {
      method: opts.method || 'GET',
      headers,
      body: opts.body,
      signal: controller.signal,
    };

    try {
      const r = await safeFetch(targetUrl, init, {
        allowHttp: true,
        followRedirects: opts.followRedirects !== false,
      });
      const text = await r.text();
      const hdrs: Record<string, string> = {};
      r.headers.forEach((val, key) => {
        hdrs[key] = val;
      });
      return {
        ok: r.ok,
        status: r.status,
        statusText: r.statusText,
        headers: hdrs,
        url: r.url,
        body: text,
        text: async () => text,
        json: async () => JSON.parse(text),
      };
    } catch (err: any) {
      if (err?.name === 'AbortError') {
        throw new Error(`Request to ${targetUrl} timed out after ${SANDBOX_FETCH_TIMEOUT_MS}ms`);
      }
      throw err;
    } finally {
      clearTimeout(timer);
    }
  };

  host.__console = (_src: string, level: string, logArgs: any[]) => {
    if (level === 'error') console.error(`[${_src}]`, ...logArgs);
  };

  host.htmlText = (html: string) => {
    if (!html) return '';
    return String(html)
      .replace(/<[^>]*>/g, '')
      .replace(/&#x([0-9a-fA-F]+);/g, (_, h) => String.fromCodePoint(parseInt(h, 16)))
      .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(parseInt(d, 10)))
      .replace(/&nbsp;/g, ' ')
      .replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&#39;/g, "'")
      .replace(/&apos;/g, "'")
      .replace(/\s+/g, ' ')
      .trim();
  };

  host.absUrl = (href: string, base: string) => {
    if (!href) return '';
    if (/^https?:\/\//i.test(href)) return href;
    if (href.startsWith('//')) return 'https:' + href;
    if (!base) return href;
    if (href.startsWith('/')) {
      const m = base.match(/^(https?:\/\/[^/]+)/i);
      return m ? m[1] + href : href;
    }
    return base.replace(/\/$/, '') + '/' + href;
  };

  host.unpackJs = (sourceText: string) => {
    const s = String(sourceText);
    const open = s.indexOf("}('");
    const close = s.indexOf(".split('|'),0,{}))");
    if (open === -1 || close <= open) return s;
    const body = s.slice(open + 3, close);
    let end = 0;
    while (end < body.length && body.charAt(end) !== "'") {
      end += body.charAt(end) === '\\' ? 2 : 1;
    }
    if (body.charAt(end + 1) !== ',') return s;
    const payload = body.slice(0, end).replace(/\\'/g, "'");
    const tail = body.slice(end + 2);
    let radix = parseInt(tail, 10);
    if (!(radix >= 2 && radix <= 62)) radix = 62;
    const dictStart = tail.indexOf("'");
    const dictEnd = tail.lastIndexOf("'");
    if (dictStart === -1 || dictEnd <= dictStart) return s;
    const dict = tail.slice(dictStart + 1, dictEnd).split('|');
    const unbase = (t: string) => {
      let a = 0;
      for (const c of t) {
        const d =
          c <= '9'
            ? c.charCodeAt(0) - 48
            : c >= 'a'
              ? c.charCodeAt(0) - 87
              : c.charCodeAt(0) - 29;
        if (d >= radix) return -1;
        a = a * radix + d;
      }
      return a;
    };
    return payload.replace(/[0-9A-Za-z]+/g, (k) => {
      const i = unbase(k);
      return i >= 0 && i < dict.length && dict[i] !== '' ? dict[i] : k;
    });
  };

  host.sha256Hex = async (message: string) =>
    nodeCrypto.createHash('sha256').update(String(message)).digest('hex');

  host.aesCtrDecrypt = async (opts: { keyHex: string; counterHex: string; dataB64: string }) => {
    try {
      if (
        !opts ||
        typeof opts.keyHex !== 'string' ||
        typeof opts.counterHex !== 'string' ||
        typeof opts.dataB64 !== 'string'
      ) {
        throw new Error('Invalid AES-CTR parameters');
      }
      const key = Buffer.from(opts.keyHex, 'hex');
      const ctr = Buffer.from(opts.counterHex, 'hex');
      if (key.length !== 32) {
        throw new Error(`Invalid AES-256 key length (${key.length} bytes, expected 32)`);
      }
      if (ctr.length !== 16) {
        throw new Error(`Invalid AES-CTR IV length (${ctr.length} bytes, expected 16)`);
      }
      const data = Buffer.from(opts.dataB64, 'base64');
      const d = nodeCrypto.createDecipheriv('aes-256-ctr', key, ctr);
      return Buffer.concat([d.update(data), d.final()]).toString('utf8');
    } catch (err: any) {
      throw new Error(`AES decryption failed: ${err?.message || 'invalid input'}`);
    }
  };

  host.base64ToBytes = (b64: string) => Array.from(Buffer.from(String(b64), 'base64'));
  host.bytesToHex = (bytes: number[]) => Buffer.from(bytes).toString('hex');
  host.bytesToB64 = (bytes: number[]) => Buffer.from(bytes).toString('base64');

  const wrapped = `(function() {
    var fetch = function(u, o) { return __fetch(__SOURCE_ID, u, o); };
    var extractVideo = function() { return Promise.reject('Not supported'); };
    var console = {
      log:   function() { __console(__SOURCE_ID, 'log',   Array.from(arguments)); },
      warn:  function() { __console(__SOURCE_ID, 'warn',  Array.from(arguments)); },
      error: function() { __console(__SOURCE_ID, 'error', Array.from(arguments)); }
    };

    ${code}

    __providers[__SOURCE_ID] = {
      getInfo:         typeof getInfo         === 'function' ? getInfo         : null,
      getHome:         typeof getHome         === 'function' ? getHome         : null,
      search:          typeof search          === 'function' ? search          : null,
      popular:         typeof popular         === 'function' ? popular         : null,
      getDetail:       typeof getDetail       === 'function' ? getDetail       : null,
      getEpisodes:     typeof getEpisodes     === 'function' ? getEpisodes     : null,
      getVideoSources: typeof getVideoSources === 'function' ? getVideoSources : null,
      getSettings:     typeof getSettings     === 'function' ? getSettings     : null,
    };
  })();`;

  const context = vm.createContext(host, {
    name: `provider:${providerId}`,
    codeGeneration: { strings: false, wasm: false },
  });
  const script = new vm.Script(wrapped, { filename: `provider-${providerId}.js` });
  script.runInContext(context, { timeout: VM_INIT_TIMEOUT_MS });

  const provider = host.__providers[providerId] as Record<string, Function | null> | undefined;
  if (!provider) throw new Error(`Provider "${providerId}" failed to initialize.`);

  setBoundedCache(providerFnCache, fnKey, provider);
  return provider;
}

// ── Public API ────────────────────────────────────────────────────────────────

/**
 * Execute a single provider method with timeout + compiled-fn caching.
 * Subsequent calls to the same provider reuse the compiled functions — no re-eval.
 */
export async function executeProviderMethod(
  providerId: string,
  method: string,
  args: any[] = [],
  customRepoUrl?: string
): Promise<any> {
  if (!ALLOWED_PROVIDER_METHODS.has(method)) {
    throw new Error(`Method "${method}" is not allowed.`);
  }

  const manifest = await getManifest(customRepoUrl);
  const source = manifest.sources.find((s) => s.id === providerId);
  if (!source) throw new Error(`Provider "${providerId}" not found in manifest.`);

  const code = await getProviderScript(source, customRepoUrl);
  const provider = buildProviderFunctions(providerId, source.version, code, customRepoUrl);

  const targetFn = provider[method];
  if (typeof targetFn !== 'function') {
    throw new Error(`Method "${method}" not implemented by "${providerId}".`);
  }

  return withTimeout(
    Promise.resolve(targetFn.apply(null, args)),
    METHOD_TIMEOUT_MS,
    `${providerId}.${method}`
  );
}
