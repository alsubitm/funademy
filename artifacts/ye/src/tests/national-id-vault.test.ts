import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { prisma } from '@/lib/db';
import {
  loadNationalIdCrypto, NationalIdKeyError, SEALED_PREFIX, isMaskedNationalId, isSealed, maskNationalId, nationalIdKeys,
  sealNationalId, sealNationalIdArgs, unsealNationalId, unsealNationalIds,
} from '@/lib/national-id-vault';
import { sealLegacyNationalIds } from '@/lib/national-id-migrate';
import { serializeChild } from '@/lib/learning';

const prefix = `nid-test-${Date.now()}`;
// Unique, valid-looking 10-digit IDs for this run (start with 1 or 2).
const base = 1_000_000_000 + (Date.now() % 800_000_000);
const id = (n: number) => String(base + n);

let familyId: number;

beforeAll(async () => {
  await loadNationalIdCrypto();
  const family = await prisma.family.create({ data: { phone: `test-${prefix}`, parentName: 'Vault test parent' } });
  familyId = family.id;
});

afterAll(async () => {
  await prisma.xapiOutbox.deleteMany({ where: { courseIri: { startsWith: `https://test.invalid/${prefix}` } } });
  await prisma.family.deleteMany({ where: { phone: { startsWith: `test-${prefix}` } } });
});

describe('sealing', () => {
  it('encrypts deterministically and decrypts back', () => {
    const a = sealNationalId(id(1));
    expect(a.startsWith(SEALED_PREFIX)).toBe(true);
    expect(a).not.toContain(id(1));
    expect(sealNationalId(id(1))).toBe(a); // same ID → same text (unique index + lookups)
    expect(sealNationalId(id(2))).not.toBe(a);
    expect(unsealNationalId(a)).toBe(id(1));
    expect(sealNationalId(a)).toBe(a); // never double-sealed
    expect(unsealNationalId('1234567890')).toBe('1234567890'); // legacy plain value passes through
  });

  it('refuses another key or damaged data loudly', () => {
    const other = nationalIdKeys('a-completely-different-secret');
    const sealed = sealNationalId(id(3));
    expect(() => unsealNationalId(sealed, other)).toThrow(NationalIdKeyError);
    const tampered = sealed.slice(0, -3) + (sealed.endsWith('AAA') ? 'BBB' : 'AAA');
    expect(() => unsealNationalId(tampered)).toThrow(NationalIdKeyError);
  });

  it('masks for screens', () => {
    expect(maskNationalId('1234567890')).toBe('1•••••••90');
    expect(maskNationalId(sealNationalId('2234567891'))).toBe('••••••••••'); // never reveals an encrypted value
    expect(maskNationalId(null)).toBeNull();
    expect(isMaskedNationalId('1•••••••90')).toBe(true);
    expect(isMaskedNationalId('1234567890')).toBe(false);
  });
});

describe('query hooks', () => {
  it('seals IDs in data, filters and nested writes without touching the caller\'s objects', () => {
    const args = {
      where: { nationalId: id(4), OR: [{ nationalId: { in: [id(5), null] } }, { nationalId: { not: id(6) } }] },
      data: { students: { create: [{ firstName: 'A', nationalId: id(7) }] }, statement: { actor: { name: id(8), mbox: `mailto:${id(8)}@gmail.com` }, verb: 'x' } },
      orderBy: { nationalId: 'asc' },
      select: { nationalId: true },
    };
    const copy = JSON.parse(JSON.stringify(args));
    const sealed = sealNationalIdArgs(args) as typeof args;
    expect(args).toEqual(copy); // copy-on-write
    expect(isSealed(sealed.where.nationalId)).toBe(true);
    const or = sealed.where.OR as [{ nationalId: { in: (string | null)[] } }, { nationalId: { not: string } }];
    expect(isSealed(or[0].nationalId.in[0])).toBe(true);
    expect(or[0].nationalId.in[1]).toBeNull();
    expect(isSealed(or[1].nationalId.not)).toBe(true);
    expect(isSealed(sealed.data.students.create[0].nationalId)).toBe(true);
    expect(isSealed(sealed.data.statement.actor.name)).toBe(true);
    expect(isSealed(sealed.data.statement.actor.mbox)).toBe(true);
    expect(sealed.orderBy).toEqual({ nationalId: 'asc' });
    expect(sealed.select).toEqual({ nationalId: true });
    expect(unsealNationalIds(JSON.parse(JSON.stringify(sealed.data)))).toEqual(copy.data);
  });

  it('rejects partial-text searches on IDs (they cannot work on encrypted values)', () => {
    expect(() => sealNationalIdArgs({ where: { nationalId: { startsWith: '1' } } })).toThrow(/not supported/);
  });
});

