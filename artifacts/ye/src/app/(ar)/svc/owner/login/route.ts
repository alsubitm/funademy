import { createHash, timingSafeEqual } from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import { getAdminPassword } from '@/lib/auth';
import { OWNER_COOKIE, OWNER_COOKIE_OPTIONS, ownerToken, sameOriginJson } from '@/lib/owner-auth';
import { allowRate, clientIp } from '@/lib/rate-limit';
import { prisma } from '@/lib/db';

export const dynamic = 'force-dynamic';

const WINDOW_MS = 15 * 60_000;

function safeEqual(a: string, b: string): boolean {
  const ha = createHash('sha256').update(a).digest();
  const hb = createHash('sha256').update(b).digest();
  return timingSafeEqual(ha, hb);
}

/** POST { password } — owner only (ADMIN_PASSWORD). Staff accounts never open this panel. */
export async function POST(req: NextRequest) {
  if (!sameOriginJson(req)) return NextResponse.json({ error: 'forbidden' }, { status: 403 });
  let password = '';
  try {
    password = String((await req.json())?.password ?? '');
  } catch {
    return NextResponse.json({ error: 'invalid_json' }, { status: 400 });
  }
  // 5 tries per network and 30 in total per 15 minutes (spread-out guessing is capped too).
  const perIp = await allowRate(`owner-login:${clientIp(req)}`, 5, WINDOW_MS);
  const overall = perIp && await allowRate('owner-login:all', 30, WINDOW_MS);
  if (!perIp || !overall) return NextResponse.json({ error: 'too_many_attempts' }, { status: 429 });
  if (password.length > 256 || !safeEqual(password, getAdminPassword())) {
    return NextResponse.json({ error: 'wrong_password' }, { status: 401 });
  }
  await prisma.ownerAuditLog.create({ data: { actor: 'owner', action: 'owner.login', target: clientIp(req) } }).catch(() => {});
  const res = NextResponse.json({ ok: true });
  res.cookies.set(OWNER_COOKIE, ownerToken(), OWNER_COOKIE_OPTIONS);
  return res;
}

export async function DELETE() {
  const res = NextResponse.json({ ok: true });
  res.cookies.set(OWNER_COOKIE, '', { ...OWNER_COOKIE_OPTIONS, maxAge: 0 });
  return res;
}
