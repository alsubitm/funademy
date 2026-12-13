/**
 * Google Ads offline click-conversion import ("conversions from clicks"),
 * Dec 2026. Google Ads only hears about a trial booking from the browser tag
 * when the visitor accepted the cookie notice, so most Google-ad bookings were
 * never counted. This file reports every confirmed trial booking that carries
 * a Google click id (gclid, or gbraid/wbraid on iPhones) back to Google Ads.
 *
 * Format (Google Ads Help 7014069, checked Dec 2026): a `Parameters:TimeZone=`
 * row, then fixed headers, one row per conversion; conversion time
 * `yyyy-MM-dd HH:mm:ss+z`. Each row fills exactly one click-id column.
 *
 * The file holds NO personal details: only the click id, the conversion name
 * and the conversion time. Trials are free, so no value or currency.
 *
 * Used by the owner panel download (/svc/owner/google-ads-import) and the
 * password-protected feed Google Ads fetches on a schedule (/svc/google-ads/conversions).
 */
import { prisma } from '@/lib/db';
import { getSiteSettings } from '@/lib/site-settings';
import type { GoogleClickType } from '@/lib/booking-source';

/** Must match the conversion action's name in Google Ads exactly. */
export const CONVERSION_NAME = 'Trial booked (site import)';
export const TIME_ZONE = 'Asia/Riyadh';
/** Riyadh has no daylight saving time: always UTC+3. */
const RIYADH_OFFSET_MS = 3 * 60 * 60_000;
/** Google accepts click conversions up to 90 days after the click. */
export const WINDOW_DAYS = 90;
export const HEADERS = ['Google Click ID', 'GBRAID', 'WBRAID', 'Conversion Name', 'Conversion Time'] as const;

/** Reasons staff can give for keeping a booking out of the file. */
export const EXCLUSIONS = ['cancelled', 'test', 'staff'] as const;
export type Exclusion = (typeof EXCLUSIONS)[number];
export const isExclusion = (v: unknown): v is Exclusion => typeof v === 'string' && (EXCLUSIONS as readonly string[]).includes(v);
export const EXCLUSION_LABELS: Record<Exclusion, string> = { cancelled: 'ملغى', test: 'حجز تجريبي للاختبار', staff: 'حجز من الموظفين' };

export type InclusionMode = 'all' | 'consented';
export const INCLUSION_LABELS: Record<InclusionMode, { ar: string; en: string }> = {
  all: { ar: 'كل الحجوزات التي تحمل معرّف نقرة جوجل', en: 'All bookings with a Google click identifier' },
  consented: { ar: 'فقط الحجوزات التي وافق زائرها على إشعار ملفات الارتباط', en: 'Only bookings where the visitor accepted the cookie notice' },
};

const CLICK_ID_RE = /^[A-Za-z0-9._-]{1,200}$/;

export type ImportBooking = {
  createdAt: Date;
  googleClickId: string | null;
  googleClickIdType: string | null;
  adSource: string | null;
  adClickId: string | null;
  adConsentAtBooking: boolean | null;
  adImportExclusion: string | null;
};
export type ImportRow = { clickId: string; type: GoogleClickType; at: Date };

/** `yyyy-MM-dd HH:mm:ss+0300` in Riyadh time. */
export function riyadhTime(d: Date): string {
  const iso = new Date(d.getTime() + RIYADH_OFFSET_MS).toISOString();
  return `${iso.slice(0, 10)} ${iso.slice(11, 19)}+0300`;
}

/**
 * Which bookings go in the file, and with which click id. Bookings made before
 * Dec 2026 kept a Google click id only with cookie consent (adClickId, source
 * google_ads) and did not record its kind: those are reported as gclid, the
 * kind the browser preferred.
 */
export function selectRows(bookings: ImportBooking[], mode: InclusionMode, now: Date): ImportRow[] {
  const since = now.getTime() - WINDOW_DAYS * 86_400_000;
  const rows: ImportRow[] = [];
  for (const b of bookings) {
    const t = b.createdAt.getTime();
    if (t < since || t > now.getTime()) continue;
    if (b.adImportExclusion) continue; // cancelled, test or staff
    const legacy = !b.googleClickId && b.adSource === 'google_ads' && b.adClickId ? b.adClickId : null;
    const clickId = b.googleClickId ?? legacy;
    if (!clickId || !CLICK_ID_RE.test(clickId)) continue;
    const type: GoogleClickType = b.googleClickId && (b.googleClickIdType === 'gbraid' || b.googleClickIdType === 'wbraid')
      ? b.googleClickIdType : 'gclid';
    // Older bookings stored an ad click id only after consent.
    const consented = b.adConsentAtBooking ?? Boolean(b.adClickId);
    if (mode === 'consented' && !consented) continue;
    rows.push({ clickId, type, at: b.createdAt });
  }
  return rows.sort((a, b) => a.at.getTime() - b.at.getTime() || (a.clickId < b.clickId ? -1 : a.clickId > b.clickId ? 1 : 0));
}

export function buildImportCsv(rows: ImportRow[]): string {
  const lines = [`Parameters:TimeZone=${TIME_ZONE}`, HEADERS.join(',')];
  for (const r of rows) {
    lines.push([
      r.type === 'gclid' ? r.clickId : '',
      r.type === 'gbraid' ? r.clickId : '',
      r.type === 'wbraid' ? r.clickId : '',
      CONVERSION_NAME,
      riyadhTime(r.at),
    ].join(','));
  }
  return `${lines.join('\r\n')}\r\n`;
}

export async function inclusionMode(): Promise<InclusionMode> {
  return (await getSiteSettings())['googleAdsImport.consentedOnly'] ? 'consented' : 'all';
}

/** The current file: bookings of the last 90 days, filtered by the owner's setting. */
export async function googleAdsImport(now: Date = new Date()): Promise<{ mode: InclusionMode; rows: ImportRow[]; csv: string }> {
  const mode = await inclusionMode();
  const bookings = await prisma.booking.findMany({
    where: {
      createdAt: { gte: new Date(now.getTime() - WINDOW_DAYS * 86_400_000), lte: now },
      adImportExclusion: null,
      OR: [{ googleClickId: { not: null } }, { adSource: 'google_ads', adClickId: { not: null } }],
    },
    select: {
      createdAt: true, googleClickId: true, googleClickIdType: true, adSource: true, adClickId: true,
      adConsentAtBooking: true, adImportExclusion: true,
    },
    orderBy: { createdAt: 'asc' },
  });
  const rows = selectRows(bookings, mode, now);
  return { mode, rows, csv: buildImportCsv(rows) };
}

/** The scheduled feed is on only when both secrets are set. */
export function feedCredentials(env: NodeJS.ProcessEnv = process.env): { username: string; password: string } | null {
  const username = env.GOOGLE_ADS_FEED_USERNAME?.trim() ?? '';
  const password = env.GOOGLE_ADS_FEED_PASSWORD ?? '';
  return username && password ? { username, password } : null;
}

export const FEED_PATH = '/svc/google-ads/conversions';
export const csvFileName = (now: Date) => `google-ads-trial-bookings-${riyadhTime(now).slice(0, 10)}.csv`;
