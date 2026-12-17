'use client';
import { useEffect, useRef, useState } from 'react';
import { TabbyPreview } from '@/components/TabbyPreview';

type Result = {
  state: string;
  id?: string;
  url?: string;
  captured?: string;
  refunded?: string;
  amount?: string;
};
async function send(payload: object): Promise<Result> {
  try {
    const response = await fetch('/svc/tabby-test', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Tabby-Test': '1' },
      body: JSON.stringify(payload),
    });
    if (response.ok) return await response.json();
  } catch {
    /* Never infer payment status on failure. */
  }
  return { state: 'unconfirmed' };
}

export function Checkout({
  lang,
  amount,
  paymentId,
  result,
}: {
  lang: 'ar' | 'en';
  amount: number;
  paymentId?: string;
  result?: string;
}) {
  const t = (ar: string, en: string) => (lang === 'ar' ? ar : en);
  const [scenario, setScenario] = useState('success');
  const [retry, setRetry] = useState(0);
  const [data, setData] = useState<Result>({ state: 'checking' });
  const [busy, setBusy] = useState(false);
  const locked = useRef(false);
  const messages: Record<string, string> = {
    checking: t('جارٍ التحقق…', 'Checking…'),
    eligible: t('تابي متاحة للتجربة', 'Eligible for this test'),
    rejected: t(
      'نأسف، تابي غير قادرة على الموافقة على هذه العملية. الرجاء استخدام طريقة دفع أخرى.',
      'Sorry, Tabby is unable to approve this purchase. Please use an alternative payment method for your order.',
    ),
    order_amount_too_high: t(
      'قيمة الطلب تفوق الحد الأقصى المسموح به حاليًا مع تابي. يُرجى تخفيض قيمة السلة أو استخدام وسيلة دفع أخرى.',
      'This purchase is above your current spending limit with Tabby, try a smaller cart or use another payment method',
    ),
    order_amount_too_low: t(
      'قيمة الطلب أقل من الحد الأدنى المطلوب لاستخدام خدمة تابي. يُرجى زيادة قيمة الطلب أو استخدام وسيلة دفع أخرى.',
      'The purchase amount is below the minimum amount required to use Tabby, try adding more items or use another payment method',
    ),
    pending: t('جارٍ تأكيد الدفع…', 'Confirming payment…'),
    unconfirmed: t('تعذر التحقق من تابي. أعد المحاولة.', 'Could not confirm with Tabby. Please retry.'),
    paid: t('شكراً! تم تحصيل الدفعة التجريبية.', 'Thank you! Test payment captured.'),
    cancelled: t(
      'لقد ألغيت الدفعة. فضلاً حاول مجددًا أو اختر طريقة دفع أخرى.',
      'You aborted the payment. Please retry or choose another payment method.',
    ),
    partial: t('تم استرداد جزء من المبلغ التجريبي.', 'Test payment partially refunded.'),
    refunded: t('تم استرداد كامل المبلغ التجريبي.', 'Test payment fully refunded.'),
  };
  useEffect(() => {
    let active = true;
    let timer: ReturnType<typeof setTimeout>;
    let tries = 0;
    async function check() {
      const next = await send(
        paymentId ? { action: 'status', id: paymentId } : { action: 'check', amount, scenario, lang },
      );
      if (!active) return;
      setData(next);
      if (paymentId && next.state === 'pending' && ++tries < 25) timer = setTimeout(check, 3000);
    }
    setData({ state: 'checking' });
    timer = setTimeout(check, 200);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [amount, scenario, lang, paymentId, retry]);
  async function submit(action: string) {
    if (locked.current) return;
    locked.current = true;
    setBusy(true);
    const next = await send({ action, amount, scenario, lang, id: paymentId });
    if (next.url && next.id) {
      // Resume verification even if the tester uses the browser Back button.
      history.replaceState(null, '', `/tabby-test?lang=${lang}&amount=${amount}&payment_id=${next.id}`);
      location.assign(next.url);
      return;
    }
    setData(next);
    setBusy(false);
    locked.current = false;
  }
  const start = `/tabby-test?lang=${lang}&amount=${data.amount || amount}`;
  return (
    <main
      dir={lang === 'ar' ? 'rtl' : 'ltr'}
      lang={lang}
      style={{ maxWidth: 540, margin: '6vh auto', padding: 24, lineHeight: 1.7 }}
    >
      <a
        style={{ color: '#fff', background: '#061334', textDecoration: 'underline' }}
        href={lang === 'ar' ? '/enroll' : '/en/enroll'}
      >
        {t('العودة للتسجيل', 'Back to enrollment')}
      </a>
      <div
        style={{
          marginBlock: 18,
          background: 'white',
          border: '1px solid var(--line)',
          borderRadius: 24,
          padding: 22,
        }}
      >
        <strong style={{ color: '#854500' }}>
          {t('اختبار فقط · لا خصم فعلي ولا تسجيل', 'Test only · No real charge or enrollment')}
        </strong>
        <h1 style={{ fontSize: 23, marginBlock: 12 }}>
          <img
            width="70"
            alt="Tabby"
            src="https://mintcdn.com/tabby-26277sa/VGR1VunycMFYW0gO/logo/tabby-badge.svg"
          />{' '}
          {t('ادفع لاحقًا مع تابي', 'Pay later with Tabby')}
        </h1>
        <p>FunAdemy · {data.amount || amount.toFixed(2)} SAR</p>
        {!paymentId && (
          <>
            <label>
              {t('سيناريو الاختبار', 'Test scenario')}
              <select
                disabled={busy}
                style={{ display: 'block', width: '100%', padding: 10, borderRadius: 10, marginBlock: 10 }}
                value={scenario}
                onChange={(e) => {
                  setData({ state: 'checking' });
                  setScenario(e.target.value);
                }}
              >
                <option value="success">{t('نجاح أو إلغاء', 'Success or cancellation')}</option>
                <option value="prescore">{t('رفض الأهلية', 'Pre-scoring rejection')}</option>
                <option value="failure">{t('رفض الدفع', 'Hosted payment rejection')}</option>
              </select>
            </label>
            <TabbyPreview amount={amount} lang={lang} source="cart" />
            {data.state === 'eligible' && <TabbyPreview amount={amount} lang={lang} source="checkout" />}
          </>
        )}
        <p role="status" style={{ marginBlock: 14 }}>
          {messages[data.state]}
        </p>
        {data.state === 'pending' && (result === 'cancel' || result === 'failure') && (
          <p>{messages[result === 'cancel' ? 'cancelled' : 'rejected']}</p>
        )}
        {data.captured && (
          <p>
            {t('المحصّل', 'Captured')}: {data.captured} SAR · {t('المسترد', 'Refunded')}: {data.refunded} SAR
          </p>
        )}
        <div style={{ display: 'grid', gap: 12, marginTop: 16 }}>
          {data.state === 'eligible' && (
            <button className="btn y" disabled={busy} onClick={() => submit('create')}>
              {busy ? messages.checking : t('تأكيد الطلب التجريبي', 'Place test order')}
            </button>
          )}
          {['pending', 'unconfirmed'].includes(data.state) && (
            <button className="btn y" onClick={() => setRetry((n) => n + 1)}>
              {t('إعادة التحقق', 'Check again')}
            </button>
          )}
          {data.state === 'paid' && (
            <button className="btn y" disabled={busy} onClick={() => submit('partial')}>
              {t('استرداد النصف', 'Refund half')}
            </button>
          )}
          {['paid', 'partial'].includes(data.state) && (
            <button className="btn y" disabled={busy} onClick={() => submit('refund')}>
              {t('استرداد كامل المتبقي', 'Refund remaining balance')}
            </button>
          )}
          {(paymentId || data.state === 'rejected') && <a href={start}>{t('تجربة جديدة', 'New test')}</a>}
        </div>
      </div>
    </main>
  );
}
