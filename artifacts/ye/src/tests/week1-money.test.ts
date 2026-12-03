/**
 * Week-1 money fixes (Dec 2026, before the 3 Jan 2027 launch):
 * - the first paid month starts at the group's start date when paying early;
 * - renewals stop at the group's end date;
 * - receipts exist only for money actually received, labelled VAT-inclusive
 *   and "not a tax invoice";
 * - Moyasar invoices expire before the seat hold is swept, and an expired
 *   hold also cancels its invoice;
 * - test/sandbox provider credentials are refused in production.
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
import { addOneMonth, canRenewBefore, firstBilledPeriod } from '@/lib/billing';
import { createPayment, moyasarLive, tamaraLive, MOYASAR_INVOICE_TTL_MINUTES } from '@/lib/payments';
import { sweepStalePayments } from '@/lib/pay-core';
import { POST as checkoutPOST } from '@/app/(ar)/svc/enroll/checkout/route';
import { POST as renewPOST } from '@/app/(ar)/svc/account/renew/route';
import { GET as receiptGET } from '@/app/(ar)/svc/account/payments/[id]/receipt/route';

const RUN = `w1-${Date.now()}-${Math.floor(Math.random() * 1e6)}`;
const DAY = 86_400_000;
const jsonReq = (url: string, body?: unknown) =>
  new NextRequest(`http://test.local${url}`, {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body ?? {}),
  });
const asFamily = (id: number) => cookieJar.set(FAMILY_COOKIE, familyToken(id));

let programId: number;
let futureRunId: number;
let futureStart: Date;
let endingRunId: number;
let family: { id: number };
let kidA: number;
let kidB: number;

beforeAll(async () => {
  const program = await prisma.program.create({
    data: {
      slug: `w1-${RUN}`, kitCode: 'KIT', nameEn: 'Week1', nameAr: 'أسبوع١', ageMin: 4, ageMax: 14, format: 'in_person',
      color: '#7C3AED', level: 1, taglineEn: 't', taglineAr: 'ت', descEn: 'd', descAr: 'د',
      buildsEn: [], buildsAr: [], termsEn: [], termsAr: [],
    },
  });
  programId = program.id;
  futureStart = new Date(Date.UTC(new Date().getUTCFullYear() + 1, 0, 3)); // 3 Jan next year
  futureRunId = (await prisma.courseRun.create({
    data: {
      programId, startDate: futureStart, endDate: new Date(futureStart.getTime() + 150 * DAY), weekday: 0, time: '17:00',
      format: 'in_person', location: 'Synthetic Test Centre', capacity: 8, seatsLeft: 8, monthlyPriceSar: 1380,
    },
  })).id;
  endingRunId = (await prisma.courseRun.create({
    data: {
      programId, startDate: new Date(Date.now() - 120 * DAY), endDate: new Date(Date.now() + 5 * DAY), weekday: 2, time: '17:00',
      format: 'in_person', location: 'Synthetic Test Centre', capacity: 8, seatsLeft: 8, monthlyPriceSar: 1380,
    },
  })).id;
  const f = await prisma.family.create({
    data: {
      phone: `+9665${String(Math.floor(10_000_000 + Math.random() * 89_999_999))}`, parentName: `W1 ${RUN}`,
      students: { create: [{ firstName: 'A', birthYear: new Date().getFullYear() - 8 }, { firstName: 'B', birthYear: new Date().getFullYear() - 9 }] },
    },
    include: { students: true },
  });
  family = f;
  [kidA, kidB] = f.students.map((s) => s.id);
});

afterAll(async () => {
  await prisma.payment.deleteMany({ where: { familyId: family.id } });
  await prisma.program.deleteMany({ where: { id: programId } });
  await prisma.family.deleteMany({ where: { id: family.id } });
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  cookieJar.clear();
});

describe('billing period helpers', () => {
  it('starts the first month at the group start when paying early, otherwise now', () => {
    const now = new Date('2026-12-15T10:00:00Z');
    const start = new Date('2027-01-03T00:00:00Z');
    expect(firstBilledPeriod(start, now)).toEqual({ start, end: addOneMonth(start) });
    const late = new Date('2027-01-10T08:00:00Z');
    expect(firstBilledPeriod(start, late)).toEqual({ start: late, end: addOneMonth(late) });
  });

  it('allows renewal only while the next month starts before the group ends', () => {
    const end = new Date('2027-06-03T00:00:00Z');
    const now = new Date('2027-05-01T00:00:00Z');
    expect(canRenewBefore(end, new Date('2027-05-03T00:00:00Z'), now)).toBe(true);
    expect(canRenewBefore(end, new Date('2027-06-03T00:00:00Z'), now)).toBe(false);
    expect(canRenewBefore(end, null, new Date('2027-06-04T00:00:00Z'))).toBe(false);
  });
});

describe('checkout before the group starts', () => {
  it('covers the first month from the group start, not the payment date', async () => {
    asFamily(family.id);
    cookieJar.set(CART_COOKIE, encodeCart(family.id, [{ studentId: kidA, courseRunId: futureRunId }]));
    const res = await checkoutPOST(jsonReq('/svc/enroll/checkout', { provider: 'moyasar_mada' }));
    expect(res.status).toBe(200);
    const payment = await prisma.payment.findFirstOrThrow({ where: { familyId: family.id, status: 'paid' }, include: { items: true } });
    expect(payment.items[0].periodStart.toISOString()).toBe(futureStart.toISOString());
    expect(payment.items[0].periodEnd.toISOString()).toBe(addOneMonth(futureStart).toISOString());
    const enrollment = await prisma.enrollment.findUniqueOrThrow({ where: { studentId_courseRunId: { studentId: kidA, courseRunId: futureRunId } } });
    expect(enrollment.paidThrough?.toISOString()).toBe(addOneMonth(futureStart).toISOString());
  });
});

describe('renewal cap', () => {
  it('refuses to sell a month after the group has ended', async () => {
    const enrollment = await prisma.enrollment.create({
      data: { studentId: kidB, courseRunId: endingRunId, status: 'active', monthlyPriceSar: 1380, paidThrough: new Date(Date.now() + 10 * DAY) },
    });
    asFamily(family.id);
    const res = await renewPOST(jsonReq('/svc/account/renew', { enrollmentId: enrollment.id, provider: 'moyasar_mada' }));
    expect(res.status).toBe(409);
    expect((await res.json()).error).toBe('run_ended');
    expect(await prisma.payment.count({ where: { familyId: family.id, kind: 'renewal' } })).toBe(0);
  });
});

describe('receipts', () => {
  it('only exist for money received, and say VAT-inclusive / not a tax invoice', async () => {
    const pending = await prisma.payment.create({
      data: { familyId: family.id, kind: 'enrollment', provider: 'moyasar_mada', reference: `W1-PENDING-${RUN}`, status: 'initiated', subtotalSar: 1380, totalSar: 1380, simulated: false },
    });
    asFamily(family.id);
    const blocked = await receiptGET(new NextRequest(`http://test.local/svc/account/payments/${pending.id}/receipt`), { params: Promise.resolve({ id: String(pending.id) }) });
    expect(blocked.status).toBe(409);

    const paid = await prisma.payment.findFirstOrThrow({ where: { familyId: family.id, status: 'paid' } });
    for (const lang of ['ar', 'en']) {
      const ok = await receiptGET(new NextRequest(`http://test.local/svc/account/payments/${paid.id}/receipt?lang=${lang}`), { params: Promise.resolve({ id: String(paid.id) }) });
      expect(ok.status).toBe(200);
      const html = await ok.text();
      expect(html).toContain(lang === 'ar' ? 'ليس فاتورة ضريبية' : 'not a tax invoice');
      expect(html).toContain(lang === 'ar' ? 'شاملة ضريبة القيمة المضافة' : 'include 15% VAT');
    }
  });
});

describe('Moyasar invoice expiry and cancellation', () => {
  it('creates hosted invoices that expire before the 45-minute seat hold', async () => {
    vi.stubEnv('MOYASAR_SECRET_KEY', 'sk_live_synthetic_fake');
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ id: 'inv_w1', url: 'https://pay.example/inv_w1' }), { status: 201 }),
    );
    const before = Date.now();
    const res = await createPayment('moyasar_mada', 1950, 'FunAdemy test', { callbackUrl: 'https://funademy.io/svc/pay/return?x=1', orderRef: '1', consumer: { name: 'P', phone: '+966500000000', email: null } });
    expect(res.status).toBe('redirect');
    const body = JSON.parse(String(fetchSpy.mock.calls[0][1]?.body));
    const expiresAt = new Date(body.expired_at).getTime();
    expect(MOYASAR_INVOICE_TTL_MINUTES).toBeLessThan(45);
    expect(expiresAt - before).toBeGreaterThanOrEqual(MOYASAR_INVOICE_TTL_MINUTES * 60_000 - 5_000);
    expect(expiresAt - before).toBeLessThanOrEqual(MOYASAR_INVOICE_TTL_MINUTES * 60_000 + 5_000);
  });

  it('cancels the hosted invoice when the sweep expires a still-pending payment', async () => {
    vi.stubEnv('MOYASAR_SECRET_KEY', 'sk_live_synthetic_fake');
    const old = await prisma.payment.create({
      data: {
        familyId: family.id, kind: 'renewal', provider: 'moyasar_mada', reference: `inv_stale_${RUN}`, status: 'initiated',
        subtotalSar: 1380, totalSar: 1380, simulated: false, createdAt: new Date(Date.now() - 60 * 60_000),
      },
    });
    const calls: { url: string; method: string }[] = [];
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input);
      calls.push({ url, method: init?.method ?? 'GET' });
      if (url.endsWith('/cancel')) return new Response(JSON.stringify({ status: 'canceled' }), { status: 200 });
      return new Response(JSON.stringify({ id: old.reference, status: 'initiated', amount: 138000, currency: 'SAR', payments: [] }), { status: 200 });
    });
    await sweepStalePayments();
    expect((await prisma.payment.findUniqueOrThrow({ where: { id: old.id } })).status).toBe('expired');
    expect(calls).toContainEqual({ url: expect.stringContaining(`/v1/invoices/${old.reference}/cancel`), method: 'PUT' });
  });
});

describe('test credentials in production', () => {
  it('refuses a Moyasar test key and a Tamara sandbox base in production', () => {
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('MOYASAR_SECRET_KEY', 'sk_test_abc');
    vi.stubEnv('TAMARA_API_TOKEN', 'token');
    vi.stubEnv('TAMARA_API_BASE', 'https://api-sandbox.tamara.co');
    vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(moyasarLive()).toBe(false);
    expect(tamaraLive()).toBe(false);
    vi.stubEnv('MOYASAR_SECRET_KEY', 'sk_live_abc');
    vi.stubEnv('TAMARA_API_BASE', 'https://api.tamara.co');
    expect(moyasarLive()).toBe(true);
    expect(tamaraLive()).toBe(true);
  });

  it('still allows test credentials outside production', () => {
    vi.stubEnv('MOYASAR_SECRET_KEY', 'sk_test_abc');
    expect(moyasarLive()).toBe(true);
  });
});
