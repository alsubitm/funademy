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
    title: 'برامجنا المعتمدة',
    description:
      'ثلاثة مجالات تعليمية وسبعة برامج معتمدة من e² Young Engineers للأعمار ٤–١٨. هندسة، برمجة، وروبوتات أونلاين مباشرة من أي مدينة في المملكة.',
    alternates: {
      canonical: `${base}/programs`,
      languages: {
        'x-default': `${base}/programs`,
        'ar-SA': `${base}/programs`,
        'en-SA': `${base}/en/programs`,
      },
    },
    openGraph: {
      type: 'website',
      locale: 'ar_SA',
      title: 'برامجنا المعتمدة | FunAdemy',
      description:
        'ثلاثة مجالات تعليمية وسبعة برامج معتمدة من e² Young Engineers للأعمار ٤–١٨.',
      images: [{ url: `${base}/og-default.jpg`, width: 1200, height: 630, alt: 'FunAdemy Programs' }],
    },
  }, 'ar');
}
/** Google title/description and sharing picture from the owner panel, if set. */
export async function generateMetadata(): Promise<Metadata> {
  return withSeo('programs', 'ar', baseMetadata());
}

export default async function ProgramsPage() {
  const programs = await safeQuery(
    () => prisma.program.findMany({ orderBy: { position: 'asc' } }),
    [],
    'programs-listing:ar',
  );
  return <ProgramsListing programs={programs} lang="ar" />;
}
