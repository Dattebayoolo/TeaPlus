import { redirect, notFound } from 'next/navigation';

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ filename: string }> },
) {
  const { filename } = await params;
  if (filename !== 'media_1791277209569.png') notFound();
  redirect('/images/fallback-backdrop.svg');
}
