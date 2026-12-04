/**
 * Admin one-tap trial times: POST /svc/admin/slots/batch creates online
 * free-trial times for many programmes at once (owner choice, Dec 2026:
 * Sun/Tue/Thu at 17:00 and 19:00, matching the January groups), is
 * idempotent for retries, and can switch off the old in-person trial times.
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
vi.mock('@/lib/revalidate-programs', () => ({ revalidatePrograms: vi.fn() }));

import { NextRequest } from 'next/server';
import { prisma } from '@/lib/db';
import { ADMIN_COOKIE, adminToken } from '@/lib/auth';
import { POST as batchPOST } from '@/app/(ar)/svc/admin/slots/batch/route';

const RUN = `slotbatch-${Date.now()}-${Math.floor(Math.random() * 1e6)}`;
const DAY = 86_400_000;
const programIds: number[] = [];
let preActiveInPerson: number[] = [];
let preOnlineSlotIds = new Set<number>();
const req = (body: unknown) =>
  new NextRequest('http://test.local/svc/admin/slots/batch', {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body),
  });
const base = { weekdays: [0, 2, 4], times: ['17:00', '19:00'] };
const run = (programId: number, weekday: number, time: string, extra: Record<string, unknown> = {}) =>
  prisma.courseRun.create({
    data: {
      programId, startDate: new Date(Date.now() + 30 * DAY), endDate: new Date(Date.now() + 180 * DAY), weekday, time,
      format: 'online', capacity: 8, seatsLeft: 8, monthlyPriceSar: 1380, kitFeeSar: 570, ...extra,
    },
  });

beforeAll(async () => {
  preActiveInPerson = (await prisma.scheduleSlot.findMany({ where: { format: 'in_person', active: true }, select: { id: true } })).map((s) => s.id);
  preOnlineSlotIds = new Set((await prisma.scheduleSlot.findMany({ where: { format: 'online' }, select: { id: true } })).map((s) => s.id));
  for (const suffix of ['a', 'b']) {
    const p = await prisma.program.create({
      data: {
        slug: `${RUN}-${suffix}`, kitCode: 'KIT', nameEn: `Trial ${suffix}`, nameAr: `تجربة ${suffix}`, ageMin: 4, ageMax: 14,
        format: 'online', color: '#7C3AED', level: 1, taglineEn: 't', taglineAr: 'ت', descEn: 'd', descAr: 'د',
        buildsEn: [], buildsAr: [], termsEn: [], termsAr: [],
      },
    });
    programIds.push(p.id);
  }
});

afterAll(async () => {
  // Leave the shared test DB as we found it.
  await prisma.scheduleSlot.updateMany({ where: { id: { in: preActiveInPerson } }, data: { active: true } });
  await prisma.scheduleSlot.deleteMany({ where: { format: 'online', id: { notIn: [...preOnlineSlotIds] }, programId: { notIn: programIds } } });
  await prisma.program.deleteMany({ where: { id: { in: programIds } } });
});

beforeEach(() => {
  cookieJar.clear();
  cookieJar.set(ADMIN_COOKIE, adminToken());
});

describe('POST /svc/admin/slots/batch', () => {
  it('requires admin', async () => {
    cookieJar.clear();
    expect((await batchPOST(req(base))).status).toBe(401);
  });

  it('rejects invalid input', async () => {
    for (const body of [
      { ...base, weekdays: [] },
      { ...base, weekdays: [9] },
      { ...base, times: ['5pm'] },
      { ...base, capacity: 0 },
      { ...base, mode: 'everything' },
    ]) expect((await batchPOST(req(body))).status).toBe(400);
  });

  it('asks for groups first when no online group meets at those times', async () => {
    const res = await batchPOST(req({ ...base, weekdays: [5], times: ['06:15'] }));
    expect(res.status).toBe(409);
    expect((await res.json()).error).toBe('no_groups');
  });

  it('creates online trial times exactly where each programme’s online groups meet', async () => {
    const [a, b] = programIds;
    await run(a, 0, '17:00');
    await run(a, 4, '19:00');
    await run(b, 2, '19:00');
    await run(b, 1, '17:00'); // Monday: not a chosen day
    await run(b, 4, '17:00', { active: false }); // switched-off group
    await run(a, 2, '17:00', { endDate: new Date(Date.now() - DAY), startDate: new Date(Date.now() - 100 * DAY) }); // ended
    const inPerson = await prisma.scheduleSlot.create({
      data: { programId: a, weekday: 3, time: '16:00', format: 'in_person', capacity: 12, seatsLeft: 12, location: 'الرياض' },
    });

    const res = await batchPOST(req({ ...base, capacity: 4, retireInPerson: true }));
    expect(res.status).toBe(201);
    const body = await res.json();
    // The shared test DB may hold other files' online groups; they get trial times too.
    expect(body.mode).toBe('groups');
    expect(body.created).toBeGreaterThanOrEqual(3);
    expect(body.retiredInPerson).toBeGreaterThanOrEqual(1);

    const slots = await prisma.scheduleSlot.findMany({ where: { programId: { in: programIds }, format: 'online' }, orderBy: [{ weekday: 'asc' }, { time: 'asc' }] });
    expect(slots.map((s) => [s.programId, s.weekday, s.time, s.capacity, s.seatsLeft, s.active, s.location])).toEqual([
      [a, 0, '17:00', 4, 4, true, null],
      [b, 2, '19:00', 4, 4, true, null],
      [a, 4, '19:00', 4, 4, true, null],
    ]);
    expect((await prisma.scheduleSlot.findUniqueOrThrow({ where: { id: inPerson.id } })).active).toBe(false);
  });

  it('is safe to tap twice and switches a stopped trial time back on', async () => {
    const stopped = await prisma.scheduleSlot.findFirstOrThrow({ where: { programId: programIds[0], weekday: 0, time: '17:00', format: 'online' } });
    await prisma.scheduleSlot.update({ where: { id: stopped.id }, data: { active: false } });
    const res = await batchPOST(req(base));
    expect(res.status).toBe(200);
    const again = await res.json();
    expect(again).toMatchObject({ created: 0, reactivated: 1, retiredInPerson: 0 });
    expect(again.skipped).toBeGreaterThanOrEqual(2);
    expect(await prisma.scheduleSlot.count({ where: { programId: { in: programIds }, format: 'online' } })).toBe(3);
    expect((await prisma.scheduleSlot.findUniqueOrThrow({ where: { id: stopped.id } })).active).toBe(true);
  });

  it('can create every programme at every chosen time', async () => {
    const res = await batchPOST(req({ mode: 'all', weekdays: [6], times: ['11:00'], capacity: 6 }));
    expect(res.status).toBe(201);
    for (const programId of programIds) {
      const s = await prisma.scheduleSlot.findFirstOrThrow({ where: { programId, weekday: 6, time: '11:00', format: 'online' } });
      expect(s).toMatchObject({ capacity: 6, active: true });
    }
  });
});
