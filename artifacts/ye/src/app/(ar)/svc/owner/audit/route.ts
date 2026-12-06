import { NextResponse } from 'next/server';
import { getOwnerSession } from '@/lib/owner-auth';
import { prisma } from '@/lib/db';
import { SETTING_DEFS, isSettingKey } from '@/lib/site-settings';

export const dynamic = 'force-dynamic';

/** The latest 100 owner-panel actions (newest first). */
export async function GET() {
  if (!await getOwnerSession()) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  const rows = await prisma.ownerAuditLog.findMany({ orderBy: { id: 'desc' }, take: 100 });
  // Plain-language names for settings (the owner never sees technical keys).
  const entries = rows.map((r) => ({ ...r, label: isSettingKey(r.target) ? SETTING_DEFS[r.target].label : null }));
  return NextResponse.json({ entries }, { headers: { 'Cache-Control': 'private, no-store' } });
}
