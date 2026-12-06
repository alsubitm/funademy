/**
 * Google Calendar via the Replit connector — creates appointment events with
 * an auto-generated Google Meet link. Invitations are emailed by Google
 * itself (sendUpdates=all) when the guest provides an email address.
 */
import { ReplitConnectors } from '@replit/connectors-sdk';

export type MeetEvent = {
  eventId: string;
  meetUrl: string | null;
  htmlLink: string | null;
};

export async function createMeetEvent(opts: {
  summary: string;
  description?: string;
  startsAt: Date;
  durationMin: number;
  attendeeEmail?: string | null;
  inPerson?: boolean;
  location?: string | null;
}): Promise<MeetEvent> {
  const connectors = new ReplitConnectors();
  const end = new Date(opts.startsAt.getTime() + opts.durationMin * 60_000);
  const body: Record<string, unknown> = {
    summary: opts.summary,
    description: opts.description ?? '',
    start: { dateTime: opts.startsAt.toISOString(), timeZone: 'Asia/Riyadh' },
    end: { dateTime: end.toISOString(), timeZone: 'Asia/Riyadh' },
    ...(!opts.inPerson ? { conferenceData: { createRequest: { requestId: `funademy-${Date.now()}-${Math.random().toString(36).slice(2, 10)}` } } } : {}),
    // The durable trial communication outbox sends the reminder at its due
    // time; disable Calendar's default reminders to avoid duplicate emails.
    reminders: { useDefault: false },
    // Trial events are shared by several families (one event per class
    // occurrence): never show one parent's email to the others.
    guestsCanSeeOtherGuests: false,
  };
  if (opts.attendeeEmail) body.attendees = [{ email: opts.attendeeEmail }];
  if (opts.location) body.location = opts.location;

  const res = await connectors.proxy(
    'google-calendar',
    '/calendar/v3/calendars/primary/events?conferenceDataVersion=1&sendUpdates=all',
    { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) },
  );
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`Google Calendar event creation failed (${res.status}): ${text.slice(0, 300)}`);
  }
  const event = (await res.json()) as {
    id: string;
    htmlLink?: string;
    hangoutLink?: string;
    conferenceData?: { entryPoints?: { entryPointType?: string; uri?: string }[] };
  };
  const meetUrl =
    event.hangoutLink ??
    event.conferenceData?.entryPoints?.find((e) => e.entryPointType === 'video')?.uri ??
    null;
  return { eventId: event.id, meetUrl: opts.inPerson ? null : meetUrl, htmlLink: event.htmlLink ?? null };
}

/** RFC 5545 UTC form used by RRULE UNTIL, e.g. 20270601T140000Z. */
export function rruleUtc(d: Date): string {
  return d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
}

/**
 * Body of a weekly class series: one Google Calendar event that repeats from
 * the group's first class to its last, with ONE Meet link for the whole term.
 * Instructors are invited (they see the series in their calendar); families
 * get the link in the parent portal, never as guests (privacy).
 */
export function classSeriesEventBody(opts: {
  summary: string;
  description?: string;
  firstStart: Date;
  lastStart: Date;
  durationMin: number;
  attendeeEmails: string[];
  requestId: string;
}) {
  const end = new Date(opts.firstStart.getTime() + opts.durationMin * 60_000);
  return {
    summary: opts.summary,
    description: opts.description ?? '',
    start: { dateTime: opts.firstStart.toISOString(), timeZone: 'Asia/Riyadh' },
    end: { dateTime: end.toISOString(), timeZone: 'Asia/Riyadh' },
    recurrence: [`RRULE:FREQ=WEEKLY;UNTIL=${rruleUtc(opts.lastStart)}`],
    conferenceData: { createRequest: { requestId: opts.requestId } },
    guestsCanSeeOtherGuests: false,
    ...(opts.attendeeEmails.length > 0 ? { attendees: opts.attendeeEmails.map((email) => ({ email })) } : {}),
  };
}

export async function createClassSeriesMeet(opts: Parameters<typeof classSeriesEventBody>[0]): Promise<MeetEvent> {
  const connectors = new ReplitConnectors();
  const res = await connectors.proxy(
    'google-calendar',
    '/calendar/v3/calendars/primary/events?conferenceDataVersion=1&sendUpdates=all',
    { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(classSeriesEventBody(opts)) },
  );
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`Google Calendar series creation failed (${res.status}): ${text.slice(0, 300)}`);
  }
  const event = (await res.json()) as {
    id: string;
    htmlLink?: string;
    hangoutLink?: string;
    conferenceData?: { entryPoints?: { entryPointType?: string; uri?: string }[] };
  };
  const meetUrl =
    event.hangoutLink ?? event.conferenceData?.entryPoints?.find((e) => e.entryPointType === 'video')?.uri ?? null;
  return { eventId: event.id, meetUrl, htmlLink: event.htmlLink ?? null };
}

/**
 * Sends a consented transactional email at its due time through Calendar.
 * A deterministic event id makes retries idempotent: a 409 means the earlier
 * attempt already created (and emailed) the event.
 */
export async function sendCalendarNotice(opts: {
  communicationId: number;
  summary: string;
  description: string;
  startsAt: Date;
  attendeeEmail: string;
}): Promise<void> {
  const connectors = new ReplitConnectors();
  const end = new Date(opts.startsAt.getTime() + 15 * 60_000);
  const body = {
    // Google event ids accept base32hex characters only (a-v and 0-9).
    id: `trialnotice${opts.communicationId}`,
    summary: opts.summary,
    description: opts.description,
    start: { dateTime: opts.startsAt.toISOString(), timeZone: 'Asia/Riyadh' },
    end: { dateTime: end.toISOString(), timeZone: 'Asia/Riyadh' },
    attendees: [{ email: opts.attendeeEmail }],
    reminders: { useDefault: false },
  };
  const res = await connectors.proxy(
    'google-calendar',
    '/calendar/v3/calendars/primary/events?sendUpdates=all',
    { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) },
  );
  if (!res.ok && res.status !== 409) {
    throw new Error(`Google Calendar notice failed (${res.status})`);
  }
}

/** Adds a guest to an existing event (Google re-emails the invitation). */
export async function addAttendeeToEvent(eventId: string, email: string): Promise<void> {
  const connectors = new ReplitConnectors();
  const path = `/calendar/v3/calendars/primary/events/${encodeURIComponent(eventId)}`;
  const getRes = await connectors.proxy('google-calendar', path, { method: 'GET' });
  if (!getRes.ok) throw new Error(`Google Calendar event fetch failed (${getRes.status})`);
  const event = (await getRes.json()) as { attendees?: { email?: string }[] };
  const attendees = event.attendees ?? [];
  if (attendees.some((a) => a.email?.toLowerCase() === email.toLowerCase())) return;
  attendees.push({ email });
  const patchRes = await connectors.proxy('google-calendar', `${path}?sendUpdates=all`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ attendees }),
  });
  if (!patchRes.ok) throw new Error(`Google Calendar attendee update failed (${patchRes.status})`);
}

export async function cancelCalendarEvent(eventId: string): Promise<void> {
  const connectors = new ReplitConnectors();
  const res = await connectors.proxy(
    'google-calendar',
    `/calendar/v3/calendars/primary/events/${encodeURIComponent(eventId)}?sendUpdates=all`,
    { method: 'DELETE' },
  );
  if (!res.ok && res.status !== 404 && res.status !== 410) {
    throw new Error(`Google Calendar event cancellation failed (${res.status})`);
  }
}
