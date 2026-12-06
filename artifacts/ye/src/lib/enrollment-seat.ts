import type { Prisma } from '@prisma/client';
import { prisma } from '@/lib/db';

/**
 * Seats of PAUSED enrollments (owner decision, 6 Dec 2026).
 *
 * A child who does not renew is paused 7 days after paidThrough; the seat is
 * kept 7 more days and then returned to the group (seatsLeft + 1, once). The
 * enrollment stays `paused`, so the family can still renew: before the
 * release the child resumes in the same seat, after it only if a seat is free.
 *
 * "Seat released" is a one-row marker in ye_admin_alerts (the app's atomic
 * key → time table, also used to send each alert and reminder only once), so
 * no new column was needed. The marker is written in the SAME transaction as
 * the seatsLeft change, and removed again in the transaction that re-takes
 * the seat, so the two can never disagree:
 *   marker present  ⇔  this paused enrollment no longer holds a seat.
 */

type Db = Prisma.TransactionClient | typeof prisma;

export const seatReleasedKey = (enrollmentId: number) => `seat-released:enrollment:${enrollmentId}`;

/** Enrollment ids (of those given) whose seat was released. */
export async function seatsReleased(db: Db, enrollmentIds: number[]): Promise<Set<number>> {
  if (enrollmentIds.length === 0) return new Set();
  const rows = await db.adminAlert.findMany({
    where: { key: { in: enrollmentIds.map(seatReleasedKey) } },
    select: { key: true },
  });
  return new Set(rows.map((r) => Number(r.key.slice(r.key.lastIndexOf(':') + 1))));
}

export async function isSeatReleased(db: Db, enrollmentId: number): Promise<boolean> {
  return (await seatsReleased(db, [enrollmentId])).has(enrollmentId);
}

/** Write the marker; true only for the one caller that wrote it. */
export async function markSeatReleasedInTx(tx: Prisma.TransactionClient, enrollmentId: number, now = new Date()): Promise<boolean> {
  const rows = await tx.$queryRaw<{ key: string }[]>`
    INSERT INTO ye_admin_alerts (key, sent_at)
    VALUES (${seatReleasedKey(enrollmentId)}, ${now})
    ON CONFLICT (key) DO NOTHING
    RETURNING key
  `;
  return rows.length > 0;
}

async function clearSeatReleasedInTx(tx: Prisma.TransactionClient, enrollmentId: number): Promise<boolean> {
  const removed = await tx.adminAlert.deleteMany({ where: { key: seatReleasedKey(enrollmentId) } });
  return removed.count > 0;
}

/**
 * The enrollment gives its seat back (cancel, move away, refund): seatsLeft + 1,
 * unless its seat was already released while paused (then only the marker goes).
 * Returns true when seatsLeft was incremented.
 */
export async function returnSeatInTx(
  tx: Prisma.TransactionClient,
  enrollment: { id: number; courseRunId: number },
): Promise<boolean> {
  if (await clearSeatReleasedInTx(tx, enrollment.id)) return false;
  await tx.courseRun.update({ where: { id: enrollment.courseRunId }, data: { seatsLeft: { increment: 1 } } });
  return true;
}

/**
 * A paused enrollment becomes active again (payment, manual resume): if its
 * seat was released, take a free seat again (seatsLeft − 1) or report no_seat.
 * Call with the enrollment row locked. Nothing changes on no_seat.
 */
export async function retakeSeatInTx(
  tx: Prisma.TransactionClient,
  enrollment: { id: number; courseRunId: number },
): Promise<'kept' | 'retaken' | 'no_seat'> {
  if (!(await isSeatReleased(tx, enrollment.id))) return 'kept';
  const taken = await tx.courseRun.updateMany({
    where: { id: enrollment.courseRunId, seatsLeft: { gt: 0 } },
    data: { seatsLeft: { decrement: 1 } },
  });
  if (taken.count === 0) return 'no_seat';
  await clearSeatReleasedInTx(tx, enrollment.id);
  return 'retaken';
}
