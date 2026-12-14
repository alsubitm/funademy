import { NextRequest, NextResponse } from 'next/server';
import { getOwnerSession } from '@/lib/owner-auth';
import { DEFAULT_INCLUSION_MODE, FEED_PATH, INCLUSION_LABELS, INCLUSION_MODES, WINDOW_DAYS, CONVERSION_NAME, csvFileName, feedCredentials, googleAdsImport } from '@/lib/google-ads-import';

export const dynamic = 'force-dynamic';

/**
 * Owner panel: the Google Ads trial-booking import file.
 *  - ?format=csv → the file to upload in Google Ads (download)
 *  - otherwise   → summary: current inclusion setting, row count, feed status
 */
export async function GET(req: NextRequest) {
  if (!await getOwnerSession()) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  const now = new Date();
  let result;
  try {
    result = await googleAdsImport(now);
  } catch {
    return NextResponse.json({ error: 'service_unavailable' }, { status: 503 });
  }
  if (req.nextUrl.searchParams.get('format') === 'csv') {
    return new NextResponse(result.csv, {
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="${csvFileName(now)}"`,
        'Cache-Control': 'private, no-store',
      },
    });
  }
  return NextResponse.json({
    mode: result.mode,
    modeLabel: INCLUSION_LABELS[result.mode].ar,
    modeExplain: INCLUSION_LABELS[result.mode].explain,
    options: INCLUSION_MODES.map((m) => ({ mode: m, label: INCLUSION_LABELS[m].ar, explain: INCLUSION_LABELS[m].explain, isDefault: m === DEFAULT_INCLUSION_MODE })),
    rows: result.rows.length,
    windowDays: WINDOW_DAYS,
    conversionName: CONVERSION_NAME,
    feed: { enabled: feedCredentials() !== null, path: FEED_PATH },
  }, { headers: { 'Cache-Control': 'private, no-store' } });
}
