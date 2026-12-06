/**
 * Which page texts the owner can edit (client-safe: used by the owner panel,
 * the server store and the pages). Defaults are the wording in the code.
 */
import { copy, type CopyKey } from '@/components/home3/data';
import { ONLINE_COPY } from '@/components/home3/online-copy';
import { SEO_KEYS } from '@/lib/site-seo-pages';

export type TextLang = 'ar' | 'en';
export const TEXT_PAGES = ['home', 'seo'] as const;
export type TextPage = (typeof TEXT_PAGES)[number];

/** Sections of the home page, in page order, with the key prefixes they own. */
const HOME_SECTIONS: { id: string; label: string; match: (k: string) => boolean }[] = [
  { id: 'menu', label: 'القائمة والشعار', match: (k) => /^(skip|brandTag|nav|letsTalk|openMenu|closeMenu|clubBanner)/.test(k) },
  { id: 'hero', label: 'الواجهة الرئيسية (أعلى الصفحة)', match: (k) => /^(hero|explore|trySpark|photoCaption|seal|aha|handsOn|strip|scrollHint|miniInvention)/.test(k) },
  { id: 'online', label: 'قسم الحصص الأونلاين (الأسعار)', match: (k) => k.startsWith('online.') },
  { id: 'way', label: 'طريقتنا', match: (k) => /^(way|step)/.test(k) },
  { id: 'programs', label: 'البرامج', match: (k) => /^(program|filter|guideMe|cardCta|cat|ages|years|building|coding|robotics|icon)$|^(program|filter|cat)/.test(k) },
  { id: 'ideas', label: 'آلة الأفكار', match: (k) => k.startsWith('idea') },
  { id: 'services', label: 'الخدمات', match: (k) => k.startsWith('service') },
  { id: 'play', label: 'لعبة البرمجة', match: (k) => /^(play|lesson|demoNote|lab|board|runCode|reset|sequence|up|right|down|left|undo|grid)/.test(k) },
  { id: 'schools', label: 'المدارس', match: (k) => k.startsWith('school') },
  { id: 'faq', label: 'الأسئلة الشائعة', match: (k) => k.startsWith('faq') },
  { id: 'contact', label: 'التواصل والنموذج', match: (k) => /^(contact|whatsapp|form|parentOption|schoolOption|otherOption|chooseOption|buildingOption|codingOption|partnerOption|notePlaceholder)/.test(k) },
  { id: 'dialog', label: 'نافذة «اكتشف»', match: (k) => k.startsWith('dialog') || k === 'closeDialog' },
  { id: 'footer', label: 'أسفل الصفحة', match: (k) => /^(footer|backTop|pauseMotion|resumeMotion)/.test(k) },
];

const ONLINE_KEYS = ['eyebrow', 'title1', 'title2', 'body', 'point1', 'point2', 'point3', 'point4', 'status', 'linkTitle', 'linkDescription'] as const;

function onlineDefault(key: string, lang: TextLang): string | undefined {
  const c = ONLINE_COPY[lang];
  const m = /^point(\d)$/.exec(key);
  if (m) return c.points[Number(m[1]) - 1];
  return (c as unknown as Record<string, string>)[key];
}

export type TextItem = { key: string; section: string; ar: string; en: string };

/** Every editable home text with its default Arabic and English wording. */
export function homeTextCatalog(): TextItem[] {
  const items: TextItem[] = [];
  for (const key of Object.keys(copy.en) as CopyKey[]) {
    const ar = (copy.ar as Record<string, unknown>)[key];
    const en = (copy.en as Record<string, unknown>)[key];
    if (typeof ar !== 'string' || typeof en !== 'string') continue; // only plain texts
    if (/[<>]/.test(ar + en)) continue; // texts with markup (e.g. <br>) stay in code: no HTML from the panel
    items.push({ key, section: sectionOf(key), ar, en });
  }
  for (const k of ONLINE_KEYS) {
    const key = `online.${k}`;
    items.push({ key, section: 'online', ar: onlineDefault(k, 'ar') ?? '', en: onlineDefault(k, 'en') ?? '' });
  }
  return items;
}

export function sectionOf(key: string): string {
  return HOME_SECTIONS.find((s) => s.match(key))?.id ?? 'other';
}

export const HOME_TEXT_SECTIONS = [...HOME_SECTIONS.map(({ id, label }) => ({ id, label })), { id: 'other', label: 'نصوص أخرى' }];

let keySet: Set<string> | null = null;
export function isEditableTextKey(page: string, key: string): boolean {
  if (page === 'seo') return (SEO_KEYS as string[]).includes(key);
  if (page !== 'home') return false;
  keySet ??= new Set(homeTextCatalog().map((i) => i.key));
  return keySet.has(key);
}

export const MAX_TEXT_LENGTH = 1500;
