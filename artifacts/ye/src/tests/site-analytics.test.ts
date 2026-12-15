/**
 * Replit site analytics (Umami) custom events: conversions are counted
 * anonymously even without ad consent, purchases once, and no personal data.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { trackEvent, trackTrialStep } from '@/lib/analytics';
import { ATTR_KEY, track } from '@/lib/tracking';

class MemoryStorage {
  private m = new Map<string, string>();
  getItem(k: string) { return this.m.has(k) ? this.m.get(k)! : null; }
  setItem(k: string, v: string) { this.m.set(k, String(v)); }
  removeItem(k: string) { this.m.delete(k); }
  clear() { this.m.clear(); }
  key() { return null; }
  get length() { return this.m.size; }
}

let umami: { track: ReturnType<typeof vi.fn> };
let storage: MemoryStorage;
beforeEach(() => {
  umami = { track: vi.fn() };
  storage = new MemoryStorage();
  (globalThis as unknown as { window: object }).window = {
    localStorage: storage, location: { search: '' }, dispatchEvent: vi.fn(() => true), umami,
  };
});
afterEach(() => {
  delete (globalThis as unknown as { window?: object }).window;
});

describe('site analytics events', () => {
  it('counts trial milestones once per flow with only public program, language and format', () => {
    const seen = new Set<string>();
    trackTrialStep(seen, 'trial_program_selected', 'ar', 'galileo');
    for (const step of ['trial_format_selected', 'trial_slot_selected', 'trial_details_validated', 'trial_submitted'] as const) {
      trackTrialStep(seen, step, 'ar', 'galileo', 'online');
      trackTrialStep(seen, step, 'ar', 'galileo', 'online');
    }
    trackTrialStep(new Set(), 'trial_program_selected', 'en', 'galileo');
    const props = { lang: 'ar', program: 'galileo', format: 'online' };
    expect(umami.track.mock.calls).toEqual([
      ['trial_program_selected', { lang: 'ar', program: 'galileo' }],
      ['trial_format_selected', props],
      ['trial_slot_selected', props],
      ['trial_details_validated', props],
      ['trial_submitted', props],
      ['trial_program_selected', { lang: 'en', program: 'galileo' }],
    ]);
  });

  it('is a safe no-op without the tracker or when it throws', () => {
    delete (window as { umami?: unknown }).umami;
    expect(() => trackEvent('x')).not.toThrow();
    (window as unknown as { umami: object }).umami = { track: () => { throw new Error('boom'); } };
    expect(() => trackEvent('x')).not.toThrow();
  });

  it('counts conversions under plain names without needing ad consent', () => {
    storage.setItem(ATTR_KEY, JSON.stringify({ utm_source: 'tiktok', utm_campaign: 'jan', at: Date.now() }));
    expect(track('lead', { id: 55, program: 'galileo', format: 'online' })).toEqual([]); // no ad pixels
    expect(umami.track).toHaveBeenCalledWith('trial_booked', { program: 'galileo', format: 'online', source: 'tiktok', utm_source: 'tiktok', utm_campaign: 'jan' });
    track('begin_checkout', { value: 1950.4, items: 2 });
    expect(umami.track).toHaveBeenLastCalledWith('checkout_started', expect.objectContaining({ value_sar: 1950, children: 2 }));
    track('contact', { location: 'floating_button' });
    expect(umami.track).toHaveBeenLastCalledWith('whatsapp_tap', { location: 'floating_button', source: 'tiktok', utm_source: 'tiktok', utm_campaign: 'jan' });
  });

  it('counts each payment once and never sends the payment or booking id', () => {
    track('purchase', { id: 9, value: 900 });
    track('purchase', { id: 9, value: 900 });
    track('purchase', { value: 900 });
    const paid = umami.track.mock.calls.filter((c) => c[0] === 'enrollment_paid');
    expect(paid).toHaveLength(1);
    expect(JSON.stringify(umami.track.mock.calls)).not.toContain('"9"');
    expect(paid[0][1]).toEqual({ value_sar: 900, source: 'direct' });
  });
});
