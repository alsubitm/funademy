import { beforeAll, afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
const jar = new Map<string, string>();
vi.mock('next/headers', () => ({
  cookies: async () => ({ get: (name: string) => jar.has(name) ? { value: jar.get(name) } : undefined }),
}));
import { prisma } from '@/lib/db';
import { adminToken, ADMIN_COOKIE } from '@/lib/auth';
import { hashInstructorPassword, instructorToken, INSTRUCTOR_COOKIE, parseInstructorToken, verifyInstructorPassword } from '@/lib/instructor-auth';
import { GET as dashboard } from '@/app/(ar)/svc/instructor/dashboard/route';
import { POST as login, DELETE as logout } from '@/app/(ar)/svc/instructor/session/route';
import { POST as note } from '@/app/(ar)/svc/instructor/notes/route';
import { GET as attendanceGet, POST as attendancePost } from '@/app/(ar)/svc/instructor/attendance/route';
import { POST as adminAttendance } from '@/app/(ar)/svc/admin/attendance/route';
import { NextRequest } from 'next/server';
import { GET as payments, POST as refund } from '@/app/(ar)/svc/admin/payments/route';
import { GET as bookings } from '@/app/(ar)/svc/admin/bookings/route';
import { GET as list, POST as create, PATCH as edit } from '@/app/(ar)/svc/admin/instructors/route';

const prefix = `instructor-test-${Date.now()}`;
const password = 'Classroom-test-12345';
let teacherId: number, secondId: number, runId: number, otherRunId: number, sessionId: number, otherSessionId: number, programId: number;
let familyId: number, studentId: number, outsiderId: number;
const roster = (id = sessionId) => attendanceGet(new Request(`http://localhost/svc/instructor/attendance?sessionId=${id}`));
const mark = (status: string, expectedVersion: string | null, student = studentId, session = sessionId) =>
  attendancePost(request({ sessionId: session, studentId: student, status, expectedVersion }));
const request = (body: unknown, method = 'POST') => new Request('http://localhost/svc/instructor/test', {
  method, headers: { 'content-type': 'application/json', origin: 'http://localhost' }, body: JSON.stringify(body),
});
const teacher = () => jar.set(INSTRUCTOR_COOKIE, instructorToken(teacherId, 1));

beforeAll(async () => {
  vi.stubEnv('SESSION_SECRET', 'isolated-instructor-test-signing-key');
  vi.stubEnv('NELC_OUTBOX_TEST', '1');
  vi.stubEnv('REPLIT_DEPLOYMENT', '');
  vi.stubEnv('NELC_LRS_PROD_ENDPOINT', '');
  vi.stubEnv('NELC_LRS_PROD_KEY', '');
  vi.stubEnv('NELC_LRS_PROD_SECRET', '');
  const hash = await hashInstructorPassword(password);
  const program = await prisma.program.create({ data: {
    slug: prefix, kitCode: 'TEST', nameEn: 'Bricks Challenge', nameAr: 'Bricks Challenge',
    ageMin: 6, ageMax: 12, format: 'in_person', color: '#11388E', level: 1,
    taglineEn: '', taglineAr: '', descEn: '', descAr: '', buildsEn: [], buildsAr: [], termsEn: [], termsAr: [],
  } });
  programId = program.id;
  for (let n = 0; n < 2; n++) {
    const run = await prisma.courseRun.create({ data: {
      programId, startDate: new Date(), endDate: new Date(), weekday: 3, time: '17:00', format: 'in_person',
      sessions: { create: { date: new Date() } },
    }, include: { sessions: true } });
    if (n === 0) { runId = run.id; sessionId = run.sessions[0].id; }
    else { otherRunId = run.id; otherSessionId = run.sessions[0].id; }
  }
  const a = await prisma.instructor.create({ data: {
    name: 'Test instructor', email: `${prefix}@example.invalid`, passwordHash: hash,
    assignments: { create: { courseRunId: runId } },
  } });
  teacherId = a.id;
  const b = await prisma.instructor.create({ data: {
    name: 'Other instructor', email: `${prefix}-other@example.invalid`, passwordHash: hash,
    assignments: { create: { courseRunId: otherRunId } },
  } });
  secondId = b.id;
  const family = await prisma.family.create({ data: { phone: `test-${prefix}`, parentName: 'Private test parent' } });
  familyId = family.id;
  studentId = (await prisma.student.create({ data: { familyId, firstName: 'Attendance learner', birthYear: 2017 } })).id;
  outsiderId = (await prisma.student.create({ data: { familyId, firstName: 'Other learner', birthYear: 2017 } })).id;
  await prisma.enrollment.create({ data: { studentId, courseRunId: runId, status: 'active' } });
});
beforeEach(() => jar.clear());
afterAll(async () => {
  if (studentId) await prisma.xapiOutbox.deleteMany({ where: { studentId } });
  await prisma.instructor.deleteMany({ where: { email: { startsWith: prefix } } });
  if (programId) await prisma.program.delete({ where: { id: programId } });
  if (familyId) await prisma.family.delete({ where: { id: familyId } });
  vi.unstubAllEnvs();
});

describe('instructor access and teaching data', () => {
  it('requires login for teaching data and denies instructor admin APIs', async () => {
    expect((await dashboard()).status).toBe(401);
    teacher();
    expect((await list()).status).toBe(401);
    expect((await create(request({}))).status).toBe(401);
    expect((await payments(new NextRequest('http://localhost/svc/admin/payments'))).status).toBe(401);
    expect((await refund(new NextRequest(request({ id: 1 })))).status).toBe(401);
    expect((await bookings(new NextRequest('http://localhost/svc/admin/bookings'))).status).toBe(401);
  });
  it('authenticates a provisioned instructor and sets a dedicated HttpOnly cookie', async () => {
    const result = await login(request({ email: `${prefix}@example.invalid`, password }));
    expect(result.status).toBe(200);
    expect(result.headers.get('set-cookie')).toContain('ye_instructor=');
    expect(result.headers.get('set-cookie')).toContain('HttpOnly');
    expect((await login(request({ email: `${prefix}@example.invalid`, password: 'wrong' }))).status).toBe(401);
    expect((await login(request({ email: 'unknown@example.invalid', password }))).status).toBe(401);
  });
  it('scopes data to assigned classes without hashes, finance or parent details', async () => {
    teacher();
    const response = await dashboard();
    const data = await response.json();
    expect(data.runs.map((r: { id: number }) => r.id)).toEqual([runId]);
    expect(data.viewer.role).toBe('instructor');
    expect(response.headers.get('cache-control')).toContain('no-store');
    const json = JSON.stringify(data);
    for (const field of ['passwordHash', 'monthlyPriceSar', 'nationalId', 'phone']) expect(json).not.toContain(field);
  });
  it('saves notes only for assigned sessions and keeps them private between instructors', async () => {
    teacher();
    expect((await note(request({ sessionId, text: 'Prepare the Windmill kit', expectedVersion: null }))).status).toBe(200);
    expect((await note(request({ sessionId: otherSessionId, text: 'No access', expectedVersion: null }))).status).toBe(403);
    expect((await note(request({ sessionId, text: 'x'.repeat(5001) }))).status).toBe(400);
    expect((await (await dashboard()).json()).runs[0].sessions[0].preparationNote).toBe('Prepare the Windmill kit');
    jar.set(INSTRUCTOR_COOKIE, instructorToken(secondId, 1));
    expect((await (await dashboard()).json()).runs[0].sessions[0].preparationNote).toBe('');
  });
  it('rejects missing/invalid versions and keeps admin preview read-only', async () => {
    teacher();
    for (const expectedVersion of [undefined, 1, '', 'not-a-version']) {
      expect((await note(request({ sessionId, text: 'unsafe', expectedVersion }))).status).toBe(400);
    }
    jar.clear(); jar.set(ADMIN_COOKIE, adminToken());
    expect((await note(request({ sessionId, text: 'admin edit', expectedVersion: null }))).status).toBe(401);
    const data = await (await dashboard()).json();
    expect(data.viewer.role).toBe('admin');
    expect(data.runs.every((r: { sessions: { preparationNote: string; preparationNoteVersion: string | null }[] }) =>
      r.sessions.every(s => s.preparationNote === '' && s.preparationNoteVersion === null))).toBe(true);
  });
  it('serializes concurrent creation and updates, returning the current private note on conflict', async () => {
    teacher();
    await prisma.instructorNote.deleteMany({ where: { instructorId: teacherId } });
    const write = (text: string, expectedVersion: string | null) => note(request({ sessionId, text, expectedVersion }));
    const creations = await Promise.all([write('device A', null), write('device B', null)]);
    expect(creations.map(r => r.status).sort()).toEqual([200, 409]);
    const first = await creations.find(r => r.status === 200)!.json();
    const conflictResponse = creations.find(r => r.status === 409)!;
    expect(conflictResponse.headers.get('cache-control')).toContain('no-store');
    expect(await conflictResponse.json()).toEqual({ error: 'conflict', current: { text: first.text, version: first.version } });
    const saves = await Promise.all([write('  newer A  ', first.version), write('newer B', first.version)]);
    expect(saves.map(r => r.status).sort()).toEqual([200, 409]);
    const latest = await saves.find(r => r.status === 200)!.json();
    expect(latest.version > first.version).toBe(true);
    expect(latest.text).toBe(latest.text.trim());
    expect((await write('stale device', first.version)).status).toBe(409);
    const loaded = (await (await dashboard()).json()).runs[0].sessions[0];
    expect(loaded.preparationNote).toBe(latest.text);
    expect(loaded.preparationNoteVersion).toBe(latest.version);
    // Deliberate resolution uses the compared version, and blank notes still
    // have a version (clearing text must not reset concurrency protection).
    const cleared = await (await write('', latest.version)).json();
    expect(cleared.version > latest.version).toBe(true);
    expect((await write('stale after clear', null)).status).toBe(409);
    await prisma.instructorAssignment.create({ data: { instructorId: secondId, courseRunId: runId } });
    try {
      jar.set(INSTRUCTOR_COOKIE, instructorToken(secondId, 1));
      const other = await write('other teacher private note', null);
      expect(other.status).toBe(200);
      const otherVersion = (await other.json()).version;
      const otherConflict = await (await write('stale other teacher', null)).json();
      expect(otherConflict.current.text).toBe('other teacher private note');
      teacher();
      expect((await write('cross-owner token', otherVersion)).status).toBe(409);
      const own = (await (await dashboard()).json()).runs[0].sessions[0];
      expect(own.preparationNote).toBe('');
      expect(own.preparationNoteVersion).toBe(cleared.version);
    } finally {
      await prisma.instructorAssignment.delete({ where: { instructorId_courseRunId: { instructorId: secondId, courseRunId: runId } } });
    }
  });
  it('rejects cross-origin mutation and tampered tokens; logout expires the cookie', async () => {
    const req = new Request('http://localhost/svc/instructor/session', {
      method: 'POST', headers: { origin: 'https://other.example', 'content-type': 'application/json' }, body: '{}',
    });
    expect((await login(req)).status).toBe(403);
    expect(parseInstructorToken(instructorToken(teacherId, 1) + 'a')).toBeNull();
    const res = await logout(new Request('http://localhost/svc/instructor/session', { method: 'DELETE' }));
    expect(res.headers.get('set-cookie')).toContain('Max-Age=0');
  });
  it('limits attendance reads and writes to current assignments and eligible students', async () => {
    expect((await roster()).status).toBe(401);
    expect((await mark('present', null)).status).toBe(401);
    teacher();
    expect((await roster(otherSessionId)).status).toBe(403);
    expect((await mark('present', null, studentId, otherSessionId)).status).toBe(403);
    expect((await mark('present', null, outsiderId)).status).toBe(409);
    expect((await mark('invalid', null)).status).toBe(400);
    expect((await attendancePost(request({ sessionId, studentId, status: 'present' }))).status).toBe(400);
    expect((await attendancePost(new Request('http://localhost/svc/instructor/attendance', {
      method: 'POST', headers: { origin: 'https://other.invalid', 'content-type': 'application/json' },
      body: JSON.stringify({ sessionId, studentId, status: 'present', expectedVersion: null }),
    }))).status).toBe(403);
    const response = await roster();
    expect(response.headers.get('cache-control')).toContain('no-store');
    const data = await response.json();
    expect(data.students.map((s: { id: number }) => s.id)).toEqual([studentId]);
    for (const key of ['phone', 'nationalId', 'familyId', 'payment', 'note']) expect(JSON.stringify(data)).not.toContain(key);
    jar.set(INSTRUCTOR_COOKIE, instructorToken(secondId, 1));
    expect((await roster()).status).toBe(403);
    expect((await mark('present', null)).status).toBe(403);
    jar.clear(); jar.set(ADMIN_COOKIE, adminToken());
    expect((await mark('present', null)).status).toBe(401);
  });
  it('persists marks and rejects simultaneous and stale updates including admin changes', async () => {
    teacher();
    const results = await Promise.all([mark('present', null), mark('absent', null)]);
    expect(results.map(r => r.status).sort()).toEqual([200, 409]);
    let row = (await (await roster()).json()).students[0];
    const version = row.version;
    expect((await mark('late', version)).status).toBe(200);
    expect((await mark('excused', version)).status).toBe(409);
    row = (await (await roster()).json()).students[0];
    expect(row.status).toBe('late');
    jar.set(ADMIN_COOKIE, adminToken());
    expect((await adminAttendance(new NextRequest('http://localhost/svc/admin/attendance', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ sessionId, studentId, status: 'excused' }),
    }))).status).toBe(200);
    jar.delete(ADMIN_COOKIE);
    expect((await mark('present', row.version)).status).toBe(409);
    expect((await (await roster()).json()).students[0].status).toBe('excused');
  });
  it('queues the same deduplicated NELC records for instructor present/late marks only', async () => {
    teacher();
    await prisma.student.update({ where: { id: studentId }, data: { nationalId: `1${String(Date.now()).slice(-9)}` } });
    const write = async (status: string) => {
      const row = (await (await roster()).json()).students[0];
      expect((await mark(status, row.version)).status).toBe(200);
    };
    await write('absent');
    await write('excused');
    expect(await prisma.xapiOutbox.count({ where: { studentId } })).toBe(0);
    await write('present');
    await write('late');
    await write('absent');
    await write('present');
    const records = await prisma.xapiOutbox.findMany({ where: { studentId }, orderBy: { id: 'asc' } });
    expect(records.map(r => r.verb)).toEqual(['registered', 'attended']);
    expect(records.every(r => r.status === 'pending')).toBe(true);
  });
  it('uses existing paused-enrollment and approved-makeup rules', async () => {
    teacher();
    await prisma.enrollment.update({ where: { studentId_courseRunId: { studentId, courseRunId: runId } }, data: { status: 'paused' } });
    let row = (await (await roster()).json()).students[0];
    expect((await mark('absent', row.version)).status).toBe(200);
    await prisma.makeupRequest.create({ data: { studentId: outsiderId, sessionId: otherSessionId, makeupSessionId: sessionId, status: 'approved' } });
    const students = (await (await roster()).json()).students;
    expect(students.find((s: { id: number }) => s.id === outsiderId).makeup).toBe(true);
    expect((await mark('present', null, outsiderId)).status).toBe(200);
    await prisma.makeupRequest.deleteMany({ where: { studentId: outsiderId } });
    expect((await mark('absent', null, outsiderId)).status).toBe(409);
    await prisma.enrollment.update({ where: { studentId_courseRunId: { studentId, courseRunId: runId } }, data: { status: 'cancelled' } });
    expect((await mark('absent', row.version)).status).toBe(409);
    expect((await (await roster()).json()).students).toEqual([]);
  });
  it('revokes access immediately when an assignment is removed', async () => {
    teacher();
    await prisma.instructorAssignment.delete({ where: { instructorId_courseRunId: { instructorId: teacherId, courseRunId: runId } } });
    expect((await roster()).status).toBe(403);
    expect((await mark('present', null)).status).toBe(403);
    await prisma.instructorAssignment.create({ data: { instructorId: teacherId, courseRunId: runId } });
  });
  it('supports admin account creation and assignment edits without disclosing credentials', async () => {
    jar.set(ADMIN_COOKIE, adminToken());
    expect((await create(request({ name: 'New', email: `${prefix}-new@example.invalid`, password: 'short', courseRunIds: [] }))).status).toBe(400);
    expect((await create(request({ name: 'New', email: `${prefix}-new@example.invalid`, password, courseRunIds: [runId] }))).status).toBe(200);
    expect((await create(request({ name: 'Duplicate', email: `${prefix}-new@example.invalid`, password, courseRunIds: [] }))).status).toBe(409);
    expect(JSON.stringify(await (await list()).json())).not.toContain('passwordHash');
    const result = await edit(request({ id: teacherId, name: 'Test instructor', email: `${prefix}@example.invalid`, active: false, courseRunIds: [] }, 'PATCH'));
    expect(result.status).toBe(200);
    jar.clear(); teacher();
    expect((await dashboard()).status).toBe(401);
    expect((await roster()).status).toBe(401);
    expect((await mark('present', null)).status).toBe(401);
    expect((await login(request({ email: `${prefix}@example.invalid`, password }))).status).toBe(401);
  });
  it('uses salted password hashes and rejects incorrect passwords', async () => {
    const one = await hashInstructorPassword(password), two = await hashInstructorPassword(password);
    expect(one).not.toBe(two);
    expect(await verifyInstructorPassword(password, one)).toBe(true);
    expect(await verifyInstructorPassword('wrong', one)).toBe(false);
  });
});
