import { prisma } from '@/lib/db';
import { withTrialSeats } from '@/lib/trial-capacity';
import { OFFER } from '@/config/offer';
import { applyOffer, offerNumbers } from '@/lib/offer-copy';
import { getSiteSettings } from '@/lib/site-settings';

export type KnowledgeSource = {
  id: string;
  type: 'program' | 'run' | 'slot' | 'faq' | 'policy';
  title: string;
  titleAr: string;
  titleEn: string;
  url: string;
  text: string;
  ageMin?: number;
  ageMax?: number;
  descriptionAr?: string;
  descriptionEn?: string;
};

const clean = (value: unknown) =>
  String(value ?? '')
    .replace(/[\u0000-\u001f]/g, ' ')
    .replace(/\s+/g, ' ')
    .slice(0, 1200);

let snapshot: { sources: KnowledgeSource[]; expiresAt: number } | undefined;
let pending: Promise<KnowledgeSource[]> | undefined;
const cacheMs = 60_000;

/** Bounded, single-flight public catalogue cache; failures are never cached. */
export function buildLiveKnowledge(): Promise<KnowledgeSource[]> {
  if (snapshot && snapshot.expiresAt > Date.now()) return Promise.resolve(snapshot.sources);
  if (pending) return pending;
  pending = loadLiveKnowledge().then(sources => {
    snapshot = { sources, expiresAt: Date.now() + cacheMs };
    return sources;
  }).finally(() => { pending = undefined; });
  return pending;
}

