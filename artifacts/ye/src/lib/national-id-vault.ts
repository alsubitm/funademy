/**
 * National ID protection (PDPL) — children's Saudi national ID / iqama numbers
 * are ENCRYPTED in the database and masked on every screen.
 *
 * How it works
 * - lib/db.ts runs every Prisma query through sealNationalIdArgs() and
 *   unsealNationalIds(): any `nationalId` / `oldNationalId` / `newNationalId`
 *   value (and the actor inside a stored xAPI `statement`) is encrypted on the
 *   way in and decrypted on the way out. Application code keeps working with
 *   plain IDs; the database, its backups and the Replit DB console only ever
 *   see `ENC:nid1:<keyId>:<data>`.
 * - Encryption is AES-256-GCM with a synthetic IV (HMAC of the ID), so the
 *   same ID always encrypts to the same text. That keeps the UNIQUE
 *   constraints and exact-match lookups (`where: { nationalId }`) working.
 *   It reveals only that two rows hold the same ID, which the unique
 *   constraint forbids anyway.
 * - Screens get maskNationalId() (e.g. 1•••••••89); only NELC delivery uses
 *   the full number, because NELC requires it.
 *
 * Key
 *   NATIONAL_ID_KEY (Replit secret, optional) — else derived from
 *   SESSION_SECRET. Changing whichever is in use makes stored IDs unreadable
 *   (reads then fail loudly with NationalIdKeyError): never rotate it without
 *   re-encrypting first.
 */
type NodeCrypto = typeof import('crypto');
let nodeCrypto: NodeCrypto | null = null;

/**
 * Loads Node's crypto module. Not a static import: lib/db.ts (and so this
 * file) is reachable from instrumentation.ts, whose bundle may not contain Node
 * built-ins (see the BUNDLING note there). Called by the Prisma hook before
 * every query, so sealing/unsealing below can stay synchronous.
 */
export async function loadNationalIdCrypto(): Promise<void> {
  nodeCrypto ??= (await import(/* webpackIgnore: true */ 'crypto')) as NodeCrypto;
}

function nc(): NodeCrypto {
  if (!nodeCrypto) throw new Error('national-id-vault: call loadNationalIdCrypto() first');
  return nodeCrypto;
}

export const SEALED_PREFIX = 'ENC:nid1:';
const SEALED_KEYS = new Set(['nationalId', 'oldNationalId', 'newNationalId']);
const STATEMENT_KEYS = new Set(['statement', 'statements']);
const UNSUPPORTED_FILTERS = ['contains', 'startsWith', 'endsWith', 'search', 'lt', 'lte', 'gt', 'gte', 'mode'];

export class NationalIdKeyError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'NationalIdKeyError';
  }
}

type Keys = { enc: Buffer; mac: Buffer; kid: string };
const keyCache = new Map<string, Keys>();

function masterSecret(): string {
  if (process.env.NATIONAL_ID_KEY) return process.env.NATIONAL_ID_KEY;
  // The test suite stubs SESSION_SECRET per file; one fixed key keeps rows
  // written by one test file readable by the next.
  if (process.env.VITEST) return 'vitest-national-id-key';
  if (process.env.SESSION_SECRET) return process.env.SESSION_SECRET;
  if (process.env.NODE_ENV === 'production') throw new NationalIdKeyError('SESSION_SECRET (or NATIONAL_ID_KEY) must be set in production');
  return 'ye-dev-secret';
}

export function nationalIdKeys(master: string = masterSecret()): Keys {
  const cached = keyCache.get(master);
  if (cached) return cached;
  const derive = (info: string) => Buffer.from(nc().hkdfSync('sha256', master, 'funademy-national-id', info, 32));
  const mac = derive('iv-v1');
  const keys = { enc: derive('enc-v1'), mac, kid: nc().createHmac('sha256', mac).update('key-id').digest('hex').slice(0, 8) };
  keyCache.set(master, keys);
  return keys;
}

export const isSealed = (v: unknown): v is string => typeof v === 'string' && v.startsWith(SEALED_PREFIX);

export function sealNationalId(plain: string, keys: Keys = nationalIdKeys()): string {
  if (isSealed(plain)) return plain;
  const iv = nc().createHmac('sha256', keys.mac).update(plain).digest().subarray(0, 12);
  const cipher = nc().createCipheriv('aes-256-gcm', keys.enc, iv);
  const body = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  const sealed = Buffer.concat([iv, body, cipher.getAuthTag()]).toString('base64url');
  return `${SEALED_PREFIX}${keys.kid}:${sealed}`;
}

