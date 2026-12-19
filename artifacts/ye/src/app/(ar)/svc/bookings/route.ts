import { NextRequest, NextResponse } from 'next/server';
import { allowRate, clientIp } from '@/lib/rate-limit';
import { createTrialBooking } from '@/lib/chat-booking';
import { formatRiyadh } from '@/lib/appointments';
import { getFamilyId } from '@/lib/family-auth';
import { formatTrialWhen } from '@/lib/trial-when';
import { requestContext, scheduleTikTokEvent } from '@/lib/tiktok-events';
import { consentChoice, parseBookingSource, parseGoogleClick } from '@/lib/booking-source';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  const familyId = await getFamilyId();
  if (!familyId) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'invalid_json' }, { status: 400 });
  }
  const b = body as Record<string, unknown>;
  if (!b || typeof b !== 'object' || Array.isArray(b)) {
    return NextResponse.json({ error: 'validation' }, { status: 400 });
  }

  const programId = Number(b.programId);
  const slotId = Number(b.slotId);
  const parentName = String(b.parentName ?? '').trim();
  const phone = String(b.phone ?? '').trim();
  const childFirstName = String(b.childFirstName ?? '').trim();
  const childBirthYear = Number(b.childBirthYear);
  const neighborhood = String(b.neighborhood ?? '').trim();
  // Email is optional (owner decision). Without one the booking is contacted
  // by phone/WhatsApp: createTrialBooking stores contactChannel 'phone' and
  // schedules no email reminder/follow-up and no calendar invitation. The
  // channel is derived server-side; a client-sent contactChannel is ignored.
  const email = String(b.email ?? '').trim() || null;
  const contactConsent = b.contactConsent === true;
  // Which ad or website brought the family; an invalid value is simply dropped.
  const source = parseBookingSource(b.attribution);
  // Google Ads click id (gclid/gbraid/wbraid) for the Google Ads import file, and
  // the visitor's cookie-notice answer (fa_consent cookie mirrors it).
  const googleClick = parseGoogleClick(b.googleClick);
  const adConsent = consentChoice(req.cookies.get('fa_consent')?.value);
  if (email && (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))) {
    return NextResponse.json({ error: 'validation' }, { status: 400 });
  }
  // Throttle: each accepted booking may create a real Google Calendar event.
  if (!(await allowRate(`book:ip:${clientIp(req)}`, 5, 10 * 60_000))) {
    return NextResponse.json({ error: 'rate_limited' }, { status: 429 });
  }

  const currentYear = new Date().getFullYear();
  if (
    !programId ||
    !slotId ||
    (b.nextStartsAt !== undefined && typeof b.nextStartsAt !== 'string') ||
    !parentName ||
    !childFirstName ||
    !/^(\+?966|0)?5\d{8}$/.test(phone.replace(/[\s-]/g, '')) ||
    !(childBirthYear >= currentYear - 19 && childBirthYear <= currentYear - 3) ||
    !contactConsent
  ) {
    return NextResponse.json({ error: 'validation' }, { status: 400 });
  }

  let outcome;
  try {
    outcome = await createTrialBooking({
      familyId,
      programId,
      slotId,
      expectedStart: b.nextStartsAt,
      parentName,
      phone,
      email,
      childFirstName,
      childBirthYear,
      neighborhood,
      source,
      googleClick,
      adConsent,
    });
  } catch (e) {
    const code = e instanceof Error ? e.message : 'booking_failed';
    if (code === 'unauthorized') return NextResponse.json({ error: code }, { status: 401 });
    if (code === 'trial_limit') return NextResponse.json({ error: code }, { status: 429 });
    if (code === 'slot_not_found') return NextResponse.json({ error: code }, { status: 404 });
    if (['slot_full', 'slot_unavailable', 'already_booked', 'time_conflict', 'program_not_eligible', 'venue_unconfirmed', 'booking_closed'].includes(code)) {
      return NextResponse.json({ error: code }, { status: 409 });
    }
    console.error('[booking] trial booking failed', e);
    return NextResponse.json({ error: 'temporarily_unavailable' }, { status: 503 });
  }
  const appointment = outcome.appointment
    ? {
        startsAt: outcome.appointment.startsAt.toISOString(),
        meetUrl: outcome.appointment.meetUrl,
        whenAr: formatRiyadh(outcome.appointment.startsAt, 'ar'),
        whenEn: formatRiyadh(outcome.appointment.startsAt, 'en'),
      }
    : null;
  // The concrete trial date is known even when the calendar step degraded.
  const startsAt = outcome.booking.trialStartsAt;
  const trial = startsAt
    ? {
        startsAt: startsAt.toISOString(),
        whenAr: formatTrialWhen(startsAt, 'ar'),
        whenEn: formatTrialWhen(startsAt, 'en'),
        contactChannel: outcome.booking.contactChannel,
      }
    : null;
  // Server-side copy of the browser's "lead" (same event id, consent-gated, hashed contact).
  scheduleTikTokEvent({ kind: 'lead', id: outcome.booking.id, familyId, phone, email }, requestContext(req));
  return NextResponse.json({ id: outcome.booking.id, appointment, trial }, { status: 201 });
}
