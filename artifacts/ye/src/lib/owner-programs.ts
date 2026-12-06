/** Programme page wording the owner edits in the owner panel (ye_programs). */
export const PROGRAM_TEXT_FIELDS = ['nameAr', 'nameEn', 'taglineAr', 'taglineEn', 'descAr', 'descEn'] as const;
export const PROGRAM_LIST_FIELDS = ['buildsAr', 'buildsEn', 'termsAr', 'termsEn'] as const;
type TextField = (typeof PROGRAM_TEXT_FIELDS)[number];
type ListField = (typeof PROGRAM_LIST_FIELDS)[number];

const MAX: Record<TextField, number> = { nameAr: 80, nameEn: 80, taglineAr: 200, taglineEn: 200, descAr: 2500, descEn: 2500 };
const safe = (v: string) => !/[<>]/.test(v);

export type ProgramEdit = Partial<Record<TextField, string> & Record<ListField, string[]> & { ageMin: number; ageMax: number }>;

/** Validates an edit. Slug, kit code, format and colour are not editable here (links and kits depend on them). */
export function parseProgramEdit(raw: unknown): { ok: true; value: ProgramEdit } | { ok: false; error: string } {
  if (!raw || typeof raw !== 'object') return { ok: false, error: 'invalid_input' };
  const r = raw as Record<string, unknown>;
  const out: ProgramEdit = {};
  for (const f of PROGRAM_TEXT_FIELDS) {
    if (r[f] === undefined) continue;
    if (typeof r[f] !== 'string') return { ok: false, error: `invalid_${f}` };
    const v = (r[f] as string).trim();
    if (!v || v.length > MAX[f] || !safe(v)) return { ok: false, error: `invalid_${f}` };
    out[f] = v;
  }
  for (const f of PROGRAM_LIST_FIELDS) {
    if (r[f] === undefined) continue;
    const list = r[f];
    if (!Array.isArray(list) || list.length > 15) return { ok: false, error: `invalid_${f}` };
    const clean = list.map((x) => (typeof x === 'string' ? x.trim() : null));
    if (clean.some((x) => x === null || x.length > 300 || !safe(x))) return { ok: false, error: `invalid_${f}` };
    out[f] = (clean as string[]).filter(Boolean);
  }
  for (const f of ['ageMin', 'ageMax'] as const) {
    if (r[f] === undefined) continue;
    if (!Number.isInteger(r[f]) || (r[f] as number) < 3 || (r[f] as number) > 19) return { ok: false, error: `invalid_${f}` };
    out[f] = r[f] as number;
  }
  return { ok: true, value: out };
}
