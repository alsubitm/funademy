/**
 * Admin screens for the online-only January 2027 term (panels batch 1):
 * - the "new group" form defaults to online, 8 seats, no venue;
 * - الحجوزات shows the trial's Meet link and a WhatsApp button;
 * - instructor assignment names each group by programme + day + time.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

// Seed component state by useState call order (no browser effects or fetches).
const state = vi.hoisted(() => ({ values: [] as unknown[], index: 0 }));
vi.mock('react', async (original) => {
  const react = await original<typeof import('react')>();
  return {
    ...react,
    useState: (initial: unknown) => {
      const index = state.index++;
      const value = index < state.values.length && state.values[index] !== undefined
        ? state.values[index]
        : typeof initial === 'function' ? (initial as () => unknown)() : initial;
      return [value, vi.fn()];
    },
  };
});
const list = vi.hoisted(() => ({ data: null as unknown }));
vi.mock('@/components/admin/useAdminQuery', () => ({
  useAdminSearch: () => new URLSearchParams(),
  useAdminList: () => ({ data: list.data, loading: false, error: null, refresh: vi.fn() }),
  adminListQuery: () => '',
  pick: (_p: URLSearchParams, _k: string, _a: readonly string[], fallback: string) => fallback,
  setAdminParams: vi.fn(),
  emptyPagination: { total: 0, matching: 0, previousCursor: null, nextCursor: null },
}));
vi.mock('@/components/admin/MeetLinksButton', () => ({ MeetLinksButton: () => null }));
vi.mock('@/components/admin/TimetableBuilder', () => ({ TimetableBuilder: () => null }));
vi.mock('@/components/instructor/LiveSessions', () => ({ LiveSessions: () => null }));

import { RunsTab } from '@/components/admin/RunsTab';
import { BookingsTab, bookingWhatsAppUrl } from '@/components/admin/BookingsTab';
import { InstructorsTab } from '@/components/admin/InstructorsTab';
import { NEW_RUN_DEFAULTS, showsLocationField } from '@/lib/run-defaults';

function render(element: ReturnType<typeof createElement>, values: unknown[] = []) {
  state.values = values;
  state.index = 0;
  return renderToStaticMarkup(element);
}
afterEach(() => { state.values = []; state.index = 0; list.data = null; });

const programs = [
  { id: 3, nameAr: 'تحدي المكعبات', nameEn: 'Bricks Challenge' },
  { id: 5, nameAr: 'غاليليو تكنيك', nameEn: 'Galileo Technic' },
];

describe('new group form (RunsTab) — online defaults', () => {
  it('has online-only defaults: online, 8 seats, no venue, Meet placeholder', () => {
    expect(NEW_RUN_DEFAULTS.format).toBe('online');
    expect(NEW_RUN_DEFAULTS.capacity).toBe('8');
    expect(NEW_RUN_DEFAULTS.location).toBe('');
    expect(NEW_RUN_DEFAULTS.kitFeeSar).toBe('570');
    expect(NEW_RUN_DEFAULTS.meetingUrlPlaceholder).toMatch(/^https:\/\/meet\.google\.com\//);
    expect(showsLocationField('online')).toBe(false);
    expect(showsLocationField('in_person')).toBe(true);
  });

  it('opens on online with 8 seats and no location field', () => {
    list.data = { runs: [], pagination: { total: 0, matching: 0, previousCursor: null, nextCursor: null } };
    // useState order: submitting, showForm → open the create form.
    const html = render(createElement(RunsTab, { programs }), [false, true]);
    const format = html.match(/<select[^>]*data-testid="select-new-run-format"[^>]*>([\s\S]*?)<\/select>/)![1];
    expect(format).toMatch(/<option value="online" selected="">/);
    expect(format).not.toMatch(/<option value="in_person" selected="">/);
    expect(html).toMatch(/<input type="number"[^>]*value="8"/);
    expect(html).not.toContain('مثال: مدرسة');
    expect(html).not.toContain('zoom.us');
    expect(html).toContain('https://meet.google.com/abc-defg-hij');
    // Programmes are listed by their English e² names.
    expect(html).toContain('>Bricks Challenge</option>');
    expect(html).not.toContain('>تحدي المكعبات</option>');
  });
});

const booking = (over: Record<string, unknown> = {}) => ({
  id: 41, childFirstName: 'ليان', parentName: 'سارة العتيبي', phone: '0551234567', email: null,
  converted: false, status: 'new', contactConsentAt: '2026-12-05T10:00:00.000Z', contactChannel: 'phone',
  program: { nameAr: 'تحدي المكعبات', nameEn: 'Bricks Challenge' }, slot: { format: 'online' },
  trialStartsAt: '2026-12-08T14:00:00.000Z', nextAction: 'تذكير قبل الحصة', nextActionAt: null,
  communications: [], assignedTo: 'فريق القبول', trialAttendance: 'pending', enrollmentUrl: '/enroll',
  appointment: { meetUrl: 'https://meet.google.com/trl-demo-xyz' },
  ...over,
});
const bookingsData = (rows: unknown[]) => ({
  bookings: rows, programs, metrics: null,
  pagination: { total: rows.length, matching: rows.length, previousCursor: null, nextCursor: null },
});

describe('admin الحجوزات — trial Meet link and WhatsApp', () => {
  it('shows the Meet link and a WhatsApp button with the prefilled Arabic message', () => {
    list.data = bookingsData([booking()]);
    const html = render(createElement(BookingsTab));
    expect(html).toContain('href="https://meet.google.com/trl-demo-xyz"');
    expect(html).toContain('أونلاين عبر Google Meet');
    expect(html).toContain('الثلاثاء، ٨ ديسمبر ٢٠٢٦ — ٥:٠٠ م');
    const wa = html.match(/<a href="([^"]+)"[^>]*data-testid="link-booking-whatsapp-41"/);
    expect(wa).not.toBeNull();
    const url = new URL(wa![1].replaceAll('&amp;', '&'));
    expect(`${url.origin}${url.pathname}`).toBe('https://wa.me/966551234567');
    const text = url.searchParams.get('text')!;
    for (const part of ['ليان', 'Bricks Challenge', 'الثلاثاء، ٨ ديسمبر ٢٠٢٦ — ٥:٠٠ م', 'بتوقيت الرياض', 'https://meet.google.com/trl-demo-xyz']) {
      expect(text).toContain(part);
    }
    expect(html).toContain('<bdi>Bricks Challenge</bdi>');
  });

  it('hides WhatsApp without contact consent and says when the Meet link is missing', () => {
    list.data = bookingsData([booking({ contactConsentAt: null, appointment: null })]);
    const html = render(createElement(BookingsTab));
    expect(html).not.toContain('link-booking-whatsapp-41');
    expect(html).toContain('لم يُنشأ رابط Meet بعد');
  });

  it('builds the same link the button uses', () => {
    expect(bookingWhatsAppUrl(booking() as never)).toMatch(/^https:\/\/wa\.me\/966551234567\?text=/);
    expect(bookingWhatsAppUrl(booking({ phone: 'n/a' }) as never)).toBeNull();
  });
});

describe('instructor assignment (admin المدرّبون) — groups named by day and time', () => {
  const runs = [
    { id: 10, title: 'دفعة يناير ٢٠٢٧', program: 'Bricks Challenge', titleAr: 'دفعة يناير ٢٠٢٧', weekday: 0, time: '17:00', format: 'online', active: true, startDate: '2027-01-03T00:00:00.000Z' },
    { id: 11, title: 'دفعة يناير ٢٠٢٧', program: 'Bricks Challenge', titleAr: 'دفعة يناير ٢٠٢٧', weekday: 2, time: '17:00', format: 'online', active: true, startDate: '2027-01-05T00:00:00.000Z' },
  ];
  const instructor = { id: 1, name: 'نورة', email: 'noura@example.invalid', active: true, courseRunIds: [11, 10] };

  it('labels every checkbox and chip with programme · day · time', () => {
    // useState order: list, runs, loading, loadErr, form.
    const form = { id: 1, name: 'نورة', email: 'noura@example.invalid', active: true, courseRunIds: [10], password: '' };
    const html = render(createElement(InstructorsTab), [[instructor], runs, false, '', form]);
    expect(html).toContain('data-testid="text-run-label-10"><bdi>Bricks Challenge</bdi> · الأحد 17:00');
    expect(html).toContain('data-testid="text-run-label-11"><bdi>Bricks Challenge</bdi> · الثلاثاء 17:00');
    expect(html).toContain('دفعة يناير ٢٠٢٧ · أونلاين · تبدأ 03/01/2027');
    // Chips follow the picker order (Sunday before Tuesday).
    expect(html.indexOf('<bdi>Bricks Challenge</bdi> · الأحد 17:00</span>')).toBeLessThan(html.indexOf('<bdi>Bricks Challenge</bdi> · الثلاثاء 17:00</span>'));
    expect(html).toContain('لوحة المدرّب');
    expect(html).not.toContain('Instructor panel');
  });
});
