import { execFile } from 'node:child_process';
import { dirname, join } from 'node:path';
import { promisify } from 'node:util';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const execute = promisify(execFile);

export async function GET(request: Request) {
  const input = new URL(request.url).searchParams.get('url');
  try {
    if (!input) throw new Error('Missing URL');
    const source = new URL(input);
    if (!['http:', 'https:'].includes(source.protocol)) throw new Error('Invalid URL');
    const ffmpeg = process.env.FFMPEG_PATH;
    const probe = ffmpeg
      ? join(dirname(ffmpeg), /\.exe$/i.test(ffmpeg) ? 'ffprobe.exe' : 'ffprobe')
      : 'ffprobe';
    const { stdout } = await execute(
      probe,
      [
        '-v',
        'error',
        '-show_entries',
        'format=duration',
        '-of',
        'default=noprint_wrappers=1:nokey=1',
        source.href,
      ],
      { timeout: 10000, maxBuffer: 1024 * 1024, signal: request.signal },
    );
    const duration = Number(stdout.trim());
    return Response.json({ duration: Number.isFinite(duration) && duration > 0 ? duration : null });
  } catch {
    return Response.json({ duration: null }, { status: 502 });
  }
}
