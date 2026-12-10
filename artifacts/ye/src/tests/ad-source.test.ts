/**
 * Where trial bookings come from (Dec 2026): the browser names the channel
 * (ad click id first, then campaign tag, then the referring website), the
 * server keeps only plain values, and the owner panel counts bookings,
 * attended trials and paid enrollments per channel for the last 30 days.
 */
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { prisma } from '@/lib/db';
import { adSource, externalReferrer, parseAttribution, referrerSource } from '@/lib/tracking';
import { PAID_SOURCES, parseBookingSource, sourceLabel } from '@/lib/booking-source';
import { bookingSources } from '@/lib/owner-dashboard';

describe('channel of a visit', () => {
  it('an ad click id proves a paid click and wins over campaign tags', () => {
    expect(adSource({ gclid: 'G1', utm_source: 'newsletter' })).toEqual({ source: 'google_ads', clickId: 'G1' });
    // iPhone clicks from Google Ads carry gbraid/wbraid instead of gclid.
    expect(parseAttribution('?gbraid=B1&wbraid=W1')).toEqual({ gbraid: 'B1', wbraid: 'W1' });
    expect(adSource({ gbraid: 'B1' }).source).toBe('google_ads');
    expect(adSource({ ttclid: 'T1', utm_source: 'tiktok', utm_campaign: 'Jan launch' })).toEqual({ source: 'tiktok_ads', campaign: 'Jan launch', clickId: 'T1' });
    expect(adSource({ ScCid: 'S1' }).source).toBe('snapchat_ads');
  });

  it('then the campaign tag, then fbclid, then the referring website, else direct', () => {
    expect(adSource({ utm_source: 'Instagram Story' }).source).toBe('instagram_story');
    expect(adSource({ utm_source: '<script>' }).source).toBe('other');
    // Facebook adds fbclid to unpaid links too, so it is not called an ad.
    expect(adSource({ fbclid: 'F1' })).toEqual({ source: 'facebook_instagram', clickId: 'F1' });
    expect(adSource({ ref: 'www.google.com.sa' }).source).toBe('google_search');
    expect(adSource({ ref: 'l.instagram.com' }).source).toBe('instagram');
    expect(adSource({ ref: 'blog.example.org' }).source).toBe('other_website');
    expect(adSource(null)).toEqual({ source: 'direct' });
    expect(adSource({ utm_campaign: 'a"b<c>' }).campaign).toBe('abc');
  });

  it('a referrer from the site itself or a broken one is ignored', () => {
    expect(externalReferrer('https://funademy.io/programs')).toBe('');
    expect(externalReferrer('https://www.funademy.io/')).toBe('');
    expect(externalReferrer('not a url')).toBe('');
    expect(externalReferrer(undefined)).toBe('');
    expect(externalReferrer('https://www.google.com/')).toBe('www.google.com');
    expect(referrerSource('m.facebook.com')).toBe('facebook');
    expect(referrerSource('t.co')).toBe('x');
  });
});

describe('remembering the referring website', () => {
  class MemoryStorage {
    private m = new Map<string, string>();
    getItem(k: string) { return this.m.get(k) ?? null; }
    setItem(k: string, v: string) { this.m.set(k, String(v)); }
    removeItem(k: string) { this.m.delete(k); }
  }
  afterEach(() => {
    delete (globalThis as { window?: unknown }).window;
    delete (globalThis as { document?: unknown }).document;
  });

  async function freshVisit(pathname: string, referrer: string, stored?: object) {
    vi.resetModules();
    const localStorage = new MemoryStorage();
    if (stored) localStorage.setItem('fa_attr', JSON.stringify(stored));
    (globalThis as { window?: unknown }).window = { localStorage, location: { search: '', pathname } };
    (globalThis as { document?: unknown }).document = { referrer };
    const mod = await import('@/lib/tracking');
    return { mod, localStorage };
  }

  it('a first visit from Google search is remembered once per page load', async () => {
    const { mod } = await freshVisit('/', 'https://www.google.com/');
    expect(mod.captureAttribution(1000)).toMatchObject({ ref: 'www.google.com' });
    expect(mod.adSource(mod.getAttribution(2000)).source).toBe('google_search');
  });

  it('an unpaid Facebook/Instagram link (fbclid only) never replaces a paid ad click; a tagged campaign does', async () => {
    const now = Date.now();
    vi.resetModules();
    const localStorage = new MemoryStorage();
    localStorage.setItem('fa_attr', JSON.stringify({ gclid: 'G1', at: now }));
    const location = { search: '?fbclid=F1', pathname: '/' };
    (globalThis as { window?: unknown }).window = { localStorage, location };
    (globalThis as { document?: unknown }).document = { referrer: '' };
    const mod = await import('@/lib/tracking');
    expect(mod.captureAttribution(now + 1)).toMatchObject({ gclid: 'G1' });
    location.search = '?utm_source=instagram&fbclid=F2';
    expect(mod.captureAttribution(now + 2)).toMatchObject({ utm_source: 'instagram', fbclid: 'F2' });
  });

  it('never replaces a remembered ad click, and never counts the payment page return', async () => {
    const now = Date.now();
    const { mod } = await freshVisit('/', 'https://www.google.com/', { gclid: 'G1', at: now });
    expect(mod.captureAttribution(now + 1)).toMatchObject({ gclid: 'G1' });
    const back = await freshVisit('/enroll', 'https://api.moyasar.com/');
    expect(back.mod.captureAttribution(now)).toBeNull();
  });
});

