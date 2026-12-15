/**
 * Ad-measurement helpers (browser only; every function is a safe no-op on
 * the server). Conversions sent to Meta, Snapchat, TikTok and Google:
 *  - lead           → a free trial was booked
 *  - begin_checkout → the parent pressed "pay" on enrollment
 *  - purchase       → an enrollment payment was confirmed (deduplicated by payment id)
 *  - contact        → a WhatsApp button was tapped
 *
 * Meta, Snapchat and TikTok get nothing unless the visitor accepted the
 * cookie notice (PDPL): their pixels load only after consent. Google's tag runs
 * in Consent Mode from the first page: before acceptance (or after "No thanks")
 * it sends cookieless, identifier-free pings only, so a booking is still
 * counted (and modelled) in Google Ads without any cookie.
 * Campaign tags (utm_*) and ad click ids are remembered on the device from
 * the landing page so a later acceptance still credits the right campaign.
 */
import { TRACKING, type TrackingIds } from '@/config/tracking';
import { trackEvent, type AnalyticsData } from '@/lib/analytics';

export type Consent = 'granted' | 'denied';
export type TrackEvent = 'lead' | 'begin_checkout' | 'purchase' | 'contact';
export type TrackData = { id?: string | number; value?: number; program?: string; format?: string; location?: string; items?: number };

export const CONSENT_KEY = 'fa_consent';
export const CONSENT_EVENT = 'fa-consent-change';
export const ATTR_KEY = 'fa_attr';
const PURCHASE_SENT_KEY = 'fa_purchase_sent';
/** Purchases already pinged to Google without cookies (before/without consent). */
const PURCHASE_PING_KEY = 'fa_purchase_ping';
const PURCHASE_COUNTED_KEY = 'fa_purchase_counted';
const ATTR_TTL_MS = 90 * 24 * 60 * 60 * 1000;

const UTM_KEYS = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term'] as const;
// gbraid/wbraid: Google's click ids on iPhone (Apple privacy rules) instead of gclid.
const CLICK_KEYS = ['fbclid', 'gclid', 'gbraid', 'wbraid', 'ttclid', 'ScCid'] as const;
/** Click ids only paid ads add (fbclid is also on unpaid Facebook/Instagram links). */
const PAID_CLICK_KEYS = ['gclid', 'gbraid', 'wbraid', 'ttclid', 'ScCid'] as const;
export type Attribution = Partial<Record<(typeof UTM_KEYS)[number] | (typeof CLICK_KEYS)[number], string>> & { ref?: string; at?: number };

type AnyFn = (...args: unknown[]) => unknown;
type TrackWindow = {
  localStorage?: Storage;
  location?: { search: string; pathname?: string };
  dispatchEvent?: (e: Event) => boolean;
  fbq?: AnyFn;
  snaptr?: AnyFn;
  ttq?: { track: AnyFn; page?: AnyFn };
  gtag?: AnyFn;
};

const win = (): TrackWindow | null => (typeof window === 'undefined' ? null : (window as unknown as TrackWindow));

function store(): Storage | null {
  try {
    return win()?.localStorage ?? null;
  } catch {
    return null; // Safari private mode, blocked storage
  }
}

export function getConsent(): Consent | null {
  const v = store()?.getItem(CONSENT_KEY);
  return v === 'granted' || v === 'denied' ? v : null;
}

/**
 * Mirrors the cookie choice (and a remembered TikTok click id) into first-party
 * cookies so the server can honour it for server-side events (lib/tiktok-events.ts)
 * and record the answer with a booking (lib/google-ads-import.ts).
 * "granted" or "denied" ("No thanks"); cleared when unanswered or reset.
 * Server code must treat only "granted" as consent.
 */
export function syncServerConsent(): void {
  if (typeof document === 'undefined') return;
  try {
    const consent = getConsent();
    const granted = consent === 'granted';
    const age = 180 * 24 * 60 * 60;
    document.cookie = consent
      ? `${CONSENT_KEY}=${consent}; path=/; max-age=${age}; SameSite=Lax; Secure`
      : `${CONSENT_KEY}=; path=/; max-age=0; SameSite=Lax; Secure`;
    const ttclid = granted ? getAttribution()?.ttclid : undefined;
    document.cookie = ttclid && /^[A-Za-z0-9._-]{1,200}$/.test(ttclid)
      ? `fa_ttclid=${ttclid}; path=/; max-age=${90 * 24 * 60 * 60}; SameSite=Lax; Secure`
      : 'fa_ttclid=; path=/; max-age=0; SameSite=Lax; Secure';
  } catch {
    /* cookies blocked */
  }
}

