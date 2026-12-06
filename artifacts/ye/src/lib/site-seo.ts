/**
 * Google titles / descriptions (and the link-sharing picture) the owner sets in
 * the owner panel, applied on top of each page's own metadata. Empty = the
 * page's current wording. Stored in ye_site_texts (page «seo»).
 */
import type { Metadata } from 'next';
import { getPageTexts } from '@/lib/site-texts';
import { siteImageUrls } from '@/lib/site-images';
import { siteUrl } from '@/lib/site-url';
import { SEO_PAGES, type SeoPageId } from '@/lib/site-seo-pages';

export { SEO_PAGES, type SeoPageId };

export async function withSeo(id: SeoPageId, lang: 'ar' | 'en', meta: Metadata): Promise<Metadata> {
  const [texts, images] = await Promise.all([getPageTexts('seo', lang), siteImageUrls()]);
  const title = texts[`${id}.title`];
  const description = texts[`${id}.description`];
  const share = images['social.share'];
  const shareChanged = share.startsWith('/media/');
  if (!title && !description && !shareChanged) return meta;

  const shareUrl = `${siteUrl()}${share}`;
  const swapImage = (img: unknown) => {
    if (!shareChanged) return img;
    const url = typeof img === 'string' ? img : img && typeof img === 'object' && 'url' in img ? String((img as { url: unknown }).url) : '';
    if (!url.endsWith('/og-default.jpg')) return img; // a page's own picture (e.g. a programme) stays
    return typeof img === 'string' ? shareUrl : { ...(img as object), url: shareUrl };
  };
  const images_ = (v: unknown) => (Array.isArray(v) ? v.map(swapImage) : v ? swapImage(v) : v);

  const og = (meta.openGraph ?? {}) as Record<string, unknown>;
  const tw = (meta.twitter ?? {}) as Record<string, unknown>;
  return {
    ...meta,
    ...(title ? { title: { absolute: title } } : {}),
    ...(description ? { description } : {}),
    openGraph: { ...og, ...(title ? { title } : {}), ...(description ? { description } : {}), images: images_(og.images) } as Metadata['openGraph'],
    twitter: { ...tw, ...(title ? { title } : {}), ...(description ? { description } : {}), images: images_(tw.images) } as Metadata['twitter'],
  };
}
