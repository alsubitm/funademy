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
    title: 'Blog | STEM & Engineering Tips for Parents',
    description: "Articles and tips for parents on STEM education and LEGO® engineering for kids across Saudi Arabia. Activities and ideas to build your child's skills with FunAdemy.",
    alternates: {
      canonical: `${base}/en/blog`,
      languages: {
        'x-default': `${base}/blog`,
        'ar-SA': `${base}/blog`,
        'en-SA': `${base}/en/blog`,
      },
    },
    openGraph: {
      type: 'website',
      locale: 'en_SA',
      title: 'FunAdemy Blog | STEM & Engineering Tips for Kids',
      description: "Articles and tips for parents on STEM education and LEGO® engineering for kids across Saudi Arabia.",
      images: [{ url: ogImage, width: 1200, height: 630, alt: 'FunAdemy Blog' }],
    },
    twitter: {
      card: 'summary_large_image',
      title: 'FunAdemy Blog | STEM & Engineering Tips for Kids',
      description: "Articles and tips for parents on STEM education and LEGO® engineering for kids across Saudi Arabia.",
      images: [ogImage],
    },
  }, 'en');
}
/** Google title/description and sharing picture from the owner panel, if set. */
export async function generateMetadata(): Promise<Metadata> {
  return withSeo('blog', 'en', baseMetadata());
}

export default async function BlogPageEn() {
  const posts = await safeQuery(
    getBlogIndex,
    null,
    'blog-en:index',
  );
  return <BlogList posts={posts ?? []} lang="en" unavailable={posts === null} />;
}
