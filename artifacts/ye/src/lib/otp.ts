import { createHmac, randomInt } from 'crypto';
import type { Prisma } from '@prisma/client';
import { prisma, withDbRetry } from '@/lib/db';
import { adminAlertPhone, ADMIN_ALERT_DAILY_MS, claimAdminAlert } from '@/lib/admin-alerts';
import { allowRate, claimRateWindow } from '@/lib/rate-limit';
import {
  authenticaConfigured,
  sendOtpCapAlertViaAuthentica,
  sendOtpViaAuthentica,
} from '@/lib/smsAuthentica';

/**
 * OTP flow for family login (phone verification).
 *
 * SMS delivery is wired to Authentica (src/lib/smsAuthentica.ts) and goes
 * live purely by AUTHENTICA_API_KEY presence — in ANY environment. Codes
 * are still generated, stored (HMAC), rate-limited, and verified HERE;
 * Authentica only carries them (custom-OTP send).
 *
 * Without the key: production FAILS CLOSED (`sms_not_configured`) so codes
 * are never silently undeliverable, and development returns the code in the
 * API response (devCode) so the flow can be tested end to end; it is never
 * logged. Once the key is set, devCode is suppressed everywhere — the real
 * SMS is the only channel.
 *
 * SMS-pumping guards (every SMS is paid; an attacker can ask for codes to
 * many numbers, not just one), in order:
 *   1. Saudi mobiles only (+9665XXXXXXXX) — the route normalizes, and
 *      requestOtp re-checks so no other caller can reach a foreign number.
 *   2. Per caller IP (clientIp: right-most, non-spoofable entry):
 *      OTP_IP_HOURLY_CAP (default 5/hour) and OTP_IP_DAILY_CAP (20/day).
 *   3. Per phone: MAX_REQUESTS_PER_HOUR (5/hour), unchanged.
 *   4. Global budget for ALL numbers: OTP_DAILY_CAP (default 300 per rolling
 *      24h). Hitting it fires one admin alert a day (ye_admin_alerts row +
 *      SMS to ADMIN_ALERT_PHONE) and shows on the admin KPIs page.
 * Caps 2 and 4 answer `otp_limit` (UI: "too many attempts — contact us on
 * WhatsApp"); cap 3 keeps `rate_limited` ("try again in an hour").
 * Other SMS senders (low-balance and DB-outage alerts) only ever text the
 * fixed admin number and are already limited to one per day/hour, so they
 * are not pumping vectors and stay outside this budget (the DB-outage alert
 * cannot read a DB-backed budget anyway).
 */

const OTP_TTL_MS = 5 * 60 * 1000; // 5 minutes
const MAX_REQUESTS_PER_HOUR = 5;
const MAX_VERIFY_ATTEMPTS = 5;
const IS_PROD = process.env.NODE_ENV === 'production';
const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

/** Shared rate-window key of the global daily OTP SMS budget. */
export const OTP_GLOBAL_KEY = 'otp:global';
/** ye_admin_alerts key fired (once a day) when the global budget runs out. */
export const OTP_DAILY_CAP_ALERT_KEY = 'otp_daily_cap';

/** Positive integer from env, else the default (unset/0/invalid → default). */
function envCap(name: string, fallback: number): number {
  const n = Number(process.env[name]);
  return Number.isInteger(n) && n >= 1 ? n : fallback;
}
export const otpDailyCap = () => envCap('OTP_DAILY_CAP', 300);
export const otpIpHourlyCap = () => envCap('OTP_IP_HOURLY_CAP', 5);
export const otpIpDailyCap = () => envCap('OTP_IP_DAILY_CAP', 20);

const SAUDI_MOBILE = /^\+9665\d{8}$/;

// Keyed HMAC (not a plain fast hash) so stored codes cannot be brute-forced
// offline without the server secret.
function otpSecret(): string {
  const v = process.env.SESSION_SECRET;
  if (v) return v;
  if (IS_PROD) throw new Error('SESSION_SECRET must be set in production');
  return 'ye-dev-secret';
}

const hashCode = (phone: string, code: string) =>
  createHmac('sha256', otpSecret()).update(`${phone}:${code}`).digest('hex');

async function deliverOtp(phone: string, code: string): Promise<boolean> {
  if (authenticaConfigured()) return (await sendOtpViaAuthentica(phone, code)).ok;
  // No provider: dev "delivers" by echoing devCode; production fails closed.
  return !IS_PROD;
}

export type OtpRequestResult =
  | { ok: true; devCode?: string }
  | {
      ok: false;
      error: 'invalid_phone' | 'rate_limited' | 'otp_limit' | 'sms_not_configured' | 'sms_send_failed';
    };

/**
 * One admin alert per day when the global budget is exhausted: the claim
 * row in ye_admin_alerts is the record (admin KPIs page reads it), then an
 * SMS to the admin. Never throws — a failure here must not change the
 * caller's answer.
 */
async function alertOtpDailyCapReached(): Promise<void> {
  try {
    if (!(await claimAdminAlert(OTP_DAILY_CAP_ALERT_KEY, ADMIN_ALERT_DAILY_MS))) return;
    console.warn(
      `[otp] global daily SMS cap reached (${otpDailyCap()} per 24h) — OTP sending paused; possible SMS pumping`,
    );
    if (authenticaConfigured() && !(await sendOtpCapAlertViaAuthentica(adminAlertPhone())).ok) {
      console.error('[otp] daily-cap admin alert SMS failed');
    }
  } catch (e) {
    console.error('[otp] daily-cap alert error:', e instanceof Error ? e.message : String(e));
  }
}

