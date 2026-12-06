'use client';

import { useCallback, useEffect, useState } from 'react';

type Slot = { slot: string; label: string; url: string; original: string; changedAt: string | null; bytes: number | null };
type SeoPage = { id: string; label: string; ar: string; en: string; arTitle: string; arDescription: string; enTitle: string; enDescription: string };
type Limits = { title: number; description: number };

const IMG_ERR: Record<string, string> = {
  not_an_image: 'الملف ليس صورة (JPG أو PNG أو WebP).',
  too_large: 'الصورة أكبر من ٣ ميغابايت حتى بعد التصغير.',
  invalid_image: 'تعذّر قراءة الصورة.',
};

/** Phone photos are often 4–8 MB: shrink to ≤ 1800 px JPEG before sending. */
async function prepare(file: File): Promise<string> {
  const read = (blob: Blob) => new Promise<string>((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result)); r.onerror = rej; r.readAsDataURL(blob); });
  if (file.size <= 1.5 * 1024 * 1024) return read(file);
  const bmp = await createImageBitmap(file);
  const scale = Math.min(1, 1800 / Math.max(bmp.width, bmp.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bmp.width * scale); canvas.height = Math.round(bmp.height * scale);
  canvas.getContext('2d')!.drawImage(bmp, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/jpeg', 0.85);
}

export function MediaSeoView() {
  return (
    <div className="space-y-8">
      <ImagesPart />
      <SeoPart />
    </div>
  );
}

function ImagesPart() {
  const [slots, setSlots] = useState<Slot[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const load = useCallback(async () => {
    const res = await fetch('/svc/owner/images', { cache: 'no-store', credentials: 'include' }).catch(() => null);
    if (res?.status === 401) { window.location.reload(); return; }
    setSlots(res?.ok ? (await res.json()).slots : []);
  }, []);
  useEffect(() => { load(); }, [load]);

  const upload = async (slot: string, file: File | undefined) => {
    if (!file) return;
    setBusy(slot); setMsg(null);
    try {
      const dataUrl = await prepare(file);
      const res = await fetch('/svc/owner/images', { method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'include', body: JSON.stringify({ slot, dataUrl }) });
      const j = await res.json().catch(() => null);
      setMsg(res.ok ? { ok: true, text: 'تم تغيير الصورة. تظهر في الموقع خلال دقائق.' } : { ok: false, text: IMG_ERR[j?.error] ?? 'تعذّر رفع الصورة.' });
    } catch { setMsg({ ok: false, text: 'تعذّر قراءة الصورة على هذا الجهاز.' }); }
    setBusy(null); await load();
  };
  const reset = async (slot: string) => {
    if (!window.confirm('إرجاع الصورة الأصلية؟')) return;
    setBusy(slot);
    await fetch('/svc/owner/images', { method: 'DELETE', headers: { 'Content-Type': 'application/json' }, credentials: 'include', body: JSON.stringify({ slot }) }).catch(() => null);
    setBusy(null); setMsg({ ok: true, text: 'عادت الصورة الأصلية.' }); await load();
  };

  return (
    <section className="space-y-3" aria-labelledby="imgs-title">
      <div className="bg-white rounded-2xl border border-[#E4DCFA] p-4">
        <h2 id="imgs-title" className="font-display font-bold text-lg text-[#101A38]">الصور</h2>
        <p className="text-sm text-[#5F6B92]">اختر صورة من هاتفك (JPG أو PNG أو WebP). الصور الكبيرة تُصغَّر تلقائياً. يُفضَّل صور مربعة أو عريضة بجودة جيدة.</p>
      </div>
      {msg && <div role="status" className={`p-4 rounded-xl font-bold ${msg.ok ? 'bg-[#E3F5EC] text-[#178A5B]' : 'bg-[#FBE7E5] text-[#C2362B]'}`} data-testid="text-images-notice">{msg.text}</div>}
      {slots === null ? <p className="text-[#5F6B92]">جارٍ التحميل…</p> : (
        <ul className="grid gap-3 md:grid-cols-2" data-testid="list-images">
          {slots.map((s) => (
            <li key={s.slot} className="bg-white rounded-2xl border border-[#E4DCFA] p-4 space-y-3" data-testid={`image-${s.slot}`}>
              <b className="text-[#101A38] block">{s.label}</b>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={s.url} alt="" className="w-full h-44 object-cover rounded-xl border border-[#F0EBFF] bg-[#F6F3FF]" />
              <div className="text-xs text-[#5F6B92]">{s.changedAt ? `صورة جديدة (${Math.round((s.bytes ?? 0) / 1024)} KB)` : 'الصورة الأصلية'}</div>
              <div className="flex flex-wrap gap-2">
                <label className={`px-4 py-2 rounded-xl bg-[#6B3FD1] text-white font-bold cursor-pointer ${busy ? 'opacity-50' : ''}`}>
                  {busy === s.slot ? 'جارٍ الرفع…' : 'اختيار صورة'}
                  <input type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" disabled={!!busy}
                    onChange={(e) => upload(s.slot, e.target.files?.[0])} data-testid={`input-image-${s.slot}`} />
                </label>
                {s.changedAt && <button type="button" disabled={!!busy} onClick={() => reset(s.slot)} className="px-4 py-2 rounded-xl border border-[#E4DCFA] font-bold text-[#5F6B92]" data-testid={`button-image-reset-${s.slot}`}>إرجاع الأصلية</button>}
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function SeoPart() {
  const [pages, setPages] = useState<SeoPage[] | null>(null);
  const [limits, setLimits] = useState<Limits>({ title: 70, description: 160 });
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [live, setLive] = useState<Record<string, { title: string; description: string }>>({});
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const res = await fetch('/svc/owner/seo', { cache: 'no-store', credentials: 'include' }).catch(() => null);
    if (res?.status === 401) { window.location.reload(); return; }
    if (!res?.ok) { setPages([]); return; }
    const j = await res.json();
    setPages(j.pages); setLimits(j.limits); setDraft({});
  }, []);
  useEffect(() => { load(); }, [load]);

  // What Google sees right now: read from the live page itself.
  const peek = async (path: string) => {
    const html = await (await fetch(path, { cache: 'no-store' })).text();
    const doc = new DOMParser().parseFromString(html, 'text/html');
    setLive((l) => ({ ...l, [path]: { title: doc.title, description: doc.querySelector('meta[name="description"]')?.getAttribute('content') ?? '' } }));
  };

  const field = (p: SeoPage, lang: 'ar' | 'en', kind: 'title' | 'description') => {
    const key = `${lang}:${p.id}.${kind}`;
    const stored = p[`${lang}${kind === 'title' ? 'Title' : 'Description'}` as keyof SeoPage] as string;
    const v = draft[key] ?? stored;
    const max = limits[kind];
    return (
      <label className="block">
        <span className="text-xs font-bold text-[#5F6B92] flex justify-between">
          <span>{kind === 'title' ? 'العنوان في جوجل' : 'الوصف في جوجل'} ({lang === 'ar' ? 'عربي' : 'English'})</span>
          <span className={v.length > max ? 'text-[#C2362B]' : ''}>{v.length}/{max}</span>
        </span>
        {kind === 'title'
          ? <input dir={lang === 'ar' ? 'rtl' : 'ltr'} value={v} onChange={(e) => setDraft((d) => ({ ...d, [key]: e.target.value }))} placeholder="فارغ = العنوان الحالي" className="mt-1 w-full p-3 rounded-xl border border-[#E4DCFA]" data-testid={`input-seo-${lang}-${p.id}-title`} />
          : <textarea rows={2} dir={lang === 'ar' ? 'rtl' : 'ltr'} value={v} onChange={(e) => setDraft((d) => ({ ...d, [key]: e.target.value }))} placeholder="فارغ = الوصف الحالي" className="mt-1 w-full p-3 rounded-xl border border-[#E4DCFA]" data-testid={`input-seo-${lang}-${p.id}-description`} />}
      </label>
    );
  };

  const save = async (p: SeoPage) => {
    const changes = (['ar', 'en'] as const).flatMap((lang) => (['title', 'description'] as const).flatMap((kind) => {
      const key = `${lang}:${p.id}.${kind}`;
      return key in draft ? [{ key: `${p.id}.${kind}`, lang, value: draft[key] }] : [];
    }));
    if (!changes.length) return;
    setBusy(true); setMsg(null);
    const res = await fetch('/svc/owner/seo', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, credentials: 'include', body: JSON.stringify({ changes }) }).catch(() => null);
    setBusy(false);
    const j = await res?.json().catch(() => null);
    setMsg(res?.ok ? { ok: true, text: 'تم الحفظ. يقرأ جوجل التغيير عند زيارته القادمة للصفحة (قد يأخذ أياماً).' } : { ok: false, text: j?.error === 'too_long' ? 'النص أطول من الحد.' : 'تعذّر الحفظ (لا تستخدم < >).' });
    await load();
  };

  return (
    <section className="space-y-3" aria-labelledby="seo-title">
      <div className="bg-white rounded-2xl border border-[#E4DCFA] p-4">
        <h2 id="seo-title" className="font-display font-bold text-lg text-[#101A38]">الظهور في جوجل</h2>
        <p className="text-sm text-[#5F6B92]">اكتب عنواناً ووصفاً لكل صفحة كما تريد أن يظهر في نتائج البحث. اترك الحقل فارغاً لإبقاء الحالي. العنوان حتى {limits.title} حرفاً والوصف حتى {limits.description}.</p>
      </div>
      {msg && <div role="status" className={`p-4 rounded-xl font-bold ${msg.ok ? 'bg-[#E3F5EC] text-[#178A5B]' : 'bg-[#FBE7E5] text-[#C2362B]'}`} data-testid="text-seo-notice">{msg.text}</div>}
      {pages === null ? <p className="text-[#5F6B92]">جارٍ التحميل…</p> : pages.map((p) => (
        <details key={p.id} className="bg-white rounded-2xl border border-[#E4DCFA] p-4" data-testid={`seo-${p.id}`}>
          <summary className="font-display font-bold text-[#101A38] cursor-pointer">{p.label}</summary>
          <div className="space-y-3 mt-3">
            <button type="button" onClick={() => { peek(p.ar); peek(p.en); }} className="text-sm font-bold text-[#6B3FD1]">عرض العنوان الحالي</button>
            {[p.ar, p.en].map((path) => live[path] && (
              <div key={path} className="text-xs bg-[#F6F3FF] rounded-xl p-3" dir="auto">
                <div className="text-[#1A0DAB] font-bold">{live[path].title}</div>
                <div className="text-[#5F6B92]">{live[path].description}</div>
              </div>
            ))}
            <div className="grid md:grid-cols-2 gap-3">{field(p, 'ar', 'title')}{field(p, 'en', 'title')}</div>
            <div className="grid md:grid-cols-2 gap-3">{field(p, 'ar', 'description')}{field(p, 'en', 'description')}</div>
            <button type="button" disabled={busy} onClick={() => save(p)} className="px-5 py-3 rounded-xl bg-[#6B3FD1] text-white font-bold disabled:opacity-40" data-testid={`button-seo-save-${p.id}`}>حفظ</button>
          </div>
        </details>
      ))}
    </section>
  );
}
