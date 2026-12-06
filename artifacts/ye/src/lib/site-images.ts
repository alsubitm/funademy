/**
 * Pictures the owner replaces from the owner panel (ye_site_images), served by
 * GET /media/<slot>. Only real JPEG / PNG / WebP files are accepted: the type
 * is detected from the file's first bytes, never trusted from the browser.
 */
import { prisma } from '@/lib/db';

export const IMAGE_SLOTS = {
  'home.hero': { label: 'الصورة الرئيسية أعلى الصفحة الرئيسية', fallback: '/v3/casual-hero.webp' },
  'home.school': { label: 'صورة قسم المدارس', fallback: '/v3/casual-school.webp' },
  'home.mini': { label: 'صورة «الاختراع الصغير»', fallback: '/v3/mini-invention.webp' },
  'social.share': { label: 'الصورة التي تظهر عند مشاركة رابط الموقع (واتساب وغيره)', fallback: '/og-default.jpg' },
} as const;
export type ImageSlot = keyof typeof IMAGE_SLOTS;
export const isImageSlot = (s: unknown): s is ImageSlot => typeof s === 'string' && s in IMAGE_SLOTS;
export const MAX_IMAGE_BYTES = 3 * 1024 * 1024;

/** MIME type from the file signature, or null when it is not an allowed picture. */
export function detectImageMime(buf: Buffer): 'image/jpeg' | 'image/png' | 'image/webp' | null {
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg';
  if (buf.length >= 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  if (buf.length >= 12 && buf.subarray(0, 4).toString('ascii') === 'RIFF' && buf.subarray(8, 12).toString('ascii') === 'WEBP') return 'image/webp';
  return null;
}

/** Decodes `data:image/...;base64,...` (or bare base64) and validates it. */
export function parseImageUpload(dataUrl: unknown): { ok: true; buf: Buffer; mime: string } | { ok: false; error: string } {
  if (typeof dataUrl !== 'string' || dataUrl.length > Math.ceil(MAX_IMAGE_BYTES * 1.4) + 100) return { ok: false, error: 'too_large' };
  const b64 = dataUrl.replace(/^data:[^;,]*;base64,/, '');
  if (!/^[A-Za-z0-9+/]+=*$/.test(b64)) return { ok: false, error: 'invalid_image' };
  const buf = Buffer.from(b64, 'base64');
  if (buf.length === 0) return { ok: false, error: 'invalid_image' };
  if (buf.length > MAX_IMAGE_BYTES) return { ok: false, error: 'too_large' };
  const mime = detectImageMime(buf);
  if (!mime) return { ok: false, error: 'not_an_image' };
  return { ok: true, buf, mime };
}

const CACHE_MS = 30_000;
let cache: { at: number; versions: Partial<Record<ImageSlot, number>> } | null = null;
export function clearSiteImagesCache() { cache = null; }

/** Public URL per slot: the uploaded picture (versioned) or the code's default picture. Never throws. */
export async function siteImageUrls(): Promise<Record<ImageSlot, string>> {
  if (!cache || Date.now() - cache.at > CACHE_MS) {
    try {
      const rows = await prisma.siteImage.findMany({ select: { slot: true, updatedAt: true } });
      const versions: Partial<Record<ImageSlot, number>> = {};
      for (const r of rows) if (isImageSlot(r.slot)) versions[r.slot] = r.updatedAt.getTime();
      cache = { at: Date.now(), versions };
    } catch {
      return Object.fromEntries(Object.entries(IMAGE_SLOTS).map(([k, v]) => [k, v.fallback])) as Record<ImageSlot, string>;
    }
  }
  const v = cache.versions;
  return Object.fromEntries(
    (Object.keys(IMAGE_SLOTS) as ImageSlot[]).map((k) => [k, v[k] ? `/media/${k}?v=${v[k]}` : IMAGE_SLOTS[k].fallback]),
  ) as Record<ImageSlot, string>;
}
