/**
 * Stored programme texts and FAQ answers still said "حضوري في الرياض /
 * In-person in Riyadh" and "max 12–16 kids" after the owner made every class
 * live online with 8 seats (Dec 2026). The admin action
 * POST /svc/admin/programs { action: 'online_wording' } fixes them: preview
 * first, then apply; idempotent; unknown in-person text is only reported.
 * The sample sentences below are copied from the live programme pages.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const cookieJar = new Map<string, string>();
vi.mock('next/headers', () => ({
  cookies: async () => ({
    get: (name: string) => (cookieJar.has(name) ? { name, value: cookieJar.get(name)! } : undefined),
    set: (name: string, value: string) => { cookieJar.set(name, value); },
    delete: (name: string) => { cookieJar.delete(name); },
  }),
}));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('@/lib/revalidate-programs', () => ({ revalidatePrograms: vi.fn() }));

import { NextRequest } from 'next/server';
import { prisma } from '@/lib/db';
import { ADMIN_COOKIE, adminToken } from '@/lib/auth';
import { IN_PERSON_RE, ONLINE_FAQ_ANSWER, onlineWording, programWordingChange } from '@/lib/program-wording';
import { CATALOG } from '@/lib/catalog';
import { GET as programsGET, POST as programsPOST } from '@/app/(ar)/svc/admin/programs/route';

const RUN = `wording-${Date.now()}-${Math.floor(Math.random() * 1e6)}`;
let programId: number;
let otherId: number;
let faqId: number;
const post = (body: unknown) =>
  programsPOST(new NextRequest('http://test.local/svc/admin/programs', {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body),
  }));

describe('online wording (live sentences)', () => {
  it('rewrites every in-person phrase found on the live programme pages', () => {
    const samples: [string, string][] = [
      ['يبني سمارتيفو التفكير الحاسوبي المبكر للأعمار ٤–٦ في حصص مدتها ٤٥ دقيقة، حضورياً في الرياض.',
        'يبني سمارتيفو التفكير الحاسوبي المبكر للأعمار ٤–٦ في حصص مدتها ٤٥ دقيقة، أونلاين مباشرة من أي مدينة في المملكة.'],
      ['في حصص حضورية (٧٥ دقيقة) يوجّه الأطفال روبوتات افتراضية', 'في حصص أونلاين مباشرة (٧٥ دقيقة) يوجّه الأطفال روبوتات افتراضية'],
      ['Smartivo builds early computational thinking for ages 4–6 in live 45-minute classes, in person in Riyadh.',
        'Smartivo builds early computational thinking for ages 4–6 in live 45-minute classes, online from anywhere in Saudi Arabia.'],
      ['In live 75-minute in-person sessions, kids command virtual robots', 'In live 75-minute online sessions, kids command virtual robots'],
      ['Live 90-minute in-person sessions — max 8 students', 'Live 90-minute online sessions — max 8 students'],
      ['In-person 90-minute sessions — max 8 students', 'Live online 90-minute sessions — max 8 students'],
      ['in live 45-minute in-person classes in Riyadh.', 'in live 45-minute online classes.'],
      ['حضوري في الرياض', 'أونلاين مباشر لكل المملكة'],
      ['In-person in Riyadh', 'Live online across Saudi Arabia'],
      ['الحد الأقصى ١٦ طفلاً', 'الحد الأقصى ٨ أطفال'],
      ['Class cap: 12 kids', 'Class cap: 8 kids'],
    ];
    for (const [before, after] of samples) {
      expect(onlineWording(before)).toBe(after);
      expect(onlineWording(after)).toBe(after); // idempotent
      expect(after).not.toMatch(IN_PERSON_RE);
    }
  });

  it('reports in-person text it does not know instead of guessing', () => {
    const change = programWordingChange({
      id: 1, slug: 'x', taglineAr: 'تعال للمختبر الحضوري', taglineEn: 't', descAr: 'د', descEn: 'd',
      termsAr: ['حضوري في الرياض'], termsEn: ['In-person in Riyadh'],
    });
    expect(change.data).toEqual({ termsAr: ['أونلاين مباشر لكل المملكة'], termsEn: ['Live online across Saudi Arabia'] });
    expect(change.needsReview).toEqual(['taglineAr']);
  });

  it('the catalogue says 8 seats like the January groups', () => {
    for (const [slug, spec] of Object.entries(CATALOG)) expect(spec.classCap, slug).toBe(8);
  });
});

describe('POST /svc/admin/programs online_wording', () => {
  beforeAll(async () => {
    const base = {
      kitCode: 'KIT', ageMin: 4, ageMax: 14, format: 'online' as const, color: '#7C3AED', level: 1,
      taglineEn: 'Build it', taglineAr: 'ابنِها', buildsEn: [], buildsAr: [],
    };
    programId = (await prisma.program.create({
      data: {
        ...base, slug: `${RUN}-a`, nameEn: 'Wording A', nameAr: 'صياغة أ',
        descEn: 'Kids learn in live 45-minute classes, in person in Riyadh.', descAr: 'يتعلم الأطفال في حصص مدتها ٤٥ دقيقة، حضورياً في الرياض.',
        termsEn: ['45-minute live sessions', 'Class cap: 12 kids', 'In-person in Riyadh'],
        termsAr: ['حصص مباشرة ٤٥ دقيقة', 'الحد الأقصى ١٢ طفلاً', 'حضوري في الرياض'],
      },
    })).id;
    otherId = (await prisma.program.create({
      data: { ...base, slug: `${RUN}-b`, nameEn: 'Wording B', nameAr: 'صياغة ب', descEn: 'Online already.', descAr: 'أونلاين.', termsEn: ['Live online across Saudi Arabia'], termsAr: [] },
    })).id;
    faqId = (await prisma.faqEntry.create({
      data: { questionEn: `Where? ${RUN}`, questionAr: 'أين؟', answerEn: 'Classes are held in person in Riyadh.', answerAr: 'تُقام الحصص حضورياً في الرياض.' },
    })).id;
  });
  afterAll(async () => {
    await prisma.faqEntry.deleteMany({ where: { id: faqId } });
    await prisma.program.deleteMany({ where: { id: { in: [programId, otherId] } } });
  });
  beforeEach(() => {
    cookieJar.clear();
    cookieJar.set(ADMIN_COOKIE, adminToken());
  });

  it('requires admin and a known action', async () => {
    cookieJar.clear();
    expect((await post({ action: 'online_wording' })).status).toBe(401);
    expect((await programsGET()).status).toBe(401);
    cookieJar.set(ADMIN_COOKIE, adminToken());
    expect((await post({ action: 'something_else' })).status).toBe(400);
  });

  it('previews without saving', async () => {
    const res = await post({ action: 'online_wording' });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.applied).toBe(false);
    const mine = body.programs.find((c: { id: number }) => c.id === programId);
    expect(mine.data.termsAr).toEqual(['حصص مباشرة ٤٥ دقيقة', 'الحد الأقصى ٨ أطفال', 'أونلاين مباشر لكل المملكة']);
    expect(mine.before.descEn).toBe('Kids learn in live 45-minute classes, in person in Riyadh.');
    expect(body.programs.some((c: { id: number }) => c.id === otherId)).toBe(false);
    expect(body.faqs.some((f: { id: number }) => f.id === faqId)).toBe(true);
    expect((await prisma.program.findUniqueOrThrow({ where: { id: programId } })).descEn).toContain('in person in Riyadh');
  });

  it('applies once, then has nothing left to change', async () => {
    const body = await (await post({ action: 'online_wording', apply: true })).json();
    expect(body.applied).toBe(true);
    const p = await prisma.program.findUniqueOrThrow({ where: { id: programId } });
    expect(p.descEn).toBe('Kids learn in live 45-minute classes, online from anywhere in Saudi Arabia.');
    expect(p.descAr).toBe('يتعلم الأطفال في حصص مدتها ٤٥ دقيقة، أونلاين مباشرة من أي مدينة في المملكة.');
    expect(p.termsEn).toEqual(['45-minute live sessions', 'Class cap: 8 kids', 'Live online across Saudi Arabia']);
    const faq = await prisma.faqEntry.findUniqueOrThrow({ where: { id: faqId } });
    expect(faq).toMatchObject({ answerAr: ONLINE_FAQ_ANSWER.ar, answerEn: ONLINE_FAQ_ANSWER.en });
    const again = await (await post({ action: 'online_wording', apply: true })).json();
    expect(again.programs.some((c: { id: number }) => c.id === programId)).toBe(false);
    expect(again.faqs.some((f: { id: number }) => f.id === faqId)).toBe(false);
  });

  it('lists programme texts for the admin', async () => {
    const res = await programsGET();
    const { programs } = await res.json();
    expect(programs.find((p: { id: number }) => p.id === programId)).toMatchObject({ slug: `${RUN}-a`, nameAr: 'صياغة أ' });
  });
});
