import { NextResponse } from 'next/server';
import { executeProviderMethod, ALLOWED_PROVIDER_METHODS } from '@/services/providerRunner';

export const runtime = 'nodejs';

const MAX_BODY_BYTES = 64 * 1024;
const RATE_WINDOW_MS = 60_000;
const RATE_LIMIT = 40;
const MAX_ACTIVE_CALLS = 12;
const requestBuckets = new Map<string, { count: number; resetAt: number }>();
let activeCalls = 0;

function checkRateLimit(request: Request): boolean {
  const address = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim()
    || request.headers.get('x-real-ip') || 'unknown';
  const now = Date.now();
  const bucket = requestBuckets.get(address);
  if (!bucket || bucket.resetAt <= now) {
    requestBuckets.set(address, { count: 1, resetAt: now + RATE_WINDOW_MS });
    return true;
  }
  if (bucket.count >= RATE_LIMIT) return false;
  bucket.count += 1;
  if (requestBuckets.size > 5_000) {
    for (const [key, value] of requestBuckets) {
      if (value.resetAt <= now) requestBuckets.delete(key);
    }
  }
  return true;
}

export async function POST(request: Request) {
  if (!checkRateLimit(request)) {
    return NextResponse.json({ success: false, error: 'Too many provider requests.' }, {
      status: 429, headers: { 'Retry-After': '60', 'Cache-Control': 'no-store' },
    });
  }

  const contentLength = Number(request.headers.get('content-length') || 0);
  if (contentLength > MAX_BODY_BYTES) {
    return NextResponse.json({ success: false, error: 'Request body is too large.' }, { status: 413 });
  }

  let body: unknown;
  try {
    const raw = await request.text();
    if (new TextEncoder().encode(raw).byteLength > MAX_BODY_BYTES) {
      return NextResponse.json({ success: false, error: 'Request body is too large.' }, { status: 413 });
    }
    body = JSON.parse(raw);
  } catch {
    return NextResponse.json({ success: false, error: 'Request body must be valid JSON.' }, { status: 400 });
  }

  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return NextResponse.json({ success: false, error: 'Request body must be an object.' }, { status: 400 });
  }

  const input = body as Record<string, unknown>;
  const providerId = input.providerId;
  const method = input.method;
  const args = input.args === undefined ? [] : input.args;
  const repoUrl = input.repoUrl;

  if (typeof providerId !== 'string' || !/^[a-zA-Z0-9_-]{1,100}$/.test(providerId)) {
    return NextResponse.json({ success: false, error: 'Invalid providerId.' }, { status: 400 });
  }
  if (typeof method !== 'string' || !ALLOWED_PROVIDER_METHODS.has(method)) {
    return NextResponse.json({ success: false, error: 'Unsupported provider method.' }, { status: 400 });
  }
  if (!Array.isArray(args) || args.length > 10) {
    return NextResponse.json({ success: false, error: 'Provider args must be an array of at most 10 items.' }, { status: 400 });
  }
  if (repoUrl !== undefined) {
    if (typeof repoUrl !== 'string' || repoUrl.length > 2_048) {
      return NextResponse.json({ success: false, error: 'Invalid repository URL.' }, { status: 400 });
    }
    try {
      const parsed = new URL(repoUrl);
      if (parsed.protocol !== 'https:') throw new Error('HTTPS required');
    } catch {
      return NextResponse.json({ success: false, error: 'Repository URL must be a valid HTTPS URL.' }, { status: 400 });
    }
  }

  if (activeCalls >= MAX_ACTIVE_CALLS) {
    return NextResponse.json({ success: false, error: 'Provider service is busy. Try again shortly.' }, {
      status: 503, headers: { 'Retry-After': '5', 'Cache-Control': 'no-store' },
    });
  }

  activeCalls += 1;
  try {
    const result = await executeProviderMethod(providerId, method, args, repoUrl as string | undefined);
    return NextResponse.json({ success: true, result }, {
      headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' },
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Execution failed';
    return NextResponse.json({ success: false, error: message }, {
      status: 200, headers: { 'Cache-Control': 'no-store' },
    });
  } finally {
    activeCalls = Math.max(0, activeCalls - 1);
  }
}
