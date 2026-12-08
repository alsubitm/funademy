/**
 * The organisation's structured data (schema.org JSON-LD) for every public page.
 *
 * FunAdemy teaches live ONLINE classes to children anywhere in Saudi Arabia
 * (no classroom, no opening hours), so it is an EducationalOrganization that
 * serves the whole country — not a LocalBusiness with a map pin. Social links
 * come from the owner panel, so Google sees the same profiles as the footer.
 */
import type { SiteSettings } from '@/lib/site-settings-defs';

const SOCIAL_KEYS = ['contact.instagram', 'contact.x', 'contact.facebook', 'contact.youtube', 'contact.tiktok', 'contact.snapchat'] as const;

const DESCRIPTION = {
  ar: 'FunAdemy: حصص مباشرة أونلاين في البرمجة والروبوتات والهندسة للأطفال من ٤ إلى ١٨ سنة في كل مدن السعودية، ضمن مجموعات صغيرة مع مدرّب حقيقي وطقم هندسي يوصل للبيت. برامج e² Young Engineers.',
  en: 'FunAdemy: live online coding, robotics and engineering classes for children aged 4–18 across Saudi Arabia, in small groups with a real tutor and an engineering kit delivered home. e² Young Engineers programmes.',
} as const;

const KNOWS_ABOUT = {
  ar: ['برمجة للأطفال', 'روبوتات للأطفال', 'هندسة للأطفال', 'تعليم STEM', 'التفكير الحاسوبي'],
  en: ['Coding for kids', 'Robotics for kids', 'Engineering for kids', 'STEM education', 'Computational thinking'],
} as const;

export function socialProfiles(settings: Partial<SiteSettings>): string[] {
  return SOCIAL_KEYS
    .map((k) => String(settings[k] ?? '').trim())
    .filter((u) => /^https:\/\/[^\s"<>]+$/.test(u));
}

export function organizationSchema(settings: Partial<SiteSettings>, lang: 'ar' | 'en', base: string) {
  const phone = String(settings['contact.phoneDisplay'] ?? '').trim();
  const email = String(settings['contact.email'] ?? '').trim();
  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'EducationalOrganization',
        '@id': `${base}/#organization`,
        name: 'FunAdemy',
        alternateName: ['فناديمي', 'FunAdemy — e² Young Engineers'],
        url: base,
        logo: { '@type': 'ImageObject', url: `${base}/brand/ye-logo.svg` },
        image: `${base}/og-default.jpg`,
        description: DESCRIPTION[lang],
        knowsAbout: [...KNOWS_ABOUT[lang]],
        ...(phone ? { telephone: phone } : {}),
        ...(email ? { email } : {}),
        contactPoint: {
          '@type': 'ContactPoint',
          contactType: 'customer service',
          ...(phone ? { telephone: phone } : {}),
          ...(email ? { email } : {}),
          areaServed: 'SA',
          availableLanguage: ['Arabic', 'English'],
        },
        address: { '@type': 'PostalAddress', addressLocality: 'Riyadh', addressCountry: 'SA' },
        // Live online classes for every city in the Kingdom.
        areaServed: { '@type': 'Country', name: 'Saudi Arabia' },
        sameAs: socialProfiles(settings),
      },
      {
        '@type': 'WebSite',
        '@id': lang === 'ar' ? `${base}/#website` : `${base}/en#website`,
        url: lang === 'ar' ? base : `${base}/en`,
        name: 'FunAdemy',
        inLanguage: lang === 'ar' ? 'ar-SA' : 'en',
        publisher: { '@id': `${base}/#organization` },
      },
    ],
  };
}
