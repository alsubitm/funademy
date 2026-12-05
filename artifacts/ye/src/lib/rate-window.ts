/**
 * DB-backed sliding-window limiter, with no Node built-ins, so background
 * maintenance (lib/maintenance.ts, reachable from instrumentation.ts) can use
 * it. lib/rate-limit.ts re-exports these and adds clientIp(), which needs
 * node:net and must stay out of the instrumentation bundle.
 */
import type { Prisma } from '@prisma/client';
import { prisma, withDbRetry } from '@/lib/db';

type RawQueryClient = Pick<Prisma.TransactionClient, '$queryRaw'>;

const validLimit = (max: number, windowMs: number) =>
  Number.isInteger(max) && max >= 1 && Number.isFinite(windowMs) && windowMs >= 1;

/**
 * Atomic sliding-window claim in one DB round trip. PostgreSQL's ON CONFLICT
 * row lock re-evaluates the array against the latest committed row, unlike a
 * count CTE after an advisory lock (which can use a stale statement snapshot).
 * Storage is bounded by max timestamps per key, not a growing row per hit.
 * Old hit rows seed new windows during the rollout so live quotas do not reset.
 *
 * Takes any client so a caller can claim INSIDE its own transaction (the
 * claim then rolls back with it). Throws on database errors; allowRate is the
 * fail-closed wrapper for standalone use.
 */
export async function claimRateWindow(
  db: RawQueryClient,
  key: string,
  max: number,
  windowMs: number,
): Promise<boolean> {
  if (!validLimit(max, windowMs)) return false;
  const rows = await db.$queryRaw<{ key: string }[]>`
    INSERT INTO ye_rate_limit_windows AS w (key, hits, "expiresAt")
    SELECT ${key}, seed.hits || ARRAY[statement_timestamp()::timestamp],
      statement_timestamp() + ${windowMs} * INTERVAL '1 millisecond'
    FROM (SELECT ARRAY(
      SELECT at FROM ye_rate_limit_hits
      WHERE key = ${key} AND at > statement_timestamp() - ${windowMs} * INTERVAL '1 millisecond'
      ORDER BY at DESC LIMIT ${max}
    ) AS hits) seed
    WHERE cardinality(seed.hits) < ${max}
    ON CONFLICT (key) DO UPDATE SET
      hits = ARRAY(SELECT h FROM unnest(w.hits) h
        WHERE h > statement_timestamp() - ${windowMs} * INTERVAL '1 millisecond')
        || ARRAY[statement_timestamp()::timestamp],
      "expiresAt" = statement_timestamp() + ${windowMs} * INTERVAL '1 millisecond'
    WHERE cardinality(ARRAY(SELECT h FROM unnest(w.hits) h
      WHERE h > statement_timestamp() - ${windowMs} * INTERVAL '1 millisecond')) < ${max}
    RETURNING key
  `;
  return rows.length === 1;
}

export async function allowRate(key: string, max: number, windowMs: number): Promise<boolean> {
  if (!validLimit(max, windowMs)) return false;
  try {
    return await withDbRetry(() => claimRateWindow(prisma, key, max, windowMs), {
      operation: 'rate-limit-claim',
      kind: 'transaction',
    });
  } catch (e) {
    console.error('[rate-limit] check failed, rejecting request:', e);
    return false;
  }
}
