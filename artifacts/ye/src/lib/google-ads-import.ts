/**
 * Google Ads offline click-conversion import ("conversions from clicks"),
 * Dec 2026. Google Ads only hears about a trial booking from the browser tag
 * when the visitor accepted the cookie notice, so most Google-ad bookings were
 * never counted. This file reports every confirmed trial booking that carries
 * a Google click id (gclid, or gbraid/wbraid on iPhones) back to Google Ads.
 *
 * Format: the first line is the header row (Google Ads Data Manager reads the
 * first line as headers, so there is no legacy `Parameters:TimeZone=` line),
 * one row per conversion; conversion time `yyyy-MM-dd HH:mm:ss+03:00`, so every
 * value carries its own Riyadh offset. Each row fills exactly one click-id column.
 *
 * The file holds NO personal details: only the click id, the conversion name
 * and the conversion time. Trials are free, so no value or currency.
 *
 * Used by the owner panel download (/svc/owner/google-ads-import) and the
 * password-protected feed Google Ads fetches on a schedule (/svc/google-ads/conversions.csv,
 * also served without the extension).
 */
import { prisma } from '@/lib/db';
import { getSiteSettings } from '@/lib/site-settings';
import type { ConsentChoice, GoogleClickType } from '@/lib/booking-source';
import { GOOGLE_ADS_IMPORT_OPTIONS } from '@/lib/site-settings-defs';

/** Must match the conversion action's name in Google Ads exactly. */
export const CONVERSION_NAME = 'Trial booked (site import)';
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

/**
 * Which bookings with a Google click id go in the file (owner setting
 * googleAdsImport.mode). Owner decision (Dec 2026): the default leaves out only
 * visitors who pressed "No thanks" on the cookie notice.
 */
export type InclusionMode = (typeof GOOGLE_ADS_IMPORT_OPTIONS)[number]['value'];
export const DEFAULT_INCLUSION_MODE: InclusionMode = 'not_declined';
export const INCLUSION_MODES = GOOGLE_ADS_IMPORT_OPTIONS.map((o) => o.value) as InclusionMode[];
export const isInclusionMode = (v: unknown): v is InclusionMode => typeof v === 'string' && (INCLUSION_MODES as string[]).includes(v);
export const INCLUSION_LABELS: Record<InclusionMode, { ar: string; en: string; explain: string }> = {
  not_declined: {
    ar: GOOGLE_ADS_IMPORT_OPTIONS[0].label, en: 'Everyone except visitors who pressed No thanks',
    explain: 'يشمل من وافق على إشعار ملفات الارتباط ومن لم يُجب عليه، ويستبعد من ضغط «لا، شكراً».',
  },
  all: {
    ar: GOOGLE_ADS_IMPORT_OPTIONS[1].label, en: 'All bookings with a Google click identifier',
    explain: 'يشمل كل حجز جاء من نقرة على إعلان جوجل، أياً كان جواب الزائر على إشعار ملفات الارتباط. تنبيه: سياسة الخصوصية الحالية تَعِد بعدم الإرسال لمن ضغط «لا، شكراً».',
  },
  consented: {
    ar: GOOGLE_ADS_IMPORT_OPTIONS[2].label, en: 'Only bookings where the visitor accepted the cookie notice',
    explain: 'يشمل فقط من ضغط «موافق» على إشعار ملفات الارتباط، ويستبعد من رفض ومن لم يُجب.',
  },
};

/** Stored answer → choice. Not recorded (bookings before Dec 2026) counts as no answer. */
export function storedConsent(v: string | null): ConsentChoice {
  return v === 'accepted' || v === 'declined' ? v : 'none';
}

const CLICK_ID_RE = /^[A-Za-z0-9._-]{1,200}$/;

export type ImportBooking = {
  createdAt: Date;
  googleClickId: string | null;
  googleClickIdType: string | null;
  adSource: string | null;
  adClickId: string | null;
  adConsentChoice: string | null;
  adImportExclusion: string | null;
};
export type ImportRow = { clickId: string; type: GoogleClickType; at: Date };

/** `yyyy-MM-dd HH:mm:ss+03:00` in Riyadh time. */
export function riyadhTime(d: Date): string {
  const iso = new Date(d.getTime() + RIYADH_OFFSET_MS).toISOString();
  return `${iso.slice(0, 10)} ${iso.slice(11, 19)}+03:00`;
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
    const consent = storedConsent(b.adConsentChoice);
    if (mode === 'consented' && consent !== 'accepted') continue;
    if (mode === 'not_declined' && consent === 'declined') continue;
    rows.push({ clickId, type, at: b.createdAt });
  }
  return rows.sort((a, b) => a.at.getTime() - b.at.getTime() || (a.clickId < b.clickId ? -1 : a.clickId > b.clickId ? 1 : 0));
}

export function buildImportCsv(rows: ImportRow[]): string {
  const lines: string[] = [HEADERS.join(',')];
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
  const v = (await getSiteSettings())['googleAdsImport.mode'];
  return isInclusionMode(v) ? v : DEFAULT_INCLUSION_MODE;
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
      adConsentChoice: true, adImportExclusion: true,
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

/**
 * The feed address shown to the owner. Google Ads Data Manager requires a .csv
 * or .tsv extension; /svc/google-ads/conversions (no extension) serves the same file.
 */
export const FEED_PATH = '/svc/google-ads/conversions.csv';
export const csvFileName = (now: Date) => `google-ads-trial-bookings-${riyadhTime(now).slice(0, 10)}.csv`;
