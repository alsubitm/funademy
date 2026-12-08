import Link from 'next/link';
import type { Metadata } from 'next';
import { SiteHeader } from '@/components/SiteHeader';
import { SiteFooter } from '@/components/SiteFooter';
import { SandStripe } from '@/components/SandStripe';
import { WhatsAppFloat } from '@/components/WhatsAppFloat';
import { prisma } from '@/lib/db';
import { safeQuery } from '@/lib/safe-query';
import { getSiteSettings } from '@/lib/site-settings';
import { offerNumbers } from '@/lib/offer-copy';
import { arabicDigits } from '@/lib/constants';
import { siteUrl } from '@/lib/site-url';
import { buildPageMetadata } from '@/lib/page-metadata';
import { GUIDES, GUIDE_SLUGS, priceFacts, type GuideSlug } from '@/lib/guides';

type Lang = 'ar' | 'en';
type ProgramCard = { slug: string; nameEn: string; ageMin: number; ageMax: number; taglineAr: string; taglineEn: string };

/** Used only when the database is unreachable (catalogue values, prisma/seed.ts). */
const FALLBACK: ProgramCard[] = [
  { slug: 'big-builders', nameEn: 'Big Builders', ageMin: 4, ageMax: 6, taglineAr: 'يبني الصغار العالم من حولهم ويتعرفون على أول مفاهيم العلوم بالقصص والمكعبات.', taglineEn: 'Little ones build the world around them — first science concepts through bricks and stories.' },
  { slug: 'smartivo', nameEn: 'Smartivo', ageMin: 4, ageMax: 6, taglineAr: 'جميع أساسيات البرمجة للصغار — ملموسة أو على الشاشة', taglineEn: 'All the coding foundations for little ones — hands-on or on screen.' },
  { slug: 'bricks-challenge', nameEn: 'Bricks Challenge', ageMin: 6, ageMax: 10, taglineAr: 'أساسيات الميكانيكا: تروس وروافع ونماذج تتحرك بمحركات حقيقية.', taglineEn: 'Classical mechanics fundamentals: gears, levers and models that move with real motors.' },
  { slug: 'algoplay', nameEn: 'AlgoPlay', ageMin: 6, ageMax: 10, taglineAr: 'أساسيات الروبوتات: البناء والبرمجة على الشاشة.', taglineEn: 'Robotics fundamentals: building and programming on screen.' },
  { slug: 'galileo-technic', nameEn: 'Galileo Technic', ageMin: 7, ageMax: 10, taglineAr: 'ميكانيكا متقدمة للبنّائين المستعدين لتحدٍّ أكبر.', taglineEn: 'Advanced mechanics for builders ready for the bigger challenge.' },
  { slug: 'robotoys', nameEn: 'RoboToys', ageMin: 9, ageMax: 12, taglineAr: 'روبوتات متقدمة — مشاريع أعمق ومنطق أذكى.', taglineEn: 'Advanced robotics — deeper projects and smarter logic.' },
  { slug: 'algoc', nameEn: 'AlgoC', ageMin: 13, ageMax: 18, taglineAr: 'هندسة البرمجة والروبوتات لليافعين — الطريق إلى التطوير الحقيقي', taglineEn: 'Software & robotics engineering for teens — the road to real development.' },
];

const UI = {
  ar: {
    book: 'احجز حصة تجريبية مجانية', programs: 'تصفّح كل البرامج', ages: (a: number, b: number) => `للأعمار ${arabicDigits(a)}–${arabicDigits(b)}`,
    howTitle: 'كيف تبدأ؟', how: ['احجز حصة تجريبية مجانية أونلاين واختر موعداً يناسبكم.', 'اختر البرنامج والمجموعة المناسبة لعمر طفلك ووقتكم.', 'يوصل الطقم الهندسي لبيتك مع سمسا في أي مدينة بالمملكة.', 'حصة مباشرة كل أسبوع مع مدرّب ومجموعة صغيرة لا تزيد عن ٨ أطفال.'],
    priceTitle: 'الأسعار', trialFree: 'الحصة التجريبية مجانية', groups: 'شوف المجموعات والمواعيد', faqTitle: 'أسئلة شائعة', more: 'اقرأ أيضاً', home: 'الرئيسية',
    ctaTitle: 'جاهز يجرب طفلك؟', ctaBody: 'حصة تجريبية مجانية أونلاين مع مدرّب حقيقي، بدون أي التزام.', details: 'تفاصيل البرنامج ←',
  },
  en: {
    book: 'Book a free trial class', programs: 'Browse all programmes', ages: (a: number, b: number) => `Ages ${a}–${b}`,
    howTitle: 'How to start', how: ['Book a free live online trial class at a time that suits you.', 'Choose the programme and group that fit your child’s age and your schedule.', 'Your engineering kit is delivered by SMSA to any city in Saudi Arabia.', 'A live class every week with a tutor and a small group of at most 8 children.'],
    priceTitle: 'Prices', trialFree: 'The trial class is free', groups: 'See groups and times', faqTitle: 'Frequently asked questions', more: 'Read next', home: 'Home',
    ctaTitle: 'Ready for your child to try?', ctaBody: 'A free live online trial class with a real tutor, with no commitment.', details: 'Programme details →',
  },
} as const;

const path = (slug: GuideSlug, lang: Lang) => (lang === 'ar' ? `/${slug}` : `/en/${slug}`);
const href = (p: string, lang: Lang) => (lang === 'ar' ? p : `/en${p === '/' ? '' : p}`);

