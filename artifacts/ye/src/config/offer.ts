/**
 * Single source of truth for the PUBLIC OFFER wording (owner-approved).
 *
 * Owner decision, 3 Dec 2026: January 2027 classes are LIVE ONLINE ONLY
 * (anywhere in Saudi Arabia, each child's kit delivered by SMSA). The
 * 3 Jan – early Jun 2027 term is Part 1 (~22 of the 36–37 lessons at one
 * lesson a week); the rest of each programme continues in Part 2 from
 * September 2027 (same kit: one kit per child per programme).
 *
 * Every public page that states the class format, start date or prices uses
 * these strings so the site never contradicts itself again. Live per-group
 * prices and kit fees still come from the database at checkout.
 */
export const OFFER = {
  startDateIso: '2027-01-03',
  priceSar: 1380,
  kitSar: 570,
  onlineFirstMonthSar: 1950,
  siblingDiscountPct: 10,
  ar: {
    formats: 'أونلاين مباشر مع مدرّب حقيقي من أي مدينة في المملكة',
    formatShort: 'أونلاين مباشر',
    start: 'تبدأ الدورات ٣ يناير ٢٠٢٧',
    price: '١٣٨٠ ريال شهريًا شاملة الضريبة',
    kit: 'الشهر الأول ١٩٥٠ ريال ويشمل طقم طفلك الهندسي مع التوصيل بسمسا',
    sibling: 'خصم ١٠٪ للإخوة على رسوم الحصص',
    term: 'الجزء الأول من ٣ يناير حتى أوائل يونيو ٢٠٢٧، والجزء الثاني يكمل باقي البرنامج من سبتمبر ٢٠٢٧ بنفس الطقم',
    summary:
      'من ٣ يناير ٢٠٢٧: حصص مباشرة أونلاين مع مدرّب حقيقي من أي مدينة في المملكة، ويوصلك طقم طفلك الهندسي مع سمسا. ١٣٨٠ ريال شهريًا شاملة الضريبة (الشهر الأول ١٩٥٠ ريال مع الطقم).',
    banner: '🎓 التسجيل مفتوح لدورات يناير ٢٠٢٧ — أونلاين مباشر لكل مدن المملكة',
  },
  en: {
    formats: 'Live online with a real tutor, from anywhere in Saudi Arabia',
    formatShort: 'Live online',
    start: 'Classes start 3 January 2027',
    price: '1,380 SAR per month, VAT included',
    kit: 'The first month is 1,950 SAR and includes your child’s own engineering kit, delivered by SMSA',
    sibling: '10% sibling discount on class fees',
    term: 'Part 1 runs from 3 January to early June 2027; Part 2 completes the programme from September 2027, with the same kit',
    summary:
      'From 3 January 2027: live online classes with a real tutor from anywhere in Saudi Arabia, with your child’s engineering kit delivered by SMSA. 1,380 SAR per month, VAT included (first month 1,950 SAR with the kit).',
    banner: '🎓 Enrollment open for January 2027 — live online across Saudi Arabia',
  },
} as const;
