/**
 * Google titles and descriptions for programme pages, built from the
 * programme's own data, so each page names what parents search for: the
 * subject, the ages, "live online" and the free trial. The programme name
 * itself (e.g. «Smartivo») is a brand nobody searches yet.
 */
import { CATALOG, type FieldId } from '@/lib/catalog';
import { arabicDigits } from '@/lib/constants';

type ProgramSeoInput = {
  slug: string; nameEn: string; ageMin: number; ageMax: number;
  taglineAr: string | null; taglineEn: string | null;
};

const SUBJECT: Record<FieldId, { ar: string; en: string }> = {
  world: { ar: 'هندسة وعلوم', en: 'Engineering & science' },
  mech: { ar: 'هندسة ميكانيكية', en: 'Engineering' },
  code: { ar: 'برمجة وروبوتات', en: 'Coding & robotics' },
};

/** The layout adds « | FunAdemy» (11 characters); the site keeps whole titles within 70. */
const MAX_TITLE = 59;

/** Google shows about 160 characters of a description. */
const MAX_DESCRIPTION = 160;

const clean = (s: string | null | undefined) => String(s ?? '').replace(/\s+/g, ' ').trim().replace(/[.。]$/, '');

/** The first candidate that fits in Google's snippet (longest first), else a trimmed last one. */
function fit(candidates: string[]): string {
  const ok = candidates.find((c) => c.length <= MAX_DESCRIPTION);
  if (ok) return ok;
  const last = candidates[candidates.length - 1];
  return `${last.slice(0, MAX_DESCRIPTION - 1).trimEnd()}…`;
}

export function programSeo(p: ProgramSeoInput, lang: 'ar' | 'en'): { title: string; description: string } {
  const spec = CATALOG[p.slug];
  const subject = SUBJECT[spec?.field ?? 'code'];
  const teens = p.ageMin >= 12;
  const hasAges = Number.isFinite(p.ageMin) && Number.isFinite(p.ageMax);
  const pickTitle = (options: string[]) => options.find((t) => t.length <= MAX_TITLE) ?? options[options.length - 1];
  if (lang === 'ar') {
    const years = p.ageMax >= 11 ? 'سنة' : 'سنوات';
    const ages = hasAges ? ` ${arabicDigits(p.ageMin)}–${arabicDigits(p.ageMax)} ${years}` : '';
    const who = teens ? 'لليافعين' : 'للأطفال';
    const tagline = clean(p.taglineAr);
    const lead = tagline ? `${tagline}. ` : '';
    const minutes = spec ? ` ${arabicDigits(spec.lessonMin)} دقيقة أسبوعياً` : '';
    return {
      title: pickTitle([
        `${p.nameEn}: ${subject.ar} ${who}${ages} أونلاين`,
        `${p.nameEn}: ${subject.ar} ${who}${ages}`,
        `${p.nameEn}: ${subject.ar} ${who}`,
      ]),
      description: fit([
        `${lead}حصص مباشرة أونلاين${minutes} في مجموعات صغيرة مع طقم هندسي يوصل لبيتك. احجز حصة تجريبية مجانية.`,
        `${lead}حصص مباشرة أونلاين في مجموعات صغيرة. احجز حصة تجريبية مجانية.`,
        `${lead}احجز حصة تجريبية مجانية.`,
      ]),
    };
  }
  const tagline = clean(p.taglineEn);
  const lead = tagline ? `${tagline}. ` : '';
  const minutes = spec ? ` ${spec.lessonMin}-minute weekly` : '';
  const who = teens ? 'teens' : 'kids';
  const ages = hasAges ? ` ${p.ageMin}–${p.ageMax}` : '';
  return {
    title: pickTitle([
      `${p.nameEn}: ${subject.en} for ${who}${ages}, live online`,
      `${p.nameEn}: ${subject.en} for ${who}${ages} online`,
      `${p.nameEn}: ${subject.en} for ${who}${ages}`,
      `${p.nameEn}: ${subject.en} for ${who}`,
    ]),
    description: fit([
      `${lead}Live online${minutes} classes in small groups, with a kit delivered home. Book a free trial.`,
      `${lead}Live online classes in small groups. Book a free trial.`,
      `${lead}Book a free trial.`,
    ]),
  };
}
