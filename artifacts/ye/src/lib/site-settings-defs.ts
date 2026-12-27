/**
 * Site settings DEFINITIONS (labels, types, defaults, validation) — shared by
 * the server store (lib/site-settings.ts), the owner panel and the visitors'
 * browser (defaults only). No database or server-only imports here.
 */
import { z } from 'zod';
import { OFFER } from '@/config/offer';
import { TRACKING } from '@/config/tracking';

type Kind = 'int' | 'date' | 'text' | 'textarea' | 'bool' | 'whatsapp' | 'email' | 'url' | 'trackingId' | 'digits' | 'choice';

type Def = {
  group: SettingGroup;
  label: string;
  help?: string;
  kind: Kind;
  min?: number;
  max?: number;
  pattern?: RegExp;
  /** kind 'choice': the allowed values, with the label the owner sees. */
  options?: readonly { value: string; label: string }[];
  /** Shown to visitors' browsers (contact, banner, tracking IDs). Everything here is non-secret. */
  public: boolean;
  default: () => string | number | boolean;
};

export type SettingGroup = 'offer' | 'banner' | 'contact' | 'switches' | 'tracking' | 'sms';

export const SETTING_GROUPS: { id: SettingGroup; label: string; help: string }[] = [
  { id: 'offer', label: 'العرض والأسعار', help: 'الأرقام والتواريخ التي تظهر في صفحات الموقع. أسعار الدفع الفعلية لكل مجموعة تبقى في تبويب الدفعات.' },
  { id: 'banner', label: 'الشريط العلوي', help: 'الرسالة التي تظهر أعلى كل صفحة.' },
  { id: 'contact', label: 'التواصل', help: 'أرقام وروابط التواصل في الموقع وأزرار واتساب.' },
  { id: 'switches', label: 'المفاتيح', help: 'إيقاف أو فتح الحجز والتسجيل، وتنبيه عام للزوار.' },
  { id: 'tracking', label: 'قياس الإعلانات', help: 'معرّفات Meta وسناب شات وتيك توك وجوجل وحساب AdSense. أدوات القياس تعمل فقط بعد موافقة الزائر على ملفات الارتباط، وإعلانات المدونة بدون موافقته تكون غير مخصّصة له.' },
  { id: 'sms', label: 'الرسائل النصية', help: 'أرقام قوالب Authentica المعتمدة.' },
];

const TRACKING_PATTERNS = {
  meta: /^\d{10,20}$/,
  snap: /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
  tiktok: /^[A-Z0-9]{10,30}$/,
  ga4: /^G-[A-Z0-9]{4,16}$/,
  ads: /^AW-\d{6,14}$/,
  label: /^[A-Za-z0-9_-]{4,40}$/,
  adsense: /^ca-pub-\d{10,20}$/,
};

/** Google Ads import file: which bookings it includes. The first is the default. */
export const GOOGLE_ADS_IMPORT_OPTIONS = [
  { value: 'not_declined', label: 'الجميع ما عدا من ضغط «لا، شكراً»' },
  { value: 'all', label: 'كل الحجوزات التي تحمل معرّف نقرة جوجل' },
  { value: 'consented', label: 'فقط الحجوزات التي وافق زائرها على إشعار ملفات الارتباط' },
] as const;

/** The owner's AdSense account (public publisher ID; it appears in every page's code). */
export const ADSENSE_CLIENT_DEFAULT = 'ca-pub-2170433211489805';
export const ADSENSE_PATTERN = TRACKING_PATTERNS.adsense;

