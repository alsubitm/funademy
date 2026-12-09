import { getSiteSettings } from '@/lib/site-settings';
import { adsenseClient, adsenseScriptSrc, blogAdsOn } from '@/lib/adsense';

/**
 * Google AdSense Auto ads, for BLOG pages only (rendered by the blog layouts).
 * It is Google's standard tag, as the owner pasted it from AdSense, so it sits
 * in the page's HTML where Google's site check can see it (React places it in
 * <head>). The root layouts set the non-personalised-ads flag first
 * (ADSENSE_CONSENT_CODE). Off with the owner-panel switch
 * «إعلانات جوجل في المدونة». Where the ads appear (and which categories or
 * competitors are blocked) is set in the AdSense account.
 */
export async function BlogAdSense() {
  const settings = await getSiteSettings();
  if (!blogAdsOn(settings)) return null;
  return <script async src={adsenseScriptSrc(adsenseClient(settings))} crossOrigin="anonymous" />;
}
