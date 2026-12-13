import { createHash, timingSafeEqual } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { allowRate, clientIp } from '@/lib/rate-limit';
import { feedCredentials, googleAdsImport } from '@/lib/google-ads-import';

export const dynamic = 'force-dynamic';

/**
 * Google Ads scheduled upload (HTTPS source): the trial-booking import file,
 * behind HTTP basic auth. Username and password come only from the secrets
 * GOOGLE_ADS_FEED_USERNAME / GOOGLE_ADS_FEED_PASSWORD; without both, the feed
 * is off (404). The file has no personal details (lib/google-ads-import.ts).
 */
const sameSecret = (a: string, b: string) =>
  timingSafeEqual(createHash('sha256').update(a).digest(), createHash('sha256').update(b).digest());

function basicAuth(req: NextRequest): { username: string; password: string } | null {
  const header = req.headers.get('authorization') ?? '';
  const m = /^Basic\s+([A-Za-z0-9+/=]+)\s*$/i.exec(header);
  if (!m) return null;
  const decoded = Buffer.from(m[1], 'base64').toString('utf8');
  const i = decoded.indexOf(':');
  return i < 0 ? null : { username: decoded.slice(0, i), password: decoded.slice(i + 1) };
}

const plain = (body: string, status: number, extra: Record<string, string> = {}) =>
  new NextResponse(body, { status, headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex', ...extra } });

export async function GET(req: NextRequest) {
  const creds = feedCredentials();
  if (!creds) return plain('Not found', 404);
  // Google fetches this a few times a day at most; this only slows password guessing.
  if (!(await allowRate(`gads-feed:ip:${clientIp(req)}`, 30, 10 * 60_000))) return plain('Too many requests', 429);
  const given = basicAuth(req);
  // Both comparisons always run, so timing does not reveal which part was wrong.
  const userOk = sameSecret(given?.username ?? '', creds.username);
  const passOk = sameSecret(given?.password ?? '', creds.password);
  if (!given || !userOk || !passOk) {
    return plain('Unauthorized', 401, { 'WWW-Authenticate': 'Basic realm="google-ads-import", charset="UTF-8"' });
  }
  try {
    const { csv } = await googleAdsImport();
    return new NextResponse(csv, {
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': 'inline; filename="google-ads-trial-bookings.csv"',
        'Cache-Control': 'no-store',
        'X-Robots-Tag': 'noindex',
      },
    });
  } catch (e) {
    console.error('[google-ads-feed] failed to build the file', e);
    return plain('Temporarily unavailable', 503);
  }
}
