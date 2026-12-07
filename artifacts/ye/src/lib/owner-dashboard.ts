/**
 * Business numbers for the owner panel's first screen: today, the last 7 days
 * and this calendar month (Riyadh time, UTC+3, no daylight saving).
 * Sales count REAL payments only (sandbox/simulated payments are excluded).
 */
import { prisma } from '@/lib/db';
import { renewalPhase } from '@/lib/billing';
import { paidTrial } from '@/lib/admin-list-query';
import { PAID_SOURCES, sourceLabel } from '@/lib/booking-source';

const RIYADH_OFFSET_MS = 3 * 60 * 60 * 1000;

export function riyadhPeriodStarts(now: Date = new Date()) {
  const local = new Date(now.getTime() + RIYADH_OFFSET_MS);
  const y = local.getUTCFullYear();
  const m = local.getUTCMonth();
  const d = local.getUTCDate();
  const today = new Date(Date.UTC(y, m, d) - RIYADH_OFFSET_MS);
  return {
    today,
    week: new Date(today.getTime() - 6 * 24 * 60 * 60 * 1000), // today + the 6 days before
    month: new Date(Date.UTC(y, m, 1) - RIYADH_OFFSET_MS),
  };
}

type PeriodNumbers = { salesSar: number; payments: number; refundsSar: number; trialBookings: number; trialsAttended: number; newFamilies: number };

export type OwnerDashboard = {
  generatedAt: string;
  periods: { today: PeriodNumbers; week: PeriodNumbers; month: PeriodNumbers };
  students: { active: number; activeEnrollments: number; monthlyRecurringSar: number };
  renewals: { dueSoon: number; grace: number; paused: number };
  seats: { total: number; filled: number; filledPct: number; activeGroups: number };
  kitsToShip: number;
  openSupport: number;
  trialToEnrolledPctThisMonth: number | null;
  /** Trial bookings of the last 30 days by where the family came from (most first). */
  sources: SourceRow[];
};

export type SourceRow = { source: string | null; label: string; paid: boolean; bookings: number; attended: number; enrolled: number };

/** Bookings, trials attended and paid enrollments of the last 30 days, per source. */
export async function bookingSources(now: Date = new Date()): Promise<SourceRow[]> {
  const since = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
  const recent = { createdAt: { gte: since } };
  const [all, attended, enrolled] = await Promise.all([
    prisma.booking.groupBy({ by: ['adSource'], where: recent, _count: { _all: true } }),
    prisma.booking.groupBy({ by: ['adSource'], where: { ...recent, trialAttendance: 'present' }, _count: { _all: true } }),
    prisma.booking.groupBy({ by: ['adSource'], where: { AND: [recent, paidTrial] }, _count: { _all: true } }),
  ]);
  const count = (rows: { adSource: string | null; _count: { _all: number } }[], source: string | null) =>
    rows.find((r) => r.adSource === source)?._count._all ?? 0;
  return all
    .map((r) => ({
      source: r.adSource,
      label: sourceLabel(r.adSource),
      paid: PAID_SOURCES.has(r.adSource ?? ''),
      bookings: r._count._all,
      attended: count(attended, r.adSource),
      enrolled: count(enrolled, r.adSource),
    }))
    .sort((a, b) => b.bookings - a.bookings || a.label.localeCompare(b.label));
}

async function period(from: Date): Promise<PeriodNumbers> {
  const [paid, refunded, trialBookings, trialsAttended, newFamilies] = await Promise.all([
    prisma.payment.aggregate({ where: { status: 'paid', simulated: false, createdAt: { gte: from } }, _sum: { totalSar: true }, _count: true }),
    prisma.payment.aggregate({ where: { status: 'refunded', simulated: false, createdAt: { gte: from } }, _sum: { totalSar: true } }),
    prisma.booking.count({ where: { createdAt: { gte: from } } }),
    prisma.booking.count({ where: { createdAt: { gte: from }, trialAttendance: 'present' } }),
    prisma.family.count({ where: { createdAt: { gte: from } } }),
  ]);
  return {
    salesSar: paid._sum.totalSar ?? 0,
    payments: paid._count,
    refundsSar: refunded._sum.totalSar ?? 0,
    trialBookings,
    trialsAttended,
    newFamilies,
  };
}

export async function ownerDashboard(now: Date = new Date()): Promise<OwnerDashboard> {
  const starts = riyadhPeriodStarts(now);
  const [today, week, month, enrollments, runs, kitsToShip, openSupport, monthBookings, monthEnrolled, sources] = await Promise.all([
    period(starts.today),
    period(starts.week),
    period(starts.month),
    prisma.enrollment.findMany({
      where: { status: { in: ['active', 'paused'] } },
      select: { studentId: true, status: true, monthlyPriceSar: true, discountPct: true, paidThrough: true },
    }),
    prisma.courseRun.findMany({ where: { active: true }, select: { capacity: true, seatsLeft: true } }),
    prisma.kitShipment.count({ where: { status: 'to_ship' } }),
    prisma.chatEscalation.count({ where: { status: 'open' } }),
    prisma.booking.count({ where: { createdAt: { gte: starts.month } } }),
    prisma.booking.count({ where: { createdAt: { gte: starts.month }, status: 'enrolled' } }),
    bookingSources(now),
  ]);

  const active = enrollments.filter((e) => e.status === 'active');
  const renewals = { dueSoon: 0, grace: 0, paused: 0 };
  for (const e of enrollments) {
    const phase = renewalPhase(e.paidThrough, e.status, now);
    if (phase === 'due_soon') renewals.dueSoon++;
    else if (phase === 'grace') renewals.grace++;
    else if (phase === 'paused') renewals.paused++;
  }
  const total = runs.reduce((s, r) => s + r.capacity, 0);
  const filled = runs.reduce((s, r) => s + (r.capacity - r.seatsLeft), 0);

  return {
    generatedAt: now.toISOString(),
    periods: { today, week, month },
    students: {
      active: new Set(active.map((e) => e.studentId)).size,
      activeEnrollments: active.length,
      monthlyRecurringSar: Math.round(active.reduce((s, e) => s + (e.monthlyPriceSar * (100 - e.discountPct)) / 100, 0)),
    },
    renewals,
    seats: { total, filled, filledPct: total ? Math.round((filled / total) * 100) : 0, activeGroups: runs.length },
    kitsToShip,
    openSupport,
    trialToEnrolledPctThisMonth: monthBookings ? Math.round((monthEnrolled / monthBookings) * 100) : null,
    sources,
  };
}
