import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
const jar = new Map<string, string>();
vi.mock('next/headers', () => ({
  cookies: async () => ({ get: (name: string) => (jar.has(name) ? { value: jar.get(name) } : undefined) }),
}));
import { NextRequest } from 'next/server';
import { prisma } from '@/lib/db';
import { OWNER_SESSIONS_REVOKED_KEY, getAdminSession, revokeOwnerSessions, staffToken } from '@/lib/auth';
import { OWNER_COOKIE, ownerToken } from '@/lib/owner-auth';
import { FAMILY_COOKIE, familyToken, getFamilyId } from '@/lib/family-auth';
import { applyStaffAction } from '@/lib/staff-accounts';
import { hashPassword } from '@/lib/password-hash';
import { PATCH as familiesPatch, DELETE as familiesDelete } from '@/app/(ar)/svc/admin/families/route';
import { DELETE as instructorsDelete } from '@/app/(ar)/svc/admin/instructors/route';

const RUN = `${Date.now()}${Math.floor(Math.random() * 1000)}`;
const phoneFor = (n: number) => `+9665${String(Number(RUN.slice(-6)) * 10 + n).padStart(8, '0').slice(-8)}`;
const json = (url: string, method: string, body?: unknown) => new NextRequest(url, {
  method, headers: { 'content-type': 'application/json', origin: 'http://localhost' }, ...(body ? { body: JSON.stringify(body) } : {}),
});
const asOwner = () => { jar.clear(); jar.set(OWNER_COOKIE, ownerToken()); };
const patchFamily = (body: unknown) => familiesPatch(json('http://localhost/svc/admin/families', 'PATCH', body));

const created = { families: [] as number[], staff: [] as number[], instructors: [] as number[], programs: [] as number[] };

async function family(n: number) {
  const f = await prisma.family.create({ data: { phone: phoneFor(n), parentName: `Parent ${n} ${RUN}` } });
  created.families.push(f.id);
  return f;
}

beforeAll(() => {
  vi.stubEnv('SESSION_SECRET', 'owner-user-controls-key');
});
beforeEach(async () => {
  await prisma.adminAlert.deleteMany({ where: { key: OWNER_SESSIONS_REVOKED_KEY } });
  asOwner();
});
afterAll(async () => {
  await prisma.payment.deleteMany({ where: { familyId: { in: created.families } } });
  await prisma.family.deleteMany({ where: { id: { in: created.families } } });
  await prisma.staffUser.deleteMany({ where: { id: { in: created.staff } } });
  await prisma.instructor.deleteMany({ where: { id: { in: created.instructors } } });
  await prisma.courseRun.deleteMany({ where: { programId: { in: created.programs } } });
  await prisma.program.deleteMany({ where: { id: { in: created.programs } } });
  await prisma.adminAlert.deleteMany({ where: { key: OWNER_SESSIONS_REVOKED_KEY } });
});

describe('owner panel opens every admin section', () => {
  it('a valid owner-panel session counts as the owner for admin APIs, and sign-out-everyone ends it', async () => {
    expect(await getAdminSession()).toMatchObject({ kind: 'owner', role: 'manager' });
    await revokeOwnerSessions(new Date(Date.now() + 1000));
    expect(await getAdminSession()).toBeNull();
    jar.clear(); jar.set(OWNER_COOKIE, 'owner.123.bad');
    expect(await getAdminSession()).toBeNull();
  });
});

