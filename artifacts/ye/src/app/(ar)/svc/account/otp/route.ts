import { NextRequest, NextResponse } from 'next/server';
import { normalizeSaudiPhone } from '@/lib/family-auth';
import { requestOtp } from '@/lib/otp';
import { clientIp } from '@/lib/rate-limit';

export const dynamic = 'force-dynamic';

const STATUS: Record<string, number> = {
  invalid_phone: 400,
  rate_limited: 429,
  otp_limit: 429,
  sms_send_failed: 502,
};

/**
 * Step 1 — request an OTP code for a Saudi mobile number. Only +9665…
 * numbers are accepted; per-IP, per-phone and global daily SMS caps apply
 * (see src/lib/otp.ts).
 */
export async function POST(req: NextRequest) {
  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'invalid_json' }, { status: 400 });
  }
  const phone = normalizeSaudiPhone(String(body.phone ?? ''));
  if (!phone) return NextResponse.json({ error: 'invalid_phone' }, { status: 400 });

  const result = await requestOtp(phone, { ip: clientIp(req) });
  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: STATUS[result.error] ?? 503 });
  }

  // Note: no account-existence hint here — whether the family is new is only
  // revealed after the OTP is verified (see /svc/account/verify).
  return NextResponse.json({
    sent: true,
    // Dev only — stripped in production (see src/lib/otp.ts integration point).
    ...(result.devCode ? { devCode: result.devCode } : {}),
  });
}
