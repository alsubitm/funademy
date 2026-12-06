import { baloo, plexArabic, plexMono, spaceGrotesk, manrope, notoArabic } from '../fonts';
import { siteUrl } from '@/lib/site-url';
import { buildSocialMetadata } from '@/lib/page-metadata';
import { getSiteSettings, publicSettings } from '@/lib/site-settings';
import { SiteSettingsProvider } from '@/components/SiteSettingsProvider';
import { SiteNoticeBar } from '@/components/ContactBits';
import { trackingIdsFromSettings } from '@/lib/tracking-settings';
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
    default: 'FunAdemy — Where Fun Meets Academy',
    template: '%s | FunAdemy',
  },
  description:
    'Engineering, coding and robotics for kids with e² Young Engineers: live online classes anywhere in Saudi Arabia, from 3 January 2027. Book a free trial.',
  ...buildSocialMetadata({
    canonical: `${SITE_URL}/en`,
    title: 'FunAdemy — Where Fun Meets Academy',
    description:
      'Engineering, coding and robotics for kids with e² Young Engineers: live online classes anywhere in Saudi Arabia, from 3 January 2027. Book a free trial.',
  }, 'en'),
};

// Pages refresh at least every 5 minutes so owner-panel changes always reach
// every server instance (saving also refreshes them at once on its instance).
export const revalidate = 300;

export default async function EnglishRootLayout({ children }: { children: React.ReactNode }) {
  const base = siteUrl();
  // Owner-panel settings (never throws; code defaults when the DB is unreachable).
  const settings = await getSiteSettings();
  const shared = publicSettings(settings);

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
          telephone: settings['contact.phoneDisplay'],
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
        telephone: settings['contact.phoneDisplay'],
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
        // Classes are live online for every city (business address stays Riyadh).
        areaServed: { '@type': 'Country', name: 'Saudi Arabia' },
      },
      {
        '@type': 'WebSite',
        '@id': `${base}/en#website`,
        url: `${base}/en`,
        name: 'FunAdemy',
        inLanguage: 'en',
        publisher: { '@id': `${base}/#organization` },
      },
    ],
  };

  return (
    <html lang="en" dir="ltr" className={`${baloo.variable} ${plexArabic.variable} ${plexMono.variable} ${spaceGrotesk.variable} ${manrope.variable} ${notoArabic.variable}`}>
      <head>
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(orgSchema) }}
        />
      </head>
      <body>
        <SiteSettingsProvider value={shared}>
          <SiteNoticeBar lang="en" />
          {children}
          <PublicChatMount lang="en" />
          <Tracking lang="en" ids={trackingIdsFromSettings(settings)} />
        </SiteSettingsProvider>
      </body>
    </html>
  );
}
