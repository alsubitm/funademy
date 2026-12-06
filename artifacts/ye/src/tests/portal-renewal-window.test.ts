/**
 * Parent portal renewals (owner decisions, 6 Dec 2026), rendered from the
 * real database:
 * - the renew / pay button appears only from 7 days before paidThrough, during
 *   the grace days and while paused; otherwise «مدفوع حتى …»;
 * - a paused child has no classes or class link, the parent sees why, the
 *   amount, until when the seat is kept, and «جدّد لإعادة التفعيل».
 */
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createElement, isValidElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

// Client-only pieces (router, browser effects) are stubbed; the props are what matter.
vi.mock('@/components/portal/RenewButton', () => ({
  RenewButton: (p: { enrollmentId: number; amountSar: number; label?: string }) =>
    createElement('button', { 'data-renew': p.enrollmentId, 'data-amount': p.amountSar }, p.label ?? 'تجديد / دفع'),
}));
vi.mock('@/components/portal/MakeupButton', () => ({ MakeupButton: () => null }));

import { prisma } from '@/lib/db';
import { PortalView } from '@/components/portal/PortalView';
import { payWindowOpensAt } from '@/lib/billing';

const TAG = `ptl2-${Date.now()}-${Math.floor(Math.random() * 1e6)}`;
const DAY = 86_400_000;
const MEET = 'https://meet.google.com/abc-defg-hij';
let programId: number;
let runId: number;
const familyIds: number[] = [];

async function resolveServerChildren(node: ReactNode): Promise<ReactNode> {
  if (Array.isArray(node)) return Promise.all(node.map(resolveServerChildren));
  if (!isValidElement<{ children?: ReactNode }>(node)) return node;
  if (typeof node.type === 'function' && node.type.constructor.name === 'AsyncFunction') {
    return resolveServerChildren(await (node.type as (props: unknown) => Promise<ReactNode>)(node.props));
  }
  if (!node.props.children) return node;
  return createElement(node.type, { ...node.props, key: node.key }, await resolveServerChildren(node.props.children));
}

async function portalFor(paidThrough: Date, status: 'active' | 'paused', lang: 'ar' | 'en' = 'ar') {
  const family = await prisma.family.create({
    data: {
      phone: `+9665${String(Math.floor(10_000_000 + Math.random() * 89_999_999))}`, parentName: `Parent ${TAG}`,
      students: { create: [{ firstName: 'Layan', birthYear: 2018 }] },
    },
    include: { students: true },
  });
  familyIds.push(family.id);
  const enrollment = await prisma.enrollment.create({
    data: { studentId: family.students[0].id, courseRunId: runId, status, monthlyPriceSar: 1380, startedAt: new Date(Date.now() - 40 * DAY), paidThrough },
  });
  const html = renderToStaticMarkup(await resolveServerChildren(await PortalView({ lang, familyId: family.id })) as never);
  return { html, enrollmentId: enrollment.id };
}

beforeAll(async () => {
  programId = (await prisma.program.create({
    data: {
      slug: TAG, kitCode: 'KIT-T', nameEn: 'Portal Programme', nameAr: 'برنامج', ageMin: 4, ageMax: 14, format: 'online',
      color: '#123456', level: 1, taglineEn: 't', taglineAr: 'ت', descEn: 'd', descAr: 'د',
      buildsEn: [], buildsAr: [], termsEn: [], termsAr: [],
    },
  })).id;
  const run = await prisma.courseRun.create({
    data: {
      programId, startDate: new Date(Date.now() - 60 * DAY), endDate: new Date(Date.now() + 120 * DAY), weekday: 0, time: '17:00',
      format: 'online', capacity: 8, seatsLeft: 3, monthlyPriceSar: 1380, kitFeeSar: 570, meetingUrl: MEET,
    },
  });
  runId = run.id;
  // A class later today with a Meet link: only enrolled, non-paused children may see it.
  await prisma.classSession.create({ data: { courseRunId: runId, date: new Date(Date.now() + 2 * 3600_000), meetingUrl: MEET } });
});

afterAll(async () => {
  await prisma.family.deleteMany({ where: { id: { in: familyIds } } });
  await prisma.program.deleteMany({ where: { id: programId } });
});

