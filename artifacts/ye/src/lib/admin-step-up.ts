import { prisma, withDbRetry } from '@/lib/db';
import { getAdminPassword, type AdminSession } from '@/lib/auth';
import { secretsEqual } from '@/lib/secure-compare';
import { dummyPasswordHash, verifyPassword } from '@/lib/password-hash';

/**
 * Step-up re-authentication for sensitive admin actions (e.g. NELC actions
 * that hand the production LRS credential to the browser).
 *
 * The caller already holds an admin cookie, so this check exists to stop a
 * stolen cookie from being turned into the admin password itself: comparison
 * is constant-time and wrong passwords are throttled (globally for the
 * owner password, per person for staff) — after MAX_FAILURES wrong attempts
 * in the window, every step-up is refused until the window passes, even with
 * the right password.
 */
const FAILURE_KEY = 'admin-stepup-failure';
const MAX_FAILURES = 10;
const WINDOW_MS = 15 * 60_000;

export type StepUpResult = 'ok' | 'wrong' | 'locked';

export async function verifyAdminStepUp(password: unknown, session: AdminSession | null = null): Promise<StepUpResult> {
  // Staff confirm with their OWN password (throttled per person); the owner
  // session and callers without a session use the owner's ADMIN_PASSWORD.
  const staffId = session?.kind === 'staff' ? session.staffId : null;
  const key = staffId ? `${FAILURE_KEY}:staff:${staffId}` : FAILURE_KEY;
  const cutoff = new Date(Date.now() - WINDOW_MS);
  const failures = await withDbRetry(
    () => prisma.rateLimitHit.count({ where: { key, at: { gt: cutoff } } }),
    { operation: 'admin-step-up-failures', kind: 'read' },
  );
  if (failures >= MAX_FAILURES) return 'locked';
  const given = String(password ?? '');
  let ok: boolean;
  if (staffId) {
    const staff = await prisma.staffUser.findUnique({ where: { id: staffId }, select: { passwordHash: true, active: true } });
    ok = await verifyPassword(given, staff?.active ? staff.passwordHash : await dummyPasswordHash()) && Boolean(staff?.active);
  } else {
    ok = secretsEqual(given, getAdminPassword());
  }
  if (ok) return 'ok';
  await prisma.rateLimitHit.create({ data: { key } });
  return 'wrong';
}

export function stepUpError(result: Exclude<StepUpResult, 'ok'>) {
  return result === 'locked'
    ? { body: { error: 'too_many_attempts' }, status: 429 }
    : { body: { error: 'reauth_failed' }, status: 401 };
}
