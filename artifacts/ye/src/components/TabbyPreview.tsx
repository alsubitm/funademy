'use client';

import Script from 'next/script';
import { useEffect, useId, useState } from 'react';

type Props = { amount: number; lang: 'ar' | 'en'; source: 'cart' | 'product' | 'checkout' };
type Config = { publicKey: string; merchantCode: string };
type Widget = new (options: Record<string, unknown>) => unknown;
let settings: Promise<Config | null> | undefined;

export function TabbyPreview({ amount, lang, source }: Props) {
  const [cfg, setConfig] = useState<Config | null>(null);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const id = 'tabby-' + useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const card = source === 'checkout';
  useEffect(() => {
    if (process.env.NODE_ENV !== 'development') return;
    settings ??= fetch('/svc/tabby-test')
      .then((r) => (r.ok ? r.json() : null))
      .catch(() => null);
    void settings.then(setConfig);
  }, []);
  useEffect(() => {
    const node = document.getElementById(id);
    if (!ready || !cfg || !node) return;
    const globals = window as unknown as { TabbyCard: Widget; TabbyPromo: Widget };
    const Snippet = card ? globals.TabbyCard : globals.TabbyPromo;
    try {
      new Snippet({
        ...cfg,
        selector: `#${id}`,
        currency: 'SAR',
        price: amount.toFixed(2),
        lang,
        ...(card ? {} : { source }),
      });
    } catch {
      setFailed(true);
    }
    return () => node.replaceChildren();
  }, [ready, cfg, amount, lang, source, id, card]);
  if (!cfg || !(amount > 0)) return null;
  return (
    <div style={{ marginBlock: 12, maxWidth: '100%', fontSize: 14, lineHeight: 1.6 }}>
      <Script
        src={`https://checkout.tabby.sa/tabby-${card ? 'card' : 'promo'}.js`}
        onReady={() => setReady(true)}
        onError={() => setFailed(true)}
      />
      {!card && !location.pathname.endsWith('/tabby-test') && (
        <a
          style={{ color: 'var(--blue)', textDecoration: 'underline' }}
          href={`/tabby-test?lang=${lang}&amount=${amount.toFixed(2)}`}
        >
          {lang === 'ar'
            ? 'تجربة تابي فقط — بدون تسجيل أو دفع فعلي'
            : 'Test Tabby only — no enrollment or charge'}
        </a>
      )}
      <div id={id} />
      {failed && (
        <small>{lang === 'ar' ? 'تعذر عرض تفاصيل التقسيط' : 'Installment preview unavailable'}</small>
      )}
    </div>
  );
}
