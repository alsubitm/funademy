'use client';

import Link from 'next/link';
import { prefix, type Lang } from './shared';
import { applyOffer, offerNumbers } from '@/lib/offer-copy';
import { useSiteSettings } from '@/components/SiteSettingsProvider';

import { ONLINE_COPY } from './online-copy';
const COPY = ONLINE_COPY;

export function OnlineCourse({ lang, texts = {} }: { lang: Lang; texts?: Record<string, string> }) {
  // Prices / discount / start date follow the owner panel.
  const offer = offerNumbers(useSiteSettings() as unknown as Record<string, unknown>);
  const fix = (text: string) => applyOffer(text, lang, offer);
  const d = COPY[lang];
  const o = (key: string, fallback: string) => fix(texts[`online.${key}`] ?? fallback);
  const c = {
    eyebrow: o('eyebrow', d.eyebrow), title1: o('title1', d.title1), title2: o('title2', d.title2), body: o('body', d.body),
    points: d.points.map((pt, i) => o(`point${i + 1}`, pt)), status: o('status', d.status),
    linkTitle: o('linkTitle', d.linkTitle), linkDescription: o('linkDescription', d.linkDescription),
  };
  return (
    <section className="sec online-course section-wrap" id="online" aria-labelledby="online-title">
      <div className="sand-divider" aria-hidden="true" />
      <div className="online-grid">
        <div className="online-copy reveal">
          <p className="eyebrow"><span className="online-dot" aria-hidden="true" /> <span>{c.eyebrow}</span></p>
          <h2 id="online-title"><span>{c.title1}</span><br /><span className="highlight">{c.title2}</span></h2>
          <p>{c.body}</p>
          <ul className="online-points">{c.points.map((pt) => <li key={pt}><span aria-hidden="true">✦</span><span>{pt}</span></li>)}</ul>
          <p className="online-status" data-testid="status-registration"><span aria-hidden="true" />{c.status}</p>
        </div>
        <div className="online-links reveal">
          <Link href={prefix(lang, '/book')} className="online-link is-primary" data-testid="link-online-enroll">
            <span className="online-link-num" aria-hidden="true">↗</span>
            <span className="online-link-text"><b>{c.linkTitle}</b><small>{c.linkDescription}</small></span>
          </Link>
        </div>
      </div>
      <div className="sand-divider" aria-hidden="true" />
    </section>
  );
}
