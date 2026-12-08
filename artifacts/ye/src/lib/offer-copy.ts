/**
 * Offer numbers from the owner panel applied to the site's wording.
 *
 * The site's texts were written with today's values (1,380 SAR, 1,950 SAR
 * first month, 10% sibling discount, 3 January 2027). applyOffer() swaps
 * those exact phrases for the current settings, so changing a price or the
 * start date in the owner panel updates every sentence that mentions it.
 * Client-safe (no server imports).
 */
import { OFFER } from '@/config/offer';
import { arabicDigits } from '@/lib/constants';

export type OfferNumbers = { priceSar: number; kitSar: number; siblingPct: number; startIso: string };

type SettingsLike = Record<string, unknown>;
export function offerNumbers(s: SettingsLike): OfferNumbers {
  const n = (k: string, d: number) => (typeof s[k] === 'number' ? (s[k] as number) : d);
  return {
    priceSar: n('offer.priceSar', OFFER.priceSar),
    kitSar: n('offer.kitSar', OFFER.kitSar),
    siblingPct: n('offer.siblingDiscountPct', OFFER.siblingDiscountPct),
    startIso: typeof s['offer.startDate'] === 'string' ? (s['offer.startDate'] as string) : OFFER.startDateIso,
  };
}

const arDate = (iso: string) =>
  arabicDigits(new Intl.DateTimeFormat('ar-SA-u-ca-gregory-nu-latn', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${iso}T00:00:00Z`)))
    .replace(/\s*م$/, '');
const enDate = (iso: string) =>
  new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${iso}T00:00:00Z`));
const enNum = (n: number) => n.toLocaleString('en-US');

/** The offer start date as the site writes it («٣ يناير ٢٠٢٧» / «3 January 2027»). */
export const formatOfferDate = (iso: string, lang: 'ar' | 'en') => (lang === 'ar' ? arDate(iso) : enDate(iso));

const DEFAULTS = {
  price: OFFER.priceSar, first: OFFER.onlineFirstMonthSar, pct: OFFER.siblingDiscountPct, start: OFFER.startDateIso,
};

/** Replaces today's default offer phrases in `text` with the current numbers. */
export function applyOffer(text: string, lang: 'ar' | 'en', o: OfferNumbers): string {
  const first = o.priceSar + o.kitSar;
  if (o.priceSar === DEFAULTS.price && first === DEFAULTS.first && o.siblingPct === DEFAULTS.pct && o.startIso === DEFAULTS.start) return text;
  if (lang === 'ar') {
    return text
      .split(arabicDigits(DEFAULTS.first)).join(arabicDigits(first))
      .split(arabicDigits(DEFAULTS.price)).join(arabicDigits(o.priceSar))
      .split(`${arabicDigits(DEFAULTS.pct)}٪`).join(`${arabicDigits(o.siblingPct)}٪`)
      .split(arDate(DEFAULTS.start)).join(arDate(o.startIso));
  }
  const startEn = enDate(DEFAULTS.start);
  return text
    .split(enNum(DEFAULTS.first)).join(enNum(first))
    .split(enNum(DEFAULTS.price)).join(enNum(o.priceSar))
    .split(`${DEFAULTS.pct}%`).join(`${o.siblingPct}%`)
    .split(startEn).join(enDate(o.startIso))
    .split(startEn.toUpperCase()).join(enDate(o.startIso).toUpperCase());
}