describe('booking form value', () => {
  it('keeps short plain values only', () => {
    expect(parseBookingSource({ source: 'Google_Ads', campaign: ' Search <x> ', clickId: 'abc-_.1' })).toEqual({ source: 'google_ads', campaign: 'Search x', clickId: 'abc-_.1' });
    expect(parseBookingSource({ source: 'google_ads', clickId: 'bad id;' })).toEqual({ source: 'google_ads', campaign: null, clickId: null });
    expect(parseBookingSource({ source: 'x'.repeat(41) })).toBeNull();
    expect(parseBookingSource('google_ads')).toBeNull();
    expect(parseBookingSource(null)).toBeNull();
    expect(sourceLabel('google_ads')).toBe('إعلان جوجل');
    expect(sourceLabel(null)).toBe('غير مسجّل');
    expect(sourceLabel('newsletter')).toBe('newsletter');
    expect(PAID_SOURCES.has('tiktok_ads')).toBe(true);
  });
});

describe('owner panel: bookings per source', () => {
  const RUN = `src${Date.now().toString(36)}${Math.floor(Math.random() * 1e4)}`;
  let programId = 0;
  beforeAll(async () => {
    const program = await prisma.program.create({
      data: {
        slug: RUN, kitCode: 'KIT-01', nameEn: RUN, nameAr: RUN, ageMin: 4, ageMax: 14, format: 'online', color: '#1c54cb', level: 1,
        taglineEn: 't', taglineAr: 't', descEn: 't', descAr: 't', buildsEn: [], buildsAr: [], termsEn: [], termsAr: [],
      },
    });
    programId = program.id;
    const slot = await prisma.scheduleSlot.create({ data: { programId, weekday: 2, time: '17:00', format: 'online', capacity: 9, seatsLeft: 9 } });
    const base = { programId, slotId: slot.id, parentName: 'p', phone: '+966500000000', childFirstName: 'c', childBirthYear: 2017, neighborhood: 'riyadh' };
    await prisma.booking.createMany({
      data: [
        { ...base, adSource: `${RUN}_ads`, trialAttendance: 'present' },
        { ...base, adSource: `${RUN}_ads` },
        { ...base, adSource: `${RUN}_web` },
        // Older than 30 days: not counted.
        { ...base, adSource: `${RUN}_ads`, createdAt: new Date(Date.now() - 40 * 86_400_000) },
      ],
    });
  });
  afterAll(async () => {
    await prisma.booking.deleteMany({ where: { programId } });
    await prisma.scheduleSlot.deleteMany({ where: { programId } });
    await prisma.program.delete({ where: { id: programId } });
  });

  it('counts the last 30 days, most bookings first', async () => {
    const rows = (await bookingSources()).filter((r) => r.source?.startsWith(RUN));
    expect(rows).toEqual([
      { source: `${RUN}_ads`, label: `${RUN}_ads`, paid: false, bookings: 2, attended: 1, enrolled: 0 },
      { source: `${RUN}_web`, label: `${RUN}_web`, paid: false, bookings: 1, attended: 0, enrolled: 0 },
    ]);
  });
});
