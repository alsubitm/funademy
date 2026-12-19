import { Prisma } from '@prisma/client';
import { prisma, withDbRetry } from '@/lib/db';
import { addAttendeeToEvent, createMeetEvent } from '@/lib/google-calendar';
import { CONSULT_DURATION_MIN, consultAvailability, nextOccurrence } from '@/lib/appointments';
import { CATALOG } from '@/lib/catalog';
import { classroomLocation, classroomMapUrl, isCityOnlyLocation } from '@/lib/classroom-location';
import { familyTrialClash, trialMinutes, trialSeatsLeftAt } from '@/lib/trial-capacity';
import { getSiteSettings } from '@/lib/site-settings';
import type { BookingSource, ConsentChoice, GoogleClick } from '@/lib/booking-source';

type TrialInput = {
  programId: number; slotId: number; parentName: string; phone: string; email: string | null;
  childFirstName: string; childBirthYear: number; familyId: number;
  studentId?: number;
  neighborhood?: string;
  trialStartsAt?: Date;
  /** Form snapshot for comparison only; never use it to choose the date. */
  expectedStart?: string;
  /** Which ad or website brought the family (site booking form only). */
  source?: BookingSource | null;
  /** Google Ads click id for the Google Ads import file (site booking form only). */
  googleClick?: GoogleClick | null;
  /** The visitor's cookie-notice answer when booking (site booking form only). */
  adConsent?: ConsentChoice | null;
};

/** Creates the durable trial request first. Calendar failure intentionally does
 * not undo it, matching the public route's manual-follow-up behaviour. */
