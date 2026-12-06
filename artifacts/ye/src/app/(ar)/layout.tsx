import { baloo, plexArabic, plexMono, spaceGrotesk, manrope, notoArabic } from '../fonts';
import { siteUrl } from '@/lib/site-url';
import { buildSocialMetadata } from '@/lib/page-metadata';
import { PHONE_DISPLAY } from '@/lib/constants';
import '../globals.css';
import '../v3.css';
import type { Metadata, Viewport } from 'next';
import { PublicChatMount } from '@/components/chat/PublicChatMount';
import { Tracking } from '@/components/tracking/Tracking';

const SITE_URL = siteUrl();

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  // userScalable must remain enabled for WCAG 1.4.4 (Resize Text) compliance
};
export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: 'FunAdemy — حيث المتعة تلتقي بالأكاديمية',
    template: '%s | FunAdemy',
  },
  description:
    'FunAdemy — حيث المتعة تلتقي بالأكاديمية. تعليم STEM عبر نماذج LEGO® للأطفال من ٤ إلى ١٨ سنة. e² Young Engineers، ترخيص فالكون آي.',
  ...buildSocialMetadata({
    canonical: `${SITE_URL}/`,
    title: 'FunAdemy — حيث المتعة تلتقي بالأكاديمية',
    description:
      'هندسة وبرمجة وروبوتات للأطفال مع e² Young Engineers: حصص أونلاين مباشرة لكل مدن المملكة، من ٣ يناير ٢٠٢٧. احجز حصة تجريبية مجانية.',
  }, 'ar'),
  // Google AdSense site-ownership check only (no ad script is loaded).
  other: { 'google-adsense-account': 'ca-pub-2170433211489805' },
};

export default function ArabicRootLayout({ children }: { children: React.ReactNode }) {
  const base = siteUrl();

  const orgSchema = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'Organization',
        '@id': `${base}/#organization`,
        name: 'FunAdemy — e² Young Engineers Riyadh',
        alternateName: 'فناديمي — يونج إنجنيرز الرياض',
        url: base,
        logo: {
          '@type': 'ImageObject',
          url: `${base}/brand/ye-logo.svg`,
        },
        contactPoint: {
          '@type': 'ContactPoint',
          contactType: 'customer service',
          telephone: PHONE_DISPLAY,
          areaServed: 'SA',
          availableLanguage: ['Arabic', 'English'],
        },
        address: {
          '@type': 'PostalAddress',
          addressLocality: 'Riyadh',
          addressCountry: 'SA',
        },
        sameAs: [
          'https://www.instagram.com/funademy_sa/',
          'https://twitter.com/funademy',
          'https://www.facebook.com/funademy.sa/',
          'https://www.youtube.com/@funademy',
        ],
      },
      {
        '@type': 'LocalBusiness',
        '@id': `${base}/#localbusiness`,
        name: 'FunAdemy — e² Young Engineers Riyadh',
        telephone: PHONE_DISPLAY,
        url: base,
        image: `${base}/brand/ye-logo.svg`,
        address: {
          '@type': 'PostalAddress',
          addressLocality: 'Riyadh',
          addressRegion: 'Riyadh Province',
          addressCountry: 'SA',
        },
        geo: {
          '@type': 'GeoCoordinates',
          latitude: 24.7136,
          longitude: 46.6753,
        },
        openingHoursSpecification: [
          {
            '@type': 'OpeningHoursSpecification',
            dayOfWeek: ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday'],
            opens: '16:00',
            closes: '21:00',
          },
          {
            '@type': 'OpeningHoursSpecification',
            dayOfWeek: ['Friday', 'Saturday'],
            opens: '10:00',
            closes: '20:00',
          },
        ],
        priceRange: '$$',
        currenciesAccepted: 'SAR',
        paymentAccepted: 'Cash, Credit Card',
        areaServed: { '@type': 'City', name: 'Riyadh' },
      },
      {
        '@type': 'WebSite',
        '@id': `${base}/#website`,
        url: base,
        name: 'FunAdemy',
        inLanguage: ['ar', 'en'],
        publisher: { '@id': `${base}/#organization` },
      },
    ],
  };

  return (
    <html lang="ar" dir="rtl" className={`${baloo.variable} ${plexArabic.variable} ${plexMono.variable} ${spaceGrotesk.variable} ${manrope.variable} ${notoArabic.variable}`}>
      <head>
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(orgSchema) }}
        />
      </head>
      <body>
        {children}
        <PublicChatMount lang="ar" />
        <Tracking lang="ar" />
      </body>
    </html>
  );
}
