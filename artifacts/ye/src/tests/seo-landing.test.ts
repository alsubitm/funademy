/**
 * SEO round (Dec 2026): search landing pages, programme titles, the
 * organisation's structured data and the sitemap's language pairs.
 */
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

vi.mock('@/components/SiteHeader', () => ({ SiteHeader: () => null }));
vi.mock('@/components/SiteFooter', () => ({ SiteFooter: () => null }));
vi.mock('@/components/WhatsAppFloat', () => ({ WhatsAppFloat: () => null }));
vi.mock('@/lib/site-settings', () => ({
  getSiteSettings: async () => ({ 'offer.priceSar': 1500, 'offer.kitSar': 600, 'offer.siblingDiscountPct': 15, 'offer.startDate': '2027-02-07' }),
}));
vi.mock('@/lib/db', () => ({ prisma: { program: { findMany: async () => { throw new Error('db down'); } } } }));

import { GUIDES, GUIDE_SLUGS, priceFacts } from '@/lib/guides';
import { GuidePage, guideMetadata } from '@/components/guides/GuidePage';
import { BricksChallengeFaq } from '@/app/(ar)/programs/[slug]/BricksChallengeFaq';
import { programSeo } from '@/lib/program-seo';
import { organizationSchema, socialProfiles } from '@/lib/org-schema';
import { languagePair } from '@/app/sitemap';
import { offerNumbers } from '@/lib/offer-copy';

const offer = offerNumbers({});

describe('search landing pages', () => {
  it.each(GUIDE_SLUGS.flatMap((s) => [[s, 'ar'], [s, 'en']] as const))('%s (%s) has a short title, a ≤160-character description and no LEGO trademark', (slug, lang) => {
    const c = GUIDES[slug][lang];
    expect(`${c.title} | FunAdemy`.length).toBeLessThanOrEqual(70);
    expect(c.description.length).toBeLessThanOrEqual(160);
    const all = JSON.stringify({ ...c, faq: c.faq(offer) });
    expect(all).not.toMatch(/LEGO|ليغو/i);
    expect(c.faq(offer).length).toBeGreaterThanOrEqual(5);
  });

  it('takes prices and the start date from the owner panel', () => {
    const o = offerNumbers({ 'offer.priceSar': 1500, 'offer.kitSar': 600, 'offer.siblingDiscountPct': 15, 'offer.startDate': '2027-02-07' });
    expect(priceFacts(o, 'ar').monthly).toBe('١٥٠٠ ريال شهرياً للطفل شاملة الضريبة');
    expect(priceFacts(o, 'ar').first).toContain('٢١٠٠');
    expect(priceFacts(o, 'en').faqAnswer).toContain('2,100 SAR');
    expect(priceFacts(o, 'en').start).toBe('Classes start 7 February 2027');
    expect(priceFacts({ ...o, siblingPct: 0 }, 'en').sibling).toBe('');
  });

  it('renders the page with programmes (DB down → catalogue), prices and FAQ structured data', async () => {
    const html = renderToStaticMarkup(await GuidePage({ slug: 'coding-for-kids', lang: 'ar' }));
    expect(html).toContain('<h1>برمجة للأطفال أونلاين في كل مدن السعودية</h1>');
    for (const s of ['smartivo', 'algoplay', 'robotoys', 'algoc']) expect(html).toContain(`href="/programs/${s}"`);
    expect(html).toContain('١٥٠٠ ريال شهرياً');
    const ld = JSON.parse(html.match(/<script type="application\/ld\+json">(.*?)<\/script>/)![1]);
    const faq = ld['@graph'].find((n: { '@type': string }) => n['@type'] === 'FAQPage');
    expect(faq.mainEntity.length).toBe(GUIDES['coding-for-kids'].ar.faq(offer).length);
    expect(html).toContain('href="/robotics-for-kids"');
    const en = renderToStaticMarkup(await GuidePage({ slug: 'robotics-for-kids', lang: 'en' }));
    expect(en).toContain('href="/en/programs/robotoys"');
    expect(en).toContain('href="/en/book"');
  });

  it('declares canonical and Arabic/English alternates', () => {
    const m = guideMetadata('online-classes-for-kids', 'en');
    expect(String(m.alternates?.canonical)).toMatch(/\/en\/online-classes-for-kids$/);
    expect(Object.keys(m.alternates?.languages ?? {})).toEqual(['x-default', 'ar-SA', 'en-SA']);
  });
});

