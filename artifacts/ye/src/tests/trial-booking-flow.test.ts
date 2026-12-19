/**
 * Free-trial booking flow (client view): programme → online/in-person → time →
 * details → phone verification LAST → confirmation. Server-side rules are
 * covered in appointments.test.ts; this file checks what the parent sees.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

// Seed BookingFlow's useState values by call order (no browser, no network):
// step, programId, format, slotId, ageFilter, details, family, booked, error, validationAttempted.
const state = vi.hoisted(() => ({ values: [] as unknown[], index: 0 }));
vi.mock('react', async (original) => {
  const react = await original<typeof import('react')>();
  return {
    ...react,
    useState: (initial: unknown) => {
      const index = state.index++;
      const value = index < state.values.length
        ? state.values[index]
        : typeof initial === 'function' ? initial() : initial;
      return [value, vi.fn()];
    },
  };
});
vi.mock('@/components/account/AccountFlow', async () => {
  const react = await vi.importActual<typeof import('react')>('react');
  return {
    AccountFlow: (props: { presetParentName?: string; verifyOnly?: boolean }) => react.createElement('div', {
      'data-otp': 'shown', 'data-preset': props.presetParentName, 'data-verify-only': String(props.verifyOnly),
    }),
  };
});

import { BookingFlow } from '@/components/book/BookingFlow';
import { bookDict } from '@/app/(ar)/book/dict';

const program = { id: 1, slug: 'test', nameAr: 'برنامج تجريبي', nameEn: 'Test program', ageMin: 4, ageMax: 18, kitCode: 'T' };
const slot = (id: number, format: 'online' | 'in_person', location: string | null, seatsLeft = 16) => ({
  id, programId: 1, weekday: 0, time: '17:00', format, location, seatsLeft,
  nextStartsAt: '2027-01-03T14:00:00.000Z', dateLabel: 'DATE-LABEL', timeLabel: 'TIME-LABEL',
});
const details = { parentName: 'Parent', childFirstName: 'Child', childBirthYear: String(new Date().getFullYear() - 8), email: '', contactConsent: true };
const family = { phone: '0500000000', parentName: 'Parent', students: [] };

function render(lang: 'ar' | 'en', slots: ReturnType<typeof slot>[], values: unknown[]) {
  state.values = values;
  state.index = 0;
  return renderToStaticMarkup(createElement(BookingFlow, { lang, programs: [program], slots }));
}

afterEach(() => {
  state.values = [];
  state.index = 0;
});

describe.each(['ar', 'en'] as const)('trial booking flow (%s)', (lang) => {
  const d = bookDict[lang];
  const verifyStepName = d.step5.split('. ')[1];

  // ——— Owner, 19 Dec 2026: "age first" ———
  const year = new Date().getFullYear();
  const ages = [
    { ...program, id: 11, slug: 'young', nameEn: 'Young program', ageMin: 4, ageMax: 6 },
    { ...program, id: 12, slug: 'middle', nameEn: 'Middle program', ageMin: 6, ageMax: 10 },
    { ...program, id: 13, slug: 'teen', nameEn: 'Teen program', ageMin: 13, ageMax: 18 },
  ];
  const renderPrograms = (values: unknown[]) => {
    state.values = values;
    state.index = 0;
    return renderToStaticMarkup(createElement(BookingFlow, { lang, programs: ages, slots: [] }));
  };
  const withYear = (birthYear: string) => ({ ...details, childFirstName: '', childBirthYear: birthYear });

  it('asks the birth year first and shows no programme until it is chosen', () => {
    const html = renderPrograms([1, null, null, null, null, withYear('')]);
    expect(html).toContain(d.birthYearFirst);
    expect(html).toContain(d.birthYearFirstHint);
    expect(html).not.toContain('prog-card');
    expect(html).toContain(d.step1.split('. ')[1].replaceAll('&', '&amp;'));
  });

  it('offers only the programmes that fit the child’s age', () => {
    const html = renderPrograms([1, null, null, null, null, withYear(String(year - 8))]);
    expect(html).toContain('Middle program');
    expect(html).not.toContain('Young program');
    expect(html).not.toContain('Teen program');
    expect(html).toContain(d.childAgeIs(8).replaceAll("'", '&#x27;'));
  });

  it('says so when no programme fits the age', () => {
    const html = renderPrograms([1, null, null, null, null, withYear(String(year - 12))]);
    expect(html).toContain(d.noProgramForAge);
    expect(html).not.toContain('prog-card');
  });

  it('keeps the birth year from step 1 on the details step, with a way back to change it', () => {
    const html = render(lang, [slot(1, 'online', null)], [4, 1, 'online', 1, null, details, family]);
    expect(html).not.toContain('<select id="book-birth-year"');
    expect(html).toContain(details.childBirthYear);
    expect(html).toContain(`>${d.changeAge}<`);
  });

  it('offers only formats that have bookable slots; online needs no venue', () => {
    const html = render(lang, [slot(1, 'online', null), slot(2, 'in_person', 'Riyadh')], [2, 1, null]);
    expect(html).toContain(d.onlineTitle);
    expect(html).not.toContain(d.inPersonTitle); // in-person here has no confirmed venue
    expect(html).toContain(d.availableTimes(1));
    expect(html).toContain(d.continue);
  });

  it('hides a format whose only slot is full', () => {
    const html = render(lang, [slot(1, 'online', null, 0), slot(2, 'in_person', 'Example Centre')], [2, 1, null]);
    expect(html).not.toContain(d.onlineTitle);
    expect(html).toContain(d.inPersonTitle);
  });

  it('shows a friendly note when no format is bookable, with no WhatsApp booking route', () => {
    const html = render(lang, [slot(1, 'online', null, 0), slot(2, 'in_person', null)], [2, 1, null]);
    expect(html).toContain(d.noFormats.replaceAll("'", '&#x27;'));
    // Booking is online only (owner, 19 Dec 2026): offer another programme, never WhatsApp.
    expect(html).toContain(`>${d.otherProgram}<`);
    expect(html).not.toContain('wa.me/');
    expect(html).not.toContain(`>${d.continue}<`);
  });

  it('shows a full time as full, with no WhatsApp waiting-list link', () => {
    const html = render(lang, [slot(1, 'online', null, 0), slot(2, 'online', null)], [3, 1, 'online', null]);
    expect(html).toContain(d.fullSlot);
    expect(html).not.toContain('wa.me/');
  });

  it('lists the next concrete date and grammatical seat counts', () => {
    const html = render(lang, [slot(1, 'online', null)], [3, 1, 'online', 1]);
    expect(html).toContain('DATE-LABEL — TIME-LABEL');
    expect(html).toContain(lang === 'ar' ? 'المقاعد المتبقية: ١٦' : 'Seats left: 16');
    expect(html).not.toContain('مقاعد متبقية');
    expect(html).toContain('class="slot-item sel"');
    expect(html).not.toContain('google.com/maps');
  });

  it('keeps email optional and asks for the phone only at the end', () => {
    const html = render(lang, [slot(1, 'online', null)], [4, 1, 'online', 1, null, details, null]);
    expect(html).toContain(d.email);
    expect(html).toMatch(/<input id="book-email"(?![^>]*required)[^>]*>/);
    expect(html).not.toContain('type="tel"');
    expect(html).toContain(verifyStepName);
    expect(html).toContain(`>${d.continue}<`);
  });

  it('skips the code step for a parent who is already signed in', () => {
    const html = render(lang, [slot(1, 'online', null)], [4, 1, 'online', 1, null, details, family]);
    expect(html).not.toContain(verifyStepName);
    expect(html).toContain('0500000000');
    expect(html).toContain(`>${d.submit}<`);
  });

  it('verifies the phone last with the saved parent name (no retyping)', () => {
    const html = render(lang, [slot(1, 'online', null)], [5, 1, 'online', 1, null, details, null]);
    expect(html).toContain('data-otp="shown"');
    expect(html).toContain('data-verify-only="true"');
    expect(html).toContain('data-preset="Parent"');
    expect(html).toContain('DATE-LABEL — TIME-LABEL');
    expect(html).toContain('Child');
  });

  it.each([null, 'https://meet.google.com/abc-defg-hij'])('confirms an online trial (meet link %s)', (meetUrl) => {
    const html = render(lang, [slot(1, 'online', null)], [
      6, 1, 'online', 1, null, details, family, { when: 'WHEN-RIYADH', meetUrl, emailInvite: false },
    ]);
    expect(html).toContain(d.successTitle);
    // English e² programme names on Arabic pages too (owner decision, 6 Dec 2026).
    expect(html).toContain(program.nameEn);
    expect(html).toContain('WHEN-RIYADH');
    expect(html).toContain(d.onlineTitle);
    if (meetUrl) expect(html).toContain(`href="${meetUrl}"`);
    else expect(html).toContain(d.linkLater);
    expect(html).not.toContain(d.apptEmailSent);
    expect(html).not.toContain('google.com/maps');
    expect(html).toContain('href="https://wa.me/');
  });

  it('mentions the calendar email only when an invite went out', () => {
    const html = render(lang, [slot(1, 'in_person', 'Example Centre')], [
      6, 1, 'in_person', 1, null, { ...details, email: 'a@example.com' }, family,
      { when: 'WHEN-RIYADH', meetUrl: null, emailInvite: true },
    ]);
    expect(html).toContain(d.apptEmailSent);
    expect(html).toContain('Example Centre');
    expect(html).not.toContain(d.linkLater);
  });
});

it('uses the owner-approved Arabic confirmation title', () => {
  expect(bookDict.ar.successTitle).toBe('تم حجز الحصة التجريبية ✅');
});
