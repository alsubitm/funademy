/**
 * Site settings the owner changes from the owner panel (/owner) — no Replit,
 * no publish. Stored in ye_site_settings; any key not stored uses the default
 * below (today's values), so an empty table changes nothing.
 *
 * Reads are cached for 30 seconds per server instance and NEVER throw: if the
 * database is unreachable (or during `next build`), the defaults are used.
 */
import { prisma } from '@/lib/db';
import {
  SETTING_DEFS, SETTING_KEYS, defaultSettings, isSettingKey, validateSetting,
  type SettingKey, type SiteSettings,
} from '@/lib/site-settings-defs';

export * from '@/lib/site-settings-defs';

type Def = { default: () => string | number | boolean };

const CACHE_MS = 30_000;
/** Cached STORED overrides only; defaults are recomputed on every read (some follow env vars). */
let cache: { at: number; overrides: Partial<Record<SettingKey, string | number | boolean>> } | null = null;

export function clearSiteSettingsCache() {
  cache = null;
}

async function storedOverrides(): Promise<Partial<Record<SettingKey, string | number | boolean>> | null> {
  if (cache && Date.now() - cache.at < CACHE_MS) return cache.overrides;
  try {
    const rows = await prisma.siteSetting.findMany();
    const overrides: Partial<Record<SettingKey, string | number | boolean>> = {};
    for (const row of rows) {
      if (!isSettingKey(row.key)) continue;
      const v = validateSetting(row.key, row.value);
      if (v.ok) overrides[row.key] = v.value; // a stored value that no longer validates falls back to the default
    }
    cache = { at: Date.now(), overrides };
    return overrides;
  } catch {
    return null; // database unreachable: defaults, not cached
  }
}

/** Current settings (defaults + stored overrides). Never throws. */
export async function getSiteSettings(): Promise<SiteSettings> {
  const overrides = await storedOverrides();
  return { ...defaultSettings(), ...(overrides ?? {}) } as SiteSettings;
}

export type SettingChange = { key: SettingKey; before: unknown; after: unknown };

/**
 * Saves several settings at once (all valid, or nothing saved) and records each
 * change in the owner audit log. `null` resets a setting to its default.
 */
export async function updateSiteSettings(
  changes: Record<string, unknown>,
  actor: string,
): Promise<{ ok: true; changed: SettingChange[] } | { ok: false; errors: Record<string, string> }> {
  const errors: Record<string, string> = {};
  const clean: { key: SettingKey; value: string | number | boolean | null }[] = [];
  for (const [key, raw] of Object.entries(changes)) {
    if (!isSettingKey(key)) { errors[key] = 'unknown_setting'; continue; }
    if (raw === null) { clean.push({ key, value: null }); continue; }
    const v = validateSetting(key, raw);
    if (!v.ok) errors[key] = v.error;
    else clean.push({ key, value: v.value });
  }
  if (Object.keys(errors).length > 0 || clean.length === 0) return { ok: false, errors: Object.keys(errors).length ? errors : { _: 'nothing_to_save' } };

  clearSiteSettingsCache();
  const before = await getSiteSettings();
  const changed: SettingChange[] = [];
  await prisma.$transaction(async (tx) => {
    for (const { key, value } of clean) {
      const after = value === null ? (SETTING_DEFS[key] as Def).default() : value;
      if (after === before[key]) continue;
      if (value === null) await tx.siteSetting.deleteMany({ where: { key } });
      else await tx.siteSetting.upsert({ where: { key }, create: { key, value, updatedBy: actor }, update: { value, updatedBy: actor } });
      await tx.ownerAuditLog.create({ data: { actor, action: value === null ? 'setting.reset' : 'setting.update', target: key, before: before[key], after } });
      changed.push({ key, before: before[key], after });
    }
  });
  clearSiteSettingsCache();
  return { ok: true, changed };
}
