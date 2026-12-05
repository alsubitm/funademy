/**
 * Owner decision (Dec 2026): every class is live online; groups have 8 seats.
 * Programme descriptions, "term structure" lines and FAQ answers are stored
 * in the database (seeded long ago as in-person, 12–16 kids), so the site kept
 * showing "حضوري في الرياض / In-person in Riyadh" after the code changed.
 *
 * These fixed phrase replacements bring the stored text in line. They are
 * exact and idempotent (running twice changes nothing). Anything in-person
 * that is NOT one of these known phrases is reported for a human to review,
 * never rewritten by guess.
 */
const AR: [string, string][] = [
  ['حضورياً في الرياض', 'أونلاين مباشرة من أي مدينة في المملكة'],
  ['حضوري في الرياض', 'أونلاين مباشر لكل المملكة'],
  ['حصص حضورية', 'حصص أونلاين مباشرة'],
  ['الحد الأقصى ١٢ طفلاً', 'الحد الأقصى ٨ أطفال'],
  ['الحد الأقصى ١٦ طفلاً', 'الحد الأقصى ٨ أطفال'],
];
const EN: [RegExp, string][] = [
  [/in person in Riyadh/g, 'online from anywhere in Saudi Arabia'],
  [/In-person in Riyadh/g, 'Live online across Saudi Arabia'],
  [/in-person classes in Riyadh/g, 'online classes'],
  [/In-person (\d+-minute) sessions/g, 'Live online $1 sessions'],
  [/in-person sessions/g, 'online sessions'],
  [/Class cap: (12|16) kids/g, 'Class cap: 8 kids'],
];

export const IN_PERSON_RE = /حضوري|حضورية|حضورياً|in[- ]person/i;

export const ONLINE_FAQ_ANSWER = {
  ar: 'الحصص أونلاين مباشرة مع مدرّب حقيقي من أي مدينة في المملكة، ويوصل طقم طفلك الهندسي مع سمسا. شوف المواعيد والأسعار في صفحة التسجيل، أو احجز حصة تجريبية مجانية.',
  en: 'Classes are live online with a real tutor, from anywhere in Saudi Arabia, and your child’s engineering kit is delivered by SMSA. See times and prices on the enrollment page, or book a free trial.',
};

export function onlineWording(text: string): string {
  let out = text;
  for (const [from, to] of AR) out = out.split(from).join(to);
  for (const [from, to] of EN) out = out.replace(from, to);
  return out;
}

type ProgramText = {
  id: number; slug: string;
  taglineAr: string; taglineEn: string; descAr: string; descEn: string; termsAr: string[]; termsEn: string[];
};
export type TextField = 'taglineAr' | 'taglineEn' | 'descAr' | 'descEn' | 'termsAr' | 'termsEn';
type TextData = Partial<Pick<ProgramText, TextField>>;
export type ProgramWordingChange = {
  id: number; slug: string;
  data: TextData;
  before: TextData;
  needsReview: TextField[];
};

/** What would change for one programme (empty `data` when already online-only). */
export function programWordingChange(p: ProgramText): ProgramWordingChange {
  const change: ProgramWordingChange = { id: p.id, slug: p.slug, data: {}, before: {}, needsReview: [] };
  for (const f of ['taglineAr', 'taglineEn', 'descAr', 'descEn'] as const) {
    const next = onlineWording(p[f]);
    if (next !== p[f]) { change.data[f] = next; change.before[f] = p[f]; }
    if (IN_PERSON_RE.test(next)) change.needsReview.push(f);
  }
  for (const f of ['termsAr', 'termsEn'] as const) {
    const next = p[f].map(onlineWording);
    if (next.some((t, i) => t !== p[f][i])) { change.data[f] = next; change.before[f] = p[f]; }
    if (next.some((t) => IN_PERSON_RE.test(t))) change.needsReview.push(f);
  }
  return change;
}
