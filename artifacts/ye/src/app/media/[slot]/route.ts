import { prisma } from '@/lib/db';
import { isImageSlot } from '@/lib/site-images';

export const dynamic = 'force-dynamic';

/** Pictures uploaded in the owner panel. Strict headers: served bytes can only ever be an image. */
export async function GET(_req: Request, { params }: { params: Promise<{ slot: string }> }) {
  const { slot } = await params;
  if (!isImageSlot(slot)) return new Response('Not found', { status: 404 });
  const row = await prisma.siteImage.findUnique({ where: { slot } }).catch(() => null);
  if (!row) return new Response('Not found', { status: 404 });
  return new Response(new Uint8Array(row.data), {
    headers: {
      'Content-Type': row.mime,
      'Content-Length': String(row.bytes),
      'Cache-Control': 'public, max-age=300, stale-while-revalidate=86400',
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "default-src 'none'",
      'Content-Disposition': 'inline',
    },
  });
}
