import type { Prisma } from '@prisma/client';
import { prisma } from '@/lib/db';
import { nextOccurrence } from '@/lib/appointments';
import { CATALOG } from '@/lib/catalog';
import { getSiteSettings } from '@/lib/site-settings';

/**
 * Free-trial capacity.
 *
 * 1. PER WEEKLY OCCURRENCE: a slot's `capacity` applies to each concrete date
 *    it runs (seats = capacity − bookings for that date). The legacy
 *    `ScheduleSlot.seatsLeft` counter is no longer read or written.
 * 2. PER TIME, ACROSS ALL PROGRAMMES (owner, 17 Dec 2026): at most
 *    `trial.familiesPerTime` families (owner panel, default 1) may hold a trial
 *    that overlaps the same time, whatever the programme — the trial teacher
 *    can only run so many trials at once.
 * 3. One family can never hold two trials that overlap in time
 *    (see `familyTrialClash`).
 *
 * "Overlap" uses each programme's lesson length (CATALOG.lessonMin), so a
 * 17:00 and a 17:30 trial clash, while 17:00 and 19:00 do not.
 */
type SlotLike = { id: number; programId: number; weekday: number; time: string; capacity: number };
type Db = Pick<Prisma.TransactionClient, 'booking' | 'program'>;

export const DEFAULT_TRIAL_MIN = 45;
const MAX_TRIAL_MIN = Math.max(DEFAULT_TRIAL_MIN, ...Object.values(CATALOG).map((c) => c.lessonMin));

/** Trial length in minutes for a programme (its normal lesson length). */
export function trialMinutes(slug: string | null | undefined): number {
  return (slug && CATALOG[slug]?.lessonMin) || DEFAULT_TRIAL_MIN;
}

export function trialsOverlap(aStart: Date, aMin: number, bStart: Date, bMin: number): boolean {
  return aStart.getTime() < bStart.getTime() + bMin * 60_000 && bStart.getTime() < aStart.getTime() + aMin * 60_000;
}

/** Same family whatever way the phone was written (05…, 9665…, +9665…). */
export function samePhone(a: string, b: string): boolean {
  const norm = (p: string) => {
    const d = p.replace(/\D/g, '');
    return d.startsWith('966') ? d.slice(3) : d.startsWith('0') ? d.slice(1) : d;
  };
  return norm(a) === norm(b);
}

export type NearbyTrial = { id: number; slotId: number; phone: string; trialStartsAt: Date; minutes: number };

/** Every trial that could overlap any moment between `from` and `to`. */
export async function trialsNear(db: Pick<Prisma.TransactionClient, 'booking'>, from: Date, to: Date): Promise<NearbyTrial[]> {
  const rows = await db.booking.findMany({
    where: {
      trialStartsAt: {
        gt: new Date(from.getTime() - MAX_TRIAL_MIN * 60_000),
        lt: new Date(to.getTime() + MAX_TRIAL_MIN * 60_000),
      },
    },
    select: { id: true, slotId: true, phone: true, trialStartsAt: true, program: { select: { slug: true } } },
  });
  return rows
    .filter((r) => r.trialStartsAt)
    .map((r) => ({ id: r.id, slotId: r.slotId, phone: r.phone, trialStartsAt: r.trialStartsAt!, minutes: trialMinutes(r.program?.slug) }));
}

/** Number of different families with a trial overlapping [at, at + minutes). */
function familiesAt(trials: NearbyTrial[], at: Date, minutes: number): number {
  const phones: string[] = [];
  for (const t of trials) {
    if (!trialsOverlap(at, minutes, t.trialStartsAt, t.minutes)) continue;
    if (!phones.some((p) => samePhone(p, t.phone))) phones.push(t.phone);
  }
  return phones.length;
}

function seatsAt(slot: { id: number; capacity: number }, minutes: number, at: Date, trials: NearbyTrial[], familiesPerTime: number): number {
  const ownBookings = trials.filter((t) => t.slotId === slot.id && t.trialStartsAt.getTime() === at.getTime()).length;
  return Math.max(0, Math.min(slot.capacity - ownBookings, familiesPerTime - familiesAt(trials, at, minutes)));
}

export async function familiesPerTrialTime(): Promise<number> {
  const value = Number((await getSiteSettings())['trial.familiesPerTime']);
  return Number.isInteger(value) && value >= 1 ? value : 1;
}

async function slugsFor(db: Pick<Prisma.TransactionClient, 'program'>, programIds: number[]): Promise<Map<number, string>> {
  const ids = [...new Set(programIds)];
  if (ids.length === 0) return new Map();
  const programs = await db.program.findMany({ where: { id: { in: ids } }, select: { id: true, slug: true } });
  return new Map(programs.map((p) => [p.id, p.slug]));
}

/** Returns the slots with `seatsLeft` computed for each slot's next occurrence. */
export async function withTrialSeats<T extends SlotLike>(
  slots: T[],
  now: Date = new Date(),
  db: Db = prisma,
  familiesPerTime?: number,
): Promise<(T & { seatsLeft: number })[]> {
  if (slots.length === 0) return [];
  const perTime = familiesPerTime ?? (await familiesPerTrialTime());
  const occurrences = slots.map((slot) => ({ slot, at: nextOccurrence(slot.weekday, slot.time, now) }));
  const times = occurrences.map((o) => o.at.getTime());
  const [trials, slugs] = await Promise.all([
    trialsNear(db, new Date(Math.min(...times)), new Date(Math.max(...times))),
    slugsFor(db, slots.map((s) => s.programId)),
  ]);
  return occurrences.map(({ slot, at }) => ({
    ...slot,
    seatsLeft: seatsAt(slot, trialMinutes(slugs.get(slot.programId)), at, trials, perTime),
  }));
}

/** Seats left for one concrete occurrence (call inside the booking transaction, after the trial-times lock). */
export async function trialSeatsLeftAt(
  db: Pick<Prisma.TransactionClient, 'booking'>,
  slot: { id: number; capacity: number },
  minutes: number,
  trialStartsAt: Date,
  familiesPerTime: number,
): Promise<number> {
  const trials = await trialsNear(db, trialStartsAt, trialStartsAt);
  return seatsAt(slot, minutes, trialStartsAt, trials, familiesPerTime);
}

/** A trial this family already holds that overlaps the new one, if any. */
export async function familyTrialClash(
  db: Pick<Prisma.TransactionClient, 'booking'>,
  phone: string,
  trialStartsAt: Date,
  minutes: number,
): Promise<NearbyTrial | null> {
  const trials = await trialsNear(db, trialStartsAt, trialStartsAt);
  return trials.find((t) => samePhone(t.phone, phone) && trialsOverlap(trialStartsAt, minutes, t.trialStartsAt, t.minutes)) ?? null;
}
