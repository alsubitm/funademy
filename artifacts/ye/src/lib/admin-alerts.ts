import { prisma } from '@/lib/db';
import { WHATSAPP_NUMBER } from '@/lib/constants';

/**
 * Out-of-band admin alerts share ye_admin_alerts: one row per alert key,
 * sent_at = when that alert last fired. Used by the low-SMS-balance alert
 * and the OTP daily-cap alert.
 */

export const ADMIN_ALERT_DAILY_MS = 24 * 60 * 60 * 1000;

/** ADMIN_ALERT_PHONE env override, defaulting to the business number. */
export function adminAlertPhone(): string {
  const env = process.env.ADMIN_ALERT_PHONE?.trim();
  if (env) return env.startsWith('+') ? env : `+${env}`;
  return `+${WHATSAPP_NUMBER}`;
}

/**
 * Atomically claim the right to fire alert `key`: inserts the row, or
 * refreshes sent_at only when the previous alert is older than the cooldown
 * (INSERT ... ON CONFLICT ... WHERE), so concurrent requests and several
 * server instances can never double-fire. Take the claim BEFORE sending —
 * a failed send then waits out the cooldown instead of retrying paid calls.
 * Returns true iff this caller won the claim.
 */
export async function claimAdminAlert(
  key: string,
  cooldownMs: number,
  now: Date = new Date(),
): Promise<boolean> {
  const cutoff = new Date(now.getTime() - cooldownMs);
  const rows = await prisma.$queryRaw<{ key: string }[]>`
    INSERT INTO ye_admin_alerts (key, sent_at)
    VALUES (${key}, ${now})
    ON CONFLICT (key) DO UPDATE SET sent_at = ${now}
    WHERE ye_admin_alerts.sent_at < ${cutoff}
    RETURNING key
  `;
  return rows.length > 0;
}
