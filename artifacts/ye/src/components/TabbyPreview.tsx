'use client';

import { useEffect, useId, useState } from 'react';

type Props = { amount: number; lang: 'ar' | 'en'; source: 'cart' | 'product' | 'checkout' };
type Config = { publicKey: string; merchantCode: string };
type Widget = new (options: Record<string, unknown>) => unknown;
let settings: Promise<Config | null> | undefined;
const scripts = new Map<string, Promise<Widget>>();

// Sibling prices can mount before the first script has loaded.
export function loadTabbyWidget(card: boolean): Promise<Widget> {
  const url = `https://checkout.tabby.sa/tabby-${card ? 'card' : 'promo'}.js`;
  const globals = window as Window & { TabbyCard?: Widget; TabbyPromo?: Widget };
  const name = card ? 'TabbyCard' : 'TabbyPromo';
  const existing = globals[name];
  if (existing) return Promise.resolve(existing);
  const pending = scripts.get(url);
  if (pending) return pending;
  const loading = new Promise<Widget>((resolve, reject) => {
    const script = document.createElement('script');
    script.src = url;
    script.async = true;
    script.onload = () => {
      const widget = globals[name];
      if (widget) resolve(widget);
      else reject(new Error('Missing Tabby widget'));
    };
    script.onerror = () => reject(new Error('Could not load Tabby widget'));
    document.head.appendChild(script);
  });
  scripts.set(url, loading);
  void loading.catch(() => scripts.delete(url));
  return loading;
}

export function TabbyPreview(props: Props) {
  // Tabby retains its render root. Reusing a cleared container on a price
  // change leaves the preview blank, so give each quote a fresh mount.
  return <TabbyQuote key={`${props.source}:${props.lang}:${props.amount}`} {...props} />;
}

function TabbyQuote({ amount, lang, source }: Props) {
  const [cfg, setConfig] = useState<Config | null>(null);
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
    if (!cfg || !node) return;
    let active = true;
    setFailed(false);
    void loadTabbyWidget(card).then(Snippet => {
      if (!active) return;
      new Snippet({
        ...cfg,
        selector: `#${id}`,
        currency: 'SAR',
        price: amount.toFixed(2),
        lang,
        ...(card ? {} : { source }),
      });
    }).catch(() => { if (active) setFailed(true); });
    return () => {
      active = false;
      node.replaceChildren();
    };
  }, [cfg, amount, lang, source, id, card]);
  if (!cfg || !(amount > 0)) return null;
  return (
    <div style={{ marginBlock: 12, maxWidth: '100%', fontSize: 14, lineHeight: 1.6 }}>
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
