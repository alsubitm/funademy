/**
 * Google Ads trial-booking import (Dec 2026): file format, 90-day window,
 * exclusions (cancelled/test/staff), the owner's inclusion setting, the
 * password-protected scheduled feed and the owner panel download.
 * Runs against the isolated ye_test database.
 */
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

const owner = vi.hoisted(() => ({ signedIn: true, admin: true }));
// Privacy pages render the language switcher, which reads the current path.
vi.mock('next/navigation', async (orig) => ({ ...(await orig<typeof import('next/navigation')>()), usePathname: () => '/en/privacy' }));
vi.mock('@/app/(ar)/svc/admin/guard', async () => {
  const { NextResponse } = await import('next/server');
  return { requireAdmin: async () => (owner.admin ? null : NextResponse.json({ error: 'unauthorized' }, { status: 401 })) };
});
vi.mock('@/lib/owner-auth', async (orig) => ({
  ...(await orig<typeof import('@/lib/owner-auth')>()),
  getOwnerSession: async () => (owner.signedIn ? { actor: 'owner', issuedAt: Date.now() } : null),
}));

import { NextRequest } from 'next/server';
import { prisma } from '@/lib/db';
import {
  DEFAULT_INCLUSION_MODE, INCLUSION_LABELS, INCLUSION_MODES, storedConsent,
  CONVERSION_NAME, HEADERS, buildImportCsv, feedCredentials, googleAdsImport, riyadhTime, selectRows, type ImportBooking,
} from '@/lib/google-ads-import';
import { clearSiteSettingsCache, updateSiteSettings } from '@/lib/site-settings';
import { defaultSettings, validateSetting } from '@/lib/site-settings-defs';
import { consentChoice } from '@/lib/booking-source';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import PrivacyAr from '@/app/(ar)/privacy/page';
import PrivacyEn from '@/app/en/privacy/page';
import { GET as feedGET } from '@/app/(ar)/svc/google-ads/conversions/route';
import { GET as feedCsvGET } from '@/app/(ar)/svc/google-ads/conversions.csv/route';
import { GET as ownerGET } from '@/app/(ar)/svc/owner/google-ads-import/route';
import { PATCH as adminPATCH } from '@/app/(ar)/svc/admin/bookings/route';

const DAY = 86_400_000;
const NOW = new Date('2026-12-13T09:00:00Z');
const row = (over: Partial<ImportBooking>): ImportBooking => ({
  createdAt: new Date(NOW.getTime() - DAY), googleClickId: null, googleClickIdType: null, adSource: 'google_ads',
  adClickId: null, adConsentChoice: null, adImportExclusion: null, ...over,
});

describe('file format (Google Ads "conversions from clicks")', () => {
  it('header row first, fixed headers, one click-id column per row, Riyadh time with offset', () => {
    const csv = buildImportCsv([
      { clickId: 'Cj0KCQ-abc_1.2', type: 'gclid', at: new Date('2026-12-10T21:30:05Z') },
      { clickId: '0AAAAAgbraid', type: 'gbraid', at: new Date('2026-12-11T08:00:00Z') },
      { clickId: 'wbraidXYZ', type: 'wbraid', at: new Date('2026-12-12T00:00:00Z') },
    ]);
    expect(csv.split('\r\n')).toEqual([
      'Google Click ID,GBRAID,WBRAID,Conversion Name,Conversion Time',
      'Cj0KCQ-abc_1.2,,,Trial booked (site import),2026-12-11 00:30:05+03:00',
      ',0AAAAAgbraid,,Trial booked (site import),2026-12-11 11:00:00+03:00',
      ',,wbraidXYZ,Trial booked (site import),2026-12-12 03:00:00+03:00',
      '',
    ]);
    expect(CONVERSION_NAME).toBe('Trial booked (site import)');
    expect(riyadhTime(new Date('2026-01-01T00:00:00Z'))).toBe('2026-01-01 03:00:00+03:00');
  });

  it('an empty file still has the header row', () => {
    expect(buildImportCsv([])).toBe('Google Click ID,GBRAID,WBRAID,Conversion Name,Conversion Time\r\n');
  });

  it('has no column for personal details, value or currency', () => {
    expect([...HEADERS]).toEqual(['Google Click ID', 'GBRAID', 'WBRAID', 'Conversion Name', 'Conversion Time']);
    expect(HEADERS.join(',').toLowerCase()).not.toMatch(/phone|email|national|child|parent|value|currency/);
  });
});