export async function createTrialBooking(input: TrialInput) {
  // All callers must supply a server-authenticated family, never a body field.
  if (!input.familyId) throw new Error('unauthorized');
  // Owner panel switch: trial bookings paused (site form, chat assistant, everything).
  const settings = await getSiteSettings();
  if (!settings['switch.trialBookingOpen']) throw new Error('booking_closed');
  const familiesPerTime = Math.max(1, Number(settings['trial.familiesPerTime']) || 1);
  const family = await prisma.family.findUnique({ where: { id: input.familyId } });
  if (!family) throw new Error('unauthorized');
  input = { ...input, phone: family.phone, parentName: family.parentName };
  const created = await withDbRetry(
    () =>
      prisma.$transaction(async (tx) => {
        if (input.studentId !== undefined) {
          const child = await tx.student.findFirst({ where: { id: input.studentId, familyId: input.familyId, firstName: input.childFirstName, birthYear: input.childBirthYear } });
          if (!child) throw new Error('student_not_owned');
        }
        await tx.$queryRaw`SELECT id FROM ye_schedule_slots WHERE id = ${input.slotId} FOR UPDATE`;
        const slot = await tx.scheduleSlot.findUnique({ where: { id: input.slotId }, include: { program: true } });
        if (!slot || slot.programId !== input.programId || !slot.active) throw new Error('slot_not_found');
        if (slot.format === 'in_person' && isCityOnlyLocation(slot.location)) throw new Error('venue_unconfirmed');
        const age = new Date().getFullYear() - input.childBirthYear;
        if (age < slot.program.ageMin || age > slot.program.ageMax) throw new Error('program_not_eligible');
        const trialStartsAt = input.trialStartsAt ?? nextOccurrence(slot.weekday, slot.time);
        if (trialStartsAt.getTime() <= Date.now() ||
            (input.expectedStart !== undefined && input.expectedStart !== trialStartsAt.toISOString())) {
          throw new Error('slot_unavailable');
        }
        const minutes = trialMinutes(slot.program.slug);
        // Serialise every claim by this verified phone (any slot, any child).
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`trial-quota:${input.phone}`}))`;
        const duplicate = await tx.booking.findFirst({
          where: { programId: input.programId, slotId: input.slotId, phone: input.phone, childFirstName: input.childFirstName, childBirthYear: input.childBirthYear, trialStartsAt },
          select: { id: true },
        });
        if (duplicate) throw new Error('already_booked');
        const recent = await tx.booking.count({
          where: { phone: input.phone, createdAt: { gte: new Date(Date.now() - 86400_000) } },
        });
        if (recent >= 5) throw new Error('trial_limit');
        // Trial times are shared by ALL programmes (owner, 17 Dec 2026): one
        // lock for every trial claim, then (a) this family may not hold two
        // trials at the same time and (b) at most `trial.familiesPerTime`
        // families per time. Lock order (family quota → trial times) is the
        // same in every transaction, so these locks cannot deadlock.
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('trial-times'))`;
        if (await familyTrialClash(tx, input.phone, trialStartsAt, minutes)) throw new Error('time_conflict');
        if ((await trialSeatsLeftAt(tx, slot, minutes, trialStartsAt, familiesPerTime)) <= 0) throw new Error('slot_full');
        const reminderAt = new Date(trialStartsAt.getTime() - 24 * 60 * 60_000);
        const followUpAt = new Date(trialStartsAt.getTime() + 60 * 60_000);
        // Email is optional. Without one the family is reached by phone/WhatsApp
        // (contactChannel 'phone'): reminderAt/followUpAt still drive the admin
        // pipeline, but no email reminder/follow-up is queued.
        const email = input.email?.trim() || null;
        const booking = await tx.booking.create({
          data: {
            programId: input.programId, slotId: input.slotId, parentName: input.parentName, phone: input.phone, email,
            childFirstName: input.childFirstName, childBirthYear: input.childBirthYear, neighborhood: input.neighborhood || 'riyadh',
            contactChannel: email ? 'email' : 'phone', contactConsentAt: new Date(), trialStartsAt, reminderAt, followUpAt,
            adSource: input.source?.source ?? null, adCampaign: input.source?.campaign ?? null, adClickId: input.source?.clickId ?? null,
            googleClickId: input.googleClick?.id ?? null, googleClickIdType: input.googleClick?.type ?? null,
            adConsentChoice: input.adConsent ?? null,
            ...(email
              ? { communications: { create: [{ kind: 'reminder', dueAt: reminderAt }, { kind: 'follow_up', dueAt: followUpAt }] } }
              : {}),
          },
        });
        return { booking, slot };
      }),
    { operation: 'trial-booking-seat-reservation', kind: 'transaction' },
  );

  try {
    const { booking, slot } = created;
    // The academy's own calendar event is always kept (it carries the Meet
    // link for online trials and the staff schedule); the parent is invited
    // as a guest only when they gave an email.
    const guestEmail = booking.email;
    const existing = await prisma.appointment.findFirst({
      where: { kind: 'trial', programId: input.programId, startsAt: booking.trialStartsAt!, status: 'scheduled', calendarEventId: { not: null }, meetUrl: slot.format === 'online' ? { not: null } : null },
    });
    let meet: { eventId: string; meetUrl: string | null };
    if (existing?.calendarEventId) {
      meet = { eventId: existing.calendarEventId, meetUrl: existing.meetUrl };
      // Guest invitation failure must not hide an already-scheduled trial;
      // the original booking contract falls back to manual contact.
      if (guestEmail) await addAttendeeToEvent(existing.calendarEventId, guestEmail).catch(() => {});
    } else {
      meet = await createMeetEvent({
        // Programmes are named by their English e² names everywhere (owner decision, 6 Dec 2026).
        summary: `حصة تجريبية FunAdemy — ${slot.program.nameEn}`,
        description: slot.format === 'online' ? `حصة تجريبية عبر الإنترنت — ${slot.program.nameEn}` : `حصة تجريبية حضورية في الرياض\nالبرنامج: ${slot.program.nameAr} / ${slot.program.nameEn}\n${classroomLocation(slot.location, 'ar')}\nالبحث عن المقر في الخرائط: ${classroomMapUrl(slot.location)}`,
        inPerson: slot.format !== 'online',
        location: slot.format === 'online' ? undefined : slot.location,
        startsAt: booking.trialStartsAt!, durationMin: CATALOG[slot.program.slug]?.lessonMin ?? 45, attendeeEmail: guestEmail,
      });
    }
    const appointment = await prisma.appointment.create({
      data: {
        kind: 'trial', parentName: input.parentName, phone: input.phone, email: guestEmail, childFirstName: input.childFirstName,
        programId: input.programId, bookingId: booking.id, startsAt: booking.trialStartsAt!,
        durationMin: CATALOG[slot.program.slug]?.lessonMin ?? 45, meetUrl: meet.meetUrl, calendarEventId: meet.eventId,
      },
    });
    return { booking, appointment, calendarDegraded: false };
  } catch {
    return { booking: created.booking, appointment: null, calendarDegraded: true };
  }
}

type ConsultInput = { parentName: string; phone: string; email: string | null; notes: string | null; startsAt: Date };

/** Atomic consultation reservation with calendar compensation on failure. */
export async function createConsultation(input: ConsultInput) {
  const open = await consultAvailability();
  if (!open.some((s) => s.startsAt === input.startsAt.toISOString())) throw new Error('slot_unavailable');
  let appointment;
  try {
    appointment = await prisma.appointment.create({
      data: { kind: 'consult', parentName: input.parentName, phone: input.phone, email: input.email, notes: input.notes, startsAt: input.startsAt, durationMin: CONSULT_DURATION_MIN, consultKey: input.startsAt.toISOString() },
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') throw new Error('slot_unavailable');
    throw error;
  }
  try {
    const meet = await createMeetEvent({
      summary: `استشارة FunAdemy — ${input.parentName}`,
      description: `موعد استشارة عبر موقع FunAdemy\nالاسم: ${input.parentName}\nالجوال: ${input.phone}${input.notes ? `\nملاحظات: ${input.notes}` : ''}`,
      startsAt: input.startsAt, durationMin: CONSULT_DURATION_MIN, attendeeEmail: input.email,
    });
    return await prisma.appointment.update({ where: { id: appointment.id }, data: { meetUrl: meet.meetUrl, calendarEventId: meet.eventId } });
  } catch {
    await prisma.appointment.delete({ where: { id: appointment.id } }).catch(() => {});
    throw new Error('calendar_failed');
  }
}