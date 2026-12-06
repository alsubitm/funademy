import type { Prisma } from '@prisma/client';
import { addOneMonth, renewalPeriodStart } from '@/lib/billing';
import { retakeSeatInTx } from '@/lib/enrollment-seat';

export type RenewalApplied =
  | { ok: true; periodStart: Date; periodEnd: Date; reactivated: boolean }
  | { ok: false; issue: 'enrollment_state_conflict' | 'renewal_paid_no_seat' };

/**
 * Add one paid month to an enrollment, inside the settling transaction. Shared
 * by online renewals (pay-core settlement and the simulated path) and manual
 * cash / bank-transfer payments recorded by staff.
 *
 * - Active or paused enrollments only.
 * - A paused enrollment is reactivated in the same group. If its seat was
 *   already released, it takes a free seat again or fails with
 *   `renewal_paid_no_seat` (nothing is changed; staff decide what to do).
 * - The month starts where renewalPeriodStart() says: from paidThrough when
 *   paying early or during the grace days, from now when paying while paused.
 */
export async function applyRenewalInTx(
  tx: Prisma.TransactionClient,
  enrollmentId: number,
  now: Date = new Date(),
): Promise<RenewalApplied> {
  await tx.$queryRaw`SELECT id FROM ye_enrollments WHERE id = ${enrollmentId} FOR UPDATE`;
  const enr = await tx.enrollment.findUnique({ where: { id: enrollmentId } });
  if (!enr || (enr.status !== 'active' && enr.status !== 'paused')) {
    return { ok: false, issue: 'enrollment_state_conflict' };
  }
  let reactivated = false;
  if (enr.status === 'paused') {
    if ((await retakeSeatInTx(tx, enr)) === 'no_seat') return { ok: false, issue: 'renewal_paid_no_seat' };
    reactivated = true;
  }
  const periodStart = renewalPeriodStart(enr.paidThrough, enr.status, now);
  const periodEnd = addOneMonth(periodStart);
  await tx.enrollment.update({ where: { id: enr.id }, data: { paidThrough: periodEnd, status: 'active' } });
  return { ok: true, periodStart, periodEnd, reactivated };
}
