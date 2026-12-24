import { NextResponse } from 'next/server';
import { loadManifest, FALLBACK_MANIFEST } from '@/services/providerRunner';

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const customRepoUrl = searchParams.get('repoUrl') || undefined;

  try {
    const loaded = await loadManifest(customRepoUrl);
    return NextResponse.json({
      ...loaded.manifest,
      resolvedManifestUrl: loaded.manifestUrl,
      usingFallback: loaded.usingFallback,
      manifestError: loaded.error ?? loaded.manifest.manifestError ?? null,
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Could not load that repository.';
    if (customRepoUrl) {
      return NextResponse.json({ error: message }, { status: 400 });
    }
    console.error('Manifest fetch error:', error);
    return NextResponse.json(
      {
        ...FALLBACK_MANIFEST,
        usingFallback: true,
        manifestError: message,
      },
      { status: 200 },
    );
  }
}