export function setConsent(value: Consent | null) {
  const s = store();
  if (!s) return;
  if (value) s.setItem(CONSENT_KEY, value);
  else s.removeItem(CONSENT_KEY);
  syncServerConsent();
  try {
    win()?.dispatchEvent?.(new Event(CONSENT_EVENT));
  } catch {
    /* older browsers */
  }
}

/** Reads campaign tags and ad click ids from a URL query string (max 120 chars each). */
export function parseAttribution(search: string): Attribution {
  const params = new URLSearchParams(search);
  const out: Attribution = {};
  for (const key of [...UTM_KEYS, ...CLICK_KEYS]) {
    const v = params.get(key);
    if (v && v.trim()) out[key] = v.trim().slice(0, 120);
  }
  return out;
}

/** The site's own hosts: a referrer from these is not a new visit. */
const OWN_HOST = /(^|\.)funademy\.io$|^localhost$|\.replit\.(dev|app)$/;

/** Host of an external referrer (another website that linked here), or ''. */
export function externalReferrer(referrer: string | undefined): string {
  try {
    const host = new URL(String(referrer ?? '')).hostname.toLowerCase();
    return host && !OWN_HOST.test(host) ? host.slice(0, 80) : '';
  } catch {
    return '';
  }
}

/**
 * document.referrer keeps the first page's referrer for the whole visit
 * (client-side navigation never changes it), so it is read once per page load:
 * otherwise a later page would overwrite the ad click just remembered.
 */
let referrerRead = false;
/** Signed-in and payment pages: never a landing page. */
const NON_LANDING = /^(\/en)?\/(enroll|account|portal|learn|admin|instructor|owner|nelc)(\/|$)/;

/**
 * Remember the latest campaign visit on this device (last non-direct touch,
 * 90 days). Called on every page load; a visit without tags keeps the old one.
 * A visit from another website without tags (for example Google search or an
 * Instagram bio link) is remembered by its referrer host.
 */
export function captureAttribution(now = Date.now()): Attribution | null {
  const w = win();
  const s = store();
  if (!w?.location || !s) return null;
  const fresh: Attribution = parseAttribution(w.location.search);
  if (!referrerRead) {
    referrerRead = true;
    // Only on public pages and only when nothing is remembered yet: a return
    // from the payment page (bank / Moyasar referrer) or a later search visit
    // must not replace the ad click that brought the family.
    const publicPage = !NON_LANDING.test(w.location.pathname ?? '/');
    const ref = Object.keys(fresh).length === 0 && publicPage && !getAttribution(now) && typeof document !== 'undefined'
      ? externalReferrer(document.referrer) : '';
    if (ref) fresh.ref = ref;
  }
  if (Object.keys(fresh).length > 0) {
    // A paid ad click is kept over a later untagged-but-for-fbclid visit:
    // Facebook/Instagram add fbclid to ordinary (unpaid) links too.
    const stored = getAttribution(now);
    const onlyFbclid = Object.keys(fresh).every((k) => k === 'fbclid' || k === 'ref');
    if (stored && onlyFbclid && PAID_CLICK_KEYS.some((k) => stored[k])) return stored;
    const value = { ...fresh, at: now };
    s.setItem(ATTR_KEY, JSON.stringify(value));
    return value;
  }
  return getAttribution(now);
}

export function getAttribution(now = Date.now()): Attribution | null {
  try {
    const raw = store()?.getItem(ATTR_KEY);
    if (!raw) return null;
    const value = JSON.parse(raw) as Attribution;
    if (!value.at || now - value.at > ATTR_TTL_MS) return null;
    return value;
  } catch {
    return null;
  }
}

/** Where a visit came from, in a few plain words (no personal data). */
export type AdSource = { source: string; campaign?: string; clickId?: string };

const SOURCE_RE = /^[a-z0-9][a-z0-9_.-]{0,39}$/;

/** Plain channel name for a referrer host. */
export function referrerSource(host: string): string {
  const rules: [RegExp, string][] = [
    [/(^|\.)google\./, 'google_search'],
    [/(^|\.)bing\.com$/, 'bing_search'],
    [/(^|\.)(yahoo|duckduckgo|yandex)\./, 'other_search'],
    [/(^|\.)instagram\.com$/, 'instagram'],
    [/(^|\.)(facebook\.com|fb\.com|fb\.me)$/, 'facebook'],
    [/(^|\.)tiktok\.com$/, 'tiktok'],
    [/(^|\.)snapchat\.com$/, 'snapchat'],
    [/(^|\.)(t\.co|x\.com|twitter\.com)$/, 'x'],
    [/(^|\.)(youtube\.com|youtu\.be)$/, 'youtube'],
    [/(^|\.)(whatsapp\.com|wa\.me)$/, 'whatsapp'],
    [/(^|\.)linkedin\.com$/, 'linkedin'],
  ];
  return rules.find(([re]) => re.test(host))?.[1] ?? 'other_website';
}

