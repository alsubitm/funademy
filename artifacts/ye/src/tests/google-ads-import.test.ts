/**
 * Google Ads trial-booking import (Dec 2026): file format, 90-day window,
 * exclusions (cancelled/test/staff), the owner's inclusion setting, the
 * password-protected scheduled feed and the owner panel download.
 * Runs against the isolated ye_test database.
 */
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

const owner = vi.hoisted(() => ({ signedIn: true, admin: true }));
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
  CONVERSION_NAME, HEADERS, buildImportCsv, feedCredentials, googleAdsImport, riyadhTime, selectRows, type ImportBooking,
} from '@/lib/google-ads-import';
import { clearSiteSettingsCache, updateSiteSettings } from '@/lib/site-settings';
import { GET as feedGET } from '@/app/(ar)/svc/google-ads/conversions/route';
import { GET as ownerGET } from '@/app/(ar)/svc/owner/google-ads-import/route';
import { PATCH as adminPATCH } from '@/app/(ar)/svc/admin/bookings/route';

const DAY = 86_400_000;
const NOW = new Date('2026-12-13T09:00:00Z');
const row = (over: Partial<ImportBooking>): ImportBooking => ({
  createdAt: new Date(NOW.getTime() - DAY), googleClickId: null, googleClickIdType: null, adSource: 'google_ads',
  adClickId: null, adConsentAtBooking: null, adImportExclusion: null, ...over,
});