describe('families: edit, block, delete', () => {
  it('edits parent details and refuses a phone that belongs to another family', async () => {
    const a = await family(1);
    const b = await family(2);
    const ok = await patchFamily({ action: 'update', id: a.id, parentName: 'سارة', phone: '0' + phoneFor(3).slice(4), email: 'S@Example.com' });
    expect(ok.status).toBe(200);
    expect(await prisma.family.findUnique({ where: { id: a.id } })).toMatchObject({ parentName: 'سارة', phone: phoneFor(3), email: 's@example.com' });
    const clash = await patchFamily({ action: 'update', id: a.id, parentName: 'سارة', phone: b.phone, email: '' });
    expect(clash.status).toBe(409);
    const log = await prisma.ownerAuditLog.findFirst({ where: { action: 'family.update', target: `family.${a.id}` } });
    expect(log?.actor).toBe('owner');
  });

  it('blocking signs the parent out at once and stops new logins; unblocking restores access', async () => {
    const f = await family(4);
    jar.set(FAMILY_COOKIE, familyToken(f.id));
    expect(await getFamilyId()).toBe(f.id);
    expect((await patchFamily({ action: 'block', id: f.id })).status).toBe(200);
    expect(await getFamilyId()).toBeNull();
    expect((await patchFamily({ action: 'unblock', id: f.id })).status).toBe(200);
    expect(await getFamilyId()).toBe(f.id);
  });

  it('only the owner or a manager may block or delete; ordinary staff may still edit', async () => {
    const f = await family(5);
    const staff = await prisma.staffUser.create({ data: { name: 'S', email: `s-${RUN}@x.test`, passwordHash: await hashPassword('x'.repeat(12)), role: 'staff', mustChangePassword: false } });
    created.staff.push(staff.id);
    jar.clear(); jar.set('ye_admin', staffToken(staff.id, staff.authVersion));
    expect((await patchFamily({ action: 'block', id: f.id })).status).toBe(403);
    expect((await familiesDelete(json(`http://localhost/svc/admin/families?id=${f.id}`, 'DELETE'))).status).toBe(403);
    expect((await patchFamily({ action: 'update', id: f.id, parentName: 'Edited', phone: f.phone, email: '' })).status).toBe(200);
  });

  it('refuses to delete a family with payment history, deletes one without', async () => {
    const paid = await family(6);
    await prisma.payment.create({ data: { familyId: paid.id, kind: 'enrollment', provider: 'manual_cash', reference: `R-${RUN}`, subtotalSar: 100, totalSar: 100 } });
    const res = await familiesDelete(json(`http://localhost/svc/admin/families?id=${paid.id}`, 'DELETE'));
    expect(res.status).toBe(409);
    expect((await res.json()).error).toBe('has_payments');
    const empty = await family(7);
    await prisma.student.create({ data: { familyId: empty.id, firstName: 'Ali', birthYear: new Date().getFullYear() - 8 } });
    expect((await familiesDelete(json(`http://localhost/svc/admin/families?id=${empty.id}`, 'DELETE'))).status).toBe(200);
    expect(await prisma.family.findUnique({ where: { id: empty.id } })).toBeNull();
  });

  it('edits a child and refuses to delete one with a live enrollment', async () => {
    const f = await family(8);
    const child = await prisma.student.create({ data: { familyId: f.id, firstName: 'Omar', birthYear: new Date().getFullYear() - 9 } });
    expect((await patchFamily({ action: 'update_child', childId: child.id, firstName: 'عمر', birthYear: new Date().getFullYear() - 10 })).status).toBe(200);
    expect((await patchFamily({ action: 'update_child', childId: child.id, firstName: 'عمر', birthYear: 1990 })).status).toBe(400);
    const program = await prisma.program.create({ data: {
      slug: `uc-${RUN}`, kitCode: 'KIT-01', nameEn: `UC ${RUN}`, nameAr: `UC ${RUN}`, ageMin: 4, ageMax: 14, format: 'in_person',
      color: '#1c54cb', level: 1, taglineEn: 't', taglineAr: 'ت', descEn: 'd', descAr: 'د', buildsEn: [], buildsAr: [], termsEn: [], termsAr: [],
    } });
    created.programs.push(program.id);
    const run = await prisma.courseRun.create({ data: {
      programId: program.id, startDate: new Date(), endDate: new Date(Date.now() + 86400000 * 60), weekday: 0, time: '17:00', format: 'in_person', capacity: 12, seatsLeft: 11,
    } });
    const enrollment = await prisma.enrollment.create({ data: { studentId: child.id, courseRunId: run.id, status: 'active' } });
    const refused = await patchFamily({ action: 'delete_child', childId: child.id });
    expect(refused.status).toBe(409);
    await prisma.enrollment.update({ where: { id: enrollment.id }, data: { status: 'cancelled' } });
    expect((await patchFamily({ action: 'delete_child', childId: child.id })).status).toBe(200);
    expect(await prisma.student.findUnique({ where: { id: child.id } })).toBeNull();
  });
});

describe('staff and instructors', () => {
  it('edits and deletes a staff login, never the manager themself', async () => {
    const s = await prisma.staffUser.create({ data: { name: 'Old', email: `old-${RUN}@x.test`, passwordHash: await hashPassword('x'.repeat(12)) } });
    created.staff.push(s.id);
    expect(await applyStaffAction(null, { id: s.id, action: 'update', name: 'New', email: `NEW-${RUN}@x.test` })).toMatchObject({ ok: true });
    const after = await prisma.staffUser.findUniqueOrThrow({ where: { id: s.id } });
    expect(after).toMatchObject({ name: 'New', email: `new-${RUN}@x.test` });
    expect(after.authVersion).toBe(s.authVersion + 1); // email change signs them out
    expect(await applyStaffAction(s.id, { id: s.id, action: 'delete' })).toEqual({ ok: false, error: 'cannot_change_self' });
    expect(await applyStaffAction(null, { id: s.id, action: 'delete' })).toMatchObject({ ok: true });
    expect(await prisma.staffUser.findUnique({ where: { id: s.id } })).toBeNull();
  });

  it('refuses to delete an instructor who still has classes', async () => {
    const program = await prisma.program.create({ data: {
      slug: `ui-${RUN}`, kitCode: 'KIT-01', nameEn: `UI ${RUN}`, nameAr: `UI ${RUN}`, ageMin: 4, ageMax: 14, format: 'in_person',
      color: '#1c54cb', level: 1, taglineEn: 't', taglineAr: 'ت', descEn: 'd', descAr: 'د', buildsEn: [], buildsAr: [], termsEn: [], termsAr: [],
    } });
    created.programs.push(program.id);
    const run = await prisma.courseRun.create({ data: {
      programId: program.id, startDate: new Date(), endDate: new Date(Date.now() + 86400000 * 60), weekday: 1, time: '17:00', format: 'in_person', capacity: 12, seatsLeft: 12,
    } });
    const busy = await prisma.instructor.create({ data: { name: 'T', email: `t-${RUN}@x.test`, passwordHash: 'x', assignments: { create: [{ courseRunId: run.id }] } } });
    const free = await prisma.instructor.create({ data: { name: 'F', email: `f-${RUN}@x.test`, passwordHash: 'x' } });
    created.instructors.push(busy.id, free.id);
    const refused = await instructorsDelete(json(`http://localhost/svc/admin/instructors?id=${busy.id}`, 'DELETE'));
    expect(refused.status).toBe(409);
    expect((await instructorsDelete(json(`http://localhost/svc/admin/instructors?id=${free.id}`, 'DELETE'))).status).toBe(200);
    expect(await prisma.instructor.findUnique({ where: { id: free.id } })).toBeNull();
  });
});
