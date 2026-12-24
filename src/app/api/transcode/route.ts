import { spawn } from 'node:child_process';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// Stream fragmented MP4 so playback can start before conversion finishes.
export async function GET(request: Request) {
  const input = new URL(request.url).searchParams.get('url');
  let source: URL;
  try {
    if (!input) throw new Error('Missing source');
    source = new URL(input);
    if (source.protocol !== 'https:' && source.protocol !== 'http:')
      throw new Error('Invalid source');
  } catch {
    return Response.json({ error: 'A valid HTTP media URL is required.' }, { status: 400 });
  }

  const requestedStart = Number(new URL(request.url).searchParams.get('start') || 0);
  const start = Number.isFinite(requestedStart) && requestedStart > 0 ? requestedStart : 0;

  const ffmpeg = spawn(
    process.env.FFMPEG_PATH || 'ffmpeg',
    [
      '-hide_banner',
      '-loglevel',
      'error',
      '-nostdin',
      ...(start ? ['-ss', String(start)] : []),
      '-i',
      source.href,
      '-map',
      '0:v:0',
      '-map',
      '0:a:0?',
      '-sn',
      '-vf',
      'scale=1920:1080:force_original_aspect_ratio=decrease:force_divisible_by=2,format=yuv420p',
      '-c:v',
      'libx264',
      '-preset',
      'veryfast',
      '-crf',
      '23',
      '-c:a',
      'aac',
      '-ac',
      '2',
      '-b:a',
      '192k',
      '-movflags',
      'frag_keyframe+empty_moov+default_base_moof',
      '-f',
      'mp4',
      'pipe:1',
    ],
    { stdio: ['ignore', 'pipe', 'pipe'] },
  );

  // Consume diagnostic output while the encoder runs.
  ffmpeg.stderr.resume();
  const stop = () => {
    ffmpeg.kill();
  };
  request.signal.addEventListener('abort', stop, { once: true });
  ffmpeg.once('close', () => request.signal.removeEventListener('abort', stop));
  const failure = new Promise<never>((_, reject) => {
    ffmpeg.once('error', reject);
  });
  const chunks = ffmpeg.stdout[Symbol.asyncIterator]();
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const first = await Promise.race([
      chunks.next(),
      failure,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error('Encoder startup timed out')), 10000);
      }),
    ]);
    if (first.done) throw new Error('Encoder produced no output');
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(first.value);
      },
      async pull(controller) {
        try {
          const chunk = await chunks.next();
          if (chunk.done) controller.close();
          else controller.enqueue(chunk.value);
        } catch (error) {
          stop();
          controller.error(error);
        }
      },
      cancel() {
        stop();
      },
    });
    return new Response(body, {
      headers: { 'Content-Type': 'video/mp4', 'Cache-Control': 'no-store' },
    });
  } catch (error) {
    stop();
    const missing = (error as NodeJS.ErrnoException)?.code === 'ENOENT';
    return Response.json(
      {
        error: missing
          ? 'FFmpeg is not installed or FFMPEG_PATH is incorrect.'
          : 'Could not start transcoding this source.',
      },
      { status: missing ? 503 : 502 },
    );
  } finally {
    if (timer) clearTimeout(timer);
  }
}