describe('which bookings are included', () => {
  it('only the last 90 days, never the future', () => {
    const rows = selectRows([
      row({ googleClickId: 'in89', googleClickIdType: 'gclid', createdAt: new Date(NOW.getTime() - 89 * DAY) }),
      row({ googleClickId: 'edge90', googleClickIdType: 'gclid', createdAt: new Date(NOW.getTime() - 90 * DAY) }),
      row({ googleClickId: 'old91', googleClickIdType: 'gclid', createdAt: new Date(NOW.getTime() - 91 * DAY) }),
      row({ googleClickId: 'future', googleClickIdType: 'gclid', createdAt: new Date(NOW.getTime() + 60_000) }),
    ], 'all', NOW);
    expect(rows.map((r) => r.clickId)).toEqual(['edge90', 'in89']);
  });

  it('leaves out cancelled, test and staff bookings, and bookings without a Google click id', () => {
    const rows = selectRows([
      row({ googleClickId: 'keep', googleClickIdType: 'gbraid' }),
      row({ googleClickId: 'c', googleClickIdType: 'gclid', adImportExclusion: 'cancelled' }),
      row({ googleClickId: 't', googleClickIdType: 'gclid', adImportExclusion: 'test' }),
      row({ googleClickId: 's', googleClickIdType: 'gclid', adImportExclusion: 'staff' }),
      row({ adSource: 'tiktok_ads', adClickId: 'tt1', adConsentChoice: 'accepted' }), // TikTok click: not Google
      row({ adSource: 'google_ads' }), // Google ad, but no click id kept
      row({ googleClickId: 'bad id;', googleClickIdType: 'gclid' }),
    ], 'all', NOW);
    expect(rows).toEqual([{ clickId: 'keep', type: 'gbraid', at: new Date(NOW.getTime() - DAY) }]);
  });

  it('older bookings (no stored answer) are reported as gclid and count as "no answer"', () => {
    const legacy = [row({ adClickId: 'legacy1' })];
    expect(selectRows(legacy, 'not_declined', NOW)).toEqual([{ clickId: 'legacy1', type: 'gclid', at: new Date(NOW.getTime() - DAY) }]);
    expect(selectRows(legacy, 'all', NOW)).toHaveLength(1);
    expect(selectRows(legacy, 'consented', NOW)).toEqual([]);
    expect(storedConsent(null)).toBe('none');
    expect(storedConsent('nonsense')).toBe('none');
  });

  const answers = [
    row({ googleClickId: 'accepted', googleClickIdType: 'gclid', adConsentChoice: 'accepted' }),
    row({ googleClickId: 'declined', googleClickIdType: 'gclid', adConsentChoice: 'declined' }),
    row({ googleClickId: 'noanswer', googleClickIdType: 'gclid', adConsentChoice: 'none' }),
    row({ googleClickId: 'legacy', googleClickIdType: 'gclid', adConsentChoice: null }),
  ];
  const ids = (mode: Parameters<typeof selectRows>[1]) => selectRows(answers, mode, NOW).map((r) => r.clickId).sort();

  it('"everyone except No thanks": accepted and no answer included, declined left out', () => {
    expect(ids('not_declined')).toEqual(['accepted', 'legacy', 'noanswer']);
  });
  it('"all bookings with a Google click identifier" includes every answer', () => {
    expect(ids('all')).toEqual(['accepted', 'declined', 'legacy', 'noanswer']);
  });
  it('"only accepted" includes only visitors who accepted', () => {
    expect(ids('consented')).toEqual(['accepted']);
  });
  it('the default is "everyone except No thanks", and all three options are offered', () => {
    expect(DEFAULT_INCLUSION_MODE).toBe('not_declined');
    expect(defaultSettings()['googleAdsImport.mode']).toBe('not_declined');
    expect(INCLUSION_MODES).toEqual(['not_declined', 'all', 'consented']);
    expect(INCLUSION_LABELS.not_declined.ar).toBe('الجميع ما عدا من ضغط «لا، شكراً»');
    expect(validateSetting('googleAdsImport.mode', 'consented')).toEqual({ ok: true, value: 'consented' });
    expect(validateSetting('googleAdsImport.mode', 'everyone').ok).toBe(false);
    expect(validateSetting('googleAdsImport.mode', true).ok).toBe(false);
  });
  it('reads the three cookie answers from the consent cookie', () => {
    expect(consentChoice('granted')).toBe('accepted');
    expect(consentChoice('denied')).toBe('declined');
    expect(consentChoice(undefined)).toBe('none');
    expect(consentChoice('')).toBe('none');
    expect(consentChoice('yes')).toBe('none');
  });
});

