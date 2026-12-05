import { NextRequest, NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { prisma } from '@/lib/db';
import { revalidatePrograms } from '@/lib/revalidate-programs';
import { IN_PERSON_RE, ONLINE_FAQ_ANSWER, programWordingChange } from '@/lib/program-wording';
import { requireAdmin } from '../guard';

export const dynamic = 'force-dynamic';

const TEXT_SELECT = {
  id: true, slug: true, nameAr: true, nameEn: true,
  taglineAr: true, taglineEn: true, descAr: true, descEn: true, termsAr: true, termsEn: true,
} as const;

/** GET — programme texts as stored (descriptions, taglines, term-structure lines). */
export async function GET() {
  const denied = await requireAdmin();
  if (denied) return denied;
  const programs = await prisma.program.findMany({ select: TEXT_SELECT, orderBy: { id: 'asc' } });
  return NextResponse.json({ programs });
}

/**
 * POST { action: 'online_wording', apply?: boolean }
 *
 * Brings stored programme texts and FAQ answers in line with the owner's
 * decision (Dec 2026): all classes live online, 8 seats. Without `apply` it
 * only previews (before/after); with `apply: true` it saves everything in one
 * transaction. Idempotent. Text that still mentions in-person after the known
 * phrase replacements is listed under `needsReview`, never rewritten by guess.
 */
export async function POST(req: NextRequest) {
  const denied = await requireAdmin();
  if (denied) return denied;
  const b = await req.json().catch(() => null);
  if (b?.action !== 'online_wording') return NextResponse.json({ error: 'validation' }, { status: 400 });
  const apply = b?.apply === true;

  const result = await prisma.$transaction(async (tx) => {
    const programs = await tx.program.findMany({ select: TEXT_SELECT, orderBy: { id: 'asc' } });
    const changes = programs.map(programWordingChange).filter((c) => Object.keys(c.data).length > 0 || c.needsReview.length > 0);
    const faqs = await tx.faqEntry.findMany({ orderBy: { id: 'asc' } });
    const faqChanges = faqs
      .filter((f) => IN_PERSON_RE.test(f.answerAr) || IN_PERSON_RE.test(f.answerEn))
      .map((f) => ({ id: f.id, before: { answerAr: f.answerAr, answerEn: f.answerEn }, data: { answerAr: ONLINE_FAQ_ANSWER.ar, answerEn: ONLINE_FAQ_ANSWER.en } }));
    if (apply) {
      for (const c of changes) if (Object.keys(c.data).length > 0) await tx.program.update({ where: { id: c.id }, data: c.data });
      for (const f of faqChanges) await tx.faqEntry.update({ where: { id: f.id }, data: f.data });
    }
    return { changes, faqChanges };
  });

  if (apply) {
    revalidatePrograms();
    revalidatePath('/');
    revalidatePath('/en');
  }
  return NextResponse.json({
    applied: apply,
    programsChanged: result.changes.filter((c) => Object.keys(c.data).length > 0).length,
    faqsChanged: result.faqChanges.length,
    needsReview: result.changes.filter((c) => c.needsReview.length > 0).map((c) => ({ slug: c.slug, fields: c.needsReview })),
    programs: result.changes,
    faqs: result.faqChanges,
  });
}
