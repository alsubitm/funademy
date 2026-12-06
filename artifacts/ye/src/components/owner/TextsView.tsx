'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';

type Item = {
  key: string; section: string; ar: string; en: string;
  arValue: string; enValue: string; arChangedAt: string | null; enChangedAt: string | null;
};
type Section = { id: string; label: string };
type Draft = Record<string, string>; // `${lang}:${key}` → text

const ERR: Record<string, string> = {
  invalid_text: 'النص طويل جداً أو يحتوي على رموز غير مسموحة (< >).',
  empty_text: 'لا يمكن ترك نص فارغاً. استخدم «إرجاع الأصلي» بدلاً من ذلك.',
  unknown_text: 'هذا النص لم يعد موجوداً. حدّث الصفحة.',
};

/** Home page wording, Arabic and English side by side, saved section by section. */
export function TextsView() {
  const [sections, setSections] = useState<Section[]>([]);
  const [items, setItems] = useState<Item[]>([]);
  const [draft, setDraft] = useState<Draft>({});
  const [open, setOpen] = useState<string | null>('hero');
  const [q, setQ] = useState('');
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const res = await fetch('/svc/owner/texts', { cache: 'no-store', credentials: 'include' }).catch(() => null);
    if (res?.status === 401) { window.location.reload(); return; }
    if (!res?.ok) { setError('تعذّر تحميل النصوص.'); return; }
    const d = await res.json();
    setSections(d.sections); setItems(d.items); setDraft({});
  }, []);
  useEffect(() => { load(); }, [load]);

  const value = (i: Item, lang: 'ar' | 'en') => draft[`${lang}:${i.key}`] ?? (lang === 'ar' ? i.arValue : i.enValue);
  const isDirty = (i: Item, lang: 'ar' | 'en') => `${lang}:${i.key}` in draft && draft[`${lang}:${i.key}`] !== (lang === 'ar' ? i.arValue : i.enValue);
  const query = q.trim().toLowerCase();
  const shown = useMemo(() => items.filter((i) => !query || `${i.arValue} ${i.enValue} ${i.key}`.toLowerCase().includes(query)), [items, query]);

  const save = async (changes: { key: string; lang: 'ar' | 'en'; value: string | null }[]) => {
    if (!changes.length) return;
    setBusy(true); setNotice(''); setError('');
    const res = await fetch('/svc/owner/texts', {
      method: 'PATCH', headers: { 'Content-Type': 'application/json' }, credentials: 'include', body: JSON.stringify({ changes }),
    }).catch(() => null);
    setBusy(false);
    if (res?.status === 401) { window.location.reload(); return; }
    const j = await res?.json().catch(() => null);
    if (!res?.ok) { setError(ERR[j?.error] ?? 'تعذّر الحفظ. حاول مرة أخرى.'); return; }
    setNotice(j.changed ? `تم حفظ ${j.changed} نص. يظهر في الموقع خلال دقائق.` : 'لا يوجد تغيير.');
    await load();
  };

  const dirtyIn = (ids: Item[]) => ids.flatMap((i) => (['ar', 'en'] as const).filter((l) => isDirty(i, l)).map((lang) => ({ key: i.key, lang, value: draft[`${lang}:${i.key}`] })));

  if (error && !items.length) return <p role="alert" className="p-4 rounded-xl bg-[#FBE7E5] text-[#C2362B] font-bold">{error}</p>;
  if (!items.length) return <p className="text-[#5F6B92]">جارٍ التحميل…</p>;

  return (
    <div className="space-y-4">
      <div className="bg-white rounded-2xl border border-[#E4DCFA] p-4 space-y-2">
        <h2 className="font-display font-bold text-lg text-[#101A38]">نصوص الصفحة الرئيسية</h2>
        <p className="text-sm text-[#5F6B92]">عدّل أي جملة بالعربي والإنجليزي. الأسعار والتواريخ داخل النصوص تتحدّث تلقائياً من «إعدادات الموقع».</p>
        <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="ابحث عن كلمة في النصوص…"
          className="w-full p-3 rounded-xl border border-[#E4DCFA]" data-testid="input-texts-search" />
      </div>
      {notice && <div role="status" className="p-4 rounded-xl bg-[#E3F5EC] text-[#178A5B] font-bold border border-[#BFE6D2]" data-testid="text-texts-notice">{notice}</div>}
      {error && <div role="alert" className="p-4 rounded-xl bg-[#FBE7E5] text-[#C2362B] font-bold">{error}</div>}

      {sections.map((s) => {
        const list = shown.filter((i) => i.section === s.id);
        if (!list.length) return null;
        const expanded = query ? true : open === s.id;
        const dirty = dirtyIn(list);
        return (
          <section key={s.id} className="bg-white rounded-2xl border border-[#E4DCFA]" data-testid={`texts-section-${s.id}`}>
            <button type="button" onClick={() => setOpen(expanded && !query ? null : s.id)} aria-expanded={expanded}
              className="w-full flex items-center justify-between p-4 text-start">
              <span className="font-display font-bold text-[#101A38]">{s.label}</span>
              <span className="text-xs text-[#5F6B92]">{list.length} نص {expanded ? '▲' : '▼'}</span>
            </button>
            {expanded && (
              <div className="px-4 pb-4 space-y-4">
                {list.map((i) => (
                  <div key={i.key} className="border-t border-[#F0EBFF] pt-3" data-testid={`text-item-${i.key}`}>
                    <div className="grid md:grid-cols-2 gap-3">
                      {(['ar', 'en'] as const).map((lang) => {
                        const changed = lang === 'ar' ? i.arChangedAt : i.enChangedAt;
                        const long = (lang === 'ar' ? i.ar : i.en).length > 60;
                        const Field = long ? 'textarea' : 'input';
                        return (
                          <label key={lang} className="block">
                            <span className="text-xs font-bold text-[#5F6B92] flex justify-between gap-2">
                              <span>{lang === 'ar' ? 'عربي' : 'English'}{changed ? ' · معدّل' : ''}</span>
                              {changed && (
                                <button type="button" disabled={busy} className="text-[#6B3FD1]" data-testid={`button-text-reset-${lang}-${i.key}`}
                                  onClick={(e) => { e.preventDefault(); save([{ key: i.key, lang, value: null }]); }}>إرجاع الأصلي</button>
                              )}
                            </span>
                            <Field dir={lang === 'ar' ? 'rtl' : 'ltr'} value={value(i, lang)} {...(long ? { rows: 3 } : {})}
                              onChange={(e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setDraft((d) => ({ ...d, [`${lang}:${i.key}`]: e.target.value }))}
                              className={`mt-1 w-full p-3 rounded-xl border ${isDirty(i, lang) ? 'border-[#6B3FD1] bg-[#F6F3FF]' : 'border-[#E4DCFA]'}`}
                              data-testid={`input-text-${lang}-${i.key}`} />
                          </label>
                        );
                      })}
                    </div>
                  </div>
                ))}
                <button type="button" disabled={!dirty.length || busy} onClick={() => save(dirty)}
                  className="px-5 py-3 rounded-xl bg-[#6B3FD1] text-white font-bold disabled:opacity-40" data-testid={`button-texts-save-${s.id}`}>
                  {busy ? 'جارٍ الحفظ…' : dirty.length ? `حفظ (${dirty.length})` : 'حفظ'}
                </button>
              </div>
            )}
          </section>
        );
      })}
    </div>
  );
}