it('renders five Bricks Challenge answers matching FAQPage, including owner pricing and programme links', async () => {
  const html = renderToStaticMarkup(await BricksChallengeFaq());
  const schema = JSON.parse(html.match(/<script type="application\/ld\+json">(.*?)<\/script>/)![1]);
  const visible = [...html.matchAll(/<summary>(.*?)<\/summary><p>(.*?)<\/p>/g)];
  expect(visible).toHaveLength(5);
  expect(visible[2][2]).toBe('١٥٠٠ ريال شهرياً شاملة الضريبة. الشهر الأول ٢١٠٠ ريال لأنه يشمل الطقم والتوصيل، وللإخوة خصم ١٥٪ على رسوم الحصص.');
  expect(visible[4][2]).toContain('href="/programs/galileo-technic">Galileo Technic</a>');
  expect(visible[4][2]).toContain('href="/programs/algoplay">AlgoPlay</a>');
  expect(schema['@type']).toBe('FAQPage');
  expect(schema.mainEntity).toEqual(visible.map(([, name, answer]) => ({
    '@type': 'Question', name, acceptedAnswer: { '@type': 'Answer', text: answer.replace(/<[^>]+>/g, '') },
  })));
});

describe('programme Google titles', () => {
  const programs = [
    ['big-builders', 4, 6, 'يبني الصغار العالم من حولهم — أول مفاهيم العلوم بالمكعبات والقصص.', 'Little ones build the world around them — first science concepts through bricks and stories.'],
    ['algoc', 13, 18, 'هندسة البرمجة والروبوتات لليافعين — الطريق إلى التطوير الحقيقي', 'Software & robotics engineering for teens — the road to real development.'],
  ] as const;
  it.each(programs)('%s names the subject, ages and the free trial within Google’s limits', (slug, a, b, tar, ten) => {
    const ar = programSeo({ slug, nameEn: 'Name', ageMin: a, ageMax: b, taglineAr: tar, taglineEn: ten }, 'ar');
    const en = programSeo({ slug, nameEn: 'Name', ageMin: a, ageMax: b, taglineAr: tar, taglineEn: ten }, 'en');
    expect(ar.title).toContain('أونلاين');
    expect(en.title).toContain(`${a}–${b}`);
    expect(`${ar.title} | FunAdemy`.length).toBeLessThanOrEqual(70);
    expect(`${en.title} | FunAdemy`.length).toBeLessThanOrEqual(70);
    expect(ar.description.length).toBeLessThanOrEqual(160);
    expect(en.description.length).toBeLessThanOrEqual(160);
    expect(ar.description).toContain('حصة تجريبية مجانية');
    expect(en.description).toContain('free trial');
  });
  it('calls teenagers teens, not kids', () => {
    expect(programSeo({ slug: 'algoc', nameEn: 'AlgoC', ageMin: 13, ageMax: 18, taglineAr: '', taglineEn: '' }, 'en').title).toContain('for teens');
    expect(programSeo({ slug: 'smartivo', nameEn: 'Smartivo', ageMin: 4, ageMax: 6, taglineAr: '', taglineEn: '' }, 'ar').title).toContain('للأطفال ٤–٦ سنوات');
  });
});

describe('organisation structured data', () => {
  it('is an online EducationalOrganization for all of Saudi Arabia, with no map pin or opening hours', () => {
    const s = organizationSchema({ 'contact.phoneDisplay': '+966 50 555 1021', 'contact.email': 'admin@funademy.io', 'contact.instagram': 'https://www.instagram.com/funademy_sa/', 'contact.x': '' }, 'ar', 'https://funademy.io');
    const org = s['@graph'][0] as Record<string, any>;
    expect(org['@type']).toBe('EducationalOrganization');
    expect(org.areaServed).toEqual({ '@type': 'Country', name: 'Saudi Arabia' });
    expect(JSON.stringify(s)).not.toMatch(/LocalBusiness|GeoCoordinates|openingHours/);
    expect(org.sameAs).toEqual(['https://www.instagram.com/funademy_sa/']);
    expect(socialProfiles({ 'contact.facebook': 'javascript:alert(1)' })).toEqual([]);
  });
});

describe('sitemap language pairs', () => {
  it('pairs each Arabic page with its English page', () => {
    const base = 'https://funademy.io';
    expect(languagePair(`${base}/`, base).languages).toEqual({ 'ar-SA': `${base}/`, 'en-SA': `${base}/en`, 'x-default': `${base}/` });
    expect(languagePair(`${base}/en/coding-for-kids`, base).languages).toEqual({ 'ar-SA': `${base}/coding-for-kids`, 'en-SA': `${base}/en/coding-for-kids`, 'x-default': `${base}/coding-for-kids` });
  });
});
