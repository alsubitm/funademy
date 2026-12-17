import type { Prisma } from '@prisma/client';
import { CATALOG } from '@/lib/catalog';

/**
 * A child cannot sit in two classes at the same time (owner, 17 Dec 2026).
 * Two groups clash for one child when they meet on the same weekday, their
 * lesson times overlap (each programme's own lesson length) and their terms
 * (startDate–endDate) overlap. Cancelled enrollments never clash.
 */
const DEFAULT_LESSON_MIN = 60;

const minutesOfDay = (hhmm: string) => {
  const [h, m] = hhmm.split(':').map(Number);
  return (h || 0) * 60 + (m || 0);
};
const lessonMin = (slug: string | null | undefined) => (slug && CATALOG[slug]?.lessonMin) || DEFAULT_LESSON_MIN;

type RunTime = { id: number; weekday: number; time: string; startDate: Date; endDate: Date; program: { slug: string } };

export function classTimesOverlap(a: RunTime, b: RunTime): boolean {
  if (a.weekday !== b.weekday) return false;
  if (a.startDate > b.endDate || b.startDate > a.endDate) return false;
  const aStart = minutesOfDay(a.time);
  const bStart = minutesOfDay(b.time);
  return aStart < bStart + lessonMin(b.program.slug) && bStart < aStart + lessonMin(a.program.slug);
}

/** Another live enrollment of this child that meets at the same time as `run`, if any. */
export async function childClassClash(
  db: Pick<Prisma.TransactionClient, 'enrollment'>,
  studentId: number,
  run: RunTime,
): Promise<{ courseRunId: number } | null> {
  const others = await db.enrollment.findMany({
    where: {
      studentId,
      courseRunId: { not: run.id },
      status: { in: ['pending', 'active', 'paused'] },
      courseRun: { weekday: run.weekday, startDate: { lte: run.endDate }, endDate: { gte: run.startDate } },
    },
    select: {
      courseRun: { select: { id: true, weekday: true, time: true, startDate: true, endDate: true, program: { select: { slug: true } } } },
    },
  });
  const clash = others.find((e) => classTimesOverlap(run, e.courseRun));
  return clash ? { courseRunId: clash.courseRun.id } : null;
}
