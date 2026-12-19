import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { parseHTML } from 'linkedom';
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { EnrollFlow } from '@/components/enroll/EnrollFlow';
import { enrollDict } from '@/app/(ar)/enroll/dict';
import { loadTabbyWidget } from '@/components/TabbyPreview';
import { checkout, hookKey, receipt, settle, testConfig } from '@/lib/tabby-test';
import { GET, POST } from '@/app/(ar)/svc/tabby-test/route';
vi.mock('@/lib/rate-limit', () => ({ allowRate: async () => true, clientIp: () => 'test' }));

const id = 'db939251-4b1c-46ae-b539-b598f66f81ad';
const host = 'https://qa.replit.dev';
const fetchMock = vi.fn();
const json = (value: unknown) => Response.json(value);
const req = (body: object, hook = false, auth = true) =>
  new NextRequest(`${host}/svc/tabby-test${hook ? '?webhook=1' : ''}`, {
    method: 'POST',
    body: JSON.stringify(body),
    headers: hook
      ? { 'x-funademy-tabby': auth ? hookKey() : 'bad' }
      : {
          origin: host,
          'x-tabby-test': '1',
          cookie: auth ? `fa_tabby_${id}=${receipt(id)}` : '',
        },
  });
beforeEach(() => {
  vi.stubEnv('TABBY_SECRET_KEY', 'sk_test_sample');
  vi.stubEnv('TABBY_PUBLIC_KEY', 'pk_test_sample');
  vi.stubEnv('TABBY_MERCHANT_CODE', 'test');
  vi.stubEnv('REPLIT_DEV_DOMAIN', 'qa.replit.dev');
  vi.stubGlobal('fetch', fetchMock.mockReset());
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

async function order() {
  const payment = {
    id,
    is_test: true,
    status: 'AUTHORIZED',
    amount: '1950.00',
    currency: 'SAR',
    order: { reference_id: '' },
    captures: [] as object[],
    refunds: [] as object[],
  };
  fetchMock.mockImplementationOnce((url, init) => {
    expect(url).toBe('https://api.tabby.sa/api/v2/checkout');
    const body = JSON.parse(init.body);
    expect(body.lang).toBe('ar');
    expect(body.payment.order.items[0].unit_price).toBe(payment.amount);
    payment.order = body.payment.order;
    return json({
      payment,
      status: 'created',
      configuration: {
        available_products: { installments: [{ web_url: 'https://checkout.tabby.sa/test' }] },
      },
    });
  });
  const res = await POST(
    req({ action: 'create', amount: 1950, lang: 'ar', scenario: 'success', name: 'ignored' }),
  );
  expect(res.status).toBe(200);
  expect(res.headers.get('set-cookie')).toContain('HttpOnly');
  expect(await res.text()).not.toContain('sk_test');
  expect(fetchMock.mock.calls[0][1].body).not.toContain('ignored');
  fetchMock.mockReset().mockImplementation(() => json(payment));
  return payment;
}

describe('Tabby test-only web checkout', () => {
  it.each(['ar', 'en'] as const)('%s: keeps one current promo through sibling edits without reload', async (lang) => {
    const { document, HTMLIFrameElement } = parseHTML('<html><body><main></main></body></html>');
    const location = new URL(lang === 'ar' ? '/enroll' : '/en/enroll', host);
    // The SDK keeps its root even after effect cleanup clears the element.
    // A second constructor on that same element cannot restore the preview.
    const mounts = new WeakSet<Element>();
    class TabbyPromo {
      constructor(options: Record<string, string>) {
        const node = document.querySelector(options.selector)!;
        if (mounts.has(node)) return;
        mounts.add(node);
        const promo = document.createElement('output');
        promo.textContent = `${options.source} ${options.lang} ${options.currency} ${options.price}`;
        node.appendChild(promo);
      }
    }
    vi.stubEnv('NODE_ENV', 'development');
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    vi.stubGlobal('document', document);
    vi.stubGlobal('location', location);
    vi.stubGlobal('window', { document, location, HTMLIFrameElement, TabbyPromo });

    const year = new Date().getFullYear();
    const students = [
      { id: 1, firstName: 'A', birthYear: year - 8 },
      { id: 2, firstName: 'B', birthYear: year - 9 },
    ];
    const run = {
      id: 42, format: 'online', seatsLeft: 5, monthlyPriceSar: 1380, kitFeeSar: 0,
      weekday: 1, time: '16:00',
      program: { nameEn: 'Bricks Challenge', ageMin: 7, ageMax: 10, color: 'blue' },
    };
    const cart = new Set<number>();
    fetchMock.mockImplementation(async (url: string, init: RequestInit) => {
      if (url === '/svc/tabby-test') return json({ publicKey: 'pk_test_sample', merchantCode: 'test' });
      if (url === '/svc/account/me') return json({ students });
      if (url === '/svc/enroll/runs') return json({ runs: [run] });
      if (url === '/svc/pay/config') return json({});
      const { pathname, searchParams } = new URL(url, host);
      if (pathname !== '/svc/enroll/cart') throw new Error(`Unexpected request: ${url}`);
      if (init.method === 'POST') cart.add(JSON.parse(String(init.body)).studentId);
      if (init.method === 'DELETE') cart.delete(Number(searchParams.get('studentId')));
      const items = students.filter(s => cart.has(s.id)).map((s, index) => ({
        studentId: s.id, studentName: s.firstName, courseRunId: run.id,
        programNameEn: run.program.nameEn, weekday: run.weekday, time: run.time,
        kitSar: 0, baseSar: 1380, discountPct: index ? 10 : 0, totalSar: index ? 1242 : 1380,
      }));
      const subtotalSar = items.length * 1380;
      const discountSar = items.length === 2 ? 138 : 0;
      return json({ items, subtotalSar, discountSar, totalSar: subtotalSar - discountSar, kitSar: 0, needsDelivery: false });
    });

    const container = document.querySelector('main')!;
    const root = createRoot(container);
    const click = async (selector: string, index = 0) => {
      await act(async () => container.querySelectorAll<HTMLButtonElement>(selector)[index].click());
    };
    const links = () => container.querySelectorAll('a[href^="/tabby-test"]');
    const quote = (amount: string) => {
      expect(Array.from(container.querySelectorAll('output'), el => el.textContent))
        .toEqual([`cart ${lang} SAR ${amount}`]);
      expect(links()).toHaveLength(1);
      expect(links()[0].getAttribute('href')).toBe(`/tabby-test?lang=${lang}&amount=${amount}`);
    };
    try {
      await act(async () => root.render(createElement(EnrollFlow, { lang })));
      await click('.enr-kid');
      await click('.enr-run button');
      quote('1380.00');
      await click('.enr-kid', 1);
      await click('.enr-run button');
      quote('2622.00');
      await click('.enr-cart-line button', 1);
      quote('1380.00');
      await click('.enr-cart-line button');
      expect(container.querySelector('.acct-empty')?.textContent).toBe(enrollDict[lang].cartEmpty);
      expect(container.querySelectorAll('output, [id^="tabby-"]')).toHaveLength(0);
      expect(links()).toHaveLength(0);
    } finally {
      await act(async () => root.unmount());
    }
  });

  it('waits for the same promo script for every simultaneous price', async () => {
    const appendChild = vi.fn();
    const script = { onload: () => {} };
    const globals = {};
    vi.stubGlobal('window', globals);
    vi.stubGlobal('document', { createElement: () => script, head: { appendChild } });
    const siblings = [loadTabbyWidget(false), loadTabbyWidget(false), loadTabbyWidget(false)];
    expect(appendChild).toHaveBeenCalledTimes(1);
    class Promo {}
    Object.assign(globals, { TabbyPromo: Promo });
    script.onload();
    expect(await Promise.all(siblings)).toEqual([Promo, Promo, Promo]);
  });
  it('fails closed for deployments and non-test credentials', async () => {
    expect(await GET().json()).toEqual({ publicKey: 'pk_test_sample', merchantCode: 'test' });
    for (const [key, value] of [
      ['NODE_ENV', 'production'],
      ['REPLIT_DEPLOYMENT', '1'],
      ['TABBY_PUBLIC_KEY', 'pk_live'],
      ['TABBY_SECRET_KEY', 'sk_live'],
      ['TABBY_MERCHANT_CODE', ''],
    ]) {
      const original = process.env[key];
      vi.stubEnv(key, value);
      expect(testConfig()).toBeNull();
      expect(GET().status).toBe(404);
      vi.stubEnv(key, original);
    }
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it('pre-scores without a full order, and honors rejection even after pre-scoring', async () => {
    fetchMock
      .mockResolvedValueOnce(json({ status: 'created', payment: { is_test: true } }))
      .mockResolvedValueOnce(json({ status: 'rejected' }));
    expect(await checkout('1380.00', 'en', 'success')).toEqual({ state: 'eligible' });
    expect(JSON.parse(fetchMock.mock.calls[0][1].body).payment.order).toBeUndefined();
    expect(await checkout('1380.00', 'en', 'success', host)).toEqual({ state: 'rejected' });
  });
  it('rejects forged webhook and refund requests before contacting Tabby', async () => {
    expect((await POST(req({ id }, true, false))).status).toBe(403);
    expect((await POST(req({ action: 'refund', id }, false, false))).status).toBe(403);
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it('verifies the test flag, identity, currency, order signature and amount', async () => {
    const p = await order();
    for (const mismatch of [
      { id: 'other' },
      { amount: '1' },
      { currency: 'AED' },
      { is_test: false },
      { order: { reference_id: 'wrong' } },
    ]) {
      fetchMock.mockResolvedValueOnce(json({ ...p, ...mismatch }));
      await expect(settle(id)).rejects.toThrow();
    }
    expect(fetchMock.mock.calls.every(([, init]) => init.method === 'GET')).toBe(true);
  });
  it('handles a lost redirect, racing duplicate callbacks, and a late event without a second capture', async () => {
    const p = await order();
    let calls = 0;
    fetchMock.mockImplementation((url, init) => {
      if (url.endsWith('/captures')) {
        calls++;
        p.captures.push(JSON.parse(init.body));
        p.status = 'CLOSED';
        throw new Error('timeout after capture');
      }
      return json(p);
    });
    const webhook = () => POST(req({ id, status: 'authorized' }, true));
    for (const r of await Promise.all([webhook(), webhook()])) expect(r.status).toBe(200);
    expect((await webhook()).status).toBe(200);
    expect(await settle(id)).toMatchObject({ state: 'paid', captured: '1950.00' });
    expect(calls).toBe(1);
  });
  it('retries ambiguous capture with the same reference only after retrieving again', async () => {
    const p = await order();
    const refs: string[] = [];
    fetchMock.mockImplementation((url, init) => {
      if (url.endsWith('/captures')) {
        refs.push(JSON.parse(init.body).reference_id);
        if (refs.length === 1) throw new Error('timeout');
        p.captures.push(JSON.parse(init.body));
        p.status = 'CLOSED';
      }
      return json(p);
    });
    expect((await settle(id)).state).toBe('paid');
    expect(refs).toEqual([expect.stringMatching(/^capture-/), refs[0]]);
    expect(fetchMock.mock.calls.map(([, i]) => i.method)).toEqual(['GET', 'POST', 'GET', 'POST', 'GET']);
  });
  it('deduplicates partial and final refunds and never refunds more than captured', async () => {
    const p = await order();
    p.status = 'CLOSED';
    p.captures.push({ amount: p.amount });
    fetchMock.mockImplementation((url, init) => {
      if (url.endsWith('/refunds'))
        p.refunds.unshift({ ...JSON.parse(init.body), created_at: new Date().toISOString() });
      return json(p);
    });
    for (const action of ['partial', 'partial', 'refund', 'refund'] as const) {
      expect((await settle(id, action)).refunded).toBe(action === 'partial' ? '975.00' : '1950.00');
    }
    expect(p.refunds).toHaveLength(2);
    expect(p.refunds[0]).not.toEqual(p.refunds[1]);
  });
  it('does not turn a refund request into a capture and releases an uncaptured authorization on close', async () => {
    const p = await order();
    expect((await settle(id, 'refund')).state).toBe('pending');
    fetchMock.mockImplementation((url) => {
      if (url.endsWith('/close')) p.status = 'CLOSED';
      return json(p);
    });
    expect(await settle(id, 'close')).toMatchObject({ state: 'cancelled', captured: '0.00' });
    expect(fetchMock.mock.calls.filter(([, init]) => init.method === 'POST').map(([url]) => url)).toEqual([
      `https://api.tabby.sa/api/v2/payments/${id}/close`,
    ]);
  });
  it('never accepts a success redirect alone or a closed order without full capture', async () => {
    const p = await order();
    for (const status of ['CREATED', 'REJECTED', 'EXPIRED', 'CLOSED']) {
      p.status = status;
      expect((await settle(id)).state).not.toBe('paid');
    }
    expect(fetchMock.mock.calls.every(([, init]) => init.method === 'GET')).toBe(true);
  });
});
