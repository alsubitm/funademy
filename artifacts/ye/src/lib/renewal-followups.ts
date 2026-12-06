import { prisma } from '@/lib/db';
import {
  canRenewBefore, daysOverdue, effectiveMonthlySar, graceEndsAt, renewalPhase, seatReleaseAt, type RenewalPhase,
} from '@/lib/billing';
import { seatsReleased } from '@/lib/enrollment-seat';
import { runLabel } from '@/lib/run-label';
import { renewalWhatsAppUrl } from '@/lib/renewal-messages';
import { siteUrl } from '@/lib/site-url';

/**
 * Staff follow-up list for renewals: children due within 7 days, in their
 * grace days, or paused — each with a prefilled WhatsApp message. Groups that
 * have ended (or are paid to the end) are left out: there is nothing to renew.
 */
export const FOLLOW_UP_PHASES = ['due_soon', 'grace', 'paused'] as const;
export type FollowUpPhase = (typeof FOLLOW_UP_PHASES)[number];

export type FollowUpRow = {
  enrollmentId: number;
  status: string;
  phase: FollowUpPhase;
  studentId: number;
  childName: string;
  familyId: number;
  parentName: string;
  phone: string;
  runId: number;
  groupLabel: string;
  paidThrough: Date;
  daysOverdue: number;
  graceEndsAt: Date;
  seatReleaseAt: Date;
  seatReleased: boolean;
  amountSar: number;
  whatsappUrl: string | null;
};

const DAY_MS = 24 * 60 * 60 * 1000;

export async function renewalFollowUps(now: Date = new Date()): Promise<FollowUpRow[]> {
  const rows = await prisma.enrollment.findMany({
    where: {
      paidThrough: { not: null },
      courseRun: { endDate: { gt: now } },
      OR: [
        { status: 'paused' },
        { status: 'active', paidThrough: { lte: new Date(now.getTime() + 7 * DAY_MS) } },
      ],
    },
    include: {
      student: { include: { family: { select: { id: true, parentName: true, phone: true } } } },
      courseRun: { include: { program: { select: { nameEn: true } } } },
    },
    orderBy: [{ paidThrough: 'asc' }, { id: 'asc' }],
    take: 500,
  });
  const released = await seatsReleased(prisma, rows.filter((r) => r.status === 'paused').map((r) => r.id));
  const portalUrl = `${siteUrl()}/portal`;
  return rows.flatMap((e) => {
    const paidThrough = e.paidThrough!;
    const phase: RenewalPhase = renewalPhase(paidThrough, e.status, now);
    if (phase === 'paid' || phase === 'none') return [];
    // Active and paid to the group's end: nothing left to renew.
    if (e.status === 'active' && !canRenewBefore(e.courseRun.endDate, paidThrough, now)) return [];
    // Paused by staff while still paid (e.g. a family's request): not a renewal follow-up.
    if (e.status === 'paused' && paidThrough > now) return [];
    const groupLabel = runLabel(e.courseRun, 'ar');
    const amountSar = effectiveMonthlySar(e.monthlyPriceSar, e.discountPct);
    const seatReleased = released.has(e.id);
    return [{
      enrollmentId: e.id,
      status: e.status,
      phase,
      studentId: e.studentId,
      childName: e.student.firstName,
      familyId: e.student.family.id,
      parentName: e.student.family.parentName,
      phone: e.student.family.phone,
      runId: e.courseRunId,
      groupLabel,
      paidThrough,
      daysOverdue: daysOverdue(paidThrough, now),
      graceEndsAt: graceEndsAt(paidThrough),
      seatReleaseAt: seatReleaseAt(paidThrough),
      seatReleased,
      amountSar,
      whatsappUrl: renewalWhatsAppUrl(e.student.family.phone, {
        parentName: e.student.family.parentName,
        childName: e.student.firstName,
        groupLabel,
        amountSar,
        paidThrough,
        phase,
        seatReleased,
        portalUrl,
      }),
    }];
  });
}
