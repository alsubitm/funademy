/**
 * Ad tracking IDs from the owner panel (site settings), checked again with the
 * strict ID patterns before they reach any inline script. The Tag Manager id
 * stays env-only (NEXT_PUBLIC_GTM_ID).
 */
import { TRACKING, sanitizeTrackingIds, type TrackingIds } from '@/config/tracking';
import type { PublicSiteSettings, SiteSettings } from '@/lib/site-settings-defs';

export function trackingIdsFromSettings(s: SiteSettings | PublicSiteSettings): TrackingIds {
  return sanitizeTrackingIds({
    metaPixelId: s['tracking.metaPixelId'],
    snapPixelId: s['tracking.snapPixelId'],
    tiktokPixelId: s['tracking.tiktokPixelId'],
    tiktokPixelId2: s['tracking.tiktokPixelId2'],
    ga4Id: s['tracking.ga4Id'],
    googleAdsId: s['tracking.googleAdsId'],
    googleAdsLeadLabel: s['tracking.googleAdsLeadLabel'],
    googleAdsPurchaseLabel: s['tracking.googleAdsPurchaseLabel'],
    gtmId: TRACKING.gtmId,
  });
}