describe('portal pay button window', () => {
  it('shows «مدفوع حتى …» and no pay button more than 7 days before the month ends', async () => {
    const paidThrough = new Date(Date.now() + 20 * DAY);
    const { html, enrollmentId } = await portalFor(paidThrough, 'active');
    expect(html).not.toContain('data-testid="portal-renewal-alert"');
    expect(html).not.toContain('data-renew=');
    const until = html.match(new RegExp(`data-testid="portal-paid-until-${enrollmentId}"[^>]*>([\\s\\S]*?)</span>`))![1];
    expect(until).toContain('مدفوع حتى');
    expect(until).toContain('زر الدفع يظهر من');
    const opens = payWindowOpensAt(paidThrough).toLocaleDateString('en-GB', { day: '2-digit', month: '2-digit', year: 'numeric' })
      .replace(/\d/g, (d) => '٠١٢٣٤٥٦٧٨٩'[Number(d)]);
    expect(until).toContain(opens);
    expect(html).toContain(MEET); // active and paid: today's class link is shown
  });

  it('shows the banner with the end date and amount, and the pay button, inside the 7 days', async () => {
    const { html, enrollmentId } = await portalFor(new Date(Date.now() + 5 * DAY), 'active');
    expect(html).toContain('data-testid="portal-renewal-alert"');
    expect(html).toContain('اشتراك ينتهي قريباً');
    expect(html).toContain('ينتهي الاشتراك في');
    expect(html).toContain('المبلغ: ١٣٨٠ ريال');
    expect(html.match(new RegExp(`data-renew="${enrollmentId}"`, 'g'))?.length).toBe(2); // banner + subscriptions
    expect(html).not.toContain(`data-testid="portal-paid-until-${enrollmentId}"`);
  });

  it('during the grace days says until when classes continue', async () => {
    const { html, enrollmentId } = await portalFor(new Date(Date.now() - 2 * DAY), 'active');
    expect(html).toContain('انتهى الاشتراك — جدّد خلال أيام السماح');
    expect(html).toContain('تستمر الحصص حتى');
    expect(html).toContain(`data-renew="${enrollmentId}"`);
    expect(html).toContain(MEET); // classes continue during grace
  });
});

describe('portal while paused', () => {
  it('explains the pause, hides classes and the class link, and offers «جدّد لإعادة التفعيل»', async () => {
    const { html, enrollmentId } = await portalFor(new Date(Date.now() - 9 * DAY), 'paused');
    expect(html).toContain('الاشتراك موقوف — جدّد لإعادة التفعيل');
    expect(html).toContain('لم يُجدَّد الاشتراك خلال ٧ أيام من انتهائه');
    expect(html).toContain('نحتفظ بالمقعد حتى');
    expect(html).toContain('المبلغ: ١٣٨٠ ريال');
    expect(html).toContain('data-testid="text-portal-paused"');
    expect(html).not.toContain('لا توجد جلسات قادمة حالياً'); // the pause note replaces "no classes yet"
    const buttons = [...html.matchAll(new RegExp(`<button data-renew="${enrollmentId}"[^>]*>([^<]*)</button>`, 'g'))].map((m) => m[1]);
    expect(buttons).toEqual(['جدّد لإعادة التفعيل', 'جدّد لإعادة التفعيل']);
    expect(html).not.toContain(MEET);
    expect(html).not.toContain('data-testid="link-portal-join"');
  });

  it('after the seat hold says renewal depends on a free seat (English too)', async () => {
    const ar = await portalFor(new Date(Date.now() - 16 * DAY), 'paused');
    expect(ar.html).toContain('حسب توفر المقاعد');
    const en = await portalFor(new Date(Date.now() - 9 * DAY), 'paused', 'en');
    expect(en.html).toContain('Subscription paused — renew to reactivate');
    expect(en.html).toContain('We keep the seat until');
    expect(en.html).toContain('>Renew to reactivate</button>');
  });

  it('a pause by staff while still paid shows no renewal banner or pay button', async () => {
    const { html, enrollmentId } = await portalFor(new Date(Date.now() + 15 * DAY), 'paused');
    expect(html).not.toContain('data-testid="portal-renewal-alert"');
    expect(html).not.toContain(`data-renew="${enrollmentId}"`);
    expect(html).toContain('الاشتراك موقوف مؤقتاً من الإدارة');
    expect(html).not.toContain(MEET);
  });
});
