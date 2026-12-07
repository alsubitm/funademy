/**
 * Replit project analytics (Umami) custom events.
 *
 * Replit injects the tracker into the published site when analytics is on in
 * Publishing settings; it records page views itself. This wrapper adds named
 * outcomes. It is a safe no-op in development, before the script loads, and if
 * the tracker breaks. The tracker is cookie-less and anonymous, so it is not
 * gated on the ad-cookie notice — which is why event data must never contain
 * names, phone numbers, emails, children's details or free text.
 */
export type AnalyticsData = Record<string, string | number | boolean>;

declare global {
  interface Window {
    umami?: { track(name: string, data?: AnalyticsData): void };
  }
}

export function trackEvent(name: string, data?: AnalyticsData): void {
  if (typeof window === 'undefined') return;
  try {
    window.umami?.track(name, data);
  } catch {
    // Analytics must never break the site.
  }
}
