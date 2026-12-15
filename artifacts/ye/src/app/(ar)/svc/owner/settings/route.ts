import { NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { getOwnerSession, sameOriginJson } from '@/lib/owner-auth';
import {
  SETTING_DEFS, SETTING_GROUPS, SETTING_KEYS, defaultSettings, getSiteSettings, updateSiteSettings,
} from '@/lib/site-settings';
import { prisma } from '@/lib/db';

export const dynamic = 'force-dynamic';

const json = (body: unknown, status = 200) =>
  NextResponse.json(body, { status, headers: { 'Cache-Control': 'private, no-store' } });

/** Every setting with its label, type, current value, default, and whether it was changed. */
export async function GET() {
  if (!await getOwnerSession()) return json({ error: 'unauthorized' }, 401);
  const [values, stored] = await Promise.all([
    getSiteSettings(),
    prisma.siteSetting.findMany({ select: { key: true, updatedAt: true } }).catch(() => []),
  ]);
  const defaults = defaultSettings();
  const changedAt = new Map(stored.map((s) => [s.key, s.updatedAt.toISOString()]));
  return json({
    groups: SETTING_GROUPS,
    settings: SETTING_KEYS.map((key) => {
      const d = SETTING_DEFS[key] as { group: string; label: string; help?: string; kind: string; min?: number; max?: number; options?: readonly { value: string; label: string }[] };
      return {
        key, group: d.group, label: d.label, help: d.help ?? null, kind: d.kind, min: d.min ?? null, max: d.max ?? null, options: d.options ?? null,
        value: values[key], default: defaults[key], changedAt: changedAt.get(key) ?? null,
      };
    }),
  });
}

/** { changes: { key: value | null } } — null resets to the default. All valid, or nothing saved. */
export async function PATCH(req: Request) {
  if (!sameOriginJson(req)) return json({ error: 'forbidden' }, 403);
  if (!await getOwnerSession()) return json({ error: 'unauthorized' }, 401);
  let body;
  try { body = await req.json(); } catch { return json({ error: 'invalid_json' }, 400); }
  if (!body || typeof body.changes !== 'object' || body.changes === null || Array.isArray(body.changes)) {
    return json({ error: 'invalid_input' }, 400);
  }
  try {
    const r = await updateSiteSettings(body.changes, 'owner');
    if (!r.ok) return json({ error: 'invalid_values', fields: r.errors }, 400);
    // Pages are cached for up to 5 minutes; refresh them now so visitors see the change.
    if (r.changed.length > 0) {
      try { revalidatePath('/', 'layout'); } catch { /* outside a request (tests) */ }
    }
    return json({ ok: true, changed: r.changed.map((c) => c.key) });
  } catch {
    return json({ error: 'service_unavailable' }, 503);
  }
}
