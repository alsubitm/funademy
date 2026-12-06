/**
 * Owner control panel sign-in (/owner). Separate from the staff/instructor
 * admin panel: only the owner's password (ADMIN_PASSWORD) opens it — staff
 * and managers cannot, whatever their role.
 *
 * Token: owner.<expiryEpochMs>.<hmac('owner-panel:' + payload)> in its own
 * cookie (ye_owner, 12 hours, SameSite=Strict). The HMAC label keeps it from
 * ever being accepted as an admin or instructor token. "Sign out everyone"
 * (Team tab) ends these sessions too.
 */
import { createHmac, timingSafeEqual } from 'crypto';
import { cookies } from 'next/headers';
import { prisma } from '@/lib/db';
import { OWNER_SESSIONS_REVOKED_KEY } from '@/lib/auth';

export const OWNER_COOKIE = 'ye_owner';
const TTL_MS = 12 * 60 * 60 * 1000;

export const OWNER_COOKIE_OPTIONS = {
  httpOnly: true,
  sameSite: 'strict' as const,
  path: '/',
  secure: process.env.NODE_ENV === 'production',
  maxAge: TTL_MS / 1000,
};

function secret(): string {
  const s = process.env.SESSION_SECRET;
  if (s) return s;
  if (process.env.NODE_ENV === 'production') throw new Error('SESSION_SECRET must be set in production');
  return 'ye-dev-secret';
}

const sign = (payload: string) => createHmac('sha256', secret()).update(`owner-panel:${payload}`).digest('hex');

export function ownerToken(now: number = Date.now()): string {
  const payload = `owner.${now + TTL_MS}`;
  return `${payload}.${sign(payload)}`;
}

/** Signature + expiry only; returns the issue time. */
export function parseOwnerToken(token: string | undefined): { issuedAt: number } | null {
  if (!token || token.length > 120) return null;
  const m = /^owner\.(\d{10,16})\.([a-f0-9]{64})$/.exec(token);
  if (!m) return null;
  const expiry = Number(m[1]);
  if (!Number.isSafeInteger(expiry) || Date.now() > expiry) return null;
  try {
    if (!timingSafeEqual(Buffer.from(m[2], 'hex'), Buffer.from(sign(`owner.${m[1]}`), 'hex'))) return null;
  } catch {
    return null;
  }
  return { issuedAt: expiry - TTL_MS };
}

export type OwnerSession = { actor: 'owner'; issuedAt: number };

export async function resolveOwnerSession(token: string | undefined): Promise<OwnerSession | null> {
  const parsed = parseOwnerToken(token);
  if (!parsed) return null;
  try {
    const revoked = await prisma.adminAlert.findUnique({ where: { key: OWNER_SESSIONS_REVOKED_KEY } });
    if (revoked && parsed.issuedAt < revoked.sentAt.getTime()) return null;
  } catch {
    return null; // fail closed
  }
  return { actor: 'owner', issuedAt: parsed.issuedAt };
}

export async function getOwnerSession(): Promise<OwnerSession | null> {
  return resolveOwnerSession((await cookies()).get(OWNER_COOKIE)?.value);
}

/** Same-origin JSON writes only (no cross-site form posts, even with the cookie). */
export function sameOriginJson(request: Request): boolean {
  if (request.headers.get('sec-fetch-site') === 'cross-site') return false;
  const origin = request.headers.get('origin');
  if (origin) {
    try {
      const host = request.headers.get('x-forwarded-host')?.split(',')[0].trim() || request.headers.get('host') || new URL(request.url).host;
      if (new URL(origin).host !== host) return false;
    } catch {
      return false;
    }
  }
  return request.headers.get('content-type')?.split(';')[0].trim() === 'application/json';
}
