import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

// Deliberately outside pay-core: no family data, payment rows, analytics or seats.
export function testConfig() {
  const secret = process.env.TABBY_SECRET_KEY?.trim();
  const publicKey = process.env.TABBY_PUBLIC_KEY?.trim();
  const merchantCode = process.env.TABBY_MERCHANT_CODE?.trim();
  // REPLIT_ENVIRONMENT may be production even in the editor. Only Next dev on a workspace host, or isolated tests.
  const preview =
    process.env.NODE_ENV === 'development' && process.env.REPLIT_DEV_DOMAIN?.endsWith('.replit.dev');
  if (
    (!preview && process.env.NODE_ENV !== 'test') ||
    process.env.REPLIT_DEPLOYMENT === '1' ||
    !secret?.startsWith('sk_test_') ||
    !publicKey?.startsWith('pk_test_') ||
    !merchantCode
  )
    return null;
  return { secret, publicKey, merchantCode };
}
function config() {
  const cfg = testConfig();
  if (!cfg) throw new Error('Tabby test unavailable');
  return cfg;
}
function sign(value: string) {
  return createHmac('sha256', config().secret).update(`funademy-test:${value}`).digest('hex');
}
export function receipt(id: string) {
  return sign(`receipt:${id}`);
}
export function matches(actual: string | undefined | null, expected: string) {
  return (
    !!actual &&
    Buffer.byteLength(actual) === expected.length &&
    timingSafeEqual(Buffer.from(actual), Buffer.from(expected))
  );
}
export function hookKey() {
  return sign('webhook');
}

async function api(path: string, body?: object) {
  const res = await fetch(`https://api.tabby.sa/api/v2/${path}`, {
    headers: { Authorization: `Bearer ${config().secret}`, 'Content-Type': 'application/json' },
    method: body ? 'POST' : 'GET',
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(7500),
    cache: 'no-store',
    redirect: 'error',
  });
  if (!res.ok) throw new Error(`Tabby HTTP ${res.status}`);
  return res.json();
}

export const idPattern = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i;
export type Scenario = 'success' | 'prescore' | 'failure';
export async function checkout(amount: string, lang: 'ar' | 'en', scenario: Scenario, origin?: string) {
  const buyer = {
    email: scenario === 'failure' ? 'otp.rejected@tabby.ai' : 'otp.success@tabby.ai',
    phone: scenario === 'prescore' ? '+966500000002' : '+966500000001',
  };
  const payment = { amount, currency: 'SAR', buyer };
  const nonce = randomBytes(10).toString('hex');
  const reference = `fa-${nonce}-${sign(`${nonce}:${amount}`).slice(0, 24)}`;
  const back = (result: string) => `${origin}/tabby-test?lang=${lang}&amount=${amount}&result=${result}`;
  const data = await api('checkout', {
    merchant_code: config().merchantCode,
    lang,
    ...(!origin
      ? { payment }
      : {
          merchant_urls: { success: back('success'), cancel: back('cancel'), failure: back('failure') },
          payment: {
            ...payment,
            buyer: { ...buyer, name: 'Funademy Test' },
            shipping_address: { city: 'Riyadh', address: 'Test Building 1', zip: '12345' },
            buyer_history: { registered_since: new Date().toISOString(), loyalty_level: 0 },
            order: {
              reference_id: reference,
              items: [
                { title: 'Funademy test course', category: 'Education', quantity: 1, unit_price: amount },
              ],
            },
          },
        }),
  });
  if (data.status === 'rejected') {
    const reason = data.configuration?.products?.installments?.rejection_reason;
    return {
      state:
        reason === 'order_amount_too_high' || reason === 'order_amount_too_low' ? String(reason) : 'rejected',
    };
  }
  if (data.status !== 'created' || data.payment?.is_test !== true) throw new Error('Unexpected checkout');
  if (!origin) return { state: 'eligible' };
  const id = data.payment.id;
  const url = new URL(data.configuration?.available_products?.installments?.[0]?.web_url);
  if (
    !idPattern.test(id) ||
    url.origin !== 'https://checkout.tabby.sa' ||
    data.payment.order?.reference_id !== reference
  )
    throw new Error('Invalid checkout');
  return { state: 'created', id: String(id), url: url.href };
}