export function unsealNationalId(value: string, keys: Keys = nationalIdKeys()): string {
  if (!isSealed(value)) return value; // legacy plain value (before encryption) — read as is
  const rest = value.slice(SEALED_PREFIX.length);
  const sep = rest.indexOf(':');
  const kid = rest.slice(0, sep);
  if (sep <= 0 || kid !== keys.kid) {
    throw new NationalIdKeyError('A stored national ID was encrypted with a different key (was SESSION_SECRET or NATIONAL_ID_KEY changed?)');
  }
  const raw = Buffer.from(rest.slice(sep + 1), 'base64url');
  if (raw.length < 12 + 16) throw new NationalIdKeyError('A stored national ID is damaged');
  const iv = raw.subarray(0, 12);
  try {
    const decipher = nc().createDecipheriv('aes-256-gcm', keys.enc, iv);
    decipher.setAuthTag(raw.subarray(raw.length - 16));
    const plain = Buffer.concat([decipher.update(raw.subarray(12, raw.length - 16)), decipher.final()]).toString('utf8');
    const expectedIv = nc().createHmac('sha256', keys.mac).update(plain).digest().subarray(0, 12);
    if (!nc().timingSafeEqual(iv, expectedIv)) throw new Error('iv');
    return plain;
  } catch {
    throw new NationalIdKeyError('A stored national ID could not be decrypted (wrong key or damaged data)');
  }
}

/** For screens: 1234567890 → 1•••••••90. Full numbers are never shown. */
export function maskNationalId(id: string | null | undefined): string | null {
  if (!id) return null;
  if (!/^\d{10}$/.test(id)) return '••••••••••'; // also never reveals an encrypted value
  return `${id[0]}•••••••${id.slice(-2)}`;
}

/** A masked value sent back unchanged from a form means "keep the current ID". */
export const isMaskedNationalId = (v: unknown): boolean => typeof v === 'string' && v.includes('•');

// ———————————————————— Prisma query hooks (lib/db.ts) ————————————————————

const isPlainObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && (Object.getPrototypeOf(v) === Object.prototype || Object.getPrototypeOf(v) === null);

const sealValue = (v: unknown, keys: Keys) => (typeof v === 'string' && v !== '' ? sealNationalId(v, keys) : v);

/** A field value or filter on a national-ID column. */
function sealField(v: unknown, keys: Keys): unknown {
  if (typeof v === 'string') return sealValue(v, keys);
  if (!isPlainObject(v)) return v; // null / undefined / booleans (select: { nationalId: true })
  const out: Record<string, unknown> = { ...v };
  for (const [op, inner] of Object.entries(v)) {
    if (op === 'equals' || op === 'set') out[op] = sealValue(inner, keys);
    else if (op === 'in' || op === 'notIn') out[op] = Array.isArray(inner) ? inner.map((x) => sealValue(x, keys)) : inner;
    else if (op === 'not') out[op] = sealField(inner, keys);
    else if (UNSUPPORTED_FILTERS.includes(op)) {
      throw new Error(`National IDs are encrypted: "${op}" filters are not supported on them`);
    }
  }
  return out;
}

/** xAPI statement(s) stored in the outbox: the actor is the child's national ID. */
function sealStatement(v: unknown, keys: Keys): unknown {
  if (Array.isArray(v)) {
    let changed = false;
    const next = v.map((s) => { const r = sealStatement(s, keys); if (r !== s) changed = true; return r; });
    return changed ? next : v;
  }
  if (!isPlainObject(v) || !isPlainObject(v.actor)) return v;
  const actor = v.actor;
  const sealed = {
    ...actor,
    ...(typeof actor.name === 'string' ? { name: sealValue(actor.name, keys) } : {}),
    ...(typeof actor.mbox === 'string' ? { mbox: sealValue(actor.mbox, keys) } : {}),
  };
  return { ...v, actor: sealed };
}

function sealWalk(v: unknown, keys: Keys): unknown {
  if (Array.isArray(v)) {
    let changed = false;
    const next = v.map((x) => { const r = sealWalk(x, keys); if (r !== x) changed = true; return r; });
    return changed ? next : v;
  }
  if (!isPlainObject(v)) return v;
  let out: Record<string, unknown> | null = null;
  for (const [k, inner] of Object.entries(v)) {
    let next: unknown;
    if (k === 'orderBy') next = inner; // orderBy values are 'asc'/'desc', never IDs
    else if (SEALED_KEYS.has(k)) next = sealField(inner, keys);
    else if (STATEMENT_KEYS.has(k)) next = sealStatement(inner, keys);
    else next = sealWalk(inner, keys);
    if (next !== inner) {
      out ??= { ...v };
      out[k] = next;
    }
  }
  return out ?? v;
}

/** Encrypts every national ID in a Prisma query's arguments (copy-on-write: the caller's objects are never changed). */
export function sealNationalIdArgs<T>(args: T): T {
  if (args === undefined || args === null) return args;
  return sealWalk(args, nationalIdKeys()) as T;
}

/** Decrypts every sealed value in a Prisma result, in place. */
export function unsealNationalIds<T>(result: T): T {
  const keys = { current: null as Keys | null };
  const visit = (v: unknown): unknown => {
    if (typeof v === 'string') return isSealed(v) ? unsealNationalId(v, (keys.current ??= nationalIdKeys())) : v;
    if (Array.isArray(v)) {
      for (let i = 0; i < v.length; i++) {
        const r = visit(v[i]);
        if (r !== v[i]) v[i] = r;
      }
      return v;
    }
    if (isPlainObject(v)) {
      for (const k of Object.keys(v)) {
        const r = visit(v[k]);
        if (r !== v[k]) v[k] = r;
      }
    }
    return v;
  };
  return visit(result) as T;
}
