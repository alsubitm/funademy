import type { Lang, Run, Session } from './types';
import { dayKey } from './types';

/** A class that started up to this long ago is still "your class" (join late, take attendance). */
export const IN_PROGRESS_MS = 2 * 3600_000;

export type NextClass = { run: Run; session: Session };

/** The instructor's current or next class across all active, assigned groups. */
export function nextClass(runs: Run[], now = Date.now()): NextClass | null {
  let best: NextClass | null = null;
  for (const run of runs) {
    if (!run.active) continue;
    for (const session of run.sessions) {
      if (session.status === 'cancelled') continue;
      const t = new Date(session.date).getTime();
      if (t < now - IN_PROGRESS_MS) continue;
      if (!best || t < new Date(best.session.date).getTime()) best = { run, session };
    }
  }
  return best;
}

/** "today" | "tomorrow" | null, by Riyadh calendar day. */
export function relativeDay(iso: string, now = Date.now()): 'today' | 'tomorrow' | null {
  const day = dayKey(iso);
  if (day === dayKey(new Date(now).toISOString())) return 'today';
  if (day === dayKey(new Date(now + 86_400_000).toISOString())) return 'tomorrow';
  return null;
}

/** «تبدأ بعد ٣ س و١٠ د» / «بدأت الحصة»; null when the class is more than a day away. */
export function startsIn(iso: string, lang: Lang, now = Date.now()): string | null {
  const ms = new Date(iso).getTime() - now;
  if (ms <= 0) return lang === 'ar' ? 'بدأت الحصة — ادخل الآن' : 'Class has started — join now';
  if (ms > 24 * 3600_000) return null;
  const mins = Math.max(1, Math.round(ms / 60_000));
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  if (lang === 'ar') {
    const parts = [h ? `${h} س` : '', m ? `${m} د` : ''].filter(Boolean).join(' و');
    return `تبدأ بعد ${parts}`;
  }
  const parts = [h ? `${h} h` : '', m ? `${m} min` : ''].filter(Boolean).join(' ');
  return `Starts in ${parts}`;
}
