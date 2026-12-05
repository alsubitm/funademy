import { NextResponse, after } from 'next/server';
import { prisma } from '@/lib/db';
import { runMaintenanceOnce } from '@/lib/maintenance';

export const dynamic = 'force-dynamic';

const DB_PING_TIMEOUT_MS = 3_000;

/** `SELECT 1` against the database; false on error or after DB_PING_TIMEOUT_MS. */
async function pingDatabase(): Promise<boolean> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<false>((resolve) => {
    timer = setTimeout(() => {
      console.error(`[status] database ping timed out after ${DB_PING_TIMEOUT_MS} ms`);
      resolve(false);
    }, DB_PING_TIMEOUT_MS);
  });
  const ping = prisma.$queryRaw`SELECT 1`.then(
    () => true,
    (e: unknown) => {
      console.error('[status] database ping failed:', e);
      return false;
    },
  );
  try {
    return await Promise.race([ping, timeout]);
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Public uptime check for an external monitor (e.g. UptimeRobot every 5 min).
 * `/healthz` cannot be used for this: the hosting front end reserves it.
 *
 * 200 `{ ok: true, db: true, time }` when the database answers, otherwise 503.
 * No secrets, no personal data, never cached.
 *
 * Each ping also drives background maintenance (seat-hold sweep, trial
 * reminders, NELC outbox, retention) AFTER the response is sent, because an
 * autoscale instance's own timer stops while it sleeps. lib/maintenance.ts
 * limits that to one pass per window across all instances, so frequent pings
 * cost only a cheap database check.
 */
export async function GET() {
  const db = await pingDatabase();
  if (db) {
    try {
      after(async () => {
        try {
          await runMaintenanceOnce();
        } catch (e) {
          console.error('[status] maintenance failed:', e);
        }
      });
    } catch (e) {
      // Scheduling must never turn a healthy answer into an error.
      console.error('[status] could not schedule maintenance:', e);
    }
  }
  return NextResponse.json(
    { ok: db, db, time: new Date().toISOString() },
    { status: db ? 200 : 503, headers: { 'Cache-Control': 'no-store' } },
  );
}