export const SETTING_DEFS = {
  // ——— Offer & prices (wording on the site) ———
  'offer.startDate': { group: 'offer', label: 'تاريخ بدء الدورات', kind: 'date', public: true, default: () => OFFER.startDateIso },
  'offer.priceSar': { group: 'offer', label: 'السعر الشهري للطفل (ريال، شامل الضريبة)', kind: 'int', min: 1, max: 100000, public: true, default: () => OFFER.priceSar },
  'offer.kitSar': { group: 'offer', label: 'سعر الطقم (ريال، مرة واحدة لكل برنامج)', kind: 'int', min: 0, max: 100000, public: true, default: () => OFFER.kitSar },
  'offer.siblingDiscountPct': { group: 'offer', label: 'خصم الإخوة على رسوم الحصص (٪)', kind: 'int', min: 0, max: 50, public: true, default: () => OFFER.siblingDiscountPct },
  // Owner, 20 Dec 2026: first checkout shows the original monthly price crossed
  // out with a discount code applied automatically, down to each group's price.
  // Owner, 27 Dec 2026: OFF, before it ever went live. Bank promo codes cannot be
  // combined with another coupon, and the crossed-out price must be a real one.
  'offer.welcomeOn': { group: 'offer', label: 'إظهار السعر الأصلي وكود الخصم في أول دفعة', help: 'في صفحة الدفع لأول تسجيل: يظهر السعر الأصلي مشطوباً ثم يُطبّق كود الخصم تلقائياً حتى سعر المجموعة. التجديد الشهري بدون كود.', kind: 'bool', public: false, default: () => false },
  'offer.listPriceSar': { group: 'offer', label: 'السعر الأصلي الشهري قبل الخصم (ريال)', help: 'يظهر مشطوباً في أول دفعة فقط. يجب أن يكون سعراً حقيقياً.', kind: 'int', min: 1, max: 100000, public: false, default: () => 2680 },
  'offer.welcomeCode': { group: 'offer', label: 'اسم كود الخصم التلقائي', help: 'يظهر للأهالي في صفحة الدفع والإيصال.', kind: 'text', max: 24, public: false, default: () => 'WELCOME' },
  'offer.termAr': { group: 'offer', label: 'وصف الفصل الدراسي (عربي)', kind: 'textarea', max: 300, public: true, default: () => OFFER.ar.term },
  'offer.termEn': { group: 'offer', label: 'Term description (English)', kind: 'textarea', max: 300, public: true, default: () => OFFER.en.term },

  // ——— Top banner ———
  'banner.show': { group: 'banner', label: 'إظهار الشريط العلوي', kind: 'bool', public: true, default: () => true },
  'banner.ar': { group: 'banner', label: 'نص الشريط (عربي)', kind: 'text', max: 140, public: true, default: () => OFFER.ar.banner },
  'banner.en': { group: 'banner', label: 'Banner text (English)', kind: 'text', max: 140, public: true, default: () => OFFER.en.banner },

  // ——— Contact ———
  'contact.whatsapp': { group: 'contact', label: 'رقم واتساب (بصيغة 9665XXXXXXXX)', kind: 'whatsapp', public: true, default: () => '966505551021' },
  'contact.phoneDisplay': { group: 'contact', label: 'رقم الهاتف كما يظهر للزوار', kind: 'text', max: 30, public: true, default: () => '+966 50 555 1021' },
  'contact.email': { group: 'contact', label: 'البريد الإلكتروني', kind: 'email', public: true, default: () => 'admin@funademy.io' },
  // Social links (empty = hidden on the site).
  'contact.instagram': { group: 'contact', label: 'رابط إنستغرام', kind: 'url', public: true, default: () => 'https://www.instagram.com/funademy_sa/' },
  'contact.x': { group: 'contact', label: 'رابط X (تويتر)', kind: 'url', public: true, default: () => 'https://twitter.com/funademy' },
  'contact.facebook': { group: 'contact', label: 'رابط فيسبوك', kind: 'url', public: true, default: () => 'https://www.facebook.com/funademy.sa/' },
  'contact.youtube': { group: 'contact', label: 'رابط يوتيوب', kind: 'url', public: true, default: () => 'https://www.youtube.com/@funademy' },
  'contact.tiktok': { group: 'contact', label: 'رابط تيك توك', kind: 'url', public: true, default: () => 'https://www.tiktok.com/@funademy.io' },
  'contact.snapchat': { group: 'contact', label: 'رابط سناب شات', kind: 'url', public: true, default: () => 'https://www.snapchat.com/add/FunAdemy' },

  // ——— Switches ———
  'switch.trialBookingOpen': { group: 'switches', label: 'استقبال حجوزات الحصة التجريبية', help: 'عند الإيقاف تظهر للزوار رسالة بدلاً من نموذج الحجز.', kind: 'bool', public: true, default: () => true },
  // Owner, 17 Dec 2026: "more than 1 user could book a trial class on the same time".
  'trial.familiesPerTime': { group: 'switches', label: 'عدد العائلات في كل موعد حصة تجريبية', help: 'كم عائلة يمكنها حجز نفس الموعد، لكل البرامج معاً. ١ = موعد خاص لعائلة واحدة فقط. العائلة الواحدة لا تستطيع حجز موعدين في نفس الوقت.', kind: 'int', min: 1, max: 12, public: false, default: () => 1 },
  'switch.blogAds': { group: 'switches', label: 'إعلانات جوجل (AdSense) في المدونة', help: 'تظهر في صفحات المدونة فقط، وليس في الرئيسية أو البرامج أو الحجز أو مناطق الأطفال. أماكن الإعلانات وأنواعها تتحكم بها من حساب AdSense.', kind: 'bool', public: true, default: () => true },
  'switch.enrollmentOpen': { group: 'switches', label: 'التسجيل والدفع للأسر الجديدة', help: 'عند الإيقاف لا يمكن بدء تسجيل جديد. التجديدات الشهرية تستمر.', kind: 'bool', public: true, default: () => true },
  'home.showReviews': { group: 'switches', label: 'إظهار آراء الأهالي في الصفحة الرئيسية', help: 'تُعرض الآراء المنشورة من تبويب «النصوص». اعرض فقط كلمات أهالٍ حقيقيين وبموافقتهم.', kind: 'bool', public: true, default: () => false },
  'notice.show': { group: 'switches', label: 'إظهار تنبيه عام للزوار', help: 'مثلاً: إجازة العيد، أو تغيير مواعيد.', kind: 'bool', public: true, default: () => false },
  'notice.ar': { group: 'switches', label: 'نص التنبيه (عربي)', kind: 'text', max: 200, public: true, default: () => '' },
  'notice.en': { group: 'switches', label: 'Notice text (English)', kind: 'text', max: 200, public: true, default: () => '' },

  // ——— Ad tracking IDs (public identifiers, not secrets) ———
  'tracking.metaPixelId': { group: 'tracking', label: 'Meta Pixel ID', kind: 'trackingId', pattern: TRACKING_PATTERNS.meta, public: true, default: () => TRACKING.metaPixelId },
  'tracking.snapPixelId': { group: 'tracking', label: 'Snapchat Pixel ID', kind: 'trackingId', pattern: TRACKING_PATTERNS.snap, public: true, default: () => TRACKING.snapPixelId },
  'tracking.tiktokPixelId': { group: 'tracking', label: 'TikTok Pixel ID', kind: 'trackingId', pattern: TRACKING_PATTERNS.tiktok, public: true, default: () => TRACKING.tiktokPixelId },
  'tracking.tiktokPixelId2': { group: 'tracking', label: 'TikTok Pixel ID (الثاني، اختياري)', kind: 'trackingId', pattern: TRACKING_PATTERNS.tiktok, public: true, default: () => TRACKING.tiktokPixelId2 },
  'tracking.ga4Id': { group: 'tracking', label: 'Google Analytics (G-…)', kind: 'trackingId', pattern: TRACKING_PATTERNS.ga4, public: true, default: () => TRACKING.ga4Id },
  'tracking.googleAdsId': { group: 'tracking', label: 'Google Ads (AW-…)', kind: 'trackingId', pattern: TRACKING_PATTERNS.ads, public: true, default: () => TRACKING.googleAdsId },
  'tracking.googleAdsLeadLabel': { group: 'tracking', label: 'Google Ads: label حجز التجربة', kind: 'trackingId', pattern: TRACKING_PATTERNS.label, public: true, default: () => TRACKING.googleAdsLeadLabel },
  'tracking.adsenseClientId': { group: 'tracking', label: 'Google AdSense (ca-pub-…)', help: 'رقم حساب AdSense لإعلانات المدونة.', kind: 'trackingId', pattern: TRACKING_PATTERNS.adsense, public: true, default: () => ADSENSE_CLIENT_DEFAULT },
  'tracking.googleAdsPurchaseLabel': { group: 'tracking', label: 'Google Ads: label الدفع', kind: 'trackingId', pattern: TRACKING_PATTERNS.label, public: true, default: () => TRACKING.googleAdsPurchaseLabel },
  // Which bookings the Google Ads import file includes (lib/google-ads-import.ts).
  // Owner decision (Dec 2026): default leaves out only visitors who pressed "No thanks".
  'googleAdsImport.mode': {
    group: 'tracking',
    label: 'ملف استيراد جوجل: الحجوزات التي يشملها',
    help: 'يخص الحجوزات التي تحمل معرّف نقرة على إعلان جوجل فقط. يُغيَّر أيضاً من بطاقة ملف الاستيراد في لوحة المالك.',
    kind: 'choice',
    options: GOOGLE_ADS_IMPORT_OPTIONS,
    public: false, default: () => 'not_declined',
  },

  // ——— SMS ———
  'sms.renewalTemplateId': { group: 'sms', label: 'رقم قالب تذكير التجديد (Authentica)', help: 'يفعّل رسائل تذكير التجديد التلقائية قبل ٧ و٣ أيام ويوم الاستحقاق.', kind: 'digits', max: 20, public: false, default: () => process.env.AUTHENTICA_RENEWAL_TEMPLATE_ID ?? '' },
} as const satisfies Record<string, Def>;

