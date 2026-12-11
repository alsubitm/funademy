import { prisma } from '@/lib/db';
import {
  canRenewBefore, effectiveMonthlySar, graceEndsAt, renewalPhase, seatReleaseAt,
} from '@/lib/billing';
import { seatsReleased } from '@/lib/enrollment-seat';
import { compareRuns, runLabel, runTitle } from '@/lib/run-label';
import { isManualProvider, paymentMethodLabel } from '@/lib/payment-methods';
import { renewalWhatsAppUrl } from '@/lib/renewal-messages';
import { whatsappPhone } from '@/lib/whatsapp';
import { siteUrl } from '@/lib/site-url';

/**
 * Admin family profile: one phone-friendly page per family (search by phone or
 * name) with children, enrollments, payments, kits and trial bookings, so staff
 * answer a parent's message without opening five tabs.
 */

const toAsciiDigits = (s: string) => s
  .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
  .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0));

/** Local part of a phone number for "contains" matching: 0551234567 / +966551234567 → 551234567. */
export function phoneNeedle(raw: string): string | null {
  const digits = toAsciiDigits(raw).replace(/\D/g, '');
  if (digits.length < 4) return null;
  return digits.replace(/^(?:00966|966|0)/, '') || null;
}

export async function searchFamilies(q: string) {
  const query = q.trim().slice(0, 60);
  if (query.length < 2) return [];
  // Only digits (any script), spaces, + - ( ) → phone search; anything else is a name.
  const needle = /^[+\d\s\-()٠-٩۰-۹]+$/.test(query) ? phoneNeedle(query) : null;
  const families = await prisma.family.findMany({
    where: needle
      ? { phone: { contains: needle } }
      : {
          OR: [
            { parentName: { contains: query, mode: 'insensitive' } },
            { students: { some: { firstName: { contains: query, mode: 'insensitive' } } } },
          ],
        },
    include: {
      students: {
        select: { id: true, firstName: true, enrollments: { where: { status: { not: 'cancelled' } }, select: { status: true } } },
        orderBy: { id: 'asc' },
      },
    },
    orderBy: { id: 'desc' },
    take: 20,
  });
  return families.map((f) => ({
    id: f.id,
    parentName: f.parentName,
    phone: f.phone,
    blocked: f.blockedAt !== null,
    children: f.students.map((s) => s.firstName),
    activeEnrollments: f.students.reduce((n, s) => n + s.enrollments.filter((e) => e.status === 'active').length, 0),
    pausedEnrollments: f.students.reduce((n, s) => n + s.enrollments.filter((e) => e.status === 'paused').length, 0),
  }));
}

