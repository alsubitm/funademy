/**
 * Owner rule (3 Dec 2026): the engineering kit is charged ONCE PER CHILD PER
 * PROGRAMME. Moving to another group of the same programme, or continuing
 * into Part 2 (September 2027), costs the class fee only; a different
 * programme, or a kit that was returned/cancelled, is charged again.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { prisma } from '@/lib/db';
import { kitsAlreadyHeld, priceCart } from '@/lib/cart';

const RUN = `kit1pp-${Date.now()}-${Math.floor(Math.random() * 1e6)}`;
const DAY = 86_400_000;
const KIT = 570;
const programIds: number[] = [];
let partOneRun: number;
let partTwoRun: number;
let otherGroupRun: number;
let otherProgrammeRun: number;
let familyId: number;
let kid: number;
let sibling: number;
let shipmentId: number;

const program = (suffix: string, kitCode: string) =>
  prisma.program.create({
    data: {
      slug: `${RUN}-${suffix}`, kitCode, nameEn: `P ${suffix}`, nameAr: `ب ${suffix}`, ageMin: 4, ageMax: 14,
      format: 'online', color: '#7C3AED', level: 1, taglineEn: 't', taglineAr: 'ت', descEn: 'd', descAr: 'د',
      buildsEn: [], buildsAr: [], termsEn: [], termsAr: [],
    },
  });
const onlineRun = (programId: number, startInDays: number, weekday: number) =>
  prisma.courseRun.create({
    data: {
      programId, startDate: new Date(Date.now() + startInDays * DAY), endDate: new Date(Date.now() + (startInDays + 150) * DAY),
      weekday, time: '17:00', format: 'online', capacity: 8, seatsLeft: 8, monthlyPriceSar: 1380, kitFeeSar: KIT,
    },
  });

beforeAll(async () => {
  const a = await program('a', 'KIT-A');
  const b = await program('b', 'KIT-B');
  programIds.push(a.id, b.id);
  partOneRun = (await onlineRun(a.id, -30, 0)).id;
  otherGroupRun = (await onlineRun(a.id, 5, 2)).id;
  partTwoRun = (await onlineRun(a.id, 270, 0)).id;
  otherProgrammeRun = (await onlineRun(b.id, 5, 4)).id;
  const fam = await prisma.family.create({
    data: {
      phone: `+9665${String(Math.floor(10_000_000 + Math.random() * 89_999_999))}`, parentName: `Kit ${RUN}`,
      students: { create: [{ firstName: 'Lama', birthYear: new Date().getFullYear() - 8 }, { firstName: 'Omar', birthYear: new Date().getFullYear() - 9 }] },
    },
    include: { students: { orderBy: { id: 'asc' } } },
  });
  familyId = fam.id;
  [kid, sibling] = fam.students.map((s) => s.id);
  const enrollment = await prisma.enrollment.create({
    data: { studentId: kid, courseRunId: partOneRun, status: 'active', monthlyPriceSar: 1380, paidThrough: new Date(Date.now() + 10 * DAY) },
  });
  shipmentId = (await prisma.kitShipment.create({
    data: {
      familyId, enrollmentId: enrollment.id, studentName: 'Lama', programAr: 'ب a', programEn: 'P a', kitCode: 'KIT-A', kitFeeSar: KIT,
      recipientName: 'أم لمى', recipientPhone: '+966500000000', city: 'جدة', district: 'الروضة', addressLine: 'شارع ١', status: 'delivered',
    },
  })).id;
});

afterAll(async () => {
  await prisma.kitShipment.deleteMany({ where: { familyId } });
  await prisma.program.deleteMany({ where: { id: { in: programIds } } });
  await prisma.family.deleteMany({ where: { id: familyId } });
});

describe('kit once per child per programme', () => {
  it('knows which child already holds which programme kit', async () => {
    expect([...(await kitsAlreadyHeld(familyId))]).toEqual([`${kid}:${programIds[0]}`]);
  });

  it('does not charge the kit again for another group or Part 2 of the same programme', async () => {
    const cart = await priceCart(familyId, [
      { studentId: kid, courseRunId: otherGroupRun },
      { studentId: kid, courseRunId: partTwoRun },
    ]);
    expect(cart.items).toHaveLength(2);
    expect(cart.items.map((i) => i.kitSar)).toEqual([0, 0]);
    expect(cart.kitSar).toBe(0);
    expect(cart.needsDelivery).toBe(false);
  });

  it('charges the kit for a different programme, and for a sibling without that kit', async () => {
    const cart = await priceCart(familyId, [
      { studentId: kid, courseRunId: otherProgrammeRun },
      { studentId: sibling, courseRunId: otherGroupRun },
    ]);
    const byStudent = new Map(cart.items.map((i) => [i.studentId, i]));
    expect(byStudent.get(kid)?.kitSar).toBe(KIT);
    expect(byStudent.get(sibling)?.kitSar).toBe(KIT);
    expect(cart.kitSar).toBe(2 * KIT);
    expect(cart.needsDelivery).toBe(true);
  });

  it('charges only one kit when the same new child joins two groups of one programme in one cart', async () => {
    const cart = await priceCart(familyId, [
      { studentId: sibling, courseRunId: otherGroupRun },
      { studentId: sibling, courseRunId: partTwoRun },
    ]);
    expect(cart.items.map((i) => i.kitSar).sort((x, y) => x - y)).toEqual([0, KIT]);
  });

  it('charges the kit again once the old kit was returned', async () => {
    await prisma.kitShipment.update({ where: { id: shipmentId }, data: { status: 'returned', returnedAt: new Date() } });
    const cart = await priceCart(familyId, [{ studentId: kid, courseRunId: otherGroupRun }]);
    expect(cart.items[0].kitSar).toBe(KIT);
    await prisma.kitShipment.update({ where: { id: shipmentId }, data: { status: 'delivered', returnedAt: null } });
  });
});
