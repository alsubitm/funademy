/**
 * TikTok Events API (server-side events) for the two conversions that matter:
 * a free trial booked (SubmitForm) and an enrollment paid (CompletePayment).
 *
 * - Live only when the TIKTOK_ACCESS_TOKEN secret and a valid TikTok Pixel ID
 *   exist. Otherwise nothing is sent.
 * - Sent only when the visitor accepted the cookie notice. The browser mirrors
 *   that choice into the `fa_consent` cookie (lib/tracking.ts), so "No thanks",
 *   or no choice yet, sends nothing.
 * - Uses the same event_id as the browser pixel (`lead-<id>`, `purchase-<id>`),
 *   so TikTok counts each conversion once even when both arrive.
 * - Phone, email and family id are SHA-256 hashed before they leave the server.
 *   Names, children's details and national IDs are never sent.
 * - Never throws and never blocks the response: a TikTok outage must not
 *   break a booking or a payment page.
 * - TIKTOK_TEST_EVENT_CODE (optional, non-secret) routes events to the
 *   "Test events" screen in TikTok Events Manager instead of real reporting.
 */
import { createHash } from 'node:crypto';
import { after, type NextRequest } from 'next/server';
import { sanitizeTrackingIds, tiktokPixelIds } from '@/config/tracking';
import { getSiteSettings } from '@/lib/site-settings';
import { trackingIdsFromSettings } from '@/lib/tracking-settings';
import { clientIp } from '@/lib/rate-limit';

// Pixel-scoped Events API endpoint. Tokens generated from a pixel's Settings
// page work here; the newer /event/track/ endpoint rejected them (40001,
// "No permission to operate event source id") for this account, Dec 2026.
export const TIKTOK_EVENTS_URL = 'https://business-api.tiktok.com/open_api/v1.3/pixel/track/';
export const CONSENT_COOKIE = 'fa_consent';
export const TTCLID_COOKIE = 'fa_ttclid';

export type ServerEvent =
  | { kind: 'lead'; id: string | number; familyId: number; phone?: string | null; email?: string | null }
  | { kind: 'purchase'; id: string | number; familyId: number; phone?: string | null; email?: string | null; valueSar: number };

const sha256 = (v: string) => createHash('sha256').update(v).digest('hex');

/** Saudi mobile to E.164 (+9665XXXXXXXX), the format TikTok hashes. */
export function e164Saudi(raw: string | null | undefined): string | null {
  const digits = String(raw ?? '').replace(/[^\d]/g, '');
  const m = digits.match(/^(?:966|0)?(5\d{8})$/);
  return m ? `+966${m[1]}` : null;
}

export function hashedUser(e: { familyId: number; phone?: string | null; email?: string | null }) {
  const phone = e164Saudi(e.phone);
  const email = String(e.email ?? '').trim().toLowerCase();
  return {
    external_id: sha256(`family-${e.familyId}`),
    ...(phone ? { phone: sha256(phone) } : {}),
    ...(email ? { email: sha256(email) } : {}),
  };
}

type RequestContext = { consent: boolean; ttclid?: string; ttp?: string; ip?: string; userAgent?: string; url?: string };

const SAFE_COOKIE = /^[A-Za-z0-9._-]{1,200}$/;

export function requestContext(req: NextRequest): RequestContext {
  const cookie = (name: string) => {
    const v = req.cookies.get(name)?.value;
    return v && SAFE_COOKIE.test(v) ? v : undefined;
  };
  const ip = clientIp(req);
  return {
    consent: req.cookies.get(CONSENT_COOKIE)?.value === 'granted',
    ttclid: cookie(TTCLID_COOKIE),
    ttp: cookie('_ttp'),
    // A /64 prefix (privacy-reduced IPv6) or "unknown" is not a real address.
    ip: ip && ip !== 'unknown' && !ip.includes('/') ? ip : undefined,
    userAgent: req.headers.get('user-agent')?.slice(0, 500) || undefined,
    url: req.headers.get('referer')?.slice(0, 500) || undefined,
  };
}

