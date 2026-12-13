/**
 * Where a trial booking came from (which ad or website), saved with the
 * booking so the owner can see which ads bring real families. Client-safe.
 * The browser works the source out (lib/tracking.ts adSource); the server
 * only accepts short, plain values.
 */
export type BookingSource = { source: string; campaign: string | null; clickId: string | null };

const SOURCE_RE = /^[a-z0-9][a-z0-9_.-]{0,39}$/;
const CLICK_ID_RE = /^[A-Za-z0-9._-]{1,200}$/;

/** Validates the booking form's `attribution` field. Anything odd is dropped, never an error. */
export function parseBookingSource(raw: unknown): BookingSource | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  const source = typeof r.source === 'string' ? r.source.trim().toLowerCase() : '';
  if (!SOURCE_RE.test(source)) return null;
  const campaign = typeof r.campaign === 'string' ? r.campaign.replace(/[<>"'`\\\u0000-\u001f]/g, '').trim().slice(0, 80) : '';
  const clickId = typeof r.clickId === 'string' && CLICK_ID_RE.test(r.clickId) ? r.clickId : '';
  return { source, campaign: campaign || null, clickId: clickId || null };
}

export type GoogleClickType = 'gclid' | 'gbraid' | 'wbraid';
export type GoogleClick = { id: string; type: GoogleClickType };
const GOOGLE_CLICK_TYPES = new Set<string>(['gclid', 'gbraid', 'wbraid']);

/**
 * Validates the booking form's `googleClick` field ({ id, type }): the Google
 * Ads click id saved with the booking for the Google Ads import file
 * (lib/google-ads-import.ts). Anything odd is dropped, never an error.
 */
export function parseGoogleClick(raw: unknown): GoogleClick | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.type !== 'string' || !GOOGLE_CLICK_TYPES.has(r.type)) return null;
  if (typeof r.id !== 'string' || !CLICK_ID_RE.test(r.id)) return null;
  return { id: r.id, type: r.type as GoogleClickType };
}

/** The visitor's cookie-notice answer when booking: accepted, "No thanks", or never answered. */
export type ConsentChoice = 'accepted' | 'declined' | 'none';
/** Reads the fa_consent cookie value (lib/tracking.ts syncServerConsent). */
export function consentChoice(cookie: string | undefined): ConsentChoice {
  return cookie === 'granted' ? 'accepted' : cookie === 'denied' ? 'declined' : 'none';
}

/** Arabic names for the owner and staff screens. */
const LABELS: Record<string, string> = {
  google_ads: 'إعلان جوجل',
  tiktok_ads: 'إعلان تيك توك',
  snapchat_ads: 'إعلان سناب شات',
  meta_ads: 'إعلان ميتا',
  facebook_instagram: 'فيسبوك / إنستغرام',
  google_search: 'بحث جوجل (بدون إعلان)',
  bing_search: 'بحث Bing',
  other_search: 'محرك بحث آخر',
  instagram: 'إنستغرام',
  facebook: 'فيسبوك',
  tiktok: 'تيك توك (بدون إعلان)',
  snapchat: 'سناب شات (بدون إعلان)',
  x: 'إكس (تويتر)',
  youtube: 'يوتيوب',
  whatsapp: 'واتساب',
  linkedin: 'لينكدإن',
  other_website: 'موقع آخر',
  other: 'أخرى',
  direct: 'مباشر / غير معروف',
};

/** Paid ad channels (the ones the owner pays for per click). */
export const PAID_SOURCES = new Set(['google_ads', 'tiktok_ads', 'snapchat_ads', 'meta_ads']);

export function sourceLabel(source: string | null | undefined): string {
  if (!source) return 'غير مسجّل';
  return LABELS[source] ?? source;
}
