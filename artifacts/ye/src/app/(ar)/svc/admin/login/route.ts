import { timingSafeEqual, createHash } from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import { ADMIN_COOKIE, ADMIN_COOKIE_OPTIONS, getAdminPassword, adminToken, staffToken } from '@/lib/auth';
import { allowRate, clientIp } from '@/lib/rate-limit';
import { prisma } from '@/lib/db';
import { dummyPasswordHash, hashPassword, verifyPassword } from '@/lib/password-hash';
import { STAFF_PASSWORD_MIN, STAFF_PASSWORD_MAX, normalizeStaffEmail } from '@/lib/staff-accounts';

export const dynamic = 'force-dynamic';

const MAX_ATTEMPTS = 5;
const WINDOW_MS = 15 * 60_000;
/** Staff often share one office connection, so the per-network limit is higher;
 * each email still gets only MAX_ATTEMPTS tries per window. */
const STAFF_NETWORK_ATTEMPTS = 30;

function safeEqual(a: string, b: string): boolean {
  // Hash both sides so lengths are equal, then compare in constant time.
  const ha = createHash('sha256').update(a).digest();
  const hb = createHash('sha256').update(b).digest();
  return timingSafeEqual(ha, hb);
}

const fail = (error: string, status: number) => NextResponse.json({ error }, { status });

/**
 * POST { password }                       → owner login (ADMIN_PASSWORD)
 * POST { email, password }                → staff login
 * POST { email, password, newPassword }   → staff login that first replaces a
 *                                           temporary password (409 must_change_password asks for it)
 */
export async function POST(req: NextRequest) {
  let password = '';
  let email = '';
  let newPassword: string | null = null;
  try {
    const b = await req.json();
    password = String(b.password ?? '');
    email = typeof b.email === 'string' ? b.email : '';
    newPassword = typeof b.newPassword === 'string' && b.newPassword !== '' ? b.newPassword : null;
  } catch {
    return fail('invalid_json', 400);
  }
  if (password.length > 256) return fail('wrong_password', 401);

  if (!email.trim()) {
    const ok = await allowRate(`admin-login:${clientIp(req)}`, MAX_ATTEMPTS, WINDOW_MS);
    if (!ok) return fail('too_many_attempts', 429);
    if (!safeEqual(password, getAdminPassword())) return fail('wrong_password', 401);
    const res = NextResponse.json({ ok: true });
    res.cookies.set(ADMIN_COOKIE, adminToken(), ADMIN_COOKIE_OPTIONS);
    return res;
  }

  const normalized = normalizeStaffEmail(email);
  if (!normalized) return fail('wrong_password', 401);
  const networkOk = await allowRate(`admin-login-staff-ip:${clientIp(req)}`, STAFF_NETWORK_ATTEMPTS, WINDOW_MS);
  const emailOk = networkOk && await allowRate(`admin-login-staff:${normalized}`, MAX_ATTEMPTS, WINDOW_MS);
  if (!networkOk || !emailOk) return fail('too_many_attempts', 429);

  let staff;
  try {
    staff = await prisma.staffUser.findUnique({ where: { email: normalized } });
  } catch {
    return fail('service_unavailable', 503);
  }
  const usable = Boolean(staff?.active);
  const matches = await verifyPassword(password, usable ? staff!.passwordHash : await dummyPasswordHash());
  if (!staff || !usable || !matches) return fail('wrong_password', 401);

  let authVersion = staff.authVersion;
  if (staff.mustChangePassword) {
    if (newPassword === null) return fail('must_change_password', 409);
    if (newPassword.length < STAFF_PASSWORD_MIN || newPassword.length > STAFF_PASSWORD_MAX) return fail('password_length', 400);
    if (newPassword === password) return fail('password_same', 400);
    const updated = await prisma.staffUser.update({
      where: { id: staff.id },
      data: {
        passwordHash: await hashPassword(newPassword),
        mustChangePassword: false,
        authVersion: { increment: 1 },
        lastLoginAt: new Date(),
      },
      select: { authVersion: true },
    });
    authVersion = updated.authVersion;
  } else {
    await prisma.staffUser.update({ where: { id: staff.id }, data: { lastLoginAt: new Date() } }).catch(() => {});
  }
  const res = NextResponse.json({ ok: true });
  res.cookies.set(ADMIN_COOKIE, staffToken(staff.id, authVersion), ADMIN_COOKIE_OPTIONS);
  return res;
}

export async function DELETE() {
  const res = NextResponse.json({ ok: true });
  res.cookies.set(ADMIN_COOKIE, '', { httpOnly: true, path: '/', maxAge: 0 });
  // The owner-panel cookie also opens the admin sections, so sign out of both.
  res.cookies.set('ye_owner', '', { httpOnly: true, path: '/', maxAge: 0 });
  return res;
}
