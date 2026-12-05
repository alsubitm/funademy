/**
 * SMS-pumping guards on login-code sending (src/lib/otp.ts, clientIp in
 * src/lib/rate-limit.ts, /svc/account/otp):
 *  - per caller IP: 5/hour and 20/day by default;
 *  - a global daily budget for ALL numbers (OTP_DAILY_CAP, default 300),
 *    with ONE admin alert per day when it runs out;
 *  - Saudi mobiles only;
 *  - client-supplied X-Forwarded-For entries cannot reset the per-IP cap.
 *
 * setup-env strips the real provider key and raises the caps for other
 * suites; here a fake key is stubbed per test, the real defaults or small
 * caps are stubbed, and global fetch is mocked — no real SMS can leave.
 * Runs against the isolated ye_test database.
 */
import { describe, it, expect, beforeAll, beforeEach, afterEach, afterAll, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { prisma } from '@/lib/db';
import {
  OTP_DAILY_CAP_ALERT_KEY,
  OTP_GLOBAL_KEY,
  otpDailyCap,
  otpIpDailyCap,
  otpIpHourlyCap,
  requestOtp,
  verifyOtp,
} from '@/lib/otp';
import { clientIp, REPLIT_EDGE_IPS } from '@/lib/rate-limit';
import { clearSmsBalanceCache, getSmsHealth } from '@/lib/smsHealth';
import { OTP_CAP_ALERT_CODE } from '@/lib/smsAuthentica';
import { POST as otpPOST } from '@/app/(ar)/svc/account/otp/route';

const ADMIN_PHONE = '+966500000009';
const [CUSTOM_DOMAIN_LB, REPLIT_APP_LB] = REPLIT_EDGE_IPS;

const fetchMock = vi.fn();
vi.stubGlobal('fetch', fetchMock);

type SentSms = { phone: string; otp: string };
const sentSms = (): SentSms[] =>
  fetchMock.mock.calls
    .filter(([url]) => String(url).includes('send-otp'))
    .map(([, init]) => JSON.parse(String((init as RequestInit).body)) as SentSms);
const familySms = () => sentSms().filter((s) => s.phone !== ADMIN_PHONE);
const adminSms = () => sentSms().filter((s) => s.phone === ADMIN_PHONE);

/** Provider mock: healthy balance (no low-balance alert), every send succeeds. */
function mockProvider() {
  fetchMock.mockImplementation(async (url: string) => ({
    ok: true,
    status: 200,
    text: async () => '',
    json: async () => (String(url).includes('/balance') ? { balance: 999 } : { success: true }),
  }));
}

const usedPhones: string[] = [];
function freshPhone(): string {
  const phone = `+9665${String(Math.floor(10000000 + Math.random() * 89999999))}`;
  usedPhones.push(phone);
  return phone;
}

// Public documentation addresses (TEST-NET-3), never internal ranges, so
// clientIp treats them as real clients. Stale windows are wiped in beforeAll.
const usedIps: string[] = [];
let ipSeq = Math.floor(Math.random() * 250);
function freshIp(): string {
  const ip = `203.0.113.${(ipSeq++ % 254) + 1}`;
  usedIps.push(ip);
  return ip;
}
/** Attacker-chosen junk for the left of the header (TEST-NET-1). */
const spoof = () => `192.0.2.${Math.floor(Math.random() * 254) + 1}`;

function send(phone: string, forwardedFor: string) {
  return otpPOST(
    new NextRequest('http://test.local/svc/account/otp', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-forwarded-for': forwardedFor },
      body: JSON.stringify({ phone }),
    }),
  );
}

const ipWindowKeys = () => usedIps.flatMap((ip) => [`otp:ip:h:${ip}`, `otp:ip:d:${ip}`]);
const resetGlobalBudget = async () => {
  await prisma.rateLimitWindow.deleteMany({ where: { key: OTP_GLOBAL_KEY } });
  await prisma.adminAlert.deleteMany({ where: { key: OTP_DAILY_CAP_ALERT_KEY } });
};

