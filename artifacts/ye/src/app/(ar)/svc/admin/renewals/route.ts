import { NextRequest, NextResponse } from 'next/server';
import { requireAdmin } from '../guard';
import { FOLLOW_UP_PHASES, renewalFollowUps, type FollowUpPhase } from '@/lib/renewal-followups';

export const dynamic = 'force-dynamic';

/**
 * GET ?phase=due_soon|grace|paused — children to follow up for renewal
 * (due within 7 days, in grace, or paused), most overdue first, each with a
 * prefilled WhatsApp link. `counts` always covers every phase.
 */
export async function GET(req: NextRequest) {
  const denied = await requireAdmin();
  if (denied) return denied;
  const phase = req.nextUrl.searchParams.get('phase');
  if (phase && !(FOLLOW_UP_PHASES as readonly string[]).includes(phase)) {
    return NextResponse.json({ error: 'invalid_phase' }, { status: 400 });
  }
  const all = await renewalFollowUps();
  const counts = Object.fromEntries(FOLLOW_UP_PHASES.map((p) => [p, all.filter((r) => r.phase === p).length]));
  const rows = phase ? all.filter((r) => r.phase === (phase as FollowUpPhase)) : all;
  return NextResponse.json({ rows, counts }, { headers: { 'Cache-Control': 'no-store' } });
}
