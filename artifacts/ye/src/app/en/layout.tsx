import { baloo, plexArabic, plexMono, spaceGrotesk, manrope, notoArabic } from '../fonts';
import { siteUrl } from '@/lib/site-url';
import { buildSocialMetadata } from '@/lib/page-metadata';
import { getSiteSettings, publicSettings } from '@/lib/site-settings';
import { SiteSettingsProvider } from '@/components/SiteSettingsProvider';
import { SiteNoticeBar } from '@/components/ContactBits';
import { trackingIdsFromSettings } from '@/lib/tracking-settings';
import { organizationSchema } from '@/lib/org-schema';
import { ADSENSE_CONSENT_CODE, adsenseClient, blogAdsOn } from '@/lib/adsense';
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

  const orgSchema = organizationSchema(settings, 'en', base);

  return (
    <html lang="en" dir="ltr" className={`${baloo.variable} ${plexArabic.variable} ${plexMono.variable} ${spaceGrotesk.variable} ${manrope.variable} ${notoArabic.variable}`}>
      <head>
        {/* Google AdSense site ownership (ads themselves load on blog pages only). */}
        {adsenseClient(settings) ? <meta name="google-adsense-account" content={adsenseClient(settings)} /> : null}
        {/* Set before the blog AdSense tag can run: non-personalised ads without cookie consent. */}
        {blogAdsOn(settings) ? <script dangerouslySetInnerHTML={{ __html: ADSENSE_CONSENT_CODE }} /> : null}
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
