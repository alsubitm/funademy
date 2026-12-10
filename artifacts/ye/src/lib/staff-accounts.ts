/**
 * Staff accounts for the admin panel (managed from the «الفريق» tab).
 *
 * - A manager adds a person by name + email; the system makes a temporary
 *   password that is shown ONCE (to send by WhatsApp). The person must choose
 *   their own password at first login.
 * - Every security action (reset password, disable, sign out, role change)
 *   bumps authVersion, which signs that person out of every device at once.
 * - The owner's ADMIN_PASSWORD login is separate and always works (break-glass).
 */
import { prisma } from '@/lib/db';
import { STAFF_ROLES, type StaffRole } from '@/lib/auth';
import { hashPassword, temporaryPassword } from '@/lib/password-hash';

export const STAFF_PASSWORD_MIN = 10;
export const STAFF_PASSWORD_MAX = 128;

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Lower-cased, trimmed email, or null when it is not a plausible address. */
export function normalizeStaffEmail(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const email = raw.trim().toLowerCase();
  return email.length <= 254 && EMAIL_RE.test(email) ? email : null;
}

export const isStaffRole = (v: unknown): v is StaffRole => typeof v === 'string' && (STAFF_ROLES as readonly string[]).includes(v);

export type StaffListItem = {
  id: number;
  name: string;
  email: string;
  role: StaffRole;
  active: boolean;
  mustChangePassword: boolean;
  lastLoginAt: string | null;
  createdAt: string;
};

export async function listStaff(): Promise<StaffListItem[]> {
  const rows = await prisma.staffUser.findMany({
    orderBy: [{ active: 'desc' }, { name: 'asc' }],
    select: { id: true, name: true, email: true, role: true, active: true, mustChangePassword: true, lastLoginAt: true, createdAt: true },
  });
  return rows.map((r) => ({
    ...r,
    role: r.role === 'manager' ? 'manager' : 'staff',
    lastLoginAt: r.lastLoginAt?.toISOString() ?? null,
    createdAt: r.createdAt.toISOString(),
  }));
}

export type CreateStaffResult =
  | { ok: true; id: number; tempPassword: string }
  | { ok: false; error: 'invalid_input' | 'email_exists' };

export async function createStaff(input: { name: unknown; email: unknown; role: unknown }): Promise<CreateStaffResult> {
  const name = typeof input.name === 'string' ? input.name.trim() : '';
  const email = normalizeStaffEmail(input.email);
  const role = input.role === undefined ? 'staff' : input.role;
  if (!name || name.length > 100 || !email || !isStaffRole(role)) return { ok: false, error: 'invalid_input' };
  const tempPassword = temporaryPassword();
  try {
    const row = await prisma.staffUser.create({
      data: { name, email, role, passwordHash: await hashPassword(tempPassword), mustChangePassword: true },
      select: { id: true },
    });
    return { ok: true, id: row.id, tempPassword };
  } catch (e) {
    if (e && typeof e === 'object' && 'code' in e && e.code === 'P2002') return { ok: false, error: 'email_exists' };
    throw e;
  }
}

export type StaffAction = 'reset_password' | 'disable' | 'enable' | 'sign_out' | 'set_role' | 'update' | 'delete';
export const STAFF_ACTIONS: readonly StaffAction[] = ['reset_password', 'disable', 'enable', 'sign_out', 'set_role', 'update', 'delete'];

export type StaffActionResult =
  | { ok: true; tempPassword?: string; before?: unknown; after?: unknown }
  | { ok: false; error: 'invalid_input' | 'not_found' | 'cannot_change_self' | 'email_exists' };

/**
 * Applies one team action. `actorStaffId` is the manager doing it (null for the
 * owner-password session): nobody can disable or demote themselves, so a
 * manager can never lock the last way in by accident.
 */
export async function applyStaffAction(
  actorStaffId: number | null,
  input: { id: unknown; action: unknown; role?: unknown; name?: unknown; email?: unknown },
): Promise<StaffActionResult> {
  const id = Number(input.id);
  const action = input.action;
  if (!Number.isSafeInteger(id) || id <= 0 || typeof action !== 'string' || !(STAFF_ACTIONS as readonly string[]).includes(action)) {
    return { ok: false, error: 'invalid_input' };
  }
  if (action === 'set_role' && !isStaffRole(input.role)) return { ok: false, error: 'invalid_input' };
  if (actorStaffId === id && (action === 'disable' || action === 'delete' || (action === 'set_role' && input.role !== 'manager'))) {
    return { ok: false, error: 'cannot_change_self' };
  }
  const exists = await prisma.staffUser.findUnique({ where: { id }, select: { id: true, name: true, email: true, role: true, active: true } });
  if (!exists) return { ok: false, error: 'not_found' };

  const signOut = { authVersion: { increment: 1 } };
  switch (action as StaffAction) {
    case 'reset_password': {
      const tempPassword = temporaryPassword();
      await prisma.staffUser.update({
        where: { id },
        data: { passwordHash: await hashPassword(tempPassword), mustChangePassword: true, ...signOut },
      });
      return { ok: true, tempPassword };
    }
    case 'disable':
      await prisma.staffUser.update({ where: { id }, data: { active: false, ...signOut } });
      return { ok: true };
    case 'enable':
      await prisma.staffUser.update({ where: { id }, data: { active: true, ...signOut } });
      return { ok: true };
    case 'sign_out':
      await prisma.staffUser.update({ where: { id }, data: signOut });
      return { ok: true };
    case 'set_role':
      await prisma.staffUser.update({ where: { id }, data: { role: input.role as StaffRole, ...signOut } });
      return { ok: true, before: exists.role, after: input.role };
    case 'update': {
      const name = typeof input.name === 'string' ? input.name.trim() : '';
      const email = normalizeStaffEmail(input.email);
      if (!name || name.length > 100 || !email) return { ok: false, error: 'invalid_input' };
      try {
        // A changed sign-in email ends that person's current sessions.
        await prisma.staffUser.update({
          where: { id },
          data: { name, email, ...(email !== exists.email ? signOut : {}) },
        });
      } catch (e) {
        if (e && typeof e === 'object' && 'code' in e && e.code === 'P2002') return { ok: false, error: 'email_exists' };
        throw e;
      }
      return { ok: true, before: { name: exists.name, email: exists.email }, after: { name, email } };
    }
    case 'delete':
      await prisma.staffUser.delete({ where: { id } });
      return { ok: true, before: { name: exists.name, email: exists.email, role: exists.role }, after: null };
  }
}

/** Emergency: signs every staff member out of every device (accounts stay active). */
export async function signOutAllStaff(): Promise<number> {
  const r = await prisma.staffUser.updateMany({ data: { authVersion: { increment: 1 } } });
  return r.count;
}
