'use client';

import { useEffect } from 'react';

const BLOG_PATH = /^(\/en)?\/blog(\/|$)/;

/**
 * Google's Auto ads attach to the whole page (anchor and side ads, link
 * handlers) and stay after an in-app navigation. Blog pages are the only
 * place with ads, so when the visitor leaves the blog — by any link or the
 * back button — after the ad script has loaded, the destination is loaded
 * fresh, without Google's script. Mounted by the blog layouts.
 */
export function BlogAdsBoundary() {
  useEffect(() => () => {
    // Runs when the blog layout goes away (or briefly in development's double
    // mount, when the address is still a blog page and nothing happens).
    window.setTimeout(() => {
      const adsLoaded = Boolean(document.querySelector('script[src*="adsbygoogle.js"]'));
      if (adsLoaded && !BLOG_PATH.test(window.location.pathname)) window.location.reload();
    }, 0);
  }, []);
  return null;
}
