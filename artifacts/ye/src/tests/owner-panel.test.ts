import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
const jar = new Map<string, string>();
vi.mock('next/headers', () => ({
  cookies: async () => ({ get: (name: string) => (jar.has(name) ? { value: jar.get(name) } : undefined) }),
}));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
import { NextRequest } from 'next/server';
import { prisma } from '@/lib/db';
import { ADMIN_COOKIE, OWNER_SESSIONS_REVOKED_KEY, adminToken, revokeOwnerSessions, staffToken } from '@/lib/auth';
import { OWNER_COOKIE, getOwnerSession, ownerToken, parseOwnerToken } from '@/lib/owner-auth';
import {
  clearSiteSettingsCache, defaultSettings, getSiteSettings, publicSettings, updateSiteSettings, validateSetting,
} from '@/lib/site-settings';
import { applyOffer, offerNumbers } from '@/lib/offer-copy';
import { trackingIdsFromSettings } from '@/lib/tracking-settings';
import { riyadhPeriodStarts } from '@/lib/owner-dashboard';
import { POST as login } from '@/app/(ar)/svc/owner/login/route';
import { GET as settingsGet, PATCH as settingsPatch } from '@/app/(ar)/svc/owner/settings/route';
import { GET as dashboardGet } from '@/app/(ar)/svc/owner/dashboard/route';
import { GET as auditGet } from '@/app/(ar)/svc/owner/audit/route';

const ip = `198.51.100.${1 + (Date.now() % 250)}`;
const loginReq = (password: string) => login(new NextRequest('http://localhost/svc/owner/login', {
  method: 'POST', headers: { 'content-type': 'application/json', origin: 'http://localhost', 'x-forwarded-for': ip }, body: JSON.stringify({ password }),
}));
const patch = (changes: Record<string, unknown>) => settingsPatch(new Request('http://localhost/svc/owner/settings', {
  method: 'PATCH', headers: { 'content-type': 'application/json', origin: 'http://localhost' }, body: JSON.stringify({ changes }),
}));
const cookieOf = (res: Response) => (res as unknown as { cookies: { get(n: string): { value: string } | undefined } }).cookies.get(OWNER_COOKIE)?.value;
const asOwner = () => { jar.clear(); jar.set(OWNER_COOKIE, ownerToken()); };

async function resetSettings() {
  await prisma.siteSetting.deleteMany({});
  clearSiteSettingsCache();
}

beforeAll(async () => {
  vi.stubEnv('SESSION_SECRET', 'owner-panel-test-key');
  vi.stubEnv('ADMIN_PASSWORD', 'owner-panel-test-pass');
  await resetSettings();
});
beforeEach(() => jar.clear());
afterAll(async () => {
  await resetSettings();
  await prisma.adminAlert.deleteMany({ where: { key: OWNER_SESSIONS_REVOKED_KEY } });
  vi.unstubAllEnvs();
});

describe('owner sign-in', () => {
  it('only the owner password opens the panel; staff and admin cookies do not', async () => {
    expect((await loginReq('wrong')).status).toBe(401);
    const ok = await loginReq('owner-panel-test-pass');
    expect(ok.status).toBe(200);
    jar.set(OWNER_COOKIE, cookieOf(ok)!);
    expect(await getOwnerSession()).toMatchObject({ actor: 'owner' });

    // A staff or admin token in the owner cookie (or the admin cookie alone) is not an owner session.
    jar.clear(); jar.set(OWNER_COOKIE, staffToken(1, 1));
    expect(await getOwnerSession()).toBeNull();
    jar.clear(); jar.set(OWNER_COOKIE, adminToken());
    expect(await getOwnerSession()).toBeNull();
    jar.clear(); jar.set(ADMIN_COOKIE, adminToken());
    expect(await getOwnerSession()).toBeNull();
    expect((await settingsGet()).status).toBe(401);
    expect((await dashboardGet()).status).toBe(401);
    expect(parseOwnerToken(ownerToken(Date.now() - 13 * 3600_000))).toBeNull(); // 12-hour session
  });

  it('"sign out everyone" ends owner-panel sessions too', async () => {
    const old = ownerToken(Date.now() - 5_000);
    jar.set(OWNER_COOKIE, old);
    expect(await getOwnerSession()).not.toBeNull();
    await revokeOwnerSessions();
    expect(await getOwnerSession()).toBeNull();
    await prisma.adminAlert.deleteMany({ where: { key: OWNER_SESSIONS_REVOKED_KEY } });
  });
});

