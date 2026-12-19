import type { ScheduleSlot } from '@prisma/client';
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

export async function loadProgramSchedule(slots: ScheduleSlot[]) {
  const checked = await safeQuery(() => withTrialSeats(slots), null, 'program:trialSeats');
  return checked ?? slots.map(slot => ({ ...slot, seatsLeft: null }));
}
