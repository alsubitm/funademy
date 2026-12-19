import type { ScheduleSlot } from '@prisma/client';
import { nextOccurrence } from '@/lib/appointments';
import { withTrialSeats } from '@/lib/trial-capacity';
import { cache } from 'react';
import { prisma } from '@/lib/db';
import { safeQuery } from '@/lib/safe-query';

/**
 * Share the lookup between metadata and body, including failures.
 * Only a successful query may return null: let database errors propagate so
 * Next.js can retain a good ISR page instead of replacing it with a 404.
 */
export const getProgramDetail = cache((slug: string) =>
  prisma.program.findUnique({
    where: { slug },
    include: { slots: { where: { active: true }, orderBy: [{ weekday: 'asc' }, { time: 'asc' }] } },
  }),
);

export function getProgramSiblings() {
  return safeQuery(() => prisma.program.findMany({
    orderBy: { position: 'asc' },
    select: { id: true, slug: true, nameAr: true, nameEn: true, position: true },
  }), [], 'program:siblings');
}

export type ProgramSlot = Omit<ScheduleSlot, 'seatsLeft'> & { seatsLeft: number | null; nextStartsAt: Date };

export async function loadProgramSchedule(slots: ScheduleSlot[]): Promise<ProgramSlot[]> {
  // Keep the date and count on the same week even if the lookup spans kickoff.
  const now = new Date();
  const checked = await safeQuery(() => withTrialSeats(slots, now), null, 'program:trialSeats');
  const schedule = checked ?? slots.map(slot => ({ ...slot, seatsLeft: null }));
  return schedule.map(slot => ({
    ...slot,
    nextStartsAt: nextOccurrence(slot.weekday, slot.time, now),
  }));
}