function cents(amount: string) {
  if (!/^\d{1,8}(\.\d{1,2})?$/.test(amount)) throw new Error('Invalid money');
  return Math.round(Number(amount) * 100);
}
const money = (n: number) => (n / 100).toFixed(2);
type Entry = { amount: string; reference_id: string; created_at: string };
function ledger(entries?: Entry[] | null) {
  const sorted = [...(entries ?? [])].sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at));
  return { entries: sorted, total: sorted.reduce((sum, e) => sum + cents(e.amount), 0) };
}
async function retrieve(id: string) {
  if (!idPattern.test(id)) throw new Error('Invalid payment');
  const p = await api(`payments/${id}`);
  const total = cents(p.amount);
  const ref = p.order?.reference_id;
  const nonce = /^fa-([a-f0-9]{20})-[a-f0-9]{24}$/.exec(ref)?.[1];
  // Provider persists the signed test order. Recheck its identity and amount on every read.
  if (
    !nonce ||
    !matches(ref, `fa-${nonce}-${sign(`${nonce}:${money(total)}`).slice(0, 24)}`) ||
    p.id !== id ||
    p.currency !== 'SAR' ||
    p.is_test !== true ||
    !total
  )
    throw new Error('Unverified payment');
  const captured = ledger(p.captures).total;
  const refunds = ledger(p.refunds);
  if (captured > total || refunds.total > captured) throw new Error('Invalid totals');
  return { status: String(p.status), total, captured, refunds, nonce };
}

export type Action = 'status' | 'partial' | 'refund' | 'close';
async function reconcile(id: string, action: Action) {
  let p = await retrieve(id);
  const amount = money(p.total);
  // Same mutation reference after a timeout, callback race or process restart.
  async function mutate(path: string, body: object, applied: (next: typeof p) => boolean) {
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        await api(`payments/${id}/${path}`, body);
      } catch {
        /* Reconcile ambiguous outcomes before retry. */
      }
      p = await retrieve(id);
      if (applied(p)) return;
    }
    throw new Error('Awaiting Tabby confirmation');
  }
  if (p.status === 'AUTHORIZED' && !p.captured && (action === 'status' || action === 'close')) {
    if (action === 'close') await mutate('close', {}, (next) => next.status !== 'AUTHORIZED');
    else
      await mutate(
        'captures',
        { amount, reference_id: `capture-${p.nonce}` },
        (next) => next.captured > 0 || next.status !== 'AUTHORIZED',
      );
  }
  if (p.status === 'CLOSED' && p.captured === p.total && (action === 'partial' || action === 'refund')) {
    const reference_id = `${action}-${p.nonce}`;
    const remaining = p.captured - p.refunds.total;
    const value = action === 'partial' ? Math.floor(p.total / 2) : remaining;
    const applied = (next: typeof p) => next.refunds.entries.some((e) => e.reference_id === reference_id);
    if (!applied(p) && value > 0 && value <= remaining && (action !== 'partial' || !p.refunds.total)) {
      await mutate('refunds', { amount: money(value), reference_id }, applied);
    }
  }
  const state =
    p.status === 'CLOSED' && p.captured === p.total
      ? p.refunds.total === p.total
        ? 'refunded'
        : p.refunds.total
          ? 'partial'
          : 'paid'
      : p.status === 'REJECTED'
        ? 'rejected'
        : p.status === 'EXPIRED' || (p.status === 'CLOSED' && !p.captured)
          ? 'cancelled'
          : 'pending';
  return { state, amount, captured: money(p.captured), refunded: money(p.refunds.total) };
}
// Coalesce concurrent return/webhook requests. Tabby's reference_id guards across workers.
const inFlight = new Map<string, ReturnType<typeof reconcile>>();
export function settle(id: string, action: Action = 'status') {
  const key = `${id}:${action}`;
  const prior = inFlight.get(key);
  if (prior) return prior;
  const result = reconcile(id, action).finally(() => inFlight.delete(key));
  inFlight.set(key, result);
  return result;
}
