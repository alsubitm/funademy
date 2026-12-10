import { NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import {
  ADMIN_COOKIE, ADMIN_COOKIE_OPTIONS, adminToken, canManageTeam, getAdminSession, revokeOwnerSessions, staffToken,
  type AdminSession,
} from '@/lib/auth';
import { safeInstructorMutation } from '@/lib/instructor-auth';
import { OWNER_COOKIE, OWNER_COOKIE_OPTIONS, ownerToken } from '@/lib/owner-auth';
import { cookies } from 'next/headers';
import { logUserAction } from '@/lib/user-admin';
import { applyStaffAction, createStaff, listStaff, signOutAllStaff } from '@/lib/staff-accounts';

export const dynamic = 'force-dynamic';

const json = (body: unknown, status = 200) =>
  NextResponse.json(body, { status, headers: { 'Cache-Control': 'private, no-store' } });
const error = (value: string, status: number) => json({ error: value }, status);

/** Only managers (and the owner-password session) see or change the team. */
async function manager(): Promise<AdminSession | NextResponse> {
  const session = await getAdminSession();
  if (!session) return error('unauthorized', 401);
  if (!canManageTeam(session)) return error('forbidden', 403);
  return session;
}

export async function GET() {
  const session = await manager();
  if (session instanceof NextResponse) return session;
  try {
    return json({ staff: await listStaff(), me: { kind: session.kind, staffId: session.staffId } });
  } catch {
    return error('service_unavailable', 503);
  }
}

/** Add a person: { name, email, role? } → { tempPassword } (shown once). */
export async function POST(req: Request) {
  if (!safeInstructorMutation(req)) return error('forbidden', 403);
  const session = await manager();
  if (session instanceof NextResponse) return session;
  let body;
  try { body = await req.json(); } catch { return error('invalid_input', 400); }
  try {
    const r = await createStaff({ name: body?.name, email: body?.email, role: body?.role });
    if (!r.ok) return error(r.error, r.error === 'email_exists' ? 409 : 400);
    await logUserAction(session, 'staff.create', `staff.${r.id}`, null, { name: body.name, email: body.email, role: body.role ?? 'staff' });
    return json({ ok: true, id: r.id, tempPassword: r.tempPassword });
  } catch {
    return error('service_unavailable', 503);
  }
}

/**
 * { id, action: reset_password | disable | enable | sign_out | set_role, role? }
 * { action: 'sign_out_everyone' } — emergency: every staff member AND every
 *   owner-password session is signed out; the person pressing it stays in.
 */
export async function PATCH(req: Request) {
  if (!safeInstructorMutation(req)) return error('forbidden', 403);
  const session = await manager();
  if (session instanceof NextResponse) return session;
  let body;
  try { body = await req.json(); } catch { return error('invalid_input', 400); }
  try {
    if (body?.action === 'sign_out_everyone') {
      const at = new Date();
      const staffCount = await signOutAllStaff();
      await revokeOwnerSessions(at);
      const res = json({ ok: true, staffSignedOut: staffCount });
      if (session.kind === 'owner') {
        const store = await cookies();
        // Keep the person pressing the button signed in on whichever panel they use.
        if (store.get(ADMIN_COOKIE)?.value) res.cookies.set(ADMIN_COOKIE, adminToken(Math.max(Date.now(), at.getTime())), ADMIN_COOKIE_OPTIONS);
        if (store.get(OWNER_COOKIE)?.value) res.cookies.set(OWNER_COOKIE, ownerToken(Math.max(Date.now(), at.getTime())), OWNER_COOKIE_OPTIONS);
      } else {
        const me = await prisma.staffUser.findUnique({ where: { id: session.staffId }, select: { authVersion: true } });
        if (me) res.cookies.set(ADMIN_COOKIE, staffToken(session.staffId, me.authVersion), ADMIN_COOKIE_OPTIONS);
      }
      return res;
    }
    const r = await applyStaffAction(session.staffId, { id: body?.id, action: body?.action, role: body?.role, name: body?.name, email: body?.email });
    if (!r.ok) return error(r.error, r.error === 'not_found' ? 404 : r.error === 'email_exists' ? 409 : 400);
    await logUserAction(session, `staff.${body.action}`, `staff.${body.id}`, r.before ?? null, r.after ?? null);
    return json(r.tempPassword ? { ok: true, tempPassword: r.tempPassword } : { ok: true });
  } catch {
    return error('service_unavailable', 503);
  }
}
