import { NextResponse } from 'next/server';
import { clientIp } from '@/lib/rate-limit';
import { requireAdmin } from '../guard';

export const dynamic = 'force-dynamic';

/**
 * Admin-only check of the rate-limit identity (src/lib/rate-limit.ts):
 * the raw X-Forwarded-For the server received for THIS request next to the
 * address the limiters use. After a publish, `clientIp` should equal the
 * admin's own public IP; a Google/Replit address there means a proxy hop is
 * missing from TRUSTED_PROXY_IPS / TRUSTED_PROXY_HOPS.
 */
export async function GET(req: Request) {
  const guard = await requireAdmin();
  if (guard) return guard;
  return NextResponse.json(
    {
      forwardedFor: req.headers.get('x-forwarded-for'),
      clientIp: clientIp(req),
      trustedProxyHops: process.env.TRUSTED_PROXY_HOPS?.trim() || null,
      trustedProxyIps: process.env.TRUSTED_PROXY_IPS?.trim() || null,
    },
    { headers: { 'Cache-Control': 'no-store' } },
  );
}
