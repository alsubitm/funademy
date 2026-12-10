import { NextRequest, NextResponse } from 'next/server';
import { requireAdmin } from '../guard';
import { familyProfile, searchFamilies } from '@/lib/family-profile';
import { canManageTeam, getAdminSession, type AdminSession } from '@/lib/auth';
import { safeInstructorMutation } from '@/lib/instructor-auth';
import {
  deleteChild, deleteFamily, logUserAction, setFamilyBlocked, updateChild, updateFamily, type UserAdminResult,
} from '@/lib/user-admin';

export const dynamic = 'force-dynamic';

/**
 * GET ?q=<phone or name> — up to 20 matching families.
 * GET ?id=<familyId>      — the full family profile (children, enrollments,
 *                           payments, kits, trial bookings).
 */
export async function GET(req: NextRequest) {
  const denied = await requireAdmin();
  if (denied) return denied;
  const idParam = req.nextUrl.searchParams.get('id');
  if (idParam !== null) {
    const id = Number(idParam);
    if (!Number.isInteger(id) || id <= 0) return NextResponse.json({ error: 'validation' }, { status: 400 });
    const profile = await familyProfile(id);
    if (!profile) return NextResponse.json({ error: 'not_found' }, { status: 404 });
    return NextResponse.json(profile, { headers: { 'Cache-Control': 'no-store' } });
  }
  const q = req.nextUrl.searchParams.get('q') ?? '';
  return NextResponse.json({ families: await searchFamilies(q) }, { headers: { 'Cache-Control': 'no-store' } });
}

const ERROR_STATUS: Record<string, number> = { not_found: 404, phone_exists: 409, has_payments: 409, has_live_enrollments: 409 };

async function editor(req: Request, managerOnly: boolean): Promise<AdminSession | NextResponse> {
  if (!safeInstructorMutation(req)) return NextResponse.json({ error: 'forbidden' }, { status: 403 });
  const session = await getAdminSession();
  if (!session) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  if (managerOnly && !canManageTeam(session)) return NextResponse.json({ error: 'forbidden' }, { status: 403 });
  return session;
}

/**
 * { action: 'update', id, parentName, phone, email }       — any admin
 * { action: 'update_child', childId, firstName, birthYear } — any admin
 * { action: 'block' | 'unblock', id }                       — owner/manager
 * { action: 'delete_child', childId }                       — owner/manager
 */
export async function PATCH(req: Request) {
  let body: Record<string, unknown>;
  try { body = await req.json(); } catch { return NextResponse.json({ error: 'invalid_input' }, { status: 400 }); }
  const action = body?.action;
  const managerOnly = action === 'block' || action === 'unblock' || action === 'delete_child';
  const session = await editor(req, managerOnly);
  if (session instanceof NextResponse) return session;
  try {
    let r: UserAdminResult;
    let target = `family.${body.id}`;
    if (action === 'update') r = await updateFamily({ id: body.id, parentName: body.parentName, phone: body.phone, email: body.email });
    else if (action === 'block' || action === 'unblock') r = await setFamilyBlocked(body.id, action === 'block');
    else if (action === 'update_child') { target = `child.${body.childId}`; r = await updateChild({ childId: body.childId, firstName: body.firstName, birthYear: body.birthYear }); }
    else if (action === 'delete_child') { target = `child.${body.childId}`; r = await deleteChild(body.childId); }
    else return NextResponse.json({ error: 'invalid_input' }, { status: 400 });
    if (!r.ok) return NextResponse.json({ error: r.error }, { status: ERROR_STATUS[r.error] ?? 400 });
    const logAction = { update: 'family.update', block: 'family.block', unblock: 'family.unblock', update_child: 'child.update', delete_child: 'child.delete' }[action];
    await logUserAction(session, logAction, target, r.before, r.after);
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ error: 'service_unavailable' }, { status: 503 });
  }
}

/** DELETE ?id= — removes a family with no payments, kits or live enrollments (owner/manager). */
export async function DELETE(req: NextRequest) {
  const session = await editor(req, true);
  if (session instanceof NextResponse) return session;
  const id = Number(req.nextUrl.searchParams.get('id'));
  try {
    const r = await deleteFamily(id);
    if (!r.ok) return NextResponse.json({ error: r.error }, { status: ERROR_STATUS[r.error] ?? 400 });
    await logUserAction(session, 'family.delete', `family.${id}`, r.before, null);
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ error: 'service_unavailable' }, { status: 503 });
  }
}