/**
 * Channel of the remembered visit: an ad click id wins (it proves a paid
 * click), then the campaign tag, else "direct". fbclid alone is also added to
 * ordinary (unpaid) Facebook/Instagram links, so it reads "facebook_instagram".
 */
export function adSource(attr: Attribution | null): AdSource {
  if (!attr) return { source: 'direct' };
  const campaign = attr.utm_campaign?.replace(/[<>"'`\\]/g, '').slice(0, 80) || undefined;
  const clickId = attr.gclid ?? attr.gbraid ?? attr.wbraid ?? attr.ttclid ?? attr.ScCid ?? attr.fbclid;
  let source = 'direct';
  if (attr.gclid || attr.gbraid || attr.wbraid) source = 'google_ads';
  else if (attr.ttclid) source = 'tiktok_ads';
  else if (attr.ScCid) source = 'snapchat_ads';
  else if (attr.utm_source) {
    const tag = attr.utm_source.trim().toLowerCase().replace(/\s+/g, '_');
    source = SOURCE_RE.test(tag) ? tag : 'other';
  } else if (attr.fbclid) source = 'facebook_instagram';
  else if (attr.ref) source = referrerSource(attr.ref);
  return { source, ...(campaign ? { campaign } : {}), ...(clickId ? { clickId } : {}) };
}

/**
 * The remembered Google Ads click id and its kind (gclid first; gbraid/wbraid
 * on iPhones). Saved with a trial booking on the site's own server so the
 * booking can be reported to Google Ads by import file; no pixel is involved.
 */
export function googleClick(attr: Attribution | null): { id: string; type: 'gclid' | 'gbraid' | 'wbraid' } | null {
  if (!attr) return null;
  if (attr.gclid) return { id: attr.gclid, type: 'gclid' };
  if (attr.gbraid) return { id: attr.gbraid, type: 'gbraid' };
  if (attr.wbraid) return { id: attr.wbraid, type: 'wbraid' };
  return null;
}

/**
 * Meta reads fbclid only from the current URL. If the visitor accepts the
 * notice on a later page, rebuild its first-party click cookie from the
 * remembered landing click id (documented format fb.1.<ms>.<fbclid>).
 */
export function metaClickCookie(attr: Attribution | null): string | null {
  if (!attr?.fbclid || !attr.at) return null;
  return `fb.1.${attr.at}.${attr.fbclid}`;
}

function campaignParams(attr: Attribution | null) {
  if (!attr) return {};
  const out: Record<string, string> = {};
  if (attr.utm_source) out.utm_source = attr.utm_source;
  if (attr.utm_medium) out.utm_medium = attr.utm_medium;
  if (attr.utm_campaign) out.utm_campaign = attr.utm_campaign;
  return out;
}

function purchaseAlreadySent(id: string, key: string = PURCHASE_SENT_KEY): boolean {
  const s = store();
  if (!s) return false;
  const sent = (s.getItem(key) ?? '').split(',').filter(Boolean);
  if (sent.includes(id)) return true;
  s.setItem(key, [...sent.slice(-19), id].join(','));
  return false;
}

/**
 * Anonymous site analytics (Replit), independent of the ad-cookie choice.
 * Same four conversions, under plain names; no ids or personal details.
 */
function countConversion(event: TrackEvent, data: TrackData): void {
  const name = { lead: 'trial_booked', begin_checkout: 'checkout_started', purchase: 'enrollment_paid', contact: 'whatsapp_tap' }[event];
  if (event === 'purchase') {
    const id = data.id != null ? String(data.id) : '';
    const s = store();
    if (!id || !s) return;
    const counted = (s.getItem(PURCHASE_COUNTED_KEY) ?? '').split(',').filter(Boolean);
    if (counted.includes(id)) return;
    s.setItem(PURCHASE_COUNTED_KEY, [...counted.slice(-19), id].join(','));
  }
  const props: AnalyticsData = {};
  if (typeof data.value === 'number' && Number.isFinite(data.value)) props.value_sar = Math.max(0, Math.round(data.value));
  if (data.program) props.program = data.program.slice(0, 60);
  if (data.format) props.format = data.format.slice(0, 30);
  if (data.location) props.location = data.location.slice(0, 40);
  if (typeof data.items === 'number') props.children = data.items;
  const utm = getAttribution();
  props.source = adSource(utm).source;
  if (utm?.utm_source) props.utm_source = utm.utm_source.slice(0, 60);
  if (utm?.utm_campaign) props.utm_campaign = utm.utm_campaign.slice(0, 60);
  trackEvent(name, Object.keys(props).length ? props : undefined);
}

/** IDs from the owner panel, set by components/tracking/Tracking.tsx on the page. */
let runtimeIds: TrackingIds | null = null;
export function setTrackingIds(ids: TrackingIds | null) {
  runtimeIds = ids;
}

/** Send one conversion to every loaded platform. Returns the platforms called. */
export function track(event: TrackEvent, data: TrackData = {}, ids: TrackingIds = runtimeIds ?? TRACKING): string[] {
  const w = win();
  if (!w) return [];
  countConversion(event, data);
  const consented = getConsent() === 'granted';
  const id = data.id != null ? String(data.id) : undefined;
  if (event === 'purchase') {
    // Two lists: a payment pinged to Google before the visitor accepted must
    // still reach the ad pixels once they accept (and reload the paid page).
    if (!id || purchaseAlreadySent(id, consented ? PURCHASE_SENT_KEY : PURCHASE_PING_KEY)) return [];
  }
  const value = typeof data.value === 'number' && Number.isFinite(data.value) ? Math.max(0, data.value) : undefined;
  const money = value != null ? { value, currency: 'SAR' } : {};
  const extra = { ...campaignParams(getAttribution()), ...(data.program ? { program: data.program } : {}) };
  const called: string[] = [];
  const safe = (name: string, fn: () => void) => {
    try {
      fn();
      called.push(name);
    } catch {
      /* a broken pixel must never break the page */
    }
  };

  // Without acceptance only Google's Consent Mode tag hears about it (cookieless).
  if (consented && w.fbq) {
    const fbq = w.fbq;
    const metaName = { lead: 'Lead', begin_checkout: 'InitiateCheckout', purchase: 'Purchase', contact: 'Contact' }[event];
    safe('meta', () => fbq('track', metaName, { ...money, ...extra }, id ? { eventID: `${event}-${id}` } : undefined));
  }
  if (consented && w.snaptr && event !== 'contact') {
    const snaptr = w.snaptr;
    const snapName = { lead: 'SIGN_UP', begin_checkout: 'START_CHECKOUT', purchase: 'PURCHASE' }[event];
    safe('snap', () => snaptr('track', snapName, {
      ...(value != null ? { price: value, currency: 'SAR' } : {}),
      ...(id ? { transaction_id: id } : {}),
    }));
  }
  if (consented && w.ttq?.track) {
    const ttq = w.ttq;
    const ttName = { lead: 'SubmitForm', begin_checkout: 'InitiateCheckout', purchase: 'CompletePayment', contact: 'Contact' }[event];
    safe('tiktok', () => ttq.track(ttName, { ...money, ...(event === 'purchase' ? { content_type: 'product' } : {}) }, id ? { event_id: `${event}-${id}` } : undefined));
  }
  if (w.gtag) {
    const gtag = w.gtag;
    const gaName = { lead: 'generate_lead', begin_checkout: 'begin_checkout', purchase: 'purchase', contact: 'whatsapp_click' }[event];
    if (ids.ga4Id) safe('ga4', () => gtag('event', gaName, { ...money, ...extra, ...(event === 'purchase' && id ? { transaction_id: id } : {}) }));
    const label = event === 'lead' ? ids.googleAdsLeadLabel : event === 'purchase' ? ids.googleAdsPurchaseLabel : '';
    // The Google Ads tag itself loads only after acceptance (tracking-scripts.ts).
    if (consented && ids.googleAdsId && label) {
      safe('google_ads', () => gtag('event', 'conversion', {
        send_to: `${ids.googleAdsId}/${label}`, ...money, ...(event === 'purchase' && id ? { transaction_id: id } : {}),
      }));
    }
  }
  return called;
}

/** Page view on client-side navigation (the base codes count the first page). */
export function trackPageView(): void {
  const w = win();
  if (!w || getConsent() !== 'granted') return;
  // Meta's pixel and GA4 (enhanced measurement) already record history-based
  // page views on their own; sending them here would double count.
  try { w.snaptr?.('track', 'PAGE_VIEW'); } catch { /* ignore */ }
  try { w.ttq?.page?.(); } catch { /* ignore */ }
}
