import { NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { prisma } from '@/lib/db';
import { getOwnerSession, sameOriginJson } from '@/lib/owner-auth';
import { parseReview } from '@/lib/owner-reviews';

export const dynamic = 'force-dynamic';

const json = (body: unknown, status = 200) =>
  NextResponse.json(body, { status, headers: { 'Cache-Control': 'private, no-store' } });

async function guard(req?: Request) {
  if (req && !sameOriginJson(req)) return json({ error: 'forbidden' }, 403);
  if (!await getOwnerSession()) return json({ error: 'unauthorized' }, 401);
  return null;
}
const refresh = () => { try { revalidatePath('/'); revalidatePath('/en'); } catch { /* tests */ } };
const log = (action: string, target: string, before: unknown, after: unknown) =>
  prisma.ownerAuditLog.create({ data: { actor: 'owner', action, target, before: before ?? undefined, after: after ?? undefined } }).catch(() => {});

export async function GET() {
  const denied = await guard();
  if (denied) return denied;
  const rows = await prisma.testimonial.findMany({ orderBy: [{ position: 'asc' }, { id: 'asc' }] });
  return json({ reviews: rows });
}

/** Add a review. */
export async function POST(req: Request) {
  const denied = await guard(req);
  if (denied) return denied;
  const parsed = parseReview(await req.json().catch(() => null), false);
  if (!parsed.ok) return json({ error: parsed.error }, 400);
  const v = parsed.value;
  const row = await prisma.testimonial.create({ data: {
    nameAr: v.nameAr!, name: v.name ?? '', area: v.area ?? '', programAr: v.programAr ?? '', programEn: v.programEn ?? '',
    quoteAr: v.quoteAr!, quoteEn: v.quoteEn ?? '', stars: v.stars ?? 5, published: v.published ?? false, position: v.position ?? 0,
  } });
  await log('review.create', `review.${row.id}`, null, row.nameAr);
  refresh();
  return json({ ok: true, id: row.id });
}

/** { id, ...fields } — edit, publish/hide or reorder. */
export async function PATCH(req: Request) {
  const denied = await guard(req);
  if (denied) return denied;
  const body = await req.json().catch(() => null);
  const id = Number(body?.id);
  if (!Number.isSafeInteger(id) || id <= 0) return json({ error: 'invalid_input' }, 400);
  const parsed = parseReview(body, true);
  if (!parsed.ok) return json({ error: parsed.error }, 400);
  const before = await prisma.testimonial.findUnique({ where: { id } });
  if (!before) return json({ error: 'not_found' }, 404);
  await prisma.testimonial.update({ where: { id }, data: parsed.value });
  await log('review.update', `review.${id}`, before.published ? 'منشور' : 'مخفي', (parsed.value.published ?? before.published) ? 'منشور' : 'مخفي');
  refresh();
  return json({ ok: true });
}

export async function DELETE(req: Request) {
  const denied = await guard(req);
  if (denied) return denied;
  const id = Number((await req.json().catch(() => null))?.id);
  if (!Number.isSafeInteger(id) || id <= 0) return json({ error: 'invalid_input' }, 400);
  const before = await prisma.testimonial.findUnique({ where: { id } });
  if (!before) return json({ error: 'not_found' }, 404);
  await prisma.testimonial.delete({ where: { id } });
  await log('review.delete', `review.${id}`, before.nameAr, null);
  refresh();
  return json({ ok: true });
}
