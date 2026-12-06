import { NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { getOwnerSession, sameOriginJson } from '@/lib/owner-auth';
import { SEO_LIMITS, SEO_PAGES } from '@/lib/site-seo-pages';
import { getPageTextRows, updatePageTexts } from '@/lib/site-texts';

export const dynamic = 'force-dynamic';

const json = (body: unknown, status = 200) =>
  NextResponse.json(body, { status, headers: { 'Cache-Control': 'private, no-store' } });

/** The owner's Google titles/descriptions per page and language ('' = the page's own). */
export async function GET() {
  if (!await getOwnerSession()) return json({ error: 'unauthorized' }, 401);
  const rows = await getPageTextRows('seo');
  const v = new Map(rows.map((r) => [`${r.lang}:${r.key}`, r.value]));
  return json({
    limits: SEO_LIMITS,
    pages: SEO_PAGES.map((p) => ({
      ...p,
      arTitle: v.get(`ar:${p.id}.title`) ?? '', arDescription: v.get(`ar:${p.id}.description`) ?? '',
      enTitle: v.get(`en:${p.id}.title`) ?? '', enDescription: v.get(`en:${p.id}.description`) ?? '',
    })),
  });
}

/** { changes: [{ key: '<page>.title' | '<page>.description', lang, value: string | null }] } — empty/null = the page's own. */
export async function PATCH(req: Request) {
  if (!sameOriginJson(req)) return json({ error: 'forbidden' }, 403);
  if (!await getOwnerSession()) return json({ error: 'unauthorized' }, 401);
  const body = await req.json().catch(() => null);
  const changes = Array.isArray(body?.changes)
    ? body.changes.map((c: { key?: unknown; lang?: unknown; value?: unknown }) => ({ ...c, value: typeof c.value === 'string' && c.value.trim() === '' ? null : c.value }))
    : null;
  for (const c of changes ?? []) {
    const limit = typeof c.key === 'string' && c.key.endsWith('.title') ? SEO_LIMITS.title : SEO_LIMITS.description;
    if (typeof c.value === 'string' && c.value.trim().length > limit) return json({ error: 'too_long' }, 400);
  }
  try {
    const r = await updatePageTexts('seo', changes, () => undefined, 'owner');
    if (!r.ok) return json({ error: r.error }, 400);
    if (r.changed > 0) { try { revalidatePath('/', 'layout'); } catch { /* tests */ } }
    return json({ ok: true, changed: r.changed });
  } catch {
    return json({ error: 'service_unavailable' }, 503);
  }
}