beforeAll(async () => {
  await prisma.rateLimitWindow.deleteMany({
    where: { AND: [{ key: { startsWith: 'otp:ip:' } }, { key: { contains: ':203.0.113.' } }] },
  });
});

beforeEach(() => {
  vi.stubEnv('AUTHENTICA_API_KEY', 'test-key');
  vi.stubEnv('ADMIN_ALERT_PHONE', ADMIN_PHONE);
  mockProvider();
});

afterEach(() => {
  fetchMock.mockReset();
  vi.unstubAllEnvs();
  clearSmsBalanceCache();
});

afterAll(async () => {
  vi.unstubAllGlobals();
  await resetGlobalBudget();
  await prisma.rateLimitWindow.deleteMany({ where: { key: { in: ipWindowKeys() } } });
  await prisma.otpCode.deleteMany({ where: { phone: { in: usedPhones } } });
  await prisma.family.deleteMany({ where: { phone: { in: usedPhones } } });
});

const xff = (value: string | null) =>
  new Request('http://test.local/', { headers: value === null ? {} : { 'x-forwarded-for': value } });

describe('clientIp', () => {
  it('uses the right end of X-Forwarded-For, never the client-supplied first entry', () => {
    expect(clientIp(xff('192.0.2.1, 203.0.113.7'))).toBe('203.0.113.7');
    expect(clientIp(xff('192.0.2.1, 192.0.2.2, 203.0.113.7'))).toBe('203.0.113.7');
  });

  it("skips Replit's load balancers and internal hops appended on the right", () => {
    expect(clientIp(xff(`192.0.2.1, 203.0.113.7, ${CUSTOM_DOMAIN_LB}`))).toBe('203.0.113.7');
    expect(clientIp(xff(`203.0.113.7, ${REPLIT_APP_LB}, 169.254.1.1`))).toBe('203.0.113.7');
    expect(clientIp(xff('203.0.113.7, 10.0.0.3, 127.0.0.1'))).toBe('203.0.113.7');
  });

  it('whatever the client prepends, the result is the address Google appended', () => {
    for (const fake of ['1.2.3.4', '10.0.0.1', CUSTOM_DOMAIN_LB, 'not-an-ip', '::1', '203.0.113.99']) {
      expect(clientIp(xff(`${fake}, 203.0.113.7, ${CUSTOM_DOMAIN_LB}`))).toBe('203.0.113.7');
      expect(clientIp(xff(`${fake}, 203.0.113.7`))).toBe('203.0.113.7');
    }
  });

  it('works without proxies (tests, local dev)', () => {
    expect(clientIp(xff(null))).toBe('unknown');
    expect(clientIp(xff(''))).toBe('unknown');
    expect(clientIp(xff('10.77.0.5'))).toBe('10.77.0.5');
    expect(clientIp(xff('10.9.0.1, 127.0.0.1'))).toBe('10.9.0.1');
  });

  it('normalizes ports, brackets and mapped IPv4; keys IPv6 by /64', () => {
    expect(clientIp(xff('203.0.113.7:5555'))).toBe('203.0.113.7');
    expect(clientIp(xff('::ffff:203.0.113.7'))).toBe('203.0.113.7');
    expect(clientIp(xff('[2001:db8:1:2:3:4:5:6]:443'))).toBe('2001:db8:1:2::/64');
    expect(clientIp(xff('2001:db8:1:2::9'))).toBe('2001:db8:1:2::/64');
    expect(clientIp(xff('2001:DB8:1:2:ffff::1'))).toBe('2001:db8:1:2::/64');
    expect(clientIp(xff('2001:db8::1'))).toBe('2001:db8:0:0::/64');
  });

  it('honours TRUSTED_PROXY_IPS (addresses or CIDRs) and TRUSTED_PROXY_HOPS', () => {
    vi.stubEnv('TRUSTED_PROXY_IPS', '198.51.100.10, 198.51.100.64/26');
    expect(clientIp(xff('192.0.2.1, 203.0.113.7, 198.51.100.70, 198.51.100.10'))).toBe('203.0.113.7');
    vi.stubEnv('TRUSTED_PROXY_IPS', '');
    vi.stubEnv('TRUSTED_PROXY_HOPS', '2');
    expect(clientIp(xff('192.0.2.1, 203.0.113.7, 198.51.100.9'))).toBe('203.0.113.7');
    expect(clientIp(xff('203.0.113.7'))).toBe('203.0.113.7');
    vi.stubEnv('TRUSTED_PROXY_HOPS', 'nonsense');
    expect(clientIp(xff('192.0.2.1, 203.0.113.7'))).toBe('203.0.113.7');
  });
});

