/**
 * One name for a class group everywhere it is listed or picked.
 *
 * All January 2027 groups share the title «دفعة يناير ٢٠٢٧», so a group is
 * told apart by programme + weekday + time, e.g. «Bricks Challenge · الأحد 17:00».
 * Programmes keep their English e² names on Arabic pages too (owner decision,
 * 6 Dec 2026). Pure: safe in server and client components.
 */
import { WEEKDAYS_AR, WEEKDAYS_EN, arabicDigits } from './constants';

type Lang = 'ar' | 'en';

export type RunLabelSource = {
  weekday: number;
  time: string;
  program?: { nameEn: string } | null;
  titleAr?: string | null;
  titleEn?: string | null;
};

/** The e² programme name shown to parents, staff and instructors in both languages. */
export function programName(program: { nameEn: string } | null | undefined): string {
  return program?.nameEn?.trim() ?? '';
}

/** «الأحد 17:00» / "Sunday 17:00". `digits: 'arab'` matches pages that use ٠١٢. */
export function runWhen(run: Pick<RunLabelSource, 'weekday' | 'time'>, lang: Lang, digits: 'latn' | 'arab' = 'latn'): string {
  const day = (lang === 'ar' ? WEEKDAYS_AR : WEEKDAYS_EN)[run.weekday] ?? '';
  const time = digits === 'arab' ? arabicDigits(run.time) : run.time;
  return `${day} ${time}`.trim();
}

/** Group title in the page language, falling back to the other language. */
export function runTitle(run: Pick<RunLabelSource, 'titleAr' | 'titleEn'>, lang: Lang): string {
  const title = lang === 'ar' ? (run.titleAr || run.titleEn) : (run.titleEn || run.titleAr);
  return title?.trim() ?? '';
}

/**
 * «Bricks Challenge · الأحد 17:00». With `withTitle`, the group title is
 * appended when set: «Bricks Challenge · الأحد 17:00 · دفعة يناير ٢٠٢٧».
 */
export function runLabel(
  run: RunLabelSource,
  lang: Lang,
  opts: { withTitle?: boolean; digits?: 'latn' | 'arab' } = {},
): string {
  const parts = [programName(run.program), runWhen(run, lang, opts.digits)];
  if (opts.withTitle) parts.push(runTitle(run, lang));
  return parts.filter(Boolean).join(' · ');
}

/** Stable order for group lists: active first, then weekday, time, programme. */
export function compareRuns(
  a: RunLabelSource & { active?: boolean; id?: number },
  b: RunLabelSource & { active?: boolean; id?: number },
): number {
  return Number(b.active ?? true) - Number(a.active ?? true)
    || a.weekday - b.weekday
    || a.time.localeCompare(b.time)
    || programName(a.program).localeCompare(programName(b.program))
    || (a.id ?? 0) - (b.id ?? 0);
}
