import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it, vi } from 'vitest';
import { prisma } from '@/lib/db';
import { trialMinutes } from '@/lib/trial-capacity';
import * as settings from '@/lib/site-settings';
import ArabicPage from '@/app/(ar)/programs/[slug]/page';
import EnglishPage from '@/app/en/programs/[slug]/page';
import { ProgramDetail } from '@/app/(ar)/programs/[slug]/ProgramDetail';

vi.mock('@/components/SiteHeader', () => ({ SiteHeader: () => null }));
vi.mock('@/components/SiteFooter', () => ({ SiteFooter: () => null }));
vi.mock('@/components/WhatsAppFloat', () => ({ WhatsAppFloat: () => null }));

const program = {
  slug: 'smartivo', kitCode: 'KIT', nameEn: 'Smartivo', nameAr: 'سمارتيفو',
  ageMin: 4, ageMax: 6, format: 'online' as const, color: '#123456', level: 1,
  taglineAr: '', taglineEn: '', descAr: '', descEn: '', coverImageUrl: null,
  buildsAr: [], buildsEn: [], termsAr: [], termsEn: [], position: 0,
};

const locales = [
  { lang: 'en', page: EnglishPage, unconfirmed: 'Seat availability unconfirmed', labels: ['1 seat left', 'Full - Waitlist', '3 seats left'] },
  { lang: 'ar', page: ArabicPage, unconfirmed: 'تعذّر تأكيد توفّر المقاعد', labels: ['تبقّى مقعد واحد', 'مكتمل - قائمة انتظار', '٣ مقاعد متبقية'] },
] as const;

it.each(locales)('shares the teacher across overlapping programs on the $lang page', async ({ page, labels }) => {
  const slug = `shared-trial-${crypto.randomUUID()}`;
  const otherSlug = `earlier-${slug}`;
  const start = new Date('2040-01-01T16:30:00+03:00'); // Sunday in Riyadh
  const duration = trialMinutes(otherSlug);
  expect(duration).toBeGreaterThan(30);
  const endMinutes = 16 * 60 + 30 + duration;
  const nextTime = [Math.floor(endMinutes / 60), endMinutes % 60]
    .map(part => String(part).padStart(2, '0')).join(':');
  const slot = { weekday: 0, format: 'online' as const, capacity: 8, seatsLeft: 8 };
  const [earlier, displayed] = await prisma.$transaction([
    prisma.program.create({
      data: { ...program, slug: otherSlug, slots: { create: { ...slot, time: '16:30' } } },
      include: { slots: true },
    }),
    prisma.program.create({
      data: { ...program, slug, slots: { create: ['17:00', nextTime].map(time => ({ ...slot, time })) } },
    }),
  ]);
  try {
    await prisma.booking.create({ data: {
      programId: earlier.id, slotId: earlier.slots[0].id, trialStartsAt: start,
      parentName: 'Parent', phone: '0500000000', childFirstName: 'Child',
      childBirthYear: 2035, neighborhood: 'riyadh',
    } });
    vi.spyOn(settings, 'getSiteSettings').mockResolvedValue({
      ...await settings.getSiteSettings(), 'trial.familiesPerTime': 1,
    });
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(start.getTime() - 1000);
    const html = renderToStaticMarkup(await page({ params: Promise.resolve({ slug }) }));
    const seats = [...html.matchAll(/class="sched-seats\s*([^"]*)">([^<]*)</g)];
    expect(seats.map(match => match.slice(1))).toEqual([['full', labels[1]], ['', labels[0]]]);
  } finally {
    vi.useRealTimers();
    vi.restoreAllMocks();
    await prisma.booking.deleteMany({ where: { programId: earlier.id } });
    await prisma.program.deleteMany({ where: { id: { in: [earlier.id, displayed.id] } } });
  }
});

