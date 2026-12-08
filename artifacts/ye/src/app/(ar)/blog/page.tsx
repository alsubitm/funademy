// Rendered at request time: build servers must not depend on DB state.
export const dynamic = 'force-dynamic';

import { Metadata } from 'next';
import { siteUrl } from '@/lib/site-url';
import { getBlogIndex } from '@/lib/blog-index';
import { buildPageMetadata } from '@/lib/page-metadata';
import { withSeo } from '@/lib/site-seo';
import { safeQuery } from '@/lib/safe-query';
import { BlogList } from '@/components/blog/BlogList';

function baseMetadata(): Metadata {
  const base = siteUrl();
  const ogImage = `${base}/og-default.jpg`;
  return buildPageMetadata({
    title: 'مدونة الأهالي: البرمجة والروبوتات للأطفال',
    description: 'مقالات ونصائح للأهالي عن تعليم البرمجة والروبوتات والهندسة للأطفال: متى يبدأ الطفل، وكيف يتعلم من البيت، وما الذي يناسب عمره.',
    alternates: {
      canonical: `${base}/blog`,
      languages: {
        'x-default': `${base}/blog`,
        'ar-SA': `${base}/blog`,
        'en-SA': `${base}/en/blog`,
      },
    },
    openGraph: {
      type: 'website',
      locale: 'ar_SA',
      title: 'مدونة FunAdemy: البرمجة والروبوتات للأطفال',
      description: 'مقالات ونصائح للأهالي عن تعليم البرمجة والروبوتات والهندسة للأطفال.',
      images: [{ url: ogImage, width: 1200, height: 630, alt: 'FunAdemy Blog' }],
    },
    twitter: {
      card: 'summary_large_image',
      title: 'مدونة FunAdemy: البرمجة والروبوتات للأطفال',
      description: 'مقالات ونصائح للأهالي عن تعليم البرمجة والروبوتات والهندسة للأطفال.',
      images: [ogImage],
    },
  }, 'ar');
}
/** Google title/description and sharing picture from the owner panel, if set. */
export async function generateMetadata(): Promise<Metadata> {
  return withSeo('blog', 'ar', baseMetadata());
}

export default async function BlogPage() {
  const posts = await safeQuery(
    getBlogIndex,
    null,
    'blog-ar:index',
  );
  return <BlogList posts={posts ?? []} lang="ar" unavailable={posts === null} />;
}
