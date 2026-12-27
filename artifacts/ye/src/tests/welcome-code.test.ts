/**
 * Owner, 20 Dec 2026: at the FIRST checkout the monthly fee shows its original
 * price (2,680 SAR) crossed out and the code WELCOME is applied automatically,
 * down to each group's own price (1,380). The kit is added as before; monthly
 * renewals show the group price with no code.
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
import { CART_COOKIE, encodeCart, priceCart } from '@/lib/cart';
import { clearSiteSettingsCache, updateSiteSettings } from '@/lib/site-settings';
import { POST as checkoutPOST } from '@/app/(ar)/svc/enroll/checkout/route';
import { GET as receiptGET } from '@/app/(ar)/svc/account/payments/[id]/receipt/route';

const RUN = `wc-${Date.now()}-${Math.floor(Math.random() * 1e6)}`;
const DAY = 86_400_000;
const jsonReq = (url: string, body?: unknown) =>
  new NextRequest(`http://test.local${url}`, {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body ?? {}),
  });
const ADDRESS = {
  recipientName: 'أم سارة', recipientPhone: '0555123456', city: 'جدة', district: 'حي الروضة',
  addressLine: 'شارع الأمير سلطان، مبنى 12', nationalAddressCode: 'JEDA1234', postalCode: '23435',
};

let programId: number;
let onlineRunId: number;
let familyId: number;
let kids: number[] = [];

async function setWelcome(on: boolean) {
  const r = await updateSiteSettings({ 'offer.welcomeOn': on }, 'test');
  if (!r.ok) throw new Error('settings');
  clearSiteSettingsCache();
}

beforeAll(async () => {
  await prisma.siteSetting.deleteMany({ where: { key: { in: ['offer.welcomeOn', 'offer.listPriceSar', 'offer.welcomeCode'] } } });
  clearSiteSettingsCache();
  const program = await prisma.program.create({
    data: {
      slug: `wc-${RUN}`, kitCode: 'KIT-WC', nameEn: 'Welcome Program', nameAr: 'برنامج', ageMin: 4, ageMax: 14, format: 'online',
      color: '#1c54cb', level: 1, taglineEn: 't', taglineAr: 'ت', descEn: 'd', descAr: 'د', buildsEn: [], buildsAr: [], termsEn: [], termsAr: [],
    },
  });
  programId = program.id;
  const start = new Date(Date.UTC(new Date().getUTCFullYear() + 1, 0, 3));
  onlineRunId = (await prisma.courseRun.create({
    data: {
      programId, startDate: start, endDate: new Date(start.getTime() + 150 * DAY), weekday: 0, time: '17:00',
      format: 'online', capacity: 8, seatsLeft: 8, monthlyPriceSar: 1380, kitFeeSar: 570,
    },
  })).id;
  const f = await prisma.family.create({
    data: {
      phone: `+9665${String(Math.floor(10_000_000 + Math.random() * 89_999_999))}`, parentName: `WC ${RUN}`,
      students: { create: [{ firstName: 'A', birthYear: new Date().getFullYear() - 8 }, { firstName: 'B', birthYear: new Date().getFullYear() - 9 }] },
    },
    include: { students: { orderBy: { id: 'asc' } } },
  });
  familyId = f.id;
  kids = f.students.map((s) => s.id);
});

afterAll(async () => {
  await prisma.siteSetting.deleteMany({ where: { key: { in: ['offer.welcomeOn', 'offer.listPriceSar', 'offer.welcomeCode'] } } });
  clearSiteSettingsCache();
  await prisma.kitShipment.deleteMany({ where: { familyId } });
  await prisma.payment.deleteMany({ where: { familyId } });
  await prisma.program.deleteMany({ where: { id: programId } });
  await prisma.family.deleteMany({ where: { id: familyId } });
});

afterEach(() => cookieJar.clear());

describe('WELCOME code at the first checkout', () => {
  it('is off by default: plain group prices, no code and no crossed-out price', async () => {
    const cart = await priceCart(familyId, [{ studentId: kids[0], courseRunId: onlineRunId }]);
    expect(cart.promoCode).toBeNull();
    expect(cart.promoSar).toBe(0);
    expect(cart.items[0]).toMatchObject({ listSar: 1380, promoSar: 0, baseSar: 1380, kitSar: 570, totalSar: 1950 });
  });

  it('when the owner switches it on: 2,680 crossed out, WELCOME takes it to the group price, kit and sibling rules unchanged', async () => {
    await setWelcome(true);
    const cart = await priceCart(familyId, kids.map((studentId) => ({ studentId, courseRunId: onlineRunId })));
    expect(cart.promoCode).toBe('WELCOME');
    expect(cart.items.map((i) => ({ list: i.listSar, promo: i.promoSar, base: i.baseSar, kit: i.kitSar, total: i.totalSar }))).toEqual([
      { list: 2680, promo: 1300, base: 1380, kit: 570, total: 1950 },
      { list: 2680, promo: 1300, base: 1380, kit: 570, total: 1242 + 570 },
    ]);
    expect(cart.promoSar).toBe(2600);
    // The amount to pay does not change: same totals as before the code existed.
    expect(cart).toMatchObject({ subtotalSar: 2 * 1380 + 2 * 570, discountSar: 138, totalSar: 1950 + 1812 });
  });

  it('stores original price, code and sibling discount on the payment, and the receipt names the code', async () => {
    cookieJar.set(FAMILY_COOKIE, familyToken(familyId));
    cookieJar.set(CART_COOKIE, encodeCart(familyId, [{ studentId: kids[0], courseRunId: onlineRunId }]));
    const res = await checkoutPOST(jsonReq('/svc/enroll/checkout', { provider: 'moyasar_mada', delivery: ADDRESS }));
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ totalSar: 1950, discountSar: 1300 });
    const payment = await prisma.payment.findFirstOrThrow({ where: { familyId, status: 'paid' }, include: { items: true } });
    expect(payment).toMatchObject({ subtotalSar: 2680 + 570, discountSar: 1300, totalSar: 1950 });
    expect(payment.items[0]).toMatchObject({ baseSar: 1380, kitFeeSar: 570, totalSar: 1950 });

    const ar = await (await receiptGET(new NextRequest(`http://test.local/svc/account/payments/${payment.id}/receipt`), { params: Promise.resolve({ id: String(payment.id) }) })).text();
    expect(ar).toContain('كود الخصم WELCOME');
    expect(ar).toContain('−1300 SAR');
    expect(ar).toContain('3250 SAR');
    expect(ar).toContain('1950 SAR');
    expect(ar).not.toContain('خصم الأشقاء');
  });

  it('can be switched off by the owner: plain group prices, no code', async () => {
    await setWelcome(false);
    try {
      const cart = await priceCart(familyId, [{ studentId: kids[1], courseRunId: onlineRunId }]);
      expect(cart.promoCode).toBeNull();
      expect(cart.promoSar).toBe(0);
      expect(cart.items[0]).toMatchObject({ listSar: 1380, promoSar: 0, baseSar: 1380 });
    } finally {
      await setWelcome(true);
    }
  });

  it('never makes a group dearer: a group priced above the original price gets no code', async () => {
    const pricey = await prisma.courseRun.create({
      data: {
        programId, startDate: new Date(), endDate: new Date(Date.now() + 90 * DAY), weekday: 3, time: '18:00',
        format: 'online', capacity: 8, seatsLeft: 8, monthlyPriceSar: 3000, kitFeeSar: 0,
      },
    });
    const cart = await priceCart(familyId, [{ studentId: kids[1], courseRunId: pricey.id }]);
    expect(cart.items[0]).toMatchObject({ listSar: 3000, promoSar: 0, baseSar: 3000 });
    expect(cart.promoCode).toBeNull();
  });
});
