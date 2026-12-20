import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it, vi } from 'vitest';
import ArabicPage from '@/app/(ar)/programs/[slug]/page';
import EnglishPage from '@/app/en/programs/[slug]/page';
import { withTrialSeats } from '@/lib/trial-capacity';

vi.mock('@/lib/db', () => ({ prisma: { program: {
  findUnique: async () => program, findMany: async () => [],
} } }));
vi.mock('@/lib/program-pricing', () => ({ loadProgramPricing: async () => [] }));
vi.mock('@/lib/trial-capacity', () => ({ withTrialSeats: vi.fn() }));

vi.mock('@/components/SiteHeader', () => ({ SiteHeader: () => null }));
vi.mock('@/components/SiteFooter', () => ({ SiteFooter: () => null }));
vi.mock('@/components/WhatsAppFloat', () => ({ WhatsAppFloat: () => null }));

const program = {
  id: 1, slug: 'smartivo', kitCode: 'KIT', nameEn: 'Smartivo', nameAr: 'سمارتيفو',
  ageMin: 4, ageMax: 6, format: 'online' as const, color: '#123456', level: 1,
  taglineAr: '', taglineEn: '', descAr: '', descEn: '', coverImageUrl: null,
  buildsAr: [], buildsEn: [], termsAr: [], termsEn: [], position: 0,
  slots: [1, 0, 3].map((seatsLeft, weekday) => ({
    id: weekday + 1, programId: 1, weekday, time: `${17 + weekday}:00`, format: 'online' as const,
    location: null, capacity: 8, seatsLeft, active: true,
  })),
};
const props = { params: Promise.resolve({ slug: program.slug }) };

it.each([
  { lang: 'en', page: EnglishPage, message: 'Seat availability unconfirmed', times: ['5:00 PM', '6:00 PM', '7:00 PM'] },
  { lang: 'ar', page: ArabicPage, message: 'تعذّر تأكيد توفّر المقاعد', times: ['٥:٠٠ م', '٦:٠٠ م', '٧:٠٠ م'] },
] as const)('keeps times but hides stored positive and zero counts on lookup failure in $lang', async ({ page, message, times }) => {
  vi.mocked(withTrialSeats).mockRejectedValueOnce(new Error('availability unavailable'));
  const html = renderToStaticMarkup(await page(props));
  for (const time of times) expect(html).toContain(time);
  const seats = [...html.matchAll(/class="sched-seats\s*([^"]*)">([^<]*)</g)];
  expect(seats.map(match => [match[1], match[2]])).toEqual(times.map(() => ['unknown', message]));
});

it.each([
  { lang: 'en', page: EnglishPage, labels: ['1 seat left', 'Full - Waitlist', '3 seats left'] },
  { lang: 'ar', page: ArabicPage, labels: ['تبقّى مقعد واحد', 'مكتمل - قائمة انتظار', '٣ مقاعد متبقية'] },
] as const)('renders single, full and plural program slots in $lang', async ({ page, labels }) => {
  vi.mocked(withTrialSeats).mockResolvedValueOnce(program.slots);
  const html = renderToStaticMarkup(await page(props));
  const seats = [...html.matchAll(/class="sched-seats\s*([^"]*)">([^<]*)</g)];
  expect(seats.map(match => match[2])).toEqual(labels);
  expect(seats.map(match => match[1])).toEqual(['', 'full', '']);
});


it('keeps the counted date if the trial starts during the seat lookup', async () => {
  const start = new Date('2040-01-01T17:00:00+03:00');
  vi.useFakeTimers({ toFake: ['Date'] });
  try {
    vi.setSystemTime(start.getTime() - 1);
    vi.mocked(withTrialSeats).mockImplementationOnce(async () => {
      vi.setSystemTime(start);
      return program.slots;
    });
    const html = renderToStaticMarkup(await EnglishPage(props));
    expect(withTrialSeats).toHaveBeenCalledWith(program.slots, new Date(start.getTime() - 1));
    expect(html).toContain('Sunday, 1 January 2040 — 5:00 PM');
  } finally {
    vi.useRealTimers();
  }
});
