import { NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import { getOwnerSession, sameOriginJson } from '@/lib/owner-auth';
import { PROGRAM_LIST_FIELDS, PROGRAM_TEXT_FIELDS, parseProgramEdit } from '@/lib/owner-programs';
import { revalidatePrograms } from '@/lib/revalidate-programs';

export const dynamic = 'force-dynamic';

const json = (body: unknown, status = 200) =>
  NextResponse.json(body, { status, headers: { 'Cache-Control': 'private, no-store' } });
const SELECT = {
  id: true, slug: true, kitCode: true, ageMin: true, ageMax: true, position: true,
  ...Object.fromEntries([...PROGRAM_TEXT_FIELDS, ...PROGRAM_LIST_FIELDS].map((f) => [f, true])),
} as const;

export async function GET() {
  if (!await getOwnerSession()) return json({ error: 'unauthorized' }, 401);
  const programs = await prisma.program.findMany({ orderBy: { position: 'asc' }, select: SELECT });
  return json({ programs });
}

/** { id, ...fields } — wording, lists and ages of one programme. */
export async function PATCH(req: Request) {
  if (!sameOriginJson(req)) return json({ error: 'forbidden' }, 403);
  if (!await getOwnerSession()) return json({ error: 'unauthorized' }, 401);
  const body = await req.json().catch(() => null);
  const id = Number(body?.id);
  if (!Number.isSafeInteger(id) || id <= 0) return json({ error: 'invalid_input' }, 400);
  const parsed = parseProgramEdit(body);
  if (!parsed.ok) return json({ error: parsed.error }, 400);
  const before = await prisma.program.findUnique({ where: { id }, select: SELECT });
  if (!before) return json({ error: 'not_found' }, 404);
  const ageMin = parsed.value.ageMin ?? before.ageMin;
  const ageMax = parsed.value.ageMax ?? before.ageMax;
  if (ageMin > ageMax) return json({ error: 'invalid_ages' }, 400);

  const changed = Object.entries(parsed.value).filter(([k, v]) => JSON.stringify((before as Record<string, unknown>)[k]) !== JSON.stringify(v));
  if (changed.length === 0) return json({ ok: true, changed: 0 });
  await prisma.$transaction([
    prisma.program.update({ where: { id }, data: Object.fromEntries(changed) }),
    ...changed.map(([k, v]) => prisma.ownerAuditLog.create({ data: {
      actor: 'owner', action: 'program.update', target: `program.${before.slug}.${k}`,
      before: (before as Record<string, unknown>)[k] as never, after: v as never,
    } })),
  ]);
  try { revalidatePrograms(); } catch { /* outside a request (tests) */ }
  return json({ ok: true, changed: changed.length });
}