describe('site settings', () => {
  it('validates every kind of value', () => {
    expect(validateSetting('offer.priceSar', 1500)).toEqual({ ok: true, value: 1500 });
    expect(validateSetting('offer.priceSar', -5).ok).toBe(false);
    expect(validateSetting('offer.siblingDiscountPct', 80).ok).toBe(false);
    expect(validateSetting('contact.whatsapp', '966512345678').ok).toBe(true);
    expect(validateSetting('contact.whatsapp', '0512345678').ok).toBe(false);
    expect(validateSetting('contact.instagram', 'javascript:alert(1)').ok).toBe(false);
    expect(validateSetting('contact.instagram', '').ok).toBe(true);
    expect(validateSetting('banner.ar', '<script>').ok).toBe(false);
    expect(validateSetting('tracking.ga4Id', 'G-ABC123').ok).toBe(true);
    expect(validateSetting('tracking.ga4Id', "G-1');x").ok).toBe(false);
    expect(validateSetting('offer.startDate', '2027-02-30').ok).toBe(true); // a real calendar check is the panel's date picker
    expect(validateSetting('offer.startDate', 'soon').ok).toBe(false);
  });

  it('saves all-or-nothing, logs each change, and resets to the default', async () => {
    asOwner();
    const bad = await patch({ 'offer.priceSar': 1450, 'contact.whatsapp': 'abc' });
    expect(bad.status).toBe(400);
    expect((await bad.json()).fields).toHaveProperty('contact.whatsapp');
    expect((await getSiteSettings())['offer.priceSar']).toBe(1380); // nothing saved

    const ok = await patch({ 'offer.priceSar': 1450, 'banner.show': false, 'notice.show': true, 'notice.ar': 'إجازة العيد' });
    expect(ok.status).toBe(200);
    const s = await getSiteSettings();
    expect(s['offer.priceSar']).toBe(1450);
    expect(s['banner.show']).toBe(false);

    const list = await (await settingsGet()).json();
    const price = list.settings.find((x: { key: string }) => x.key === 'offer.priceSar');
    expect(price).toMatchObject({ value: 1450, default: 1380 });
    expect(price.changedAt).toBeTruthy();

    const log = await (await auditGet()).json();
    expect(log.entries.some((e: { target: string; before: unknown; after: unknown }) => e.target === 'offer.priceSar' && e.before === 1380 && e.after === 1450)).toBe(true);

    expect((await patch({ 'offer.priceSar': null })).status).toBe(200);
    expect((await getSiteSettings())['offer.priceSar']).toBe(1380);
    expect((await patch({ nope: 1 })).status).toBe(400);
    await resetSettings();
  });

  it('never hands secrets to the browser', () => {
    const pub = publicSettings(defaultSettings()) as Record<string, unknown>;
    expect(pub).toHaveProperty('contact.whatsapp');
    expect(pub).not.toHaveProperty('sms.renewalTemplateId');
  });

  it('keeps tracking IDs safe for inline scripts', () => {
    const ids = trackingIdsFromSettings({ ...defaultSettings(), 'tracking.metaPixelId': "123');alert(1)//" });
    expect(ids.metaPixelId).toBe('');
  });
});

describe('offer wording follows the settings', () => {
  it('rewrites prices, discount and start date in Arabic and English', () => {
    const o = offerNumbers({ 'offer.priceSar': 1500, 'offer.kitSar': 600, 'offer.siblingDiscountPct': 15, 'offer.startDate': '2027-02-07' });
    expect(applyOffer('١٣٨٠ ريال شهريًا، الشهر الأول ١٩٥٠ ريال، خصم ١٠٪، تبدأ ٣ يناير ٢٠٢٧', 'ar', o))
      .toBe('١٥٠٠ ريال شهريًا، الشهر الأول ٢١٠٠ ريال، خصم ١٥٪، تبدأ ٧ فبراير ٢٠٢٧');
    expect(applyOffer('1,380 SAR; first month 1,950 SAR; 10% off; STARTS 3 JANUARY 2027', 'en', o))
      .toBe('1,500 SAR; first month 2,100 SAR; 15% off; STARTS 7 FEBRUARY 2027');
    const same = offerNumbers({});
    expect(applyOffer('١٣٨٠', 'ar', same)).toBe('١٣٨٠');
  });
});

describe('switches are enforced on the server', () => {
  it('trial booking and new enrollment stop when switched off', async () => {
    await updateSiteSettings({ 'switch.trialBookingOpen': false, 'switch.enrollmentOpen': false }, 'owner');
    const { createTrialBooking } = await import('@/lib/chat-booking');
    await expect(createTrialBooking({
      familyId: 1, programId: 1, slotId: 1, parentName: 'x', phone: '0500000000', email: null,
      childFirstName: 'x', childBirthYear: 2016, neighborhood: '',
    } as Parameters<typeof createTrialBooking>[0])).rejects.toThrow('booking_closed');

    vi.doMock('@/lib/family-auth', () => ({ getFamilyId: async () => 1 }));
    vi.resetModules();
    const { POST: checkout } = await import('@/app/(ar)/svc/enroll/checkout/route');
    const res = await checkout(new NextRequest('http://localhost/svc/enroll/checkout', {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ provider: 'moyasar_mada' }),
    }));
    expect(res.status).toBe(409);
    expect((await res.json()).error).toBe('enrollment_closed');
    vi.doUnmock('@/lib/family-auth');
    await resetSettings();
  });
});

describe('dashboard', () => {
  it('answers with the owner\'s business numbers', async () => {
    asOwner();
    const res = await dashboardGet();
    expect(res.status).toBe(200);
    const d = await res.json();
    expect(d.periods.month).toHaveProperty('salesSar');
    expect(d).toHaveProperty('renewals.dueSoon');
    expect(d).toHaveProperty('seats.filledPct');
  });

  it('uses Riyadh day and month boundaries', () => {
    const p = riyadhPeriodStarts(new Date('2027-01-31T22:30:00Z')); // 1 Feb 01:30 in Riyadh
    expect(p.today.toISOString()).toBe('2027-01-31T21:00:00.000Z');
    expect(p.month.toISOString()).toBe('2027-01-31T21:00:00.000Z');
  });
});
