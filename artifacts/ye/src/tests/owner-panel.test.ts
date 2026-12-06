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

describe('home page wording and reviews', () => {
  it('lists every plain home text, never ones with markup', async () => {
    const { homeTextCatalog, isEditableTextKey } = await import('@/lib/site-texts-catalog');
    const cat = homeTextCatalog();
    expect(cat.length).toBeGreaterThan(100);
    expect(cat.find((i) => i.key === 'heroTitle1')).toBeTruthy();
    expect(cat.find((i) => i.key === 'online.point1')?.ar).toContain('ريال');
    expect(cat.some((i) => /[<>]/.test(i.ar + i.en))).toBe(false);
    expect(isEditableTextKey('home', 'faqA3')).toBe(true);
    expect(isEditableTextKey('home', 'nope')).toBe(false);
  });

  it('saves wording (all-or-nothing), serves it to the page, logs it and resets it', async () => {
    const { GET: textsGet, PATCH: textsPatch } = await import('@/app/(ar)/svc/owner/texts/route');
    const { getPageTexts, clearSiteTextsCache } = await import('@/lib/site-texts');
    const send = (changes: unknown) => textsPatch(new Request('http://localhost/svc/owner/texts', {
      method: 'PATCH', headers: { 'content-type': 'application/json', origin: 'http://localhost' }, body: JSON.stringify({ changes }),
    }));
    await prisma.siteText.deleteMany({});
    clearSiteTextsCache();
    jar.clear();
    expect((await textsGet()).status).toBe(401);
    asOwner();

    expect((await send([{ key: 'heroTitle1', lang: 'ar', value: 'عنوان جديد' }, { key: 'heroTitle1', lang: 'ar', value: '<b>x</b>' }])).status).toBe(400);
    expect(await getPageTexts('home', 'ar')).toEqual({}); // nothing saved
    expect((await send([{ key: 'not-a-key', lang: 'ar', value: 'x' }])).status).toBe(400);

    const ok = await send([{ key: 'heroTitle1', lang: 'ar', value: 'عنوان جديد' }, { key: 'online.point1', lang: 'en', value: 'Monthly fee 1,380 SAR' }]);
    expect(await ok.json()).toMatchObject({ ok: true, changed: 2 });
    expect(await getPageTexts('home', 'ar')).toEqual({ heroTitle1: 'عنوان جديد' });
    expect((await getPageTexts('home', 'en'))['online.point1']).toBe('Monthly fee 1,380 SAR');

    const list = await (await textsGet()).json();
    expect(list.items.find((i: { key: string }) => i.key === 'heroTitle1')).toMatchObject({ arValue: 'عنوان جديد' });
    const log = await (await auditGet()).json();
    expect(log.entries.some((e: { action: string; label: string }) => e.action === 'text.update' && /الصفحة الرئيسية/.test(e.label))).toBe(true);

    expect(await (await send([{ key: 'heroTitle1', lang: 'ar', value: null }])).json()).toMatchObject({ changed: 1 });
    expect(await getPageTexts('home', 'ar')).toEqual({});
    await prisma.siteText.deleteMany({});
  });

  it('manages reviews; the home page shows them only when switched on', async () => {
    const { POST, PATCH, DELETE, GET } = await import('@/app/(ar)/svc/owner/reviews/route');
    const { publishedReviews } = await import('@/lib/owner-reviews');
    const req = (method: string, body: unknown) => new Request('http://localhost/svc/owner/reviews', {
      method, headers: { 'content-type': 'application/json', origin: 'http://localhost' }, body: JSON.stringify(body),
    });
    asOwner();
    expect((await POST(req('POST', { nameAr: 'أم سارة', quoteAr: '<script>' }))).status).toBe(400);
    const created = await POST(req('POST', { nameAr: 'أم سارة (اختبار)', quoteAr: 'تجربة رائعة', area: 'جدة', stars: 5 }));
    const { id } = await created.json();
    expect((await publishedReviews('ar')).some((r) => r.id === id)).toBe(false); // new reviews start hidden
    expect((await PATCH(req('PATCH', { id, published: true }))).status).toBe(200);
    expect((await publishedReviews('ar')).find((r) => r.id === id)).toMatchObject({ quote: 'تجربة رائعة', area: 'جدة' });
    expect((await (await GET()).json()).reviews.some((r: { id: number }) => r.id === id)).toBe(true);
    expect((await DELETE(req('DELETE', { id }))).status).toBe(200);
    expect(await prisma.testimonial.findUnique({ where: { id } })).toBeNull();
    // The home switch is off unless the owner turns it on.
    expect(defaultSettings()['home.showReviews']).toBe(false);
  });
});

