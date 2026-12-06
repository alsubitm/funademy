/** Parents' reviews (ye_testimonials) managed from the owner panel. */
import { prisma } from '@/lib/db';

export type ReviewInput = {
  nameAr: string; name: string; area: string; programAr: string; programEn: string;
  quoteAr: string; quoteEn: string; stars: number; published: boolean; position: number;
};

const TEXT_LIMITS: Record<string, number> = { nameAr: 60, name: 60, area: 40, programAr: 60, programEn: 60, quoteAr: 500, quoteEn: 500 };

/** Validates a full review (create) or a partial one (update). */
export function parseReview(raw: unknown, partial: boolean): { ok: true; value: Partial<ReviewInput> } | { ok: false; error: string } {
  if (!raw || typeof raw !== 'object') return { ok: false, error: 'invalid_input' };
  const r = raw as Record<string, unknown>;
  const out: Partial<ReviewInput> = {};
  for (const [k, max] of Object.entries(TEXT_LIMITS)) {
    if (r[k] === undefined) continue; // only the Arabic name and review are required (checked below)
    if (typeof r[k] !== 'string') return { ok: false, error: `invalid_${k}` };
    const v = (r[k] as string).trim();
    if (v.length > max || /[<>]/.test(v)) return { ok: false, error: `invalid_${k}` };
    (out as Record<string, unknown>)[k] = v;
  }
  if (!partial && (!out.nameAr || !out.quoteAr)) return { ok: false, error: 'missing_text' };
  if (r.stars !== undefined) {
    if (!Number.isInteger(r.stars) || (r.stars as number) < 1 || (r.stars as number) > 5) return { ok: false, error: 'invalid_stars' };
    out.stars = r.stars as number;
  }
  if (r.published !== undefined) {
    if (typeof r.published !== 'boolean') return { ok: false, error: 'invalid_published' };
    out.published = r.published;
  }
  if (r.position !== undefined) {
    if (!Number.isInteger(r.position) || (r.position as number) < 0 || (r.position as number) > 999) return { ok: false, error: 'invalid_position' };
    out.position = r.position as number;
  }
  return { ok: true, value: out };
}

export type PublicReview = { id: number; name: string; area: string; program: string; quote: string; stars: number };

/** Published reviews for the home page (empty on any database problem). */
export async function publishedReviews(lang: 'ar' | 'en'): Promise<PublicReview[]> {
  try {
    const rows = await prisma.testimonial.findMany({ where: { published: true }, orderBy: [{ position: 'asc' }, { id: 'asc' }], take: 12 });
    return rows.map((r) => ({
      id: r.id,
      name: lang === 'ar' ? r.nameAr : r.name || r.nameAr,
      area: r.area,
      program: lang === 'ar' ? r.programAr : r.programEn || r.programAr,
      quote: lang === 'ar' ? r.quoteAr : r.quoteEn || r.quoteAr,
      stars: r.stars,
    })).filter((r) => r.quote);
  } catch {
    return [];
  }
}
