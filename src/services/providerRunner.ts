import nodeCrypto from 'node:crypto';
import dns from 'node:dns/promises';
import net from 'node:net';
import vm from 'node:vm';
import type { ZangetsuManifest, ZangetsuSource } from '@/types/provider';

const DEFAULT_REPO_RAW = 'https://raw.githubusercontent.com/Spyou/zangetsu-providers/main';
// Official extension repository used when the user has not configured a repo.
// Without a default source the manifest is empty and no title can play.
const OFFICIAL_REPO_URL = 'https://github.com/Spyou/zangetsu-providers';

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
const providerContexts = new WeakMap<object, vm.Context>();
const VM_METHOD_SYNC_TIMEOUT_MS = 2_000;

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

// ── Fallback ──────────────────────────────────────────────────────────────────
// Fallback manifest is now empty to prioritize the Extension Repository system.
export const FALLBACK_MANIFEST: ZangetsuManifest = {
  name: 'Extensions Hub',
  description: 'Dynamic extensions repository for streaming scrapers.',
  sources: [],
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
async function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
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

export interface ManifestLoad {
  manifest: ZangetsuManifest;
  manifestUrl: string;
  usingFallback: boolean;
  error?: string;
}

function describeFetchError(err: unknown): string {
  const cause = (err as { cause?: { code?: string; message?: string } })?.cause;
  const code = cause?.code;
  if (code === 'SELF_SIGNED_CERT_IN_CHAIN' || code === 'UNABLE_TO_VERIFY_LEAF_SIGNATURE') {
    return 'The repository certificate was rejected by this computer’s trust store.';
  }
  if (err instanceof Error && err.message) return err.message;
  return 'Could not download the repository.';
}

/**
 * Turn a GitHub repo page, tree link, blob link, or raw file URL into manifest URLs.
 * A plain repository is tried on `main`, then `master`.
 */
export function manifestCandidates(rawInput: string): string[] {
  const input = rawInput.trim();
  let parsed: URL;
  try {
    parsed = new URL(input);
  } catch {
    throw new Error('Enter a full https URL for the repository.');
  }
  if (parsed.protocol !== 'https:') {
    throw new Error('Repository URLs must use https.');
  }

  const host = parsed.hostname.toLowerCase();
  const parts = parsed.pathname
    .split('/')
    .filter(Boolean)
    .map((part) => {
      try {
        return decodeURIComponent(part);
      } catch {
        return part;
      }
    });

  if (host === 'github.com') {
    if (parts.length < 2) {
      throw new Error('That GitHub URL is missing an owner and repository name.');
    }
    const [owner, repoRaw, kind, branch, ...rest] = parts;
    const repo = repoRaw.replace(/\.git$/i, '');

    if ((kind === 'blob' || kind === 'tree') && branch) {
      const path =
        kind === 'blob'
          ? rest.join('/')
          : [...rest, 'index.json'].join('/');
      
      // If the path doesn't end in .json, assume it's a folder containing index.json
      const finalPath = path.endsWith('.json') ? path : `${path.replace(/\/$/, '')}/index.json`;
      
      return [`https://raw.githubusercontent.com/${owner}/${repo}/${branch}/${finalPath}`];
    }
    
    // For a base repo URL, try common default branches and the root index.json
    return ['main', 'master', 'dev'].map(
      (defaultBranch) =>
        `https://raw.githubusercontent.com/${owner}/${repo}/${defaultBranch}/index.json`
    );
  }

  // Handle Codeberg / Gitea / Custom Git hosts (simplistic approach)
  if (host === 'codeberg.org') {
    const [owner, repo] = parts;
    return [`https://codeberg.org/${owner}/${repo}/raw/branch/main/index.json`];
  }

  const asString = parsed.toString();
  if (asString.endsWith('.json')) return [asString];
  return [`${asString.replace(/\/$/, '')}/index.json`];
}

async function fetchManifestDocument(url: string, isCustom: boolean): Promise<ZangetsuManifest> {
  await assertSafeRemoteUrl(url, false);

  const res = await withTimeout(
    safeFetch(
      url,
      {
        headers: { 'User-Agent': 'TeaPlus-ProviderClient/1.0', Accept: 'application/json' },
        next: isCustom ? { revalidate: 0 } : { revalidate: 1800 },
      },
      { allowHttp: false }
    ),
    10_000,
    'getManifest'
  );

  if (!res.ok) {
    throw new Error(`Failed to fetch manifest from ${url} (HTTP ${res.status})`);
  }

  const data = (await res.json()) as ZangetsuManifest;
  if (!data || !Array.isArray(data.sources)) {
    throw new Error('Invalid manifest format: missing sources array');
  }

  const baseUrl = url.substring(0, url.lastIndexOf('/'));
  data.sources = data.sources.map((source) => {
    const rawLogo = typeof source.logo === 'string' ? source.logo : '';
    const resolvedLogo = rawLogo.startsWith('http')
      ? rawLogo
      : rawLogo
        ? `${baseUrl}/${rawLogo.replace(/^\//, '')}`
        : '';
        
    let fileUrl = source.file;
    if (!fileUrl.startsWith('http')) {
      fileUrl = `${baseUrl}/${fileUrl.replace(/^\//, '')}`;
    }

    return {
      ...source,
      logo: resolvedLogo,
      file: fileUrl, // Ensure file URL is fully resolved
      sourceRepo: isCustom ? url : 'https://github.com/Spyou/zangetsu-providers',
      customRepoUrl: isCustom ? url : undefined,
      description:
        source.description ||
        FALLBACK_MANIFEST.sources.find((item) => item.id === source.id)?.description ||
        `${source.name} ${source.type} streaming extension.`,
    };
  });
  data.resolvedManifestUrl = url;
  return data;
}

function shouldTryNextCandidate(err: unknown): boolean {
  const message = err instanceof Error ? err.message : '';
  return /HTTP 404|Invalid manifest format|Unexpected token|not valid JSON/i.test(message);
}

export async function loadManifest(customRepoUrl?: string): Promise<ManifestLoad> {
  if (!customRepoUrl && cachedManifest && Date.now() - cachedManifest.timestamp < CACHE_TTL) {
    return {
      manifest: cachedManifest.data,
      manifestUrl: cachedManifest.data.resolvedManifestUrl || '',
      usingFallback: false,
    };
  }

  // When no custom repo is supplied, fall back to the official extension
  // repository so there is always a default set of sources available.
  const repoUrl = customRepoUrl || OFFICIAL_REPO_URL;
  const candidates = manifestCandidates(repoUrl);
  let lastError: unknown;

  for (const url of candidates) {
    try {
      const manifest = await fetchManifestDocument(url, Boolean(customRepoUrl));
      if (!customRepoUrl) {
        cachedManifest = { data: manifest, timestamp: Date.now() };
      }
      return { manifest, manifestUrl: url, usingFallback: false };
    } catch (err) {
      lastError = err;
      if (shouldTryNextCandidate(err)) continue;
      break;
    }
  }

  const error = describeFetchError(lastError);
  if (customRepoUrl) {
    throw new Error(error);
  }

  console.warn('Error fetching manifest, returning fallback:', lastError);
  return {
    manifest: { ...FALLBACK_MANIFEST, usingFallback: true, manifestError: error },
    manifestUrl: '',
    usingFallback: true,
    error,
  };
}

export async function getManifest(customRepoUrl?: string): Promise<ZangetsuManifest> {
  return (await loadManifest(customRepoUrl)).manifest;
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

  /**
   * Native video extractor helper.
   * Supports common embed types (RabbitStream, MegaCloud, DoodStream, etc.)
   */
  host.__extractVideo = async function (_src: string, url: string, type?: string, opts: any = {}) {
    const targetUrl = String(url);
    await assertSafeRemoteUrl(targetUrl, true);

    // RabbitStream / MegaCloud / Dokicloud often share the same extraction logic
    if (type === 'rabbit' || type === 'megacloud' || targetUrl.includes('megacloud.tv') || targetUrl.includes('dokicloud.one') || targetUrl.includes('rabbitstream.net')) {
      try {
        // Basic extraction for Rabbit/Mega: fetch the embed and look for sources
        const res = await host.__fetch(_src, targetUrl, { headers: opts.headers });
        const html = res.body;
        
        // This is a simplified version. Real RabbitStream extraction involves 
        // complex key exchanges and decryption. 
        // We'll provide a placeholder or try to find common patterns.
        const match = html.match(/sources:\s*(\[.*?\])/);
        if (match) {
          return JSON.parse(match[1]);
        }
        
        // If not found in HTML, it might be in a separate JSON call
        const idMatch = targetUrl.match(/embed-\d+\/([^?#]+)/);
        if (idMatch) {
          const id = idMatch[1];
          const apiUrl = targetUrl.includes('megacloud') 
            ? `https://megacloud.tv/embed-2/ajax/e-1/getSources?id=${id}`
            : `https://rabbitstream.net/ajax/v2/embed-4/getSources?id=${id}`;
          
          const apiRes = await host.__fetch(_src, apiUrl, { 
            headers: { 'X-Requested-With': 'XMLHttpRequest', 'Referer': targetUrl } 
          });
          return JSON.parse(apiRes.body);
        }
      } catch (err) {
        console.warn(`[${_src}] Rabbit/Mega extraction failed:`, err);
      }
    }

    // DoodStream
    if (type === 'dood' || targetUrl.includes('dood')) {
      try {
        const res = await host.__fetch(_src, targetUrl);
        const html = res.body;
        const md = html.match(/\?token=([^&"']+)/);
        const pass = html.match(/\/pass_md5\/([^"']+)/);
        if (md && pass) {
          const passUrl = `https://d0000d.com/pass_md5/${pass[1]}`;
          const passRes = await host.__fetch(_src, passUrl, { headers: { 'Referer': targetUrl } });
          const finalUrl = `${passRes.body}${Math.random().toString(36).substring(2)}?token=${md[1]}&expiry=${Date.now()}`;
          return [{ url: finalUrl, quality: 'Auto', container: 'mp4' }];
        }
      } catch (err) {
        console.warn(`[${_src}] DoodStream extraction failed:`, err);
      }
    }

    return Promise.reject(`Extraction for type "${type || 'unknown'}" is not yet fully implemented or supported for URL: ${targetUrl}`);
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

  /**
   * Extremely lightweight "Cheerio-lite" parser using Regex.
   * Scrapers need to find links, images, and text inside tags.
   */
  host.loadHtml = (html: string) => {
    const s = String(html);
    return {
      find: (selector: string) => {
        // Very basic selector support: tag, .class, #id
        let regex: RegExp;
        if (selector.startsWith('.')) {
          regex = new RegExp(`<\\w+[^>]*class=["'][^"']*${selector.substring(1)}[^"']*["'][^>]*>([\\s\\S]*?)<\\/\\w+>`, 'gi');
        } else if (selector.startsWith('#')) {
          regex = new RegExp(`<\\w+[^>]*id=["']${selector.substring(1)}["'][^>]*>([\\s\\S]*?)<\\/\\w+>`, 'gi');
        } else {
          regex = new RegExp(`<${selector}[^>]*>([\\s\\S]*?)<\\/${selector}>`, 'gi');
        }
        
        const results: any[] = [];
        let match;
        while ((match = regex.exec(s)) !== null) {
          const content = match[1];
          const fullTag = match[0];
          results.push({
            text: () => host.htmlText(content),
            html: () => content,
            attr: (name: string) => {
              const attrMatch = fullTag.match(new RegExp(`${name}=["']([^"']*)["']`, 'i'));
              return attrMatch ? attrMatch[1] : null;
            }
          });
        }
        
        const api = results as any;
        api.first = () => results[0] || { text: () => '', html: () => '', attr: () => null };
        api.attr = (name: string) => api.first().attr(name);
        api.text = () => api.first().text();
        return api;
      }
    };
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
      throw new Error(`AES-CTR decryption failed: ${err?.message || 'invalid input'}`);
    }
  };

  host.aesCbcDecrypt = async (opts: { keyHex: string; ivHex: string; dataB64: string }) => {
    try {
      if (
        !opts ||
        typeof opts.keyHex !== 'string' ||
        typeof opts.ivHex !== 'string' ||
        typeof opts.dataB64 !== 'string'
      ) {
        throw new Error('Invalid AES-CBC parameters');
      }
      const key = Buffer.from(opts.keyHex, 'hex');
      const iv = Buffer.from(opts.ivHex, 'hex');
      const data = Buffer.from(opts.dataB64, 'base64');
      const d = nodeCrypto.createDecipheriv('aes-256-cbc', key, iv);
      d.setAutoPadding(true);
      return Buffer.concat([d.update(data), d.final()]).toString('utf8');
    } catch (err: any) {
      throw new Error(`AES-CBC decryption failed: ${err?.message || 'invalid input'}`);
    }
  };

  host.md5Hex = (message: string) =>
    nodeCrypto.createHash('md5').update(String(message)).digest('hex');

  host.base64ToBytes = (b64: string) => Array.from(Buffer.from(String(b64), 'base64'));
  host.bytesToHex = (bytes: number[]) => Buffer.from(bytes).toString('hex');
  host.bytesToB64 = (bytes: number[]) => Buffer.from(bytes).toString('base64');

  const wrapped = `(function() {
    var fetch = function(u, o) { return __fetch(__SOURCE_ID, u, o); };
    var extractVideo = function(u, t, o) { return __extractVideo(__SOURCE_ID, u, t, o); };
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

  providerContexts.set(provider, context);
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
  if (!source) {
    throw new Error('No extensions added. Please install extensions from the Extensions Manager.');
  }

  const code = await getProviderScript(source, customRepoUrl);
  const provider = buildProviderFunctions(providerId, source.version, code, customRepoUrl);

  const targetFn = provider[method];
  if (typeof targetFn !== 'function') {
    throw new Error(`Method "${method}" not implemented by "${providerId}".`);
  }

  // Invoke the provider method inside its VM context. Calling targetFn.apply()
  // from the host bypasses vm's synchronous execution timeout and lets a
  // provider's infinite loop block the entire Node.js event loop.
  const context = providerContexts.get(provider);
  if (!context) throw new Error(`Provider "${providerId}" runtime context is unavailable.`);
  (context as Record<string, unknown>).__invokeMethod = method;
  (context as Record<string, unknown>).__invokeArgs = args;
  const invocation = new vm.Script(
    '__providers[__SOURCE_ID][__invokeMethod].apply(null, __invokeArgs)',
    { filename: `provider-${providerId}-invoke.js` }
  );
  const result = invocation.runInContext(context, { timeout: VM_METHOD_SYNC_TIMEOUT_MS });

  return withTimeout(
    Promise.resolve(result),
    METHOD_TIMEOUT_MS,
    `${providerId}.${method}`
  );
}