describe('cap settings', () => {
  it('default to 5/hour and 20/day per IP and 300/day overall; bad values fall back', () => {
    for (const value of ['', '0', '-3', '2.5', 'abc']) {
      vi.stubEnv('OTP_IP_HOURLY_CAP', value);
      vi.stubEnv('OTP_IP_DAILY_CAP', value);
      vi.stubEnv('OTP_DAILY_CAP', value);
      expect([otpIpHourlyCap(), otpIpDailyCap(), otpDailyCap()]).toEqual([5, 20, 300]);
    }
    vi.stubEnv('OTP_DAILY_CAP', '120');
    expect(otpDailyCap()).toBe(120);
  });
});

describe('per-IP cap', () => {
  beforeEach(() => {
    // Real defaults (setup-env raises them for the other suites).
    vi.stubEnv('OTP_IP_HOURLY_CAP', '');
    vi.stubEnv('OTP_IP_DAILY_CAP', '');
  });

  it('refuses a 6th code within the hour from one IP, even to new numbers', async () => {
    const ip = freshIp();
    for (let i = 0; i < 5; i++) expect((await send(freshPhone(), ip)).status).toBe(200);
    const blockedPhone = freshPhone();
    const blocked = await send(blockedPhone, ip);
    expect(blocked.status).toBe(429);
    expect((await blocked.json()).error).toBe('otp_limit');
    expect(familySms()).toHaveLength(5);
    expect(await prisma.otpCode.count({ where: { phone: blockedPhone } })).toBe(0);
    // Another caller is unaffected.
    expect((await send(freshPhone(), freshIp())).status).toBe(200);
  });

  it('refuses the 21st code of the day from one IP', async () => {
    vi.stubEnv('OTP_IP_HOURLY_CAP', '1000');
    const ip = freshIp();
    for (let i = 0; i < 20; i++) expect((await send(freshPhone(), ip)).status).toBe(200);
    const blocked = await send(freshPhone(), ip);
    expect(blocked.status).toBe(429);
    expect((await blocked.json()).error).toBe('otp_limit');
    expect(familySms()).toHaveLength(20);
  });

  it('spoofed X-Forwarded-For prefixes do not reset the cap', async () => {
    const real = freshIp();
    // Both production shapes: Cloud Run direct, and behind Replit's load balancer.
    const shapes = [
      () => `${spoof()}, ${real}`,
      () => `${spoof()}, ${spoof()}, ${real}, ${CUSTOM_DOMAIN_LB}`,
      () => `${freshIp()}, ${real}, ${REPLIT_APP_LB}`,
    ];
    for (let i = 0; i < 5; i++) {
      expect((await send(freshPhone(), shapes[i % shapes.length]())).status).toBe(200);
    }
    for (const shape of shapes) {
      const res = await send(freshPhone(), shape());
      expect(res.status).toBe(429);
      expect((await res.json()).error).toBe('otp_limit');
    }
    expect(familySms()).toHaveLength(5);
  });
});

