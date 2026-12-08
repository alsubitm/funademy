/**
 * Programme Course JSON-LD (lib/program-schema.ts), Dec 2026:
 * - each open group (CourseRun) is an ONLINE CourseInstance with its start
 *   date and weekly schedule (byDay URI, startTime, lesson length);
 * - no fake Riyadh street address for online groups;
 * - the course carries one Offer with the monthly fee in SAR;
 * - both programme pages use it.
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'fs';
import path from 'path';
import { programSchema } from '@/lib/program-schema';

const SRC = path.resolve(__dirname, '..');
const BASE = 'https://funademy.io';
const program = { slug: 'robotoys', nameEn: 'RoboToys', descAr: 'وصف', descEn: 'Description', ageMin: 9, ageMax: 12 };
const run = (id: number, weekday: number, time: string, monthlyPriceSar: number, format: 'online' | 'in_person' = 'online') => ({
  id, titleAr: 'مجموعة', titleEn: 'Group', startDate: new Date('2027-01-03T00:00:00Z'), weekday, time,
  format, location: 'أونلاين', monthlyPriceSar, kitFeeSar: 570,
});

describe('Course JSON-LD', () => {
  it('lists every open group as an online instance with its weekly schedule', () => {
    const graph = programSchema(program, [run(1, 0, '17:00', 1380), run(2, 2, '19:00', 1380)] as never, 'ar', BASE)['@graph'];
    const course = graph[0] as Record<string, any>;
    expect(course['@type']).toBe('Course');
    expect(course.provider['@id']).toBe(`${BASE}/#organization`);
    expect(course.hasCourseInstance).toHaveLength(2);
    const first = course.hasCourseInstance[0];
    expect(first.courseMode).toBe('online');
    expect(first.location).toEqual({ '@type': 'VirtualLocation', url: `${BASE}/book` });
    expect(first.startDate).toBe('2027-01-03');
    expect(first.courseSchedule).toMatchObject({ repeatFrequency: 'P1W', byDay: 'https://schema.org/Sunday', startTime: '17:00', duration: 'PT90M' });
    expect(JSON.stringify(course)).not.toContain('PostalAddress');
    expect(course.offers).toMatchObject({ '@type': 'Offer', category: 'Subscription', price: 1380, priceCurrency: 'SAR' });
  });

  it('uses English names and links on the English page, and omits the offer when no group is open', () => {
    const graph = programSchema(program, [], 'en', BASE)['@graph'] as Record<string, any>[];
    expect(graph[0].url).toBe(`${BASE}/en/programs/robotoys`);
    expect(graph[0].description).toBe('Description');
    expect(graph[0].offers).toBeUndefined();
    expect(graph[0].hasCourseInstance).toEqual([]);
    expect(graph[1].itemListElement.map((i: { name: string }) => i.name)).toEqual(['Home', 'Programs', 'RoboToys']);
  });

  it.each(['app/(ar)/programs/[slug]/page.tsx', 'app/en/programs/[slug]/page.tsx'])('%s renders it from the open groups', (rel) => {
    const src = readFileSync(path.join(SRC, rel), 'utf8');
    expect(src).toContain('programSchema(program, pricingRuns,');
    expect(src).toContain('JSON.stringify(programJsonLd)');
  });
});
