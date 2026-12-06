import { NextRequest, NextResponse } from 'next/server';
import { requireAdmin } from '../guard';
import {
  cancelEnrollment, moveEnrollment, pauseEnrollment, recordManualPayment, resumeEnrollment,
} from '@/lib/enrollment-actions';

export const dynamic = 'force-dynamic';

/**
 * POST { enrollmentId, action, ... } — staff actions from the family profile
 * (each confirmed in the UI first; see src/lib/enrollment-actions.ts):
 *   move            { toRunId }                 another group, same programme
 *   pause / resume
 *   cancel                                      no refund, frees the seat
 *   manual_payment  { method, reference? }      manual_cash | manual_bank_transfer
 */
export async function POST(req: NextRequest) {
  const denied = await requireAdmin();
  if (denied) return denied;
  const b = await req.json().catch(() => null);
  const enrollmentId = Number(b?.enrollmentId);
  const action = String(b?.action ?? '');
  if (!Number.isInteger(enrollmentId) || enrollmentId <= 0) {
    return NextResponse.json({ error: 'validation' }, { status: 400 });
  }

  let outcome;
  switch (action) {
    case 'move': {
      const toRunId = Number(b?.toRunId);
      if (!Number.isInteger(toRunId) || toRunId <= 0) return NextResponse.json({ error: 'validation' }, { status: 400 });
      outcome = await moveEnrollment(enrollmentId, toRunId);
      break;
    }
    case 'pause':
      outcome = await pauseEnrollment(enrollmentId);
      break;
    case 'resume':
      outcome = await resumeEnrollment(enrollmentId);
      break;
    case 'cancel':
      outcome = await cancelEnrollment(enrollmentId);
      break;
    case 'manual_payment':
      outcome = await recordManualPayment({ enrollmentId, method: String(b?.method ?? ''), reference: b?.reference });
      break;
    default:
      return NextResponse.json({ error: 'validation' }, { status: 400 });
  }
  if (!outcome.ok) return NextResponse.json({ error: outcome.error }, { status: outcome.status });
  return NextResponse.json(outcome);
}
