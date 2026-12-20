/**
 * Integration + unit tests for the appointment system:
 *  - consult double-booking: two concurrent requests for the same slot →
 *    exactly one succeeds, the other gets 409 (consultKey unique claim)
 *  - claim is released when Google Calendar creation fails
 *  - nextOccurrence / consultAvailability timing math (Riyadh UTC+3)
 *  - trial bookings reuse one calendar event per program+startsAt instead of
 *    creating a parallel meeting (Google layer mocked)
 *  - email is optional for trials: phone-only bookings get contactChannel
 *    'phone', no guest invitation and no email reminder/follow-up
 *  - online trial slots need no venue; in-person ones need a confirmed venue
 *
 * Runs against the isolated ye_test database (see global-setup / setup-env),
 * calling the Next.js route handlers directly.
 */
import { describe, it, expect, beforeAll, beforeEach, afterAll, vi } from 'vitest';

const auth = vi.hoisted(() => ({ familyId: 0 }));
vi.mock('@/lib/family-auth', () => ({ getFamilyId: async () => auth.familyId }));

// ——— mock the Google Calendar layer: no real connector calls in tests ———
vi.mock('@/lib/google-calendar', () => ({
  createMeetEvent: vi.fn(),
  addAttendeeToEvent: vi.fn(),
  sendCalendarNotice: vi.fn(),
}));

import { NextRequest } from 'next/server';
import { prisma } from '@/lib/db';
import { createMeetEvent, addAttendeeToEvent, sendCalendarNotice } from '@/lib/google-calendar';
import {
  nextOccurrence,
  consultAvailability,
  riyadhDateTime,
  RIYADH_OFFSET_MS,
} from '@/lib/appointments';
import { POST as appointmentsPOST } from '@/app/(ar)/svc/appointments/route';
import { POST as bookingsPOST } from '@/app/(ar)/svc/bookings/route';
import { createTrialBooking } from '@/lib/chat-booking';
import { withTrialSeats } from '@/lib/trial-capacity';
import { resetTrialCalendar, setFamiliesPerTrialTime } from './trial-test-helpers';
import { processDueTrialCommunications } from '@/lib/trial-communications';

const mockCreate = vi.mocked(createMeetEvent);
const mockAddAttendee = vi.mocked(addAttendeeToEvent);

const RUN = `appt-${Date.now()}-${Math.floor(Math.random() * 1e6)}`;

let ipCounter = 0;
function jsonReq(url: string, body: unknown) {
  // Fresh IP per request so the in-memory rate limiter never interferes.
  ipCounter += 1;
  return new NextRequest(`http://test.local${url}`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-forwarded-for': `10.9.${Math.floor(ipCounter / 250)}.${(ipCounter % 250) + 1}`,
    },
    body: JSON.stringify(body),
  });
}

function freshPhone(): string {
  return `+9665${Math.floor(10000000 + Math.random() * 89999999)}`;
}

// Clear the durable rate-limit table so previous test runs cannot cause 429s.
beforeAll(async () => {
  await prisma.rateLimitHit.deleteMany({});
  await prisma.rateLimitWindow.deleteMany({});
});

let verifiedPhone = '';
const families: number[] = [];
afterAll(async () => {
  await prisma.family.deleteMany({ where: { id: { in: families } } });
});
/** Book the next request as a different verified family. */
async function switchFamily() {
  const family = await prisma.family.create({ data: { phone: freshPhone(), parentName: 'Verified parent' } });
  auth.familyId = family.id;
  verifiedPhone = family.phone;
  families.push(family.id);
}
beforeEach(async () => {
  await resetTrialCalendar();
  await switchFamily();
  mockCreate.mockReset();
  mockAddAttendee.mockReset();
  mockCreate.mockImplementation(async (opts) => ({
    eventId: `evt-${Math.random().toString(36).slice(2, 10)}`,
    // Match the real adapter: classroom events never carry a video link.
    meetUrl: opts.inPerson ? null : 'https://meet.google.com/test-mock',
    htmlLink: null,
  }));
  mockAddAttendee.mockResolvedValue(undefined as never);
});

// ——— timing math (pure) ———

