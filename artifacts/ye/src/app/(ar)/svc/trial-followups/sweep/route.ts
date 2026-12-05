import { NextRequest, NextResponse } from 'next/server';
import { processDueTrialCommunications } from '@/lib/trial-communications';
import { INTERNAL_SWEEP_HEADER, internalSweepToken } from '@/lib/internal-sweep';
import { secretsEqual } from '@/lib/secure-compare';

export const dynamic = 'force-dynamic';

/** Local, server-only trigger used by lib/maintenance.ts (instrumentation
 * timer and /svc/status pings). The header carries a key derived from
 * SESSION_SECRET, never the session-signing key itself. */
export async function POST(req: NextRequest) {
  const expected = await internalSweepToken();
  const provided = req.headers.get(INTERNAL_SWEEP_HEADER);
  if (!expected || !provided || !secretsEqual(provided, expected)) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  }
  return NextResponse.json(await processDueTrialCommunications());
}
