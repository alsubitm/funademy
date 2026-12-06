import { NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { prisma } from '@/lib/db';
import { getOwnerSession, sameOriginJson } from '@/lib/owner-auth';
import { IMAGE_SLOTS, clearSiteImagesCache, isImageSlot, parseImageUpload, siteImageUrls } from '@/lib/site-images';

export const dynamic = 'force-dynamic';

const json = (body: unknown, status = 200) =>
  NextResponse.json(body, { status, headers: { 'Cache-Control': 'private, no-store' } });
const refresh = () => { try { revalidatePath('/', 'layout'); } catch { /* tests */ } };

export async function GET() {
  if (!await getOwnerSession()) return json({ error: 'unauthorized' }, 401);
  const urls = await siteImageUrls();
  const rows = await prisma.siteImage.findMany({ select: { slot: true, updatedAt: true, bytes: true } }).catch(() => []);
  const meta = new Map(rows.map((r) => [r.slot, r]));
  return json({
    slots: Object.entries(IMAGE_SLOTS).map(([slot, d]) => ({
      slot, label: d.label, url: urls[slot as keyof typeof IMAGE_SLOTS], original: d.fallback,
      changedAt: meta.get(slot)?.updatedAt.toISOString() ?? null, bytes: meta.get(slot)?.bytes ?? null,
    })),
  });
}

/** { slot, dataUrl } — replace a picture (JPEG/PNG/WebP, up to 3 MB). */
export async function POST(req: Request) {
  if (!sameOriginJson(req)) return json({ error: 'forbidden' }, 403);
  if (!await getOwnerSession()) return json({ error: 'unauthorized' }, 401);
  const body = await req.json().catch(() => null);
  if (!isImageSlot(body?.slot)) return json({ error: 'invalid_slot' }, 400);
  const parsed = parseImageUpload(body?.dataUrl);
  if (!parsed.ok) return json({ error: parsed.error }, 400);
  const data = new Uint8Array(parsed.buf);
  await prisma.siteImage.upsert({
    where: { slot: body.slot },
    create: { slot: body.slot, mime: parsed.mime, data, bytes: data.length },
    update: { mime: parsed.mime, data, bytes: data.length },
  });
  await prisma.ownerAuditLog.create({ data: { actor: 'owner', action: 'image.update', target: `image.${body.slot}`, after: `${Math.round(parsed.buf.length / 1024)} KB` } }).catch(() => {});
  clearSiteImagesCache();
  refresh();
  return json({ ok: true });
}

/** { slot } — back to the original picture. */
export async function DELETE(req: Request) {
  if (!sameOriginJson(req)) return json({ error: 'forbidden' }, 403);
  if (!await getOwnerSession()) return json({ error: 'unauthorized' }, 401);
  const body = await req.json().catch(() => null);
  if (!isImageSlot(body?.slot)) return json({ error: 'invalid_slot' }, 400);
  await prisma.siteImage.deleteMany({ where: { slot: body.slot } });
  await prisma.ownerAuditLog.create({ data: { actor: 'owner', action: 'image.reset', target: `image.${body.slot}` } }).catch(() => {});
  clearSiteImagesCache();
  refresh();
  return json({ ok: true });
}
