/**
 * Ad-measurement helpers (browser only; every function is a safe no-op on
 * the server). Conversions sent to Meta, Snapchat, TikTok and Google:
 *  - lead           → a free trial was booked
 *  - begin_checkout → the parent pressed "pay" on enrollment
 *  - purchase       → an enrollment payment was confirmed (deduplicated by payment id)
 *  - contact        → a WhatsApp button was tapped
 *
 * Nothing is sent unless the visitor accepted the cookie notice (PDPL):
 * the pixels themselves load only after consent (components/tracking).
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
const PURCHASE_COUNTED_KEY = 'fa_purchase_counted';
const ATTR_TTL_MS = 90 * 24 * 60 * 60 * 1000;

const UTM_KEYS = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term'] as const;
const CLICK_KEYS = ['fbclid', 'gclid', 'ttclid', 'ScCid'] as const;
export type Attribution = Partial<Record<(typeof UTM_KEYS)[number] | (typeof CLICK_KEYS)[number], string>> & { at?: number };

type AnyFn = (...args: unknown[]) => unknown;
type TrackWindow = {
  localStorage?: Storage;
  location?: { search: string };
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
 * cookies so the server can honour it for server-side events (lib/tiktok-events.ts).
 * Cleared on "No thanks" or a reset.
 */
export function syncServerConsent(): void {
  if (typeof document === 'undefined') return;
  try {
    const granted = getConsent() === 'granted';
    const age = 180 * 24 * 60 * 60;
    document.cookie = granted
      ? `${CONSENT_KEY}=granted; path=/; max-age=${age}; SameSite=Lax; Secure`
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

/**
 * Remember the latest campaign visit on this device (last non-direct touch,
 * 90 days). Called on every page load; a visit without tags keeps the old one.
 */
export function captureAttribution(now = Date.now()): Attribution | null {
  const w = win();
  const s = store();
  if (!w?.location || !s) return null;
  const fresh = parseAttribution(w.location.search);
  if (Object.keys(fresh).length > 0) {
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

function purchaseAlreadySent(id: string): boolean {
  const s = store();
  if (!s) return false;
  const sent = (s.getItem(PURCHASE_SENT_KEY) ?? '').split(',').filter(Boolean);
  if (sent.includes(id)) return true;
  s.setItem(PURCHASE_SENT_KEY, [...sent.slice(-19), id].join(','));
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
  if (getConsent() !== 'granted') return [];
  const id = data.id != null ? String(data.id) : undefined;
  if (event === 'purchase') {
    if (!id || purchaseAlreadySent(id)) return [];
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

  if (w.fbq) {
    const fbq = w.fbq;
    const metaName = { lead: 'Lead', begin_checkout: 'InitiateCheckout', purchase: 'Purchase', contact: 'Contact' }[event];
    safe('meta', () => fbq('track', metaName, { ...money, ...extra }, id ? { eventID: `${event}-${id}` } : undefined));
  }
  if (w.snaptr && event !== 'contact') {
    const snaptr = w.snaptr;
    const snapName = { lead: 'SIGN_UP', begin_checkout: 'START_CHECKOUT', purchase: 'PURCHASE' }[event];
    safe('snap', () => snaptr('track', snapName, {
      ...(value != null ? { price: value, currency: 'SAR' } : {}),
      ...(id ? { transaction_id: id } : {}),
    }));
  }
  if (w.ttq?.track) {
    const ttq = w.ttq;
    const ttName = { lead: 'SubmitForm', begin_checkout: 'InitiateCheckout', purchase: 'CompletePayment', contact: 'Contact' }[event];
    safe('tiktok', () => ttq.track(ttName, { ...money, ...(event === 'purchase' ? { content_type: 'product' } : {}) }, id ? { event_id: `${event}-${id}` } : undefined));
  }
  if (w.gtag) {
    const gtag = w.gtag;
    const gaName = { lead: 'generate_lead', begin_checkout: 'begin_checkout', purchase: 'purchase', contact: 'whatsapp_click' }[event];
    if (ids.ga4Id) safe('ga4', () => gtag('event', gaName, { ...money, ...extra, ...(event === 'purchase' && id ? { transaction_id: id } : {}) }));
    const label = event === 'lead' ? ids.googleAdsLeadLabel : event === 'purchase' ? ids.googleAdsPurchaseLabel : '';
    if (ids.googleAdsId && label) {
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
