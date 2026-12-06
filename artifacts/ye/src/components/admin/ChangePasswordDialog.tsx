'use client';

import { useEffect, useRef, useState } from 'react';

const MIN = 10;

const ERR: Record<string, string> = {
  wrong_password: 'كلمة المرور الحالية غير صحيحة.',
  password_length: `كلمة المرور الجديدة يجب أن تكون ${MIN} أحرف على الأقل.`,
  password_same: 'اختر كلمة مرور مختلفة عن الحالية.',
  too_many_attempts: 'محاولات كثيرة. انتظر ١٥ دقيقة.',
  service_unavailable: 'الخدمة غير متاحة مؤقتاً.',
};

/** Staff change their own admin password. Other devices are signed out. */
export function ChangePasswordDialog({ onClose }: { onClose: () => void }) {
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [err, setErr] = useState('');
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);
  const first = useRef<HTMLInputElement>(null);

  useEffect(() => {
    first.current?.focus();
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [onClose]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr('');
    if (next.length < MIN) return setErr(ERR.password_length);
    if (next !== confirm) return setErr('كلمتا المرور الجديدتان غير متطابقتين.');
    setBusy(true);
    const res = await fetch('/svc/admin/me', {
      method: 'PATCH', headers: { 'Content-Type': 'application/json' }, credentials: 'include',
      body: JSON.stringify({ currentPassword: current, newPassword: next }),
    }).catch(() => null);
    setBusy(false);
    if (!res) return setErr('تعذّر الاتصال بالخادم.');
    if (!res.ok) {
      let code = '';
      try { code = (await res.json())?.error ?? ''; } catch { /* ignore */ }
      if (code === 'unauthorized') { window.location.reload(); return; }
      return setErr(ERR[code] ?? 'تعذّر الحفظ. حاول مرة أخرى.');
    }
    setDone(true);
  };

  const field = 'mt-1 w-full p-3 rounded-xl border border-[#DFE5F2] text-left font-mono';
  return (
    <div className="fixed inset-0 z-50 bg-[#101A38]/50 flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-labelledby="pw-title" dir="rtl" data-testid="dialog-change-password">
      <div className="bg-white rounded-2xl p-6 w-full max-w-sm shadow-xl space-y-4">
        <h2 id="pw-title" className="text-xl font-display font-bold text-[#101A38]">تغيير كلمة المرور</h2>
        {done ? (
          <>
            <p className="p-3 rounded-xl bg-[#E3F5EC] text-[#178A5B] font-bold" role="status">تم تغيير كلمة المرور، وخرجت من أجهزتك الأخرى.</p>
            <button type="button" onClick={onClose} className="w-full px-5 py-3 rounded-xl bg-[#1C54CB] text-white font-bold">تم</button>
          </>
        ) : (
          <form onSubmit={submit} className="space-y-3">
            <label className="block"><span className="text-sm font-bold text-[#5F6B92]">كلمة المرور الحالية</span>
              <input ref={first} type="password" dir="ltr" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} className={field} data-testid="input-pw-current" /></label>
            <label className="block"><span className="text-sm font-bold text-[#5F6B92]">كلمة المرور الجديدة ({MIN} أحرف على الأقل)</span>
              <input type="password" dir="ltr" autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} className={field} data-testid="input-pw-new" /></label>
            <label className="block"><span className="text-sm font-bold text-[#5F6B92]">أعد كتابة الجديدة</span>
              <input type="password" dir="ltr" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} className={field} data-testid="input-pw-confirm" /></label>
            {err && <p role="alert" className="p-3 rounded-xl bg-[#FBE7E5] text-[#C2362B] font-bold text-sm" data-testid="text-pw-error">{err}</p>}
            <div className="flex gap-2">
              <button type="submit" disabled={busy || !current || !next || !confirm} className="flex-1 px-5 py-3 rounded-xl bg-[#1C54CB] text-white font-bold disabled:opacity-50" data-testid="button-pw-save">{busy ? 'جارٍ الحفظ…' : 'حفظ'}</button>
              <button type="button" onClick={onClose} className="px-5 py-3 rounded-xl border border-[#DFE5F2] font-bold text-[#5F6B92]">إلغاء</button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
