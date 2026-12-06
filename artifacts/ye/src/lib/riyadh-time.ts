const RIYADH_OFFSET_MS = 3 * 60 * 60 * 1000;

/** Calendar date in Asia/Riyadh (Saudi Arabia has a fixed UTC+03:00 offset). */
export function riyadhDateKey(now: Date = new Date()): string {
  return new Date(now.getTime() + RIYADH_OFFSET_MS).toISOString().slice(0, 10);
}

/** UTC instant at which the current Riyadh calendar day began. */
export function riyadhDayStart(now: Date = new Date()): Date {
  const key = riyadhDateKey(now);
  return new Date(`${key}T00:00:00+03:00`);
}

export function previousRiyadhDateKey(now: Date = new Date()): string {
  return riyadhDateKey(new Date(now.getTime() - 24 * 60 * 60 * 1000));
}

/** Riyadh calendar month "YYYY-MM" → [start, end) instants (Saudi Arabia is UTC+03:00, no DST). */
export function riyadhMonthRange(month: string): { start: Date; end: Date } | null {
  const m = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(month);
  if (!m) return null;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const next = mo === 12 ? `${y + 1}-01` : `${y}-${String(mo + 1).padStart(2, '0')}`;
  return { start: new Date(`${month}-01T00:00:00+03:00`), end: new Date(`${next}-01T00:00:00+03:00`) };
}
