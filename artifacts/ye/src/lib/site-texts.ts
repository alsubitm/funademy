/**
 * Page wording the owner changed in the owner panel (ye_site_texts). Reads are
 * cached for 30 seconds and never throw (no stored change → the code's wording).
 */
import { prisma } from '@/lib/db';
import { MAX_TEXT_LENGTH, isEditableTextKey, type TextLang, type TextPage } from '@/lib/site-texts-catalog';

const CACHE_MS = 30_000;
const cache = new Map<string, { at: number; rows: { key: string; lang: string; value: string; updatedAt: Date }[] }>();

export function clearSiteTextsCache() {
  cache.clear();
}

async function rowsFor(page: TextPage) {
  const hit = cache.get(page);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.rows;
  try {
    const rows = await prisma.siteText.findMany({ where: { page }, select: { key: true, lang: true, value: true, updatedAt: true } });
    cache.set(page, { at: Date.now(), rows });
    return rows;
  } catch {
    return []; // database unreachable (or during the build): the code's wording
  }
}

/** Changed texts for one page and language: key → wording. */
export async function getPageTexts(page: TextPage, lang: TextLang): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  for (const r of await rowsFor(page)) if (r.lang === lang && isEditableTextKey(page, r.key)) out[r.key] = r.value;
  return out;
}

/** Every stored change of a page (for the owner panel). */
export async function getPageTextRows(page: TextPage) {
  return rowsFor(page);
}

export type TextChange = { key: string; lang: TextLang; value: string | null };

/**
 * Saves wording changes (all valid, or nothing saved) and logs each one.
 * `value: null` (or the code's default wording) removes the change.
 */
export async function updatePageTexts(
  page: TextPage,
  changes: unknown,
  defaults: (key: string, lang: TextLang) => string | undefined,
  actor: string,
): Promise<{ ok: true; changed: number } | { ok: false; error: string }> {
  if (!Array.isArray(changes) || changes.length === 0 || changes.length > 400) return { ok: false, error: 'invalid_input' };
  const clean: TextChange[] = [];
  for (const c of changes) {
    if (!c || typeof c !== 'object') return { ok: false, error: 'invalid_input' };
    const { key, lang, value } = c as Record<string, unknown>;
    if (typeof key !== 'string' || !isEditableTextKey(page, key) || (lang !== 'ar' && lang !== 'en')) return { ok: false, error: 'unknown_text' };
    if (value !== null && typeof value !== 'string') return { ok: false, error: 'invalid_input' };
    if (typeof value === 'string' && (value.length > MAX_TEXT_LENGTH || /[<>]/.test(value))) return { ok: false, error: 'invalid_text' };
    const trimmed = typeof value === 'string' ? value.trim() : null;
    if (trimmed === '') return { ok: false, error: 'empty_text' };
    clean.push({ key, lang, value: trimmed === defaults(key, lang) ? null : trimmed });
  }
  clearSiteTextsCache();
  const before = new Map((await rowsFor(page)).map((r) => [`${r.lang}:${r.key}`, r.value]));
  let changed = 0;
  await prisma.$transaction(async (tx) => {
    for (const c of clean) {
      const prev = before.get(`${c.lang}:${c.key}`) ?? null;
      if (prev === c.value) continue;
      if (c.value === null) await tx.siteText.deleteMany({ where: { page, key: c.key, lang: c.lang } });
      else await tx.siteText.upsert({
        where: { page_key_lang: { page, key: c.key, lang: c.lang } },
        create: { page, key: c.key, lang: c.lang, value: c.value },
        update: { value: c.value },
      });
      await tx.ownerAuditLog.create({
        data: {
          actor, action: c.value === null ? 'text.reset' : 'text.update', target: `${page}.${c.key}.${c.lang}`,
          before: prev ?? defaults(c.key, c.lang) ?? '', after: c.value ?? defaults(c.key, c.lang) ?? '',
        },
      });
      changed++;
    }
  });
  clearSiteTextsCache();
  return { ok: true, changed };
}
