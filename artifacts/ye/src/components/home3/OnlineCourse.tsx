import Link from 'next/link';
import { prefix, type Lang } from './shared';

const COPY = {
  en: {
    eyebrow: 'STARTS 3 JANUARY 2027',
    title1: 'Live classes,',
    title2: 'online or in person.',
    body: 'Small live groups with a real tutor: join online from anywhere in Saudi Arabia — your child gets their own engineering kit delivered by SMSA — or come to our in-person classes in Riyadh (venue to be announced soon).',
    points: ['1,380 SAR per month, VAT included', 'First online month 1,950 SAR, including the kit and delivery', '10% sibling discount on class fees', 'Free trial class first — online or in person'],
    status: 'Enrollment open for January 2027',
    linkTitle: 'Book a free trial class',
    linkDescription: 'Choose a programme, online or in person, and a time that suits you.',
  },
  ar: {
    eyebrow: 'تبدأ ٣ يناير ٢٠٢٧',
    title1: 'حصص مباشرة،',
    title2: 'أونلاين أو حضوري.',
    body: 'مجموعات صغيرة مباشرة مع مدرّب حقيقي: انضم أونلاين من أي مدينة في المملكة ويوصل لطفلك طقمه الهندسي مع سمسا، أو احضر حصصنا الحضورية في الرياض (المقر يُعلن قريبًا).',
    points: ['١٣٨٠ ريال شهريًا شاملة الضريبة', 'الشهر الأول للأونلاين ١٩٥٠ ريال ويشمل الطقم والتوصيل', 'خصم ١٠٪ للإخوة على رسوم الحصص', 'ابدأ بحصة تجريبية مجانية — أونلاين أو حضوري'],
    status: 'التسجيل مفتوح لدورات يناير ٢٠٢٧',
    linkTitle: 'احجز حصة تجريبية مجانية',
    linkDescription: 'اختر البرنامج، أونلاين أو حضوري، والموعد اللي يناسبك.',
  },
} as const;

export function OnlineCourse({ lang }: { lang: Lang }) {
  const c = COPY[lang];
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
