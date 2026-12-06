/**
 * One Google Meet link per online group (owner request, Dec 2026):
 * POST /svc/admin/runs/meet-links creates a weekly calendar series for each
 * active online group without a link, saves the link on the group, invites
 * assigned instructors, never overwrites an existing link, and reports
 * per-group failures. Google Calendar is mocked: no real events.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const cookieJar = new Map<string, string>();
vi.mock('next/headers', () => ({
  cookies: async () => ({
    get: (name: string) => (cookieJar.has(name) ? { name, value: cookieJar.get(name)! } : undefined),
    set: (name: string, value: string) => { cookieJar.set(name, value); },
    delete: (name: string) => { cookieJar.delete(name); },
  }),
}));
const calendar = vi.hoisted(() => ({ createClassSeriesMeet: vi.fn(), cancelCalendarEvent: vi.fn(async () => {}) }));
vi.mock('@/lib/google-calendar', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/google-calendar')>()),
  createClassSeriesMeet: calendar.createClassSeriesMeet,
  cancelCalendarEvent: calendar.cancelCalendarEvent,
}));

import { NextRequest } from 'next/server';
import { prisma } from '@/lib/db';
import { ADMIN_COOKIE, adminToken } from '@/lib/auth';
import { classSeriesEventBody, rruleUtc } from '@/lib/google-calendar';
import { POST as meetPOST } from '@/app/(ar)/svc/admin/runs/meet-links/route';

const RUN = `meet-${Date.now()}-${Math.floor(Math.random() * 1e6)}`;
const DAY = 86_400_000;
let programId: number;
let instructorId: number;
const ids: Record<string, number> = {};
const req = (body: unknown) =>
  new NextRequest('http://test.local/svc/admin/runs/meet-links', {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body),
  });
const clearGuard = () => prisma.$executeRaw`DELETE FROM ye_rate_limit_windows WHERE key = 'admin:meet-links'`;

async function makeRun(name: string, extra: Record<string, unknown> = {}, sessions = 3) {
  const start = new Date(Date.now() + 20 * DAY);
  const run = await prisma.courseRun.create({
    data: {
      programId, startDate: start, endDate: new Date(start.getTime() + 150 * DAY), weekday: 2, time: '17:00',
      format: 'online', capacity: 8, seatsLeft: 8, monthlyPriceSar: 1380, kitFeeSar: 570, titleAr: 'دفعة يناير ٢٠٢٧',
      ...extra,
      sessions: { create: Array.from({ length: sessions }, (_, i) => ({ date: new Date(start.getTime() + i * 7 * DAY) })) },
    },
  });
  ids[name] = run.id;
  return run;
}

beforeAll(async () => {
  programId = (await prisma.program.create({
    data: {
      slug: RUN, kitCode: 'KIT', nameEn: 'Meet Prog', nameAr: 'برنامج الرابط', ageMin: 4, ageMax: 14, format: 'online',
      color: '#7C3AED', level: 1, taglineEn: 't', taglineAr: 'ت', descEn: 'd', descAr: 'د', buildsEn: [], buildsAr: [], termsEn: [], termsAr: [],
    },
  })).id;
  instructorId = (await prisma.instructor.create({ data: { name: 'T', email: `${RUN}@example.test`, passwordHash: 'x' } })).id;
  await makeRun('a');
  await makeRun('b');
  await makeRun('linked', { meetingUrl: 'https://meet.google.com/old-link' });
  await makeRun('inPerson', { format: 'in_person', location: 'مقر' });
  await makeRun('inactive', { active: false });
  await makeRun('ended', { startDate: new Date(Date.now() - 200 * DAY), endDate: new Date(Date.now() - DAY) });
  await prisma.instructorAssignment.create({ data: { instructorId, courseRunId: ids.a } });
});
afterAll(async () => {
  await prisma.program.deleteMany({ where: { id: programId } });
  await prisma.instructor.deleteMany({ where: { id: instructorId } });
  await clearGuard();
});
beforeEach(async () => {
  cookieJar.clear();
  cookieJar.set(ADMIN_COOKIE, adminToken());
  calendar.createClassSeriesMeet.mockReset();
  calendar.cancelCalendarEvent.mockClear();
  await clearGuard();
});

const allMine = () => Object.values(ids);

describe('weekly class series body', () => {
  it('repeats weekly until the last class, with one Meet link and private guests', () => {
    const first = new Date('2027-01-05T14:00:00Z');
    const last = new Date('2027-06-01T14:00:00Z');
    const body = classSeriesEventBody({ summary: 's', firstStart: first, lastStart: last, durationMin: 45, attendeeEmails: ['t@x.sa'], requestId: 'r1' });
    expect(rruleUtc(last)).toBe('20270601T140000Z');
    expect(body.recurrence).toEqual(['RRULE:FREQ=WEEKLY;UNTIL=20270601T140000Z']);
    expect(body.start).toEqual({ dateTime: '2027-01-05T14:00:00.000Z', timeZone: 'Asia/Riyadh' });
    expect(body.end).toEqual({ dateTime: '2027-01-05T14:45:00.000Z', timeZone: 'Asia/Riyadh' });
    expect(body.conferenceData).toEqual({ createRequest: { requestId: 'r1' } });
    expect(body.guestsCanSeeOtherGuests).toBe(false);
    expect(body.attendees).toEqual([{ email: 't@x.sa' }]);
    expect(classSeriesEventBody({ summary: 's', firstStart: first, lastStart: last, durationMin: 45, attendeeEmails: [], requestId: 'r2' })).not.toHaveProperty('attendees');
  });
});

describe('POST /svc/admin/runs/meet-links', () => {
  it('requires admin', async () => {
    cookieJar.clear();
    expect((await meetPOST(req({ runIds: allMine() }))).status).toBe(401);
  });

  it('links only active online groups without a link, and invites the instructor', async () => {
    calendar.createClassSeriesMeet.mockImplementation(async (o: { requestId: string }) => ({ eventId: `ev-${o.requestId}`, meetUrl: `https://meet.google.com/${o.requestId}`, htmlLink: null }));
    const res = await meetPOST(req({ runIds: allMine() }));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toMatchObject({ created: 2, failed: [], skipped: 0, linked: 3 });
    expect(calendar.createClassSeriesMeet).toHaveBeenCalledTimes(2);
    const forA = calendar.createClassSeriesMeet.mock.calls.map((c) => c[0]).find((o) => o.requestId.includes(`run-${ids.a}-`));
    const sessions = await prisma.classSession.findMany({ where: { courseRunId: ids.a }, orderBy: { date: 'asc' } });
    expect(forA).toMatchObject({ summary: 'FunAdemy — Meet Prog · الثلاثاء 17:00', // English e² names (owner decision)
      attendeeEmails: [`${RUN}@example.test`], durationMin: 60 });
    expect(forA.firstStart.toISOString()).toBe(sessions[0].date.toISOString());
    expect(forA.lastStart.toISOString()).toBe(sessions[sessions.length - 1].date.toISOString());
    for (const name of ['a', 'b']) {
      expect((await prisma.courseRun.findUniqueOrThrow({ where: { id: ids[name] } })).meetingUrl).toMatch(/^https:\/\/meet\.google\.com\/funademy-run-/);
    }
    expect((await prisma.courseRun.findUniqueOrThrow({ where: { id: ids.linked } })).meetingUrl).toBe('https://meet.google.com/old-link');
    for (const name of ['inPerson', 'inactive', 'ended']) {
      expect((await prisma.courseRun.findUniqueOrThrow({ where: { id: ids[name] } })).meetingUrl).toBeNull();
    }
  });

  it('stops a double tap and changes nothing on a second run', async () => {
    calendar.createClassSeriesMeet.mockResolvedValue({ eventId: 'e', meetUrl: 'https://meet.google.com/x', htmlLink: null });
    expect((await meetPOST(req({ runIds: allMine() }))).status).toBe(200);
    expect((await meetPOST(req({ runIds: allMine() }))).status).toBe(429);
    expect(calendar.createClassSeriesMeet).not.toHaveBeenCalled();
  });

  it('reports a failing group and still links the others', async () => {
    const c = await makeRun('c');
    const d = await makeRun('d');
    calendar.createClassSeriesMeet.mockImplementation(async (o: { requestId: string }) => {
      if (o.requestId.includes(`run-${c.id}-`)) throw new Error('Google Calendar series creation failed (403)');
      return { eventId: 'ok', meetUrl: 'https://meet.google.com/ok-d', htmlLink: null };
    });
    const body = await (await meetPOST(req({ runIds: [c.id, d.id] }))).json();
    expect(body.created).toBe(1);
    expect(body.failed).toEqual([{ runId: c.id, error: 'Google Calendar series creation failed (403)' }]);
    expect((await prisma.courseRun.findUniqueOrThrow({ where: { id: d.id } })).meetingUrl).toBe('https://meet.google.com/ok-d');
  });

  it('never overwrites a link saved meanwhile, and cancels the extra series', async () => {
    const e = await makeRun('e');
    calendar.createClassSeriesMeet.mockImplementation(async () => {
      await prisma.courseRun.update({ where: { id: e.id }, data: { meetingUrl: 'https://meet.google.com/first' } });
      return { eventId: 'extra-series', meetUrl: 'https://meet.google.com/second', htmlLink: null };
    });
    const body = await (await meetPOST(req({ runIds: [e.id] }))).json();
    expect(body).toMatchObject({ created: 0, skipped: 1 });
    expect(calendar.cancelCalendarEvent).toHaveBeenCalledWith('extra-series');
    expect((await prisma.courseRun.findUniqueOrThrow({ where: { id: e.id } })).meetingUrl).toBe('https://meet.google.com/first');
  });

  it('cancels a series that came back without a Meet link', async () => {
    const f = await makeRun('f');
    calendar.createClassSeriesMeet.mockResolvedValue({ eventId: 'no-meet', meetUrl: null, htmlLink: null });
    const body = await (await meetPOST(req({ runIds: [f.id] }))).json();
    expect(body.failed).toEqual([{ runId: f.id, error: 'no_meet_link' }]);
    expect(calendar.cancelCalendarEvent).toHaveBeenCalledWith('no-meet');
  });
});
