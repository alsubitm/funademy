import { NextRequest, NextResponse } from 'next/server';
import { revalidatePath, revalidateTag } from 'next/cache';
import { BLOG_INDEX_TAG } from '@/lib/blog-index';
import { INTERNAL_SWEEP_HEADER, internalSweepToken } from '@/lib/internal-sweep';
import { secretsEqual } from '@/lib/secure-compare';

export const dynamic = 'force-dynamic';

/** Local, server-only trigger used by lib/maintenance.ts after it adds the
 * starter articles. The maintenance pass runs outside a request, where Next
 * cannot clear its cache, so it asks this route to do it. Without this the
 * blog list could stay empty for up to 5 minutes after the articles appear. */
export async function POST(req: NextRequest) {
  const expected = await internalSweepToken();
  const provided = req.headers.get(INTERNAL_SWEEP_HEADER);
  if (!expected || !provided || !secretsEqual(provided, expected)) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  }
  revalidateTag(BLOG_INDEX_TAG);
  revalidatePath('/blog');
  revalidatePath('/en/blog');
  return NextResponse.json({ ok: true });
}
