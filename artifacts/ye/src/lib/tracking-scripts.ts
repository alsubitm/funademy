/**
 * Official base codes for the four ad platforms, built from VALIDATED ids
 * only (config/tracking.ts rejects anything but the exact id format, so the
 * interpolation below cannot inject script). Rendered by
 * components/tracking/Tracking.tsx after the visitor accepts the notice.
 */
import { tiktokPixelIds, type TrackingIds } from '@/config/tracking';

export type PixelScript = { id: string; code?: string; src?: string };

export function pixelScripts(ids: TrackingIds): PixelScript[] {
  const out: PixelScript[] = [];
  if (ids.metaPixelId) {
    out.push({
      id: 'fa-meta',
      code:
        "!function(f,b,e,v,n,t,s){if(f.fbq)return;n=f.fbq=function(){n.callMethod?n.callMethod.apply(n,arguments):n.queue.push(arguments)};" +
        "if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version='2.0';n.queue=[];t=b.createElement(e);t.async=!0;t.src=v;" +
        "s=b.getElementsByTagName(e)[0];s.parentNode.insertBefore(t,s)}(window,document,'script','https://connect.facebook.net/en_US/fbevents.js');" +
        `fbq('init','${ids.metaPixelId}');fbq('track','PageView');`,
    });
  }
  if (ids.snapPixelId) {
    out.push({
      id: 'fa-snap',
      code:
        "(function(e,t,n){if(e.snaptr)return;var a=e.snaptr=function(){a.handleRequest?a.handleRequest.apply(a,arguments):a.queue.push(arguments)};" +
        "a.queue=[];var s='script';var r=t.createElement(s);r.async=!0;r.src=n;var u=t.getElementsByTagName(s)[0];u.parentNode.insertBefore(r,u);})" +
        "(window,document,'https://sc-static.net/scevent.min.js');" +
        `snaptr('init','${ids.snapPixelId}',{});snaptr('track','PAGE_VIEW');`,
    });
  }
  const tiktokIds = tiktokPixelIds(ids);
  if (tiktokIds.length > 0) {
    out.push({
      id: 'fa-tiktok',
      code:
        '!function(w,d,t){w.TiktokAnalyticsObject=t;var ttq=w[t]=w[t]||[];ttq.methods=["page","track","identify","instances","debug","on","off","once","ready","alias","group","enableCookie","disableCookie","holdConsent","revokeConsent","grantConsent"],' +
        'ttq.setAndDefer=function(t,e){t[e]=function(){t.push([e].concat(Array.prototype.slice.call(arguments,0)))}};for(var i=0;i<ttq.methods.length;i++)ttq.setAndDefer(ttq,ttq.methods[i]);' +
        'ttq.instance=function(t){for(var e=ttq._i[t]||[],n=0;n<ttq.methods.length;n++)ttq.setAndDefer(e,ttq.methods[n]);return e},' +
        'ttq.load=function(e,n){var r="https://analytics.tiktok.com/i18n/pixel/events.js";ttq._i=ttq._i||{},ttq._i[e]=[],ttq._i[e]._u=r,ttq._t=ttq._t||{},ttq._t[e]=+new Date,ttq._o=ttq._o||{},ttq._o[e]=n||{};' +
        'n=document.createElement("script");n.type="text/javascript",n.async=!0,n.src=r+"?sdkid="+e+"&lib="+t;e=document.getElementsByTagName("script")[0];e.parentNode.insertBefore(n,e)};' +
        `${tiktokIds.map((id) => `ttq.load('${id}');`).join('')}ttq.page();}(window,document,'ttq');`,
    });
  }
  // GA4 is never configured here: it always loads from googleTagScripts()
  // (every public page, Consent Mode), so configuring it again would count
  // every page twice. Only Google Ads conversion ids load here, after consent.
  const googleIds = [ids.googleAdsId].filter(Boolean);
  if (googleIds.length > 0) {
    out.push({ id: 'fa-gtag-src', src: `https://www.googletagmanager.com/gtag/js?id=${googleIds[0]}` });
    out.push({
      id: 'fa-gtag',
      code:
        'window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}window.gtag=gtag;' +
        // Loaded only after the visitor accepted the notice (Consent Mode v2).
        "gtag('consent','default',{ad_storage:'granted',analytics_storage:'granted',ad_user_data:'granted',ad_personalization:'granted'});" +
        "gtag('js',new Date());" +
        googleIds.map((g) => `gtag('config','${g}');`).join(''),
    });
  }
  return out;
}

/**
 * Google Tag Manager loads on every public page (so Google can detect it) in
 * Consent Mode v2: everything starts "denied" (no cookies, cookieless pings
 * only) unless this device already accepted the notice. Accepting later sends
 * a consent update (see components/tracking/Tracking.tsx).
 */
export function gtmScripts(ids: TrackingIds): PixelScript[] {
  if (!ids.gtmId) return [];
  return [
    {
      id: 'fa-gtm',
      code:
        'window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}window.gtag=window.gtag||gtag;' +
        "var faOk=false;try{faOk=localStorage.getItem('fa_consent')==='granted';}catch(e){}" +
        "var faC=faOk?'granted':'denied';" +
        "gtag('consent','default',{ad_storage:faC,analytics_storage:faC,ad_user_data:faC,ad_personalization:faC,wait_for_update:500});" +
        "gtag('js',new Date());" +
        "dataLayer.push({'gtm.start':new Date().getTime(),event:'gtm.js'});",
    },
    { id: 'fa-gtm-src', src: `https://www.googletagmanager.com/gtm.js?id=${ids.gtmId}` },
  ];
}

/**
 * The Google tag for the site, loaded on every public page in Consent Mode v2:
 * everything starts "denied" (no cookies, cookieless pings only) unless this
 * device already accepted the notice; accepting sends a consent update
 * (components/tracking/Tracking.tsx).
 *
 * GA4 loads DIRECTLY with gtag.js so the site's events (lead, begin_checkout,
 * purchase, whatsapp_click from lib/tracking.ts) reach Google Analytics and
 * can be imported into Google Ads as conversions. A Tag Manager container is
 * used instead only when NEXT_PUBLIC_GTM_ID is set (see config/tracking.ts).
 */
export function googleTagScripts(ids: TrackingIds): PixelScript[] {
  if (ids.gtmId) return gtmScripts(ids);
  if (!ids.ga4Id) return [];
  return [
    {
      id: 'fa-ga4',
      code:
        'window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}window.gtag=window.gtag||gtag;' +
        "var faOk=false;try{faOk=localStorage.getItem('fa_consent')==='granted';}catch(e){}" +
        "var faC=faOk?'granted':'denied';" +
        "gtag('consent','default',{ad_storage:faC,analytics_storage:faC,ad_user_data:faC,ad_personalization:faC,wait_for_update:500});" +
        "gtag('js',new Date());" +
        `gtag('config','${ids.ga4Id}');`,
    },
    { id: 'fa-ga4-src', src: `https://www.googletagmanager.com/gtag/js?id=${ids.ga4Id}` },
  ];
}
