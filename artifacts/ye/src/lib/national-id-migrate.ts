/**
 * One-time (and self-repeating, idempotent) encryption of national IDs that
 * were stored before lib/national-id-vault.ts existed.
 *
 * Runs at server start (instrumentation.ts) and on every maintenance pass, so
 * a boot that could not reach the database is caught up later. Uses raw SQL on
 * purpose: the Prisma vault hook would decrypt what it reads. Only values that
 * do not yet start with the sealed prefix are touched; each table is one
 * transaction under an advisory lock, so several instances never collide.
 */
import type { PrismaClient } from '@prisma/client';
import { SEALED_PREFIX, loadNationalIdCrypto, nationalIdKeys, sealNationalId } from '@/lib/national-id-vault';

const LOCK_KEY = 778120261206; // app-unique advisory lock id for this job

/** [table, columns] holding national IDs as plain text columns. */
const COLUMNS: [string, string[]][] = [
  ['ye_students', ['nationalId']],
  ['ye_lrn_children', ['nationalId']],
  ['ye_xapi_statements', ['nationalId']],
  ['ye_xapi_prepared_runs', ['nationalId']],
  ['ye_lrn_child_id_corrections', ['oldNationalId', 'newNationalId']],
];

export type SealReport = Record<string, number>;

const sealActor = (statement: unknown): unknown => {
  if (!statement || typeof statement !== 'object' || Array.isArray(statement)) return statement;
  const s = statement as Record<string, unknown>;
  const actor = s.actor as Record<string, unknown> | undefined;
  if (!actor || typeof actor !== 'object') return statement;
  const keys = nationalIdKeys();
  const next = { ...actor };
  for (const f of ['name', 'mbox'] as const) {
    if (typeof actor[f] === 'string' && actor[f] !== '' && !(actor[f] as string).startsWith(SEALED_PREFIX)) {
      next[f] = sealNationalId(actor[f] as string, keys);
    }
  }
  return { ...s, actor: next };
};

export async function sealLegacyNationalIds(db: PrismaClient): Promise<SealReport> {
  await loadNationalIdCrypto();
  const report: SealReport = {};
  const like = `${SEALED_PREFIX}%`;
  const keys = nationalIdKeys();

  for (const [table, cols] of COLUMNS) {
    for (const col of cols) {
      const n = await db.$transaction(async (tx) => {
        await tx.$executeRawUnsafe('SELECT pg_advisory_xact_lock($1::bigint)', LOCK_KEY);
        const rows = await tx.$queryRawUnsafe<{ id: number; v: string }[]>(
          `SELECT id, "${col}" AS v FROM "${table}" WHERE "${col}" IS NOT NULL AND "${col}" <> '' AND "${col}" NOT LIKE $1 LIMIT 500`,
          like,
        );
        for (const r of rows) {
          await tx.$executeRawUnsafe(`UPDATE "${table}" SET "${col}" = $1 WHERE id = $2`, sealNationalId(r.v, keys), r.id);
        }
        return rows.length;
      });
      if (n > 0) report[`${table}.${col}`] = n;
    }
  }

  // Outbox: the column and the actor inside the stored statement.
  const outbox = await db.$transaction(async (tx) => {
    await tx.$executeRawUnsafe('SELECT pg_advisory_xact_lock($1::bigint)', LOCK_KEY);
    const rows = await tx.$queryRawUnsafe<{ id: number; v: string; statement: unknown }[]>(
      `SELECT id, "nationalId" AS v, statement FROM "ye_xapi_outbox"
        WHERE "nationalId" NOT LIKE $1
           OR (statement->'actor'->>'name') NOT LIKE $1
           OR (statement->'actor'->>'mbox') NOT LIKE $1
        LIMIT 500`,
      like,
    );
    for (const r of rows) {
      await tx.$executeRawUnsafe(
        `UPDATE "ye_xapi_outbox" SET "nationalId" = $1, statement = $2::jsonb WHERE id = $3`,
        sealNationalId(r.v, keys),
        JSON.stringify(sealActor(r.statement)),
        r.id,
      );
    }
    return rows.length;
  });
  if (outbox > 0) report['ye_xapi_outbox'] = outbox;
  return report;
}

/** Runs until nothing is left (batches of 500); never throws. */
export async function sealAllLegacyNationalIds(db: PrismaClient): Promise<SealReport> {
  const total: SealReport = {};
  try {
    for (let round = 0; round < 50; round++) {
      const r = await sealLegacyNationalIds(db);
      if (Object.keys(r).length === 0) break;
      for (const [k, n] of Object.entries(r)) total[k] = (total[k] ?? 0) + n;
    }
    if (Object.keys(total).length > 0) console.log('[national-id] encrypted stored IDs:', JSON.stringify(total));
  } catch (e) {
    console.error('[national-id] could not encrypt stored IDs (will retry on the next maintenance pass):', e);
  }
  return total;
}
