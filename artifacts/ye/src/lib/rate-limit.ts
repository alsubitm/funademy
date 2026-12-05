import type { Prisma } from '@prisma/client';
import { BlockList, isIP } from 'node:net';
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

// ——————————————————————— Client IP (rate-limit identity) ———————————————————————
//
// Why not the FIRST X-Forwarded-For entry: Google's front end APPENDS to the
// header and keeps whatever the client sent, so the left side is written by
// the caller. Sending "X-Forwarded-For: 1.2.3.4" used to give an attacker a
// fresh rate-limit key on every request.
//
// What production receives (checked 5 Dec 2026): Replit autoscale runs on
// Google Cloud Run. funademy.io resolves to 34.111.179.208 and every
// *.replit.app host to 34.117.33.233; both answer as "server: Google
// Frontend" / "via: 1.1 google", i.e. Replit's shared Google load balancers.
// Google documents the header it forwards as
//   load balancer:     "<client-sent…>, <client-ip>, <load-balancer-ip>"
//   Cloud Run direct:  "<client-sent…>, <client-ip>"
// and says nothing to the left of <client-ip> is verified. Replit does not
// document its exact hop count, so the default below does not depend on one.
//
// Default strategy: walk from the RIGHT and skip entries that only
// infrastructure can write — internal/private addresses (Cloud Run's own
// in-container proxy hop is link-local), Replit's load-balancer addresses
// above, and TRUSTED_PROXY_IPS — then use the first remaining entry. A client
// can only add entries on the LEFT of the real client IP, so it can never
// choose this value. If some unlisted public proxy is ever appended on the
// right, the failure mode is coarser buckets (users behind it share a limit),
// never a spoofable key. The admin KPIs page (/svc/admin/sms → ipCheck) shows
// the raw header next to the resolved address to verify this after a publish.
//
// TRUSTED_PROXY_HOPS=N (optional, 1–10): exact mode once the hop count is
// verified — the client IP is the Nth entry from the right (1 = right-most).
//
// IPv6 clients are keyed by their /64 (one subscriber or home network), so
// rotating addresses inside one allocation does not reset a limit.

const INTERNAL_RANGES = (() => {
  const list = new BlockList();
  for (const [net, prefix] of [
    ['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8],
    ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.168.0.0', 16],
  ] as const) list.addSubnet(net, prefix, 'ipv4');
  list.addAddress('::', 'ipv6');
  list.addAddress('::1', 'ipv6');
  list.addSubnet('fc00::', 7, 'ipv6');
  list.addSubnet('fe80::', 10, 'ipv6');
  return list;
})();

/** Replit's shared Google load-balancer front ends (DNS, 5 Dec 2026). */
export const REPLIT_EDGE_IPS: readonly string[] = ['34.111.179.208', '34.117.33.233'];

type ParsedIp = { address: string; family: 4 | 6 };

/** Accepts "1.2.3.4", "1.2.3.4:80", "[2001:db8::1]:443", "::ffff:1.2.3.4", quotes. */
function parseIp(raw: string): ParsedIp | null {
  let s = raw.trim().replace(/^"(.*)"$/, '$1');
  const bracketed = /^\[([^\]]+)\](?::\d+)?$/.exec(s);
  if (bracketed) s = bracketed[1];
  else if (/^[\d.]+:\d+$/.test(s)) s = s.slice(0, s.lastIndexOf(':'));
  s = s.replace(/%.*$/, '');
  const family = isIP(s);
  if (family === 4) return { address: s, family: 4 };
  if (family !== 6) return null;
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(s);
  if (mapped && isIP(mapped[1]) === 4) return { address: mapped[1], family: 4 };
  return { address: s.toLowerCase(), family: 6 };
}

/** "2001:db8:1:2:3::4" → "2001:db8:1:2::/64". Input must be valid IPv6. */
function ipv6Prefix64(address: string): string {
  let s = address;
  const v4 = /(\d+\.\d+\.\d+\.\d+)$/.exec(s);
  if (v4) {
    const [a, b, c, d] = v4[1].split('.').map(Number);
    s = `${s.slice(0, -v4[1].length)}${((a << 8) | b).toString(16)}:${((c << 8) | d).toString(16)}`;
  }
  const [head, tail] = s.split('::');
  const left = head ? head.split(':') : [];
  const right = tail ? tail.split(':') : [];
  const groups = tail === undefined
    ? left
    : [...left, ...Array<string>(8 - left.length - right.length).fill('0'), ...right];
  return `${groups.slice(0, 4).map((g) => parseInt(g, 16).toString(16)).join(':')}::/64`;
}

function rateIdentity(raw: string): string {
  const ip = parseIp(raw);
  // A non-IP token is only ever reached when no proxy wrote the header
  // (local dev, tests); keep keys bounded anyway.
  if (!ip) return raw.trim().slice(0, 64) || 'unknown';
  return ip.family === 4 ? ip.address : ipv6Prefix64(ip.address);
}

let trustedCache: { env: string; list: BlockList } | null = null;

/** TRUSTED_PROXY_IPS: extra proxy addresses or CIDRs, comma/space separated. */
function extraTrustedProxies(): BlockList | null {
  const env = process.env.TRUSTED_PROXY_IPS?.trim() ?? '';
  if (!env) return null;
  if (trustedCache?.env === env) return trustedCache.list;
  const list = new BlockList();
  for (const token of env.split(/[\s,]+/).filter(Boolean)) {
    const [addr, prefix] = token.split('/');
    const ip = parseIp(addr);
    if (!ip) continue;
    const type = ip.family === 4 ? 'ipv4' : 'ipv6';
    const bits = Number(prefix);
    if (prefix === undefined) list.addAddress(ip.address, type);
    else if (Number.isInteger(bits) && bits >= 0 && bits <= (ip.family === 4 ? 32 : 128)) {
      list.addSubnet(ip.address, bits, type);
    }
  }
  trustedCache = { env, list };
  return list;
}

function isInfrastructure(ip: ParsedIp, extra: BlockList | null): boolean {
  const type = ip.family === 4 ? 'ipv4' : 'ipv6';
  return (
    INTERNAL_RANGES.check(ip.address, type) ||
    REPLIT_EDGE_IPS.includes(ip.address) ||
    (extra?.check(ip.address, type) ?? false)
  );
}

function trustedProxyHops(): number {
  const n = Number(process.env.TRUSTED_PROXY_HOPS);
  return Number.isInteger(n) && n >= 1 && n <= 10 ? n : 0;
}

/**
 * The caller's address for rate-limit keys (see the notes above). Returns
 * 'unknown' when no X-Forwarded-For header exists — only when a route handler
 * is called directly (tests): `next start`/`next dev` fill the header in from
 * the socket, and Google always sets it in production.
 */
export function clientIp(req: Request): string {
  const header = req.headers.get('x-forwarded-for');
  const entries = header ? header.split(',').map((e) => e.trim()).filter(Boolean) : [];
  if (entries.length === 0) return 'unknown';

  const hops = trustedProxyHops();
  if (hops) return rateIdentity(entries[Math.max(0, entries.length - hops)]);

  const extra = extraTrustedProxies();
  for (let i = entries.length - 1; i >= 0; i--) {
    const ip = parseIp(entries[i]);
    if (ip && isInfrastructure(ip, extra)) continue;
    return rateIdentity(entries[i]);
  }
  // Every entry is internal (local dev, tests, internal probes): no internet
  // client is involved, so the left-most hop is as good as any.
  return rateIdentity(entries[0]);
}
