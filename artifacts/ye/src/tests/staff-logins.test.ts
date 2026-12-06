import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
const jar = new Map<string, string>();
vi.mock('next/headers', () => ({
  cookies: async () => ({ get: (name: string) => (jar.has(name) ? { value: jar.get(name) } : undefined) }),
}));
import { NextRequest } from 'next/server';
import { prisma } from '@/lib/db';
import {
  ADMIN_COOKIE, OWNER_SESSIONS_REVOKED_KEY, adminToken, getAdminSession, parseAdminToken, revokeOwnerSessions, staffToken,
} from '@/lib/auth';
import { verifyAdminStepUp } from '@/lib/admin-step-up';
import { temporaryPassword } from '@/lib/password-hash';
import { normalizeStaffEmail } from '@/lib/staff-accounts';
import { POST as login } from '@/app/(ar)/svc/admin/login/route';
import { GET as teamGet, POST as teamPost, PATCH as teamPatch } from '@/app/(ar)/svc/admin/team/route';
import { GET as meGet, PATCH as mePatch } from '@/app/(ar)/svc/admin/me/route';

const prefix = `staff-test-${Date.now()}`;
const mail = (n: string) => `${prefix}-${n}@example.invalid`;
// A fresh documentation-range address per run, so reruns never share a rate-limit window.
const testIp = `198.51.100.${1 + (Date.now() % 250)}`;

const loginReq = (body: unknown) => login(new NextRequest('http://localhost/svc/admin/login', {
  method: 'POST', headers: { 'content-type': 'application/json', 'x-forwarded-for': testIp }, body: JSON.stringify(body),
}));
const json = (method: string, body: unknown) => new Request('http://localhost/svc/admin/team', {
  method, headers: { 'content-type': 'application/json', origin: 'http://localhost' }, body: JSON.stringify(body),
});
const cookieOf = (res: Response) => (res as unknown as { cookies: { get(n: string): { value: string } | undefined } }).cookies.get(ADMIN_COOKIE)?.value;
const asOwner = () => { jar.clear(); jar.set(ADMIN_COOKIE, adminToken()); };

/** Owner adds a person and that person finishes first login; returns their cookie. */
async function onboard(n: string, role: 'staff' | 'manager' = 'staff') {
  asOwner();
  const created = await teamPost(json('POST', { name: `Person ${n}`, email: mail(n), role }));
  expect(created.status).toBe(200);
  const { id, tempPassword } = await created.json();
  const finalPassword = `Own-password-${n}-123`;
  const res = await loginReq({ email: mail(n), password: tempPassword, newPassword: finalPassword });
  expect(res.status).toBe(200);
  return { id: id as number, cookie: cookieOf(res)!, password: finalPassword };
}

beforeAll(() => {
  vi.stubEnv('SESSION_SECRET', 'isolated-staff-login-test-key');
  vi.stubEnv('ADMIN_PASSWORD', 'owner-break-glass-test-pass');
});
beforeEach(() => jar.clear());
afterAll(async () => {
  await prisma.staffUser.deleteMany({ where: { email: { startsWith: prefix } } });
  await prisma.adminAlert.deleteMany({ where: { key: OWNER_SESSIONS_REVOKED_KEY } });
  vi.unstubAllEnvs();
});

describe('admin tokens', () => {
  it('parses owner and staff tokens and rejects tampering', () => {
    expect(parseAdminToken(adminToken())).toMatchObject({ kind: 'owner' });
    expect(parseAdminToken(staffToken(7, 3))).toMatchObject({ kind: 'staff', staffId: 7, authVersion: 3 });
    const t = staffToken(7, 3);
    expect(parseAdminToken(t.replace('staff.7.', 'staff.8.'))).toBeNull();
    expect(parseAdminToken(`${t.slice(0, -1)}${t.endsWith('0') ? '1' : '0'}`)).toBeNull();
    expect(parseAdminToken(adminToken(Date.now() - 8 * 24 * 3600_000))).toBeNull(); // expired
    expect(parseAdminToken('admin.notanumber.abc')).toBeNull();
    expect(parseAdminToken(undefined)).toBeNull();
  });

  it('makes readable temporary passwords and normalises emails', () => {
    expect(temporaryPassword()).toMatch(/^[a-zA-Z2-9]{4}-[a-zA-Z2-9]{4}-[a-zA-Z2-9]{4}$/);
    expect(temporaryPassword()).not.toMatch(/[01lIO]/);
    expect(normalizeStaffEmail('  Sara@Example.COM ')).toBe('sara@example.com');
    expect(normalizeStaffEmail('not-an-email')).toBeNull();
  });
});

