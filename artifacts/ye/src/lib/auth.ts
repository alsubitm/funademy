import { createHmac, timingSafeEqual } from 'crypto';
import { cookies } from 'next/headers';
import { prisma } from '@/lib/db';

const IS_PROD = process.env.NODE_ENV === 'production';

function requiredEnv(name: string, devFallback: string): string {
  const v = process.env[name];
  if (v) return v;
  if (IS_PROD) {
    throw new Error(`${name} must be set in production`);
  }
  return devFallback;
}

// Lazy so the check runs at request time, not during `next build`.
const getSecret = () => requiredEnv('SESSION_SECRET', 'ye-dev-secret');
/** The owner's break-glass password (Replit secret). Staff have their own logins. */
export const getAdminPassword = () => requiredEnv('ADMIN_PASSWORD', 'YE-Riyadh-2026');

const COOKIE = 'ye_admin';
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

const sign = (value: string) =>
  createHmac('sha256', getSecret()).update(value).digest('hex');

/**
 * Owner session (ADMIN_PASSWORD login).
 * Token format: admin.<expiryEpochMs>.<hmac(admin.<expiry>)>
 * Its issue time is expiry − 7 days, which is what "sign out everywhere" compares.
 */
export function adminToken(now: number = Date.now()): string {
  const payload = `admin.${now + SESSION_TTL_MS}`;
  return `${payload}.${sign(payload)}`;
}

/**
 * Staff session (own email + password).
 * Token format: staff.<staffId>.<authVersion>.<expiryEpochMs>.<hmac(payload)>
 * Valid only while the account is active and its authVersion still matches.
 */
export function staffToken(staffId: number, authVersion: number, now: number = Date.now()): string {
  const payload = `staff.${staffId}.${authVersion}.${now + SESSION_TTL_MS}`;
  return `${payload}.${sign(payload)}`;
}

export type ParsedAdminToken =
  | { kind: 'owner'; issuedAt: number }
  | { kind: 'staff'; staffId: number; authVersion: number; issuedAt: number };

/** Checks signature and expiry only (no database). */
export function parseAdminToken(token: string | undefined): ParsedAdminToken | null {
  if (!token || token.length > 300) return null;
  const lastDot = token.lastIndexOf('.');
  if (lastDot <= 0) return null;
  const payload = token.slice(0, lastDot);
  const sig = token.slice(lastDot + 1);
  if (!/^[a-f0-9]{64}$/.test(sig)) return null;
  const parts = payload.split('.');
  let parsed: ParsedAdminToken;
  let expiry: number;
  if (parts[0] === 'admin' && parts.length === 2 && /^\d+$/.test(parts[1])) {
    expiry = Number(parts[1]);
    parsed = { kind: 'owner', issuedAt: expiry - SESSION_TTL_MS };
  } else if (parts[0] === 'staff' && parts.length === 4 && parts.slice(1).every((p) => /^\d+$/.test(p))) {
    const [staffId, authVersion] = [Number(parts[1]), Number(parts[2])];
    expiry = Number(parts[3]);
    if (!Number.isSafeInteger(staffId) || staffId <= 0 || !Number.isSafeInteger(authVersion) || authVersion <= 0) return null;
    parsed = { kind: 'staff', staffId, authVersion, issuedAt: expiry - SESSION_TTL_MS };
  } else {
    return null;
  }
  if (!Number.isSafeInteger(expiry) || Date.now() > expiry) return null;
  try {
    if (!timingSafeEqual(Buffer.from(sig, 'hex'), Buffer.from(sign(payload), 'hex'))) return null;
  } catch {
    return null;
  }
  return parsed;
}

/** Signature + expiry check only; use getAdminSession() for a real request. */
export function isValidAdminToken(token: string | undefined): boolean {
  return parseAdminToken(token) !== null;
}

export type StaffRole = 'staff' | 'manager';
export const STAFF_ROLES: readonly StaffRole[] = ['staff', 'manager'];

export type AdminSession =
  | { kind: 'owner'; staffId: null; name: string; email: null; role: 'manager' }
  | { kind: 'staff'; staffId: number; name: string; email: string; role: StaffRole };

/** ye_admin_alerts row whose sent_at is the moment every owner session was signed out. */
export const OWNER_SESSIONS_REVOKED_KEY = 'admin-owner-sessions-revoked';

export const OWNER_DISPLAY_NAME = 'المالك';

/** Resolves a parsed token against the database (revocation, disabled accounts). */
export async function resolveAdminSession(parsed: ParsedAdminToken | null): Promise<AdminSession | null> {
  if (!parsed) return null;
  try {
    if (parsed.kind === 'owner') {
      const revoked = await prisma.adminAlert.findUnique({ where: { key: OWNER_SESSIONS_REVOKED_KEY } });
      if (revoked && parsed.issuedAt < revoked.sentAt.getTime()) return null;
      return { kind: 'owner', staffId: null, name: OWNER_DISPLAY_NAME, email: null, role: 'manager' };
    }
    const staff = await prisma.staffUser.findUnique({
      where: { id: parsed.staffId },
      select: { id: true, name: true, email: true, role: true, active: true, authVersion: true },
    });
    if (!staff || !staff.active || staff.authVersion !== parsed.authVersion) return null;
    return {
      kind: 'staff', staffId: staff.id, name: staff.name, email: staff.email,
      role: staff.role === 'manager' ? 'manager' : 'staff',
    };
  } catch {
    // Fail closed: a database error never grants access.
    return null;
  }
}

export async function getAdminSession(): Promise<AdminSession | null> {
  const store = await cookies();
  const admin = await resolveAdminSession(parseAdminToken(store.get(COOKIE)?.value));
  if (admin) return admin;
  // The owner control panel (/owner, its own ye_owner cookie) includes every
  // admin section, so a valid owner-panel session counts as the owner here.
  const ownerCookie = store.get('ye_owner')?.value;
  if (!ownerCookie) return null;
  const { resolveOwnerSession } = await import('@/lib/owner-auth');
  return (await resolveOwnerSession(ownerCookie))
    ? { kind: 'owner', staffId: null, name: OWNER_DISPLAY_NAME, email: null, role: 'manager' }
    : null;
}

export async function isAdminRequest(): Promise<boolean> {
  return (await getAdminSession()) !== null;
}

/** Owner-password sessions and staff with the manager role can manage the team. */
export const canManageTeam = (session: AdminSession | null) => session?.role === 'manager';

/** Signs out every owner-password session issued before now. */
export async function revokeOwnerSessions(at: Date = new Date()): Promise<void> {
  await prisma.adminAlert.upsert({
    where: { key: OWNER_SESSIONS_REVOKED_KEY },
    create: { key: OWNER_SESSIONS_REVOKED_KEY, sentAt: at },
    update: { sentAt: at },
  });
}

export const ADMIN_COOKIE = COOKIE;
export const ADMIN_COOKIE_OPTIONS = {
  httpOnly: true,
  sameSite: 'lax' as const,
  path: '/',
  secure: IS_PROD,
  maxAge: SESSION_TTL_MS / 1000,
};
