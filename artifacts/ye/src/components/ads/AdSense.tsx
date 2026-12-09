import Script from 'next/script';
import { getSiteSettings } from '@/lib/site-settings';
import { adsenseClient, adsenseLoaderCode } from '@/lib/adsense';

/**
 * Google AdSense Auto ads, for BLOG pages only (rendered by the blog layouts).
 * Off with the owner-panel switch «إعلانات جوجل في المدونة». Loads after the
 * page has finished loading, so it never slows the article itself. Where the
 * ads appear (and which categories or competitors are blocked) is set in the
 * AdSense account.
 */
export async function BlogAdSense() {
  const settings = await getSiteSettings();
  if (!settings['switch.blogAds']) return null;
  const client = adsenseClient(settings);
  if (!client) return null;
  return <Script id="fa-adsense" strategy="lazyOnload">{adsenseLoaderCode(client)}</Script>;
}
