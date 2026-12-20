import type { ScheduleSlot } from '@prisma/client';
import { nextOccurrence } from '@/lib/appointments';
import { withTrialSeats } from '@/lib/trial-capacity';
import { formatTrialDate, formatTrialTime } from '@/lib/trial-when';

export async function bookingSlots(slots: ScheduleSlot[], lang: 'ar' | 'en') {
  // A lookup can finish after kickoff. Keep the counted week for the form.
  const now = new Date();
  const counted = await withTrialSeats(slots, now);
  return counted.map(slot => {
    const at = nextOccurrence(slot.weekday, slot.time, now);
    return {
      ...slot,
      nextStartsAt: at.toISOString(),
      dateLabel: formatTrialDate(at, lang),
      timeLabel: formatTrialTime(at, lang),
    };
  });
}
