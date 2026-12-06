'use client';

import { useState } from 'react';
import { KiteMark, Wordmark } from '@/components/brand/FunAdemyMark';

const ERRORS: Record<string, string> = {
  wrong_password: 'رمز المالك غير صحيح',
  too_many_attempts: 'محاولات كثيرة. انتظر ١٥ دقيقة ثم حاول مجدداً',
};

export function OwnerLogin() {
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError('');
    try {
      const res = await fetch('/svc/owner/login', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password }),
      });
      if (res.ok) { window.location.reload(); return; }
      const code = (await res.json().catch(() => null))?.error ?? '';
      setError(ERRORS[code] ?? 'تعذّر الدخول. حاول مرة أخرى');
    } catch {
      setError('تعذّر الاتصال. تحقّق من الإنترنت');
    }
    setLoading(false);
  };

  return (
    <div className="min-h-[100dvh] flex items-center justify-center bg-[#101A38] px-6" dir="rtl">
      <div className="w-full max-w-sm bg-[#16224A] border border-white/10 rounded-[28px] p-8 shadow-2xl">
        <div className="flex flex-col items-center text-center mb-8">
          <div className="w-16 h-16 rounded-2xl bg-[#6B3FD1] flex items-center justify-center mb-4">
            <KiteMark size={40} dark full={false} />
          </div>
          <Wordmark lang="ar" className="text-2xl" style={{ color: '#fff', '--wm-fun': '#FFCA17', '--wm-ademy': '#fff' } as React.CSSProperties} />
          <p className="text-[#C9B8FF] font-bold mt-2">لوحة المالك</p>
          <p className="text-white/50 text-xs mt-1">للمالك فقط. الموظفون يستخدمون لوحة الإدارة.</p>
        </div>
        <form onSubmit={submit} className="space-y-4">
          <label className="block">
            <span className="block text-[#C9B8FF] text-xs font-bold mb-1">رمز المالك</span>
            <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" dir="ltr" autoFocus
              className="w-full px-5 py-4 rounded-2xl bg-white/5 border border-white/15 text-white font-mono focus:outline-none focus:border-[#FFCA17]" data-testid="input-owner-password" />
          </label>
          {error && <div role="alert" className="text-[#FFCA17] text-sm font-bold text-center bg-[#FFCA17]/10 py-2 rounded-lg" data-testid="text-owner-login-error">{error}</div>}
          <button type="submit" disabled={loading || !password} data-testid="button-owner-login"
            className="w-full py-4 rounded-2xl bg-[#FFCA17] text-[#101A38] font-bold text-lg disabled:opacity-50">
            {loading ? '…' : 'دخول'}
          </button>
        </form>
      </div>
    </div>
  );
}
