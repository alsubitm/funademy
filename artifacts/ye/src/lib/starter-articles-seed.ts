/**
 * Adds the blog's first articles (lib/starter-articles.ts) ONCE per database.
 *
 * Runs from the maintenance pass (lib/maintenance.ts), so the published site
 * gets the articles on its first pass after a publish with no manual step.
 * A marker in ye_admin_alerts records that it ran: afterwards staff own the
 * posts, and an article they delete or unpublish is never brought back.
 * An article whose slug already exists is left untouched.
 *
 * BUNDLING: reachable from instrumentation via maintenance.ts — no Node
 * built-ins; the Prisma client is passed in.
 */
import type { PrismaClient } from '@prisma/client';
import { STARTER_ARTICLES } from '@/lib/starter-articles';

export const STARTER_ARTICLES_MARKER = 'blog-starter-articles-v1';

const isUniqueViolation = (e: unknown) => (e as { code?: string })?.code === 'P2002';

export async function seedStarterArticles(prisma: PrismaClient, now = new Date()): Promise<{ created: number; skipped: boolean }> {
  if (await prisma.adminAlert.findUnique({ where: { key: STARTER_ARTICLES_MARKER } })) return { created: 0, skipped: true };
  let created = 0;
  // Newest first on the blog = the order of the list (a minute apart).
  for (const [i, a] of STARTER_ARTICLES.entries()) {
    if (await prisma.blogPost.findUnique({ where: { slug: a.slug }, select: { id: true } })) continue;
    try {
      await prisma.blogPost.create({
        data: {
          slug: a.slug, coverEmoji: a.coverEmoji,
          titleAr: a.titleAr, titleEn: a.titleEn,
          excerptAr: a.excerptAr, excerptEn: a.excerptEn,
          contentAr: a.contentAr, contentEn: a.contentEn,
          published: true,
          publishedAt: new Date(now.getTime() - i * 60_000),
        },
      });
      created++;
    } catch (e) {
      if (!isUniqueViolation(e)) throw e; // another instance created it first
    }
  }
  try {
    await prisma.adminAlert.create({ data: { key: STARTER_ARTICLES_MARKER } });
  } catch (e) {
    if (!isUniqueViolation(e)) throw e;
  }
  if (created) console.log(`[blog] added ${created} starter article(s)`);
  return { created, skipped: false };
}
