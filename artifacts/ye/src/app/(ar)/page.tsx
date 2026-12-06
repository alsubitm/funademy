export const revalidate = 300;
import type { Metadata } from 'next';
import { siteUrl } from '@/lib/site-url';
import { buildPageMetadata } from '@/lib/page-metadata';
import { withSeo } from '@/lib/site-seo';

function baseMetadata(): Metadata {
  const base = siteUrl();
  const ogImage = `${base}/og-default.jpg`;
  return buildPageMetadata({
    title: { absolute: 'FunAdemy | حصص هندسة وبرمجة مباشرة أونلاين للأطفال في كل المملكة' },
    description:
      'FunAdemy تجهّز دورة أونلاين مباشرة مع مدرّب لشهر يناير 2027: مغامرات في الهندسة والبرمجة والروبوتات لأطفال كل مدن المملكة ضمن مجموعات صغيرة. للمجموعات والأسعار الحالية زر صفحة التسجيل.',
    openGraph: {
      siteName: 'FunAdemy',
      type: 'website',
      locale: 'ar_SA',
      url: `${base}/`,
      title: 'FunAdemy | حصص مباشرة أونلاين للأطفال',
      description: 'دورة أونلاين مباشرة مع مدرّب، قيد التجهيز لشهر يناير 2027. المجموعات والأسعار الحالية في صفحة التسجيل.',
      images: [{ url: ogImage, width: 1200, height: 630, alt: 'FunAdemy | حصص مباشرة أونلاين للأطفال' }],
    },
    twitter: {
      card: 'summary_large_image',
      site: '@funademy',
      title: 'FunAdemy | حصص مباشرة أونلاين للأطفال',
      description: 'دورة أونلاين مباشرة مع مدرّب، قيد التجهيز لشهر يناير 2027. المجموعات والأسعار الحالية في صفحة التسجيل.',
      images: [ogImage],
    },
    alternates: {
      canonical: `${base}/`,
      languages: {
        'x-default': `${base}/`,
        'ar-SA': `${base}/`,
        'en-SA': `${base}/en`,
      },
    },
  }, 'ar');
}
/** Google title/description and sharing picture from the owner panel, if set. */
export async function generateMetadata(): Promise<Metadata> {
  return withSeo('home', 'ar', baseMetadata());
}

import { WhatsAppFloat } from '@/components/WhatsAppFloat';
import { FunHome } from '@/components/home3/FunHome';
import { copy } from '@/components/home3/data';
import { applyOffer, offerNumbers, type OfferNumbers } from '@/lib/offer-copy';
import { getSiteSettings } from '@/lib/site-settings';
import { getPageTexts } from '@/lib/site-texts';
import { publishedReviews } from '@/lib/owner-reviews';
import { siteImageUrls } from '@/lib/site-images';

/** FAQ structured data; prices and dates follow the owner panel. */
function faqLdFor(offer: OfferNumbers, texts: Record<string, string>) {
  return {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: ([1, 2, 3, 4] as const).map((n) => ({
      '@type': 'Question',
      name: texts[`faqQ${n}`] ?? copy.ar[`faqQ${n}`],
      acceptedAnswer: { '@type': 'Answer', text: applyOffer(texts[`faqA${n}`] ?? copy.ar[`faqA${n}`], 'ar', offer) },
    })),
  };
}

export default async function HomePage() {
  // Wording changed in the owner panel replaces the code's default.
  const texts = await getPageTexts('home', 'ar');
  const settings = await getSiteSettings();
  const faqLd = faqLdFor(offerNumbers(settings), texts);
  // Parents' reviews appear only when the owner switches them on.
  const reviews = settings['home.showReviews'] ? await publishedReviews('ar') : [];
  // Pictures replaced in the owner panel (defaults otherwise).
  const images = await siteImageUrls();
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(faqLd) }} />
      <FunHome lang="ar" texts={texts} reviews={reviews} images={images} />
      <WhatsAppFloat lang="ar" />
    </>
  );
}
