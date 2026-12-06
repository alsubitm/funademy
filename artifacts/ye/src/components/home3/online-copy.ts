// Shared by the page (client) and the owner panel's text catalog (server): no 'use client' here.
/** Default wording; every line can be replaced from the owner panel (page «home», keys online.*). */
export const ONLINE_COPY = {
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