export function guideMetadata(slug: GuideSlug, lang: Lang): Metadata {
  const base = siteUrl();
  const c = GUIDES[slug][lang];
  const og = `${base}/og-default.jpg`;
  return buildPageMetadata({
    title: c.title,
    description: c.description,
    alternates: {
      canonical: `${base}${path(slug, lang)}`,
      languages: {
        'x-default': `${base}${path(slug, 'ar')}`,
        'ar-SA': `${base}${path(slug, 'ar')}`,
        'en-SA': `${base}${path(slug, 'en')}`,
      },
    },
    openGraph: {
      type: 'website',
      locale: lang === 'ar' ? 'ar_SA' : 'en_US',
      title: `${c.title} | FunAdemy`,
      description: c.description,
      images: [{ url: og, width: 1200, height: 630, alt: c.h1 }],
    },
    twitter: { card: 'summary_large_image', site: '@funademy', title: `${c.title} | FunAdemy`, description: c.description, images: [og] },
  }, lang);
}

async function loadPrograms(slugs: string[]): Promise<ProgramCard[]> {
  const rows = await safeQuery(
    () => prisma.program.findMany({
      where: { slug: { in: slugs } },
      select: { slug: true, nameEn: true, ageMin: true, ageMax: true, taglineAr: true, taglineEn: true },
    }),
    null,
    'guide:programs',
  );
  const bySlug = new Map((rows && rows.length ? rows : FALLBACK).map((p) => [p.slug, p]));
  return slugs.map((s) => bySlug.get(s)).filter((p): p is ProgramCard => Boolean(p));
}

export async function GuidePage({ slug, lang }: { slug: GuideSlug; lang: Lang }) {
  const guide = GUIDES[slug];
  const c = guide[lang];
  const ui = UI[lang];
  const base = siteUrl();
  const [settings, programs] = await Promise.all([getSiteSettings(), loadPrograms(guide.programs)]);
  const offer = offerNumbers(settings);
  const price = priceFacts(offer, lang);
  const faq = c.faq(offer);
  const others = GUIDE_SLUGS.filter((s) => s !== slug);

  const jsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'WebPage',
        '@id': `${base}${path(slug, lang)}`,
        url: `${base}${path(slug, lang)}`,
        name: c.title,
        description: c.description,
        inLanguage: lang === 'ar' ? 'ar-SA' : 'en',
        isPartOf: { '@id': lang === 'ar' ? `${base}/#website` : `${base}/en#website` },
        about: { '@id': `${base}/#organization` },
      },
      {
        '@type': 'FAQPage',
        mainEntity: faq.map((f) => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: f.a } })),
      },
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: ui.home, item: lang === 'ar' ? base : `${base}/en` },
          { '@type': 'ListItem', position: 2, name: c.breadcrumb, item: `${base}${path(slug, lang)}` },
        ],
      },
    ],
  };

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, '\\u003c') }} />
      <SiteHeader lang={lang} />
      <SandStripe />
      <main id="main-content" className="legal guide" data-testid={`guide-${slug}`}>
        <span className="kick" style={{ color: 'var(--blue)', borderColor: 'var(--blue)' }}>{c.kick}</span>
        <h1>{c.h1}</h1>
        <p className="intro">{c.intro}</p>
        <div className="guide-cta">
          <Link href={href('/book', lang)} className="guide-btn" data-testid="link-guide-book">{ui.book}</Link>
          <Link href={href('/programs', lang)} className="guide-btn ghost">{ui.programs}</Link>
        </div>

        <h2>{c.whyTitle}</h2>
        <ul className="guide-why">
          {c.why.map((w) => <li key={w.title}><b>{w.title}</b><span>{w.body}</span></li>)}
        </ul>

        <h2>{c.programsTitle}</h2>
        <p>{c.programsIntro}</p>
        <ul className="guide-programs">
          {programs.map((p) => (
            <li key={p.slug}>
              <Link href={href(`/programs/${p.slug}`, lang)} data-testid={`link-guide-program-${p.slug}`}>
                <b dir="ltr">{p.nameEn}</b>
                <span className="ages">{ui.ages(p.ageMin, p.ageMax)}</span>
                <span>{lang === 'ar' ? p.taglineAr : p.taglineEn}</span>
                <span className="more">{ui.details}</span>
              </Link>
            </li>
          ))}
        </ul>

        <h2>{ui.howTitle}</h2>
        <ol>{ui.how.map((s) => <li key={s}>{s}</li>)}</ol>

        <h2>{ui.priceTitle}</h2>
        <div className="card-note guide-price" data-testid="guide-price">
          <ul>
            <li><b>{price.monthly}</b></li>
            <li>{price.first}</li>
            {price.sibling ? <li>{price.sibling}</li> : null}
            <li>{price.start}</li>
            <li>{ui.trialFree}</li>
          </ul>
          <Link href={href('/enroll', lang)}>{ui.groups}</Link>
        </div>

        <h2>{ui.faqTitle}</h2>
        <div className="guide-faq">
          {faq.map((f) => (
            <details key={f.q}>
              <summary>{f.q}</summary>
              <p>{f.a}</p>
            </details>
          ))}
        </div>

        <div className="card-note guide-final">
          <h2>{ui.ctaTitle}</h2>
          <p>{ui.ctaBody}</p>
          <Link href={href('/book', lang)} className="guide-btn">{ui.book}</Link>
        </div>

        <h2>{ui.more}</h2>
        <ul>
          {others.map((s) => <li key={s}><Link href={path(s, lang)}>{GUIDES[s][lang].h1}</Link></li>)}
        </ul>
      </main>
      <SandStripe />
      <SiteFooter lang={lang} />
      <WhatsAppFloat lang={lang} />
    </>
  );
}
