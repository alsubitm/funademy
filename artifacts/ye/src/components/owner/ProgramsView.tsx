'use client';

import { useCallback, useEffect, useState } from 'react';

type Program = {
  id: number; slug: string; kitCode: string; ageMin: number; ageMax: number;
  nameAr: string; nameEn: string; taglineAr: string; taglineEn: string; descAr: string; descEn: string;
  buildsAr: string[]; buildsEn: string[]; termsAr: string[]; termsEn: string[];
};
type Form = Omit<Program, 'buildsAr' | 'buildsEn' | 'termsAr' | 'termsEn'> & { buildsAr: string; buildsEn: string; termsAr: string; termsEn: string };

const toForm = (p: Program): Form => ({ ...p, buildsAr: p.buildsAr.join('\n'), buildsEn: p.buildsEn.join('\n'), termsAr: p.termsAr.join('\n'), termsEn: p.termsEn.join('\n') });
const lines = (s: string) => s.split('\n').map((x) => x.trim()).filter(Boolean);

const ERR: Record<string, string> = {
  invalid_ages: 'العمر الأدنى يجب أن يكون أقل من أو يساوي العمر الأعلى.',
};

/** Programme pages: names, short line, description, what kids build, term lines and ages (AR/EN). */
export function ProgramsView() {
  const [list, setList] = useState<Program[] | null>(null);
  const [form, setForm] = useState<Form | null>(null);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const res = await fetch('/svc/owner/programs', { cache: 'no-store', credentials: 'include' }).catch(() => null);
    if (res?.status === 401) { window.location.reload(); return; }
    setList(res?.ok ? (await res.json()).programs : []);
  }, []);
  useEffect(() => { load(); }, [load]);

  const save = async () => {
    if (!form) return;
    setBusy(true); setNotice(''); setError('');
    const body = {
      id: form.id, nameAr: form.nameAr, nameEn: form.nameEn, taglineAr: form.taglineAr, taglineEn: form.taglineEn,
      descAr: form.descAr, descEn: form.descEn, ageMin: Number(form.ageMin), ageMax: Number(form.ageMax),
      buildsAr: lines(form.buildsAr), buildsEn: lines(form.buildsEn), termsAr: lines(form.termsAr), termsEn: lines(form.termsEn),
    };
    const res = await fetch('/svc/owner/programs', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, credentials: 'include', body: JSON.stringify(body) }).catch(() => null);
    setBusy(false);
    if (res?.status === 401) { window.location.reload(); return; }
    const j = await res?.json().catch(() => null);
    if (!res?.ok) { setError(ERR[j?.error] ?? 'تعذّر الحفظ. تحقّق من النصوص (لا تترك الاسم فارغاً، ولا تستخدم < >).'); return; }
    setNotice(j.changed ? 'تم الحفظ. تظهر التغييرات في صفحة البرنامج خلال دقائق.' : 'لا يوجد تغيير.');
    setForm(null);
    await load();
  };

  const pair = (ar: keyof Form, en: keyof Form, label: string, opts: { rows?: number; hint?: string } = {}) => form && (
    <div className="grid md:grid-cols-2 gap-3">
      {([ar, en] as const).map((k, i) => (
        <label key={String(k)} className="block">
          <span className="text-sm font-bold text-[#5F6B92]">{label} ({i === 0 ? 'عربي' : 'English'})</span>
          {opts.rows
            ? <textarea rows={opts.rows} dir={i === 0 ? 'rtl' : 'ltr'} value={String(form[k])} onChange={(e) => setForm({ ...form, [k]: e.target.value })} className="mt-1 w-full p-3 rounded-xl border border-[#E4DCFA]" data-testid={`input-program-${String(k)}`} />
            : <input dir={i === 0 ? 'rtl' : 'ltr'} value={String(form[k])} onChange={(e) => setForm({ ...form, [k]: e.target.value })} className="mt-1 w-full p-3 rounded-xl border border-[#E4DCFA]" data-testid={`input-program-${String(k)}`} />}
        </label>
      ))}
      {opts.hint && <p className="text-xs text-[#5F6B92] md:col-span-2 -mt-2">{opts.hint}</p>}
    </div>
  );

  if (list === null) return <p className="text-[#5F6B92]">جارٍ التحميل…</p>;
  return (
    <div className="space-y-4">
      <div className="bg-white rounded-2xl border border-[#E4DCFA] p-4">
        <h2 className="font-display font-bold text-lg text-[#101A38]">صفحات البرامج</h2>
        <p className="text-sm text-[#5F6B92]">عدّل اسم البرنامج ووصفه وما يبنيه الأطفال والأعمار. رابط الصفحة ورمز الطقم ثابتان. الأسعار والمواعيد لكل مجموعة في لوحة الإدارة (الدفعات).</p>
      </div>
      {notice && <div role="status" className="p-4 rounded-xl bg-[#E3F5EC] text-[#178A5B] font-bold" data-testid="text-programs-notice">{notice}</div>}
      {error && <div role="alert" className="p-4 rounded-xl bg-[#FBE7E5] text-[#C2362B] font-bold">{error}</div>}

      {form ? (
        <form className="bg-white rounded-2xl border border-[#E4DCFA] p-5 space-y-4" data-testid="form-program"
          onSubmit={(e) => { e.preventDefault(); save(); }}>
          <div className="flex flex-wrap justify-between gap-2">
            <h3 className="font-display font-bold text-[#101A38]">{form.nameAr}</h3>
            <a href={`/programs/${form.slug}`} target="_blank" rel="noopener" className="text-sm font-bold text-[#6B3FD1]">فتح الصفحة ↗</a>
          </div>
          {pair('nameAr', 'nameEn', 'الاسم', { hint: 'قرارك السابق: نستخدم أسماء e² الإنجليزية في الصفحات العربية أيضاً.' })}
          {pair('taglineAr', 'taglineEn', 'السطر التعريفي')}
          {pair('descAr', 'descEn', 'الوصف', { rows: 6 })}
          {pair('buildsAr', 'buildsEn', 'ماذا يبني الأطفال', { rows: 5, hint: 'كل سطر = نقطة واحدة.' })}
          {pair('termsAr', 'termsEn', 'تفاصيل الفصل', { rows: 4, hint: 'كل سطر = نقطة واحدة.' })}
          <div className="grid grid-cols-2 gap-3 max-w-xs">
            <label className="block"><span className="text-sm font-bold text-[#5F6B92]">من عمر</span>
              <input type="number" min={3} max={19} value={form.ageMin} onChange={(e) => setForm({ ...form, ageMin: Number(e.target.value) })} className="mt-1 w-full p-3 rounded-xl border border-[#E4DCFA]" data-testid="input-program-ageMin" /></label>
            <label className="block"><span className="text-sm font-bold text-[#5F6B92]">إلى عمر</span>
              <input type="number" min={3} max={19} value={form.ageMax} onChange={(e) => setForm({ ...form, ageMax: Number(e.target.value) })} className="mt-1 w-full p-3 rounded-xl border border-[#E4DCFA]" data-testid="input-program-ageMax" /></label>
          </div>
          <div className="flex gap-2">
            <button type="submit" disabled={busy} className="px-5 py-3 rounded-xl bg-[#6B3FD1] text-white font-bold disabled:opacity-50" data-testid="button-save-program">{busy ? 'جارٍ الحفظ…' : 'حفظ'}</button>
            <button type="button" onClick={() => setForm(null)} className="px-5 py-3 rounded-xl border border-[#E4DCFA] font-bold text-[#5F6B92]">رجوع</button>
          </div>
        </form>
      ) : (
        <ul className="grid gap-3 md:grid-cols-2" data-testid="list-programs">
          {list.map((p) => (
            <li key={p.id}>
              <button onClick={() => { setForm(toForm(p)); setNotice(''); setError(''); }} className="w-full text-start bg-white rounded-2xl border border-[#E4DCFA] p-4 hover:border-[#6B3FD1]" data-testid={`button-edit-program-${p.slug}`}>
                <b className="text-[#101A38] block">{p.nameAr}</b>
                <span className="text-sm text-[#5F6B92]">{p.taglineAr}</span>
                <span className="block text-xs text-[#5F6B92] mt-1">الأعمار {p.ageMin}–{p.ageMax} · {p.kitCode}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
