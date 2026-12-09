/**
 * Header secret for the server-only localhost triggers used by maintenance:
 * the trial-followup worker (POST /svc/trial-followups/sweep) and the blog
 * list refresh (POST /svc/blog/refresh-index). The purpose label below is
 * kept as is so existing tokens do not change.
 *
 * It is derived from SESSION_SECRET with HMAC and a fixed purpose label, so
 * the raw session-signing key is never sent in a request header, and a leaked
 * header value cannot be used to sign family/admin sessions.
 *
 * NO static imports: this module is reachable from instrumentation.ts (via
 * lib/maintenance.ts), whose bundle must not pull in Node built-ins. Web
 * Crypto is a global in Node 20+ and in the edge runtime.
 */
export const INTERNAL_SWEEP_HEADER = 'x-internal-sweep';

const PURPOSE = 'funademy:internal-sweep:trial-followups:v1';

export async function internalSweepToken(): Promise<string | null> {
  const secret = process.env.SESSION_SECRET;
  if (!secret) return null;
  const enc = new TextEncoder();
  const key = await globalThis.crypto.subtle.importKey(
    'raw',
    enc.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const mac = await globalThis.crypto.subtle.sign('HMAC', key, enc.encode(PURPOSE));
  return Array.from(new Uint8Array(mac), (b) => b.toString(16).padStart(2, '0')).join('');
}
