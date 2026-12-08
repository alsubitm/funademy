/**
 * Public offer wording (owner decision, 3 Dec 2026): from 3 January 2027 every
 * programme runs LIVE ONLINE only (anywhere in Saudi Arabia, kit delivered by
 * SMSA). 3 Jan – early Jun 2027 is Part 1; the rest continues in Part 2.
 * The site previously contradicted itself (homepage "online only", other pages
 * "in-person only", then "online or in person"); these checks keep every
 * public surface on the same message.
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

// Wording that would promise in-person classes or a "coming soon" course.
const IN_PERSON_PROMISE = /حضوري في الرياض|حضوريًا في الرياض|حصص(اً|ًا)? حضوري|in[- ]person (classes )?in Riyadh|or in[- ]person|online or in[- ]person|venue to be announced|المقر يُعلن/i;
const NOT_READY = /preparing its first online course|قيد التجهيز|in preparation/i;
const ONLINE_AR = /أونلاين/;
const ONLINE_EN = /online/i;

const PUBLIC_FILES = [
  'config/offer.ts',
  'components/home3/data.ts',
  'components/home3/OnlineCourse.tsx',
  'lib/i18n.ts',
  'lib/catalog.ts',
  'app/(ar)/contact/dict.ts',
  'app/(ar)/layout.tsx',
  'app/en/layout.tsx',
  'app/llms.txt/route.ts',
  'app/(ar)/programs/page.tsx',
  'app/en/programs/page.tsx',
  'app/(ar)/enroll/page.tsx',
  'app/en/enroll/page.tsx',
  'app/(ar)/book/page.tsx',
  'app/en/book/page.tsx',
  'app/(ar)/terms/page.tsx',
  'app/en/terms/page.tsx',
];

describe('public offer wording is consistent: live online only', () => {
  it('every catalogue programme is live online', () => {
    for (const [slug, spec] of Object.entries(CATALOG)) {
      expect(spec.formatEn, slug).toBe('Live online');
      expect(spec.formatAr, slug).toBe('أونلاين مباشر');
    }
  });

  it('the inner-page banner announces January 2027 online', () => {
    expect(dict.ar.topBanner).toBe(OFFER.ar.banner);
    expect(dict.en.topBanner).toBe(OFFER.en.banner);
    expect(dict.ar.legendOnline).toBe('أونلاين');
    expect(dict.en.legendOnline).toBe('Online');
  });

  it('the homepage hero states online and the start date', () => {
    expect(copy.ar.heroDescription).toMatch(ONLINE_AR);
    expect(copy.en.heroDescription).toMatch(ONLINE_EN);
    expect(copy.ar.heroDescription).toContain('٣ يناير ٢٠٢٧');
    expect(copy.en.heroDescription).toContain('3 January 2027');
    expect(copy.en.heroTitle1).not.toMatch(/\.$/);
    expect(copy.ar.heroTitle1).not.toMatch(/\.$/);
  });

  it('the shared offer facts match the owner decisions', () => {
    expect(OFFER).toMatchObject({ startDateIso: '2027-01-03', priceSar: 1380, kitSar: 570, onlineFirstMonthSar: 1950, siblingDiscountPct: 10 });
    expect(OFFER.priceSar + OFFER.kitSar).toBe(OFFER.onlineFirstMonthSar);
    expect(OFFER.ar.formatShort).toBe('أونلاين مباشر');
    expect(OFFER.en.formatShort).toBe('Live online');
    expect(OFFER.ar.term).toContain('الجزء الثاني');
    expect(OFFER.en.term).toContain('Part 2');
    expect(OFFER.ar.term).toContain('سبتمبر ٢٠٢٧');
    expect(OFFER.en.term).toContain('September 2027');
    expect(OFFER).not.toHaveProperty('ar.venue');
  });

  for (const rel of PUBLIC_FILES) {
    it(`${rel} promises no in-person classes, no "coming soon" course and no retired NELC link`, () => {
      const src = read(rel);
      expect(src).not.toMatch(IN_PERSON_PROMISE);
      expect(src).not.toMatch(NOT_READY);
      expect(src).not.toMatch(/['"(]\$?\{?base\}?\/(en\/)?nelc['")]|['"]\/(en\/)?nelc['"]/);
    });
  }

  it('program pages describe the course as online only for search engines', () => {
    // Course JSON-LD comes from lib/program-schema.ts: every open group is an online instance.
    for (const rel of ['app/(ar)/programs/[slug]/page.tsx', 'app/en/programs/[slug]/page.tsx']) {
      expect(read(rel)).toContain('programSchema(program, pricingRuns,');
    }
    expect(read('lib/program-schema.ts')).toContain("courseMode: r.format === 'online' ? 'online' : 'onsite'");
    expect(read('lib/program-schema.ts')).toContain("'@type': 'VirtualLocation'");
  });

  it('the homepage leads with the free-trial booking, not an email draft', () => {
    const home = read('components/home3/FunHome.tsx');
    expect(home).toContain('data-testid="link-hero-trial"');
    expect(home).toContain('data-testid="link-header-trial"');
    expect(home).toContain('data-testid="link-sticky-trial"');
    expect(home).not.toContain('mailto:${EMAIL}?subject');
    expect(home).not.toMatch(/\['\/admin',/);
  });

  it('the terms state the owner refund rule, not pro-rata refunds', () => {
    const ar = read('app/(ar)/terms/page.tsx');
    const en = read('app/en/terms/page.tsx');
    expect(ar).toContain('خلال ٧ أيام من الدفع، أو في أي وقت قبل أول حصة لطفلك');
    expect(ar).toContain('تُسترد فقط عند إعادة الطقم');
    expect(ar).not.toContain('يُخصم ما يعادل قيمة الحصص المنفذة');
    expect(en).toContain('within 7 days of paying, or at any time before your child’s first class');
    expect(en).toContain('refunded only if the kit is returned');
    expect(en).not.toContain('the value of delivered classes is deducted');
    expect(read('lib/chat-knowledge.ts')).not.toContain('delivered classes deducted');
  });

  it('the chat assistant is told the current offer', () => {
    const k = read('lib/chat-knowledge.ts');
    expect(k).toContain("id: 'policy:offer'");
    expect(k).not.toContain('${p.format}');
  });
});
