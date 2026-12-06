/**
 * One shared name for a class group: programme (English e² name) + weekday +
 * time. All January 2027 groups share the title «دفعة يناير ٢٠٢٧», so the
 * title alone can't tell them apart (panels review, 6 Dec 2026).
 */
import { describe, expect, it } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { compareRuns, programName, runLabel, runTitle, runWhen } from '@/lib/run-label';
import { ProgramName, RunName } from '@/components/RunName';
import { runOptionLabel } from '@/components/admin/RunPicker';
import { makeupSessionLabel } from '@/components/admin/MakeupTab';

const bricks = { nameEn: 'Bricks Challenge', nameAr: 'تحدي المكعبات' };
const jan = (weekday: number, time: string, program = bricks) => ({
  weekday, time, program, titleAr: 'دفعة يناير ٢٠٢٧', titleEn: null as string | null,
});

describe('runLabel', () => {
  it('names a group by English programme name, weekday and time', () => {
    expect(runLabel(jan(0, '17:00'), 'ar')).toBe('Bricks Challenge · الأحد 17:00');
    expect(runLabel(jan(2, '19:00'), 'ar')).toBe('Bricks Challenge · الثلاثاء 19:00');
    expect(runLabel(jan(4, '17:00'), 'en')).toBe('Bricks Challenge · Thursday 17:00');
  });

  it('never uses the Arabic programme translation (owner decision)', () => {
    expect(runLabel(jan(0, '17:00'), 'ar')).not.toContain('تحدي المكعبات');
    expect(programName(bricks)).toBe('Bricks Challenge');
  });

  it('tells apart the groups that share «دفعة يناير ٢٠٢٧»', () => {
    const groups = [0, 2, 4].flatMap((d) => ['17:00', '19:00'].map((t) => jan(d, t)));
    expect(new Set(groups.map((g) => runLabel(g, 'ar'))).size).toBe(groups.length);
  });

  it('can append the group title and use Arabic-Indic digits', () => {
    expect(runLabel(jan(0, '17:00'), 'ar', { withTitle: true })).toBe('Bricks Challenge · الأحد 17:00 · دفعة يناير ٢٠٢٧');
    expect(runLabel(jan(0, '17:00'), 'ar', { digits: 'arab' })).toBe('Bricks Challenge · الأحد ١٧:٠٠');
    expect(runWhen({ weekday: 6, time: '09:30' }, 'en')).toBe('Saturday 09:30');
  });

  it('falls back between title languages and skips empty parts', () => {
    expect(runTitle({ titleAr: null, titleEn: 'January 2027' }, 'ar')).toBe('January 2027');
    expect(runTitle({ titleAr: 'دفعة', titleEn: null }, 'en')).toBe('دفعة');
    expect(runLabel({ weekday: 0, time: '17:00', program: null }, 'ar')).toBe('الأحد 17:00');
    expect(runLabel({ ...jan(0, '17:00'), titleAr: null }, 'ar', { withTitle: true })).toBe('Bricks Challenge · الأحد 17:00');
  });

  it('sorts active groups first, then by day and time', () => {
    const algo = { nameEn: 'AlgoPlay', nameAr: 'ألجوبلاي' };
    const runs = [
      { ...jan(2, '17:00'), id: 1, active: true },
      { ...jan(0, '19:00', algo), id: 2, active: true },
      { ...jan(0, '17:00'), id: 3, active: false },
      { ...jan(0, '17:00'), id: 4, active: true },
    ];
    expect([...runs].sort(compareRuns).map((r) => r.id)).toEqual([4, 2, 1, 3]);
  });
});

describe('RunName / ProgramName (JSX)', () => {
  it('isolates the English name in <bdi> so it reads correctly inside RTL text', () => {
    expect(renderToStaticMarkup(createElement(ProgramName, { program: bricks }))).toBe('<bdi>Bricks Challenge</bdi>');
    expect(renderToStaticMarkup(createElement(RunName, { run: jan(0, '17:00'), lang: 'ar' })))
      .toBe('<bdi>Bricks Challenge</bdi> · الأحد 17:00');
    expect(renderToStaticMarkup(createElement(RunName, { run: jan(0, '17:00'), lang: 'ar', withTitle: true, digits: 'arab' })))
      .toBe('<bdi>Bricks Challenge</bdi> · الأحد ١٧:٠٠ · دفعة يناير ٢٠٢٧');
  });
});

describe('admin pickers use the same naming', () => {
  it('run picker (progress tab) shows programme, day, time, title and id', () => {
    expect(runOptionLabel({ id: 12, titleAr: 'دفعة يناير ٢٠٢٧', time: '17:00', weekday: 0, startDate: '2027-01-03', program: { id: 3, ...bricks } }))
      .toBe('Bricks Challenge · الأحد 17:00 · دفعة يناير ٢٠٢٧ · #12');
  });

  it('make-up picker puts date, day and time first, then the group', () => {
    expect(makeupSessionLabel({ date: '2027-01-05T14:00:00.000Z', courseRun: { ...jan(2, '17:00') } }))
      .toBe('05/01/2027 الثلاثاء 17:00 · Bricks Challenge · دفعة يناير ٢٠٢٧');
  });
});
