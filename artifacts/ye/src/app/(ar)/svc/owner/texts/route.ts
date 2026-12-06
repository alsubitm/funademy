import { NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { getOwnerSession, sameOriginJson } from '@/lib/owner-auth';
import { HOME_TEXT_SECTIONS, homeTextCatalog, type TextLang } from '@/lib/site-texts-catalog';
import { getPageTextRows, updatePageTexts } from '@/lib/site-texts';

export const dynamic = 'force-dynamic';

const json = (body: unknown, status = 200) =>
  NextResponse.json(body, { status, headers: { 'Cache-Control': 'private, no-store' } });

/** Home page texts: sections, every text's default AR/EN wording and the owner's changes. */
export async function GET() {
  if (!await getOwnerSession()) return json({ error: 'unauthorized' }, 401);
  const rows = await getPageTextRows('home');
  const changed = new Map(rows.map((r) => [`${r.lang}:${r.key}`, { value: r.value, at: r.updatedAt.toISOString() }]));
  return json({
    sections: HOME_TEXT_SECTIONS,
    items: homeTextCatalog().map((i) => ({
      ...i,
      arValue: changed.get(`ar:${i.key}`)?.value ?? i.ar,
      enValue: changed.get(`en:${i.key}`)?.value ?? i.en,
      arChangedAt: changed.get(`ar:${i.key}`)?.at ?? null,
      enChangedAt: changed.get(`en:${i.key}`)?.at ?? null,
    })),
  });
}

/** { changes: [{ key, lang: 'ar'|'en', value: string | null }] } — null = back to the original wording. */
export async function PATCH(req: Request) {
  if (!sameOriginJson(req)) return json({ error: 'forbidden' }, 403);
  if (!await getOwnerSession()) return json({ error: 'unauthorized' }, 401);
  let body;
  try { body = await req.json(); } catch { return json({ error: 'invalid_json' }, 400); }
  const catalog = new Map(homeTextCatalog().map((i) => [i.key, i]));
  const defaults = (key: string, lang: TextLang) => catalog.get(key)?.[lang];
  try {
    const r = await updatePageTexts('home', body?.changes, defaults, 'owner');
    if (!r.ok) return json({ error: r.error }, 400);
    if (r.changed > 0) {
      try { revalidatePath('/'); revalidatePath('/en'); } catch { /* outside a request (tests) */ }
    }
    return json({ ok: true, changed: r.changed });
  } catch {
    return json({ error: 'service_unavailable' }, 503);
  }
}