describe('owner (ADMIN_PASSWORD) sessions', () => {
  it('keeps working and can be signed out everywhere', async () => {
    const old = adminToken(Date.now() - 60_000);
    jar.set(ADMIN_COOKIE, old);
    expect(await getAdminSession()).toMatchObject({ kind: 'owner', role: 'manager' });
    await revokeOwnerSessions();
    expect(await getAdminSession()).toBeNull();
    jar.set(ADMIN_COOKIE, adminToken());
    expect(await getAdminSession()).toMatchObject({ kind: 'owner' });
    await prisma.adminAlert.deleteMany({ where: { key: OWNER_SESSIONS_REVOKED_KEY } });
  });

  it('logs in with the owner password and no email', async () => {
    const ok = await loginReq({ password: 'owner-break-glass-test-pass' });
    expect(ok.status).toBe(200);
    expect(parseAdminToken(cookieOf(ok))).toMatchObject({ kind: 'owner' });
    expect((await loginReq({ password: 'wrong' })).status).toBe(401);
  });
});

describe('staff accounts', () => {
  it('forces a new password at first login, then signs in with it', async () => {
    asOwner();
    const created = await teamPost(json('POST', { name: 'Sara', email: mail('first'), role: 'staff' }));
    const { tempPassword } = await created.json();
    expect(tempPassword).toMatch(/^\w{4}-\w{4}-\w{4}$/);
    jar.clear();

    const ask = await loginReq({ email: mail('first'), password: tempPassword });
    expect(ask.status).toBe(409);
    expect((await ask.json()).error).toBe('must_change_password');
    expect(cookieOf(ask)).toBeUndefined();

    expect((await loginReq({ email: mail('first'), password: tempPassword, newPassword: 'short' })).status).toBe(400);
    const done = await loginReq({ email: mail('first').toUpperCase(), password: tempPassword, newPassword: 'Sara-own-pass-1' });
    expect(done.status).toBe(200);
    jar.set(ADMIN_COOKIE, cookieOf(done)!);
    expect(await getAdminSession()).toMatchObject({ kind: 'staff', name: 'Sara', role: 'staff' });

    // The temporary password no longer works; the new one does (no second change asked).
    expect((await loginReq({ email: mail('first'), password: tempPassword })).status).toBe(401);
  });

  it('answers the same for an unknown email and a wrong password', async () => {
    const a = await loginReq({ email: mail('nobody'), password: 'whatever-123' });
    const b = await loginReq({ email: mail('first'), password: 'whatever-123' });
    expect([a.status, b.status]).toEqual([401, 401]);
    expect((await a.json()).error).toBe((await b.json()).error);
  });

  it('keeps the team list to managers', async () => {
    const staff = await onboard('plain', 'staff');
    jar.clear(); jar.set(ADMIN_COOKIE, staff.cookie);
    expect((await teamGet()).status).toBe(403);
    expect((await teamPost(json('POST', { name: 'X', email: mail('x') }))).status).toBe(403);
    const me = await meGet();
    expect(await me.json()).toMatchObject({ kind: 'staff', role: 'staff', canManageTeam: false });

    asOwner();
    const list = await (await teamGet()).json();
    expect(list.staff.some((s: { email: string }) => s.email === mail('plain'))).toBe(true);
    expect(JSON.stringify(list)).not.toContain('passwordHash');
    expect((await teamPost(json('POST', { name: 'Dup', email: mail('plain') }))).status).toBe(409);
  });

  it('disabling or signing someone out ends their sessions at once', async () => {
    const p = await onboard('ends');
    jar.clear(); jar.set(ADMIN_COOKIE, p.cookie);
    expect(await getAdminSession()).not.toBeNull();

    asOwner();
    expect((await teamPatch(json('PATCH', { id: p.id, action: 'sign_out' }))).status).toBe(200);
    jar.clear(); jar.set(ADMIN_COOKIE, p.cookie);
    expect(await getAdminSession()).toBeNull();

    const again = await loginReq({ email: mail('ends'), password: p.password });
    expect(again.status).toBe(200);
    asOwner();
    expect((await teamPatch(json('PATCH', { id: p.id, action: 'disable' }))).status).toBe(200);
    jar.clear(); jar.set(ADMIN_COOKIE, cookieOf(again)!);
    expect(await getAdminSession()).toBeNull();
    expect((await loginReq({ email: mail('ends'), password: p.password })).status).toBe(401);

    asOwner();
    expect((await teamPatch(json('PATCH', { id: p.id, action: 'enable' }))).status).toBe(200);
    expect((await loginReq({ email: mail('ends'), password: p.password })).status).toBe(200);
  });

  it('resets a password with a new temporary one', async () => {
    const p = await onboard('reset');
    asOwner();
    const res = await teamPatch(json('PATCH', { id: p.id, action: 'reset_password' }));
    const { tempPassword } = await res.json();
    expect(tempPassword).toBeTruthy();
    jar.clear(); jar.set(ADMIN_COOKIE, p.cookie);
    expect(await getAdminSession()).toBeNull();
    expect((await loginReq({ email: mail('reset'), password: p.password })).status).toBe(401);
    expect((await loginReq({ email: mail('reset'), password: tempPassword })).status).toBe(409);
  });

  it('lets a manager run the team but never disable or demote themselves', async () => {
    const m = await onboard('boss', 'manager');
    jar.clear(); jar.set(ADMIN_COOKIE, m.cookie);
    expect((await teamGet()).status).toBe(200);
    expect((await (await teamPatch(json('PATCH', { id: m.id, action: 'disable' }))).json()).error).toBe('cannot_change_self');
    expect((await (await teamPatch(json('PATCH', { id: m.id, action: 'set_role', role: 'staff' }))).json()).error).toBe('cannot_change_self');
    const other = await onboard('helper');
    jar.clear(); jar.set(ADMIN_COOKIE, m.cookie);
    expect((await teamPatch(json('PATCH', { id: other.id, action: 'set_role', role: 'manager' }))).status).toBe(200);
    expect((await teamPatch(json('PATCH', { id: other.id, action: 'nope' }))).status).toBe(400);
  });

  it('staff change their own password and stay signed in on this device only', async () => {
    const p = await onboard('self');
    jar.clear(); jar.set(ADMIN_COOKIE, p.cookie);
    const wrong = await mePatch(new Request('http://localhost/svc/admin/me', {
      method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ currentPassword: 'nope-nope-nope', newPassword: 'Brand-new-pass-1' }),
    }));
    expect(wrong.status).toBe(401);
    const ok = await mePatch(new Request('http://localhost/svc/admin/me', {
      method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ currentPassword: p.password, newPassword: 'Brand-new-pass-1' }),
    }));
    expect(ok.status).toBe(200);
    expect(await getAdminSession()).toBeNull(); // the old cookie is gone…
    jar.set(ADMIN_COOKIE, cookieOf(ok)!);
    expect(await getAdminSession()).toMatchObject({ kind: 'staff' }); // …the fresh one works
    expect((await loginReq({ email: mail('self'), password: 'Brand-new-pass-1' })).status).toBe(200);
  });

  it('confirms sensitive actions with the person\'s own password', async () => {
    const p = await onboard('stepup');
    jar.clear(); jar.set(ADMIN_COOKIE, p.cookie);
    const session = await getAdminSession();
    expect(await verifyAdminStepUp(p.password, session)).toBe('ok');
    expect(await verifyAdminStepUp('owner-break-glass-test-pass', session)).toBe('wrong');
    expect(await verifyAdminStepUp('owner-break-glass-test-pass', null)).toBe('ok');
  });

  it('the emergency button signs out everyone except the person pressing it', async () => {
    const p = await onboard('everyone');
    const otherOwner = adminToken(Date.now() - 5_000);
    // Issued a moment ago, so it is strictly older than the sign-out.
    const mine = adminToken(Date.now() - 2_000);
    jar.clear(); jar.set(ADMIN_COOKIE, mine);
    const res = await teamPatch(json('PATCH', { action: 'sign_out_everyone' }));
    expect(res.status).toBe(200);
    const fresh = cookieOf(res)!;
    for (const [token, alive] of [[p.cookie, false], [otherOwner, false], [mine, false], [fresh, true]] as const) {
      jar.clear(); jar.set(ADMIN_COOKIE, token);
      expect(Boolean(await getAdminSession())).toBe(alive);
    }
    await prisma.adminAlert.deleteMany({ where: { key: OWNER_SESSIONS_REVOKED_KEY } });
  });
});
