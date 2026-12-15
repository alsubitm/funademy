/**
 * The same Google Ads feed as /svc/google-ads/conversions, at an address ending
 * in ".csv": Google Ads Data Manager only accepts HTTPS sources with a .csv or
 * .tsv extension. Same handler, so authentication and content are identical.
 */
export { GET } from '../conversions/route';

export const dynamic = 'force-dynamic';
