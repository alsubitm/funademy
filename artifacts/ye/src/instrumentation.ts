/**
 * Next.js instrumentation — runs once when the server process starts.
 *
 * Starts a periodic in-process maintenance timer (stale-payment sweep that
 * releases seats held by abandoned checkouts, retention, NELC outbox, trial
 * reminders). On autoscale the timer only fires while an instance is awake,
 * so GET /svc/status — pinged by an external uptime monitor — drives the
 * same work (see lib/maintenance.ts). Checkout also sweeps opportunistically,
 * and POST /svc/pay/sweep remains available for external cron pingers.
 *
 * BUNDLING: no static imports of Node built-ins or next/headers here or in
 * anything this file imports; load server modules with dynamic import().
 */

const SWEEP_INTERVAL_MS = 10 * 60_000; // every 10 minutes
const INITIAL_DELAY_MS = 60_000; // let the server settle before first sweep

declare global {
  // eslint-disable-next-line no-var
  var __yeSweepTimer: NodeJS.Timeout | undefined;
}

export async function register() {
  // Only in the Node.js server runtime — never in edge/browser bundles,
  // never during `next build`, never inside the vitest suite.
  if (process.env.NEXT_RUNTIME !== 'nodejs') return;
  if (process.env.NEXT_PHASE === 'phase-production-build') return;
  if (process.env.VITEST) return;

  // Guard against duplicate timers on dev-server hot reloads.
  if (globalThis.__yeSweepTimer) return;

  // One-time legacy cutover (Aug 2026): if this database still keeps its data
  // in the old dedicated "ye" schema (production, before its first publish of
  // the public-schema build), move everything into public BEFORE any feature
  // code touches the DB. Instant no-op afterwards.
  //
  // FAIL-CLOSED: once legacy data is positively detected, a failed or aborted
  // cutover must NOT let the server come up — the new Prisma client only sees
  // the public schema, so serving would show families an empty site while the
  // real data sits invisible in "ye". A refused boot is visible (deploy fails,
  // previous release keeps running) and recoverable; silent empty data is not.
  {
    const { prisma } = await import('@/lib/db');
    const { hasLegacyYeSchema, migrateYeSchemaToPublic } = await import('@/lib/migrate-ye-schema');
    let legacy = false;
    try {
      legacy = await hasLegacyYeSchema(prisma);
    } catch (e) {
      // Probe failed — DB unreachable. Nothing data-destructive at stake yet;
      // keep the long-standing boot behavior for DB outages (pages error
      // visibly, static pages still serve) instead of crash-looping the site.
      console.error('[legacy-schema-migration] could not probe for legacy "ye" schema (DB unreachable?):', e);
    }
    if (legacy) {
      const res = await migrateYeSchemaToPublic(prisma); // unexpected errors propagate → boot fails
      if ('aborted' in res && res.aborted) {
        const detail =
          `conflicts (rows on both sides): [${res.conflicts.join(', ')}]; ` +
          `orphans with rows: [${res.orphansWithRows.join(', ')}]`;
        console.error(`[legacy-schema-migration] FATAL: cutover aborted — ${detail}. Refusing to start.`);
        throw new Error(
          `[legacy-schema-migration] one-time ye→public cutover aborted (${detail}). ` +
            `Legacy data was left untouched in the "ye" schema; resolve the listed tables manually ` +
            `(or clear the conflicting public rows) and redeploy.`,
        );
      }
      console.log('[legacy-schema-migration] result:', JSON.stringify(res));
    }
  }

  // Encrypt any children's national IDs still stored as plain text BEFORE
  // serving (lookups compare encrypted values). Never blocks the boot: on
  // failure the maintenance pass retries every 10 minutes.
  {
    const { prisma } = await import('@/lib/db');
    const { sealAllLegacyNationalIds } = await import('@/lib/national-id-migrate');
    await sealAllLegacyNationalIds(prisma);
  }

  // The jobs themselves live in lib/maintenance.ts, shared with GET
  // /svc/status (pinged by the external uptime monitor). A DB-backed limiter
  // there keeps all triggers on all instances to one pass per window.
  const { runMaintenanceOnce } = await import('@/lib/maintenance');
  const runSweep = () => {
    void runMaintenanceOnce();
  };

  const timer = setInterval(runSweep, SWEEP_INTERVAL_MS);
  timer.unref?.(); // never keep the process alive just for the sweep
  globalThis.__yeSweepTimer = timer;

  const kickoff = setTimeout(runSweep, INITIAL_DELAY_MS);
  kickoff.unref?.();

  console.log('[maintenance] periodic maintenance scheduled (every 10 min, at most once per 9 min across instances)');
}