export type SettingKey = keyof typeof SETTING_DEFS;
type ValueOf<D> = D extends { kind: 'int' } ? number : D extends { kind: 'bool' } ? boolean : string;
export type SiteSettings = { [K in SettingKey]: ValueOf<(typeof SETTING_DEFS)[K]> };

export const SETTING_KEYS = Object.keys(SETTING_DEFS) as SettingKey[];
export const isSettingKey = (k: unknown): k is SettingKey => typeof k === 'string' && k in SETTING_DEFS;

function schemaFor(def: Def): z.ZodType<string | number | boolean> {
  switch (def.kind) {
    case 'int':
      return z.number().int().min(def.min ?? 0).max(def.max ?? 1_000_000);
    case 'bool':
      return z.boolean();
    case 'date':
      return z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((v) => !Number.isNaN(Date.parse(`${v}T00:00:00Z`)), 'invalid date');
    case 'whatsapp':
      return z.string().regex(/^9665\d{8}$/);
    case 'email':
      return z.string().max(254).email();
    case 'url':
      return z.string().max(300).refine((v) => v === '' || /^https:\/\/[^\s<>"']+$/.test(v), 'https link');
    case 'trackingId':
      return z.string().max(60).refine((v) => v === '' || (def.pattern ? def.pattern.test(v) : true), 'format');
    case 'digits':
      return z.string().max(def.max ?? 20).regex(/^\d*$/);
    case 'choice':
      return z.string().refine((v) => (def.options ?? []).some((o) => o.value === v), 'option');
    case 'text':
    case 'textarea':
      return z.string().max(def.max ?? 200).refine((v) => !/[<>]/.test(v), 'no html');
  }
}

/** Validates one value (trimming text). Returns the clean value or an error code. */
export function validateSetting(key: SettingKey, raw: unknown): { ok: true; value: string | number | boolean } | { ok: false; error: string } {
  const def = SETTING_DEFS[key] as Def;
  const value = typeof raw === 'string' ? raw.trim() : raw;
  const r = schemaFor(def).safeParse(value);
  return r.success ? { ok: true, value: r.data } : { ok: false, error: 'invalid_value' };
}

export function defaultSettings(): SiteSettings {
  const out = {} as Record<SettingKey, unknown>;
  for (const k of SETTING_KEYS) out[k] = (SETTING_DEFS[k] as Def).default();
  return out as SiteSettings;
}

/** Only what visitors' browsers may see (contact, banner, switches, offer numbers, tracking IDs). */
export function publicSettings(s: SiteSettings) {
  const out: Partial<Record<SettingKey, unknown>> = {};
  for (const k of SETTING_KEYS) if ((SETTING_DEFS[k] as Def).public) out[k] = s[k];
  return out as PublicSiteSettings;
}
export type PublicSiteSettings = { [K in SettingKey as (typeof SETTING_DEFS)[K] extends { public: true } ? K : never]: SiteSettings[K] };