/**
 * Issue and send a login code. `ip` is the caller's clientIp(); pass it from
 * every public route (the per-IP caps only apply when it is given).
 */
export async function requestOtp(
  phone: string,
  opts: { ip?: string } = {},
): Promise<OtpRequestResult> {
  if (!SAUDI_MOBILE.test(phone)) return { ok: false, error: 'invalid_phone' };
  const configured = authenticaConfigured();
  const code = String(randomInt(100000, 1000000));

  // Per-IP caps first: cheap, and they bound how many numbers one caller
  // can make us text. Every attempt counts, including ones later refused.
  if (opts.ip !== undefined) {
    const allowed =
      (await allowRate(`otp:ip:h:${opts.ip}`, otpIpHourlyCap(), HOUR_MS)) &&
      (await allowRate(`otp:ip:d:${opts.ip}`, otpIpDailyCap(), DAY_MS));
    if (!allowed) return { ok: false, error: 'otp_limit' };
  }

  // Count + insert are atomic per phone (advisory lock), so concurrent
  // requests cannot exceed the cap. The row is created BEFORE delivery, so
  // EVERY attempt — including failed sends — consumes the hourly quota:
  // provider calls are hard-capped at MAX_REQUESTS_PER_HOUR per phone.
  // The global slot is claimed in the SAME transaction, after the per-phone
  // check: a refused request leaves the phone's current code valid, and a
  // rolled-back attempt gives its slot back.
  const created = await withDbRetry(() => prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`otp:${phone}`}))`;
    const hourAgo = new Date(Date.now() - HOUR_MS);
    const recent = await tx.otpCode.count({ where: { phone, createdAt: { gte: hourAgo } } });
    if (recent >= MAX_REQUESTS_PER_HOUR) return 'rate_limited' as const;
    if (!(await claimRateWindow(tx, OTP_GLOBAL_KEY, otpDailyCap(), DAY_MS))) {
      return 'global_cap' as const;
    }
    await tx.otpCode.updateMany({ where: { phone, consumed: false }, data: { consumed: true } });
    return tx.otpCode.create({
      data: { phone, codeHash: hashCode(phone, code), expiresAt: new Date(Date.now() + OTP_TTL_MS) },
    });
  }), { operation: 'otp-request', kind: 'transaction' });
  if (created === 'rate_limited') return { ok: false, error: 'rate_limited' };
  if (created === 'global_cap') {
    await alertOtpDailyCapReached();
    return { ok: false, error: 'otp_limit' };
  }

  // Deliver AFTER persisting: a provider timeout is an UNKNOWN outcome, not
  // proof of non-delivery — if the SMS still arrives late, its code must
  // verify. verifyOtp checks the latest unconsumed row, so after a retry
  // the newest SMS always wins (standard "use the latest code" UX).
  const delivered = await deliverOtp(phone, code);
  // Record the provider outcome (only when a real provider was called) so
  // the admin dashboard can surface recent delivery failures. Best-effort:
  // a stats write must never break the login flow.
  if (configured) {
    await prisma.otpCode
      .update({ where: { id: created.id }, data: { delivered } })
      .catch(() => {});
    // Out-of-band low-balance admin alert (dedup'd to once/24h in the DB).
    // Fire-and-forget: never awaited, never allowed to affect login.
    void import('@/lib/smsBalanceAlert')
      .then((m) => m.maybeSendLowBalanceAlert())
      .catch(() => {});
  }
  if (!delivered) {
    // Distinguish "provider down/rejected" (retryable) from "never set up".
    return { ok: false, error: configured ? 'sms_send_failed' : 'sms_not_configured' };
  }

  // devCode only while NO real channel exists: once a real SMS went out,
  // echoing the code in the API response would defeat the whole check.
  return !configured && !IS_PROD ? { ok: true, devCode: code } : { ok: true };
}

export type OtpVerifyResult = 'ok' | 'invalid' | 'expired' | 'too_many_attempts';

/**
 * Check the latest unconsumed code. With `consume: false` the code stays
 * usable (used to ask a new family for the parent name after a valid code,
 * without burning it).
 */
export async function verifyOtp(
  phone: string,
  code: string,
  opts: { consume: boolean } = { consume: true },
): Promise<OtpVerifyResult> {
  return withDbRetry(
    () => prisma.$transaction((tx) => verifyOtpInTx(tx, phone, code, opts)),
    { operation: 'otp-verify', kind: 'transaction' },
  );
}

export async function verifyOtpInTx(
  tx: Prisma.TransactionClient,
  phone: string,
  code: string,
  opts: { consume: boolean } = { consume: true },
): Promise<OtpVerifyResult> {
  // Serialize issuance and verification, including failed attempts, for this recipient.
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`otp:${phone}`}))`;
  const record = await tx.otpCode.findFirst({
    where: { phone },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
  });
  if (!record || record.consumed) return 'invalid';
  if (record.expiresAt <= new Date()) return 'expired';
  if (record.attempts >= MAX_VERIFY_ATTEMPTS) return 'too_many_attempts';

  if (record.codeHash !== hashCode(phone, code)) {
    await tx.otpCode.update({ where: { id: record.id }, data: { attempts: { increment: 1 } } });
    return 'invalid';
  }
  if (opts.consume) {
    const claimed = await tx.otpCode.updateMany({
      where: { id: record.id, consumed: false, expiresAt: { gt: new Date() }, attempts: { lt: MAX_VERIFY_ATTEMPTS } },
      data: { consumed: true },
    });
    if (claimed.count !== 1) return 'invalid';
  }
  return 'ok';
}