export async function familyProfile(familyId: number, now: Date = new Date()) {
  const family = await prisma.family.findUnique({
    where: { id: familyId },
    include: {
      students: {
        orderBy: { id: 'asc' },
        include: {
          enrollments: {
            orderBy: { createdAt: 'asc' },
            include: { courseRun: { include: { program: { select: { id: true, nameEn: true, nameAr: true } } } } },
          },
        },
      },
    },
  });
  if (!family) return null;

  const enrollments = family.students.flatMap((s) => s.enrollments);
  const enrollmentIds = enrollments.map((e) => e.id);
  const programIds = [...new Set(enrollments.map((e) => e.courseRun.programId))];
  const needle = phoneNeedle(family.phone);
  const [payments, kits, trials, groups, released, pendingOnline] = await Promise.all([
    prisma.payment.findMany({ where: { familyId }, include: { items: true }, orderBy: { createdAt: 'desc' }, take: 50 }),
    prisma.kitShipment.findMany({ where: { familyId }, orderBy: { createdAt: 'desc' }, take: 30 }),
    needle
      ? prisma.booking.findMany({
          where: { phone: { contains: needle } },
          include: { program: { select: { nameEn: true } } },
          orderBy: { createdAt: 'desc' },
          take: 20,
        })
      : Promise.resolve([]),
    programIds.length
      ? prisma.courseRun.findMany({
          where: { programId: { in: programIds }, active: true, endDate: { gt: now } },
          include: { program: { select: { nameEn: true } } },
        })
      : Promise.resolve([]),
    seatsReleased(prisma, enrollmentIds),
    enrollmentIds.length
      ? prisma.paymentItem.findMany({
          where: { enrollmentId: { in: enrollmentIds }, payment: { kind: 'renewal', status: 'initiated' } },
          select: { enrollmentId: true },
        })
      : Promise.resolve([]),
  ]);
  const pendingIds = new Set(pendingOnline.map((p) => p.enrollmentId));
  const kitByEnrollment = new Map<number, (typeof kits)[number]>();
  for (const k of kits) {
    if (k.enrollmentId != null && k.status !== 'cancelled' && !kitByEnrollment.has(k.enrollmentId)) kitByEnrollment.set(k.enrollmentId, k);
  }
  const portalUrl = `${siteUrl()}/portal`;
  const sortedGroups = [...groups].sort(compareRuns);

  return {
    family: {
      id: family.id,
      parentName: family.parentName,
      phone: family.phone,
      email: family.email,
      blockedAt: family.blockedAt,
      createdAt: family.createdAt,
      whatsappUrl: whatsappPhone(family.phone) ? `https://wa.me/${whatsappPhone(family.phone)}` : null,
    },
    children: family.students.map((s) => ({
      id: s.id,
      firstName: s.firstName,
      birthYear: s.birthYear,
      enrollments: s.enrollments.map((e) => {
        const phase = e.status === 'active' || e.status === 'paused' ? renewalPhase(e.paidThrough, e.status, now) : null;
        const amountSar = effectiveMonthlySar(e.monthlyPriceSar, e.discountPct);
        const groupLabel = runLabel(e.courseRun, 'ar');
        const kit = kitByEnrollment.get(e.id);
        const renewable = (e.status === 'active' || e.status === 'paused') && canRenewBefore(e.courseRun.endDate, e.paidThrough, now);
        return {
          id: e.id,
          status: e.status,
          phase,
          runId: e.courseRunId,
          groupLabel,
          groupTitle: runTitle(e.courseRun, 'ar'),
          startDate: e.courseRun.startDate,
          endDate: e.courseRun.endDate,
          paidThrough: e.paidThrough,
          graceEndsAt: e.paidThrough ? graceEndsAt(e.paidThrough) : null,
          seatReleaseAt: e.paidThrough ? seatReleaseAt(e.paidThrough) : null,
          seatReleased: released.has(e.id),
          monthlyPriceSar: e.monthlyPriceSar,
          discountPct: e.discountPct,
          amountSar,
          renewable,
          onlinePaymentPending: pendingIds.has(e.id),
          kit: kit ? { status: kit.status, trackingNumber: kit.trackingNumber } : null,
          moveTargets: sortedGroups
            .filter((g) => g.programId === e.courseRun.programId && g.id !== e.courseRunId)
            .map((g) => ({ id: g.id, label: runLabel(g, 'ar', { withTitle: true }), seatsLeft: g.seatsLeft })),
          // Renewal reminder for due soon / grace / paused-unpaid (not a pause by staff while paid).
          whatsappUrl: phase && phase !== 'paid' && phase !== 'none' && e.paidThrough
            && !(e.status === 'paused' && e.paidThrough > now) && renewable
            ? renewalWhatsAppUrl(family.phone, {
                parentName: family.parentName, childName: s.firstName, groupLabel, amountSar,
                paidThrough: e.paidThrough, phase, seatReleased: released.has(e.id), portalUrl,
              })
            : null,
        };
      }),
    })),
    payments: payments.map((p) => {
      const kitSar = p.items.reduce((n, i) => n + i.kitFeeSar, 0);
      return {
        id: p.id,
        kind: p.kind,
        provider: p.provider,
        method: paymentMethodLabel(p.provider),
        manual: isManualProvider(p.provider),
        reference: p.reference,
        status: p.status,
        simulated: p.simulated,
        totalSar: p.totalSar,
        kitSar,
        classSar: p.totalSar - kitSar,
        discountSar: p.discountSar,
        createdAt: p.createdAt,
        enrollmentIssue: p.enrollmentIssue,
        items: p.items.map((i) => ({
          studentName: i.studentName, programEn: i.programEn, periodStart: i.periodStart, periodEnd: i.periodEnd,
          totalSar: i.totalSar, kitFeeSar: i.kitFeeSar,
        })),
      };
    }),
    kits: kits.map((k) => ({
      id: k.id, studentName: k.studentName, programEn: k.programEn, status: k.status,
      trackingNumber: k.trackingNumber, city: k.city, createdAt: k.createdAt, shippedAt: k.shippedAt, deliveredAt: k.deliveredAt,
    })),
    trials: trials.map((b) => ({
      id: b.id, childFirstName: b.childFirstName, programEn: b.program.nameEn, trialStartsAt: b.trialStartsAt,
      trialAttendance: b.trialAttendance, status: b.status, createdAt: b.createdAt,
    })),
  };
}

export type FamilyProfile = NonNullable<Awaited<ReturnType<typeof familyProfile>>>;
