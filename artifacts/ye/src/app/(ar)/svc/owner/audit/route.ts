import { NextResponse } from 'next/server';
import { getOwnerSession } from '@/lib/owner-auth';
import { prisma } from '@/lib/db';
import { SETTING_DEFS, isSettingKey } from '@/lib/site-settings';
import { HOME_TEXT_SECTIONS, sectionOf } from '@/lib/site-texts-catalog';
import { SEO_PAGES } from '@/lib/site-seo-pages';
import { IMAGE_SLOTS, isImageSlot } from '@/lib/site-images';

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
  const PROGRAM_FIELDS: Record<string, string> = {
    nameAr: 'الاسم (عربي)', nameEn: 'الاسم (English)', taglineAr: 'السطر التعريفي (عربي)', taglineEn: 'السطر التعريفي (English)',
    descAr: 'الوصف (عربي)', descEn: 'الوصف (English)', buildsAr: 'ماذا يبنون (عربي)', buildsEn: 'ماذا يبنون (English)',
    termsAr: 'تفاصيل الفصل (عربي)', termsEn: 'تفاصيل الفصل (English)', ageMin: 'من عمر', ageMax: 'إلى عمر',
  };
  const programLabel = (target: string) => {
    const m = /^program\.(.+)\.(\w+)$/.exec(target);
    return m ? `برنامج ${m[1]} — ${PROGRAM_FIELDS[m[2]] ?? m[2]}` : null;
  };
  const seoLabel = (target: string) => {
    const m = /^seo\.(\w+)\.(title|description)\.(ar|en)$/.exec(target);
    if (!m) return null;
    const page = SEO_PAGES.find((x) => x.id === m[1])?.label ?? m[1];
    return `جوجل — ${page}: ${m[2] === 'title' ? 'العنوان' : 'الوصف'} (${m[3] === 'ar' ? 'عربي' : 'English'})`;
  };
  const imageLabel = (target: string) => {
    const m = /^image\.(.+)$/.exec(target);
    return m && isImageSlot(m[1]) ? IMAGE_SLOTS[m[1]].label : null;
  };
  const entries = rows.map((r) => ({
    ...r,
    label: isSettingKey(r.target) ? SETTING_DEFS[r.target].label : textLabel(r.target) ?? programLabel(r.target) ?? seoLabel(r.target) ?? imageLabel(r.target),
  }));
  return NextResponse.json({ entries }, { headers: { 'Cache-Control': 'private, no-store' } });
}
