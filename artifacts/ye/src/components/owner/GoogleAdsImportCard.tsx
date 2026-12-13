'use client';

import { useCallback, useEffect, useState } from 'react';

type Summary = {
  mode: 'all' | 'consented';
  modeLabel: string;
  rows: number;
  windowDays: number;
  conversionName: string;
  feed: { enabled: boolean; path: string };
};

const SETTING = 'googleAdsImport.consentedOnly';
const OPTIONS = [
  { mode: 'all', consentedOnly: false, label: 'كل الحجوزات التي تحمل معرّف نقرة جوجل' },
  { mode: 'consented', consentedOnly: true, label: 'فقط الحجوزات التي وافق زائرها على إشعار ملفات الارتباط' },
] as const;

/**
 * Owner dashboard: download the Google Ads trial-booking import file, see and
 * change which bookings it includes, and see whether the scheduled feed is on.
 */
export function GoogleAdsImportCard() {
  const [s, setS] = useState<Summary | null>(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setErr('');
    const res = await fetch('/svc/owner/google-ads-import', { cache: 'no-store', credentials: 'include' }).catch(() => null);
    if (res?.status === 401) { window.location.reload(); return; }
    if (!res?.ok) { setErr('تعذّر تحميل حالة ملف الاستيراد.'); return; }
    setS(await res.json());
  }, []);
  useEffect(() => { void load(); }, [load]);

  const choose = async (consentedOnly: boolean) => {
    setBusy(true); setErr('');
    const res = await fetch('/svc/owner/settings', {
      method: 'PATCH', headers: { 'Content-Type': 'application/json' }, credentials: 'include',
      body: JSON.stringify({ changes: { [SETTING]: consentedOnly } }),
    }).catch(() => null);
    setBusy(false);
    if (res?.status === 401) { window.location.reload(); return; }
    if (!res?.ok) { setErr('تعذّر حفظ الاختيار. حاول مرة أخرى.'); return; }
    await load();
  };

  const feedUrl = s && typeof window !== 'undefined' ? `${window.location.origin}${s.feed.path}` : '';

  return (
    <section aria-labelledby="sec-gads-import" className="bg-white rounded-2xl border border-[#E4DCFA] p-4 space-y-3" data-testid="card-google-ads-import">
      <h2 id="sec-gads-import" className="font-display font-bold text-[#101A38]">ملف استيراد حجوزات التجربة إلى إعلانات جوجل</h2>
      <p className="text-xs text-[#5F6B92]">
        يُبلغ جوجل بكل حجز تجربة مؤكد جاء من نقرة على إعلان جوجل خلال آخر {s?.windowDays ?? 90} يوماً، باسم التحويل
        {' '}<bdi dir="ltr" className="font-bold">{s?.conversionName ?? 'Trial booked (site import)'}</bdi>.
        {' '}الملف لا يحتوي أي بيانات شخصية: معرّف النقرة ووقت الحجز فقط. الحجوزات الملغاة أو التجريبية أو حجوزات الموظفين تُستبعد من تبويب «الحجوزات».
      </p>
      {err && <p role="alert" className="text-sm font-bold text-[#C2362B]">{err}</p>}
      {!s && !err && <p className="text-sm text-[#5F6B92]">جارٍ التحميل…</p>}
      {s && (
        <>
          <fieldset className="space-y-2" disabled={busy}>
            <legend className="text-sm font-bold text-[#101A38] mb-1">الحجوزات التي يشملها الملف</legend>
            {OPTIONS.map((o) => (
              <label key={o.mode} className="flex items-start gap-2 text-sm text-[#101A38]">
                <input type="radio" name="gads-import-mode" checked={s.mode === o.mode} onChange={() => void choose(o.consentedOnly)}
                  className="mt-1" data-testid={`radio-gads-import-${o.mode}`} />
                <span>{o.label}{o.mode === 'all' ? ' (الافتراضي)' : ''}</span>
              </label>
            ))}
          </fieldset>
          <div className="flex flex-wrap items-center gap-3">
            <a href="/svc/owner/google-ads-import?format=csv" download
              className="bg-[#6B3FD1] text-white px-4 py-2 rounded-xl text-sm font-bold" data-testid="button-gads-import-download">
              تنزيل ملف الاستيراد (CSV)
            </a>
            <span className="text-sm text-[#5F6B92]" data-testid="text-gads-import-current">
              الاختيار الحالي: <b className="text-[#101A38]">{s.modeLabel}</b> · {s.rows} حجز في الملف
            </span>
          </div>
          <p className="text-xs text-[#5F6B92]" data-testid="text-gads-import-feed">
            {s.feed.enabled
              ? <>الرابط التلقائي لجوجل (محمي بكلمة مرور): <bdi dir="ltr" className="font-bold break-all">{feedUrl}</bdi></>
              : 'الرابط التلقائي لجوجل موقوف: يعمل بعد إضافة اسم المستخدم وكلمة المرور في أسرار الموقع.'}
          </p>
        </>
      )}
    </section>
  );
}
