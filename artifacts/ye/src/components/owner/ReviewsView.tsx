'use client';

import { useCallback, useEffect, useState } from 'react';

type Review = {
  id: number; nameAr: string; name: string; area: string; programAr: string; programEn: string;
  quoteAr: string; quoteEn: string; stars: number; published: boolean; position: number;
};
const EMPTY: Omit<Review, 'id'> = { nameAr: '', name: '', area: '', programAr: '', programEn: '', quoteAr: '', quoteEn: '', stars: 5, published: false, position: 0 };

/** Parents' reviews: add, edit, publish/hide, delete. The home section itself is switched on in «إعدادات الموقع». */
export function ReviewsView() {
  const [rows, setRows] = useState<Review[] | null>(null);
  const [form, setForm] = useState<(Omit<Review, 'id'> & { id?: number }) | null>(null);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    const res = await fetch('/svc/owner/reviews', { cache: 'no-store', credentials: 'include' }).catch(() => null);
    if (res?.status === 401) { window.location.reload(); return; }
    setRows(res?.ok ? (await res.json()).reviews : []);
  }, []);
  useEffect(() => { load(); }, [load]);

  const send = async (method: 'POST' | 'PATCH' | 'DELETE', body: unknown, ok: string) => {
    setNotice(''); setError('');
    const res = await fetch('/svc/owner/reviews', { method, headers: { 'Content-Type': 'application/json' }, credentials: 'include', body: JSON.stringify(body) }).catch(() => null);
    if (res?.status === 401) { window.location.reload(); return false; }
    if (!res?.ok) { setError('تعذّر الحفظ. تحقّق من الحقول (الاسم والرأي بالعربي مطلوبان).'); return false; }
    setNotice(ok); await load(); return true;
  };

  const f = (k: keyof typeof EMPTY, label: string, opts: { area?: boolean; ltr?: boolean } = {}) => form && (
    <label className="block">
      <span className="text-sm font-bold text-[#5F6B92]">{label}</span>
      {opts.area
        ? <textarea rows={3} dir={opts.ltr ? 'ltr' : 'rtl'} value={String(form[k])} onChange={(e) => setForm({ ...form, [k]: e.target.value })} className="mt-1 w-full p-3 rounded-xl border border-[#E4DCFA]" data-testid={`input-review-${k}`} />
        : <input dir={opts.ltr ? 'ltr' : 'rtl'} value={String(form[k])} onChange={(e) => setForm({ ...form, [k]: e.target.value })} className="mt-1 w-full p-3 rounded-xl border border-[#E4DCFA]" data-testid={`input-review-${k}`} />}
    </label>
  );

  return (
    <div className="space-y-4">
      <div className="bg-[#FFF7DB] border border-[#F5D46B] rounded-2xl p-4 text-sm text-[#101A38]">
        <b>مهم:</b> انشر فقط كلمات أهالٍ حقيقيين وبموافقتهم، ولا تنشر آراء تجريبية.
        قسم الآراء في الصفحة الرئيسية يظهر فقط بعد تفعيل «إظهار آراء الأهالي» في تبويب الإعدادات.
      </div>
      {notice && <div role="status" className="p-4 rounded-xl bg-[#E3F5EC] text-[#178A5B] font-bold" data-testid="text-reviews-notice">{notice}</div>}
      {error && <div role="alert" className="p-4 rounded-xl bg-[#FBE7E5] text-[#C2362B] font-bold">{error}</div>}
      <button onClick={() => setForm({ ...EMPTY })} className="px-5 py-3 rounded-xl bg-[#FFCA17] text-[#101A38] font-bold" data-testid="button-add-review">إضافة رأي</button>

      {form && (
        <form className="bg-white rounded-2xl border border-[#E4DCFA] p-5 space-y-3" data-testid="form-review"
          onSubmit={async (e) => {
            e.preventDefault();
            const { id, ...data } = form;
            if (await send(id ? 'PATCH' : 'POST', id ? { id, ...data } : data, id ? 'حُفظ الرأي.' : 'أُضيف الرأي.')) setForm(null);
          }}>
          <div className="grid md:grid-cols-2 gap-3">
            {f('nameAr', 'الاسم (عربي) — مثل: أم خالد')}
            {f('name', 'Name (English)', { ltr: true })}
            {f('programAr', 'البرنامج (عربي)')}
            {f('programEn', 'Programme (English)', { ltr: true })}
            {f('area', 'المدينة')}
            <label className="block"><span className="text-sm font-bold text-[#5F6B92]">التقييم</span>
              <select value={form.stars} onChange={(e) => setForm({ ...form, stars: Number(e.target.value) })} className="mt-1 w-full p-3 rounded-xl border border-[#E4DCFA] bg-white" data-testid="select-review-stars">
                {[5, 4, 3, 2, 1].map((n) => <option key={n} value={n}>{'★'.repeat(n)}</option>)}
              </select></label>
          </div>
          {f('quoteAr', 'الرأي (عربي)', { area: true })}
          {f('quoteEn', 'Review (English, optional)', { area: true, ltr: true })}
          <label className="flex items-center gap-2 font-bold text-[#101A38]">
            <input type="checkbox" checked={form.published} onChange={(e) => setForm({ ...form, published: e.target.checked })} className="w-5 h-5 accent-[#6B3FD1]" data-testid="input-review-published" />
            منشور (يظهر في الصفحة الرئيسية)
          </label>
          <div className="flex gap-2">
            <button type="submit" className="px-5 py-3 rounded-xl bg-[#6B3FD1] text-white font-bold" data-testid="button-save-review">حفظ</button>
            <button type="button" onClick={() => setForm(null)} className="px-5 py-3 rounded-xl border border-[#E4DCFA] font-bold text-[#5F6B92]">إلغاء</button>
          </div>
        </form>
      )}

      {rows === null ? <p className="text-[#5F6B92]">جارٍ التحميل…</p> : rows.length === 0 ? <p className="text-[#5F6B92]">لا توجد آراء بعد.</p> : (
        <ul className="space-y-3" data-testid="list-reviews">
          {rows.map((r) => (
            <li key={r.id} className="bg-white rounded-2xl border border-[#E4DCFA] p-4" data-testid={`row-review-${r.id}`}>
              <div className="flex flex-wrap justify-between gap-2">
                <b className="text-[#101A38]">{r.nameAr}{r.area ? ` · ${r.area}` : ''}</b>
                <span className={`px-3 py-1 rounded-full text-xs font-bold ${r.published ? 'bg-[#E3F5EC] text-[#178A5B]' : 'bg-[#F0F0F5] text-[#5F6B92]'}`}>{r.published ? 'منشور' : 'مخفي'}</span>
              </div>
              <p className="text-sm text-[#101A38] mt-2">«{r.quoteAr}»</p>
              <div className="flex flex-wrap gap-2 mt-3">
                <button onClick={() => setForm({ ...r })} className="px-3 py-2 rounded-lg border border-[#E4DCFA] text-sm font-bold text-[#6B3FD1]" data-testid={`button-edit-review-${r.id}`}>تعديل</button>
                <button onClick={() => send('PATCH', { id: r.id, published: !r.published }, r.published ? 'أُخفي الرأي.' : 'نُشر الرأي.')}
                  className="px-3 py-2 rounded-lg border border-[#E4DCFA] text-sm font-bold text-[#6B3FD1]" data-testid={`button-toggle-review-${r.id}`}>{r.published ? 'إخفاء' : 'نشر'}</button>
                <button onClick={() => window.confirm(`حذف رأي ${r.nameAr} نهائياً؟`) && send('DELETE', { id: r.id }, 'حُذف الرأي.')}
                  className="px-3 py-2 rounded-lg border border-[#F0B9B2] text-sm font-bold text-[#C2362B]" data-testid={`button-delete-review-${r.id}`}>حذف</button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
