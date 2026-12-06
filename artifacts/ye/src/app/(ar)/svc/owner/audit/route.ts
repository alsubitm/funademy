import { NextResponse } from 'next/server';
import { getOwnerSession } from '@/lib/owner-auth';
import { prisma } from '@/lib/db';
import { SETTING_DEFS, isSettingKey } from '@/lib/site-settings';
import { HOME_TEXT_SECTIONS, sectionOf } from '@/lib/site-texts-catalog';

export const dynamic = 'force-dynamic';

/** The latest 100 owner-panel actions (newest first). */
export async function GET() {
  if (!await getOwnerSession()) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  const rows = await prisma.ownerAuditLog.findMany({ orderBy: { id: 'desc' }, take: 100 });
  // Plain-language names for settings (the owner never sees technical keys).
  const sections = new Map(HOME_TEXT_SECTIONS.map((x) => [x.id, x.label]));
  const textLabel = (target: string) => {
    const m = /^home\.(.+)\.(ar|en)$/.exec(target);
    if (!m) return null;
    return `الصفحة الرئيسية — ${sections.get(sectionOf(m[1])) ?? ''} (${m[2] === 'ar' ? 'عربي' : 'English'})`;
  };
  const entries = rows.map((r) => ({ ...r, label: isSettingKey(r.target) ? SETTING_DEFS[r.target].label : textLabel(r.target) }));
  return NextResponse.json({ entries }, { headers: { 'Cache-Control': 'private, no-store' } });
}
