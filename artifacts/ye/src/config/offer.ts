/**
 * Single source of truth for the PUBLIC OFFER wording (owner-approved, Dec 2026).
 *
 * Every public page that states the class format, start date or prices uses
 * these strings so the site never contradicts itself again (it previously said
 * "online only" on the homepage and "in-person only" everywhere else).
 * Live per-group prices and kit fees still come from the database at checkout.
 */
export const OFFER = {
  startDateIso: '2027-01-03',
  priceSar: 1380,
  kitSar: 570,
  onlineFirstMonthSar: 1950,
  siblingDiscountPct: 10,
  ar: {
    formats: 'أونلاين مباشر لكل مدن المملكة، أو حضوري في الرياض',
    formatShort: 'أونلاين أو حضوري',
    start: 'تبدأ الدورات ٣ يناير ٢٠٢٧',
    price: '١٣٨٠ ريال شهريًا شاملة الضريبة',
    kit: 'الشهر الأول للأونلاين ١٩٥٠ ريال ويشمل طقم طفلك الهندسي مع التوصيل بسمسا',
    sibling: 'خصم ١٠٪ للإخوة على رسوم الحصص',
    venue: 'مقر الحصص الحضورية في الرياض يُعلن قريبًا',
    summary:
      'من ٣ يناير ٢٠٢٧: حصص مباشرة أونلاين مع مدرّب من أي مدينة في المملكة (ويوصلك الطقم مع سمسا)، أو حضوريًا في الرياض. ١٣٨٠ ريال شهريًا شاملة الضريبة.',
    banner: '🎓 التسجيل مفتوح لدورات يناير ٢٠٢٧ — أونلاين لكل المملكة وحضوري في الرياض',
  },
  en: {
    formats: 'Live online anywhere in Saudi Arabia, or in person in Riyadh',
    formatShort: 'Online or in person',
    start: 'Classes start 3 January 2027',
    price: '1,380 SAR per month, VAT included',
    kit: 'The first online month is 1,950 SAR and includes your child’s own engineering kit, delivered by SMSA',
    sibling: '10% sibling discount on class fees',
    venue: 'In-person venue in Riyadh to be announced soon',
    summary:
      'From 3 January 2027: live online classes with a real tutor from anywhere in Saudi Arabia (your kit is delivered by SMSA), or in person in Riyadh. 1,380 SAR per month, VAT included.',
    banner: '🎓 Enrollment open for January 2027 — online across Saudi Arabia and in person in Riyadh',
  },
} as const;
