import { NextRequest, NextResponse } from 'next/server';
import { allowRate, clientIp } from '@/lib/rate-limit';
import { checkout, hookKey, idPattern, matches, receipt, settle, testConfig } from '@/lib/tabby-test';

export const dynamic = 'force-dynamic';
const reply = (data: object, status = 200) =>
  NextResponse.json(data, { status, headers: { 'Cache-Control': 'no-store' } });
const unavailable = () => reply({ state: 'disabled' }, 404);
export function GET() {
  const cfg = testConfig();
  return cfg ? reply({ publicKey: cfg.publicKey, merchantCode: cfg.merchantCode }) : unavailable();
}

export async function POST(req: NextRequest) {
  if (!testConfig()) return unavailable();
  const bad = () => reply({ state: 'invalid' }, 400);
  const body = await req.json().catch(() => null);
  if (!body || typeof body !== 'object') return bad();
  const { action, id, lang, scenario, amount } = body;
  const hook = req.nextUrl.searchParams.has('webhook');
  const origin = `https://${process.env.REPLIT_DEV_DOMAIN}`;
  if (
    hook
      ? !matches(req.headers.get('x-funademy-tabby'), hookKey())
      : ![origin, 'http://127.0.0.1', 'http://localhost'].includes(req.headers.get('origin') ?? '') ||
        req.headers.get('x-tabby-test') !== '1'
  )
    return reply({}, 403);
  try {
    if (hook) {
      if (typeof id !== 'string' || !idPattern.test(id)) return bad();
      // Do not trust webhook status or allow it to choose a refund operation.
      await settle(id);
      return reply({ ok: true });
    }
    const creating = action === 'create' || action === 'check';
    if (!(await allowRate(`tabby-test:${creating}:${clientIp(req)}`, creating ? 40 : 160, 60000)))
      return reply({}, 429);
    if (creating) {
      if (
        typeof amount !== 'number' ||
        !Number.isSafeInteger(Math.round(amount * 100)) ||
        amount < 0.01 ||
        amount >= 1e8 ||
        !['success', 'prescore', 'failure'].includes(scenario) ||
        !['ar', 'en'].includes(lang)
      )
        return bad();
      const result = await checkout(
        amount.toFixed(2),
        lang,
        scenario,
        action === 'create' ? origin : undefined,
      );
      const response = reply(result);
      if (result.id)
        response.cookies.set(`fa_tabby_${result.id}`, receipt(result.id), {
          path: '/svc/tabby-test',
          httpOnly: true,
          secure: true,
          sameSite: 'lax',
          maxAge: 86400,
        });
      return response;
    }
    if (
      !['status', 'partial', 'refund', 'close'].includes(action) ||
      typeof id !== 'string' ||
      !idPattern.test(id)
    )
      return bad();
    if (!matches(req.cookies.get(`fa_tabby_${id}`)?.value, receipt(id))) return reply({}, 403);
    return reply(await settle(id, action));
  } catch {
    return reply({ state: 'unconfirmed' }, 503);
  }
}
