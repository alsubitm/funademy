import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import { allowRate } from '@/lib/rate-limit';
import { CATALOG } from '@/lib/catalog';
import { WEEKDAYS_AR } from '@/lib/constants';
import { weeklyDates } from '@/lib/course-run-schedule';
import { cancelCalendarEvent, createClassSeriesMeet } from '@/lib/google-calendar';
import { requireAdmin } from '../../guard';

export const dynamic = 'force-dynamic';
export const maxDuration = 120;

const MAX_RUNS = 60;

/**
 * POST { runIds?: number[] } — give every active ONLINE group that has no
 * class link yet its own Google Meet link (owner request, Dec 2026).
 *
 * For each group one weekly Google Calendar series is created (first class →
 * last class, programme lesson length) and its Meet link is saved as the
 * group's meetingUrl, which the parent portal and instructor panel already
 * show. Assigned instructors are invited; families are not (privacy).
 *
 * Safe to tap twice: groups that already have a link are never touched, a
 * global 30-second guard stops double taps, and if another request saved a
 * link first, the extra calendar series is cancelled. One failing group is
 * reported and does not stop the others.
 */
export async function POST(req: NextRequest) {
  const denied = await requireAdmin();
  if (denied) return denied;
  const b = await req.json().catch(() => ({}));
  const runIds: number[] | null = Array.isArray(b?.runIds)
    ? b.runIds.map(Number).filter((n: number) => Number.isInteger(n) && n > 0)
    : null;

  if (!(await allowRate('admin:meet-links', 1, 30_000))) {
    return NextResponse.json({ error: 'busy' }, { status: 429 });
  }

  const now = new Date();
  const runs = await prisma.courseRun.findMany({
    where: { format: 'online', active: true, endDate: { gte: now }, meetingUrl: null, ...(runIds ? { id: { in: runIds } } : {}) },
    include: {
      program: { select: { slug: true, nameAr: true, nameEn: true } },
      sessions: { where: { status: 'scheduled' }, orderBy: { date: 'asc' }, select: { date: true } },
      instructorAssignments: { include: { instructor: { select: { email: true, active: true } } } },
    },
    orderBy: { id: 'asc' },
    take: MAX_RUNS,
  });

  const created: { runId: number; meetUrl: string }[] = [];
  const failed: { runId: number; error: string }[] = [];
  let raced = 0;
  for (const run of runs) {
    try {
      const dates = run.sessions.length > 0
        ? run.sessions.map((s) => s.date)
        : weeklyDates(run.startDate, run.endDate, run.weekday, run.time);
      if (dates.length === 0) { failed.push({ runId: run.id, error: 'no_sessions' }); continue; }
      const emails = run.instructorAssignments
        .filter((a) => a.instructor.active !== false && a.instructor.email)
        .map((a) => a.instructor.email);
      const event = await createClassSeriesMeet({
        summary: `FunAdemy — ${run.program.nameAr} · ${WEEKDAYS_AR[run.weekday]} ${run.time}`,
        description: `حصة FunAdemy الأسبوعية أونلاين — ${run.program.nameAr} / ${run.program.nameEn}${run.titleAr ? ` — ${run.titleAr}` : ''}.\nرابط ثابت لكل حصص هذه الدفعة.`,
        firstStart: dates[0],
        lastStart: dates[dates.length - 1],
        durationMin: CATALOG[run.program.slug]?.lessonMin ?? 60,
        attendeeEmails: [...new Set(emails)],
        requestId: `funademy-run-${run.id}-${Date.now()}`,
      });
      if (!event.meetUrl) {
        await cancelCalendarEvent(event.eventId).catch(() => {});
        failed.push({ runId: run.id, error: 'no_meet_link' });
        continue;
      }
      // Only fill an empty link: never overwrite one saved meanwhile.
      const saved = await prisma.courseRun.updateMany({ where: { id: run.id, meetingUrl: null }, data: { meetingUrl: event.meetUrl } });
      if (saved.count === 0) {
        raced++;
        await cancelCalendarEvent(event.eventId).catch(() => {});
        continue;
      }
      created.push({ runId: run.id, meetUrl: event.meetUrl });
    } catch (e) {
      failed.push({ runId: run.id, error: (e instanceof Error ? e.message : String(e)).slice(0, 200) });
    }
  }

  const alreadyLinked = await prisma.courseRun.count({
    where: { format: 'online', active: true, endDate: { gte: now }, meetingUrl: { not: null }, ...(runIds ? { id: { in: runIds } } : {}) },
  });
  return NextResponse.json({ created: created.length, failed, skipped: raced, linked: alreadyLinked, runs: created });
}
