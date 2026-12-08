export const revalidate = 300;
import { Metadata } from 'next';
import { prisma } from '@/lib/db';
import { safeQuery } from '@/lib/safe-query';
import { siteUrl } from '@/lib/site-url';
import { buildPageMetadata } from '@/lib/page-metadata';
import { withSeo } from '@/lib/site-seo';
import { ProgramsListing } from '@/components/ProgramsListing';

function baseMetadata(): Metadata {
  const base = siteUrl();
  return buildPageMetadata({
    title: 'Our Programs',
    description:
      'Three educational fields, seven e² Young Engineers certified programs for ages 4–18. Engineering, coding and robotics, live online from anywhere in Saudi Arabia.',
    alternates: {
      canonical: `${base}/en/programs`,
      languages: {
        'x-default': `${base}/programs`,
        'ar-SA': `${base}/programs`,
        'en-SA': `${base}/en/programs`,
      },
    },
    openGraph: {
      type: 'website',
      locale: 'en_US',
      title: 'Our Programs | FunAdemy',
      description:
        'Three educational fields, seven e² Young Engineers certified programs for ages 4–18.',
      images: [{ url: `${base}/og-default.jpg`, width: 1200, height: 630, alt: 'FunAdemy Programs' }],
    },
  }, 'en');
}
/** Google title/description and sharing picture from the owner panel, if set. */
export async function generateMetadata(): Promise<Metadata> {
  return withSeo('programs', 'en', baseMetadata());
}

export default async function ProgramsPageEn() {
  const programs = await safeQuery(
    () => prisma.program.findMany({ orderBy: { position: 'asc' } }),
    [],
    'programs-listing:en',
  );
  return <ProgramsListing programs={programs} lang="en" />;
}
