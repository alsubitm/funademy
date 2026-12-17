/**
 * Owner, 17 Dec 2026: "a user can book more than one class on the same time".
 * One child can never be in two groups that meet at the same day and time
 * (overlapping lessons and overlapping terms). Siblings may share a time.
 */
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

const cookieJar = new Map<string, string>();
vi.mock('next/headers', () => ({
  cookies: async () => ({
    get: (name: string) => (cookieJar.has(name) ? { name, value: cookieJar.get(name)! } : undefined),
    set: (name: string, value: string) => { cookieJar.set(name, value); },
    delete: (name: string) => { cookieJar.delete(name); },
  }),
}));

import { NextRequest } from 'next/server';
import { prisma } from '@/lib/db';
import { FAMILY_COOKIE, familyToken } from '@/lib/family-auth';
import { CART_COOKIE, encodeCart } from '@/lib/cart';
import { classTimesOverlap } from '@/lib/class-time';
import { POST as cartPOST } from '@/app/(ar)/svc/enroll/cart/route';
import { POST as checkoutPOST } from '@/app/(ar)/svc/enroll/checkout/route';

const RUN = `ct-${Date.now()}-${Math.floor(Math.random() * 1e6)}`;
const DAY = 86_400_000;
const jsonReq = (url: string, body?: unknown) =>
  new NextRequest(`http://test.local${url}`, {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body ?? {}),
  });

let programIds: number[] = [];
let familyId: number;
let kidA: number;
let kidB: number;
const runs: Record<string, number> = {};
const start = new Date(Date.UTC(new Date().getUTCFullYear() + 1, 0, 3));
const end = new Date(start.getTime() + 150 * DAY);

async function program(slug: string) {
  const p = await prisma.program.create({
    data: {
      slug, kitCode: 'KIT', nameEn: `CT ${slug}`, nameAr: 'اختبار', ageMin: 4, ageMax: 14, format: 'in_person',
      color: '#7C3AED', level: 1, taglineEn: 't', taglineAr: 'ت', descEn: 'd', descAr: 'د',
      buildsEn: [], buildsAr: [], termsEn: [], termsAr: [],
    },
  });
  programIds.push(p.id);
  return p.id;
}
async function run(programId: number, weekday: number, time: string, from = start, to = end) {
  return (await prisma.courseRun.create({
    data: { programId, startDate: from, endDate: to, weekday, time, format: 'in_person', location: 'Synthetic Test Centre', capacity: 8, seatsLeft: 8, monthlyPriceSar: 1380 },
  })).id;
}

beforeAll(async () => {
  const p1 = await program(`ct-a-${RUN}`);
  const p2 = await program(`ct-b-${RUN}`);
  runs.first = await run(p1, 0, '17:00');
  runs.sameTime = await run(p2, 0, '17:00');
  runs.overlapping = await run(p2, 0, '17:30');
  runs.later = await run(p2, 0, '19:00');
  runs.otherDay = await run(p2, 2, '17:00');
  runs.nextTerm = await run(p2, 0, '17:00', new Date(end.getTime() + 30 * DAY), new Date(end.getTime() + 180 * DAY));
  const f = await prisma.family.create({
    data: {
      phone: `+9665${String(Math.floor(10_000_000 + Math.random() * 89_999_999))}`, parentName: `CT ${RUN}`,
      students: { create: [{ firstName: 'A', birthYear: new Date().getFullYear() - 8 }, { firstName: 'B', birthYear: new Date().getFullYear() - 9 }] },
    },
    include: { students: true },
  });
  familyId = f.id;
  [kidA, kidB] = f.students.map((s) => s.id);
  // Kid A already studies in the first group (Sunday 17:00).
  await prisma.enrollment.create({ data: { studentId: kidA, courseRunId: runs.first, status: 'active', monthlyPriceSar: 1380 } });
});

