import { NextResponse } from 'next/server';
import { getOwnerSession } from '@/lib/owner-auth';
import { ownerDashboard } from '@/lib/owner-dashboard';

export const dynamic = 'force-dynamic';

export async function GET() {
  if (!await getOwnerSession()) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  try {
    return NextResponse.json(await ownerDashboard(), { headers: { 'Cache-Control': 'private, no-store' } });
  } catch {
    return NextResponse.json({ error: 'service_unavailable' }, { status: 503 });
  }
}
