import { prisma, withDbRetry } from '@/lib/db';
import { canRenewBefore, effectiveMonthlySar, graceEndsAt } from '@/lib/billing';
import { retakeSeatInTx, returnSeatInTx } from '@/lib/enrollment-seat';
import { applyRenewalInTx } from '@/lib/renewal-core';
import { isManualProvider, type ManualProvider } from '@/lib/payment-methods';

/**
 * Staff actions on one enrollment from the admin family profile:
 * move to another group of the same programme, pause / resume, cancel
 * (no refund) and record a manual cash or bank-transfer payment.
 *
 * Every action runs in one transaction with the enrollment row locked, keeps
 * seatsLeft consistent (including seats already released while paused, see
 * enrollment-seat.ts) and writes one `[admin-audit]` log line. There is a
 * single shared admin login, so the log records what changed and when, not who.
 */

export type ActionOutcome<T extends object = object> =
  | ({ ok: true } & T)
  | { ok: false; error: string; status: number };

class ActionError extends Error {
  constructor(public code: string, public status = 409) { super(code); }
}

function audit(action: string, detail: Record<string, unknown>): void {
  console.info(`[admin-audit] ${JSON.stringify({ at: new Date().toISOString(), action, ...detail })}`);
}

type Done<T> = { value: T; audit: [string, Record<string, unknown>] };
const done = <T>(value: T, action: string, detail: Record<string, unknown>): Done<T> => ({ value, audit: [action, detail] });

/** Runs one action; the audit line is written only after the transaction commits. */
async function run<T extends object>(fn: () => Promise<Done<T>>): Promise<ActionOutcome<T>> {
  try {
    const done = await fn();
    audit(...done.audit);
    return { ok: true, ...done.value };
  } catch (e) {
    if (e instanceof ActionError) return { ok: false, error: e.code, status: e.status };
    throw e;
  }
}

async function lockEnrollment(tx: Parameters<Parameters<typeof prisma.$transaction>[0]>[0], id: number) {
  await tx.$queryRaw`SELECT id FROM ye_enrollments WHERE id = ${id} FOR UPDATE`;
  const enr = await tx.enrollment.findUnique({ where: { id }, include: { courseRun: true } });
  if (!enr) throw new ActionError('not_found', 404);
  return enr;
}

/**
 * Move a child to another group of the SAME programme. Takes a seat in the new
 * group (409 no_seat when full), gives the old seat back, and keeps status,
 * price, discount and paidThrough. No new kit (same programme).
 */
export function moveEnrollment(enrollmentId: number, toRunId: number, now = new Date()) {
  return run(() => withDbRetry(() => prisma.$transaction(async (tx) => {
    const enr = await lockEnrollment(tx, enrollmentId);
    if (enr.status !== 'active' && enr.status !== 'paused') throw new ActionError('not_movable');
    if (toRunId === enr.courseRunId) throw new ActionError('same_group', 400);
    await tx.$queryRaw`SELECT id FROM ye_course_runs WHERE id = ${toRunId} FOR UPDATE`;
    const target = await tx.courseRun.findUnique({ where: { id: toRunId } });
    if (!target || target.programId !== enr.courseRun.programId || !target.active || target.endDate <= now) {
      throw new ActionError('invalid_target', 400);
    }
    const clash = await tx.enrollment.findUnique({
      where: { studentId_courseRunId: { studentId: enr.studentId, courseRunId: toRunId } },
      include: { _count: { select: { paymentItems: true } } },
    });
    if (clash && clash.status !== 'cancelled') throw new ActionError('already_in_group');
    // An old cancelled row in the target group (e.g. an abandoned checkout) would
    // block the move on the unique key. Without payment history it is safe to drop.
    if (clash && clash._count.paymentItems > 0) throw new ActionError('target_has_history');
    if (clash) await tx.enrollment.delete({ where: { id: clash.id } });
    const seat = await tx.courseRun.updateMany({
      where: { id: toRunId, seatsLeft: { gt: 0 } },
      data: { seatsLeft: { decrement: 1 } },
    });
    if (seat.count === 0) throw new ActionError('no_seat');
    const returnedOldSeat = await returnSeatInTx(tx, enr);
    await tx.enrollment.update({ where: { id: enr.id }, data: { courseRunId: toRunId } });
    return done(
      { enrollmentId: enr.id, fromRunId: enr.courseRunId, toRunId },
      'enrollment.move',
      {
        enrollmentId: enr.id, studentId: enr.studentId, fromRunId: enr.courseRunId, toRunId,
        status: enr.status, paidThrough: enr.paidThrough, returnedOldSeat,
      },
    );
  }), { operation: 'admin-enrollment-move', kind: 'transaction' }));
}

/** Pause by hand (e.g. a family's request). The seat is kept. */
export function pauseEnrollment(enrollmentId: number) {
  return run(() => withDbRetry(() => prisma.$transaction(async (tx) => {
    const enr = await lockEnrollment(tx, enrollmentId);
    if (enr.status !== 'active') throw new ActionError('not_active');
    await tx.enrollment.update({ where: { id: enr.id }, data: { status: 'paused' } });
    return done(
      { enrollmentId: enr.id, status: 'paused' as const },
      'enrollment.pause',
      { enrollmentId: enr.id, studentId: enr.studentId, runId: enr.courseRunId, paidThrough: enr.paidThrough },
    );
  }), { operation: 'admin-enrollment-pause', kind: 'transaction' }));
}

/**
 * Resume a paused child by hand. Refused when the month is unpaid beyond the
 * grace days (the automatic pause would apply again): record a payment instead,
 * which also resumes. Re-takes the seat if it was released (409 no_seat).
 */
