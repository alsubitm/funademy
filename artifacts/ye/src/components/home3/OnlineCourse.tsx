'use client';

import Link from 'next/link';
import { prefix, type Lang } from './shared';
import { applyOffer, offerNumbers } from '@/lib/offer-copy';
import { useSiteSettings } from '@/components/SiteSettingsProvider';

const COPY = {
  en: {
    eyebrow: 'STARTS 3 JANUARY 2027',
    title1: 'Live classes,',
    title2: 'online from home.',
    body: 'Small live groups with a real tutor, from anywhere in Saudi Arabia. Your child gets their own engineering kit, delivered by SMSA, and builds along with the class from home.',
    points: ['1,380 SAR per month, VAT included', 'First month 1,950 SAR, including the kit and delivery', '10% sibling discount on class fees', 'Start with a free online trial class'],
    status: 'Enrollment open for January 2027',
    linkTitle: 'Book a free trial class',
    linkDescription: 'Choose a programme and a time that suits you.',
  },
  ar: {
    eyebrow: 'تبدأ ٣ يناير ٢٠٢٧',
    title1: 'حصص مباشرة،',
    title2: 'أونلاين من البيت.',
    body: 'مجموعات صغيرة مباشرة مع مدرّب حقيقي من أي مدينة في المملكة. يوصل لطفلك طقمه الهندسي مع سمسا، ويبني مع المجموعة من البيت.',
    points: ['١٣٨٠ ريال شهريًا شاملة الضريبة', 'الشهر الأول ١٩٥٠ ريال ويشمل الطقم والتوصيل', 'خصم ١٠٪ للإخوة على رسوم الحصص', 'ابدأ بحصة تجريبية مجانية أونلاين'],
    status: 'التسجيل مفتوح لدورات يناير ٢٠٢٧',
    linkTitle: 'احجز حصة تجريبية مجانية',
    linkDescription: 'اختر البرنامج والموعد اللي يناسبك.',
  },
} as const;

export function OnlineCourse({ lang }: { lang: Lang }) {
  // Prices / discount / start date follow the owner panel.
  const offer = offerNumbers(useSiteSettings() as unknown as Record<string, unknown>);
  const fix = (text: string) => applyOffer(text, lang, offer);
  const base = COPY[lang];
  const c = { ...base, eyebrow: fix(base.eyebrow), points: base.points.map(fix), status: fix(base.status) };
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
