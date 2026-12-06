/**
 * Admin الحجوزات: a WhatsApp button opens wa.me/<parent phone> with a
 * prefilled Arabic message — child, programme, Riyadh date/time, Meet link.
 */
import { describe, expect, it } from 'vitest';
import { trialWhatsAppMessage, trialWhatsAppUrl, whatsappPhone } from '@/lib/whatsapp';
import { formatTrialWhen } from '@/lib/trial-when';

const startsAt = new Date('2026-12-08T14:00:00.000Z'); // Tue 8 Dec 2026, 17:00 Riyadh
const input = {
  parentName: 'سارة العتيبي', childName: 'ليان', programName: 'Bricks Challenge',
  startsAt, meetUrl: 'https://meet.google.com/abc-defg-hij',
};

describe('whatsappPhone', () => {
  it.each([
    ['0551234567', '966551234567'],
    ['551234567', '966551234567'],
    ['+966551234567', '966551234567'],
    ['00966551234567', '966551234567'],
    ['966 55 123 4567', '966551234567'],
    ['055-123-4567', '966551234567'],
    ['٠٥٥١٢٣٤٥٦٧', '966551234567'],
    ['+971501234567', '971501234567'],
  ])('%s → %s (international form, digits only)', (raw, digits) => {
    expect(whatsappPhone(raw)).toBe(digits);
  });

  it.each([null, '', 'abc', '12345', '0412345678'])('rejects unusable numbers: %s', (raw) => {
    expect(whatsappPhone(raw)).toBeNull();
  });
});

describe('trialWhatsAppMessage', () => {
  it('has the child, programme, Riyadh date and time in Arabic, and the Meet link', () => {
    const text = trialWhatsAppMessage(input);
    expect(text).toContain('ليان');
    expect(text).toContain('Bricks Challenge');
    expect(text).toContain(formatTrialWhen(startsAt, 'ar'));
    expect(formatTrialWhen(startsAt, 'ar')).toBe('الثلاثاء، ٨ ديسمبر ٢٠٢٦ — ٥:٠٠ م');
    expect(text).toContain('بتوقيت الرياض');
    expect(text).toContain('https://meet.google.com/abc-defg-hij');
    expect(text).toContain('أونلاين عبر Google Meet');
    expect(text.startsWith('السلام عليكم سارة العتيبي،')).toBe(true);
    expect(text).not.toContain(startsAt.toISOString());
  });

  it('promises the link later when the trial has no Meet link yet', () => {
    const text = trialWhatsAppMessage({ ...input, meetUrl: null, parentName: '' });
    expect(text.startsWith('السلام عليكم،')).toBe(true);
    expect(text).toContain('سنرسل لكم رابط الدخول قبل الموعد');
    expect(text).not.toContain('https://');
  });
});

describe('trialWhatsAppUrl', () => {
  it('opens wa.me with the parent number and the encoded message', () => {
    const url = trialWhatsAppUrl('0551234567', input)!;
    expect(url.startsWith('https://wa.me/966551234567?text=')).toBe(true);
    const text = new URL(url).searchParams.get('text');
    expect(text).toBe(trialWhatsAppMessage(input));
  });

  it('returns null without a usable phone number', () => {
    expect(trialWhatsAppUrl('not a phone', input)).toBeNull();
  });
});