describe('database file, feed and owner download', () => {
  const RUN = `gads${Date.now().toString(36)}${Math.floor(Math.random() * 1e4)}`;
  let programId = 0;
  let bookingIds: number[] = [];
  const savedEnv = { u: process.env.GOOGLE_ADS_FEED_USERNAME, p: process.env.GOOGLE_ADS_FEED_PASSWORD };

  beforeAll(async () => {
    await prisma.rateLimitHit.deleteMany({});
    await prisma.rateLimitWindow.deleteMany({});
    const program = await prisma.program.create({
      data: {
        slug: RUN, kitCode: 'KIT-01', nameEn: RUN, nameAr: RUN, ageMin: 4, ageMax: 14, format: 'online', color: '#1c54cb', level: 1,
        taglineEn: 't', taglineAr: 't', descEn: 't', descAr: 't', buildsEn: [], buildsAr: [], termsEn: [], termsAr: [],
      },
    });
    programId = program.id;
    const slot = await prisma.scheduleSlot.create({ data: { programId, weekday: 2, time: '17:00', format: 'online', capacity: 9, seatsLeft: 9 } });
    const base = { programId, slotId: slot.id, parentName: 'Secret Parent', phone: '+966500000001', email: 'parent@example.com', childFirstName: 'SecretChild', childBirthYear: 2017, neighborhood: 'riyadh', adSource: 'google_ads' };
    const made = await prisma.booking.createManyAndReturn({
      data: [
        { ...base, googleClickId: `${RUN}-consented`, googleClickIdType: 'gclid', adClickId: `${RUN}-consented`, adConsentChoice: 'accepted' },
        { ...base, googleClickId: `${RUN}-noanswer`, googleClickIdType: 'wbraid', adConsentChoice: 'none' },
        { ...base, googleClickId: `${RUN}-staff`, googleClickIdType: 'gclid', adConsentChoice: 'accepted' },
        { ...base, googleClickId: `${RUN}-old`, googleClickIdType: 'gclid', adConsentChoice: 'accepted', createdAt: new Date(Date.now() - 95 * DAY) },
        { ...base, googleClickId: `${RUN}-declined`, googleClickIdType: 'gbraid', adConsentChoice: 'declined' },
      ],
      select: { id: true },
    });
    bookingIds = made.map((b) => b.id);
  });
  afterEach(() => {
    process.env.GOOGLE_ADS_FEED_USERNAME = savedEnv.u;
    process.env.GOOGLE_ADS_FEED_PASSWORD = savedEnv.p;
    if (savedEnv.u === undefined) delete process.env.GOOGLE_ADS_FEED_USERNAME;
    if (savedEnv.p === undefined) delete process.env.GOOGLE_ADS_FEED_PASSWORD;
    owner.signedIn = true;
  });
  afterAll(async () => {
    await updateSiteSettings({ 'googleAdsImport.mode': null }, 'test');
    clearSiteSettingsCache();
    await prisma.booking.deleteMany({ where: { programId } });
    await prisma.scheduleSlot.deleteMany({ where: { programId } });
    await prisma.program.delete({ where: { id: programId } });
  });

  const ours = (csv: string) => csv.split('\r\n').filter((l) => l.includes(RUN));

  it('staff can keep a booking out of the file, and only with a known reason', async () => {
    const patch = (body: unknown) => adminPATCH(new NextRequest('http://test.local/svc/admin/bookings', {
      method: 'PATCH', headers: { 'content-type': 'application/json', cookie: '' }, body: JSON.stringify(body),
    }));
    owner.admin = false;
    expect((await patch({ id: bookingIds[2], adImportExclusion: 'staff' })).status).toBe(401);
    owner.admin = true;
    expect((await patch({ id: bookingIds[2], adImportExclusion: 'nonsense' })).status).toBe(400);
    expect((await patch({ id: bookingIds[2], adImportExclusion: 'staff' })).status).toBe(200);
    expect((await prisma.booking.findUniqueOrThrow({ where: { id: bookingIds[2] } })).adImportExclusion).toBe('staff');
    expect((await patch({ id: bookingIds[0], adImportExclusion: '' })).status).toBe(200);
    expect((await prisma.booking.findUniqueOrThrow({ where: { id: bookingIds[0] } })).adImportExclusion).toBeNull();
  });

  it('builds the file from the database with no personal details', async () => {
    await updateSiteSettings({ 'googleAdsImport.mode': null }, 'test');
    const { mode, csv } = await googleAdsImport();
    expect(mode).toBe('not_declined');
    const lines = ours(csv).sort();
    expect(lines).toHaveLength(2);
    expect(lines[0]).toMatch(new RegExp(`^,,${RUN}-noanswer,Trial booked`));
    expect(lines[1]).toMatch(new RegExp(`^${RUN}-consented,,,Trial booked \\(site import\\),\\d{4}-\\d{2}-\\d{2} \\d{2}:\\d{2}:\\d{2}\\+03:00$`));
    expect(csv).not.toMatch(/Secret|parent@example|\+9665|SecretChild|2017/);
  });

  it('the owner setting switches between the three options', async () => {
    expect((await updateSiteSettings({ 'googleAdsImport.mode': 'consented' }, 'test')).ok).toBe(true);
    let r = await googleAdsImport();
    expect(r.mode).toBe('consented');
    expect(ours(r.csv).map((l) => l.split(',')[0])).toEqual([`${RUN}-consented`]);
    expect((await updateSiteSettings({ 'googleAdsImport.mode': 'all' }, 'test')).ok).toBe(true);
    r = await googleAdsImport();
    expect(r.mode).toBe('all');
    expect(ours(r.csv)).toHaveLength(3);
    expect(ours(r.csv).some((l) => l.startsWith(`,${RUN}-declined,`))).toBe(true);
    expect((await updateSiteSettings({ 'googleAdsImport.mode': 'nonsense' }, 'test')).ok).toBe(false);
    await updateSiteSettings({ 'googleAdsImport.mode': null }, 'test');
  });

  const feedReq = (auth?: string) => new NextRequest('http://test.local/svc/google-ads/conversions', {
    headers: { 'x-forwarded-for': `10.77.0.${Math.floor(Math.random() * 200) + 1}`, ...(auth ? { authorization: auth } : {}) },
  });
  const basic = (u: string, p: string) => `Basic ${Buffer.from(`${u}:${p}`).toString('base64')}`;
  const csvReq = (auth?: string) => new NextRequest('http://test.local/svc/google-ads/conversions.csv', {
    headers: { 'x-forwarded-for': `10.78.0.${Math.floor(Math.random() * 200) + 1}`, ...(auth ? { authorization: auth } : {}) },
  });

  it('the ".csv" address (for Google Ads Data Manager) is off without secrets, needs the password, and serves the same file', async () => {
    delete process.env.GOOGLE_ADS_FEED_USERNAME;
    delete process.env.GOOGLE_ADS_FEED_PASSWORD;
    expect((await feedCsvGET(csvReq(basic('', '')))).status).toBe(404);
    process.env.GOOGLE_ADS_FEED_USERNAME = 'gads-user';
    process.env.GOOGLE_ADS_FEED_PASSWORD = 'pa:ss-word';
    for (const auth of [undefined, basic('gads-user', 'wrong'), basic('other', 'pa:ss-word')]) {
      const res = await feedCsvGET(csvReq(auth));
      expect(res.status).toBe(401);
      expect(res.headers.get('www-authenticate')).toMatch(/^Basic /);
      expect(await res.text()).not.toContain(RUN);
    }
    const viaCsv = await feedCsvGET(csvReq(basic('gads-user', 'pa:ss-word')));
    const plainPath = await feedGET(feedReq(basic('gads-user', 'pa:ss-word')));
    expect(viaCsv.status).toBe(200);
    expect(viaCsv.headers.get('content-type')).toMatch(/^text\/csv/);
    const text = await viaCsv.text();
    expect(ours(text)).toHaveLength(2);
    expect(text).toBe(await plainPath.text());
  });

  it('feed stays off (404) when the secrets are not set', async () => {
    delete process.env.GOOGLE_ADS_FEED_USERNAME;
    delete process.env.GOOGLE_ADS_FEED_PASSWORD;
    expect(feedCredentials()).toBeNull();
    expect((await feedGET(feedReq(basic('', '')))).status).toBe(404);
    process.env.GOOGLE_ADS_FEED_USERNAME = 'gads';
    expect((await feedGET(feedReq(basic('gads', '')))).status).toBe(404); // password missing: still off
  });

  it('feed requires the right username and password', async () => {
    process.env.GOOGLE_ADS_FEED_USERNAME = 'gads-user';
    process.env.GOOGLE_ADS_FEED_PASSWORD = 'pa:ss-word';
    for (const auth of [undefined, basic('gads-user', 'wrong'), basic('other', 'pa:ss-word'), 'Bearer abc', 'Basic !!!']) {
      const res = await feedGET(feedReq(auth));
      expect(res.status).toBe(401);
      expect(res.headers.get('www-authenticate')).toMatch(/^Basic /);
      expect(await res.text()).not.toContain(RUN);
    }
    const ok = await feedGET(feedReq(basic('gads-user', 'pa:ss-word')));
    expect(ok.status).toBe(200);
    expect(ok.headers.get('content-type')).toMatch(/^text\/csv/);
    const text = await ok.text();
    expect(text.startsWith('Google Click ID,GBRAID,WBRAID,Conversion Name,Conversion Time\r\n')).toBe(true);
    expect(text).not.toContain('Parameters:');
    expect(ours(text)).toHaveLength(2);
  });

  it('owner panel: summary and CSV download, owner only', async () => {
    delete process.env.GOOGLE_ADS_FEED_USERNAME;
    const summary = await ownerGET(new NextRequest('http://test.local/svc/owner/google-ads-import'));
    expect(summary.status).toBe(200);
    expect(await summary.json()).toMatchObject({
      mode: 'not_declined', modeLabel: 'الجميع ما عدا من ضغط «لا، شكراً»',
      modeExplain: 'يشمل من وافق على إشعار ملفات الارتباط ومن لم يُجب عليه، ويستبعد من ضغط «لا، شكراً».', windowDays: 90,
      conversionName: 'Trial booked (site import)', feed: { enabled: false, path: '/svc/google-ads/conversions.csv' },
    });
    const file = await ownerGET(new NextRequest('http://test.local/svc/owner/google-ads-import?format=csv'));
    expect(file.headers.get('content-disposition')).toMatch(/^attachment; filename="google-ads-trial-bookings-\d{4}-\d{2}-\d{2}\.csv"$/);
    const fileText = await file.text();
    expect(fileText.split('\r\n')[0]).toBe('Google Click ID,GBRAID,WBRAID,Conversion Name,Conversion Time');
    expect(ours(fileText)).toHaveLength(2);
    owner.signedIn = false;
    expect((await ownerGET(new NextRequest('http://test.local/svc/owner/google-ads-import?format=csv'))).status).toBe(401);
  });
});

