/**
 * Owner/manager control over people: families (parents + children) and
 * instructors. Staff logins live in staff-accounts.ts.
 *
 * Safety rules:
 * - Blocking a family (blockedAt) stops new sign-ins and makes existing parent
 *   and kid sessions stop working on the next request (checked on every read).
 * - Deleting is refused whenever it would lose money history or a live seat:
 *   a family with any payment or kit shipment, or a child with an enrollment
 *   that is not cancelled. Block instead.
 * - Every change is written to the owner change log.
 */
import { Prisma } from '@prisma/client';
import { prisma } from '@/lib/db';
import type { AdminSession } from '@/lib/auth';
import { normalizeSaudiPhone } from '@/lib/family-auth';

export async function logUserAction(session: AdminSession, action: string, target: string, before: unknown, after: unknown) {
  const actor = session.kind === 'owner' ? 'owner' : `staff:${session.name}`;
  try {
    await prisma.ownerAuditLog.create({
      data: {
        actor, action, target,
        before: before === null || before === undefined ? Prisma.JsonNull : (before as Prisma.InputJsonValue),
        after: after === null || after === undefined ? Prisma.JsonNull : (after as Prisma.InputJsonValue),
      },
    });
  } catch {
    // The change itself already succeeded; a log failure must not report it as failed.
  }
}

export type UserAdminError =
  | 'invalid_input' | 'not_found' | 'phone_exists' | 'has_payments' | 'has_live_enrollments' | 'has_classes' | 'has_history';
export type UserAdminResult = { ok: true; before?: unknown; after?: unknown } | { ok: false; error: UserAdminError };

const posInt = (v: unknown) => (Number.isSafeInteger(v) && Number(v) > 0 ? Number(v) : null);
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const isUnique = (e: unknown) => !!e && typeof e === 'object' && 'code' in e && e.code === 'P2002';

export async function updateFamily(input: { id: unknown; parentName: unknown; phone: unknown; email: unknown }): Promise<UserAdminResult> {
  const id = posInt(input.id);
  const parentName = typeof input.parentName === 'string' ? input.parentName.trim() : '';
  const phone = normalizeSaudiPhone(String(input.phone ?? ''));
  const emailRaw = typeof input.email === 'string' ? input.email.trim().toLowerCase() : '';
  if (!id || !parentName || parentName.length > 80 || !phone) return { ok: false, error: 'invalid_input' };
  if (emailRaw && (emailRaw.length > 254 || !EMAIL_RE.test(emailRaw))) return { ok: false, error: 'invalid_input' };
  const current = await prisma.family.findUnique({ where: { id }, select: { parentName: true, phone: true, email: true } });
  if (!current) return { ok: false, error: 'not_found' };
  const after = { parentName, phone, email: emailRaw || null };
  try {
    await prisma.family.update({ where: { id }, data: after });
  } catch (e) {
    if (isUnique(e)) return { ok: false, error: 'phone_exists' };
    throw e;
  }
  return { ok: true, before: current, after };
}

export async function setFamilyBlocked(idRaw: unknown, blocked: boolean): Promise<UserAdminResult> {
  const id = posInt(idRaw);
  if (!id) return { ok: false, error: 'invalid_input' };
  const r = await prisma.family.updateMany({ where: { id }, data: { blockedAt: blocked ? new Date() : null } });
  if (r.count === 0) return { ok: false, error: 'not_found' };
  return { ok: true, before: !blocked, after: blocked };
}

export async function deleteFamily(idRaw: unknown): Promise<UserAdminResult> {
  const id = posInt(idRaw);
  if (!id) return { ok: false, error: 'invalid_input' };
  return prisma.$transaction(async (tx) => {
    const rows = await tx.$queryRaw<{ id: number }[]>`SELECT id FROM ye_families WHERE id = ${id} FOR UPDATE`;
    if (rows.length === 0) return { ok: false, error: 'not_found' } as const;
    const [payments, kits, live] = await Promise.all([
      tx.payment.count({ where: { familyId: id } }),
      tx.kitShipment.count({ where: { familyId: id } }),
      tx.enrollment.count({ where: { student: { familyId: id }, status: { not: 'cancelled' } } }),
    ]);
    if (payments > 0 || kits > 0) return { ok: false, error: 'has_payments' } as const;
    if (live > 0) return { ok: false, error: 'has_live_enrollments' } as const;
    const family = await tx.family.delete({ where: { id }, select: { parentName: true, phone: true } });
    return { ok: true, before: family, after: null } as const;
  });
}

export async function updateChild(input: { childId: unknown; firstName: unknown; birthYear: unknown }, now = new Date()): Promise<UserAdminResult> {
  const id = posInt(input.childId);
  const firstName = typeof input.firstName === 'string' ? input.firstName.trim() : '';
  const birthYear = Number(input.birthYear);
  const year = now.getFullYear();
  if (!id || !firstName || firstName.length > 40 || !Number.isInteger(birthYear) || birthYear < year - 19 || birthYear > year - 3) {
    return { ok: false, error: 'invalid_input' };
  }
  const current = await prisma.student.findUnique({ where: { id }, select: { firstName: true, birthYear: true } });
  if (!current) return { ok: false, error: 'not_found' };
  await prisma.student.update({ where: { id }, data: { firstName, birthYear } });
  return { ok: true, before: current, after: { firstName, birthYear } };
}

export async function deleteChild(idRaw: unknown): Promise<UserAdminResult> {
  const id = posInt(idRaw);
  if (!id) return { ok: false, error: 'invalid_input' };
  return prisma.$transaction(async (tx) => {
    const rows = await tx.$queryRaw<{ id: number }[]>`SELECT id FROM ye_students WHERE id = ${id} FOR UPDATE`;
    if (rows.length === 0) return { ok: false, error: 'not_found' } as const;
    const live = await tx.enrollment.count({ where: { studentId: id, status: { not: 'cancelled' } } });
    if (live > 0) return { ok: false, error: 'has_live_enrollments' } as const;
    // Receipts keep the child's name (payment lines store a snapshot).
    const child = await tx.student.delete({ where: { id }, select: { firstName: true, birthYear: true, familyId: true } });
    return { ok: true, before: child, after: null } as const;
  });
}

/** Instructors: deletion only once no classes are assigned and no notes exist (otherwise block). */
export async function deleteInstructor(idRaw: unknown): Promise<UserAdminResult> {
  const id = posInt(idRaw);
  if (!id) return { ok: false, error: 'invalid_input' };
  return prisma.$transaction(async (tx) => {
    const rows = await tx.$queryRaw<{ id: number }[]>`SELECT id FROM ye_instructors WHERE id = ${id} FOR UPDATE`;
    if (rows.length === 0) return { ok: false, error: 'not_found' } as const;
    const [assignments, notes, rooms] = await Promise.all([
      tx.instructorAssignment.count({ where: { instructorId: id } }),
      tx.instructorNote.count({ where: { instructorId: id } }),
      tx.liveLabRoom.count({ where: { instructorId: id } }),
    ]);
    if (assignments > 0) return { ok: false, error: 'has_classes' } as const;
    if (notes > 0 || rooms > 0) return { ok: false, error: 'has_history' } as const;
    const instructor = await tx.instructor.delete({ where: { id }, select: { name: true, email: true } });
    return { ok: true, before: instructor, after: null } as const;
  });
}