describe('nextOccurrence', () => {
  // Sunday 2026-08-09 10:00 UTC = 13:00 Riyadh.
  const from = new Date('2026-08-09T10:00:00Z');

  it('returns the same day when the slot time is still ahead (Riyadh)', () => {
    const d = nextOccurrence(0, '17:00', from); // Sunday 17:00 Riyadh
    expect(d.toISOString()).toBe('2026-08-09T14:00:00.000Z');
    expect(new Date(d.getTime() + RIYADH_OFFSET_MS).getUTCDay()).toBe(0);
  });

  it('rolls to next week when the slot time already passed today', () => {
    const d = nextOccurrence(0, '10:00', from); // 10:00 Riyadh = 07:00 UTC, past
    expect(d.toISOString()).toBe('2026-08-16T07:00:00.000Z');
  });

  it('is strictly in the future — an occurrence exactly at `from` rolls a week', () => {
    const at = new Date('2026-08-09T14:00:00Z'); // exactly Sunday 17:00 Riyadh
    const d = nextOccurrence(0, '17:00', at);
    expect(d.toISOString()).toBe('2026-08-16T14:00:00.000Z');
  });

  it('finds a mid-week weekday correctly', () => {
    const d = nextOccurrence(3, '16:30', from); // Wednesday
    expect(d.toISOString()).toBe('2026-08-12T13:30:00.000Z');
    const local = new Date(d.getTime() + RIYADH_OFFSET_MS);
    expect(local.getUTCDay()).toBe(3);
    expect(local.getUTCHours()).toBe(16);
    expect(local.getUTCMinutes()).toBe(30);
  });
});

describe('consultAvailability', () => {
  // Far-future `now` so unrelated rows created by other suites can't collide.
  // 2030-01-01 is a Tuesday; 09:00 UTC = 12:00 Riyadh.
  const now = new Date('2030-01-01T09:00:00Z');

  it('offers only Sunday–Thursday 16:00–19:30 Riyadh slots with ≥3h lead', async () => {
    const slots = await consultAvailability(now);
    expect(slots.length).toBeGreaterThan(0);
    for (const s of slots) {
      const utc = new Date(s.startsAt);
      const local = new Date(utc.getTime() + RIYADH_OFFSET_MS);
      expect([0, 1, 2, 3, 4]).toContain(local.getUTCDay()); // Sun–Thu
      expect(local.getUTCHours()).toBeGreaterThanOrEqual(16);
      expect(local.getUTCHours()).toBeLessThan(20);
      expect([0, 30]).toContain(local.getUTCMinutes());
      expect(utc.getTime() - now.getTime()).toBeGreaterThanOrEqual(3 * 60 * 60 * 1000);
    }
    // Same-day (Tuesday) 16:00 Riyadh = 13:00 UTC is 4h ahead → must be offered.
    expect(slots.some((s) => s.startsAt === '2030-01-01T13:00:00.000Z')).toBe(true);
    // Friday/Saturday must never appear.
    expect(
      slots.some((s) => {
        const day = new Date(new Date(s.startsAt).getTime() + RIYADH_OFFSET_MS).getUTCDay();
        return day === 5 || day === 6;
      }),
    ).toBe(false);
  });

  it('excludes slots already booked as scheduled consults', async () => {
    const target = riyadhDateTime(2030, 0, 2, 17, 0); // Wednesday 17:00 Riyadh
    const before = await consultAvailability(now);
    expect(before.some((s) => s.startsAt === target.toISOString())).toBe(true);

    const appt = await prisma.appointment.create({
      data: {
        kind: 'consult',
        parentName: `Test ${RUN}`,
        phone: freshPhone(),
        startsAt: target,
        consultKey: target.toISOString(),
      },
    });
    try {
      const after = await consultAvailability(now);
      expect(after.some((s) => s.startsAt === target.toISOString())).toBe(false);
      // Cancelled consults free the slot again.
      await prisma.appointment.update({
        where: { id: appt.id },
        data: { status: 'cancelled', consultKey: null },
      });
      const freed = await consultAvailability(now);
      expect(freed.some((s) => s.startsAt === target.toISOString())).toBe(true);
    } finally {
      await prisma.appointment.delete({ where: { id: appt.id } }).catch(() => {});
    }
  });
});

// ——— consult booking route: double-booking guard ———

describe('POST /svc/appointments', () => {
  async function openSlot(): Promise<string> {
    const slots = await consultAvailability();
    expect(slots.length).toBeGreaterThan(0);
    return slots[slots.length - 1].startsAt; // least likely to conflict
  }

  const validBody = (startsAt: string) => ({
    parentName: `Parent ${RUN}`,
    phone: freshPhone(),
    startsAt,
  });

  it('books an open slot and stores the calendar event', async () => {
    const startsAt = await openSlot();
    const res = await appointmentsPOST(jsonReq('/svc/appointments', validBody(startsAt)));
    expect(res.status).toBe(201);
    const json = await res.json();
    expect(json.startsAt).toBe(startsAt);
    expect(json.meetUrl).toBe('https://meet.google.com/test-mock');
    const row = await prisma.appointment.findUnique({ where: { consultKey: startsAt } });
    expect(row?.calendarEventId).toBeTruthy();
  });

  it('two concurrent requests for the same slot → one 201, one 409, one row', async () => {
    const startsAt = await openSlot();
    const [r1, r2] = await Promise.all([
      appointmentsPOST(jsonReq('/svc/appointments', validBody(startsAt))),
      appointmentsPOST(jsonReq('/svc/appointments', validBody(startsAt))),
    ]);
    expect([r1.status, r2.status].sort()).toEqual([201, 409]);
    const loser = r1.status === 409 ? r1 : r2;
    expect((await loser.json()).error).toBe('slot_unavailable');
    const rows = await prisma.appointment.count({
      where: { kind: 'consult', consultKey: startsAt },
    });
    expect(rows).toBe(1);
    // Only the winner reached Google.
    expect(mockCreate).toHaveBeenCalledTimes(1);
  });

  it('rejects a slot outside the published availability', async () => {
    // Friday is never offered.
    const friday = nextOccurrence(5, '17:00');
    const res = await appointmentsPOST(jsonReq('/svc/appointments', validBody(friday.toISOString())));
    expect(res.status).toBe(409);
  });

  it('releases the slot claim when calendar creation fails', async () => {
    const startsAt = await openSlot();
    mockCreate.mockRejectedValueOnce(new Error('google down'));
    const res = await appointmentsPOST(jsonReq('/svc/appointments', validBody(startsAt)));
    expect(res.status).toBe(502);
    expect(await prisma.appointment.findUnique({ where: { consultKey: startsAt } })).toBeNull();
    // The slot is bookable again afterwards.
    const retry = await appointmentsPOST(jsonReq('/svc/appointments', validBody(startsAt)));
    expect(retry.status).toBe(201);
  });
});

