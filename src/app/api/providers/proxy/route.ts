import { NextResponse } from 'next/server';

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    let targetUrl = searchParams.get('url');
    let headersParam = searchParams.get('headers');

    if (!targetUrl) {
      return new NextResponse('Missing target URL', { status: 400 });
    }

    const requestOrigin = new URL(request.url).origin;

    // Iteratively unwrap nested proxy URLs to find the actual remote source
    // This fixes 502/403 errors when the rewriter or scraper produces nested /api/providers/proxy?url=...
    let currentTargetUrl = targetUrl;
    let currentHeadersParam: string | null = null;

    // Get all headers params as the log shows they can be duplicated
    const allHeadersParams = searchParams.getAll('headers');
    if (allHeadersParams.length > 0) {
      currentHeadersParam = allHeadersParams[allHeadersParams.length - 1]; // Take the last one
    }

    for (let i = 0; i < 5; i++) {
      if (
        currentTargetUrl.startsWith('/') ||
        currentTargetUrl.startsWith(requestOrigin) ||
        currentTargetUrl.includes('/api/providers/proxy')
      ) {
        try {
          const urlObj = new URL(currentTargetUrl, requestOrigin);
          const nestedUrl = urlObj.searchParams.get('url');
          
          // Check for duplicated headers in nested query too
          const nestedHeaders = urlObj.searchParams.getAll('headers');
          
          if (nestedUrl && nestedUrl !== currentTargetUrl) {
            currentTargetUrl = nestedUrl;
            if (nestedHeaders.length > 0) {
              currentHeadersParam = nestedHeaders[nestedHeaders.length - 1];
            }
          } else {
            break;
          }
        } catch (e) {
          break;
        }
      } else {
        break;
      }
    }

    targetUrl = currentTargetUrl;
    headersParam = currentHeadersParam;

    // Final sanity check: targetUrl must be absolute and remote
    if (!targetUrl.startsWith('http')) {
      return new NextResponse(`Invalid target URL: ${targetUrl}`, { status: 400 });
    }

    let parsedHeaders: Record<string, string> = {
      'User-Agent':
        request.headers.get('user-agent') ||
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36',
      Accept: '*/*',
      'Accept-Language': request.headers.get('accept-language') || 'en-US,en;q=0.9',
      'Sec-Ch-Ua': '"Not_A Brand";v="8", "Chromium";v="120", "Google Chrome";v="120"',
      'Sec-Ch-Ua-Mobile': '?0',
      'Sec-Ch-Ua-Platform': '"Windows"',
      'Sec-Fetch-Mode': 'no-cors',
      'Sec-Fetch-Site': 'cross-site',
      'Sec-Fetch-Dest': 'video',
    };

    if (headersParam) {
      try {
        const extraHeaders = JSON.parse(headersParam);
        // Normalize keys to lowercase for consistent overriding
        for (const [key, value] of Object.entries(extraHeaders)) {
          const lowerKey = key.toLowerCase();
          // Find if we already have this header (case-insensitive) and replace it
          const existingKey = Object.keys(parsedHeaders).find(k => k.toLowerCase() === lowerKey);
          if (existingKey) {
            delete parsedHeaders[existingKey];
          }
          parsedHeaders[key] = value as string;
        }
      } catch (e) {
        // Ignore parse error
      }
    }

    // Add Referer/Origin if missing — critical for Hubcloud/Dood/etc.
    if (!parsedHeaders['Referer'] && !parsedHeaders['referer']) {
      try {
        const urlObj = new URL(targetUrl);
        // Special case for Pixeldrain: they sometimes block if Referer is the API itself
        if (urlObj.hostname.includes('pixeldrain.com')) {
          parsedHeaders['Referer'] = 'https://pixeldrain.com/';
        } else {
          parsedHeaders['Referer'] = urlObj.origin + '/';
        }
        parsedHeaders['Origin'] = urlObj.origin;
      } catch (e) {
        // Ignore
      }
    }

    // Support Range headers for direct video seeking
    const rangeHeader = request.headers.get('range');
    if (rangeHeader) {
      parsedHeaders['Range'] = rangeHeader;
    }

    const res = await fetch(targetUrl, {
      headers: parsedHeaders,
      redirect: 'follow',
    });

    if (!res.ok && res.status !== 206) {
      return new NextResponse(`Upstream failed with status ${res.status}`, { status: res.status });
    }

    const contentType = res.headers.get('content-type') || '';
    const isM3U8 =
      targetUrl.includes('.m3u8') ||
      contentType.includes('application/vnd.apple.mpegurl') ||
      contentType.includes('application/x-mpegurl') ||
      (await isM3U8Content(res));

    if (isM3U8) {
      const text = await res.text();
      const baseUrl = new URL(res.url); // Use the final URL after redirects

      // Rewrite segment URLs and nested playlist URLs
      const rewritten = text
        .split('\n')
        .map((line) => {
          const trimmed = line.trim();
          if (!trimmed) return line;

          if (trimmed.startsWith('#')) {
            // Handle URI= attributes in tags like #EXT-X-STREAM-INF or #EXT-X-MEDIA
            return line.replace(/URI=["']([^"']+)["']/g, (match, uri) => {
              const fullUrl = new URL(uri, baseUrl).toString();
              if (fullUrl.includes('/api/providers/proxy')) return match;
              return `URI="/api/providers/proxy?url=${encodeURIComponent(
                fullUrl
              )}&headers=${encodeURIComponent(JSON.stringify(parsedHeaders))}"`;
            });
          }

          // Resolve relative or absolute URL for segments
          const fullUrl = new URL(trimmed, baseUrl).toString();
          if (fullUrl.includes('/api/providers/proxy')) return line;
          
          return `/api/providers/proxy?url=${encodeURIComponent(fullUrl)}&headers=${encodeURIComponent(
            JSON.stringify(parsedHeaders)
          )}`;
        })
        .join('\n');

      return new NextResponse(rewritten, {
        headers: {
          'Content-Type': 'application/vnd.apple.mpegurl',
          'Access-Control-Allow-Origin': '*',
          'Cache-Control': 'no-cache',
        },
      });
    }

    // Forward binary media as it arrives. A full-file buffer delays playback
    // for large MKV sources and prevents the transcoder from starting promptly.
    const responseHeaders: Record<string, string> = {
      'Content-Type': contentType || 'video/MP2T',
      'Access-Control-Allow-Origin': '*',
      'Cache-Control': 'public, max-age=3600',
    };

    // Forward range response headers
    if (res.status === 206) {
      const contentRange = res.headers.get('content-range');
      const contentLength = res.headers.get('content-length');
      if (contentRange) responseHeaders['Content-Range'] = contentRange;
      if (contentLength) responseHeaders['Content-Length'] = contentLength;
    }

    return new NextResponse(res.body, {
      status: res.status,
      headers: responseHeaders,
    });
  } catch (error: any) {
    console.error('Stream proxy error:', error);
    return new NextResponse('Stream proxy failed', { status: 502 });
  }
}

async function isM3U8Content(res: Response): Promise<boolean> {
  const contentType = (res.headers.get('content-type') || '').toLowerCase();
  const url = res.url.toLowerCase();
  
  if (
    contentType.includes('application/vnd.apple.mpegurl') ||
    contentType.includes('application/x-mpegurl') ||
    contentType.includes('audio/mpegurl') ||
    url.includes('.m3u8')
  ) {
    return true;
  }
  return false;
}