describe('Saudi mobiles only', () => {
  it('the route rejects foreign numbers and landlines without sending or using quota', async () => {
    vi.stubEnv('OTP_IP_HOURLY_CAP', '');
    const ip = freshIp();
    for (const phone of ['+447700900123', '+12025550123', '+971501234567', '+966112345678', '0112345678']) {
      const res = await send(phone, ip);
      expect(res.status).toBe(400);
      expect((await res.json()).error).toBe('invalid_phone');
    }
    expect(fetchMock).not.toHaveBeenCalled();
    // The rejected attempts did not touch this IP's hourly quota.
    for (let i = 0; i < 5; i++) expect((await send(freshPhone(), ip)).status).toBe(200);
  });

  it('requestOtp itself only accepts normalized +9665 mobiles (no other caller can reach a foreign number)', async () => {
    for (const phone of ['+447700900123', '+966112345678', '+96650123456', '966501234567']) {
      expect(await requestOtp(phone, { ip: freshIp() })).toEqual({ ok: false, error: 'invalid_phone' });
      expect(await prisma.otpCode.count({ where: { phone } })).toBe(0);
    }
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe('global daily cap', () => {
  beforeEach(async () => {
    await resetGlobalBudget();
    vi.stubEnv('OTP_DAILY_CAP', '3');
  });

  it('stops all code SMS once the budget is used, alerts the admin once, keeps issued codes valid', async () => {
    const first = freshPhone();
    expect((await send(first, freshIp())).status).toBe(200);
    const firstCode = familySms()[0].otp;
    for (let i = 0; i < 2; i++) expect((await send(freshPhone(), freshIp())).status).toBe(200);

    const refusedPhone = freshPhone();
    const refused = await send(refusedPhone, freshIp());
    expect(refused.status).toBe(429);
    expect((await refused.json()).error).toBe('otp_limit');
    expect(await prisma.otpCode.count({ where: { phone: refusedPhone } })).toBe(0);
    expect(familySms()).toHaveLength(3);

    // One alert: recorded in ye_admin_alerts and texted to the admin.
    expect(adminSms()).toEqual([expect.objectContaining({ phone: ADMIN_PHONE, otp: OTP_CAP_ALERT_CODE })]);
    const alert = await prisma.adminAlert.findUniqueOrThrow({ where: { key: OTP_DAILY_CAP_ALERT_KEY } });

    // More refusals (including concurrent ones) do not alert again.
    const more = await Promise.all(
      Array.from({ length: 4 }, () => send(freshPhone(), freshIp())),
    );
    expect(more.map((r) => r.status)).toEqual([429, 429, 429, 429]);
    expect(adminSms()).toHaveLength(1);
    expect(
      (await prisma.adminAlert.findUniqueOrThrow({ where: { key: OTP_DAILY_CAP_ALERT_KEY } })).sentAt,
    ).toEqual(alert.sentAt);

    // A refused resend does not burn the code the family already has.
    expect((await send(first, freshIp())).status).toBe(429);
    expect(await verifyOtp(first, firstCode)).toBe('ok');

    // The admin KPIs page shows the cap was hit.
    const health = await getSmsHealth();
    expect(health.otpDailyCap).toBe(3);
    expect(health.otpCapHitAt).toBe(alert.sentAt.toISOString());
  });

  it('never admits more than the budget under concurrent requests', async () => {
    const results = await Promise.all(
      Array.from({ length: 8 }, () => requestOtp(freshPhone(), { ip: freshIp() })),
    );
    expect(results.filter((r) => r.ok)).toHaveLength(3);
    expect(results.filter((r) => !r.ok && r.error === 'otp_limit')).toHaveLength(5);
    expect(familySms()).toHaveLength(3);
    expect(adminSms()).toHaveLength(1);
  });

  it('alerts again only after 24h', async () => {
    for (let i = 0; i < 3; i++) expect((await requestOtp(freshPhone())).ok).toBe(true);
    expect(await requestOtp(freshPhone())).toEqual({ ok: false, error: 'otp_limit' });
    expect(await requestOtp(freshPhone())).toEqual({ ok: false, error: 'otp_limit' });
    expect(adminSms()).toHaveLength(1);
    await prisma.adminAlert.update({
      where: { key: OTP_DAILY_CAP_ALERT_KEY },
      data: { sentAt: new Date(Date.now() - 25 * 60 * 60 * 1000) },
    });
    expect(await requestOtp(freshPhone())).toEqual({ ok: false, error: 'otp_limit' });
    expect(adminSms()).toHaveLength(2);
  });
});
