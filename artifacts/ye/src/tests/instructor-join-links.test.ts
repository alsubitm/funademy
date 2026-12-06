/**
 * Instructor panel, online classes (panels batch 1):
 * - the dashboard API returns each group's Google Meet link, a per-class
 *   join link (session override first), and day/time for group names;
 * - «حصتك القادمة» shows today's class with one Join button and opens
 *   attendance on that class.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
const jar = new Map<string, string>();
vi.mock('next/headers', () => ({
  cookies: async () => ({ get: (name: string) => jar.has(name) ? { value: jar.get(name) } : undefined }),
}));
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { prisma } from '@/lib/db';
import { ADMIN_COOKIE, adminToken } from '@/lib/auth';
import { hashInstructorPassword, instructorToken, INSTRUCTOR_COOKIE } from '@/lib/instructor-auth';
import { GET as dashboard } from '@/app/(ar)/svc/instructor/dashboard/route';
import { GET as adminInstructors } from '@/app/(ar)/svc/admin/instructors/route';
import { NextClassCard } from '@/components/instructor/InstructorViews';
import { nextClass, startsIn, relativeDay } from '@/components/instructor/next-class';
import { attendanceOptionOrder } from '@/components/instructor/AttendanceEditor';
import { t } from '@/components/instructor/strings';
import type { Dashboard } from '@/components/instructor/types';

const prefix = `join-links-${Date.now()}-${Math.floor(Math.random() * 1e6)}`;
const GROUP_LINK = 'https://meet.google.com/grp-link-abc';
const OVERRIDE = 'https://meet.google.com/one-off-xyz';
const HOUR = 3600_000;
let programId: number, onlineRunId: number, noLinkRunId: number, inPersonRunId: number, instructorId: number;
let todaySessionId: number, overrideSessionId: number;

beforeAll(async () => {
  vi.stubEnv('SESSION_SECRET', 'isolated-join-links-test-key');
  const program = await prisma.program.create({ data: {
    slug: prefix, kitCode: 'TEST', nameEn: 'Bricks Challenge', nameAr: 'تحدي المكعبات',
    ageMin: 6, ageMax: 10, format: 'online', color: '#6B3FD1', level: 1,
    taglineEn: '', taglineAr: '', descEn: '', descAr: '', buildsEn: [], buildsAr: [], termsEn: [], termsAr: [],
  } });
  programId = program.id;
  const now = Date.now();
  const online = await prisma.courseRun.create({ data: {
    programId, titleAr: 'دفعة يناير ٢٠٢٧', startDate: new Date(now - 30 * 24 * HOUR), endDate: new Date(now + 90 * 24 * HOUR),
    weekday: 2, time: '17:00', format: 'online', meetingUrl: GROUP_LINK, capacity: 8, seatsLeft: 8,
    sessions: { create: [
      { date: new Date(now - 7 * 24 * HOUR) },
      { date: new Date(now + 2 * HOUR) },
      { date: new Date(now + 7 * 24 * HOUR), meetingUrl: OVERRIDE },
    ] },
  }, include: { sessions: { orderBy: { date: 'asc' } } } });
  onlineRunId = online.id;
  todaySessionId = online.sessions[1].id;
  overrideSessionId = online.sessions[2].id;
  noLinkRunId = (await prisma.courseRun.create({ data: {
    programId, titleAr: 'دفعة يناير ٢٠٢٧', startDate: new Date(now), endDate: new Date(now + 90 * 24 * HOUR),
    weekday: 0, time: '19:00', format: 'online', capacity: 8, seatsLeft: 8,
    sessions: { create: [{ date: new Date(now + 3 * 24 * HOUR) }] },
  } })).id;
  inPersonRunId = (await prisma.courseRun.create({ data: {
    programId, startDate: new Date(now), endDate: new Date(now + 90 * 24 * HOUR),
    weekday: 4, time: '17:00', format: 'in_person', location: 'Example venue', meetingUrl: 'https://meet.google.com/must-not-leak',
    sessions: { create: [{ date: new Date(now + 4 * 24 * HOUR), meetingUrl: 'https://meet.google.com/must-not-leak-2' }] },
  } })).id;
  instructorId = (await prisma.instructor.create({ data: {
    name: 'Join links instructor', email: `${prefix}@example.invalid`, passwordHash: await hashInstructorPassword('Join-links-test-12345'),
    assignments: { create: [{ courseRunId: onlineRunId }, { courseRunId: noLinkRunId }, { courseRunId: inPersonRunId }] },
  } })).id;
});

afterAll(async () => {
  await prisma.instructor.deleteMany({ where: { email: { startsWith: prefix } } });
  if (programId) await prisma.program.delete({ where: { id: programId } });
  jar.clear();
  vi.unstubAllEnvs();
});

async function loadDashboard(): Promise<Dashboard> {
  jar.clear();
  jar.set(INSTRUCTOR_COOKIE, instructorToken(instructorId, 1));
  const res = await dashboard();
  expect(res.status).toBe(200);
  return res.json();
}

describe('instructor dashboard API — class links', () => {
  it('returns the group Meet link, per-class join links and day/time', async () => {
    const data = await loadDashboard();
    const online = data.runs.find((r) => r.id === onlineRunId)!;
    expect(online).toMatchObject({ meetingUrl: GROUP_LINK, format: 'online', weekday: 2, time: '17:00', program: 'Bricks Challenge', titleAr: 'دفعة يناير ٢٠٢٧' });
    const join = Object.fromEntries(online.sessions.map((s) => [s.id, s.joinUrl]));
    expect(join[todaySessionId]).toBe(GROUP_LINK);
    expect(join[overrideSessionId]).toBe(OVERRIDE);
  });

  it('returns no link for online groups without one, and never for in-person groups', async () => {
    const data = await loadDashboard();
    const noLink = data.runs.find((r) => r.id === noLinkRunId)!;
    expect(noLink.meetingUrl).toBeNull();
    expect(noLink.sessions.every((s) => s.joinUrl === null)).toBe(true);
    const inPerson = data.runs.find((r) => r.id === inPersonRunId)!;
    expect(inPerson.meetingUrl).toBeNull();
    expect(inPerson.sessions.every((s) => s.joinUrl === null)).toBe(true);
    expect(JSON.stringify(inPerson)).not.toContain('must-not-leak');
  });

  it('orders groups by weekday and time', async () => {
    const ids = (await loadDashboard()).runs.map((r) => r.id);
    expect(ids).toEqual([noLinkRunId, onlineRunId, inPersonRunId]); // Sun 19:00, Tue 17:00, Thu 17:00
  });

  it('admin assignment list names groups by programme + day + time', async () => {
    jar.clear();
    jar.set(ADMIN_COOKIE, adminToken());
    const data = await (await adminInstructors()).json();
    const mine = data.runs.filter((r: { id: number }) => [onlineRunId, noLinkRunId, inPersonRunId].includes(r.id));
    expect(mine.map((r: { label: string }) => r.label)).toEqual([
      'Bricks Challenge · الأحد 19:00', 'Bricks Challenge · الثلاثاء 17:00', 'Bricks Challenge · الخميس 17:00',
    ]);
    expect(mine[0]).toMatchObject({ weekday: 0, time: '19:00', format: 'online', active: true });
  });
});

describe('«حصتك القادمة» card', () => {
  it('picks today\'s class and shows one Join button plus attendance', async () => {
    const data = await loadDashboard();
    const now = Date.now();
    expect(nextClass(data.runs, now)?.session.id).toBe(todaySessionId);
    const go = vi.fn();
    const html = renderToStaticMarkup(createElement(NextClassCard, { data, lang: 'ar', s: t('ar'), go, now }));
    expect(html).toContain('حصتك القادمة');
    expect(html).toContain('<bdi>Bricks Challenge</bdi> · الثلاثاء 17:00');
    const joins = [...html.matchAll(/<a\b[^>]*data-testid="link-next-class-join"[^>]*>/g)];
    expect(joins).toHaveLength(1);
    expect(joins[0][0]).toContain(`href="${GROUP_LINK}"`);
    expect(joins[0][0]).toContain('target="_blank"');
    expect(html).toContain('ادخل الحصة (Google Meet)');
    expect(html).toContain('سجّل الحضور');
    expect(html).toContain('أونلاين عبر Google Meet');
    expect(html).not.toContain('المكان');
  });

  it('says the link is missing instead of showing a dead button', async () => {
    const data = await loadDashboard();
    const only = { ...data, runs: data.runs.filter((r) => r.id === noLinkRunId) };
    const html = renderToStaticMarkup(createElement(NextClassCard, { data: only, lang: 'ar', s: t('ar'), go: vi.fn(), now: Date.now() }));
    expect(html).not.toContain('link-next-class-join');
    expect(html).toContain('لم يُضف رابط Google Meet لهذه المجموعة بعد');
  });

  it('keeps a class that started up to two hours ago, then moves on', () => {
    const run = { id: 1, active: true, sessions: [
      { id: 1, date: new Date(1_000 * HOUR).toISOString(), status: 'scheduled' },
      { id: 2, date: new Date(1_100 * HOUR).toISOString(), status: 'scheduled' },
      { id: 3, date: new Date(1_050 * HOUR).toISOString(), status: 'cancelled' },
    ] } as unknown as Dashboard['runs'][number];
    expect(nextClass([run], 1_001 * HOUR)?.session.id).toBe(1);
    expect(nextClass([run], 1_003 * HOUR)?.session.id).toBe(2);
    expect(nextClass([{ ...run, active: false }], 1_001 * HOUR)).toBeNull();
    expect(startsIn(new Date(1_000 * HOUR).toISOString(), 'ar', 1_000 * HOUR - 130 * 60_000)).toBe('تبدأ بعد 2 س و10 د');
    expect(startsIn(new Date(1_000 * HOUR).toISOString(), 'en', 1_000 * HOUR - 45 * 60_000)).toBe('Starts in 45 min');
    expect(startsIn(new Date(1_000 * HOUR).toISOString(), 'ar', 1_000 * HOUR + 60_000)).toBe('بدأت الحصة — ادخل الآن');
    expect(startsIn(new Date(1_000 * HOUR).toISOString(), 'ar', 1_000 * HOUR - 30 * HOUR)).toBeNull();
    expect(relativeDay(new Date(Date.now() + 60_000).toISOString())).not.toBe('tomorrow');
  });

  it('lists the most recent classes first in the attendance picker', () => {
    const now = 10_000 * HOUR;
    const sessions = [-14, -7, 0, 7].map((d, i) => ({ id: i + 1, date: new Date(now + d * 24 * HOUR).toISOString() }));
    expect(attendanceOptionOrder(sessions, now).map((s) => s.id)).toEqual([3, 2, 1, 4]);
  });
});
