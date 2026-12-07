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
