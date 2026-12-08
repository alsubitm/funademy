import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getProgramDetail } from '@/lib/program-detail-data';
import ArabicPage, { generateMetadata as arabicMetadata } from '@/app/(ar)/programs/[slug]/page';
import EnglishPage, { generateMetadata as englishMetadata } from '@/app/en/programs/[slug]/page';

const { findUnique, findMany, notFound, pricing, trialSeats, missing } = vi.hoisted(() => {
  const missing = new Error('NEXT_HTTP_ERROR_FALLBACK;404');
  return {
    findUnique: vi.fn(),
    findMany: vi.fn(),
    notFound: vi.fn(() => { throw missing; }),
    pricing: vi.fn(),
    trialSeats: vi.fn(),
    missing,
  };
});

vi.mock('@/lib/db', () => ({ prisma: { program: { findUnique, findMany } } }));
vi.mock('next/navigation', () => ({ notFound }));
vi.mock('@/lib/program-pricing', () => ({ loadProgramPricing: pricing }));
vi.mock('@/lib/trial-capacity', () => ({ withTrialSeats: trialSeats }));
vi.mock('@/app/(ar)/programs/[slug]/ProgramDetail', () => ({ ProgramDetail: () => null }));

beforeEach(() => {
  vi.clearAllMocks();
  findMany.mockResolvedValue([]);
  pricing.mockResolvedValue([]);
  trialSeats.mockResolvedValue([]);
});

describe('program lookup distinguishes absence from database failure', () => {
  it('returns null only when the database successfully finds no record', async () => {
    findUnique.mockResolvedValueOnce(null);
    await expect(getProgramDetail('missing')).resolves.toBeNull();
    expect(findUnique).toHaveBeenCalledWith({
      where: { slug: 'missing' },
      include: { slots: { where: { active: true }, orderBy: [{ weekday: 'asc' }, { time: 'asc' }] } },
    });
  });

  it('propagates the original database rejection instead of a null fallback', async () => {
    const failure = new Error('database temporarily unavailable');
    findUnique.mockRejectedValueOnce(failure);
    await expect(getProgramDetail('existing')).rejects.toBe(failure);
  });
});

for (const [language, page, metadata] of [
  ['Arabic', ArabicPage, arabicMetadata],
  ['English', EnglishPage, englishMetadata],
] as const) {
  describe(`${language} program indexation`, () => {
    for (const [part, load] of [['body', page], ['metadata', metadata]] as const) {
      it(`${part}: handles a confirmed absent slug without fabricating content`, async () => {
        findUnique.mockResolvedValueOnce(null);
        const result = load({ params: Promise.resolve({ slug: 'missing' }) });
        if (part === 'body') {
          await expect(result).rejects.toBe(missing);
          expect(notFound).toHaveBeenCalledExactlyOnceWith();
        } else {
          await expect(result).resolves.toEqual({});
          expect(notFound).not.toHaveBeenCalled();
        }
        expect(pricing).not.toHaveBeenCalled();
        expect(trialSeats).not.toHaveBeenCalled();
      });

      it(`${part}: throws on database failure without emitting not-found or empty metadata`, async () => {
        const failure = new Error('temporary connection failure');
        findUnique.mockRejectedValueOnce(failure);
        await expect(load({ params: Promise.resolve({ slug: 'existing' }) })).rejects.toBe(failure);
        expect(notFound).not.toHaveBeenCalled();
        expect(pricing).not.toHaveBeenCalled();
        expect(trialSeats).not.toHaveBeenCalled();
      });
    }

    it('still generates metadata and body for an existing program', async () => {
      findUnique.mockResolvedValue({
        id: 1, slug: 'existing', nameAr: 'برنامج', nameEn: 'Program',
        taglineAr: 'تعلم', taglineEn: 'Learn', slots: [],
      });
      const props = { params: Promise.resolve({ slug: 'existing' }) };
      // Google titles name the programme, its subject and "online" (lib/program-seo.ts).
      const meta = await metadata(props);
      expect(String(meta.title)).toMatch(/^Program: /);
      expect(String(meta.title)).toContain(language === 'Arabic' ? 'أونلاين' : 'online');
      expect(await page(props)).toBeTruthy();
      expect(notFound).not.toHaveBeenCalled();
    });
  });
}
