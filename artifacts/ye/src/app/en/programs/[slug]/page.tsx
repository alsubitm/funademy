export const revalidate = 60;
import { getProgramDetail, getProgramSiblings } from '@/lib/program-detail-data';
import { loadProgramPricing } from '@/lib/program-pricing';
import { Metadata } from 'next';
import { prisma } from '@/lib/db';
import { safeQuery } from '@/lib/safe-query';
import { withTrialSeats } from '@/lib/trial-capacity';
import { notFound } from 'next/navigation';
import { siteUrl, ogImageUrl } from '@/lib/site-url';
import { buildPageMetadata } from '@/lib/page-metadata';
import { programSeo } from '@/lib/program-seo';
import { programSchema } from '@/lib/program-schema';
import { ProgramDetail } from '@/app/(ar)/programs/[slug]/ProgramDetail';

export async function generateMetadata(props: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await props.params;
  const program = await getProgramDetail(slug);
  if (program === null) return {};
  const base = siteUrl();
  const ogImage = ogImageUrl(program.coverImageUrl);
  // Subject, ages, "live online" and the free trial: what parents search for (lib/program-seo.ts).
  const { title, description } = programSeo(program, 'en');
  return buildPageMetadata({
    title,
    description,
    alternates: {
      canonical: `${base}/en/programs/${slug}`,
      languages: {
        'x-default': `${base}/programs/${slug}`,
        'ar-SA': `${base}/programs/${slug}`,
        'en-SA': `${base}/en/programs/${slug}`,
      },
    },
    openGraph: {
      type: 'website',
      locale: 'en_US',
      title: `${title} — FunAdemy`,
      description,
      images: [{ url: ogImage, width: 1200, height: 630, alt: program.nameEn }],
    },
    twitter: {
      card: 'summary_large_image',
      site: '@funademy',
      title: `${title} — FunAdemy`,
      description,
      images: [ogImage],
    },
  }, 'en');
}

export async function generateStaticParams() {
  // If the DB is unavailable/mismatched at build time, prebuild no pages;
  // they will render on demand at runtime instead of failing the publish.
  const programs = await safeQuery(() => prisma.program.findMany({ select: { slug: true } }), [], 'program-en:staticParams');
  return programs.map((p) => ({ slug: p.slug }));
}

export default async function ProgramPageEn(props: { params: Promise<{ slug: string }> }) {
  const { slug } = await props.params;
  const stored = await getProgramDetail(slug);

  if (stored === null) notFound();
  const program = { ...stored };
  const [slots, pricingRuns, allProgs] = await Promise.all([
    safeQuery(() => withTrialSeats(program.slots), program.slots, 'program:trialSeats'),
    loadProgramPricing(program.id),
    getProgramSiblings(),
  ]);
  program.slots = slots;
  const idx = allProgs.findIndex(p => p.id === program.id);
  const prevProg = idx > 0 ? allProgs[idx - 1] : null;
  const nextProg = idx < allProgs.length - 1 ? allProgs[idx + 1] : null;

  const base = siteUrl();
  // Course + breadcrumbs for Google (lib/program-schema.ts): one online instance per open group.
  const programJsonLd = programSchema(program, pricingRuns, 'en', base);

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(programJsonLd) }}
      />
      <ProgramDetail program={program} pricingRuns={pricingRuns} prevProg={prevProg} nextProg={nextProg} lang="en" />
    </>
  );
}