describe('privacy policy wording', () => {
  const text = (html: string) => html.replace(/<[^>]+>/g, '').replace(/&quot;/g, '"').replace(/&#x27;|&#39;/g, "'").replace(/\s+/g, ' ');
  it('Arabic page says the Google click reference is sent, except after "No thanks"', async () => {
    const t = text(renderToStaticMarkup(React.createElement(PrivacyAr as never)));
    expect(t).toContain('وعند حجز حصة تجريبية من إعلان جوجل نحفظ مع الحجز رمز النقرة على الإعلان، ونرسله إلى جوجل مع وقت الحجز فقط لقياس فعالية الإعلان، دون اسمك أو رقم جوالك أو بيانات طفلك. ولا نرسله إذا اخترت «لا، شكراً» في إشعار ملفات تعريف الارتباط.');
    expect(t).not.toContain('فلا نحفظه مع الحجز إلا بعد موافقتك');
  });
  it('English page says the same', async () => {
    const t = text(renderToStaticMarkup(React.createElement(PrivacyEn as never)));
    expect(t).toContain("When you book a free trial after clicking a Google ad, we save the ad's click reference with the booking and send it to Google with the booking time only, to measure the ad. We never send your name, phone number or your child's details. We do not send it if you chose “No thanks” on the cookie notice.");
    expect(t).not.toContain('only if you agreed to the cookie notice');
  });
});

describe('consent cookie sent to the server', () => {
  it('mirrors accepted, "No thanks" and no answer as three different values', async () => {
    const { syncServerConsent } = await import('@/lib/tracking');
    const items = new Map<string, string>();
    const cookies: string[] = [];
    vi.stubGlobal('window', { localStorage: { getItem: (k: string) => items.get(k) ?? null } });
    vi.stubGlobal('document', { set cookie(v: string) { cookies.push(v); } });
    try {
      const consentCookie = () => cookies.filter((v) => v.startsWith('fa_consent=')).at(-1);
      items.set('fa_consent', 'granted'); syncServerConsent();
      expect(consentCookie()).toMatch(/^fa_consent=granted; .*max-age=15552000/);
      items.set('fa_consent', 'denied'); syncServerConsent();
      expect(consentCookie()).toMatch(/^fa_consent=denied; .*max-age=15552000/);
      items.delete('fa_consent'); syncServerConsent();
      expect(consentCookie()).toMatch(/^fa_consent=; .*max-age=0/);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
