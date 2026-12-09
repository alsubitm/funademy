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

/**
 * The inline loader for AdSense Auto ads: decides personalised vs
 * non-personalised BEFORE Google's script loads, then adds it.
 * Without cookie consent (fa_consent = granted) Google gets
 * requestNonPersonalizedAds = 1. The ID is pattern-checked, so it cannot
 * inject script.
 */
export function adsenseLoaderCode(client: string): string {
  if (!ADSENSE_PATTERN.test(client)) return '';
  return (
    '(function(){' +
    'window.adsbygoogle=window.adsbygoogle||[];' +
    "var ok=false;try{ok=localStorage.getItem('fa_consent')==='granted';}catch(e){}" +
    'window.adsbygoogle.requestNonPersonalizedAds=ok?0:1;' +
    "var s=document.createElement('script');s.async=true;s.crossOrigin='anonymous';" +
    `s.src='https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${client}';` +
    'document.head.appendChild(s);' +
    '})();'
  );
}

