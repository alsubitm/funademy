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
