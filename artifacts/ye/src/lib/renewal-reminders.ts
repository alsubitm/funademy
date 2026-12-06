import { prisma } from '@/lib/db';
import { canRenewBefore, effectiveMonthlySar, payWindowOpensAt } from '@/lib/billing';
import { riyadhDateKey } from '@/lib/riyadh-time';
import { renewalSmsConfigured, sendRenewalReminderViaAuthentica } from '@/lib/smsAuthentica';
import { getSiteSettings } from '@/lib/site-settings';

/**
 * Automatic renewal reminder SMS (owner decision, 6 Dec 2026): 7 days before,
 * 3 days before and on the due day (the Riyadh calendar day of paidThrough).
 * Runs from the maintenance pass every ~10 minutes.
 *
 * - Each stage is sent at most ONCE per enrollment per paid period: the key
 *   (enrollment, paidThrough, stage) is claimed atomically in ye_admin_alerts
 *   BEFORE sending, so several instances or overlapping passes never send it
 *   twice, and a failed send is not retried (no double charge; staff still
 *   have the WhatsApp button in «التجديدات»).
 * - A late pass sends only the CURRENT stage (no burst of old reminders).
 * - Only between 09:00 and 21:00 Riyadh time.
 * - Only active enrollments whose group still has a month to sell; paused
 *   children are followed up by staff instead.
 * - Off without the Authentica key and renewal template (see smsAuthentica.ts).
 */

export type ReminderStage = 'd7' | 'd3' | 'd0';
const DAY_MS = 24 * 60 * 60 * 1000;
export const REMINDER_SEND_HOURS = { from: 9, to: 21 } as const;

/** Riyadh calendar days from today to the due day (0 = due today, −1 = yesterday). */
export function daysUntilDue(paidThrough: Date, now: Date = new Date()): number {
  return Math.round((Date.parse(riyadhDateKey(paidThrough)) - Date.parse(riyadhDateKey(now))) / DAY_MS);
}

/** Which reminder is due now, if any. The 7-day one waits until the pay button is shown. */
export function reminderStage(paidThrough: Date, now: Date = new Date()): ReminderStage | null {
  const days = daysUntilDue(paidThrough, now);
  if (days >= 4 && days <= 7) return now >= payWindowOpensAt(paidThrough) ? 'd7' : null;
  if (days >= 1 && days <= 3) return 'd3';
  if (days >= -2 && days <= 0) return 'd0';
  return null;
}

export function withinSendingHours(now: Date = new Date()): boolean {
  const hour = (now.getUTCHours() + 3) % 24; // Riyadh is UTC+03:00 all year
  return hour >= REMINDER_SEND_HOURS.from && hour < REMINDER_SEND_HOURS.to;
}

export const reminderKey = (enrollmentId: number, paidThrough: Date, stage: ReminderStage) =>
  `renewal-sms:${enrollmentId}:${paidThrough.toISOString()}:${stage}`;

/** Atomic first-writer-wins claim; true only for the one caller that inserted the key. */
async function claimOnce(key: string, now: Date): Promise<boolean> {
  const rows = await prisma.$queryRaw<{ key: string }[]>`
    INSERT INTO ye_admin_alerts (key, sent_at)
    VALUES (${key}, ${now})
    ON CONFLICT (key) DO NOTHING
    RETURNING key
  `;
  return rows.length > 0;
}

export type ReminderRun = { sent: number; failed: number; skipped?: 'not_configured' | 'quiet_hours' };

export async function sendRenewalReminders(now: Date = new Date()): Promise<ReminderRun> {
  // Template number from the owner panel (defaults to AUTHENTICA_RENEWAL_TEMPLATE_ID).
  const templateId = (await getSiteSettings())['sms.renewalTemplateId'] || undefined;
  if (!renewalSmsConfigured(templateId)) return { sent: 0, failed: 0, skipped: 'not_configured' };
  if (!withinSendingHours(now)) return { sent: 0, failed: 0, skipped: 'quiet_hours' };

  const candidates = await prisma.enrollment.findMany({
    where: {
      status: 'active',
      paidThrough: { gte: new Date(now.getTime() - 3 * DAY_MS), lte: new Date(now.getTime() + 8 * DAY_MS) },
      courseRun: { endDate: { gt: now } },
    },
    select: {
      id: true, paidThrough: true, monthlyPriceSar: true, discountPct: true,
      courseRun: { select: { endDate: true } },
      student: { select: { family: { select: { phone: true } } } },
    },
    orderBy: { paidThrough: 'asc' },
    take: 300,
  });

  let sent = 0;
  let failed = 0;
  for (const e of candidates) {
    if (!e.paidThrough || !canRenewBefore(e.courseRun.endDate, e.paidThrough, now)) continue;
    const stage = reminderStage(e.paidThrough, now);
    if (!stage) continue;
    if (!(await claimOnce(reminderKey(e.id, e.paidThrough, stage), now))) continue;
    const amount = effectiveMonthlySar(e.monthlyPriceSar, e.discountPct);
    const result = await sendRenewalReminderViaAuthentica(e.student.family.phone, amount, stage, templateId);
    if (result.ok) sent++;
    else {
      failed++;
      console.error(`[renewal-reminders] SMS ${stage} for enrollment ${e.id} was not delivered${result.httpStatus ? ` (HTTP ${result.httpStatus})` : ''}`);
    }
  }
  if (sent || failed) console.log(`[renewal-reminders] sent=${sent} failed=${failed}`);
  return { sent, failed };
}
