import { NextRequest, NextResponse } from 'next/server';
import { requireAdmin } from '../guard';
import { familyProfile, searchFamilies } from '@/lib/family-profile';

export const dynamic = 'force-dynamic';

/**
 * GET ?q=<phone or name> — up to 20 matching families.
 * GET ?id=<familyId>      — the full family profile (children, enrollments,
 *                           payments, kits, trial bookings).
 */
export async function GET(req: NextRequest) {
  const denied = await requireAdmin();
  if (denied) return denied;
  const idParam = req.nextUrl.searchParams.get('id');
  if (idParam !== null) {
    const id = Number(idParam);
    if (!Number.isInteger(id) || id <= 0) return NextResponse.json({ error: 'validation' }, { status: 400 });
    const profile = await familyProfile(id);
    if (!profile) return NextResponse.json({ error: 'not_found' }, { status: 404 });
    return NextResponse.json(profile, { headers: { 'Cache-Control': 'no-store' } });
  }
  const q = req.nextUrl.searchParams.get('q') ?? '';
  return NextResponse.json({ families: await searchFamilies(q) }, { headers: { 'Cache-Control': 'no-store' } });
}
