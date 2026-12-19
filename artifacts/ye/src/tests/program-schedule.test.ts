import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it, vi } from 'vitest';
import { ProgramDetail } from '@/app/(ar)/programs/[slug]/ProgramDetail';

vi.mock('@/components/SiteHeader', () => ({ SiteHeader: () => null }));
vi.mock('@/components/SiteFooter', () => ({ SiteFooter: () => null }));
vi.mock('@/components/WhatsAppFloat', () => ({ WhatsAppFloat: () => null }));

it.each([
  { lang: 'en', labels: ['1 seat left', 'Full - Waitlist', '3 seats left'] },
  { lang: 'ar', labels: ['تبقّى مقعد واحد', 'مكتمل - قائمة انتظار', '٣ مقاعد متبقية'] },
] as const)('renders single, full and plural program slots in $lang', ({ lang, labels }) => {
  const html = renderToStaticMarkup(createElement(ProgramDetail, {
    lang, prevProg: null, nextProg: null, pricingRuns: [],
    program: {
      id: 1, slug: 'smartivo', kitCode: 'KIT', nameEn: 'Smartivo', nameAr: 'سمارتيفو',
      ageMin: 4, ageMax: 6, format: 'online', color: '#123456', level: 1,
      taglineAr: '', taglineEn: '', descAr: '', descEn: '', coverImageUrl: null,
      buildsAr: [], buildsEn: [], termsAr: [], termsEn: [], position: 0,
      slots: [1, 0, 3].map((seatsLeft, weekday) => ({
        id: weekday + 1, programId: 1, weekday, time: '17:00', format: 'online' as const,
        location: null, capacity: 8, seatsLeft, active: true,
      })),
    },
  }));
  const seats = [...html.matchAll(/class="sched-seats\s*([^"]*)">([^<]*)</g)];
  expect(seats.map(match => match[2])).toEqual(labels);
  expect(seats.map(match => match[1])).toEqual(['', 'full', '']);
});
