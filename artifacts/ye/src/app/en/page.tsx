export const revalidate = 300;
import type { Metadata } from 'next';
import { siteUrl } from '@/lib/site-url';
import { buildPageMetadata } from '@/lib/page-metadata';

export function generateMetadata(): Metadata {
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

import { WhatsAppFloat } from '@/components/WhatsAppFloat';
import { FunHome } from '@/components/home3/FunHome';
import { copy } from '@/components/home3/data';

const faqLd = {
  '@context': 'https://schema.org',
  '@type': 'FAQPage',
  mainEntity: ([1, 2, 3, 4] as const).map((n) => ({
    '@type': 'Question',
    name: copy.en[`faqQ${n}`],
    acceptedAnswer: { '@type': 'Answer', text: copy.en[`faqA${n}`] },
  })),
};

export default function EnglishHomePage() {
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(faqLd) }} />
      <FunHome lang="en" />
      <WhatsAppFloat lang="en" />
    </>
  );
}
