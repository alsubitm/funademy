import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { buildPayload, e164Saudi, hashedUser, sendTikTokEvent, sendToPixel, TIKTOK_EVENTS_URL } from '@/lib/tiktok-events';

const sha = (v: string) => createHash('sha256').update(v).digest('hex');
const SRC = path.resolve(__dirname, '..');
const read = (rel: string) => readFileSync(path.join(SRC, rel), 'utf8');
const PIXEL = 'DCB987RC77UA64125AP0';
const CTX = { consent: true, ttclid: 'click_1', ttp: 'ttp.abc', ip: '203.0.113.9', userAgent: 'UA', url: 'https://funademy.io/book' };

function okFetch() {
  return vi.fn(async () => new Response(JSON.stringify({ code: 0, message: 'OK' }), { status: 200 }));
}

describe('TikTok server events', () => {
  it('normalises Saudi phones to E.164 and hashes contact details', () => {
    expect(e164Saudi('0551234567')).toBe('+966551234567');
    expect(e164Saudi('+966 55 123 4567')).toBe('+966551234567');
    expect(e164Saudi('12345')).toBeNull();
    const u = hashedUser({ familyId: 7, phone: '0551234567', email: ' Parent@Mail.com ' });
    expect(u).toEqual({ external_id: sha('family-7'), phone: sha('+966551234567'), email: sha('parent@mail.com') });
  });

  it('uses the browser event ids so TikTok counts each conversion once', () => {
    const lead = buildPayload(PIXEL, { kind: 'lead', id: 12, familyId: 7, phone: '0551234567' }, CTX, 1_700_000_000_000);
    expect(lead).toMatchObject({ pixel_code: PIXEL, event: 'SubmitForm', event_id: 'lead-12', timestamp: new Date(1_700_000_000_000).toISOString() });
    expect(lead.context).toMatchObject({ ad: { callback: 'click_1' }, ip: '203.0.113.9', user_agent: 'UA', user: { ttp: 'ttp.abc', phone_number: sha('+966551234567') } });
    const buy = buildPayload(PIXEL, { kind: 'purchase', id: 99, familyId: 7, valueSar: 1950 }, CTX, Date.now(), 'TEST38677');
    expect(buy.test_event_code).toBe('TEST38677');
    expect(buy).toMatchObject({ event: 'CompletePayment', event_id: 'purchase-99', properties: { currency: 'SAR', value: 1950 } });
    // Plain contact details never leave the server.
    const raw = JSON.stringify(buildPayload(PIXEL, { kind: 'lead', id: 1, familyId: 7, phone: '0551234567', email: 'a@b.co' }, CTX));
    expect(raw).not.toContain('0551234567');
    expect(raw).not.toContain('a@b.co');
  });

  it('sends nothing without consent or configuration', async () => {
    const f = okFetch();
    const ev = { kind: 'lead' as const, id: 1, familyId: 1 };
    expect(await sendToPixel(ev, { ...CTX, consent: false }, { fetchImpl: f, pixel: PIXEL, token: 't' })).toBe('no_consent');
    expect(await sendToPixel(ev, CTX, { fetchImpl: f, pixel: PIXEL, token: '' })).toBe('not_configured');
    expect(await sendToPixel(ev, CTX, { fetchImpl: f, pixel: "bad');x", token: 't' })).toBe('not_configured');
    expect(f).not.toHaveBeenCalled();
  });

  it('posts to the Events API with the access token header, and never throws', async () => {
    const f = okFetch();
    expect(await sendToPixel({ kind: 'lead', id: 5, familyId: 2 }, CTX, { fetchImpl: f, pixel: PIXEL, token: 'tok', testCode: '' })).toBe('sent');
    const [url, init] = f.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(TIKTOK_EVENTS_URL);
    expect((init.headers as Record<string, string>)['Access-Token']).toBe('tok');
    const err = vi.spyOn(console, 'error').mockImplementation(() => {});
    const rejected = vi.fn(async () => new Response(JSON.stringify({ code: 40001, message: 'bad token' }), { status: 200 }));
    expect(await sendToPixel({ kind: 'lead', id: 5, familyId: 2 }, CTX, { fetchImpl: rejected, pixel: PIXEL, token: 'x' })).toBe('failed');
    const boom = vi.fn(async () => { throw new Error('network'); });
    expect(await sendToPixel({ kind: 'lead', id: 5, familyId: 2 }, CTX, { fetchImpl: boom, pixel: PIXEL, token: 'x' })).toBe('failed');
    err.mockRestore();
  });

  it('sends to both of the owner\'s pixels and reports failure if either rejects', async () => {
    const f = okFetch();
    const ev = { kind: 'lead' as const, id: 3, familyId: 2 };
    expect(await sendTikTokEvent(ev, CTX, { fetchImpl: f, pixels: [PIXEL, 'DCBF7QRC77U56QARDUSG'], token: 't' })).toBe('sent');
    const sentTo = f.mock.calls.map((c) => JSON.parse(String((c as unknown as [string, RequestInit])[1].body)).pixel_code);
    expect(sentTo.sort()).toEqual(['DCB987RC77UA64125AP0', 'DCBF7QRC77U56QARDUSG']);
    const err = vi.spyOn(console, 'error').mockImplementation(() => {});
    let n = 0;
    const half = vi.fn(async () => new Response(JSON.stringify({ code: n++ === 0 ? 0 : 40001 }), { status: 200 }));
    expect(await sendTikTokEvent(ev, CTX, { fetchImpl: half, pixels: [PIXEL, 'DCBF7QRC77U56QARDUSG'], token: 't' })).toBe('failed');
    expect(await sendTikTokEvent(ev, CTX, { fetchImpl: f, pixels: [], token: 't' })).toBe('not_configured');
    err.mockRestore();
  });

  it('is wired after a booking and a verified live payment, and the browser mirrors consent', () => {
    expect(read('app/(ar)/svc/bookings/route.ts')).toContain("scheduleTikTokEvent({ kind: 'lead'");
    const checkout = read('app/(ar)/svc/enroll/checkout/route.ts');
    expect(checkout).toContain('if (paid && !payment.simulated)');
    expect(checkout).toContain("kind: 'purchase'");
    expect(read('lib/tracking.ts')).toContain('export function syncServerConsent');
    expect(read('components/tracking/Tracking.tsx')).toContain('syncServerConsent();');
  });
});