export function buildPayload(pixelId: string, e: ServerEvent, ctx: RequestContext, now = Date.now(), testCode?: string) {
  const u = hashedUser(e);
  return {
    pixel_code: pixelId,
    event: e.kind === 'lead' ? 'SubmitForm' : 'CompletePayment',
    event_id: `${e.kind}-${e.id}`,
    timestamp: new Date(now).toISOString(),
    ...(testCode ? { test_event_code: testCode } : {}),
    context: {
      ...(ctx.ttclid ? { ad: { callback: ctx.ttclid } } : {}),
      ...(ctx.url ? { page: { url: ctx.url } } : {}),
      user: {
        external_id: u.external_id,
        ...(u.phone ? { phone_number: u.phone } : {}),
        ...(u.email ? { email: u.email } : {}),
        ...(ctx.ttp ? { ttp: ctx.ttp } : {}),
      },
      ...(ctx.userAgent ? { user_agent: ctx.userAgent } : {}),
      ...(ctx.ip ? { ip: ctx.ip } : {}),
    },
    properties:
      e.kind === 'purchase'
        ? { currency: 'SAR', value: Math.max(0, e.valueSar), content_type: 'product' }
        : {},
  };
}

async function configuredPixels(): Promise<string[]> {
  try {
    return tiktokPixelIds(trackingIdsFromSettings(await getSiteSettings()));
  } catch {
    return [];
  }
}

/**
 * Sends one server event to every configured TikTok pixel (the owner runs two).
 * 'sent' only when each pixel accepted it.
 */
export async function sendTikTokEvent(
  e: ServerEvent,
  ctx: RequestContext,
  opts: { fetchImpl?: typeof fetch; pixels?: string[]; token?: string; testCode?: string } = {},
): Promise<'sent' | 'no_consent' | 'not_configured' | 'failed'> {
  if (!ctx.consent) return 'no_consent';
  const pixels = opts.pixels ?? (await configuredPixels());
  if (pixels.length === 0) return 'not_configured';
  const results = await Promise.all(pixels.map((pixel) => sendToPixel(e, ctx, { ...opts, pixel })));
  if (results.every((r) => r === 'sent')) return 'sent';
  return results.includes('failed') ? 'failed' : 'not_configured';
}

/** Sends one server event to one pixel. Never throws. */
export async function sendToPixel(
  e: ServerEvent,
  ctx: RequestContext,
  opts: { fetchImpl?: typeof fetch; pixel?: string; token?: string; testCode?: string } = {},
): Promise<'sent' | 'no_consent' | 'not_configured' | 'failed'> {
  if (!ctx.consent) return 'no_consent';
  const token = opts.token ?? process.env.TIKTOK_ACCESS_TOKEN ?? '';
  const pixel = sanitizeTrackingIds({ tiktokPixelId: opts.pixel }).tiktokPixelId;
  if (!token || !pixel) return 'not_configured';
  const testCode = opts.testCode ?? (process.env.TIKTOK_TEST_EVENT_CODE || undefined);
  try {
    const res = await (opts.fetchImpl ?? fetch)(TIKTOK_EVENTS_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Access-Token': token },
      body: JSON.stringify(buildPayload(pixel, e, ctx, Date.now(), testCode)),
      signal: AbortSignal.timeout(8000),
    });
    const body = (await res.json().catch(() => null)) as { code?: number; message?: string } | null;
    if (!res.ok || body?.code !== 0) {
      console.error('[tiktok-events] rejected', e.kind, pixel, res.status, body?.code, body?.message);
      return 'failed';
    }
    return 'sent';
  } catch (err) {
    console.error('[tiktok-events] send failed', e.kind, err instanceof Error ? err.message : err);
    return 'failed';
  }
}

/**
 * Runs the send after the response is delivered. Does nothing without consent,
 * so routes called outside a live request (tests, scripts) are unaffected.
 */
export function scheduleTikTokEvent(e: ServerEvent | (() => Promise<ServerEvent | null>), ctx: RequestContext): void {
  if (!ctx.consent) return;
  const run = async () => {
    const ev = typeof e === 'function' ? await e().catch(() => null) : e;
    if (ev) await sendTikTokEvent(ev, ctx);
  };
  try {
    after(run);
  } catch {
    void run();
  }
}
