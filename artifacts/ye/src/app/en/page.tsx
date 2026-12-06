export const revalidate = 300;
import type { Metadata } from 'next';
import { siteUrl } from '@/lib/site-url';
import { buildPageMetadata } from '@/lib/page-metadata';
import { withSeo } from '@/lib/site-seo';

function baseMetadata(): Metadata {
  const base = siteUrl();
  return buildPageMetadata({
    title: { absolute: 'FunAdemy | Live online engineering classes for kids in Saudi Arabia' },
    description:
      'FunAdemy is preparing a live, tutor-led online course for January 2027: small-group engineering, coding and robotics adventures for families across Saudi Arabia. See the enrolment page for current groups and prices.',
    alternates: {
      canonical: `${base}/en`,
      languages: {
        'x-default': `${base}/`,
        'ar-SA': `${base}/`,
        'en-SA': `${base}/en`,
      },
    },
  }, 'en');
}
/** Google title/description and sharing picture from the owner panel, if set. */
export async function generateMetadata(): Promise<Metadata> {
  return withSeo('home', 'en', baseMetadata());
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
      name: texts[`faqQ${n}`] ?? copy.en[`faqQ${n}`],
      acceptedAnswer: { '@type': 'Answer', text: applyOffer(texts[`faqA${n}`] ?? copy.en[`faqA${n}`], 'en', offer) },
    })),
  };
}

export default async function EnglishHomePage() {
  // Wording changed in the owner panel replaces the code's default.
  const texts = await getPageTexts('home', 'en');
  const settings = await getSiteSettings();
  const faqLd = faqLdFor(offerNumbers(settings), texts);
  // Parents' reviews appear only when the owner switches them on.
  const reviews = settings['home.showReviews'] ? await publishedReviews('en') : [];
  // Pictures replaced in the owner panel (defaults otherwise).
  const images = await siteImageUrls();
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(faqLd) }} />
      <FunHome lang="en" texts={texts} reviews={reviews} images={images} />
      <WhatsAppFloat lang="en" />
    </>
  );
}
