/**
 * Ad measurement (Meta, Snapchat, TikTok, Google), Dec 2026:
 * - ids are validated before they reach an inline script;
 * - Meta/Snapchat/TikTok get nothing before the visitor accepts the cookie
 *   notice; Google's Consent Mode tag gets cookieless conversion pings;
 * - conversions: lead (trial booked), begin_checkout, purchase (deduped), contact;
 * - campaign tags are remembered on the device for 90 days.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'fs';
import path from 'path';
import { TRACKING, sanitizeTrackingIds, trackingEnabled } from '@/config/tracking';
import { googleTagScripts, gtmScripts, pixelScripts } from '@/lib/tracking-scripts';
import {
  ATTR_KEY, CONSENT_KEY, captureAttribution, getAttribution, getConsent, metaClickCookie, parseAttribution, setConsent, track, trackPageView,
} from '@/lib/tracking';

const SRC = path.resolve(__dirname, '..');
const read = (rel: string) => readFileSync(path.join(SRC, rel), 'utf8');

const IDS = sanitizeTrackingIds({
  metaPixelId: '123456789012345',
  snapPixelId: '1a2b3c4d-1111-2222-3333-444455556666',
  tiktokPixelId: 'C1A2B3C4D5E6F7G8H9',
  ga4Id: 'G-ABC123XYZ',
  googleAdsId: 'AW-1234567890',
  gtmId: 'GTM-5NQDNCM2',
  googleAdsLeadLabel: 'leadLabel_1',
  googleAdsPurchaseLabel: 'buyLabel-2',
});

class MemoryStorage {
  private m = new Map<string, string>();
  getItem(k: string) { return this.m.has(k) ? this.m.get(k)! : null; }
  setItem(k: string, v: string) { this.m.set(k, String(v)); }
  removeItem(k: string) { this.m.delete(k); }
  clear() { this.m.clear(); }
  key() { return null; }
  get length() { return this.m.size; }
}

type FakeWindow = {
  localStorage: MemoryStorage; location: { search: string }; dispatchEvent: ReturnType<typeof vi.fn>;
  fbq: ReturnType<typeof vi.fn>; snaptr: ReturnType<typeof vi.fn>; ttq: { track: ReturnType<typeof vi.fn>; page: ReturnType<typeof vi.fn> }; gtag: ReturnType<typeof vi.fn>;
};
let w: FakeWindow;

beforeEach(() => {
  w = {
    localStorage: new MemoryStorage(), location: { search: '' }, dispatchEvent: vi.fn(() => true),
    fbq: vi.fn(), snaptr: vi.fn(), ttq: { track: vi.fn(), page: vi.fn() }, gtag: vi.fn(),
  };
  (globalThis as unknown as { window: FakeWindow }).window = w;
});
afterEach(() => {
  delete (globalThis as unknown as { window?: FakeWindow }).window;
});

describe('tracking ids', () => {
  it('uses the owner\'s real Meta Pixel (6 Dec 2026)', () => {
    expect(TRACKING.metaPixelId).toBe('1186143153793591');
    expect(trackingEnabled()).toBe(true);
  });

  it('accepts only exact id formats, so nothing can be injected into the base codes', () => {
    expect(IDS).toMatchObject({ metaPixelId: '123456789012345', ga4Id: 'G-ABC123XYZ', googleAdsId: 'AW-1234567890' });
    const bad = sanitizeTrackingIds({
      metaPixelId: "123');alert(1);//", snapPixelId: 'not-a-uuid', tiktokPixelId: 'c1<script>', ga4Id: 'UA-1234', googleAdsId: 'AW-12x', gtmId: "GTM-1');x", googleAdsLeadLabel: "a'b",
    });
    expect(Object.values(bad).every((v) => v === '')).toBe(true);
    expect(trackingEnabled(bad)).toBe(false);
    expect(trackingEnabled(IDS)).toBe(true);
  });

  it('builds base codes only for configured platforms', () => {
    expect(pixelScripts(sanitizeTrackingIds({}))).toEqual([]);
    const scripts = pixelScripts(IDS);
    expect(scripts.map((s) => s.id)).toEqual(['fa-meta', 'fa-snap', 'fa-tiktok', 'fa-gtag-src', 'fa-gtag']);
    expect(scripts.find((s) => s.id === 'fa-meta')?.code).toContain("fbq('init','123456789012345')");
    expect(scripts.find((s) => s.id === 'fa-snap')?.code).toContain("snaptr('init','1a2b3c4d-1111-2222-3333-444455556666',{})");
    expect(scripts.find((s) => s.id === 'fa-tiktok')?.code).toContain("ttq.load('C1A2B3C4D5E6F7G8H9')");
    const two = pixelScripts(sanitizeTrackingIds({ tiktokPixelId: 'DCBF7QRC77U56QARDUSG', tiktokPixelId2: 'DCB987RC77UA64125AP0' }));
    expect(two.find((s) => s.id === 'fa-tiktok')?.code).toContain("ttq.load('DCBF7QRC77U56QARDUSG');ttq.load('DCB987RC77UA64125AP0');ttq.page();");
    // GA4 always loads from googleTagScripts(), so it is never configured twice here.
    expect(scripts.find((s) => s.id === 'fa-gtag-src')?.src).toBe('https://www.googletagmanager.com/gtag/js?id=AW-1234567890');
    const gtag = scripts.find((s) => s.id === 'fa-gtag')?.code ?? '';
    expect(gtag).not.toContain("gtag('config','G-ABC123XYZ')");
    expect(gtag).toContain("gtag('config','AW-1234567890')");
    // GA4 alone (no Google Ads id): nothing extra after consent.
    expect(pixelScripts({ ...IDS, googleAdsId: '' }).some((s) => s.id.startsWith('fa-gtag'))).toBe(false);
  });

  it('loads the owner\'s Google Analytics directly, so site events reach Google Ads', () => {
    expect(TRACKING.ga4Id).toBe('G-7CX42JC7NH');
    // The GTM container ignored the site's events (6 Dec 2026), so it is off unless set by env.
    expect(TRACKING.gtmId).toBe('');
    const scripts = googleTagScripts(TRACKING);
    expect(scripts.map((s) => s.id)).toEqual(['fa-ga4', 'fa-ga4-src']);
    expect(scripts[1].src).toBe('https://www.googletagmanager.com/gtag/js?id=G-7CX42JC7NH');
    const code = scripts[0].code ?? '';
    expect(code).toContain("localStorage.getItem('fa_consent')==='granted'");
    expect(code).toContain("var faC=faOk?'granted':'denied'");
    expect(code).toContain("gtag('consent','default',{ad_storage:faC");
    expect(code).toContain("gtag('config','G-7CX42JC7NH')");
    expect(code.indexOf("gtag('consent','default'")).toBeLessThan(code.indexOf("gtag('config'"));
    expect(pixelScripts(TRACKING).some((s) => (s.code ?? '').includes("gtag('config','G-7CX42JC7NH')"))).toBe(false);
    expect(googleTagScripts(sanitizeTrackingIds({}))).toEqual([]);
    // A container id, if ever set again, takes over instead.
    expect(googleTagScripts(IDS).map((s) => s.id)).toEqual(['fa-gtm', 'fa-gtm-src']);
  });

  it('builds Tag Manager separately, starting in denied consent unless this device accepted', () => {
    expect(gtmScripts(sanitizeTrackingIds({}))).toEqual([]);
    const scripts = gtmScripts(IDS);
    expect(scripts.map((s) => s.id)).toEqual(['fa-gtm', 'fa-gtm-src']);
    expect(scripts[1].src).toBe('https://www.googletagmanager.com/gtm.js?id=GTM-5NQDNCM2');
    const code = scripts[0].code ?? '';
    expect(code).toContain("localStorage.getItem('fa_consent')==='granted'");
    expect(code).toContain("var faC=faOk?'granted':'denied'");
    expect(code).toContain("gtag('consent','default',{ad_storage:faC");
    expect(code).toContain("event:'gtm.js'");
  });
});

describe('consent', () => {
  it('before acceptance, and after "No thanks", only Google\'s Consent Mode tag hears a conversion (cookieless)', () => {
    expect(getConsent()).toBeNull();
    expect(track('lead', { id: 1 }, IDS)).toEqual(['ga4']);
    setConsent('denied');
    expect(track('lead', { id: 2 }, IDS)).toEqual(['ga4']);
    trackPageView();
    // Meta, Snapchat and TikTok get nothing; their pixels never load without consent.
    expect(w.fbq).not.toHaveBeenCalled();
    expect(w.snaptr).not.toHaveBeenCalled();
    expect(w.ttq.track).not.toHaveBeenCalled();
    expect(w.ttq.page).not.toHaveBeenCalled();
    // GA4 runs in denied mode from the first page: no cookies, no ad identifiers.
    expect(w.gtag).toHaveBeenCalledWith('event', 'generate_lead', {});
    // The Google Ads tag itself loads only after acceptance.
    expect(w.gtag).not.toHaveBeenCalledWith('event', 'conversion', expect.anything());
    expect(w.dispatchEvent).toHaveBeenCalled();
  });

  it('"change my choice" clears the stored answer', () => {
    setConsent('granted');
    expect(w.localStorage.getItem(CONSENT_KEY)).toBe('granted');
    setConsent(null);
    expect(getConsent()).toBeNull();
  });
});

describe('a payment seen before the visitor accepts', () => {
  it('is pinged to Google without cookies, and still reaches the ad pixels after acceptance', () => {
    expect(track('purchase', { id: 31, value: 1950 }, IDS)).toEqual(['ga4']);
    expect(track('purchase', { id: 31, value: 1950 }, IDS)).toEqual([]); // same page reloaded, still no consent
    setConsent('granted');
    expect(track('purchase', { id: 31, value: 1950 }, IDS)).toEqual(['meta', 'snap', 'tiktok', 'ga4', 'google_ads']);
    expect(track('purchase', { id: 31, value: 1950 }, IDS)).toEqual([]);
  });
});

describe('conversions after consent', () => {
  beforeEach(() => setConsent('granted'));

  it('a booked free trial is a lead on every platform', () => {
    expect(track('lead', { id: 42, program: 'smartivo', format: 'online' }, IDS)).toEqual(['meta', 'snap', 'tiktok', 'ga4', 'google_ads']);
    expect(w.fbq).toHaveBeenCalledWith('track', 'Lead', { program: 'smartivo' }, { eventID: 'lead-42' });
    expect(w.snaptr).toHaveBeenCalledWith('track', 'SIGN_UP', { transaction_id: '42' });
    expect(w.ttq.track).toHaveBeenCalledWith('SubmitForm', {}, { event_id: 'lead-42' });
    expect(w.gtag).toHaveBeenCalledWith('event', 'generate_lead', { program: 'smartivo' });
    expect(w.gtag).toHaveBeenCalledWith('event', 'conversion', { send_to: 'AW-1234567890/leadLabel_1' });
  });

  it('a paid enrollment is a purchase in SAR, sent once per payment', () => {
    expect(track('purchase', { value: 1950 }, IDS)).toEqual([]); // no payment id → never sent
    expect(track('purchase', { id: 7, value: 1950 }, IDS)).toHaveLength(5);
    expect(w.fbq).toHaveBeenCalledWith('track', 'Purchase', { value: 1950, currency: 'SAR' }, { eventID: 'purchase-7' });
    expect(w.snaptr).toHaveBeenCalledWith('track', 'PURCHASE', { price: 1950, currency: 'SAR', transaction_id: '7' });
    expect(w.ttq.track).toHaveBeenCalledWith('CompletePayment', { value: 1950, currency: 'SAR', content_type: 'product' }, { event_id: 'purchase-7' });
    expect(w.gtag).toHaveBeenCalledWith('event', 'purchase', { value: 1950, currency: 'SAR', transaction_id: '7' });
    expect(w.gtag).toHaveBeenCalledWith('event', 'conversion', { send_to: 'AW-1234567890/buyLabel-2', value: 1950, currency: 'SAR', transaction_id: '7' });
    // Reloading the "paid" page must not count the same payment again.
    expect(track('purchase', { id: 7, value: 1950 }, IDS)).toEqual([]);
  });

  it('WhatsApp taps and checkout starts are measured too', () => {
    expect(track('contact', {}, IDS)).toEqual(['meta', 'tiktok', 'ga4']);
    expect(w.fbq).toHaveBeenCalledWith('track', 'Contact', {}, undefined);
    expect(track('begin_checkout', { value: 1380 }, IDS)).toEqual(['meta', 'snap', 'tiktok', 'ga4']);
    expect(w.snaptr).toHaveBeenCalledWith('track', 'START_CHECKOUT', { price: 1380, currency: 'SAR' });
  });

  it('a broken pixel never breaks the page', () => {
    w.fbq.mockImplementation(() => { throw new Error('blocked'); });
    expect(track('lead', { id: 1 }, IDS)).toEqual(['snap', 'tiktok', 'ga4', 'google_ads']);
  });

  it('adds the remembered campaign to lead events', () => {
    w.location.search = '?utm_source=snapchat&utm_medium=paid&utm_campaign=jan-launch';
    captureAttribution();
    w.location.search = '';
    track('lead', { id: 9 }, IDS);
    expect(w.fbq).toHaveBeenCalledWith('track', 'Lead', { utm_source: 'snapchat', utm_medium: 'paid', utm_campaign: 'jan-launch' }, { eventID: 'lead-9' });
  });
});

describe('campaign memory', () => {
  it('reads campaign tags and ad click ids from the landing URL', () => {
    expect(parseAttribution('?utm_source=tiktok&utm_campaign=x&fbclid=abc&gclid=g1&ttclid=t1&ScCid=s1&other=1')).toEqual({
      utm_source: 'tiktok', utm_campaign: 'x', fbclid: 'abc', gclid: 'g1', ttclid: 't1', ScCid: 's1',
    });
    expect(parseAttribution(`?utm_campaign=${'a'.repeat(500)}`).utm_campaign).toHaveLength(120);
  });

  it('keeps the last campaign visit for 90 days and ignores untagged visits', () => {
    const t0 = Date.UTC(2026, 11, 10);
    w.location.search = '?utm_source=meta&fbclid=CLICK1';
    expect(captureAttribution(t0)).toMatchObject({ utm_source: 'meta', fbclid: 'CLICK1', at: t0 });
    w.location.search = '';
    expect(captureAttribution(t0 + 1000)).toMatchObject({ utm_source: 'meta' });
    expect(getAttribution(t0 + 91 * 86_400_000)).toBeNull();
    expect(JSON.parse(w.localStorage.getItem(ATTR_KEY)!)).toMatchObject({ fbclid: 'CLICK1' });
    expect(metaClickCookie(getAttribution(t0 + 1000))).toBe(`fb.1.${t0}.CLICK1`);
    expect(metaClickCookie(null)).toBeNull();
  });
});

describe('wiring', () => {
  it('every public page loads the notice + pixels, staff pages never do', () => {
    // IDs come from the owner panel's settings (lib/tracking-settings.ts).
    expect(read('app/(ar)/layout.tsx')).toContain('<Tracking lang="ar" ids={trackingIdsFromSettings(settings)} />');
    expect(read('app/en/layout.tsx')).toContain('<Tracking lang="en" ids={trackingIdsFromSettings(settings)} />');
    const comp = read('components/tracking/Tracking.tsx');
    expect(comp).toContain("const PRIVATE_SEGMENTS = ['/admin', '/instructor', '/owner'];");
    // Without acceptance only Tag Manager (denied consent mode) loads — never the ad pixels.
    expect(comp).toContain("if (consent !== 'granted') return gtm;");
    expect(comp).toContain('if (isPrivate) return null;');
  });

  it('conversions fire at the right moments', () => {
    expect(read('components/book/BookingFlow.tsx')).toContain("track('lead', { id: data?.id");
    const enroll = read('components/enroll/EnrollFlow.tsx');
    expect(enroll).toContain("track('purchase', { id: paidId, value: dp.totalSar })");
    expect(enroll).toContain("track('begin_checkout'");
    expect(read('components/WhatsAppFloat.tsx')).toContain("track('contact'");
    expect(read('components/contact/TrackedWaLink.tsx')).toContain("track('contact'");
  });

  it('the privacy policy explains ad measurement and lets parents change their choice', () => {
    const ar = read('app/(ar)/privacy/page.tsx');
    const en = read('app/en/privacy/page.tsx');
    expect(ar).toContain('ملفات تعريف الارتباط وقياس الإعلانات');
    expect(ar).toContain('<CookieChoiceButton lang="ar" />');
    expect(en).toContain('Cookies and ad measurement');
    expect(en).toContain('<CookieChoiceButton lang="en" />');
  });
});
