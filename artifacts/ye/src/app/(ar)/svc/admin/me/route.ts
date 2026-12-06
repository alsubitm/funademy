import { NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import { ADMIN_COOKIE, ADMIN_COOKIE_OPTIONS, canManageTeam, getAdminSession, staffToken } from '@/lib/auth';
import { safeInstructorMutation } from '@/lib/instructor-auth';
import { allowRate } from '@/lib/rate-limit';
import { hashPassword, verifyPassword } from '@/lib/password-hash';
import { STAFF_PASSWORD_MAX, STAFF_PASSWORD_MIN } from '@/lib/staff-accounts';

export const dynamic = 'force-dynamic';

const error = (value: string, status: number) => NextResponse.json({ error: value }, { status });

/** Who is signed in to the admin panel. */
export async function GET() {
  const session = await getAdminSession();
  if (!session) return error('unauthorized', 401);
  return NextResponse.json(
    { kind: session.kind, name: session.name, email: session.email, role: session.role, canManageTeam: canManageTeam(session) },
    { headers: { 'Cache-Control': 'private, no-store' } },
  );
}

/**
 * Staff change their own password: { currentPassword, newPassword }.
 * Signs out every OTHER device; this one gets a fresh session.
 * (The owner password is a Replit secret and is changed there.)
 */
export async function PATCH(req: Request) {
  if (!safeInstructorMutation(req)) return error('forbidden', 403);
  const session = await getAdminSession();
  if (!session) return error('unauthorized', 401);
  if (session.kind !== 'staff') return error('owner_password_in_replit', 400);
  let body;
  try { body = await req.json(); } catch { return error('invalid_input', 400); }
  const current = typeof body?.currentPassword === 'string' ? body.currentPassword : '';
  const next = typeof body?.newPassword === 'string' ? body.newPassword : '';
  if (next.length < STAFF_PASSWORD_MIN || next.length > STAFF_PASSWORD_MAX) return error('password_length', 400);
  if (next === current) return error('password_same', 400);
  if (!await allowRate(`admin-password-change:${session.staffId}`, 5, 15 * 60_000)) return error('too_many_attempts', 429);
  try {
    const staff = await prisma.staffUser.findUnique({ where: { id: session.staffId }, select: { passwordHash: true } });
    if (!staff || !await verifyPassword(current, staff.passwordHash)) return error('wrong_password', 401);
    const updated = await prisma.staffUser.update({
      where: { id: session.staffId },
      data: { passwordHash: await hashPassword(next), mustChangePassword: false, authVersion: { increment: 1 } },
      select: { authVersion: true },
    });
    const res = NextResponse.json({ ok: true });
    res.cookies.set(ADMIN_COOKIE, staffToken(session.staffId, updated.authVersion), ADMIN_COOKIE_OPTIONS);
    return res;
  } catch {
    return error('service_unavailable', 503);
  }
}