describe('file format (Google Ads "conversions from clicks")', () => {
  it('time zone row, fixed headers, one click-id column per row, Riyadh time with offset', () => {
    const csv = buildImportCsv([
      { clickId: 'Cj0KCQ-abc_1.2', type: 'gclid', at: new Date('2026-12-10T21:30:05Z') },
      { clickId: '0AAAAAgbraid', type: 'gbraid', at: new Date('2026-12-11T08:00:00Z') },
      { clickId: 'wbraidXYZ', type: 'wbraid', at: new Date('2026-12-12T00:00:00Z') },
    ]);
    expect(csv.split('\r\n')).toEqual([
      'Parameters:TimeZone=Asia/Riyadh',
      'Google Click ID,GBRAID,WBRAID,Conversion Name,Conversion Time',
      'Cj0KCQ-abc_1.2,,,Trial booked (site import),2026-12-11 00:30:05+0300',
      ',0AAAAAgbraid,,Trial booked (site import),2026-12-11 11:00:00+0300',
      ',,wbraidXYZ,Trial booked (site import),2026-12-12 03:00:00+0300',
      '',
    ]);
    expect(CONVERSION_NAME).toBe('Trial booked (site import)');
    expect(riyadhTime(new Date('2026-01-01T00:00:00Z'))).toBe('2026-01-01 03:00:00+0300');
  });

  it('an empty file still has the time zone row and headers', () => {
    expect(buildImportCsv([])).toBe('Parameters:TimeZone=Asia/Riyadh\r\nGoogle Click ID,GBRAID,WBRAID,Conversion Name,Conversion Time\r\n');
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
      row({ adSource: 'tiktok_ads', adClickId: 'tt1', adConsentAtBooking: true }), // TikTok click: not Google
      row({ adSource: 'google_ads' }), // Google ad, but no click id kept
      row({ googleClickId: 'bad id;', googleClickIdType: 'gclid' }),
    ], 'all', NOW);
    expect(rows).toEqual([{ clickId: 'keep', type: 'gbraid', at: new Date(NOW.getTime() - DAY) }]);
  });

  it('older bookings (consent-only adClickId) are reported as gclid and counted as consented', () => {
    const rows = selectRows([row({ adClickId: 'legacy1' })], 'consented', NOW);
    expect(rows).toEqual([{ clickId: 'legacy1', type: 'gclid', at: new Date(NOW.getTime() - DAY) }]);
  });

  it('consent setting: all bookings by default, or only those that accepted the cookie notice', () => {
    const list = [
      row({ googleClickId: 'yes', googleClickIdType: 'gclid', adConsentAtBooking: true }),
      row({ googleClickId: 'no', googleClickIdType: 'gclid', adConsentAtBooking: false }),
    ];
    expect(selectRows(list, 'all', NOW).map((r) => r.clickId)).toEqual(['no', 'yes']);
    expect(selectRows(list, 'consented', NOW).map((r) => r.clickId)).toEqual(['yes']);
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
        { ...base, googleClickId: `${RUN}-consented`, googleClickIdType: 'gclid', adClickId: `${RUN}-consented`, adConsentAtBooking: true },
        { ...base, googleClickId: `${RUN}-noconsent`, googleClickIdType: 'wbraid', adConsentAtBooking: false },
        { ...base, googleClickId: `${RUN}-staff`, googleClickIdType: 'gclid', adConsentAtBooking: false },
        { ...base, googleClickId: `${RUN}-old`, googleClickIdType: 'gclid', adConsentAtBooking: true, createdAt: new Date(Date.now() - 95 * DAY) },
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
    await updateSiteSettings({ 'googleAdsImport.consentedOnly': null }, 'test');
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
    await updateSiteSettings({ 'googleAdsImport.consentedOnly': null }, 'test');
    const { mode, csv } = await googleAdsImport();
    expect(mode).toBe('all');
    const lines = ours(csv).sort();
    expect(lines).toHaveLength(2);
    expect(lines[0]).toMatch(new RegExp(`^,,${RUN}-noconsent,Trial booked`));
    expect(lines[1]).toMatch(new RegExp(`^${RUN}-consented,,,Trial booked \\(site import\\),\\d{4}-\\d{2}-\\d{2} \\d{2}:\\d{2}:\\d{2}\\+0300$`));
    expect(csv).not.toMatch(/Secret|parent@example|\+9665|SecretChild|2017/);
  });

  it('the owner setting switches to consented bookings only', async () => {
    expect((await updateSiteSettings({ 'googleAdsImport.consentedOnly': true }, 'test')).ok).toBe(true);
    const { mode, csv } = await googleAdsImport();
    expect(mode).toBe('consented');
    expect(ours(csv).map((l) => l.split(',')[0])).toEqual([`${RUN}-consented`]);
    await updateSiteSettings({ 'googleAdsImport.consentedOnly': null }, 'test');
  });

  const feedReq = (auth?: string) => new NextRequest('http://test.local/svc/google-ads/conversions', {
    headers: { 'x-forwarded-for': `10.77.0.${Math.floor(Math.random() * 200) + 1}`, ...(auth ? { authorization: auth } : {}) },
  });
  const basic = (u: string, p: string) => `Basic ${Buffer.from(`${u}:${p}`).toString('base64')}`;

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
    expect(text.startsWith('Parameters:TimeZone=Asia/Riyadh\r\n')).toBe(true);
    expect(ours(text)).toHaveLength(2);
  });

  it('owner panel: summary and CSV download, owner only', async () => {
    delete process.env.GOOGLE_ADS_FEED_USERNAME;
    const summary = await ownerGET(new NextRequest('http://test.local/svc/owner/google-ads-import'));
    expect(summary.status).toBe(200);
    expect(await summary.json()).toMatchObject({
      mode: 'all', modeLabel: 'كل الحجوزات التي تحمل معرّف نقرة جوجل', windowDays: 90,
      conversionName: 'Trial booked (site import)', feed: { enabled: false, path: '/svc/google-ads/conversions' },
    });
    const file = await ownerGET(new NextRequest('http://test.local/svc/owner/google-ads-import?format=csv'));
    expect(file.headers.get('content-disposition')).toMatch(/^attachment; filename="google-ads-trial-bookings-\d{4}-\d{2}-\d{2}\.csv"$/);
    expect(ours(await file.text())).toHaveLength(2);
    owner.signedIn = false;
    expect((await ownerGET(new NextRequest('http://test.local/svc/owner/google-ads-import?format=csv'))).status).toBe(401);
  });
});
