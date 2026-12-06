/**
 * Text of the trial reminder notice (sent as a Google Calendar notice to
 * email bookings). The class time is written in Arabic, in Riyadh time —
 * never as a raw UTC timestamp. Pure: no database or network access.
 */
import { formatTrialWhen } from './trial-when';
import { ONLINE_PLACE } from './class-place';

export function trialReminderSummary(childName: string): string {
  return `تذكير بحصة ${childName} التجريبية — FunAdemy`;
}

export function trialReminderDescription(input: {
  startsAt: Date | null;
  programName?: string | null;
  meetUrl?: string | null;
}): string {
  const when = input.startsAt ? `${formatTrialWhen(input.startsAt, 'ar')} (بتوقيت الرياض)` : 'سنؤكد الموعد معكم قريباً';
  const link = input.meetUrl?.trim();
  return [
    `موعد الحصة: ${when}`,
    input.programName?.trim() ? `البرنامج: ${input.programName.trim()}` : '',
    link
      ? `الحصة ${ONLINE_PLACE.ar} — رابط الدخول: ${link}`
      : `الحصة ${ONLINE_PLACE.ar} — سنرسل لكم رابط الدخول قبل الموعد.`,
  ].filter(Boolean).join('\n');
}