// ——— trial booking: one class occurrence = one meeting ———

describe('POST /svc/bookings — trial meeting reuse', () => {
  async function createProgramWithSlot(
    slotData: { format: 'online' | 'in_person'; location: string | null } = { format: 'in_person', location: 'Synthetic Test Centre' },
  ) {
    const program = await prisma.program.create({
      data: {
        slug: `prog-${RUN}-${Math.random().toString(36).slice(2, 8)}`,
        kitCode: 'KIT-01',
        nameEn: `Prog ${RUN}`,
        nameAr: `برنامج ${RUN}`,
        ageMin: 4,
        ageMax: 14,
        format: 'in_person',
        color: '#1c54cb',
        level: 1,
        taglineEn: 't',
        taglineAr: 'ت',
        descEn: 'd',
        descAr: 'د',
        buildsEn: [],
        buildsAr: [],
        termsEn: [],
        termsAr: [],
      },
    });
    const slot = await prisma.scheduleSlot.create({
      data: { programId: program.id, weekday: 0, time: '17:00', ...slotData, capacity: 12, seatsLeft: 12 },
    });
    return { program, slot };
  }

  const bookingBody = (programId: number, slotId: number, email?: string) => ({
    programId,
    slotId,
    parentName: `Parent ${RUN}`,
    phone: verifiedPhone,
    childFirstName: `Test-${Math.random()}`,
    childBirthYear: new Date().getFullYear() - 8,
    neighborhood: 'Test',
    contactConsent: true,
    contactChannel: 'email',
    email: email ?? 'trial-reminders@example.com',
  });

  it.each([null, '', '   ', 'Riyadh', 'الرياض', '  rIyAdH  '])(
    'blocks unconfirmed venues without reserving seats or sending invitations: %j',
    async (location) => {
      const { program, slot } = await createProgramWithSlot();
      await prisma.scheduleSlot.update({ where: { id: slot.id }, data: { location } });

      await expect(createTrialBooking({
        ...bookingBody(program.id, slot.id), familyId: auth.familyId,
      })).rejects.toThrow('venue_unconfirmed');
      expect(mockCreate).not.toHaveBeenCalled();
      expect((await prisma.scheduleSlot.findUniqueOrThrow({ where: { id: slot.id } })).seatsLeft).toBe(12);
      expect(await prisma.booking.count({ where: { slotId: slot.id } })).toBe(0);
    },
  );

  it.each(['Al Yasmin partner school', 'مركز العلوم & الفنون #2? جناح + A / B'])(
    'preserves the configured venue and safely encodes its map query: %s',
    async (location) => {
      const { program, slot } = await createProgramWithSlot();
      await prisma.scheduleSlot.update({ where: { id: slot.id }, data: { location } });

      const result = await createTrialBooking({
        ...bookingBody(program.id, slot.id), familyId: auth.familyId,
      });

      expect(result.calendarDegraded).toBe(false);
      expect(mockCreate).toHaveBeenCalledTimes(1);
      const query = `${location}, Riyadh, Saudi Arabia`;
      const mapUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;
      expect(mockCreate).toHaveBeenCalledWith(expect.objectContaining({
        inPerson: true,
        location,
        description: [
          'حصة تجريبية حضورية في الرياض',
          `البرنامج: ${program.nameAr} / ${program.nameEn}`,
          location,
          `البحث عن المقر في الخرائط: ${mapUrl}`,
        ].join('\n'),
      }));
      const description = mockCreate.mock.calls[0][0].description!;
      expect(description).not.toContain('خريطة المدينة');
      expect(description).not.toContain('تواصل معنا لتأكيد المقر الدقيق');
      const actualUrl = new URL(description.match(/https:\/\/\S+$/)![0]);
      expect([...actualUrl.searchParams.entries()]).toEqual([['api', '1'], ['query', query]]);
      expect(actualUrl.hash).toBe('');
    },
  );

  it('rejects anonymous and stale sessions without reserving seats or creating events', async () => {
    const { program, slot } = await createProgramWithSlot();
    auth.familyId = 0;
    expect((await bookingsPOST(jsonReq('/svc/bookings', bookingBody(program.id, slot.id)))).status).toBe(401);
    auth.familyId = 2147483647;
    expect((await bookingsPOST(jsonReq('/svc/bookings', bookingBody(program.id, slot.id)))).status).toBe(401);
    expect(await prisma.booking.count({ where: { slotId: slot.id } })).toBe(0);
    // Capacity 12, but one family per trial time by default.
    expect((await withTrialSeats([slot]))[0].seatsLeft).toBe(1);
    expect(mockCreate).not.toHaveBeenCalled();
  });

  it('binds public bookings to the verified phone, ignoring invented contact identity', async () => {
    const { program, slot } = await createProgramWithSlot();
    const res = await bookingsPOST(jsonReq('/svc/bookings', {
      ...bookingBody(program.id, slot.id), phone: '+966511111111', familyId: 2147483647,
    }));
    expect(res.status).toBe(201);
    const booking = await prisma.booking.findUniqueOrThrow({ where: { id: (await res.json()).id } });
    expect(booking.phone).toBe(verifiedPhone);
    expect(booking.parentName).toBe('Verified parent');
  });

  it('stores the Google click id and the cookie choice with the booking, whatever the choice', async () => {
    const { program, slot } = await createProgramWithSlot();
    await setFamiliesPerTrialTime(4); // four different families at the same time
    // No cookie consent: the Google click id is still kept server-side; the
    // consent-gated adClickId stays empty, as before.
    const res = await bookingsPOST(jsonReq('/svc/bookings', {
      ...bookingBody(program.id, slot.id),
      attribution: { source: 'google_ads' },
      googleClick: { id: 'WB-1_x.y', type: 'wbraid' },
    }));
    expect(res.status).toBe(201);
    const b = await prisma.booking.findUniqueOrThrow({ where: { id: (await res.json()).id } });
    expect(b).toMatchObject({ adSource: 'google_ads', adClickId: null, googleClickId: 'WB-1_x.y', googleClickIdType: 'wbraid', adConsentChoice: 'none' });

    await switchFamily();
    const req = jsonReq('/svc/bookings', {
      ...bookingBody(program.id, slot.id),
      attribution: { source: 'google_ads', clickId: 'G-1' },
      googleClick: { id: 'G-1', type: 'gclid' },
    });
    req.cookies.set('fa_consent', 'granted');
    const res2 = await bookingsPOST(req);
    expect(res2.status).toBe(201);
    const b2 = await prisma.booking.findUniqueOrThrow({ where: { id: (await res2.json()).id } });
    expect(b2).toMatchObject({ adClickId: 'G-1', googleClickId: 'G-1', googleClickIdType: 'gclid', adConsentChoice: 'accepted' });

    // "No thanks" is stored as declined, separately from no answer.
    await switchFamily();
    const declinedReq = jsonReq('/svc/bookings', {
      ...bookingBody(program.id, slot.id), googleClick: { id: 'G-2', type: 'gclid' },
    });
    declinedReq.cookies.set('fa_consent', 'denied');
    const res4 = await bookingsPOST(declinedReq);
    expect(res4.status).toBe(201);
    const b4 = await prisma.booking.findUniqueOrThrow({ where: { id: (await res4.json()).id } });
    expect(b4).toMatchObject({ googleClickId: 'G-2', adClickId: null, adConsentChoice: 'declined' });

    // A malformed click id or kind is dropped, never an error.
    await switchFamily();
    const res3 = await bookingsPOST(jsonReq('/svc/bookings', {
      ...bookingBody(program.id, slot.id), googleClick: { id: 'bad id;', type: 'gclid' },
    }));
    expect(res3.status).toBe(201);
    const b3 = await prisma.booking.findUniqueOrThrow({ where: { id: (await res3.json()).id } });
    expect(b3.googleClickId).toBeNull();
  });

  it('atomically limits a verified phone across changing children, slots and submitted phones', async () => {
    const { program, slot } = await createProgramWithSlot();
    // Eight different, non-overlapping trial times (one family may not hold
    // two trials at the same time, so each claim needs its own time).
    const slots = [slot];
    for (const [weekday, time] of [[1, '10:00'], [1, '14:00'], [2, '10:00'], [2, '14:00'], [3, '10:00'], [3, '14:00'], [4, '10:00']] as const) {
      slots.push(await prisma.scheduleSlot.create({
        data: { programId: program.id, weekday, time, format: 'in_person', location: 'Synthetic Test Centre', capacity: 12, seatsLeft: 12 },
      }));
    }
    const outcomes = await Promise.allSettled(slots.map((s, i) =>
      createTrialBooking({
        ...bookingBody(program.id, s.id),
        familyId: auth.familyId, phone: freshPhone(), childFirstName: `child-${i}`,
      }),
    ));
    expect(outcomes.filter((r) => r.status === 'fulfilled')).toHaveLength(5);
    expect(outcomes.filter((r) => r.status === 'rejected').every((r) =>
      r.status === 'rejected' && r.reason.message === 'trial_limit')).toBe(true);
    expect(await prisma.booking.count({ where: { phone: verifiedPhone } })).toBe(5);
    // One family per time: the 5 booked times are full, the 3 others have 1 place.
    const remaining = await withTrialSeats(slots);
    expect(remaining.reduce((sum, s) => sum + s.seatsLeft, 0)).toBe(3);
  });

  it('rejects an expired form date rather than booking the following week', async () => {
    const { program, slot } = await createProgramWithSlot();
    const next = nextOccurrence(slot.weekday, slot.time);
    const res = await bookingsPOST(jsonReq('/svc/bookings', {
      ...bookingBody(program.id, slot.id),
      nextStartsAt: new Date(next.getTime() - 7 * 86400_000).toISOString(),
    }));
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: 'slot_unavailable' });
    expect(await prisma.booking.count({ where: { slotId: slot.id } })).toBe(0);
    expect(mockCreate).not.toHaveBeenCalled();
  });

  it('requires a fresh selection when an admin moves a still-future trial on the same day', async () => {
    const { program, slot } = await createProgramWithSlot();
    // Keep both times several days ahead, even when running near a Sunday cutoff.
    const weekday = (new Date(Date.now() + RIYADH_OFFSET_MS).getUTCDay() + 3) % 7;
    const original = await prisma.scheduleSlot.update({ where: { id: slot.id }, data: { weekday } });
    const selected = nextOccurrence(original.weekday, original.time);
    const body = bookingBody(program.id, slot.id);
    const submit = (start: Date) => bookingsPOST(jsonReq('/svc/bookings', {
      ...body, nextStartsAt: start.toISOString(),
    }));

    const edited = await prisma.scheduleSlot.update({ where: { id: slot.id }, data: { time: '18:00' } });
    const updated = nextOccurrence(edited.weekday, edited.time);
    expect(updated.getTime() - selected.getTime()).toBe(3600_000);
    expect(selected.getTime()).toBeGreaterThan(Date.now());
    const stale = await submit(selected);
    expect(stale.status).toBe(409);
    expect(await stale.json()).toEqual({ error: 'slot_unavailable' });
    expect(await prisma.booking.count({ where: { slotId: slot.id } })).toBe(0);
    expect(mockCreate).not.toHaveBeenCalled();
    expect(mockAddAttendee).not.toHaveBeenCalled();

    const fresh = await submit(updated);
    expect(fresh.status).toBe(201);
    expect((await fresh.json()).trial.startsAt).toBe(updated.toISOString());
    expect(await prisma.booking.findMany({
      where: { slotId: slot.id }, select: { trialStartsAt: true },
    })).toEqual([{ trialStartsAt: updated }]);
    expect(mockCreate).toHaveBeenCalledTimes(1);
    expect(mockCreate).toHaveBeenCalledWith(expect.objectContaining({ attendeeEmail: body.email }));
  });

  it('second booking into the same program/time reuses the event and adds the guest', async () => {
    const { program, slot } = await createProgramWithSlot();
    const expectedStart = nextOccurrence(slot.weekday, slot.time);

    const r1 = await bookingsPOST(jsonReq('/svc/bookings', {
      ...bookingBody(program.id, slot.id), nextStartsAt: expectedStart.toISOString(),
    }));
    expect(r1.status).toBe(201);
    const j1 = await r1.json();
    expect(j1.appointment?.startsAt).toBe(expectedStart.toISOString());
    expect(mockCreate).toHaveBeenCalledTimes(1);
    expect(mockCreate).toHaveBeenCalledWith(expect.objectContaining({ inPerson: true }));

    // A second family at the same time (the owner allows two per time here).
    await setFamiliesPerTrialTime(2);
    await switchFamily();
    const r2 = await bookingsPOST(
      jsonReq('/svc/bookings', bookingBody(program.id, slot.id, 'family@example.com')),
    );
    expect(r2.status).toBe(201);
    const j2 = await r2.json();
    expect(j2.appointment?.startsAt).toBe(expectedStart.toISOString());

    // No second meeting was created; the guest was added to the existing one.
    expect(mockCreate).toHaveBeenCalledTimes(1);
    expect(mockAddAttendee).toHaveBeenCalledTimes(1);
    const firstEventId = (await prisma.appointment.findFirstOrThrow({
      where: { kind: 'trial', programId: program.id },
      orderBy: { id: 'asc' },
    })).calendarEventId!;
    expect(mockAddAttendee).toHaveBeenCalledWith(firstEventId, 'family@example.com');

    const appts = await prisma.appointment.findMany({
      where: { kind: 'trial', programId: program.id, startsAt: expectedStart },
    });
    expect(appts).toHaveLength(2);
    expect(appts.every((appointment) => appointment.meetUrl === null)).toBe(true);
    expect(new Set(appts.map((a) => a.calendarEventId)).size).toBe(1);
  });

  it('ignores a legacy remote trial event, then reuses the new classroom event', async () => {
    const { program, slot } = await createProgramWithSlot();
    const expectedStart = nextOccurrence(slot.weekday, slot.time);
    const legacy = await prisma.appointment.create({
      data: {
        kind: 'trial',
        status: 'scheduled',
        programId: program.id,
        startsAt: expectedStart,
        parentName: `Legacy ${RUN}`,
        phone: freshPhone(),
        calendarEventId: `legacy-remote-${RUN}`,
        meetUrl: 'https://meet.google.com/legacy-remote',
      },
    });
    const classroomEventId = `classroom-${RUN}`;
    mockCreate.mockResolvedValueOnce({
      eventId: classroomEventId,
      meetUrl: null,
      htmlLink: null,
    });

    const first = await bookingsPOST(
      jsonReq('/svc/bookings', bookingBody(program.id, slot.id, 'first@example.com')),
    );
    expect(first.status).toBe(201);
    const firstBody = await first.json();
    expect(firstBody.appointment).toMatchObject({
      startsAt: expectedStart.toISOString(),
      meetUrl: null,
    });
    expect(mockCreate).toHaveBeenCalledTimes(1);
    expect(mockCreate).toHaveBeenCalledWith(expect.objectContaining({
      inPerson: true,
      startsAt: expectedStart,
    }));
    expect(mockAddAttendee).not.toHaveBeenCalled();
    const firstSaved = await prisma.appointment.findFirstOrThrow({
      where: { bookingId: firstBody.id },
    });
    expect(firstSaved).toMatchObject({
      programId: program.id,
      startsAt: expectedStart,
      calendarEventId: classroomEventId,
      meetUrl: null,
    });

    await setFamiliesPerTrialTime(2);
    await switchFamily();
    const second = await bookingsPOST(
      jsonReq('/svc/bookings', bookingBody(program.id, slot.id, 'second@example.com')),
    );
    expect(second.status).toBe(201);
    const secondBody = await second.json();
    expect(secondBody.appointment).toMatchObject({
      startsAt: expectedStart.toISOString(),
      meetUrl: null,
    });
    expect(mockCreate).toHaveBeenCalledTimes(1);
    expect(mockAddAttendee).toHaveBeenCalledTimes(1);
    expect(mockAddAttendee).toHaveBeenCalledWith(classroomEventId, 'second@example.com');
    const secondSaved = await prisma.appointment.findFirstOrThrow({
      where: { bookingId: secondBody.id },
    });
    expect(secondSaved.id).not.toBe(firstSaved.id);
    expect(secondSaved).toMatchObject({
      programId: program.id,
      startsAt: expectedStart,
      calendarEventId: classroomEventId,
      meetUrl: null,
    });
    expect(await prisma.appointment.findUniqueOrThrow({ where: { id: legacy.id } }))
      .toMatchObject({
        status: 'scheduled',
        calendarEventId: legacy.calendarEventId,
        meetUrl: legacy.meetUrl,
      });
  });

  it('booking survives a Google failure (no appointment, booking still created)', async () => {
    const { program, slot } = await createProgramWithSlot();
    mockCreate.mockRejectedValueOnce(new Error('google down'));
    const res = await bookingsPOST(jsonReq('/svc/bookings', bookingBody(program.id, slot.id)));
    expect(res.status).toBe(201);
    const json = await res.json();
    expect(json.id).toBeTruthy();
    expect(json.appointment).toBeNull();
    expect(await prisma.booking.findUnique({ where: { id: json.id } })).toBeTruthy();
    // Cancelled/failed meeting must not be "reused" by the next booking (another family).
    await setFamiliesPerTrialTime(2);
    await switchFamily();
    const r2 = await bookingsPOST(jsonReq('/svc/bookings', bookingBody(program.id, slot.id)));
    expect(r2.status).toBe(201);
    const retried = await r2.json();
    expect(retried.appointment).toBeTruthy();
    expect(retried.appointment.meetUrl).toBeNull();
    const saved = await prisma.appointment.findFirstOrThrow({ where: { bookingId: retried.id } });
    expect(saved.calendarEventId).toBeTruthy();
  });

  it('books without an email: phone contact, no guest invitation, no email reminders', async () => {
    const { program, slot } = await createProgramWithSlot();
    // Omitted, blank and null emails; each from a different family (same occurrence).
    await setFamiliesPerTrialTime(3);
    for (const email of [undefined, '   ', null]) {
      await switchFamily();
      const { email: _omit, ...withoutEmail } = bookingBody(program.id, slot.id);
      const body = email === undefined ? withoutEmail : { ...withoutEmail, email };
      mockCreate.mockClear();
      mockAddAttendee.mockClear();
      const res = await bookingsPOST(jsonReq('/svc/bookings', body));
      expect(res.status).toBe(201);
      const json = await res.json();
      expect(json.trial).toMatchObject({ contactChannel: 'phone', startsAt: nextOccurrence(slot.weekday, slot.time).toISOString() });
      expect(json.trial.whenAr).toMatch(/[٠-٩]/);
      expect(json.trial.whenEn).toMatch(/\d/);
      const booking = await prisma.booking.findUniqueOrThrow({ where: { id: json.id }, include: { communications: true } });
      expect(booking).toMatchObject({ email: null, contactChannel: 'phone', phone: verifiedPhone });
      expect(booking.contactConsentAt).toBeInstanceOf(Date);
      expect(booking.reminderAt).toBeInstanceOf(Date); // admin pipeline still has the dates
      expect(booking.communications).toHaveLength(0);
      // The academy event may exist (staff calendar) but nobody is invited by email.
      for (const [opts] of mockCreate.mock.calls) expect(opts.attendeeEmail ?? null).toBeNull();
      expect(mockAddAttendee).not.toHaveBeenCalled();
      expect((await prisma.appointment.findFirstOrThrow({ where: { bookingId: json.id } })).email).toBeNull();
    }
  });

  it('never emails a phone-only booking, even if a stray reminder row exists', async () => {
    const { program, slot } = await createProgramWithSlot();
    const { email: _omit, ...withoutEmail } = bookingBody(program.id, slot.id);
    const res = await bookingsPOST(jsonReq('/svc/bookings', withoutEmail));
    expect(res.status).toBe(201);
    const { id } = await res.json();
    const stray = await prisma.trialCommunication.create({
      data: { bookingId: id, kind: 'reminder', dueAt: new Date('2000-01-01T00:00:00Z') },
    });
    vi.mocked(sendCalendarNotice).mockClear();
    await processDueTrialCommunications(new Date('2001-01-01T00:00:00Z'));
    expect(sendCalendarNotice).not.toHaveBeenCalled();
    expect(await prisma.trialCommunication.findUniqueOrThrow({ where: { id: stray.id } }))
      .toMatchObject({ status: 'pending', attempts: 0 });
  });

  it('with an email: email channel, guest invitation and scheduled reminder + follow-up', async () => {
    const { program, slot } = await createProgramWithSlot();
    const res = await bookingsPOST(jsonReq('/svc/bookings', bookingBody(program.id, slot.id, 'parent@example.com')));
    expect(res.status).toBe(201);
    const json = await res.json();
    expect(json.trial.contactChannel).toBe('email');
    const booking = await prisma.booking.findUniqueOrThrow({ where: { id: json.id }, include: { communications: true } });
    expect(booking).toMatchObject({ email: 'parent@example.com', contactChannel: 'email' });
    expect(booking.communications.map((item) => item.kind).sort()).toEqual(['follow_up', 'reminder']);
    expect(mockCreate).toHaveBeenCalledWith(expect.objectContaining({ attendeeEmail: 'parent@example.com' }));
  });

  it('still rejects a malformed email and a missing consent', async () => {
    const { program, slot } = await createProgramWithSlot();
    expect((await bookingsPOST(jsonReq('/svc/bookings', bookingBody(program.id, slot.id, 'not-an-email')))).status).toBe(400);
    expect((await bookingsPOST(jsonReq('/svc/bookings', { ...bookingBody(program.id, slot.id), contactConsent: false }))).status).toBe(400);
    expect(await prisma.booking.count({ where: { slotId: slot.id } })).toBe(0);
  });

  it.each([null, '', 'Riyadh'])('books an ONLINE slot that has no venue (%j)', async (location) => {
    const { program, slot } = await createProgramWithSlot({ format: 'online', location });
    const { email: _omit, ...withoutEmail } = bookingBody(program.id, slot.id);
    const res = await bookingsPOST(jsonReq('/svc/bookings', withoutEmail));
    expect(res.status).toBe(201);
    const json = await res.json();
    expect(json.appointment).toMatchObject({ meetUrl: 'https://meet.google.com/test-mock' });
    expect(mockCreate).toHaveBeenCalledWith(expect.objectContaining({ inPerson: false, location: undefined }));
    expect((await withTrialSeats([slot]))[0].seatsLeft).toBe(0); // one family per time by default
  });

  it.each([null, 'Riyadh', 'الرياض'])('rejects an IN-PERSON slot without a confirmed venue at the route (%j)', async (location) => {
    const { program, slot } = await createProgramWithSlot({ format: 'in_person', location });
    const { email: _omit, ...withoutEmail } = bookingBody(program.id, slot.id);
    const res = await bookingsPOST(jsonReq('/svc/bookings', withoutEmail));
    expect(res.status).toBe(409);
    expect((await res.json()).error).toBe('venue_unconfirmed');
    expect(await prisma.booking.count({ where: { slotId: slot.id } })).toBe(0);
    expect(mockCreate).not.toHaveBeenCalled();
  });

  it('recovers the real booking flow after the database aborts the seat transaction', async () => {
    const { program, slot } = await createProgramWithSlot();
    const body = bookingBody(program.id, slot.id);
    const transaction = vi
      .spyOn(prisma, '$transaction')
      .mockRejectedValueOnce(new Error('57P01 terminating connection due to administrator command'));

    const res = await bookingsPOST(jsonReq('/svc/bookings', body));
    expect(res.status).toBe(201);
    const json = await res.json();
    expect(transaction).toHaveBeenCalledTimes(2); // failed booking + retry; limiter is one SQL statement
    transaction.mockRestore();

    expect(await prisma.booking.count({
      where: { id: json.id, programId: program.id, slotId: slot.id, phone: body.phone },
    })).toBe(1);
    expect((await withTrialSeats([slot]))[0].seatsLeft).toBe(0); // one family per time by default
  });
  // ——— Owner, 17 Dec 2026: no double-booking of trial times ———

  it('holds ONE family per trial time across all programmes by default, and the owner can raise it', async () => {
    const a = await createProgramWithSlot();
    const b = await createProgramWithSlot(); // a different programme at the same day and time
    expect((await bookingsPOST(jsonReq('/svc/bookings', bookingBody(a.program.id, a.slot.id)))).status).toBe(201);

    await switchFamily();
    const blocked = await bookingsPOST(jsonReq('/svc/bookings', bookingBody(b.program.id, b.slot.id)));
    expect(blocked.status).toBe(409);
    expect((await blocked.json()).error).toBe('slot_full');
    expect((await withTrialSeats([a.slot, b.slot])).map((s) => s.seatsLeft)).toEqual([0, 0]);
    expect(await prisma.booking.count({ where: { slotId: b.slot.id } })).toBe(0);

    await setFamiliesPerTrialTime(2);
    expect((await withTrialSeats([b.slot]))[0].seatsLeft).toBe(1);
    expect((await bookingsPOST(jsonReq('/svc/bookings', bookingBody(b.program.id, b.slot.id)))).status).toBe(201);
    expect((await withTrialSeats([a.slot, b.slot])).map((s) => s.seatsLeft)).toEqual([0, 0]);
  });

  it('never lets one family hold two trials at the same (or an overlapping) time', async () => {
    await setFamiliesPerTrialTime(5); // room for other families: only the family rule applies
    const a = await createProgramWithSlot();
    const b = await createProgramWithSlot();
    const overlapping = await prisma.scheduleSlot.create({
      data: { programId: b.program.id, weekday: 0, time: '17:30', format: 'in_person', location: 'Synthetic Test Centre', capacity: 12, seatsLeft: 12 },
    });
    const later = await prisma.scheduleSlot.create({
      data: { programId: b.program.id, weekday: 0, time: '19:00', format: 'in_person', location: 'Synthetic Test Centre', capacity: 12, seatsLeft: 12 },
    });
    expect((await bookingsPOST(jsonReq('/svc/bookings', bookingBody(a.program.id, a.slot.id)))).status).toBe(201);

    // Same family, another programme and another child, same time: refused.
    for (const slotId of [b.slot.id, overlapping.id]) {
      const res = await bookingsPOST(jsonReq('/svc/bookings', bookingBody(b.program.id, slotId)));
      expect(res.status).toBe(409);
      expect((await res.json()).error).toBe('time_conflict');
    }
    expect(await createTrialBooking({ ...bookingBody(b.program.id, b.slot.id), familyId: auth.familyId }).catch((e) => e.message)).toBe('time_conflict');
    // A time that does not overlap is fine.
    expect((await bookingsPOST(jsonReq('/svc/bookings', bookingBody(b.program.id, later.id)))).status).toBe(201);
    expect(await prisma.booking.count({ where: { phone: verifiedPhone } })).toBe(2);
    // Another family can still take the shared time.
    await switchFamily();
    expect((await bookingsPOST(jsonReq('/svc/bookings', bookingBody(b.program.id, b.slot.id)))).status).toBe(201);
  });

  it('lets only one of two families win the last place when they book at the same moment', async () => {
    const a = await createProgramWithSlot();
    const b = await createProgramWithSlot();
    const first = auth.familyId;
    await switchFamily();
    const second = auth.familyId;
    const outcomes = await Promise.allSettled([
      createTrialBooking({ ...bookingBody(a.program.id, a.slot.id), familyId: first }),
      createTrialBooking({ ...bookingBody(b.program.id, b.slot.id), familyId: second }),
    ]);
    expect(outcomes.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    const rejected = outcomes.find((r) => r.status === 'rejected') as PromiseRejectedResult;
    expect(rejected.reason.message).toBe('slot_full');
  });
});
