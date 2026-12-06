/**
 * Renewals before the first 3 February renewals (panels batch 2, owner
 * decisions of 6 Dec 2026):
 * - the pay button / renew route open 7 days before paidThrough, during grace
 *   and while paused (same helper on both sides);
 * - 7 grace days after paidThrough, then an automatic pause; the seat is kept
 *   7 more days and then released exactly once;
 * - paying a paused enrollment reactivates it in the same group, re-taking the
 *   seat if it was released, or is refused / flagged when the group is full;
 * - reminder SMS 7, 3 and 0 days before, once per enrollment and period, even
 *   with concurrent passes (fetch mocked — no real SMS).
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
const verifyPayment = vi.hoisted(() => vi.fn());
vi.mock('@/lib/payments', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/payments')>()),
  verifyPayment,
}));

import { NextRequest } from 'next/server';
import { prisma } from '@/lib/db';
import { FAMILY_COOKIE, familyToken } from '@/lib/family-auth';
import {
  addOneMonth, canPayRenewalNow, graceEndsAt, payWindowOpensAt, renewalPeriodStart, renewalPhase, seatReleaseAt,
} from '@/lib/billing';
import { pauseLapsedEnrollments, releaseHeldSeats, runEnrollmentLapse } from '@/lib/enrollment-lapse';
import { isSeatReleased } from '@/lib/enrollment-seat';
import { daysUntilDue, reminderKey, reminderStage, sendRenewalReminders, withinSendingHours } from '@/lib/renewal-reminders';
import { finalizePayment } from '@/lib/pay-core';
import { POST as renewPOST } from '@/app/(ar)/svc/account/renew/route';

const TAG = `lapse-${Date.now()}-${Math.floor(Math.random() * 1e6)}`;
const DAY = 86_400_000;
const PRICE = 1380;
const jsonReq = (url: string, body: unknown) =>
  new NextRequest(`http://test.local${url}`, {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body),
  });
const asFamily = (id: number) => cookieJar.set(FAMILY_COOKIE, familyToken(id));
const freshPhone = () => `+9665${String(Math.floor(10_000_000 + Math.random() * 89_999_999))}`;

let programId: number;
const familyIds: number[] = [];

async function makeRun(opts: { capacity?: number; seatsLeft?: number; endInDays?: number } = {}) {
  return prisma.courseRun.create({
    data: {
      programId, startDate: new Date(Date.now() - 60 * DAY), endDate: new Date(Date.now() + (opts.endInDays ?? 120) * DAY),
      weekday: 0, time: '17:00', format: 'online', capacity: opts.capacity ?? 8, seatsLeft: opts.seatsLeft ?? 7,
      monthlyPriceSar: PRICE, kitFeeSar: 570,
    },
  });
}

async function makeChild(name = 'Child') {
  const family = await prisma.family.create({
    data: { phone: freshPhone(), parentName: `Parent ${TAG}`, students: { create: [{ firstName: name, birthYear: 2018 }] } },
    include: { students: true },
  });
  familyIds.push(family.id);
  return { familyId: family.id, phone: family.phone, studentId: family.students[0].id };
}

async function enroll(runId: number, paidThrough: Date, status: 'active' | 'paused' = 'active', discountPct = 0) {
  const child = await makeChild();
  const enrollment = await prisma.enrollment.create({
    data: { studentId: child.studentId, courseRunId: runId, status, monthlyPriceSar: PRICE, discountPct, startedAt: new Date(Date.now() - 50 * DAY), paidThrough },
  });
  return { ...child, enrollmentId: enrollment.id };
}

const seats = async (runId: number) => (await prisma.courseRun.findUniqueOrThrow({ where: { id: runId } })).seatsLeft;
const status = async (id: number) => (await prisma.enrollment.findUniqueOrThrow({ where: { id } })).status;

beforeAll(async () => {
  programId = (await prisma.program.create({
    data: {
      slug: TAG, kitCode: 'KIT-T', nameEn: 'Lapse Programme', nameAr: 'برنامج', ageMin: 4, ageMax: 14, format: 'online',
      color: '#123456', level: 1, taglineEn: 't', taglineAr: 'ت', descEn: 'd', descAr: 'د',
      buildsEn: [], buildsAr: [], termsEn: [], termsAr: [],
    },
  })).id;
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  verifyPayment.mockReset();
  cookieJar.clear();
});

afterAll(async () => {
  const enrollments = await prisma.enrollment.findMany({ where: { student: { familyId: { in: familyIds } } }, select: { id: true } });
  await prisma.adminAlert.deleteMany({
    where: { OR: enrollments.flatMap((e) => [{ key: `seat-released:enrollment:${e.id}` }, { key: { startsWith: `renewal-sms:${e.id}:` } }]) },
  });
  await prisma.payment.deleteMany({ where: { familyId: { in: familyIds } } });
  await prisma.family.deleteMany({ where: { id: { in: familyIds } } });
  await prisma.program.deleteMany({ where: { id: programId } });
});

describe('pay window, grace and pause timing (pure helpers)', () => {
  const pt = new Date('2027-02-03T00:00:00Z');

  it('opens the pay button 7 days before paidThrough, during grace and while paused', () => {
    expect(payWindowOpensAt(pt)).toEqual(new Date('2027-01-27T00:00:00Z'));
    expect(canPayRenewalNow(pt, 'active', new Date('2027-01-26T23:59:00Z'))).toBe(false);
    expect(canPayRenewalNow(pt, 'active', new Date('2027-01-27T00:00:00Z'))).toBe(true);
    expect(canPayRenewalNow(pt, 'active', new Date('2027-02-05T00:00:00Z'))).toBe(true); // grace
    expect(canPayRenewalNow(pt, 'paused', new Date('2027-01-01T00:00:00Z'))).toBe(true);
    expect(canPayRenewalNow(pt, 'pending', new Date('2027-02-01T00:00:00Z'))).toBe(false);
    expect(canPayRenewalNow(pt, 'cancelled', new Date('2027-02-01T00:00:00Z'))).toBe(false);
    expect(canPayRenewalNow(null, 'active')).toBe(true);
  });

  it('classifies the renewal phase: paid → due soon → grace (7 days) → paused', () => {
    expect(renewalPhase(pt, 'active', new Date('2027-01-20T00:00:00Z'))).toBe('paid');
    expect(renewalPhase(pt, 'active', new Date('2027-01-30T00:00:00Z'))).toBe('due_soon');
    expect(renewalPhase(pt, 'active', new Date('2027-02-03T00:00:00Z'))).toBe('grace');
    expect(renewalPhase(pt, 'active', new Date('2027-02-09T23:59:00Z'))).toBe('grace');
    expect(renewalPhase(pt, 'active', new Date('2027-02-10T00:00:00Z'))).toBe('paused');
    expect(renewalPhase(pt, 'paused', new Date('2027-01-01T00:00:00Z'))).toBe('paused');
    expect(renewalPhase(null, 'active')).toBe('none');
    expect(graceEndsAt(pt)).toEqual(new Date('2027-02-10T00:00:00Z'));
    expect(seatReleaseAt(pt)).toEqual(new Date('2027-02-17T00:00:00Z'));
  });

  it('starts the paid month at paidThrough when early or in grace; when paused it counts the 7 grace days only', () => {
    expect(renewalPeriodStart(pt, 'active', new Date('2027-01-30T00:00:00Z'))).toEqual(pt);
    expect(renewalPeriodStart(pt, 'active', new Date('2027-02-06T10:00:00Z'))).toEqual(pt);
    const late = new Date('2027-02-12T10:00:00Z');
    // Owner decision (6 Dec 2026): the new month includes the 7 grace days the
    // child attended (starts 7 days before payment), not the paused days.
    const graceCounted = new Date('2027-02-05T10:00:00Z');
    expect(renewalPeriodStart(pt, 'active', late)).toEqual(graceCounted); // grace over, pause job not run yet
    expect(renewalPeriodStart(pt, 'paused', late)).toEqual(graceCounted);
    expect(addOneMonth(renewalPeriodStart(pt, 'paused', late))).toEqual(addOneMonth(graceCounted));
    // Paying right as grace ends never starts before paidThrough.
    expect(renewalPeriodStart(pt, 'paused', new Date('2027-02-10T00:00:00Z'))).toEqual(pt);
    // Paused by staff while still paid: the next month still follows on.
    expect(renewalPeriodStart(pt, 'paused', new Date('2027-01-30T00:00:00Z'))).toEqual(pt);
  });
});

describe('automatic pause after 7 grace days, seat release 7 days later (once)', () => {
  it('pauses exactly at the end of grace and releases the seat once, 7 days after that', async () => {
    const run = await makeRun({ seatsLeft: 7 });
    const paidThrough = new Date(Date.now() - 2 * DAY);
    const { enrollmentId } = await enroll(run.id, paidThrough);

    await runEnrollmentLapse(new Date(graceEndsAt(paidThrough).getTime() - 60_000));
    expect(await status(enrollmentId)).toBe('active'); // still in grace

    const pausedAt = new Date(graceEndsAt(paidThrough).getTime() + 60_000);
    expect(await pauseLapsedEnrollments(pausedAt)).toBeGreaterThanOrEqual(1);
    expect(await status(enrollmentId)).toBe('paused');
    expect(await seats(run.id)).toBe(7); // seat kept

    await releaseHeldSeats(new Date(seatReleaseAt(paidThrough).getTime() - 60_000));
    expect(await isSeatReleased(prisma, enrollmentId)).toBe(false);
    expect(await seats(run.id)).toBe(7);

    const later = new Date(seatReleaseAt(paidThrough).getTime() + 60_000);
    await releaseHeldSeats(later);
    expect(await isSeatReleased(prisma, enrollmentId)).toBe(true);
    expect(await seats(run.id)).toBe(8);

    // Re-running (also concurrently) never releases twice.
    await Promise.all([releaseHeldSeats(later), releaseHeldSeats(later), runEnrollmentLapse(later)]);
    expect(await seats(run.id)).toBe(8);
    expect(await status(enrollmentId)).toBe('paused');
  });

  it('leaves groups that have ended alone, and never touches paid or cancelled enrollments', async () => {
    const ended = await makeRun({ endInDays: -1 });
    const lapsedEnded = await enroll(ended.id, new Date(Date.now() - 30 * DAY));
    const run = await makeRun();
    const paid = await enroll(run.id, new Date(Date.now() + 10 * DAY));
    const cancelled = await enroll(run.id, new Date(Date.now() - 30 * DAY));
    await prisma.enrollment.update({ where: { id: cancelled.enrollmentId }, data: { status: 'cancelled' } });
    await runEnrollmentLapse();
    expect(await status(lapsedEnded.enrollmentId)).toBe('active');
    expect(await status(paid.enrollmentId)).toBe('active');
    expect(await status(cancelled.enrollmentId)).toBe('cancelled');
  });
});

describe('paying a paused enrollment reactivates it', () => {
  it('during grace: continues from the old paidThrough (simulated renewal)', async () => {
    const run = await makeRun();
    const paidThrough = new Date(Date.now() - 3 * DAY);
    const { familyId, enrollmentId } = await enroll(run.id, paidThrough);
    asFamily(familyId);
    const res = await renewPOST(jsonReq('/svc/account/renew', { enrollmentId, provider: 'moyasar_mada' }));
    expect(res.status).toBe(200);
    const after = await prisma.enrollment.findUniqueOrThrow({ where: { id: enrollmentId } });
    expect(after.paidThrough).toEqual(addOneMonth(paidThrough));
    expect(after.status).toBe('active');
  });

  it('before the seat is released: same group, same seat, the new month counts the 7 grace days', async () => {
    const run = await makeRun({ seatsLeft: 7 });
    const { familyId, enrollmentId } = await enroll(run.id, new Date(Date.now() - 9 * DAY), 'paused');
    asFamily(familyId);
    const before = Date.now();
    const res = await renewPOST(jsonReq('/svc/account/renew', { enrollmentId, provider: 'moyasar_mada' }));
    expect(res.status).toBe(200);
    const after = await prisma.enrollment.findUniqueOrThrow({ where: { id: enrollmentId } });
    expect(after.status).toBe('active');
    expect(after.courseRunId).toBe(run.id);
    // The new month counts the 7 grace days the child attended (owner rule, 6 Dec 2026).
    expect(after.paidThrough!.getTime()).toBeGreaterThanOrEqual(addOneMonth(new Date(before - 7 * DAY)).getTime());
    expect(after.paidThrough!.getTime()).toBeLessThanOrEqual(addOneMonth(new Date(Date.now() - 7 * DAY)).getTime());
    expect(await seats(run.id)).toBe(7);
  });

  it('after the seat was released: re-takes a free seat', async () => {
    const run = await makeRun({ seatsLeft: 7 });
    const paidThrough = new Date(Date.now() - 20 * DAY);
    const { familyId, enrollmentId } = await enroll(run.id, paidThrough, 'paused');
    await releaseHeldSeats();
    expect(await seats(run.id)).toBe(8);
    asFamily(familyId);
    const res = await renewPOST(jsonReq('/svc/account/renew', { enrollmentId, provider: 'moyasar_mada' }));
    expect(res.status).toBe(200);
    expect(await status(enrollmentId)).toBe('active');
    expect(await seats(run.id)).toBe(7);
    expect(await isSeatReleased(prisma, enrollmentId)).toBe(false);
  });

  it('after the seat was released and the group filled up: refused before any charge', async () => {
    const run = await makeRun({ seatsLeft: 7 });
    const { familyId, enrollmentId } = await enroll(run.id, new Date(Date.now() - 20 * DAY), 'paused');
    await releaseHeldSeats();
    await prisma.courseRun.update({ where: { id: run.id }, data: { seatsLeft: 0 } }); // someone took the seat
    asFamily(familyId);
    const res = await renewPOST(jsonReq('/svc/account/renew', { enrollmentId, provider: 'moyasar_mada' }));
    expect(res.status).toBe(409);
    expect((await res.json()).error).toBe('no_seat');
    expect(await prisma.payment.count({ where: { familyId } })).toBe(0);
    expect(await status(enrollmentId)).toBe('paused');
  });

  it('a live payment that settles after the group filled up is flagged for staff, not applied', async () => {
    const run = await makeRun({ seatsLeft: 7 });
    const paidThrough = new Date(Date.now() - 20 * DAY);
    const { familyId, enrollmentId } = await enroll(run.id, paidThrough, 'paused');
    await releaseHeldSeats();
    await prisma.courseRun.update({ where: { id: run.id }, data: { seatsLeft: 0 } });
    const payment = await prisma.payment.create({
      data: {
        familyId, kind: 'renewal', provider: 'moyasar_mada', reference: `inv_${TAG}_full`, status: 'initiated',
        subtotalSar: PRICE, totalSar: PRICE, simulated: false,
        items: { create: [{ enrollmentId, studentName: 'Child', programAr: 'برنامج', programEn: 'Lapse Programme', periodStart: new Date(), periodEnd: addOneMonth(new Date()), baseSar: PRICE, totalSar: PRICE }] },
      },
    });
    verifyPayment.mockResolvedValue('paid');
    vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(await finalizePayment(payment.id)).toBe('review_required');
    const settled = await prisma.payment.findUniqueOrThrow({ where: { id: payment.id } });
    expect(settled.status).toBe('paid');
    expect(settled.enrollmentIssue).toBe('renewal_paid_no_seat');
    const enr = await prisma.enrollment.findUniqueOrThrow({ where: { id: enrollmentId } });
    expect(enr.status).toBe('paused');
    expect(enr.paidThrough).toEqual(paidThrough);
    expect(await seats(run.id)).toBe(0);
  });

  it('a live payment for a paused child (seat kept) reactivates it on settlement', async () => {
    const run = await makeRun({ seatsLeft: 7 });
    const { familyId, enrollmentId } = await enroll(run.id, new Date(Date.now() - 9 * DAY), 'paused');
    const payment = await prisma.payment.create({
      data: {
        familyId, kind: 'renewal', provider: 'moyasar_mada', reference: `inv_${TAG}_ok`, status: 'initiated',
        subtotalSar: PRICE, totalSar: PRICE, simulated: false,
        items: { create: [{ enrollmentId, studentName: 'Child', programAr: 'برنامج', programEn: 'Lapse Programme', periodStart: new Date(), periodEnd: addOneMonth(new Date()), baseSar: PRICE, totalSar: PRICE }] },
      },
      include: { items: true },
    });
    verifyPayment.mockResolvedValue('paid');
    expect(await finalizePayment(payment.id)).toBe('paid');
    const enr = await prisma.enrollment.findUniqueOrThrow({ where: { id: enrollmentId } });
    expect(enr.status).toBe('active');
    const item = await prisma.paymentItem.findUniqueOrThrow({ where: { id: payment.items[0].id } });
    expect(item.periodEnd).toEqual(enr.paidThrough);
    expect(await seats(run.id)).toBe(7);
  });
});

describe('pay window on the server (renew route)', () => {
  it('refuses a renewal more than 7 days before paidThrough, allows it inside the window', async () => {
    const run = await makeRun();
    const far = await enroll(run.id, new Date(Date.now() + 9 * DAY));
    asFamily(far.familyId);
    const early = await renewPOST(jsonReq('/svc/account/renew', { enrollmentId: far.enrollmentId, provider: 'moyasar_mada' }));
    expect(early.status).toBe(409);
    expect((await early.json()).error).toBe('too_early');
    expect(await prisma.payment.count({ where: { familyId: far.familyId } })).toBe(0);

    const near = await enroll(run.id, new Date(Date.now() + 6 * DAY));
    asFamily(near.familyId);
    const ok = await renewPOST(jsonReq('/svc/account/renew', { enrollmentId: near.enrollmentId, provider: 'moyasar_mada' }));
    expect(ok.status).toBe(200);
  });

  it('still refuses months after the group ends (canRenewBefore) before the window check', async () => {
    const run = await makeRun({ endInDays: 3 });
    const { familyId, enrollmentId } = await enroll(run.id, new Date(Date.now() + 5 * DAY));
    asFamily(familyId);
    const res = await renewPOST(jsonReq('/svc/account/renew', { enrollmentId, provider: 'moyasar_mada' }));
    expect(res.status).toBe(409);
    expect((await res.json()).error).toBe('run_ended');
  });
});

describe('renewal reminder SMS (7, 3 and 0 days; once; fetch mocked)', () => {
  // 10:00 Riyadh today — inside sending hours.
  const riyadhMorning = () => {
    const key = new Date(Date.now() + 3 * 3600_000).toISOString().slice(0, 10);
    return new Date(`${key}T10:00:00+03:00`);
  };

  it('computes the stage on Riyadh calendar days and waits for the pay window for the 7-day one', () => {
    const now = new Date('2027-01-27T07:00:00Z'); // 10:00 Riyadh
    expect(daysUntilDue(new Date('2027-02-03T00:00:00Z'), now)).toBe(7);
    expect(reminderStage(new Date('2027-02-03T00:00:00Z'), now)).toBe('d7');
    // Due 3 Feb at 15:00 Riyadh: the button (and the 7-day SMS) wait until 27 Jan 15:00.
    expect(reminderStage(new Date('2027-02-03T12:00:00Z'), now)).toBeNull();
    expect(reminderStage(new Date('2027-02-03T12:00:00Z'), new Date('2027-01-27T12:00:00Z'))).toBe('d7');
    expect(reminderStage(new Date('2027-01-30T00:00:00Z'), now)).toBe('d3');
    expect(reminderStage(new Date('2027-01-27T12:00:00Z'), now)).toBe('d0');
    expect(reminderStage(new Date('2027-01-26T12:00:00Z'), now)).toBe('d0'); // catch-up while in grace
    expect(reminderStage(new Date('2027-02-10T00:00:00Z'), now)).toBeNull();
    expect(withinSendingHours(new Date('2027-01-27T05:59:00Z'))).toBe(false); // 08:59
    expect(withinSendingHours(new Date('2027-01-27T06:00:00Z'))).toBe(true);
    expect(withinSendingHours(new Date('2027-01-27T18:00:00Z'))).toBe(false); // 21:00
  });

  it('sends each stage once per enrollment and period, even with concurrent passes', async () => {
    vi.stubEnv('AUTHENTICA_API_KEY', 'test-key');
    vi.stubEnv('AUTHENTICA_RENEWAL_TEMPLATE_ID', '501');
    vi.stubEnv('AUTHENTICA_RENEWAL_DUE_TEMPLATE_ID', '502');
    const now = riyadhMorning();
    const run = await makeRun();
    const d7 = await enroll(run.id, new Date(now.getTime() + 7 * DAY - 3600_000));
    const d3 = await enroll(run.id, new Date(now.getTime() + 3 * DAY), 'active', 10);
    const d0 = await enroll(run.id, new Date(now.getTime() + 3600_000));
    const none = await enroll(run.id, new Date(now.getTime() + 12 * DAY));
    const paused = await enroll(run.id, new Date(now.getTime() + 3600_000), 'paused');
    const ours = new Set([d7.phone, d3.phone, d0.phone, none.phone, paused.phone]);
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('{"success":true}', { status: 200 }));
    const sentTo = () => fetchSpy.mock.calls
      .map(([, init]) => JSON.parse(String(init?.body)))
      .filter((b) => ours.has(b.phone));

    await Promise.all([sendRenewalReminders(now), sendRenewalReminders(now), sendRenewalReminders(now)]);
    await sendRenewalReminders(new Date(now.getTime() + 3600_000));
    const sent = sentTo();
    expect(sent).toHaveLength(3);
    const byPhone = Object.fromEntries(sent.map((b) => [b.phone, b]));
    expect(byPhone[d7.phone]).toMatchObject({ otp: String(PRICE), template_id: 501, method: 'sms' });
    expect(byPhone[d3.phone]).toMatchObject({ otp: '1242', template_id: 501 }); // 10% sibling discount
    expect(byPhone[d0.phone]).toMatchObject({ otp: String(PRICE), template_id: 502 });
    expect(byPhone[none.phone]).toBeUndefined();
    expect(byPhone[paused.phone]).toBeUndefined();
    for (const [url, init] of fetchSpy.mock.calls) {
      expect(String(url)).toBe('https://api.authentica.sa/api/v2/send-otp');
      expect((init?.headers as Record<string, string>)['X-Authorization']).toBe('test-key');
    }
    const keys = await prisma.adminAlert.findMany({ where: { key: { startsWith: `renewal-sms:${d7.enrollmentId}:` } } });
    expect(keys.map((k) => k.key)).toEqual([
      reminderKey(d7.enrollmentId, (await prisma.enrollment.findUniqueOrThrow({ where: { id: d7.enrollmentId } })).paidThrough!, 'd7'),
    ]);

    // After renewing, the new period gets its own reminders later — never the old ones again.
    await prisma.enrollment.update({ where: { id: d0.enrollmentId }, data: { paidThrough: addOneMonth(new Date(now.getTime() + 3600_000)) } });
    await sendRenewalReminders(now);
    expect(sentTo()).toHaveLength(3);
  });

  it('sends nothing without the provider key or the renewal template, or outside 09:00–21:00', async () => {
    const run = await makeRun();
    const now = riyadhMorning();
    await enroll(run.id, new Date(now.getTime() + 3 * DAY));
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    expect(await sendRenewalReminders(now)).toMatchObject({ sent: 0, skipped: 'not_configured' });
    vi.stubEnv('AUTHENTICA_API_KEY', 'test-key');
    expect(await sendRenewalReminders(now)).toMatchObject({ sent: 0, skipped: 'not_configured' }); // key alone is not enough
    vi.stubEnv('AUTHENTICA_RENEWAL_TEMPLATE_ID', '501');
    expect(await sendRenewalReminders(new Date(now.getTime() - 4 * 3600_000))).toMatchObject({ sent: 0, skipped: 'quiet_hours' }); // 06:00
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});