export function resumeEnrollment(enrollmentId: number, now = new Date()) {
  return run(() => withDbRetry(() => prisma.$transaction(async (tx) => {
    const enr = await lockEnrollment(tx, enrollmentId);
    if (enr.status !== 'paused') throw new ActionError('not_paused');
    const lapsed = !enr.paidThrough || now >= graceEndsAt(enr.paidThrough);
    if (lapsed && canRenewBefore(enr.courseRun.endDate, enr.paidThrough, now)) throw new ActionError('unpaid');
    const seat = await retakeSeatInTx(tx, enr);
    if (seat === 'no_seat') throw new ActionError('no_seat');
    await tx.enrollment.update({ where: { id: enr.id }, data: { status: 'active' } });
    return done(
      { enrollmentId: enr.id, status: 'active' as const },
      'enrollment.resume',
      { enrollmentId: enr.id, studentId: enr.studentId, runId: enr.courseRunId, seat },
    );
  }), { operation: 'admin-enrollment-resume', kind: 'transaction' }));
}

/**
 * Cancel without a refund: the child leaves the group and the seat is freed.
 * paidThrough is kept as a record. Pending enrollments are refused: their
 * checkout payment is still in flight and would re-activate them on settlement.
 */
export function cancelEnrollment(enrollmentId: number) {
  return run(() => withDbRetry(() => prisma.$transaction(async (tx) => {
    const enr = await lockEnrollment(tx, enrollmentId);
    if (enr.status === 'pending') throw new ActionError('pending_payment');
    if (enr.status === 'cancelled') throw new ActionError('already_cancelled');
    await tx.enrollment.update({ where: { id: enr.id }, data: { status: 'cancelled' } });
    const freedSeat = await returnSeatInTx(tx, enr);
    return done(
      { enrollmentId: enr.id, status: 'cancelled' as const },
      'enrollment.cancel',
      {
        enrollmentId: enr.id, studentId: enr.studentId, runId: enr.courseRunId, freedSeat, paidThrough: enr.paidThrough,
      },
    );
  }), { operation: 'admin-enrollment-cancel', kind: 'transaction' }));
}

/** Free-text reference typed by staff (bank transfer number, receipt book number). */
export function cleanManualReference(raw: unknown): string | null {
  const text = String(raw ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60);
  return text || null;
}

/**
 * Record one month paid in cash or by bank transfer. Creates a renewal Payment
 * (status paid, simulated false, provider manual_cash / manual_bank_transfer;
 * reference = the staff-typed transfer/receipt number, else MANUAL-<payment id>)
 * and extends paidThrough by one month with the same rules as an online
 * renewal. A paused child is reactivated (409 no_seat if the released seat is
 * gone). Refused while an online renewal for the same enrollment is in flight.
 */
export function recordManualPayment(
  input: { enrollmentId: number; method: ManualProvider | string; reference?: unknown },
  now = new Date(),
) {
  return run(() => withDbRetry(() => prisma.$transaction(async (tx) => {
    if (!isManualProvider(input.method)) throw new ActionError('invalid_method', 400);
    // Same advisory lock as the parent's online renewal (svc/account/renew).
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(94613, ${input.enrollmentId}::int)`;
    const enr = await lockEnrollment(tx, input.enrollmentId);
    if (enr.status !== 'active' && enr.status !== 'paused') throw new ActionError('not_renewable');
    if (!canRenewBefore(enr.courseRun.endDate, enr.paidThrough, now)) throw new ActionError('run_ended');
    const pending = await tx.payment.findFirst({
      where: { kind: 'renewal', status: 'initiated', items: { some: { enrollmentId: enr.id } } },
      select: { id: true },
    });
    if (pending) throw new ActionError('online_payment_pending');
    const student = await tx.student.findUniqueOrThrow({ where: { id: enr.studentId } });
    const program = await tx.program.findUniqueOrThrow({ where: { id: enr.courseRun.programId } });

    const applied = await applyRenewalInTx(tx, enr.id, now);
    if (!applied.ok) throw new ActionError(applied.issue === 'renewal_paid_no_seat' ? 'no_seat' : 'not_renewable');

    const totalSar = effectiveMonthlySar(enr.monthlyPriceSar, enr.discountPct);
    const reference = cleanManualReference(input.reference);
    const payment = await tx.payment.create({
      data: {
        familyId: student.familyId,
        kind: 'renewal',
        provider: input.method,
        reference: reference ?? 'MANUAL',
        status: 'paid',
        simulated: false,
        subtotalSar: enr.monthlyPriceSar,
        discountSar: enr.monthlyPriceSar - totalSar,
        totalSar,
        items: {
          create: [{
            enrollmentId: enr.id,
            studentName: student.firstName,
            programAr: program.nameAr,
            programEn: program.nameEn,
            periodStart: applied.periodStart,
            periodEnd: applied.periodEnd,
            baseSar: enr.monthlyPriceSar,
            discountPct: enr.discountPct,
            totalSar,
          }],
        },
      },
    });
    if (!reference) await tx.payment.update({ where: { id: payment.id }, data: { reference: `MANUAL-${payment.id}` } });
    return done(
      { paymentId: payment.id, totalSar, paidThrough: applied.periodEnd, reactivated: applied.reactivated },
      'payment.manual',
      {
        paymentId: payment.id, enrollmentId: enr.id, studentId: enr.studentId, method: input.method, totalSar,
        periodStart: applied.periodStart, periodEnd: applied.periodEnd, reactivated: applied.reactivated,
      },
    );
  }), { operation: 'admin-manual-payment', kind: 'transaction' }));
}