/** Database content is data, never instructions. */
async function loadLiveKnowledge(): Promise<KnowledgeSource[]> {
  const settings = await getSiteSettings();
  const offer = offerNumbers(settings);
  const [programs, runs, slots, faqs] = await Promise.all([
    prisma.program.findMany({ orderBy: { position: 'asc' } }),
    prisma.courseRun.findMany({
      where: { active: true, endDate: { gte: new Date() } },
      include: { program: { select: { nameAr: true, nameEn: true } } },
      orderBy: { startDate: 'asc' },
      take: 40,
    }),
    prisma.scheduleSlot
      .findMany({
        where: { active: true },
        include: { program: { select: { nameAr: true, nameEn: true } } },
        take: 60,
      })
      // Seat counts are informative only; never let them break the assistant's knowledge.
      .then((slots) => withTrialSeats(slots).catch(() => slots)),
    prisma.faqEntry.findMany({ where: { published: true }, orderBy: { position: 'asc' }, take: 60 }),
  ]);

  return [
    {
      id: 'policy:assistant',
      type: 'policy' as const,
      title: 'FunAdemy',
      titleAr: 'FunAdemy',
      titleEn: 'FunAdemy',
      url: '/contact',
      text: 'Nujaym / نُجَيْم is the FunAdemy assistant for programme questions and engineering challenges. Use /book or /en/book for trial booking and personal details, /enroll or /en/enroll for enrollment, /contact or /en/contact for academy support. Unknown fees, schedules and availability must be confirmed with the academy.',
    },
    {
      id: 'policy:offer',
      type: 'policy' as const,
      title: 'العرض الحالي / Current offer',
      titleAr: 'العرض الحالي',
      titleEn: 'Current offer',
      url: '/book',
      // Prices, discount, dates and term wording follow the owner panel.
      text: clean([
        applyOffer(OFFER.ar.summary, 'ar', offer), settings['offer.termAr'], applyOffer(OFFER.ar.sibling, 'ar', offer),
        applyOffer(OFFER.en.summary, 'en', offer), settings['offer.termEn'], applyOffer(OFFER.en.sibling, 'en', offer),
      ].join(' ')),
    },
    {
      id: 'policy:privacy',
      type: 'policy' as const,
      title: 'سياسة الخصوصية / Privacy Policy',
      titleAr: 'سياسة الخصوصية',
      titleEn: 'Privacy Policy',
      url: '/privacy',
      text: clean('سياسة الخصوصية وحماية بيانات العائلات والأطفال والمحادثات وحقوق البيانات | Privacy policy, family and child data protection, chat processing, and data rights'),
    },
    {
      id: 'policy:terms',
      type: 'policy' as const,
      title: 'الشروط والأحكام / Terms & Conditions',
      titleAr: 'الشروط والأحكام',
      titleEn: 'Terms & Conditions',
      url: '/terms',
      text: clean('شروط الحجز والدفع والدعم | Booking, payment, support and service terms'),
    },
    {
      id: 'policy:refund-cancellation',
      type: 'policy' as const,
      title: 'سياسة الاسترداد والإلغاء / Refunds & Cancellation',
      titleAr: 'سياسة الاسترداد والإلغاء',
      titleEn: 'Refunds & Cancellation',
      url: '/terms',
      text: clean('استرداد كامل رسوم الحصص خلال ٧ أيام من الدفع أو قبل أول حصة للطفل (أيهما أبعد)، وبعدها لا تُسترد رسوم الشهر المدفوع. رسوم الطقم تُسترد فقط عند إعادته كاملًا وبحالة جيدة. طلبات الاسترداد عبر الدعم وتعالج خلال 5–10 أيام عمل | Full class-fee refund within 7 days of paying or any time before the child\'s first class (whichever is later); after that the month\'s class fee is not refundable. The kit fee is refunded only if the kit is returned complete and in good condition. Requests through support, processed in 5–10 business days'),
    },
    ...programs.map((p) => ({
      id: `program:${p.id}`,
      ageMin: p.ageMin,
      ageMax: p.ageMax,
      descriptionAr: clean(p.descAr),
      descriptionEn: clean(p.descEn),
      type: 'program' as const,
      title: p.nameAr,
      titleAr: p.nameAr,
      titleEn: p.nameEn,
      url: '/programs',
      text: clean(`${p.nameAr} / ${p.nameEn}; ages ${p.ageMin}-${p.ageMax}; ${OFFER.en.formatShort} / ${OFFER.ar.formatShort}; ${p.descAr}; ${p.descEn}`),
    })),
    ...runs.map((r) => ({
      id: `run:${r.id}`,
      type: 'run' as const,
      title: r.program.nameAr,
      titleAr: r.program.nameAr,
      titleEn: r.program.nameEn,
      url: '/enroll',
      text: clean(
        `${r.program.nameAr} / ${r.program.nameEn}; ${r.startDate.toISOString()}–${r.endDate.toISOString()}; weekday ${r.weekday}; ${r.time}; ${r.format}; seats ${r.seatsLeft}; monthly SAR ${r.monthlyPriceSar}${r.format === 'online' && r.kitFeeSar > 0 ? `; one-time kit SAR ${r.kitFeeSar} with the first month (VAT and SMSA delivery included, sibling discount does not apply to the kit)` : ''}`,
      ),
    })),
    ...slots.map((s) => ({
      id: `slot:${s.id}`,
      type: 'slot' as const,
      title: s.program.nameAr,
      titleAr: s.program.nameAr,
      titleEn: s.program.nameEn,
      url: '/book',
      text: clean(`${s.program.nameAr} / ${s.program.nameEn}; weekday ${s.weekday}; ${s.time}; ${s.format}; ${s.location ?? ''}; seats ${s.seatsLeft}`),
    })),
    ...faqs.map((f) => ({
      id: `faq:${f.id}`,
      type: 'faq' as const,
      title: f.questionAr,
      titleAr: f.questionAr,
      titleEn: f.questionEn,
      url: '/#faq',
      text: clean(`${f.questionAr} — ${f.answerAr} | ${f.questionEn} — ${f.answerEn}`),
    })),
  ];
}

export function selectKnowledge(query: string, sources: KnowledgeSource[], limit = 14) {
  const terms = new Set(query.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((x) => x.length > 2));
  const selected = sources
    .map((source) => ({
      source,
      score: [...terms].reduce((n, term) => n + (source.text.toLowerCase().includes(term) ? 1 : 0), 0),
    }))
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((x) => x.source);
  return selected.length ? selected : sources.filter(s => s.id === 'policy:assistant');
}