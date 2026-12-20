import { createHmac, timingSafeEqual } from 'crypto';
import { cookies } from 'next/headers';
import { prisma } from '@/lib/db';
import { isCityOnlyLocation } from '@/lib/classroom-location';
import { effectiveMonthlySar } from '@/lib/billing';
import { getSiteSettings } from '@/lib/site-settings';

/**
 * Enrollment cart — items live in a signed httpOnly cookie tied to the family
 * session; ALL pricing (monthly fee per run, 10% sibling discount on the class
 * fee for every child after the family's first, plus the one-time kit fee for
 * new ONLINE enrollments)
 * is computed server-side from the database, never from the client.
 */

const IS_PROD = process.env.NODE_ENV === 'production';

function getSecret(): string {
  const v = process.env.SESSION_SECRET;
  if (v) return v;
  if (IS_PROD) throw new Error('SESSION_SECRET must be set in production');
  return 'ye-dev-secret';
}

export const CART_COOKIE = 'ye_cart';
export const CART_COOKIE_OPTIONS = {
  httpOnly: true,
  sameSite: 'lax' as const,
  path: '/',
  secure: IS_PROD,
  maxAge: 7 * 24 * 60 * 60,
};

export type CartItem = { studentId: number; courseRunId: number; trialBookingId?: number };

const sign = (v: string) => createHmac('sha256', getSecret()).update(v).digest('hex');

export function encodeCart(familyId: number, items: CartItem[]): string {
  const payload = Buffer.from(JSON.stringify({ f: familyId, i: items })).toString('base64url');
  return `${payload}.${sign(payload)}`;
}

export async function readCart(familyId: number): Promise<CartItem[]> {
  const store = await cookies();
  const raw = store.get(CART_COOKIE)?.value;
  if (!raw) return [];
  const dot = raw.lastIndexOf('.');
  if (dot <= 0) return [];
  const payload = raw.slice(0, dot);
  const sig = raw.slice(dot + 1);
  try {
    if (!timingSafeEqual(Buffer.from(sig), Buffer.from(sign(payload)))) return [];
    const data = JSON.parse(Buffer.from(payload, 'base64url').toString());
    if (data.f !== familyId || !Array.isArray(data.i)) return [];
    return data.i
      .filter((x: CartItem) => Number.isInteger(x?.studentId) && Number.isInteger(x?.courseRunId))
      .map((x: CartItem) => ({
        studentId: x.studentId,
        courseRunId: x.courseRunId,
        ...(Number.isInteger(x.trialBookingId) ? { trialBookingId: x.trialBookingId } : {}),
      }))
      .slice(0, 20);
  } catch {
    return [];
  }
}

/** Code default; the live value comes from the owner panel (offer.siblingDiscountPct). */
export const SIBLING_DISCOUNT_PCT = 10;

export type PricedItem = {
  studentId: number;
  studentName: string;
  birthYear: number;
  courseRunId: number;
  programSlug: string;
  programNameAr: string;
  programNameEn: string;
  runTitleAr: string | null;
  runTitleEn: string | null;
  weekday: number;
  time: string;
  format: string;
  location: string | null;
  seatsLeft: number;
  baseSar: number;
  /** Original monthly price shown crossed out at the first checkout (= baseSar when no welcome code). */
  listSar: number;
  /** Welcome-code discount on this line: listSar − baseSar (0 when off). */
  promoSar: number;
  discountPct: number;
  /** One-time kit fee for a new ONLINE enrollment (0 otherwise). Never discounted; included in totalSar. */
  kitSar: number;
  totalSar: number;
  trialBookingId?: number;
};

export type PricedCart = {
  items: PricedItem[];
  /** Class fees at each group's price + kits (the welcome code is NOT in here). */
  subtotalSar: number;
  /** Sibling discount only. */
  discountSar: number;
  /** Automatic welcome code shown at the first checkout (null when off), and its total discount. */
  promoCode: string | null;
  promoSar: number;
  totalSar: number;
  /** Sum of kit fees in the cart (already included in subtotal and total). */
  kitSar: number;
  /** True when any item ships a kit, so checkout needs a delivery address. */
  needsDelivery: boolean;
};

/** Kit fee for a new enrollment in this run: online runs only. */
export function kitFeeFor(run: { format: string; kitFeeSar: number }): number {
  return run.format === 'online' ? Math.max(0, run.kitFeeSar) : 0;
}

/**
 * Owner rule (3 Dec 2026): one kit per child PER PROGRAMME. A child who already
 * has this programme's kit (a shipment that was not returned or cancelled)
 * pays only the class fee when moving group or continuing into Part 2; a new
 * kit is charged only for a different programme. Keys are `${studentId}:${programId}`.
 */
export async function kitsAlreadyHeld(familyId: number): Promise<Set<string>> {
  const shipments = await prisma.kitShipment.findMany({
    where: { familyId, enrollmentId: { not: null }, status: { notIn: ['returned', 'cancelled'] } },
    select: { enrollmentId: true },
  });
  if (shipments.length === 0) return new Set();
  const enrollments = await prisma.enrollment.findMany({
    where: { id: { in: shipments.map((s) => s.enrollmentId!) }, student: { familyId } },
    select: { studentId: true, courseRun: { select: { programId: true } } },
  });
  return new Set(enrollments.map((e) => `${e.studentId}:${e.courseRun.programId}`));
}

/**
 * Sibling discount is per FAMILY, not per cart line (owner rule: 10% off the
 * class fee for every child after the first). The "first child" pays full
 * price: the child with the family's earliest ACTIVE enrollment, or — when no
 * child is active yet — the child of the cart's top line (highest price).
 * Every other child gets 10%, also in a later checkout; a first child's second
 * programme stays at full price. The kit is never discounted.
 */
