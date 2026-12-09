import { getSiteSettings } from '@/lib/site-settings';
import { adsenseClient } from '@/lib/adsense';

// Authorised sellers file for Google AdSense (https://funademy.io/ads.txt),
// from the owner-panel AdSense ID. Read at request time.
export const dynamic = 'force-dynamic';

export async function GET() {
  const client = adsenseClient(await getSiteSettings());
  if (!client) return new Response('Not found', { status: 404 });
  const body = `google.com, ${client.replace(/^ca-/, '')}, DIRECT, f08c47fec0942fa0\n`;
  return new Response(body, { headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'public, max-age=3600' } });
}
