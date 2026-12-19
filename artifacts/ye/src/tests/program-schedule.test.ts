import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it, vi } from 'vitest';
import { formatTrialWhen } from '@/lib/trial-when';
import { prisma } from '@/lib/db';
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
  { lang: 'en', page: EnglishPage, labels: ['1 seat left', 'Full - Waitlist', '3 seats left'] },
  { lang: 'ar', page: ArabicPage, labels: ['تبقّى مقعد واحد', 'مكتمل - قائمة انتظار', '٣ مقاعد متبقية'] },
] as const;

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

it.each(locales)('reopens the weekly trial on the $lang program page after its start', async ({ page, labels, lang }) => {
  const slug = `weekly-trial-${crypto.randomUUID()}`;
  const stored = await prisma.program.create({
    data: {
      ...program, slug,
      // Keep the legacy counter at zero even when next Sunday opens.
      slots: { create: { weekday: 0, time: '17:00', format: 'online', capacity: 1, seatsLeft: 0 } },
    },
    include: { slots: true },
  });
  const programId = stored.id;
  const start = new Date('2040-01-01T17:00:00+03:00'); // Sunday in Riyadh
  try {
    await prisma.booking.create({ data: {
      programId, slotId: stored.slots[0].id, trialStartsAt: start,
      parentName: 'Parent', phone: '0500000000', childFirstName: 'Child',
      childBirthYear: 2035, neighborhood: 'riyadh',
    } });
    vi.useFakeTimers({ toFake: ['Date'] });
    async function scheduleAt(time: number, expected: Date) {
      vi.setSystemTime(time);
      const html = renderToStaticMarkup(await page({ params: Promise.resolve({ slug }) }));
      expect(html).toContain(formatTrialWhen(expected, lang));
      return [...html.matchAll(/class="sched-seats\s*([^"]*)">([^<]*)</g)].map(match => match.slice(1));
    }
    expect(await scheduleAt(start.getTime() - 1, start)).toEqual([['full', labels[1]]]);
    expect(await scheduleAt(start.getTime(), new Date('2040-01-08T17:00:00+03:00'))).toEqual([['', labels[0]]]);
  } finally {
    vi.useRealTimers();
    await prisma.booking.deleteMany({ where: { programId } });
    await prisma.program.delete({ where: { id: programId } });
  }
});