export async function firstChildId(familyId: number): Promise<number | null> {
  const first = await prisma.enrollment.findFirst({
    where: { status: 'active', student: { familyId } },
    orderBy: [{ startedAt: 'asc' }, { id: 'asc' }],
    select: { studentId: true },
  });
  return first?.studentId ?? null;
}

/**
 * Validate cart items against the DB (ownership, active run, age eligibility)
 * and price them. Invalid items are dropped. Discount: see firstChildId().
 */
export async function priceCart(familyId: number, items: CartItem[]): Promise<PricedCart> {
  const settings = await getSiteSettings();
  const siblingPct = settings['offer.siblingDiscountPct'];
  // First checkout only (renewals are priced elsewhere): original price crossed
  // out, welcome code applied automatically down to the group's own price.
  const promoCode = settings['offer.welcomeOn'] ? String(settings['offer.welcomeCode'] ?? '').trim() || null : null;
  const listPrice = promoCode ? Number(settings['offer.listPriceSar']) || 0 : 0;
  const currentYear = new Date().getFullYear();
  const [family, students, runs, trialBookings, kitHeld, activeFirstChild] = await Promise.all([
    prisma.family.findUnique({ where: { id: familyId }, select: { phone: true } }),
    prisma.student.findMany({ where: { familyId, id: { in: items.map((i) => i.studentId) } } }),
    prisma.courseRun.findMany({
      where: { id: { in: items.map((i) => i.courseRunId) }, active: true, endDate: { gte: new Date() } },
      include: { program: true },
    }),
    prisma.booking.findMany({
      where: { id: { in: items.flatMap((i) => i.trialBookingId ? [i.trialBookingId] : []) } },
    }),
    kitsAlreadyHeld(familyId),
    firstChildId(familyId),
  ]);
  const sMap = new Map(students.map((s) => [s.id, s]));
  const rMap = new Map(runs.map((r) => [r.id, r]));
  const bMap = new Map(trialBookings.map((b) => [b.id, b]));
  const normalizePhone = (value: string) => {
    const digits = value.replace(/\D/g, '');
    return digits.startsWith('966') ? `+${digits}` : digits.startsWith('0') ? `+966${digits.slice(1)}` : `+966${digits}`;
  };

  const valid = items.flatMap((it) => {
    const s = sMap.get(it.studentId);
    const r = rMap.get(it.courseRunId);
    if (!s || !r) return [];
    if (r.format === 'in_person' && isCityOnlyLocation(r.location)) return [];
    const trial = it.trialBookingId ? bMap.get(it.trialBookingId) : null;
    if (
      it.trialBookingId &&
      (!trial ||
        !family ||
        trial.programId !== r.programId ||
        trial.trialAttendance !== 'present' ||
        trial.contactConsentAt == null ||
        normalizePhone(trial.phone) !== normalizePhone(family.phone) ||
        trial.childFirstName.trim().toLowerCase() !== s.firstName.trim().toLowerCase())
    ) return [];
    const age = currentYear - s.birthYear;
    if (age < r.program.ageMin || age > r.program.ageMax) return [];
    return [{ s, r, trialBookingId: trial?.id }];
  });

  // deterministic order: most expensive first (its child pays full price when
  // the family has no active child yet)
  valid.sort((a, b) => b.r.monthlyPriceSar - a.r.monthlyPriceSar || a.s.id - b.s.id);
  const fullPriceChild = activeFirstChild ?? valid[0]?.s.id;

  const priced: PricedItem[] = valid.map(({ s, r, trialBookingId }) => {
    const discountPct = s.id === fullPriceChild ? 0 : siblingPct;
    // Sibling discount applies to the class fee only; the kit is charged in full,
    // once per child per programme (also within this cart).
    const kitKey = `${s.id}:${r.programId}`;
    const kitSar = kitHeld.has(kitKey) ? 0 : kitFeeFor(r);
    if (kitSar > 0) kitHeld.add(kitKey);
    const totalSar = effectiveMonthlySar(r.monthlyPriceSar, discountPct) + kitSar;
    return {
      studentId: s.id,
      studentName: s.firstName,
      birthYear: s.birthYear,
      courseRunId: r.id,
      programSlug: r.program.slug,
      programNameAr: r.program.nameAr,
      programNameEn: r.program.nameEn,
      runTitleAr: r.titleAr,
      runTitleEn: r.titleEn,
      weekday: r.weekday,
      time: r.time,
      format: r.format,
      location: r.location,
      seatsLeft: r.seatsLeft,
      baseSar: r.monthlyPriceSar,
      listSar: Math.max(r.monthlyPriceSar, listPrice),
      promoSar: Math.max(0, listPrice - r.monthlyPriceSar),
      discountPct,
      kitSar,
      totalSar,
      ...(trialBookingId ? { trialBookingId } : {}),
    };
  });

  const kitSar = priced.reduce((sum, i) => sum + i.kitSar, 0);
  const subtotalSar = priced.reduce((sum, i) => sum + i.baseSar, 0) + kitSar;
  const totalSar = priced.reduce((sum, i) => sum + i.totalSar, 0);
  const promoSar = priced.reduce((sum, i) => sum + i.promoSar, 0);
  return {
    items: priced, subtotalSar, discountSar: subtotalSar - totalSar, totalSar, kitSar, needsDelivery: kitSar > 0,
    promoCode: promoSar > 0 ? promoCode : null, promoSar,
  };
}
