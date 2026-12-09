/**
 * Course structured data (schema.org JSON-LD) for a programme page.
 *
 * Every programme runs live ONLINE (owner decision, 3 Dec 2026), so each real
 * group (CourseRun) becomes an online CourseInstance with its start date and
 * weekly schedule; the course carries one Offer with the monthly fee in SAR.
 * Trial slots are not course instances (they are free one-off classes).
 */
import { CATALOG } from '@/lib/catalog';
import type { ProgramPricingRun } from '@/lib/program-pricing';
import { ogImageUrl } from '@/lib/site-url';

type ProgramForSchema = {
  slug: string; nameEn: string; descAr: string | null; descEn: string | null;
  ageMin: number; ageMax: number; coverImageUrl?: string | null;
};

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const ymd = (d: Date) => d.toISOString().slice(0, 10);

export function programSchema(
  program: ProgramForSchema,
  runs: ProgramPricingRun[] | null,
  lang: 'ar' | 'en',
  base: string,
) {
  const path = lang === 'ar' ? `/programs/${program.slug}` : `/en/programs/${program.slug}`;
  const url = `${base}${path}`;
  const lessonMin = CATALOG[program.slug]?.lessonMin;
  const open = (runs ?? []).filter((r) => r.monthlyPriceSar > 0);
  const lowest = open.length ? Math.min(...open.map((r) => r.monthlyPriceSar)) : null;
  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'Course',
        '@id': url,
        name: program.nameEn,
        description: (lang === 'ar' ? program.descAr : program.descEn) ?? undefined,
        url,
        inLanguage: lang === 'ar' ? 'ar' : 'en',
        // Stored URLs go through ogImageUrl (dev-host or relative legacy values never reach the page).
        ...(program.coverImageUrl ? { image: ogImageUrl(program.coverImageUrl) } : {}),
        provider: { '@type': 'EducationalOrganization', '@id': `${base}/#organization`, name: 'FunAdemy', url: base },
        audience: {
          '@type': 'EducationalAudience',
          educationalRole: 'student',
          suggestedMinAge: program.ageMin,
          suggestedMaxAge: program.ageMax,
        },
        educationalCredentialAwarded: lang === 'ar' ? 'شهادة إتمام' : 'Certificate of Completion',
        ...(lowest !== null ? {
          offers: {
            '@type': 'Offer',
            category: 'Subscription',
            price: lowest,
            priceCurrency: 'SAR',
            availability: 'https://schema.org/InStock',
            url: `${base}${lang === 'ar' ? '' : '/en'}/enroll?program=${encodeURIComponent(program.slug)}`,
          },
        } : {}),
        hasCourseInstance: open.map((r) => ({
          '@type': 'CourseInstance',
          courseMode: r.format === 'online' ? 'online' : 'onsite',
          ...(r.format === 'online'
            ? { location: { '@type': 'VirtualLocation', url: `${base}${lang === 'ar' ? '' : '/en'}/book` } }
            : {}),
          startDate: ymd(r.startDate),
          courseSchedule: {
            '@type': 'Schedule',
            repeatFrequency: 'P1W',
            byDay: `https://schema.org/${DAYS[r.weekday]}`,
            startTime: r.time,
            ...(lessonMin ? { duration: `PT${lessonMin}M` } : {}),
          },
        })),
      },
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: lang === 'ar' ? 'الرئيسية' : 'Home', item: lang === 'ar' ? base : `${base}/en` },
          { '@type': 'ListItem', position: 2, name: lang === 'ar' ? 'البرامج' : 'Programs', item: `${base}${lang === 'ar' ? '' : '/en'}/programs` },
          { '@type': 'ListItem', position: 3, name: program.nameEn, item: url },
        ],
      },
    ],
  };
}
