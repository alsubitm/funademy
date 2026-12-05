import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import { revalidatePrograms } from '@/lib/revalidate-programs';
import { isValidTime } from '@/lib/course-run-schedule';
import { requireAdmin } from '../../guard';

export const dynamic = 'force-dynamic';

/**
 * POST — create online free-trial times for many programmes at once.
 *
 * { mode?: 'groups' | 'all', weekdays: number[], times: string[], capacity?, retireInPerson? }
 *
 * - 'groups' (default): each programme gets a trial time exactly where its
 *   active online groups meet (same weekday + time), so instructors keep one
 *   schedule (owner decision, Dec 2026: trials Sun/Tue/Thu at 17:00 and 19:00).
 * - 'all': every programme at every chosen weekday + time.
 *
 * Idempotent for retries: an online trial time that already exists for the
 * same programme, weekday and time is kept (switched back on if it was off),
 * never duplicated. `retireInPerson` switches OFF every in-person trial time
 * (January 2027 is online only); they are kept, not deleted, so booking
 * history stays intact. One transaction: all or nothing.
 */
export async function POST(req: NextRequest) {
  const denied = await requireAdmin();
  if (denied) return denied;

  const b = await req.json().catch(() => null);
  const mode = b?.mode === undefined || b?.mode === 'groups' ? 'groups' : b?.mode === 'all' ? 'all' : null;
  const weekdays: number[] = Array.isArray(b?.weekdays) ? [...new Set<number>(b.weekdays.map(Number))] : [];
  const times: string[] = Array.isArray(b?.times) ? [...new Set<string>(b.times.map((t: unknown) => String(t).trim()))] : [];
  const capacity = Number(b?.capacity ?? 4);
  const retireInPerson = b?.retireInPerson === true;

  if (
    !mode ||
    weekdays.length < 1 || weekdays.length > 7 || weekdays.some((d) => !Number.isInteger(d) || d < 0 || d > 6) ||
    times.length < 1 || times.length > 8 || times.some((t) => !isValidTime(t)) ||
    !(Number.isInteger(capacity) && capacity >= 1 && capacity <= 100)
  ) {
    return NextResponse.json({ error: 'validation' }, { status: 400 });
  }

  let wanted: { programId: number; weekday: number; time: string }[];
  if (mode === 'groups') {
    const runs = await prisma.courseRun.findMany({
      where: { format: 'online', active: true, endDate: { gte: new Date() }, weekday: { in: weekdays }, time: { in: times } },
      select: { programId: true, weekday: true, time: true },
    });
    const seen = new Map(runs.map((r) => [`${r.programId}:${r.weekday}:${r.time}`, r]));
    wanted = [...seen.values()];
    // Nothing to match yet: the admin must create the groups first (or use 'all').
    if (wanted.length === 0) return NextResponse.json({ error: 'no_groups' }, { status: 409 });
  } else {
    const programs = await prisma.program.findMany({ select: { id: true } });
    wanted = programs.flatMap((p) => weekdays.flatMap((weekday) => times.map((time) => ({ programId: p.id, weekday, time }))));
  }
  wanted.sort((x, y) => x.weekday - y.weekday || x.time.localeCompare(y.time) || x.programId - y.programId);

  const result = await prisma.$transaction(async (tx) => {
    const existing = await tx.scheduleSlot.findMany({
      where: { format: 'online', programId: { in: [...new Set(wanted.map((w) => w.programId))] } },
      orderBy: { id: 'asc' },
    });
    const byKey = new Map<string, (typeof existing)[number]>();
    for (const s of existing) {
      const key = `${s.programId}:${s.weekday}:${s.time}`;
      // Prefer an active slot when duplicates already exist.
      if (!byKey.has(key) || (!byKey.get(key)!.active && s.active)) byKey.set(key, s);
    }
    let created = 0;
    let reactivated = 0;
    let skipped = 0;
    const slotIds: number[] = [];
    for (const w of wanted) {
      const found = byKey.get(`${w.programId}:${w.weekday}:${w.time}`);
      if (found) {
        if (!found.active) {
          await tx.scheduleSlot.update({ where: { id: found.id }, data: { active: true } });
          reactivated++;
        } else {
          skipped++;
        }
        slotIds.push(found.id);
        continue;
      }
      const slot = await tx.scheduleSlot.create({
        data: { programId: w.programId, weekday: w.weekday, time: w.time, format: 'online', capacity, seatsLeft: capacity, location: null },
      });
      created++;
      slotIds.push(slot.id);
    }
    const retiredInPerson = retireInPerson
      ? (await tx.scheduleSlot.updateMany({ where: { format: 'in_person', active: true }, data: { active: false } })).count
      : 0;
    return { created, reactivated, skipped, retiredInPerson, slotIds };
  });

  revalidatePrograms();
  return NextResponse.json({ mode, ...result }, { status: result.created > 0 ? 201 : 200 });
}
