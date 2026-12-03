/**
 * Public offer wording (owner decision, Dec 2026): from 3 January 2027 every
 * programme runs BOTH live online (anywhere in Saudi Arabia, kit delivered by
 * SMSA) and in person in Riyadh. The site previously contradicted itself
 * (homepage "online only", every other page "in-person only"); these checks
 * keep every public surface on the same message.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import path from 'path';
import { CATALOG } from '@/lib/catalog';
import { copy } from '@/components/home3/data';
import { dict } from '@/lib/i18n';
import { OFFER } from '@/config/offer';

const SRC = path.resolve(__dirname, '..');
const read = (rel: string) => readFileSync(path.join(SRC, rel), 'utf8');

// Wording that would promise a single format only.
const IN_PERSON_ONLY = /all (our )?programs are in[- ]person|جميع (برامجنا|البرامج) حضوري|Programs are in-person classes in Riyadh|in-person classes in Riyadh in three fields/i;
const ONLINE_ONLY = /online only|أونلاين فقط|preparing its first online course|قيد التجهيز/i;
const BOTH_AR = /أونلاين[\s\S]*حضوري|حضوري[\s\S]*أونلاين/;
const BOTH_EN = /online[\s\S]*in[- ]person|in[- ]person[\s\S]*online/i;

const PUBLIC_FILES = [
  'components/home3/data.ts',
  'components/home3/OnlineCourse.tsx',
  'lib/i18n.ts',
  'lib/catalog.ts',
  'app/(ar)/contact/dict.ts',
  'app/(ar)/layout.tsx',
  'app/en/layout.tsx',
  'app/llms.txt/route.ts',
];

describe('public offer wording is consistent: online + in person', () => {
  it('every catalogue programme is offered online or in person', () => {
    for (const [slug, spec] of Object.entries(CATALOG)) {
      expect(spec.formatEn, slug).toBe('Online or in person');
      expect(spec.formatAr, slug).toBe('أونلاين أو حضوري');
    }
  });

  it('the inner-page banner announces January 2027 with both formats', () => {
    expect(dict.ar.topBanner).toMatch(BOTH_AR);
    expect(dict.en.topBanner).toMatch(BOTH_EN);
    expect(dict.ar.topBanner).toContain('٢٠٢٧');
    expect(dict.en.topBanner).toContain('2027');
  });

  it('the homepage hero states both formats and the start date', () => {
    expect(copy.ar.heroDescription).toMatch(BOTH_AR);
    expect(copy.en.heroDescription).toMatch(BOTH_EN);
    expect(copy.ar.heroDescription).toContain('٣ يناير ٢٠٢٧');
    expect(copy.en.heroDescription).toContain('3 January 2027');
    expect(copy.en.heroTitle1).not.toMatch(/\.$/);
    expect(copy.ar.heroTitle1).not.toMatch(/\.$/);
  });

  it('the shared offer facts match the owner decisions', () => {
    expect(OFFER).toMatchObject({ startDateIso: '2027-01-03', priceSar: 1380, kitSar: 570, onlineFirstMonthSar: 1950, siblingDiscountPct: 10 });
    expect(OFFER.priceSar + OFFER.kitSar).toBe(OFFER.onlineFirstMonthSar);
    expect(OFFER.ar.formats).toMatch(BOTH_AR);
    expect(OFFER.en.formats).toMatch(BOTH_EN);
  });

  for (const rel of PUBLIC_FILES) {
    it(`${rel} never promises a single format and never links the retired NELC page`, () => {
      const src = read(rel);
      expect(src).not.toMatch(IN_PERSON_ONLY);
      expect(src).not.toMatch(ONLINE_ONLY);
      expect(src).not.toMatch(/['"(]\$?\{?base\}?\/(en\/)?nelc['")]|['"]\/(en\/)?nelc['"]/);
    });
  }

  it('the homepage leads with the free-trial booking, not an email draft', () => {
    const home = read('components/home3/FunHome.tsx');
    expect(home).toContain('data-testid="link-hero-trial"');
    expect(home).toContain('data-testid="link-header-trial"');
    expect(home).not.toContain('mailto:${EMAIL}?subject');
    expect(home).not.toMatch(/\['\/admin',/);
  });
});
