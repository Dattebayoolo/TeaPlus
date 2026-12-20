import { NextResponse, type NextRequest } from 'next/server';
import { readFile } from 'node:fs/promises';
import path from 'node:path';

const MIME_TYPES: Record<string, string> = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
};

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ filename: string }> }
) {
  const { filename } = await params;

  if (
    !filename ||
    filename !== path.basename(filename) ||
    !/^[a-zA-Z0-9_.-]+$/.test(filename) ||
    filename.startsWith('.')
  ) {
    return new NextResponse('Invalid filename', { status: 400 });
  }

  const extension = path.extname(filename).toLowerCase();
  const contentType = MIME_TYPES[extension];
  if (!contentType) return new NextResponse('Unsupported media type', { status: 415 });

  const mediaRoot = path.resolve(
    process.env.MEDIA_STORAGE_DIR || path.join(process.cwd(), 'storage', 'media')
  );
  const filePath = path.resolve(mediaRoot, filename);
  if (!filePath.startsWith(mediaRoot + path.sep)) {
    return new NextResponse('Invalid file path', { status: 400 });
  }

  try {
    const file = await readFile(filePath);
    return new NextResponse(new Uint8Array(file), {
      headers: {
        'Content-Type': contentType,
        'X-Content-Type-Options': 'nosniff',
        'Cache-Control': 'private, max-age=3600',
      },
    });
  } catch (error) {
    const code = (error as NodeJS.ErrnoException)?.code;
    if (code === 'ENOENT' || code === 'ENOTDIR') {
      return new NextResponse('File not found', { status: 404 });
    }
    console.error('Media file read failed:', error);
    return new NextResponse('Unable to read media file', { status: 500 });
  }
}
