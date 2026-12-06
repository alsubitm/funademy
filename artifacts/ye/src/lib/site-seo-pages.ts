/** Pages whose Google title/description the owner can set (client-safe). */
export const SEO_PAGES = [
  { id: 'home', label: 'الصفحة الرئيسية', ar: '/', en: '/en' },
  { id: 'programs', label: 'البرامج', ar: '/programs', en: '/en/programs' },
  { id: 'book', label: 'حجز الحصة التجريبية', ar: '/book', en: '/en/book' },
  { id: 'enroll', label: 'التسجيل', ar: '/enroll', en: '/en/enroll' },
  { id: 'contact', label: 'تواصل معنا', ar: '/contact', en: '/en/contact' },
  { id: 'consult', label: 'حجز استشارة', ar: '/consult', en: '/en/consult' },
  { id: 'blog', label: 'المدونة', ar: '/blog', en: '/en/blog' },
] as const;
export type SeoPageId = (typeof SEO_PAGES)[number]['id'];
export const SEO_KEYS = SEO_PAGES.flatMap((p) => [`${p.id}.title`, `${p.id}.description`]);
export const SEO_LIMITS = { title: 70, description: 160 } as const;
