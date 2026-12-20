import { afterEach, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import ArabicPage from '@/app/(ar)/book/page';
import EnglishPage from '@/app/en/book/page';
import { bookDict } from '@/app/(ar)/book/dict';
import { formatTrialWhen } from '@/lib/trial-when';

const start = new Date('2040-01-01T17:00:00+03:00');
const program = { id: 1, slug: 'test', nameEn: 'Test', nameAr: 'تجربة', ageMin: 4, ageMax: 18 };
const slot = { id: 2, programId: 1, weekday: 0, time: '17:00', format: 'online', capacity: 4, seatsLeft: 4 };
vi.mock('@/lib/site-settings', () => ({ getSiteSettings: async () => ({ 'trial.familiesPerTime': 4 }) }));
vi.mock('@/lib/db', () => ({
  withDbRetry: (read: () => unknown) => read(),
  prisma: {
    program: { findMany: async () => [program] },
    scheduleSlot: { findMany: async () => [slot] },
    booking: { findMany: async () => {
      // One booking this week, none next week. The lookup finishes after kickoff.
      await Promise.resolve();
      vi.setSystemTime(start.getTime() + 1);
      return [{ id: 3, slotId: slot.id, program, phone: '0500000000', trialStartsAt: start }];
    } },
  },
}));
vi.mock('@/components/SiteHeader', () => ({ SiteHeader: () => null }));
vi.mock('@/components/SiteFooter', () => ({ SiteFooter: () => null }));
vi.mock('@/components/ContactBits', () => ({ SwitchGate: ({ children }: { children: unknown }) => children }));
vi.mock('@/components/SiteSettingsProvider', () => ({ useContact: () => ({}) }));
vi.mock('@/lib/analytics', () => ({ trackTrialStep: vi.fn() }));

// Seed BookingFlow at time selection, then verification, as in trial-booking-flow.test.ts.
const state = vi.hoisted(() => ({ values: [] as unknown[], verify: vi.fn(), pending: Promise.resolve() }));
vi.mock('react', async original => ({
  ...await original<typeof import('react')>(),
  useState: (initial: unknown) => [state.values.length ? state.values.shift() : initial, vi.fn()],
  useTransition: () => [false, (submit: () => Promise<void>) => { state.pending = submit(); }],
}));
vi.mock('@/components/account/AccountFlow', () => ({
  AccountFlow: ({ onAuthenticated }: { onAuthenticated: typeof state.verify }) => {
    state.verify = onAuthenticated;
    return null;
  },
}));

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it.each([{ lang: 'en', page: EnglishPage }, { lang: 'ar', page: ArabicPage }] as const)(
  'shows and submits the counted week when a lookup crosses kickoff ($lang)', async ({ lang, page }) => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(start.getTime() - 1);
    const view = await page({ searchParams: Promise.resolve({}) });
    expect(Date.now()).toBeGreaterThan(start.getTime());
    state.values = [3, program.id, 'online', slot.id];
    const html = renderToStaticMarkup(view);
    expect(html).toContain(formatTrialWhen(start, lang));
    expect(html).toContain(bookDict[lang].seatsLeft(3));

    const post = vi.fn(async (_url: string, _init: RequestInit) => Response.json({ error: 'slot_unavailable' }, { status: 409 }));
    vi.stubGlobal('fetch', post);
    const details = { parentName: 'Parent', childFirstName: 'Child', childBirthYear: '2032', email: '', contactConsent: true };
    state.values = [5, program.id, 'online', slot.id, null, details, null];
    expect(renderToStaticMarkup(view)).toContain(formatTrialWhen(start, lang));
    state.verify({ phone: '0500000001', parentName: 'Parent' });
    await state.pending;
    expect(post).toHaveBeenCalledOnce();
    expect(JSON.parse(String(post.mock.calls[0][1].body))).toMatchObject({ slotId: slot.id, nextStartsAt: start.toISOString() });
  },
);
