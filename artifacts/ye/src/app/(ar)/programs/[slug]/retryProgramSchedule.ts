'use server';

import { getProgramDetail, loadProgramSchedule } from '@/lib/program-detail-data';

export async function retryProgramSchedule(slug: string) {
  if (typeof slug !== 'string' || !slug) return null;
  // React's lookup cache is request-scoped. This action reads active slots
  // again rather than trusting times or capacity from the ISR page.
  const program = await getProgramDetail(slug);
  if (!program) return null;
  const slots = await loadProgramSchedule(program.slots);
  return slots.some(slot => slot.seatsLeft === null) ? null : slots;
}