describe('database at rest', () => {
  it('stores only encrypted text, reads plain IDs, and keeps lookups and uniqueness', async () => {
    const created = await prisma.family.update({
      where: { id: familyId },
      data: { students: { create: [{ firstName: 'Nested', birthYear: 2016, nationalId: id(10) }] } },
      include: { students: true },
    });
    expect(created.students[0].nationalId).toBe(id(10));

    const raw = await prisma.$queryRawUnsafe<{ nationalId: string }[]>(
      'SELECT "nationalId" FROM ye_students WHERE "familyId" = $1', familyId,
    );
    expect(raw[0].nationalId.startsWith(SEALED_PREFIX)).toBe(true);
    expect(raw[0].nationalId).not.toContain(id(10));

    const found = await prisma.student.findFirst({ where: { nationalId: id(10) } });
    expect(found?.firstName).toBe('Nested');
    const unique = await prisma.student.findUnique({ where: { nationalId: id(10) } });
    expect(unique?.id).toBe(found?.id);

    await expect(prisma.student.create({ data: { familyId, firstName: 'Dup', birthYear: 2017, nationalId: id(10) } }))
      .rejects.toMatchObject({ code: 'P2002' });

    // Interactive transactions go through the same hook.
    const viaTx = await prisma.$transaction(async (tx) => {
      const s = await tx.student.create({ data: { familyId, firstName: 'Tx', birthYear: 2015, nationalId: id(11) } });
      return tx.student.findFirst({ where: { nationalId: id(11) }, select: { id: true, nationalId: true } }).then((r) => ({ s, r }));
    });
    expect(viaTx.r?.nationalId).toBe(id(11));
    const rawTx = await prisma.$queryRawUnsafe<{ nationalId: string }[]>('SELECT "nationalId" FROM ye_students WHERE id = $1', viaTx.s.id);
    expect(rawTx[0].nationalId.startsWith(SEALED_PREFIX)).toBe(true);
  });

  it('encrypts the learner inside stored NELC statements and returns it readable', async () => {
    const statementId = crypto.randomUUID();
    const nid = id(20);
    await prisma.xapiOutbox.create({
      data: {
        nationalId: nid, courseIri: `https://test.invalid/${prefix}/course`, verb: 'registered', statementId,
        statement: { id: statementId, actor: { name: nid, mbox: `mailto:${nid}@gmail.com` }, verb: { id: 'x' } },
      },
    });
    const raw = await prisma.$queryRawUnsafe<{ nationalId: string; statement: { actor: { name: string; mbox: string } } }[]>(
      'SELECT "nationalId", statement FROM ye_xapi_outbox WHERE "statementId" = $1', statementId,
    );
    expect(JSON.stringify(raw[0])).not.toContain(nid);
    expect(isSealed(raw[0].statement.actor.name)).toBe(true);
    const row = await prisma.xapiOutbox.findUnique({ where: { statementId } });
    expect(row?.nationalId).toBe(nid);
    expect((row?.statement as { actor: { name: string; mbox: string } }).actor).toEqual({ name: nid, mbox: `mailto:${nid}@gmail.com` });
    expect(await prisma.xapiOutbox.count({ where: { nationalId: nid, verb: 'registered' } })).toBe(1);
  });

  it('encrypts IDs that were stored before encryption existed', async () => {
    const nid = id(30);
    const statementId = crypto.randomUUID();
    const [{ id: studentId }] = await prisma.$queryRawUnsafe<{ id: number }[]>(
      'INSERT INTO ye_students ("familyId", "firstName", "birthYear", "nationalId") VALUES ($1, $2, $3, $4) RETURNING id',
      familyId, 'Legacy', 2014, nid,
    );
    await prisma.$executeRawUnsafe(
      `INSERT INTO ye_xapi_outbox ("nationalId", "courseIri", verb, "statementId", statement, status, attempts, "createdAt")
       VALUES ($1, $2, 'attended', $3, $4::jsonb, 'pending', 0, now())`,
      nid, `https://test.invalid/${prefix}/legacy`, statementId, JSON.stringify({ actor: { name: nid, mbox: `mailto:${nid}@gmail.com` } }),
    );

    const report = await sealLegacyNationalIds(prisma);
    expect(report['ye_students.nationalId']).toBeGreaterThanOrEqual(1);
    expect(report['ye_xapi_outbox']).toBeGreaterThanOrEqual(1);

    const raw = await prisma.$queryRawUnsafe<{ nationalId: string }[]>('SELECT "nationalId" FROM ye_students WHERE id = $1', studentId);
    expect(isSealed(raw[0].nationalId)).toBe(true);
    const rawOutbox = await prisma.$queryRawUnsafe<{ s: string }[]>('SELECT statement::text AS s FROM ye_xapi_outbox WHERE "statementId" = $1', statementId);
    expect(rawOutbox[0].s).not.toContain(nid);
    expect((await prisma.student.findFirst({ where: { nationalId: nid } }))?.id).toBe(studentId);

    // Idempotent: nothing left to do for these rows.
    const again = await sealLegacyNationalIds(prisma);
    const raw2 = await prisma.$queryRawUnsafe<{ nationalId: string }[]>('SELECT "nationalId" FROM ye_students WHERE id = $1', studentId);
    expect(raw2[0].nationalId).toBe(raw[0].nationalId);
    expect(again['ye_students.nationalId'] ?? 0).toBe(0);
  });

  it('hands screens the masked ID only', async () => {
    const child = await prisma.lrnChild.create({
      data: { familyId, name: 'Masked kid', pin: 'scrypt:x:y', nationalId: id(40) },
    });
    const out = serializeChild(child);
    expect(out.nationalId).toBe(maskNationalId(id(40)));
    expect(JSON.stringify(out)).not.toContain(id(40));
    expect('pin' in out).toBe(false);
  });
});
