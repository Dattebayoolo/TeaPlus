import type { ProviderVideoSource } from '@/types/provider';

export interface PacketVerificationProgress {
  bytesReceived: number;
  rateStr: string;
  stage: 'handshake' | 'receiving' | 'verified' | 'failed';
  error?: string;
}

export interface PacketVerificationResult {
  ok: boolean;
  bytesReceived: number;
  durationMs: number;
  contentType?: string;
  error?: string;
}

// Client-side cache to prevent redundant stream probe requests
const VERIFY_CACHE = new Map<string, { result: PacketVerificationResult; timestamp: number }>();
const VERIFY_CACHE_MAX_ENTRIES = 100;
const VERIFY_CACHE_TTL_MS = 3 * 60 * 1000; // 3 minutes

/**
 * Actively probe and receive stream data packets to verify the stream is genuinely
 * healthy and playable before exiting the loading screen.
 */
export async function verifyStreamPackets(
  source: ProviderVideoSource,
  onProgress?: (progress: PacketVerificationProgress) => void,
  timeoutMs = 5500
): Promise<PacketVerificationResult> {
  const startTime = Date.now();

  if (!source || !source.url) {
    onProgress?.({
      bytesReceived: 0,
      rateStr: '0 KB/s',
      stage: 'failed',
      error: 'Empty source URL',
    });
    return { ok: false, bytesReceived: 0, durationMs: 0, error: 'Empty source URL' };
  }

  // Check verification cache
  const cacheKey = `${source.providerId || ''}::${source.url}::${source.quality || ''}`;
  const cached = VERIFY_CACHE.get(cacheKey);
  if (cached && Date.now() - cached.timestamp < VERIFY_CACHE_TTL_MS) {
    onProgress?.({
      bytesReceived: cached.result.bytesReceived,
      rateStr: 'Cached',
      stage: cached.result.ok ? 'verified' : 'failed',
      error: cached.result.error,
    });
    return cached.result;
  }

  const saveCache = (res: PacketVerificationResult) => {
    if (VERIFY_CACHE.size >= VERIFY_CACHE_MAX_ENTRIES && !VERIFY_CACHE.has(cacheKey)) {
      const oldestKey = VERIFY_CACHE.keys().next().value;
      if (oldestKey !== undefined) VERIFY_CACHE.delete(oldestKey);
    }
    VERIFY_CACHE.set(cacheKey, { result: res, timestamp: Date.now() });
    return res;
  };

  onProgress?.({
    bytesReceived: 0,
    rateStr: '0 KB/s',
    stage: 'handshake',
  });

  const calcRate = (bytes: number) => {
    const elapsedSec = Math.max(0.1, (Date.now() - startTime) / 1000);
    const kbs = bytes / 1024 / elapsedSec;
    if (kbs > 1024) return `${(kbs / 1024).toFixed(1)} MB/s`;
    return `${Math.round(kbs)} KB/s`;
  };

  // Iframe embeds cannot be packet-verified from the browser because their
  // content is intentionally cross-origin. A successful HEAD/GET response is
  // not proof of playback, and a blocked probe must never be reported as bytes.
  if (source.container === 'iframe') {
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), timeoutMs);
      const testUrl = `/api/providers/proxy?url=${encodeURIComponent(source.url)}`;
      const response = await fetch(testUrl, {
        method: 'GET',
        headers: { Range: 'bytes=0-1023' },
        signal: controller.signal,
      });
      clearTimeout(timeout);

      if (!response.ok && response.status !== 206) {
        await response.body?.cancel().catch(() => {});
        const error = `Embed host returned HTTP ${response.status}; playback cannot be verified.`;
        onProgress?.({ bytesReceived: 0, rateStr: '0 KB/s', stage: 'failed', error });
        return saveCache({ ok: false, bytesReceived: 0, durationMs: Date.now() - startTime, error });
      }

      const contentLength = Number(response.headers.get('content-length') || 0);
      await response.body?.cancel().catch(() => {});
      const error = 'Embed host responded, but iframe playback cannot be packet-verified.';
      onProgress?.({ bytesReceived: 0, rateStr: '0 KB/s', stage: 'failed', error });
      return saveCache({
        ok: false,
        bytesReceived: 0,
        durationMs: Date.now() - startTime,
        contentType: response.headers.get('content-type') || 'iframe/embed',
        error: contentLength > 0 ? error : 'Embed response did not provide verifiable media bytes.',
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Embed host probe failed.';
      onProgress?.({ bytesReceived: 0, rateStr: '0 KB/s', stage: 'failed', error: message });
      return saveCache({ ok: false, bytesReceived: 0, durationMs: Date.now() - startTime, error: message });
    }
  }

  // 2. Direct Video or HLS streams
  const isM3U8 =
    source.url.includes('.m3u8') ||
    source.container === 'hls' ||
    source.url.includes('m3u8=true');

  const proxyUrl = `/api/providers/proxy?url=${encodeURIComponent(source.url)}${
    source.headers ? `&headers=${encodeURIComponent(JSON.stringify(source.headers))}` : ''
  }`;

  // We test via proxy first (bypasses CORS restrictions) and fallback to direct
  const candidateUrls = [proxyUrl, source.url];

  let totalBytes = 0;
  let lastError = '';

  for (const testUrl of candidateUrls) {
    let timeout: ReturnType<typeof setTimeout> | undefined;
    try {
      const controller = new AbortController();
      timeout = setTimeout(() => controller.abort(), timeoutMs);

      const headers: Record<string, string> = { ...(source.headers || {}) };
      if (!isM3U8) headers['Range'] = 'bytes=0-524287';

      let res: Response;
      try {
        res = await fetch(testUrl, { headers, signal: controller.signal });
      } catch (error) {
        throw error;
      }

      if (!res.ok && res.status !== 206) {
        lastError = `HTTP ${res.status}`;
        continue;
      }

      const contentType = res.headers.get('content-type') || '';

      // If HLS .m3u8
      if (isM3U8) {
        const text = await res.text();
        clearTimeout(timeout);
        totalBytes += new TextEncoder().encode(text).byteLength;

        onProgress?.({
          bytesReceived: totalBytes,
          rateStr: calcRate(totalBytes),
          stage: 'receiving',
        });

        // Verify valid HLS manifest
        if (!text.includes('#EXTM3U')) {
          lastError = 'Invalid HLS playlist (#EXTM3U missing)';
          continue;
        }

        // Find the first media segment URL to actually stream data packets!
        const lines = text.split('\n');
        const firstSeg = lines.find((l) => {
          const t = l.trim();
          return t.length > 0 && !t.startsWith('#');
        })?.trim();

        let segmentBytes = 0;
        if (firstSeg) {
          let segUrl = firstSeg;
          if (!segUrl.startsWith('http')) {
            const baseUrl = source.url.substring(0, source.url.lastIndexOf('/') + 1);
            segUrl = new URL(firstSeg, baseUrl).toString();
          }

          const segProxy = `/api/providers/proxy?url=${encodeURIComponent(segUrl)}${
            source.headers ? `&headers=${encodeURIComponent(JSON.stringify(source.headers))}` : ''
          }`;

          const segController = new AbortController();
          const segTimeout = setTimeout(() => segController.abort(), 4000);
          try {
            const segRes = await fetch(segProxy, {
              headers: { ...(source.headers || {}), Range: 'bytes=0-262143' },
              signal: segController.signal,
            }).catch(() => null);

            if (segRes && (segRes.ok || segRes.status === 206)) {
              if (segRes.body) {
                const reader = segRes.body.getReader();
                let chunkCount = 0;
                try {
                  while (chunkCount < 4) {
                    const { done, value } = await reader.read();
                    if (done) break;
                    if (value) {
                      segmentBytes += value.byteLength;
                      totalBytes += value.byteLength;
                      onProgress?.({
                        bytesReceived: totalBytes,
                        rateStr: calcRate(totalBytes),
                        stage: 'receiving',
                      });
                    }
                    chunkCount++;
                  }
                } finally {
                  await reader.cancel().catch(() => {});
                  reader.releaseLock();
                }
              } else {
                const buf = await segRes.arrayBuffer();
                segmentBytes += buf.byteLength;
                totalBytes += buf.byteLength;
              }
            }
          } finally {
            clearTimeout(segTimeout);
          }
        }

        if (segmentBytes > 0) {
          onProgress?.({
            bytesReceived: totalBytes,
            rateStr: calcRate(totalBytes),
            stage: 'verified',
          });
          return saveCache({
            ok: true,
            bytesReceived: totalBytes,
            durationMs: Date.now() - startTime,
            contentType: contentType || 'application/vnd.apple.mpegurl',
          });
        }
      } else {
        // Direct video (MP4 / MKV)
        if (res.body) {
          const reader = res.body.getReader();
          let chunkCount = 0;
          try {
            while (chunkCount < 6) {
              const { done, value } = await reader.read();
              if (done) break;
              if (value) {
                totalBytes += value.byteLength;
                onProgress?.({
                  bytesReceived: totalBytes,
                  rateStr: calcRate(totalBytes),
                  stage: 'receiving',
                });
              }
              chunkCount++;
            }
          } finally {
            await reader.cancel().catch(() => {});
            reader.releaseLock();
          }
        } else {
          const buf = await res.arrayBuffer();
          totalBytes += buf.byteLength;
          onProgress?.({
            bytesReceived: totalBytes,
            rateStr: calcRate(totalBytes),
            stage: 'receiving',
          });
        }
        clearTimeout(timeout);

        if (totalBytes > 0) {
          onProgress?.({
            bytesReceived: totalBytes,
            rateStr: calcRate(totalBytes),
            stage: 'verified',
          });
          return saveCache({
            ok: true,
            bytesReceived: totalBytes,
            durationMs: Date.now() - startTime,
            contentType,
          });
        }
      }
    } catch (e: any) {
      lastError = e?.message || 'Network packet timeout';
    } finally {
      if (timeout !== undefined) clearTimeout(timeout);
    }
  }

  onProgress?.({
    bytesReceived: totalBytes,
    rateStr: '0 KB/s',
    stage: 'failed',
    error: lastError || '0 data packets received',
  });

  return saveCache({
    ok: false,
    bytesReceived: totalBytes,
    durationMs: Date.now() - startTime,
    error: lastError || '0 data packets received from host',
  });
}
