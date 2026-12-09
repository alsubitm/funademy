/**
 * Google AdSense helpers (client-safe, no JSX): the owner's publisher ID from
 * the owner panel and the blog pages' loader script.
 */
import { ADSENSE_PATTERN } from '@/lib/site-settings-defs';

/** The owner's AdSense publisher ID, if set and valid (it goes into a script). */
export function adsenseClient(settings: Record<string, unknown>): string {
  const id = String(settings['tracking.adsenseClientId'] ?? '').trim();
  return ADSENSE_PATTERN.test(id) ? id : '';
}

/** True when blog ads are switched on and the publisher ID is valid. */
export function blogAdsOn(settings: Record<string, unknown>): boolean {
  return Boolean(settings['switch.blogAds']) && Boolean(adsenseClient(settings));
}

/** Google's standard AdSense tag URL (the owner pasted this exact tag, 9 Dec 2026). */
export function adsenseScriptSrc(client: string): string {
  return ADSENSE_PATTERN.test(client)
    ? `https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${client}`
    : '';
}

/**
 * Inline code for the top of <head>: decides personalised vs non-personalised
 * ads BEFORE Google's tag can run. Without cookie consent
 * (fa_consent = granted) Google gets requestNonPersonalizedAds = 1.
 * It only sets a browser variable and loads nothing.
 */
export const ADSENSE_CONSENT_CODE =
  'window.adsbygoogle=window.adsbygoogle||[];' +
  "(function(){var ok=false;try{ok=localStorage.getItem('fa_consent')==='granted';}catch(e){}" +
  'window.adsbygoogle.requestNonPersonalizedAds=ok?0:1;})();';
