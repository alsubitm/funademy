/**
 * Subscription billing helpers — one calendar month per payment.
 */

/** Add one calendar month, clamping to the last day of shorter months. */
export function addOneMonth(d: Date): Date {
  const r = new Date(d);
  const day = r.getDate();
  r.setMonth(r.getMonth() + 1);
  if (r.getDate() !== day) r.setDate(0); // clamp (e.g. Jan 31 → Feb 28)
  return r;
}

/**
 * First paid month of a NEW enrollment. It starts at the group's start date
 * when the parent pays before classes begin (e.g. paying in December for a
 * group starting 3 January), otherwise on the payment date. Starting on the
 * payment date would make early payers lose the weeks before the first class.
 */
export function firstBilledPeriod(runStartDate: Date, now: Date = new Date()): { start: Date; end: Date } {
  const start = runStartDate > now ? new Date(runStartDate) : new Date(now);
  return { start, end: addOneMonth(start) };
}

/**
 * Whether an enrollment can buy another month: only while the period it would
 * start is before the group's end date (no paying for months after the last class).
 */
export function canRenewBefore(runEndDate: Date, paidThrough: Date | null, now: Date = new Date()): boolean {
  const base = paidThrough && paidThrough > now ? paidThrough : now;
  return base < runEndDate;
}

/**
 * Discounted monthly fee in WHOLE riyals. Payment amounts are stored as Int
 * SAR, so a fractional result (e.g. 10% off 1375 = 1237.5) would make checkout
 * fail; checkout and renewal both use this one rounding rule.
 */
export function effectiveMonthlySar(monthlyPriceSar: number, discountPct: number): number {
  return Math.round((monthlyPriceSar * (100 - discountPct)) / 100);
}

export type SubscriptionState = 'paid' | 'due_soon' | 'due' | 'none';

/** Classify an enrollment's subscription based on its paidThrough date. */
export function subscriptionState(paidThrough: Date | null, now = new Date()): SubscriptionState {
  if (!paidThrough) return 'none';
  if (paidThrough <= now) return 'due';
  const soon = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);
  if (paidThrough <= soon) return 'due_soon';
  return 'paid';
}

// ————————— Renewals: pay window, grace, pause (owner decisions, 6 Dec 2026) —————————

const DAY_MS = 24 * 60 * 60 * 1000;
/** The portal offers the renew / pay button from this many days before paidThrough. */
export const PAY_WINDOW_DAYS = 7;
/** Days after paidThrough during which classes continue while the family renews. */
export const GRACE_DAYS = 7;
/** After the automatic pause, the child's seat is kept this many more days, then released. */
export const SEAT_HOLD_DAYS = 7;

const addDays = (d: Date, days: number) => new Date(d.getTime() + days * DAY_MS);

/** When the renew / pay button appears: PAY_WINDOW_DAYS before the month ends. */
export function payWindowOpensAt(paidThrough: Date): Date {
  return addDays(paidThrough, -PAY_WINDOW_DAYS);
}

/** End of the grace days: from this moment an unpaid child is paused automatically. */
export function graceEndsAt(paidThrough: Date): Date {
  return addDays(paidThrough, GRACE_DAYS);
}

/** After the pause the seat is kept SEAT_HOLD_DAYS more days, then released to others. */
export function seatReleaseAt(paidThrough: Date): Date {
  return addDays(graceEndsAt(paidThrough), SEAT_HOLD_DAYS);
}

type EnrollmentStatusLike = 'pending' | 'active' | 'paused' | 'cancelled' | (string & {});

/**
 * Whether a family may pay for the next month right now. The portal button and
 * the renew route use this same rule: from PAY_WINDOW_DAYS before paidThrough,
 * during grace, and while paused. (The group's end is checked separately with
 * canRenewBefore.)
 */
export function canPayRenewalNow(paidThrough: Date | null, status: EnrollmentStatusLike, now: Date = new Date()): boolean {
  if (status === 'paused') return true;
  if (status !== 'active') return false;
  if (!paidThrough) return true;
  return now >= payWindowOpensAt(paidThrough);
}

export type RenewalPhase = 'paid' | 'due_soon' | 'grace' | 'paused' | 'none';

/**
 * Where an enrollment stands in the renewal cycle:
 *  - paid      more than PAY_WINDOW_DAYS left;
 *  - due_soon  inside the pay window, before paidThrough;
 *  - grace     paidThrough passed, still within GRACE_DAYS (classes continue);
 *  - paused    status paused, or grace over (the pause job runs every ~10 min);
 *  - none      never paid.
 */
export function renewalPhase(paidThrough: Date | null, status: EnrollmentStatusLike, now: Date = new Date()): RenewalPhase {
  if (status === 'paused') return 'paused';
  if (!paidThrough) return 'none';
  if (now >= graceEndsAt(paidThrough)) return 'paused';
  if (now >= paidThrough) return 'grace';
  if (now >= payWindowOpensAt(paidThrough)) return 'due_soon';
  return 'paid';
}

/**
 * Start of the month a renewal pays for:
 *  - paying early (paidThrough still ahead): continues from paidThrough;
 *  - paying during the grace days: also continues from paidThrough, so the
 *    grace days count as part of the new month (no free or lost days);
 *  - paying while paused (or after grace): owner decision (6 Dec 2026) —
 *    the new month COUNTS the 7 grace days the child attended but not the
 *    paused days without classes: it starts GRACE_DAYS before the payment
 *    day (never before paidThrough).
 */
export function renewalPeriodStart(paidThrough: Date | null, status: EnrollmentStatusLike, now: Date = new Date()): Date {
  if (!paidThrough) return new Date(now);
  if (paidThrough > now) return new Date(paidThrough);
  if (status === 'active' && now < graceEndsAt(paidThrough)) return new Date(paidThrough);
  const graceCounted = addDays(now, -GRACE_DAYS);
  return graceCounted > paidThrough ? graceCounted : new Date(paidThrough);
}

/** Whole days since paidThrough (0 on the due day, negative before it). */
export function daysOverdue(paidThrough: Date, now: Date = new Date()): number {
  return Math.floor((now.getTime() - paidThrough.getTime()) / DAY_MS);
}