it.each(locales)('renders single, full and plural program slots in $lang', ({ lang, labels }) => {
  const html = renderToStaticMarkup(createElement(ProgramDetail, {
    lang, prevProg: null, nextProg: null, pricingRuns: [],
    program: {
      ...program, id: 1,
      slots: [1, 0, 3].map((seatsLeft, weekday) => ({
        id: weekday + 1, programId: 1, weekday, time: '17:00', format: 'online' as const,
        nextStartsAt: new Date(Date.UTC(2040, 0, 1 + weekday, 14)),
        location: null, capacity: 8, seatsLeft, active: true,
      })),
    },
  }));
  const seats = [...html.matchAll(/class="sched-seats\s*([^"]*)">([^<]*)</g)];
  expect(seats.map(match => match[2])).toEqual(labels);
  expect(seats.map(match => match[1])).toEqual(['', 'full', '']);
});

it.each(locales)('shows the Riyadh new year and reopens the weekly trial after its start in $lang', async ({ page, labels, lang }) => {
  const slug = `weekly-trial-${crypto.randomUUID()}`;
  const stored = await prisma.program.create({
    data: {
      ...program, slug,
      // Keep the legacy counter at zero even when next Sunday opens.
      slots: { create: { weekday: 0, time: '00:15', format: 'online', capacity: 1, seatsLeft: 0 } },
    },
    include: { slots: true },
  });
  const programId = stored.id;
  const start = new Date('2039-12-31T21:15:00Z'); // Sunday, 1 January 2040 at 00:15 in Riyadh
  const [firstSunday, nextSunday] = lang === 'ar'
    ? ['الأحد، ١ يناير ٢٠٤٠ — ١٢:١٥ ص', 'الأحد، ٨ يناير ٢٠٤٠ — ١٢:١٥ ص']
    : ['Sunday, 1 January 2040 — 12:15 AM', 'Sunday, 8 January 2040 — 12:15 AM'];
  try {
    await prisma.booking.create({ data: {
      programId, slotId: stored.slots[0].id, trialStartsAt: start,
      parentName: 'Parent', phone: '0500000000', childFirstName: 'Child',
      childBirthYear: 2035, neighborhood: 'riyadh',
    } });
    vi.useFakeTimers({ toFake: ['Date'] });
    async function scheduleAt(time: number, expected: string) {
      vi.setSystemTime(time);
      const html = renderToStaticMarkup(await page({ params: Promise.resolve({ slug }) }));
      expect(html.match(/<time class="sched-time"[^>]*>([^<]*)<\/time>/)?.[1]).toBe(expected);
      return [...html.matchAll(/class="sched-seats\s*([^"]*)">([^<]*)</g)].map(match => match.slice(1));
    }
    expect(await scheduleAt(start.getTime() - 1, firstSunday)).toEqual([['full', labels[1]]]);
    expect(await scheduleAt(start.getTime(), nextSunday)).toEqual([['', labels[0]]]);
  } finally {
    vi.useRealTimers();
    await prisma.booking.deleteMany({ where: { programId } });
    await prisma.program.delete({ where: { id: programId } });
  }
});

it.each(locales)('hides legacy trial counts during a lookup failure and recovers in $lang', async ({ page, unconfirmed, labels }) => {
  const slug = `trial-failure-${crypto.randomUUID()}`;
  const stored = await prisma.program.create({
    data: {
      ...program, slug,
      slots: { create: [0, 3].map((seatsLeft, weekday) => ({
        weekday, time: '17:00', format: 'online' as const, capacity: 1, seatsLeft,
      })) },
    },
  });
  const lookup = vi.spyOn(prisma.booking, 'findMany');
  async function schedule() {
    const html = renderToStaticMarkup(await page({ params: Promise.resolve({ slug }) }));
    return [...html.matchAll(/class="sched-seats\s*([^"]*)">([^<]*)</g)].map(match => match.slice(1));
  }
  try {
    lookup.mockRejectedValueOnce(new Error('Trial lookup unavailable'));
    expect(await schedule()).toEqual([['unknown', unconfirmed], ['unknown', unconfirmed]]);
    // Other programs share the family limit, so recover with no overlapping bookings.
    lookup.mockResolvedValueOnce([]);
    expect(await schedule()).toEqual([['', labels[0]], ['', labels[0]]]);
  } finally {
    lookup.mockRestore();
    await prisma.program.delete({ where: { id: stored.id } });
  }
});
