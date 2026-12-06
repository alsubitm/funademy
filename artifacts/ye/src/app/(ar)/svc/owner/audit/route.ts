import { NextResponse } from 'next/server';
import { getOwnerSession } from '@/lib/owner-auth';
import { prisma } from '@/lib/db';

export const dynamic = 'force-dynamic';

/** The latest 100 owner-panel actions (newest first). */
export async function GET() {
  if (!await getOwnerSession()) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  const rows = await prisma.ownerAuditLog.findMany({ orderBy: { id: 'desc' }, take: 100 });
  return NextResponse.json({ entries: rows }, { headers: { 'Cache-Control': 'private, no-store' } });
}