describe('programme pages', () => {
  it('edits wording, lists and ages (validated, logged), never slug or kit', async () => {
    const { GET, PATCH } = await import('@/app/(ar)/svc/owner/programs/route');
    const req = (body: unknown) => new Request('http://localhost/svc/owner/programs', {
      method: 'PATCH', headers: { 'content-type': 'application/json', origin: 'http://localhost' }, body: JSON.stringify(body),
    });
    const program = await prisma.program.create({ data: {
      slug: `owner-test-${Date.now()}`, kitCode: 'TEST', nameEn: 'Test Programme', nameAr: 'برنامج اختبار',
      ageMin: 6, ageMax: 9, format: 'online', color: '#11388E', level: 1,
      taglineEn: 'x', taglineAr: 'س', descEn: 'd', descAr: 'و', buildsEn: ['a'], buildsAr: ['أ'], termsEn: [], termsAr: [],
    } });
    try {
      jar.clear();
      expect((await GET()).status).toBe(401);
      asOwner();
      expect((await PATCH(req({ id: program.id, nameAr: '' }))).status).toBe(400);
      expect((await PATCH(req({ id: program.id, descAr: '<img src=x>' }))).status).toBe(400);
      expect((await PATCH(req({ id: program.id, ageMin: 10, ageMax: 8 }))).status).toBe(400);
      const ok = await PATCH(req({ id: program.id, taglineAr: 'سطر جديد', buildsAr: ['روبوت', ' ', 'رافعة'], ageMax: 10, slug: 'hacked', kitCode: 'X' }));
      expect(await ok.json()).toMatchObject({ ok: true, changed: 3 });
      const after = await prisma.program.findUnique({ where: { id: program.id } });
      expect(after).toMatchObject({ taglineAr: 'سطر جديد', buildsAr: ['روبوت', 'رافعة'], ageMax: 10, slug: program.slug, kitCode: 'TEST' });
      const log = await (await auditGet()).json();
      expect(log.entries.some((e: { action: string; label: string }) => e.action === 'program.update' && /السطر التعريفي/.test(e.label))).toBe(true);
    } finally {
      await prisma.program.delete({ where: { id: program.id } });
    }
  });
});

describe('pictures and Google titles', () => {
  // 1x1 PNG
  const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

  it('accepts only real pictures (by their bytes), owner-only, and serves them safely', async () => {
    const { detectImageMime, parseImageUpload, siteImageUrls, clearSiteImagesCache } = await import('@/lib/site-images');
    const { POST, DELETE } = await import('@/app/(ar)/svc/owner/images/route');
    const { GET: media } = await import('@/app/media/[slot]/route');
    expect(detectImageMime(Buffer.from('<svg onload=alert(1)>'))).toBeNull();
    expect(parseImageUpload('data:image/png;base64,' + Buffer.from('<html>').toString('base64'))).toMatchObject({ ok: false, error: 'not_an_image' });
    const req = (method: string, body: unknown) => new Request('http://localhost/svc/owner/images', {
      method, headers: { 'content-type': 'application/json', origin: 'http://localhost' }, body: JSON.stringify(body),
    });
    jar.clear();
    expect((await POST(req('POST', { slot: 'home.hero', dataUrl: PNG }))).status).toBe(401);
    asOwner();
    expect((await POST(req('POST', { slot: 'nope', dataUrl: PNG }))).status).toBe(400);
    expect((await POST(req('POST', { slot: 'home.hero', dataUrl: PNG }))).status).toBe(200);
    clearSiteImagesCache();
    expect((await siteImageUrls())['home.hero']).toMatch(/^\/media\/home\.hero\?v=\d+$/);
    const res = await media(new Request('http://localhost/media/home.hero'), { params: Promise.resolve({ slot: 'home.hero' }) });
    expect(res.headers.get('content-type')).toBe('image/png');
    expect(res.headers.get('x-content-type-options')).toBe('nosniff');
    expect((await media(new Request('http://localhost/media/x'), { params: Promise.resolve({ slot: 'x' }) })).status).toBe(404);
    expect((await DELETE(req('DELETE', { slot: 'home.hero' }))).status).toBe(200);
    expect((await siteImageUrls())['home.hero']).toBe('/v3/casual-hero.webp');
  });

  it('applies the owner\'s Google title and description on top of a page', async () => {
    const { PATCH } = await import('@/app/(ar)/svc/owner/seo/route');
    const { withSeo } = await import('@/lib/site-seo');
    const { clearSiteTextsCache } = await import('@/lib/site-texts');
    const send = (changes: unknown) => PATCH(new Request('http://localhost/svc/owner/seo', {
      method: 'PATCH', headers: { 'content-type': 'application/json', origin: 'http://localhost' }, body: JSON.stringify({ changes }),
    }));
    asOwner();
    expect((await send([{ key: 'contact.title', lang: 'ar', value: 'x'.repeat(80) }])).status).toBe(400);
    expect((await send([{ key: 'contact.title', lang: 'ar', value: 'تواصل مع فناديمي | دروس روبوت أونلاين' }]))).toBeTruthy();
    clearSiteTextsCache();
    const base = { title: 'تواصل معنا', description: 'قديم', openGraph: { title: 'قديم', images: [{ url: 'https://funademy.io/og-default.jpg' }] } };
    const m = await withSeo('contact', 'ar', base);
    expect(m.title).toEqual({ absolute: 'تواصل مع فناديمي | دروس روبوت أونلاين' });
    expect(m.description).toBe('قديم'); // not set → the page's own
    expect((m.openGraph as { title: string }).title).toBe('تواصل مع فناديمي | دروس روبوت أونلاين');
    expect(await withSeo('contact', 'en', base)).toEqual(base); // English untouched
    expect((await send([{ key: 'contact.title', lang: 'ar', value: '' }])).status).toBe(200); // empty = back to the page's own
    clearSiteTextsCache();
    expect((await withSeo('contact', 'ar', base)).title).toBe('تواصل معنا');
    await prisma.siteText.deleteMany({ where: { page: 'seo' } });
  });
});
