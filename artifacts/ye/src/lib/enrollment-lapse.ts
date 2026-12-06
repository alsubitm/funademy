import { prisma, withDbRetry } from '@/lib/db';
import { GRACE_DAYS, SEAT_HOLD_DAYS } from '@/lib/billing';
import { markSeatReleasedInTx, seatsReleased } from '@/lib/enrollment-seat';

/**
 * Grace → pause → seat release (owner decision, 6 Dec 2026), run from the
 * maintenance pass every ~10 minutes:
 *
 *   paidThrough ──7 grace days──▶ paused ──7 more days──▶ seat released
 *
 * - Day 7 after paidThrough without a renewal: the child is PAUSED (no class
 *   link in the portal; parents see why and a renew button; the instructor
 *   and staff see «موقوف»).
 * - Day 14: the seat goes back to the group (seatsLeft + 1, exactly once).
 *   The enrollment stays paused and can still be renewed while a seat is free.
 * - Only groups that have not ended: an unpaid month after the last class is
 *   nothing to chase.
 * Both steps are conditional updates, so re-running them changes nothing.
 */

const DAY_MS = 24 * 60 * 60 * 1000;

export async function pauseLapsedEnrollments(now: Date = new Date()): Promise<number> {
  const cutoff = new Date(now.getTime() - GRACE_DAYS * DAY_MS);
  const result = await withDbRetry(() => prisma.enrollment.updateMany({
    where: { status: 'active', paidThrough: { lte: cutoff }, courseRun: { endDate: { gt: now } } },
    data: { status: 'paused' },
  }), { operation: 'enrollment-lapse-pause' });
  return result.count;
}

export async function releaseHeldSeats(now: Date = new Date()): Promise<number> {
  const cutoff = new Date(now.getTime() - (GRACE_DAYS + SEAT_HOLD_DAYS) * DAY_MS);
  const due = await withDbRetry(() => prisma.enrollment.findMany({
    where: { status: 'paused', paidThrough: { lte: cutoff }, courseRun: { endDate: { gt: now } } },
    select: { id: true },
    orderBy: { id: 'asc' },
    take: 500,
  }), { operation: 'enrollment-lapse-read' });
  const already = await seatsReleased(prisma, due.map((e) => e.id));
  let released = 0;
  for (const { id } of due) {
    if (already.has(id)) continue;
    const done = await withDbRetry(() => prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM ye_enrollments WHERE id = ${id} FOR UPDATE`;
      const enr = await tx.enrollment.findUnique({ where: { id } });
      // Re-check under the lock: a payment may have reactivated it meanwhile.
      if (!enr || enr.status !== 'paused' || !enr.paidThrough || enr.paidThrough > cutoff) return false;
      if (!(await markSeatReleasedInTx(tx, id, now))) return false;
      await tx.courseRun.update({ where: { id: enr.courseRunId }, data: { seatsLeft: { increment: 1 } } });
      return true;
    }), { operation: 'enrollment-lapse-release', kind: 'transaction' });
    if (done) released++;
  }
  return released;
}

export async function runEnrollmentLapse(now: Date = new Date()): Promise<{ paused: number; released: number }> {
  const paused = await pauseLapsedEnrollments(now);
  const released = await releaseHeldSeats(now);
  if (paused || released) console.log(`[enrollment-lapse] paused=${paused} seats_released=${released}`);
  return { paused, released };
}
