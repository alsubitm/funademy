/**
 * The blog's first articles (Dec 2026): safe article formatting, Google-ready
 * excerpts and links, and a one-time seed that never brings back an article
 * staff deleted.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { createElement } from 'react';
import { prisma } from '@/lib/db';
import { ArticleBody } from '@/components/blog/ArticleBody';
import { STARTER_ARTICLES } from '@/lib/starter-articles';
import { STARTER_ARTICLES_MARKER, seedStarterArticles } from '@/lib/starter-articles-seed';
import { GUIDE_SLUGS } from '@/lib/guides';

const html = (text: string) => renderToStaticMarkup(createElement(ArticleBody, { text }));

describe('article formatting', () => {
  it('renders headings, lists, bold and site links, and never raw HTML', () => {
    const out = html('## Title\n\n- **one**\n- [two](/book)\n\n1. a\n2. b\n\nline one\nline two\n\n<script>alert(1)</script>');
    expect(out).toContain('<h2>Title</h2>');
    expect(out).toContain('<ul><li><strong>one</strong></li><li><a href="/book">two</a></li></ul>');
    expect(out).toContain('<ol><li>a</li><li>b</li></ol>');
    expect(out).toContain('<p>line one<br/>line two</p>');
    expect(out).toContain('&lt;script&gt;');
    expect(out).not.toContain('<script>');
  });
  it('drops unsafe link targets but keeps the text', () => {
    expect(html('[x](javascript:void)')).toBe('<p>x</p>');
    expect(html('[x](//evil.example)')).toBe('<p>x</p>');
    expect(html('[Scratch](https://scratch.mit.edu)')).toContain('rel="noopener noreferrer"');
  });
  it('blocks backslash tricks that browsers treat as another site', () => {
    expect(html('[x](/\\evil.example)')).toBe('<p>x</p>');
  });
  it('handles a heading followed by text, numbered lists that continue, and bold over a line break', () => {
    expect(html('## Title\nBody text')).toBe('<h2>Title</h2><p>Body text</p>');
    expect(html('3. three\n4. four')).toBe('<ol start="3"><li>three</li><li>four</li></ol>');
    expect(html('**bold\nstill bold** end')).toBe('<p><strong>bold<br/>still bold</strong> end</p>');
  });
  it('keeps old plain posts (paragraphs + bold) as they were', () => {
    expect(html('Hello **world**\n\nSecond')).toBe('<p>Hello <strong>world</strong></p><p>Second</p>');
  });
});

describe('starter articles', () => {
  const programSlugs = ['big-builders', 'smartivo', 'bricks-challenge', 'algoplay', 'galileo-technic', 'robotoys', 'algoc'];
  const knownPaths = new Set([
    '/book', '/programs', '/coding-for-kids', ...GUIDE_SLUGS.map((s) => `/${s}`),
    ...programSlugs.map((s) => `/programs/${s}`), ...STARTER_ARTICLES.map((a) => `/blog/${a.slug}`),
  ]);
  it.each(STARTER_ARTICLES.map((a) => [a.slug, a] as const))('%s is complete, within Google’s limits and links only to real pages', (_slug, a) => {
    expect(a.excerptAr.length).toBeLessThanOrEqual(160);
    expect(a.excerptEn.length).toBeLessThanOrEqual(160);
    expect(`${a.titleAr} | FunAdemy`.length).toBeLessThanOrEqual(75);
    expect(a.contentAr.split(/\s+/).length).toBeGreaterThan(280); // Arabic words carry more per word
    expect(a.contentEn.split(/\s+/).length).toBeGreaterThan(350);
    expect(JSON.stringify(a)).not.toMatch(/LEGO|ليغو|ريال|SAR/); // no trademark; prices live in the owner panel
    for (const [lang, text] of [['ar', a.contentAr], ['en', a.contentEn]] as const) {
      expect(text).toMatch(/^## /m);
      for (const [, url] of text.matchAll(/\]\(([^)]+)\)/g)) {
        if (url.startsWith('https://')) continue;
        const path = lang === 'en' ? url.replace(/^\/en(?=\/|$)/, '') || '/' : url;
        if (lang === 'en') expect(url.startsWith('/en/')).toBe(true);
        expect(knownPaths.has(path)).toBe(true);
      }
    }
  });
});

describe('one-time seed', () => {
  const slugs = STARTER_ARTICLES.map((a) => a.slug);
  const clean = async () => {
    await prisma.blogPost.deleteMany({ where: { slug: { in: slugs } } });
    await prisma.adminAlert.deleteMany({ where: { key: STARTER_ARTICLES_MARKER } });
  };
  beforeAll(clean);
  afterAll(clean);

  it('adds every article once, keeps existing ones, and never re-adds a deleted one', async () => {
    await prisma.blogPost.create({ data: { slug: slugs[0], titleAr: 'نسخة الموظفين', excerptAr: 'x', contentAr: 'x' } });
    const first = await seedStarterArticles(prisma, new Date('2026-12-08T10:00:00Z'));
    expect(first).toEqual({ created: slugs.length - 1, skipped: false });
    expect((await prisma.blogPost.findUnique({ where: { slug: slugs[0] } }))!.titleAr).toBe('نسخة الموظفين');
    const second = await prisma.blogPost.findUnique({ where: { slug: slugs[1] } });
    expect(second).toMatchObject({ published: true, titleEn: STARTER_ARTICLES[1].titleEn });

    await prisma.blogPost.delete({ where: { slug: slugs[2] } });
    expect(await seedStarterArticles(prisma)).toEqual({ created: 0, skipped: true });
    expect(await prisma.blogPost.findUnique({ where: { slug: slugs[2] } })).toBeNull();
  });
});
