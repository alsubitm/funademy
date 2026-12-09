/**
 * Background maintenance: chat and abuse-log retention, the stale-payment
 * sweep (releases seats held by unpaid checkouts), renewal grace/pause and
 * reminder SMS, the NELC outbox flush and trial reminder/follow-up delivery.
 *
 * Two triggers share runMaintenanceOnce():
 *  - the in-process timer started by instrumentation.ts, which only fires
 *    while an autoscale instance is awake; and
 *  - GET /svc/status, which an external uptime monitor pings every few
 *    minutes. That keeps an instance awake and drives this work even when
 *    no family is using the site.
 * A DB-backed limiter lets a pass start at most once per window across ALL
 * instances, and a per-process guard stops overlapping passes.
 *
 * BUNDLING: this module is reachable from instrumentation.ts, so it must not
 * statically import Node built-ins, next/headers, or modules that pull them
 * in. Job modules are loaded with dynamic import(). The trial-followup worker
 * is reached over localhost instead of being imported, because its Google
 * connector SDK needs node:child_process, which the instrumentation bundle
 * cannot include.
 */
import { INTERNAL_SWEEP_HEADER, internalSweepToken } from '@/lib/internal-sweep';

/** Shortest gap between two passes, across all instances. The timer ticks every
 * 10 min and the uptime monitor pings every 5 min, so a pass runs about every
 * 10 min while anything is awake. */
export const MAINTENANCE_WINDOW_MS = 9 * 60_000;
/** A pass still marked running after this long is treated as stuck, so one hung
 * provider call cannot stop maintenance on a long-lived instance for good. */
const STUCK_PASS_MS = 30 * 60_000;
const TRIAL_FOLLOWUP_TIMEOUT_MS = 2 * 60_000;

declare global {
  // On globalThis, not module scope: Next can load this module separately for
  // instrumentation and for route handlers in the same process.
  // eslint-disable-next-line no-var
  var __yeMaintenancePass: { startedAt: number } | undefined;
}

/** Limiter key. Development and the published site keep separate windows in
 * case they ever share a database. */
export function maintenanceRateKey(): string {
  return `maintenance:tick:${process.env.REPLIT_DEPLOYMENT ? 'deploy' : 'dev'}`;
}

export type MaintenanceOutcome =
  | { ran: true; failed: string[] }
  | { ran: false; reason: 'in_flight' | 'throttled' | 'error' };

/** POSTs to a server-only /svc route on this instance. Skipped (not failed)
 * without PORT or SESSION_SECRET. */
async function postInternal(path: string, timeoutMs: number): Promise<void> {
  const port = process.env.PORT;
  const token = await internalSweepToken();
  if (!port || !token) return;
  const res = await fetch(`http://127.0.0.1:${port}${path}`, {
    method: 'POST',
    headers: { [INTERNAL_SWEEP_HEADER]: token },
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!res.ok) throw new Error(`${path} returned ${res.status}`);
}

const triggerTrialFollowups = () => postInternal('/svc/trial-followups/sweep', TRIAL_FOLLOWUP_TIMEOUT_MS);

/** Each job is independent: one failing never stops the others. */
const JOBS: ReadonlyArray<{ name: string; run: () => Promise<unknown> }> = [
  // Encrypts any national ID still stored as plain text (normally none after
  // the first boot; catches up if that boot could not reach the database).
  {
    name: 'national-id-seal',
    run: async () => {
      const [{ prisma }, { sealAllLegacyNationalIds }] = await Promise.all([import('@/lib/db'), import('@/lib/national-id-migrate')]);
      return sealAllLegacyNationalIds(prisma);
    },
  },
  // The blog's first articles, once per database (never re-added after staff edit or delete them).
  {
    name: 'blog-starter-articles',
    run: async () => {
      const [{ prisma }, { seedStarterArticles }] = await Promise.all([import('@/lib/db'), import('@/lib/starter-articles-seed')]);
      const { created } = await seedStarterArticles(prisma);
      // This pass runs outside a request, so it cannot clear Next's cache
      // itself; without this the list can look empty for up to 5 minutes.
      if (created) await postInternal('/svc/blog/refresh-index', 30_000);
    },
  },
  {
    name: 'chat-retention',
    run: async () => (await import('@/lib/chat-retention')).purgeExpiredChat(),
  },
  {
    name: 'abuse-retention',
    run: async () => (await import('@/lib/abuse-retention')).sweepAbuseRetention(),
  },
  {
    name: 'payments',
    run: async () => {
      const { sweepStalePayments } = await import('@/lib/pay-core');
      const { settled, expired, errors } = await sweepStalePayments();
      if (settled || expired || errors) {
        console.log(`[payments] periodic sweep: settled=${settled} expired=${expired} errors=${errors}`);
      }
    },
  },
  // Renewals: pause children 7 days after an unpaid month, release the seat
  // 7 days later (enrollment-lapse), and send the 7/3/0-day reminder SMS
  // (renewal-reminders; off without the Authentica key and template).
  {
    name: 'enrollment-lapse',
    run: async () => (await import('@/lib/enrollment-lapse')).runEnrollmentLapse(),
  },
  {
    name: 'renewal-reminders',
    run: async () => (await import('@/lib/renewal-reminders')).sendRenewalReminders(),
  },
  // NELC production outbox: retry pending real-learner statements. No-op
  // outside the published deployment or without production LRS secrets.
  {
    name: 'nelc-outbox',
    run: async () => (await import('@/lib/xapiOutbox')).flushOutboxServer(),
  },
  { name: 'trial-followup', run: triggerTrialFollowups },
];

/**
 * Run every maintenance job once, unless a pass is already running in this
 * process or one started (on any instance) within MAINTENANCE_WINDOW_MS.
 * Never throws: failures are logged and reported in the result.
 */
export async function runMaintenanceOnce(): Promise<MaintenanceOutcome> {
  const now = Date.now();
  const running = globalThis.__yeMaintenancePass;
  if (running && now - running.startedAt < STUCK_PASS_MS) return { ran: false, reason: 'in_flight' };
  if (running) console.warn('[maintenance] previous pass still running after 30 min; starting a new one');

  const pass = { startedAt: now };
  globalThis.__yeMaintenancePass = pass;
  try {
    // rate-window, not rate-limit: clientIp() there needs node:net, which the
    // instrumentation bundle cannot include.
    const { allowRate } = await import('@/lib/rate-window');
    // allowRate also answers false when the database is unreachable.
    if (!(await allowRate(maintenanceRateKey(), 1, MAINTENANCE_WINDOW_MS))) {
      return { ran: false, reason: 'throttled' };
    }
    const failed: string[] = [];
    for (const job of JOBS) {
      try {
        await job.run();
      } catch (e) {
        failed.push(job.name);
        console.error(`[${job.name}] periodic maintenance failed:`, e);
      }
    }
    return { ran: true, failed };
  } catch (e) {
    console.error('[maintenance] pass failed:', e);
    return { ran: false, reason: 'error' };
  } finally {
    // A stuck pass that finishes late must not clear a newer pass's marker.
    if (globalThis.__yeMaintenancePass === pass) globalThis.__yeMaintenancePass = undefined;
  }
}