afterAll(async () => {
  await prisma.payment.deleteMany({ where: { familyId } });
  await prisma.program.deleteMany({ where: { id: { in: programIds } } });
  await prisma.family.deleteMany({ where: { id: familyId } });
});

afterEach(() => {
  cookieJar.clear();
});

describe('one child, one class at a time', () => {
  it('detects overlapping class times by weekday, lesson length and term', () => {
    const base = { id: 1, weekday: 0, time: '17:00', startDate: start, endDate: end, program: { slug: 'x' } };
    expect(classTimesOverlap(base, { ...base, id: 2 })).toBe(true);
    expect(classTimesOverlap(base, { ...base, id: 2, time: '17:30' })).toBe(true);
    expect(classTimesOverlap(base, { ...base, id: 2, time: '19:00' })).toBe(false);
    expect(classTimesOverlap(base, { ...base, id: 2, weekday: 2 })).toBe(false);
    expect(classTimesOverlap(base, { ...base, id: 2, startDate: new Date(end.getTime() + DAY), endDate: new Date(end.getTime() + 90 * DAY) })).toBe(false);
    // A 90-minute lesson (robotoys) at 17:00 still runs at 18:15.
    expect(classTimesOverlap({ ...base, program: { slug: 'robotoys' } }, { ...base, id: 2, time: '18:15' })).toBe(true);
  });

  it.each(['sameTime', 'overlapping'])('refuses to add the same child to a second class at the same time (%s)', async (key) => {
    cookieJar.set(FAMILY_COOKIE, familyToken(familyId));
    const res = await cartPOST(jsonReq('/svc/enroll/cart', { studentId: kidA, courseRunId: runs[key] }));
    expect(res.status).toBe(409);
    expect((await res.json()).error).toBe('time_conflict');
  });

  it.each(['later', 'otherDay', 'nextTerm'])('allows a class at another time, day or term (%s)', async (key) => {
    cookieJar.set(FAMILY_COOKIE, familyToken(familyId));
    const res = await cartPOST(jsonReq('/svc/enroll/cart', { studentId: kidA, courseRunId: runs[key] }));
    expect(res.status).toBe(201);
  });

  it('lets a brother or sister join a class at the same time', async () => {
    cookieJar.set(FAMILY_COOKIE, familyToken(familyId));
    const res = await cartPOST(jsonReq('/svc/enroll/cart', { studentId: kidB, courseRunId: runs.sameTime }));
    expect(res.status).toBe(201);
  });

  it('re-checks at checkout and takes no seat when the child is busy at that time', async () => {
    cookieJar.set(FAMILY_COOKIE, familyToken(familyId));
    cookieJar.set(CART_COOKIE, encodeCart(familyId, [{ studentId: kidA, courseRunId: runs.sameTime }]));
    const res = await checkoutPOST(jsonReq('/svc/enroll/checkout', { provider: 'moyasar_mada' }));
    expect(res.status).toBe(409);
    expect(await res.json()).toMatchObject({ error: 'time_conflict', studentId: kidA });
    expect((await prisma.courseRun.findUniqueOrThrow({ where: { id: runs.sameTime } })).seatsLeft).toBe(8);
    expect(await prisma.enrollment.count({ where: { studentId: kidA, courseRunId: runs.sameTime } })).toBe(0);
  });

  it('ignores a cancelled enrollment', async () => {
    const enrollment = await prisma.enrollment.findFirstOrThrow({ where: { studentId: kidA, courseRunId: runs.first } });
    await prisma.enrollment.update({ where: { id: enrollment.id }, data: { status: 'cancelled' } });
    try {
      cookieJar.set(FAMILY_COOKIE, familyToken(familyId));
      const res = await cartPOST(jsonReq('/svc/enroll/cart', { studentId: kidA, courseRunId: runs.sameTime }));
      expect(res.status).toBe(201);
    } finally {
      await prisma.enrollment.update({ where: { id: enrollment.id }, data: { status: 'active' } });
    }
  });
});
