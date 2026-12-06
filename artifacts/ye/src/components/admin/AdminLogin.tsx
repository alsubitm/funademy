'use client';

import { useState } from 'react';
import { KiteMark, Wordmark } from '@/components/brand/FunAdemyMark';

const MIN = 10;

const ERRORS: Record<string, string> = {
  wrong_password: 'البريد أو كلمة المرور غير صحيحة',
  too_many_attempts: 'محاولات كثيرة. انتظر ١٥ دقيقة ثم حاول مجدداً',
  password_length: `كلمة المرور الجديدة يجب أن تكون ${MIN} أحرف على الأقل`,
  password_same: 'اختر كلمة مرور مختلفة عن المؤقتة',
  mismatch: 'كلمتا المرور غير متطابقتين',
  service_unavailable: 'الخدمة غير متاحة مؤقتاً. حاول بعد قليل',
  network: 'تعذّر الاتصال. تحقّق من الإنترنت وحاول مجدداً',
};

const input =
  'w-full px-5 py-4 bg-white/5 border border-white/10 rounded-2xl focus:outline-none focus:border-[#FFCA17] focus:bg-white/10 text-white transition-all placeholder:text-white/30';

export function AdminLogin() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [mustChange, setMustChange] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (mustChange) {
      if (newPassword.length < MIN) return setError(ERRORS.password_length);
      if (newPassword !== confirm) return setError(ERRORS.mismatch);
    }
    setLoading(true);
    try {
      const res = await fetch('/svc/admin/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email.trim(), password, ...(mustChange ? { newPassword } : {}) }),
      });
      if (res.ok) {
        window.location.reload();
        return;
      }
      let code = '';
      try { code = (await res.json())?.error ?? ''; } catch { /* ignore */ }
      if (code === 'must_change_password') {
        setMustChange(true);
      } else {
        setError(ERRORS[code] ?? ERRORS.wrong_password);
      }
    } catch {
      setError(ERRORS.network);
    }
    setLoading(false);
  };

  return (
    <div className="min-h-[100dvh] flex items-center justify-center relative overflow-hidden bg-[#051036]" dir="rtl">
      {/* Blueprint background layer */}
      <div className="absolute inset-0 bpgrid opacity-30 pointer-events-none"></div>
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_50%_0%,rgba(34,218,255,0.1),transparent_70%)] pointer-events-none"></div>

      <div className="relative z-10 w-full max-w-sm px-6">
        <div className="bg-[#101A38]/80 backdrop-blur-xl border border-white/10 p-8 rounded-[32px] shadow-2xl relative overflow-hidden">
          {/* Top glow */}
          <div className="absolute top-0 left-0 right-0 h-1 bg-gradient-to-r from-transparent via-[#22DAFF] to-transparent opacity-50"></div>

          <div className="text-center mb-8 flex flex-col items-center">
            <div className="w-20 h-20 bg-gradient-to-br from-[#1C54CB] to-[#11388E] rounded-2xl mb-6 shadow-[0_12px_24px_rgba(28,84,203,0.3)] flex items-center justify-center relative border border-white/10">
              <KiteMark size={50} dark full={false} className="relative z-10" />
            </div>
            <Wordmark lang="ar" className="text-3xl mb-2" style={{ color: '#fff', '--wm-fun': '#FFCA17', '--wm-ademy': '#fff' } as React.CSSProperties} />
            <p className="text-[#9FC0FF] text-sm font-bold mt-1">لوحة الإدارة</p>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            {!mustChange ? (
              <>
                <label className="block">
                  <span className="block text-[#9FC0FF] text-xs font-bold mb-1">البريد الإلكتروني</span>
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    autoComplete="username"
                    inputMode="email"
                    className={`${input} text-left`}
                    dir="ltr"
                    autoFocus
                    data-testid="input-admin-email"
                  />
                </label>
                <label className="block">
                  <span className="block text-[#9FC0FF] text-xs font-bold mb-1">كلمة المرور</span>
                  <input
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    autoComplete="current-password"
                    className={`${input} text-left font-mono`}
                    dir="ltr"
                    data-testid="input-admin-password"
                  />
                </label>
                <p className="text-white/40 text-xs text-center">المالك: اترك البريد فارغاً واكتب رمز المالك.</p>
              </>
            ) : (
              <>
                <div className="text-white text-sm bg-white/5 border border-white/10 rounded-2xl p-4" data-testid="text-admin-must-change">
                  أهلاً بك! هذه كلمة مرور مؤقتة. اختر كلمة مرور خاصة بك ({MIN} أحرف على الأقل). لا تشاركها مع أحد.
                </div>
                <label className="block">
                  <span className="block text-[#9FC0FF] text-xs font-bold mb-1">كلمة المرور الجديدة</span>
                  <input type="password" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} autoComplete="new-password"
                    className={`${input} text-left font-mono`} dir="ltr" autoFocus minLength={MIN} data-testid="input-admin-new-password" />
                </label>
                <label className="block">
                  <span className="block text-[#9FC0FF] text-xs font-bold mb-1">أعد كتابتها</span>
                  <input type="password" value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="new-password"
                    className={`${input} text-left font-mono`} dir="ltr" minLength={MIN} data-testid="input-admin-confirm-password" />
                </label>
              </>
            )}

            {error && (
              <div role="alert" className="text-[#FFCA17] text-sm font-bold text-center bg-[#FFCA17]/10 py-2 rounded-lg border border-[#FFCA17]/20" data-testid="text-admin-login-error">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={loading || !password || (mustChange && (!newPassword || !confirm))}
              className="w-full bg-[#FFCA17] text-[#101A38] font-display font-bold text-lg py-4 rounded-2xl shadow-[0_6px_0_#D69F00] hover:translate-y-[-2px] hover:shadow-[0_8px_0_#D69F00] active:translate-y-[4px] active:shadow-[0_2px_0_#D69F00] transition-all disabled:opacity-50 disabled:hover:translate-y-0 disabled:hover:shadow-[0_6px_0_#D69F00] flex justify-center items-center gap-2"
              data-testid="button-admin-login"
            >
              {loading ? (
                <div className="w-5 h-5 border-2 border-[#101A38]/30 border-t-[#101A38] rounded-full animate-spin"></div>
              ) : mustChange ? 'حفظ والدخول' : 'دخول'}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
