/**
 * Admin tools for the first renewals (panels batch 2):
 * - «التجديدات»: due-soon, grace and paused children with a WhatsApp follow-up;
 * - «العائلات»: search by phone or name, one family profile page;
 * - enrollment actions: move group (same programme), pause / resume, cancel
 *   without refund, and a manual cash / bank-transfer payment;
 * - payments: status + month filters, totals with class fee vs kit, CSV export;
 * - sibling discount per family (not per cart line).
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
import { ADMIN_COOKIE, adminToken } from '@/lib/auth';
import { addOneMonth } from '@/lib/billing';
import { isSeatReleased } from '@/lib/enrollment-seat';
import { releaseHeldSeats } from '@/lib/enrollment-lapse';
import { priceCart } from '@/lib/cart';
import { renewalWhatsAppMessage } from '@/lib/renewal-messages';
import { riyadhMonthRange } from '@/lib/riyadh-time';
import { GET as renewalsGET } from '@/app/(ar)/svc/admin/renewals/route';
import { GET as familiesGET } from '@/app/(ar)/svc/admin/families/route';
import { POST as enrollmentsPOST } from '@/app/(ar)/svc/admin/enrollments/route';
import { GET as paymentsGET, POST as refundPOST } from '@/app/(ar)/svc/admin/payments/route';
import { GET as rosterGET } from '@/app/(ar)/svc/admin/roster/route';
import { GET as instructorDashboardGET } from '@/app/(ar)/svc/instructor/dashboard/route';

const TAG = `adm2-${Date.now()}-${Math.floor(Math.random() * 1e6)}`;
const DAY = 86_400_000;
const PRICE = 1380;
const KIT = 570;
const req = (path: string, body?: unknown) => new NextRequest(`http://test.local${path}`, body === undefined
  ? undefined
  : { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
const asAdmin = (on = true) => (on ? cookieJar.set(ADMIN_COOKIE, adminToken()) : cookieJar.delete(ADMIN_COOKIE));
const freshPhone = () => `+9665${String(Math.floor(10_000_000 + Math.random() * 89_999_999))}`;
const action = (body: Record<string, unknown>) => enrollmentsPOST(req('/svc/admin/enrollments', body));

let programId: number;
let otherProgramId: number;
const familyIds: number[] = [];

const program = (slug: string, nameEn: string) => prisma.program.create({
  data: {
    slug, kitCode: 'KIT-T', nameEn, nameAr: 'برنامج', ageMin: 4, ageMax: 14, format: 'online', color: '#123456', level: 1,
    taglineEn: 't', taglineAr: 'ت', descEn: 'd', descAr: 'د', buildsEn: [], buildsAr: [], termsEn: [], termsAr: [],
  },
});

async function makeRun(opts: { programId?: number; weekday?: number; seatsLeft?: number; endInDays?: number; active?: boolean } = {}) {
  return prisma.courseRun.create({
    data: {
      programId: opts.programId ?? programId, startDate: new Date(Date.now() - 30 * DAY),
      endDate: new Date(Date.now() + (opts.endInDays ?? 120) * DAY), weekday: opts.weekday ?? 0, time: '17:00',
      format: 'online', capacity: 8, seatsLeft: opts.seatsLeft ?? 7, monthlyPriceSar: PRICE, kitFeeSar: KIT,
      active: opts.active ?? true, titleAr: 'دفعة يناير ٢٠٢٧',
    },
  });
}

async function makeFamily(parentName: string, children: string[]) {
  const family = await prisma.family.create({
    data: {
      phone: freshPhone(), parentName,
      students: { create: children.map((firstName, i) => ({ firstName, birthYear: 2017 + i })) },
    },
    include: { students: { orderBy: { id: 'asc' } } },
  });
  familyIds.push(family.id);
  return family;
}

async function enroll(studentId: number, runId: number, paidThrough: Date | null, status: 'active' | 'paused' | 'pending' = 'active') {
  return prisma.enrollment.create({
    data: { studentId, courseRunId: runId, status, monthlyPriceSar: PRICE, startedAt: new Date(Date.now() - 20 * DAY), paidThrough },
  });
}

const seats = async (runId: number) => (await prisma.courseRun.findUniqueOrThrow({ where: { id: runId } })).seatsLeft;

beforeAll(async () => {
  programId = (await program(`${TAG}-a`, 'Bricks Test')).id;
  otherProgramId = (await program(`${TAG}-b`, 'Galileo Test')).id;
});

afterEach(() => {
  vi.restoreAllMocks();
  cookieJar.clear();
});

afterAll(async () => {
  const enrollments = await prisma.enrollment.findMany({ where: { student: { familyId: { in: familyIds } } }, select: { id: true } });
  await prisma.adminAlert.deleteMany({ where: { key: { in: enrollments.map((e) => `seat-released:enrollment:${e.id}`) } } });
  await prisma.kitShipment.deleteMany({ where: { familyId: { in: familyIds } } });
  await prisma.payment.deleteMany({ where: { familyId: { in: familyIds } } });
  await prisma.booking.deleteMany({ where: { childFirstName: { startsWith: TAG } } });
  await prisma.family.deleteMany({ where: { id: { in: familyIds } } });
  await prisma.program.deleteMany({ where: { id: { in: [programId, otherProgramId] } } });
});

describe('«التجديدات» overdue list API', () => {
  it('requires admin, lists due soon / grace / paused with a prefilled WhatsApp follow-up, and filters by phase', async () => {
    const run = await makeRun({ weekday: 2 });
    const ended = await makeRun({ endInDays: -2 });
    const family = await makeFamily(`أم ${TAG}`, ['ليان', 'فيصل', 'سارة', 'نورة', 'هند']);
    const [due, grace, paused, paid, old] = family.students;
    const eDue = await enroll(due.id, run.id, new Date(Date.now() + 3 * DAY));
    const eGrace = await enroll(grace.id, run.id, new Date(Date.now() - 2 * DAY));
    const ePaused = await enroll(paused.id, run.id, new Date(Date.now() - 9 * DAY), 'paused');
    const ePaid = await enroll(paid.id, run.id, new Date(Date.now() + 20 * DAY));
    const eEnded = await enroll(old.id, ended.id, new Date(Date.now() - 9 * DAY));
    const staffPausedKid = await prisma.student.create({ data: { familyId: family.id, firstName: 'ريان', birthYear: 2016 } });
    const eStaffPaused = await enroll(staffPausedKid.id, run.id, new Date(Date.now() + 20 * DAY), 'paused');

    asAdmin(false);
    expect((await renewalsGET(req('/svc/admin/renewals'))).status).toBe(401);
    asAdmin();
    const res = await renewalsGET(req('/svc/admin/renewals'));
    expect(res.status).toBe(200);
    const { rows, counts } = await res.json();
    const mine = (rows as Array<Record<string, any>>).filter((r) => r.familyId === family.id);
    const byId = Object.fromEntries(mine.map((r) => [r.enrollmentId, r]));
    expect(Object.keys(byId).map(Number).sort()).toEqual([eDue.id, eGrace.id, ePaused.id].sort());
    expect(byId[ePaid.id]).toBeUndefined();
    expect(byId[eEnded.id]).toBeUndefined();
    expect(byId[eStaffPaused.id]).toBeUndefined(); // paused by staff while paid: not a renewal follow-up
    expect(byId[eDue.id]).toMatchObject({ phase: 'due_soon', daysOverdue: -3, amountSar: PRICE, groupLabel: 'Bricks Test · الثلاثاء 17:00' });
    expect(byId[eGrace.id]).toMatchObject({ phase: 'grace', daysOverdue: 2 });
    expect(byId[ePaused.id]).toMatchObject({ phase: 'paused', seatReleased: false });
    expect(counts.paused).toBeGreaterThanOrEqual(1);

    const wa = new URL(byId[ePaused.id].whatsappUrl);
    expect(wa.origin + wa.pathname).toBe(`https://wa.me/${family.phone.slice(1)}`);
    const text = wa.searchParams.get('text')!;
    expect(text).toContain(`أم ${TAG}`);
    expect(text).toContain('سارة');
    expect(text).toContain('Bricks Test · الثلاثاء 17:00');
    expect(text).toContain('١٣٨٠ ريال');
    expect(text).toContain('https://funademy.io/portal');
    expect(text).toContain('موقوف');

    const onlyGrace = await (await renewalsGET(req('/svc/admin/renewals?phase=grace'))).json();
    expect(onlyGrace.rows.every((r: { phase: string }) => r.phase === 'grace')).toBe(true);
    expect(onlyGrace.rows.some((r: { enrollmentId: number }) => r.enrollmentId === eGrace.id)).toBe(true);
    expect((await renewalsGET(req('/svc/admin/renewals?phase=nope'))).status).toBe(400);
  });

  it('writes a short Arabic message for each phase', () => {
    const base = { parentName: 'سارة', childName: 'ليان', groupLabel: 'Bricks Challenge · الأحد 17:00', amountSar: 1242, paidThrough: '2027-02-03T00:00:00Z', portalUrl: 'https://funademy.io/portal' };
    expect(renewalWhatsAppMessage({ ...base, phase: 'due_soon' })).toContain('ينتهي الاشتراك الحالي يوم');
    expect(renewalWhatsAppMessage({ ...base, phase: 'grace' })).toContain('تستمر الحصص حتى');
    expect(renewalWhatsAppMessage({ ...base, phase: 'paused' })).toContain('ونحتفظ بمقعد ليان حتى');
    expect(renewalWhatsAppMessage({ ...base, phase: 'paused', seatReleased: true })).toContain('حسب توفر المقاعد');
    expect(renewalWhatsAppMessage({ ...base, phase: 'due_soon' })).toContain('١٢٤٢ ريال');
  });
});

describe('«العائلات» family profile', () => {
  it('finds a family by phone (any format) or name and shows children, enrollments, payments, kits and trials', async () => {
    const run = await makeRun({ weekday: 4 });
    const target = await makeRun({ weekday: 0 });
    const otherProgrammeRun = await makeRun({ programId: otherProgramId }); // never a move target
    const family = await makeFamily(`أبو ${TAG}`, ['خالد']);
    const kid = family.students[0];
    const e = await enroll(kid.id, run.id, new Date(Date.now() + 15 * DAY));
    const payment = await prisma.payment.create({
      data: {
        familyId: family.id, kind: 'enrollment', provider: 'moyasar_mada', reference: `SIM-${TAG}`, status: 'paid', simulated: true,
        subtotalSar: PRICE + KIT, totalSar: PRICE + KIT,
        items: { create: [{ enrollmentId: e.id, studentName: 'خالد', programAr: 'برنامج', programEn: 'Bricks Test', periodStart: new Date(), periodEnd: addOneMonth(new Date()), baseSar: PRICE, kitFeeSar: KIT, totalSar: PRICE + KIT }] },
      },
      include: { items: true },
    });
    await prisma.kitShipment.create({
      data: {
        paymentItemId: payment.items[0].id, familyId: family.id, enrollmentId: e.id, studentName: 'خالد', programAr: 'برنامج', programEn: 'Bricks Test',
        kitCode: 'KIT-T', kitFeeSar: KIT, recipientName: 'أبو خالد', recipientPhone: family.phone, city: 'الرياض', district: 'العليا', addressLine: 'شارع ١',
        status: 'shipped', trackingNumber: 'SMSA123456',
      },
    });
    const slot = await prisma.scheduleSlot.create({ data: { programId, weekday: 0, time: '17:00', format: 'online' } });
    const local = `0${family.phone.slice(4)}`;
    await prisma.booking.create({
      data: { programId, slotId: slot.id, parentName: 'أبو خالد', phone: local, childFirstName: `${TAG}-خالد`, childBirthYear: 2017, neighborhood: 'riyadh', trialAttendance: 'present' },
    });

    asAdmin();
    const arabicDigits = local.replace(/\d/g, (d) => '٠١٢٣٤٥٦٧٨٩'[Number(d)]);
    for (const q of [local, family.phone, arabicDigits, `أبو ${TAG}`, 'خالد']) {
      const found = await (await familiesGET(req(`/svc/admin/families?q=${encodeURIComponent(q)}`))).json();
      expect(found.families.map((f: { id: number }) => f.id)).toContain(family.id);
    }
    expect((await (await familiesGET(req('/svc/admin/families?q=a'))).json()).families).toEqual([]);

    const profile = await (await familiesGET(req(`/svc/admin/families?id=${family.id}`))).json();
    expect(profile.family).toMatchObject({ id: family.id, phone: family.phone });
    const enr = profile.children[0].enrollments[0];
    expect(enr).toMatchObject({ id: e.id, status: 'active', phase: 'paid', groupLabel: 'Bricks Test · الخميس 17:00', kit: { status: 'shipped', trackingNumber: 'SMSA123456' } });
    const targetIds = enr.moveTargets.map((t: { id: number }) => t.id);
    expect(targetIds).toContain(target.id);
    expect(targetIds).not.toContain(run.id);
    expect(targetIds).not.toContain(otherProgrammeRun.id);
    expect(profile.payments[0]).toMatchObject({ id: payment.id, classSar: PRICE, kitSar: KIT, totalSar: PRICE + KIT, manual: false });
    expect(profile.kits[0]).toMatchObject({ status: 'shipped' });
    expect(profile.trials[0]).toMatchObject({ childFirstName: `${TAG}-خالد`, trialAttendance: 'present' });

    expect((await familiesGET(req('/svc/admin/families?id=999999999'))).status).toBe(404);
    asAdmin(false);
    expect((await familiesGET(req(`/svc/admin/families?id=${family.id}`))).status).toBe(401);
  });
});

describe('admin enrollment actions', () => {
  it('moves a child to another group of the same programme, keeping paidThrough, with seat checks', async () => {
    const from = await makeRun({ seatsLeft: 6 });
    const to = await makeRun({ seatsLeft: 2, weekday: 2 });
    const full = await makeRun({ seatsLeft: 0, weekday: 4 });
    const other = await makeRun({ programId: otherProgramId });
    const family = await makeFamily(`نقل ${TAG}`, ['ريم']);
    const paidThrough = new Date(Date.now() + 12 * DAY);
    const e = await enroll(family.students[0].id, from.id, paidThrough);
    asAdmin();

    let res = await action({ enrollmentId: e.id, action: 'move', toRunId: full.id });
    expect(res.status).toBe(409);
    expect((await res.json()).error).toBe('no_seat');
    res = await action({ enrollmentId: e.id, action: 'move', toRunId: other.id });
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe('invalid_target');
    expect(await seats(from.id)).toBe(6);

    const info = vi.spyOn(console, 'info').mockImplementation(() => {});
    res = await action({ enrollmentId: e.id, action: 'move', toRunId: to.id });
    expect(res.status).toBe(200);
    const moved = await prisma.enrollment.findUniqueOrThrow({ where: { id: e.id } });
    expect(moved.courseRunId).toBe(to.id);
    expect(moved.paidThrough).toEqual(paidThrough);
    expect(moved.status).toBe('active');
    expect(await seats(from.id)).toBe(7);
    expect(await seats(to.id)).toBe(1);
    expect(info.mock.calls.some(([line]) => String(line).startsWith('[admin-audit]') && String(line).includes('"enrollment.move"'))).toBe(true);
  });

  it('moving a paused child whose seat was released takes a new seat without giving one back', async () => {
    const from = await makeRun({ seatsLeft: 7 });
    const to = await makeRun({ seatsLeft: 3, weekday: 2 });
    const family = await makeFamily(`موقوف ${TAG}`, ['عمر']);
    const e = await enroll(family.students[0].id, from.id, new Date(Date.now() - 20 * DAY), 'paused');
    await releaseHeldSeats();
    expect(await seats(from.id)).toBe(8);
    asAdmin();
    vi.spyOn(console, 'info').mockImplementation(() => {});
    expect((await action({ enrollmentId: e.id, action: 'move', toRunId: to.id })).status).toBe(200);
    expect(await seats(from.id)).toBe(8);
    expect(await seats(to.id)).toBe(2);
    expect(await isSeatReleased(prisma, e.id)).toBe(false);
  });

  it('pauses and resumes by hand, refuses to resume an unpaid lapsed child, and cancels without refund', async () => {
    const run = await makeRun({ seatsLeft: 5 });
    const family = await makeFamily(`إيقاف ${TAG}`, ['دانة', 'يوسف', 'مها']);
    const [a, b, c] = family.students;
    const ePaid = await enroll(a.id, run.id, new Date(Date.now() + 20 * DAY));
    const eLapsed = await enroll(b.id, run.id, new Date(Date.now() - 10 * DAY), 'paused');
    const ePending = await enroll(c.id, run.id, null, 'pending');
    asAdmin();
    vi.spyOn(console, 'info').mockImplementation(() => {});

    expect((await action({ enrollmentId: ePaid.id, action: 'pause' })).status).toBe(200);
    expect((await prisma.enrollment.findUniqueOrThrow({ where: { id: ePaid.id } })).status).toBe('paused');
    expect(await seats(run.id)).toBe(5);
    expect((await action({ enrollmentId: ePaid.id, action: 'resume' })).status).toBe(200);
    expect((await prisma.enrollment.findUniqueOrThrow({ where: { id: ePaid.id } })).status).toBe('active');

    const lapsed = await action({ enrollmentId: eLapsed.id, action: 'resume' });
    expect(lapsed.status).toBe(409);
    expect((await lapsed.json()).error).toBe('unpaid');

    const pending = await action({ enrollmentId: ePending.id, action: 'cancel' });
    expect(pending.status).toBe(409);
    expect((await pending.json()).error).toBe('pending_payment');

    expect((await action({ enrollmentId: ePaid.id, action: 'cancel' })).status).toBe(200);
    const cancelled = await prisma.enrollment.findUniqueOrThrow({ where: { id: ePaid.id } });
    expect(cancelled.status).toBe('cancelled');
    expect(cancelled.paidThrough).not.toBeNull(); // kept as a record, nothing refunded
    expect(await seats(run.id)).toBe(6);
    expect((await action({ enrollmentId: ePaid.id, action: 'cancel' })).status).toBe(409);
    expect((await action({ enrollmentId: ePaid.id, action: 'explode' })).status).toBe(400);
  });

  it('records a manual payment: Payment row marked manual (not simulated), paidThrough + one month', async () => {
    const run = await makeRun({ seatsLeft: 5 });
    const family = await makeFamily(`يدوي ${TAG}`, ['لمى', 'سلمان']);
    const paidThrough = new Date(Date.now() + 4 * DAY);
    const e = await enroll(family.students[0].id, run.id, paidThrough);
    asAdmin();
    vi.spyOn(console, 'info').mockImplementation(() => {});

    const res = await action({ enrollmentId: e.id, action: 'manual_payment', method: 'manual_bank_transfer', reference: '  TRX-778899 ' });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toMatchObject({ ok: true, totalSar: PRICE, reactivated: false });
    expect(new Date(body.paidThrough)).toEqual(addOneMonth(paidThrough));
    const payment = await prisma.payment.findUniqueOrThrow({ where: { id: body.paymentId }, include: { items: true } });
    expect(payment).toMatchObject({
      kind: 'renewal', provider: 'manual_bank_transfer', reference: 'TRX-778899', status: 'paid', simulated: false,
      subtotalSar: PRICE, discountSar: 0, totalSar: PRICE, familyId: family.id,
    });
    expect(payment.items[0]).toMatchObject({ enrollmentId: e.id, periodStart: paidThrough, periodEnd: addOneMonth(paidThrough), kitFeeSar: 0 });
    expect((await prisma.enrollment.findUniqueOrThrow({ where: { id: e.id } })).paidThrough).toEqual(addOneMonth(paidThrough));

    // Without a typed reference: MANUAL-<payment id>, never a fake provider reference.
    const cash = await (await action({ enrollmentId: e.id, action: 'manual_payment', method: 'manual_cash' })).json();
    const cashRow = await prisma.payment.findUniqueOrThrow({ where: { id: cash.paymentId } });
    expect(cashRow.reference).toBe(`MANUAL-${cash.paymentId}`);
    expect(cashRow.provider).toBe('manual_cash');

    // Never refunded through a payment provider.
    const refund = await refundPOST(req('/svc/admin/payments', { id: body.paymentId }));
    expect(refund.status).toBe(409);
    expect((await refund.json()).error).toBe('unknown_provider');

    expect((await action({ enrollmentId: e.id, action: 'manual_payment', method: 'moyasar_mada' })).status).toBe(400);
  });

  it('a manual payment reactivates a paused child, and is refused while an online renewal is in flight', async () => {
    const run = await makeRun({ seatsLeft: 7 });
    const family = await makeFamily(`تفعيل ${TAG}`, ['جود', 'تالا']);
    const ePaused = await enroll(family.students[0].id, run.id, new Date(Date.now() - 20 * DAY), 'paused');
    await releaseHeldSeats();
    expect(await seats(run.id)).toBe(8);
    asAdmin();
    vi.spyOn(console, 'info').mockImplementation(() => {});
    const res = await action({ enrollmentId: ePaused.id, action: 'manual_payment', method: 'manual_cash' });
    expect(res.status).toBe(200);
    expect((await res.json()).reactivated).toBe(true);
    const after = await prisma.enrollment.findUniqueOrThrow({ where: { id: ePaused.id } });
    expect(after.status).toBe('active');
    // The new month counts the 7 grace days (owner rule, 6 Dec 2026).
    expect(after.paidThrough!.getTime()).toBeGreaterThan(addOneMonth(new Date(Date.now() - 7 * DAY - 60_000)).getTime());
    expect(await seats(run.id)).toBe(7);

    const eBusy = await enroll(family.students[1].id, run.id, new Date(Date.now() + 2 * DAY));
    await prisma.payment.create({
      data: {
        familyId: family.id, kind: 'renewal', provider: 'moyasar_mada', reference: `INIT-${Date.now()}`, status: 'initiated', simulated: false,
        subtotalSar: PRICE, totalSar: PRICE,
        items: { create: [{ enrollmentId: eBusy.id, studentName: 'تالا', programAr: 'برنامج', programEn: 'Bricks Test', periodStart: new Date(), periodEnd: addOneMonth(new Date()), baseSar: PRICE, totalSar: PRICE }] },
      },
    });
    const busy = await action({ enrollmentId: eBusy.id, action: 'manual_payment', method: 'manual_cash' });
    expect(busy.status).toBe(409);
    expect((await busy.json()).error).toBe('online_payment_pending');
  });

  it('a manual payment for a released paused child in a full group is refused with no_seat (nothing recorded)', async () => {
    const run = await makeRun({ seatsLeft: 7 });
    const family = await makeFamily(`ممتلئ ${TAG}`, ['رهف']);
    const e = await enroll(family.students[0].id, run.id, new Date(Date.now() - 20 * DAY), 'paused');
    await releaseHeldSeats();
    await prisma.courseRun.update({ where: { id: run.id }, data: { seatsLeft: 0 } });
    asAdmin();
    const res = await action({ enrollmentId: e.id, action: 'manual_payment', method: 'manual_cash' });
    expect(res.status).toBe(409);
    expect((await res.json()).error).toBe('no_seat');
    expect(await prisma.payment.count({ where: { familyId: family.id } })).toBe(0);
    expect((await prisma.enrollment.findUniqueOrThrow({ where: { id: e.id } })).status).toBe('paused');
  });

  it('shows "paid until", kit status and paused children on the admin and instructor group lists', async () => {
    const run = await makeRun();
    const family = await makeFamily(`قائمة ${TAG}`, ['أنس']);
    const paidThrough = new Date(Date.now() + 2 * DAY);
    const e = await enroll(family.students[0].id, run.id, paidThrough);
    await prisma.kitShipment.create({
      data: {
        familyId: family.id, enrollmentId: e.id, studentName: 'أنس', programAr: 'برنامج', programEn: 'Bricks Test', kitCode: 'KIT-T', kitFeeSar: KIT,
        recipientName: 'x', recipientPhone: family.phone, city: 'الرياض', district: 'x', addressLine: 'x', status: 'delivered',
      },
    });
    const pausedKid = await prisma.student.create({ data: { familyId: family.id, firstName: 'بدر', birthYear: 2018 } });
    const paused = await enroll(pausedKid.id, run.id, new Date(Date.now() - 9 * DAY), 'paused');
    asAdmin();
    const roster = await (await rosterGET(req(`/svc/admin/roster?runId=${run.id}`))).json();
    expect(roster.roster[0]).toMatchObject({
      enrollmentId: e.id, paidThrough: paidThrough.toISOString(), phase: 'due_soon', kit: { status: 'delivered' }, familyId: family.id,
    });
    expect(roster.roster[1]).toMatchObject({ enrollmentId: paused.id, status: 'paused', phase: 'paused', kit: null });

    // The instructor's list (admin preview here) shows the paused child as paused, with paid-until and kit.
    const dashboard = await (await instructorDashboardGET()).json();
    const students = dashboard.runs.find((r: { id: number }) => r.id === run.id).students;
    expect(students).toEqual([
      { id: family.students[0].id, firstName: 'أنس', birthYear: 2017, status: 'active', paidThrough: paidThrough.toISOString(), kitStatus: 'delivered' },
      { id: pausedKid.id, firstName: 'بدر', birthYear: 2018, status: 'paused', paidThrough: expect.any(String), kitStatus: null },
    ]);
  });
});

describe('payments tab: filters, totals with class fee vs kit, CSV', () => {
  it('filters by status and Riyadh month, splits class fee and kit, and exports the same rows as CSV', async () => {
    const family = await makeFamily(`=HYPERLINK("x") ${TAG}`, ['ندى']);
    const month = '2026-03';
    const inMonth = new Date('2026-03-31T22:30:00Z'); // 1 April 01:30 Riyadh → April, not March
    const marchDay = new Date('2026-03-15T10:00:00Z');
    const mk = (createdAt: Date, status: 'paid' | 'failed', kitSar: number, provider = 'moyasar_mada') => prisma.payment.create({
      data: {
        familyId: family.id, kind: kitSar ? 'enrollment' : 'renewal', provider, reference: `REF-${TAG}-${createdAt.getTime()}-${status}`,
        status, simulated: false, subtotalSar: PRICE + kitSar, totalSar: PRICE + kitSar, createdAt,
        items: { create: [{ studentName: 'ندى', programAr: 'برنامج', programEn: 'Bricks Test', periodStart: createdAt, periodEnd: addOneMonth(createdAt), baseSar: PRICE, kitFeeSar: kitSar, totalSar: PRICE + kitSar }] },
      },
    });
    const march = await mk(marchDay, 'paid', KIT);
    const marchFailed = await mk(new Date('2026-03-20T10:00:00Z'), 'failed', 0);
    const april = await mk(inMonth, 'paid', 0, 'manual_cash');
    expect(riyadhMonthRange(month)).toEqual({ start: new Date('2026-02-28T21:00:00Z'), end: new Date('2026-03-31T21:00:00Z') });
    expect(riyadhMonthRange('2026-13')).toBeNull();

    asAdmin();
    const all = await (await paymentsGET(req(`/svc/admin/payments?month=${month}`))).json();
    const ids = all.payments.map((p: { id: number }) => p.id);
    expect(ids).toContain(march.id);
    expect(ids).toContain(marchFailed.id);
    expect(ids).not.toContain(april.id);
    expect(all.payments.find((p: { id: number }) => p.id === march.id)).toMatchObject({ classSar: PRICE, kitSar: KIT, totalSar: PRICE + KIT, manual: false });
    expect(all.totals.paidKitSar).toBeGreaterThanOrEqual(KIT);
    expect(all.totals.paidClassSar + all.totals.paidKitSar).toBe(all.totals.paidTotalSar);

    const paidOnly = await (await paymentsGET(req(`/svc/admin/payments?month=${month}&status=paid`))).json();
    expect(paidOnly.payments.every((p: { status: string }) => p.status === 'paid')).toBe(true);
    expect(paidOnly.payments.map((p: { id: number }) => p.id)).not.toContain(marchFailed.id);

    const aprilList = await (await paymentsGET(req('/svc/admin/payments?month=2026-04'))).json();
    expect(aprilList.payments.find((p: { id: number }) => p.id === april.id)).toMatchObject({ manual: true, method: 'نقداً (سجّلته الإدارة)' });

    expect((await paymentsGET(req('/svc/admin/payments?status=lost'))).status).toBe(400);
    expect((await paymentsGET(req('/svc/admin/payments?month=2026-3'))).status).toBe(400);

    const csv = await paymentsGET(req(`/svc/admin/payments?format=csv&month=${month}&status=paid`));
    expect(csv.status).toBe(200);
    expect(csv.headers.get('content-type')).toContain('text/csv');
    expect(csv.headers.get('content-disposition')).toContain('ye-payments-2026-03-paid.csv');
    const text = (await csv.text()).replace(/^﻿/, '');
    const lines = text.trim().split('\n');
    expect(lines[0]).toBe('id,created_at_riyadh,kind,status,method,reference,parent_name,phone,children,programs,class_fee_sar,kit_sar,discount_sar,total_sar,manual,simulated');
    const row = lines.find((l) => l.startsWith(`"${march.id}"`))!;
    expect(row).toContain(`"${PRICE}","${KIT}","0","${PRICE + KIT}","no","no"`);
    expect(row).toContain('"2026-03-15T13:00:00.000+03:00"');
    // Formula-looking names are neutralised for spreadsheets.
    expect(row).toContain(`"'=HYPERLINK(""x"") ${TAG}"`);
    expect(lines.some((l) => l.startsWith(`"${marchFailed.id}"`))).toBe(false);
    expect(lines.some((l) => l.startsWith(`"${april.id}"`))).toBe(false);

    asAdmin(false);
    expect((await paymentsGET(req('/svc/admin/payments?format=csv'))).status).toBe(401);
  });
});

describe('sibling discount per family (not per cart line)', () => {
  it('gives 10% to a second child with an active sibling, never to the first child\'s second programme', async () => {
    const runA = await makeRun();
    const runB = await makeRun({ programId: otherProgramId });
    const family = await makeFamily(`أشقاء ${TAG}`, ['الأول', 'الثاني']);
    const [first, second] = family.students;

    // No one active yet: the top cart line's child pays full, the sibling gets 10%.
    let cart = await priceCart(family.id, [{ studentId: first.id, courseRunId: runA.id }, { studentId: second.id, courseRunId: runA.id }]);
    expect(cart.items.map((i) => [i.studentId, i.discountPct])).toEqual([[first.id, 0], [second.id, 10]]);
    // Same child, two programmes: no sibling discount.
    cart = await priceCart(family.id, [{ studentId: first.id, courseRunId: runA.id }, { studentId: first.id, courseRunId: runB.id }]);
    expect(cart.items.map((i) => i.discountPct)).toEqual([0, 0]);

    await enroll(first.id, runA.id, new Date(Date.now() + 20 * DAY));
    // Later checkout for the sibling alone: 10% off the class fee, kit in full.
    cart = await priceCart(family.id, [{ studentId: second.id, courseRunId: runA.id }]);
    expect(cart.items[0]).toMatchObject({ discountPct: 10, kitSar: KIT, totalSar: 1242 + KIT });
    // The first (active) child's second programme stays at full price.
    cart = await priceCart(family.id, [{ studentId: first.id, courseRunId: runB.id }]);
    expect(cart.items[0]).toMatchObject({ discountPct: 0, totalSar: PRICE + KIT });
  });
});
