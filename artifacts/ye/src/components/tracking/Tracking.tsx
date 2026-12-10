'use client';

import Script from 'next/script';
import { usePathname } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { TRACKING, sanitizeTrackingIds, trackingEnabled, type TrackingIds } from '@/config/tracking';
import {
  CONSENT_EVENT, captureAttribution, getAttribution, getConsent, metaClickCookie, setConsent, setTrackingIds, syncServerConsent, trackPageView, type Consent,
} from '@/lib/tracking';
import { googleTagScripts, pixelScripts, type PixelScript } from '@/lib/tracking-scripts';
import './tracking.css';

/** Staff areas are never measured. */
const PRIVATE_SEGMENTS = ['/admin', '/instructor', '/owner'];

const COPY = {
  ar: {
    text: 'نستخدم ملفات تعريف الارتباط من Meta وسناب شات وتيك توك وجوجل لقياس إعلاناتنا ومعرفة ما يفيد العائلات، ولتخصيص إعلانات جوجل في المدونة. هل توافق؟',
    privacy: 'سياسة الخصوصية',
    yes: 'موافق',
    no: 'لا، شكراً',
    label: 'إشعار ملفات تعريف الارتباط',
  },
  en: {
    text: 'We use cookies from Meta, Snapchat, TikTok and Google to measure our ads, learn what helps families and personalise Google ads on our blog. Do you agree?',
    privacy: 'Privacy policy',
    yes: 'Accept',
    no: 'No thanks',
    label: 'Cookie notice',
  },
} as const;

/**
 * Cookie notice + ad pixels (Meta, Snapchat, TikTok, Google). Shows nothing
 * until at least one platform id is configured (config/tracking.ts). Pixels
 * load only after the visitor accepts (PDPL); "No thanks" loads nothing.
 */
export function Tracking({ lang, ids }: { lang: 'ar' | 'en'; ids?: TrackingIds }) {
  // IDs come from the owner panel via the layout; re-checked against the strict
  // ID patterns because they end up inside inline scripts.
  const TRACKING_IDS = ids ? sanitizeTrackingIds(ids) : TRACKING;
  setTrackingIds(TRACKING_IDS);
  const pathname = usePathname() || '/';
  const [consent, setLocal] = useState<Consent | null | 'unknown'>('unknown');
  const firstPath = useRef(true);

  useEffect(() => {
    captureAttribution();
    // Visitors who accepted before server events existed, or arrived from a new ad click.
    syncServerConsent();
    setLocal(getConsent());
    const onChange = () => setLocal(getConsent());
    window.addEventListener(CONSENT_EVENT, onChange);
    return () => window.removeEventListener(CONSENT_EVENT, onChange);
  }, []);

  useEffect(() => {
    if (firstPath.current) {
      firstPath.current = false;
      return;
    }
    captureAttribution();
    syncServerConsent();
    trackPageView();
  }, [pathname]);

  // Meta credits an ad click only from the landing URL; restore it after a later acceptance.
  useEffect(() => {
    if (consent !== 'granted' || !TRACKING_IDS.metaPixelId) return;
    const cookie = metaClickCookie(getAttribution());
    if (cookie && !document.cookie.split('; ').some((c) => c.startsWith('_fbc='))) {
      document.cookie = `_fbc=${cookie}; path=/; max-age=${90 * 24 * 60 * 60}; SameSite=Lax; Secure`;
    }
  }, [consent]);

  // The Google tag (GA4, or a GTM container if configured) loads in denied mode
  // up front; tell it when the choice changes.
  useEffect(() => {
    if (!(TRACKING_IDS.gtmId || TRACKING_IDS.ga4Id) || consent === 'unknown') return;
    const g = (window as unknown as { gtag?: (...a: unknown[]) => void }).gtag;
    const v = consent === 'granted' ? 'granted' : 'denied';
    g?.('consent', 'update', { ad_storage: v, analytics_storage: v, ad_user_data: v, ad_personalization: v });
    // Blog AdSense: personalised ads only with consent, also after a change of mind.
    const ads = (window as unknown as { adsbygoogle?: { requestNonPersonalizedAds?: number } }).adsbygoogle;
    if (ads) ads.requestNonPersonalizedAds = consent === 'granted' ? 0 : 1;
  }, [consent]);

  const localPath = lang === 'en' && pathname.startsWith('/en') ? pathname.slice(3) || '/' : pathname;
  const isPrivate = PRIVATE_SEGMENTS.some((s) => localPath === s || localPath.startsWith(`${s}/`));
  if (isPrivate) return null;
  const gtm = renderScripts(googleTagScripts(TRACKING_IDS));
  if (!(trackingEnabled(TRACKING_IDS) || TRACKING_IDS.gtmId) || consent === 'unknown') return gtm;

  const c = COPY[lang];
  if (consent === null) {
    return (
      <>
      {gtm}
      <div className="fa-consent" role="dialog" aria-label={c.label} dir={lang === 'ar' ? 'rtl' : 'ltr'} data-testid="consent-banner">
        <p className="fa-consent__text">
          {c.text} <a href={lang === 'ar' ? '/privacy' : '/en/privacy'}>{c.privacy}</a>
        </p>
        <div className="fa-consent__btns">
          <button type="button" className="fa-consent__no" onClick={() => setConsent('denied')} data-testid="consent-no">{c.no}</button>
          <button type="button" className="fa-consent__yes" onClick={() => setConsent('granted')} data-testid="consent-yes">{c.yes}</button>
        </div>
      </div>
      </>
    );
  }
  if (consent !== 'granted') return gtm;
  return (
    <>
      {gtm}
      {renderScripts(pixelScripts(TRACKING_IDS))}
    </>
  );
}

function renderScripts(list: PixelScript[]) {
  return list.map((s) =>
    s.src ? <Script key={s.id} id={s.id} src={s.src} strategy="afterInteractive" /> : <Script key={s.id} id={s.id} strategy="afterInteractive">{s.code}</Script>,
  );
}

/** "Change my cookie choice" — shows the notice again (privacy page). */
export function CookieChoiceButton({ lang }: { lang: 'ar' | 'en' }) {
  return (
    <button type="button" className="fa-consent-reset" onClick={() => setConsent(null)} data-testid="consent-reset">
      {lang === 'ar' ? 'تغيير اختيار ملفات تعريف الارتباط' : 'Change my cookie choice'}
    </button>
  );
}
