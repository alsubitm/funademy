/**
 * Ad / analytics IDs (owner has Meta, Snapchat, TikTok and Google accounts,
 * Dec 2026). These are PUBLIC identifiers (they appear in every page's code),
 * not secrets. Fill them in here, or override with NEXT_PUBLIC_* env vars.
 *
 * Every value is validated against a strict pattern before it is placed in an
 * inline script; anything else disables that platform. A platform with no
 * valid ID never loads. Nothing loads before the visitor accepts the cookie
 * notice (see components/tracking/Tracking.tsx).
 */
const RAW = {
  /** Meta Events Manager → Data sources → Pixel ID (15–16 digits). */
  metaPixelId: process.env.NEXT_PUBLIC_META_PIXEL_ID ?? '1186143153793591', // owner, 6 Dec 2026
  /** Snapchat Ads Manager → Events Manager → Pixel ID (a UUID). */
  snapPixelId: process.env.NEXT_PUBLIC_SNAP_PIXEL_ID ?? '',
  /** TikTok Ads Manager → Tools → Events → Web events → Pixel ID (e.g. C1A2B3…). */
  tiktokPixelId: process.env.NEXT_PUBLIC_TIKTOK_PIXEL_ID ?? 'DCBF7QRC77U56QARDUSG', // owner's new pixel, 7 Dec 2026
  /** Optional second TikTok pixel; both receive every page view and conversion. */
  tiktokPixelId2: process.env.NEXT_PUBLIC_TIKTOK_PIXEL_ID_2 ?? 'DCB987RC77UA64125AP0', // owner's older pixel, kept alongside (7 Dec 2026)
  /** Google Analytics → Admin → Data streams → Web → Measurement ID (G-…). */
  ga4Id: process.env.NEXT_PUBLIC_GA4_ID ?? 'G-7CX42JC7NH', // owner, 6 Dec 2026
  /** Google Ads → Goals → Conversions → tag setup: conversion ID (AW-…). */
  googleAdsId: process.env.NEXT_PUBLIC_GOOGLE_ADS_ID ?? '',
  /** Google Tag Manager → container ID (GTM-…). Owner's container, Dec 2026. */
  // Off since 6 Dec 2026: the container (GTM-5NQDNCM2) held only the GA4 tag,
  // which recorded page views but ignored the site's events (trial booked,
  // payment, WhatsApp), so Google Ads could never see a conversion. GA4 now
  // loads directly (lib/tracking-scripts.ts googleTagScripts). Owner chose
  // this. Set NEXT_PUBLIC_GTM_ID to bring a container back if ever needed.
  gtmId: process.env.NEXT_PUBLIC_GTM_ID ?? '',
  /** Google Ads conversion label for "free trial booked". */
  googleAdsLeadLabel: process.env.NEXT_PUBLIC_GOOGLE_ADS_LEAD_LABEL ?? '',
  /** Google Ads conversion label for "enrollment paid". */
  googleAdsPurchaseLabel: process.env.NEXT_PUBLIC_GOOGLE_ADS_PURCHASE_LABEL ?? '',
};

const PATTERNS: Record<keyof typeof RAW, RegExp> = {
  metaPixelId: /^\d{10,20}$/,
  snapPixelId: /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
  tiktokPixelId: /^[A-Z0-9]{10,30}$/,
  tiktokPixelId2: /^[A-Z0-9]{10,30}$/,
  ga4Id: /^G-[A-Z0-9]{4,16}$/,
  googleAdsId: /^AW-\d{6,14}$/,
  gtmId: /^GTM-[A-Z0-9]{4,12}$/,
  googleAdsLeadLabel: /^[A-Za-z0-9_-]{4,40}$/,
  googleAdsPurchaseLabel: /^[A-Za-z0-9_-]{4,40}$/,
};

export type TrackingIds = { [K in keyof typeof RAW]: string };

/** Returns only IDs that match their exact format; anything else becomes ''. */
export function sanitizeTrackingIds(raw: Partial<Record<keyof typeof RAW, string | undefined>>): TrackingIds {
  const out = {} as TrackingIds;
  for (const key of Object.keys(PATTERNS) as (keyof typeof RAW)[]) {
    const value = String(raw[key] ?? '').trim();
    out[key] = PATTERNS[key].test(value) ? value : '';
  }
  return out;
}

export const TRACKING: TrackingIds = sanitizeTrackingIds(RAW);

/** Configured TikTok pixels (one or two), without duplicates. */
export const tiktokPixelIds = (ids: TrackingIds): string[] =>
  [...new Set([ids.tiktokPixelId, ids.tiktokPixelId2].filter(Boolean))];

export const trackingEnabled = (ids: TrackingIds = TRACKING) =>
  Boolean(ids.metaPixelId || ids.snapPixelId || ids.tiktokPixelId || ids.tiktokPixelId2 || ids.ga4Id || ids.googleAdsId);
