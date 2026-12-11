'use client';

import { useCallback, useEffect, useState } from 'react';

type Role = 'staff' | 'manager';
type Staff = {
  id: number; name: string; email: string; role: Role; active: boolean;
  mustChangePassword: boolean; lastLoginAt: string | null; createdAt: string;
};
type Issued = { name: string; email: string; tempPassword: string; isNew: boolean };

const ROLE_LABEL: Record<Role, string> = { staff: 'موظف', manager: 'مدير' };

const ERR: Record<string, string> = {
  invalid_input: 'تحقّق من الاسم والبريد الإلكتروني.',
  email_exists: 'هذا البريد مستخدم لحساب موظف آخر.',
  not_found: 'الحساب غير موجود. حدّث القائمة.',
  cannot_change_self: 'لا يمكنك إيقاف حسابك أو حذفه أو إلغاء صلاحية المدير عن نفسك.',
  forbidden: 'هذه الصفحة للمدير فقط.',
  service_unavailable: 'الخدمة غير متاحة مؤقتاً. حاول بعد قليل.',
};

async function errorText(res: Response) {
  let code = '';
  try { const j = await res.json(); code = typeof j?.error === 'string' ? j.error : ''; } catch { /* ignore */ }
  return ERR[code] ?? (code ? `تعذّر التنفيذ (${code}).` : 'تعذّر التنفيذ. حاول مرة أخرى.');
}

const fmtDate = (iso: string | null) => iso
  ? new Date(iso).toLocaleString('ar-SA-u-nu-latn', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Riyadh' })
  : 'لم يدخل بعد';

const shareText = (i: Issued) =>
  `دخول لوحة إدارة فناديمي\nالرابط: https://funademy.io/admin\nالبريد: ${i.email}\nكلمة المرور المؤقتة: ${i.tempPassword}\nسيُطلب منك اختيار كلمة مرور جديدة عند أول دخول.`;

export function TeamTab({ myStaffId }: { myStaffId: number | null }) {
  const [list, setList] = useState<Staff[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadErr, setLoadErr] = useState('');
  const [notice, setNotice] = useState('');
  const [issued, setIssued] = useState<Issued | null>(null);
  const [copied, setCopied] = useState(false);
  const [adding, setAdding] = useState(false);
  const [form, setForm] = useState({ name: '', email: '', role: 'staff' as Role });
  const [formErr, setFormErr] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [editing, setEditing] = useState<{ id: number; name: string; email: string } | null>(null);
  const [q, setQ] = useState('');

  const load = useCallback(async () => {
    setLoadErr('');
    try {
      const res = await fetch('/svc/admin/team', { cache: 'no-store', credentials: 'include' });
      if (res.status === 401) { window.location.reload(); return; }
      if (!res.ok) { setLoadErr(await errorText(res)); return; }
      const d = await res.json();
      setList(d.staff ?? []);
    } catch { setLoadErr('تعذّر تحميل الفريق.'); } finally { setLoading(false); }
  }, []);
  useEffect(() => { load(); }, [load]);

  const send = async (method: 'POST' | 'PATCH', body: unknown) => {
    const res = await fetch('/svc/admin/team', {
      method, headers: { 'Content-Type': 'application/json' }, credentials: 'include', body: JSON.stringify(body),
    }).catch(() => null);
    if (res?.status === 401) { window.location.reload(); return null; }
    return res;
  };

  const add = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormErr(''); setNotice(''); setIssued(null);
    if (!form.name.trim()) return setFormErr('الاسم مطلوب.');
    setBusy('add');
    const res = await send('POST', { name: form.name.trim(), email: form.email.trim(), role: form.role });
    setBusy(null);
    if (!res) return setFormErr('تعذّر الاتصال بالخادم.');
    if (!res.ok) return setFormErr(await errorText(res));
    const d = await res.json();
    setIssued({ name: form.name.trim(), email: form.email.trim().toLowerCase(), tempPassword: d.tempPassword, isNew: true });
    setCopied(false);
    setAdding(false);
    setForm({ name: '', email: '', role: 'staff' });
    load();
  };

  const act = async (s: Staff, action: string, extra: Record<string, unknown> = {}, confirmText?: string) => {
    if (confirmText && !window.confirm(confirmText)) return;
    setNotice(''); setLoadErr(''); setIssued(null);
    setBusy(`${action}-${s.id}`);
    const res = await send('PATCH', { id: s.id, action, ...extra });
    setBusy(null);
    if (!res) return setLoadErr('تعذّر الاتصال بالخادم.');
    if (!res.ok) return setLoadErr(await errorText(res));
    const d = await res.json();
    if (action === 'reset_password' && d.tempPassword) {
      setIssued({ name: s.name, email: s.email, tempPassword: d.tempPassword, isNew: false });
      setCopied(false);
    } else {
      setNotice({
        disable: `أُوقف حساب ${s.name} وخرج من كل الأجهزة.`,
        enable: `أُعيد تفعيل حساب ${s.name}.`,
        sign_out: `سُجّل خروج ${s.name} من كل الأجهزة.`,
        set_role: `تغيّر دور ${s.name}.`,
        update: `حُفظت بيانات ${String(extra.name ?? s.name)}.`,
        delete: `حُذف حساب ${s.name} نهائياً.`,
      }[action] ?? 'تم.');
      if (action === 'update') setEditing(null);
    }
    if (s.id === myStaffId && action !== 'set_role') { window.location.reload(); return; }
    load();
  };

  const signOutEveryone = async () => {
    if (!window.confirm('تسجيل خروج كل الموظفين وكل من دخل برمز المالك، من كل الأجهزة؟ ستبقى أنت مسجّلاً على هذا الجهاز.')) return;
    setNotice(''); setLoadErr(''); setIssued(null);
    setBusy('everyone');
    const res = await send('PATCH', { action: 'sign_out_everyone' });
    setBusy(null);
    if (!res) return setLoadErr('تعذّر الاتصال بالخادم.');
    if (!res.ok) return setLoadErr(await errorText(res));
    setNotice('سُجّل خروج الجميع من كل الأجهزة. على كل شخص الدخول من جديد.');
    load();
  };

  const copy = async () => {
    if (!issued) return;
    try { await navigator.clipboard.writeText(shareText(issued)); setCopied(true); } catch { setCopied(false); }
  };

  return (
    <div className="space-y-6" dir="rtl">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="text-3xl font-display font-bold text-[#101A38]">الفريق</h2>
          <p className="text-[#5F6B92] mt-1">لكل موظف بريد وكلمة مرور خاصة به للوحة الإدارة. يمكنك إيقاف أي حساب فوراً.</p>
        </div>
        <button onClick={() => { setAdding(true); setFormErr(''); setNotice(''); setIssued(null); }}
          className="px-5 py-3 rounded-xl bg-[#FFCA17] text-[#101A38] font-bold shadow-sm hover:brightness-95" data-testid="button-add-staff">إضافة موظف</button>
      </div>

      {notice && <div role="status" className="p-4 rounded-xl bg-[#E3F5EC] text-[#178A5B] font-bold border border-[#BFE6D2]" data-testid="text-team-notice">{notice}</div>}
      {loadErr && <div role="alert" className="p-4 rounded-xl bg-[#FBE7E5] text-[#C2362B] font-bold" data-testid="text-team-error">{loadErr}</div>}

      {issued && (
        <div className="bg-[#FFF7DB] border border-[#F5D46B] rounded-2xl p-5 space-y-3" data-testid="panel-team-temp-password">
          <h3 className="text-lg font-display font-bold text-[#101A38]">
            {issued.isNew ? `أُنشئ حساب ${issued.name}` : `كلمة مرور مؤقتة جديدة لـ ${issued.name}`}
          </h3>
          <p className="text-sm text-[#5F6B92]">أرسلها له الآن. <b>تظهر مرة واحدة فقط</b>، وسيختار كلمة مرور خاصة به عند أول دخول.</p>
          <div className="grid sm:grid-cols-2 gap-2 text-sm">
            <div className="bg-white rounded-xl p-3 border border-[#F5D46B]"><span className="text-[#5F6B92] block text-xs">البريد</span><b dir="ltr" className="block">{issued.email}</b></div>
            <div className="bg-white rounded-xl p-3 border border-[#F5D46B]"><span className="text-[#5F6B92] block text-xs">كلمة المرور المؤقتة</span><b dir="ltr" className="block font-mono text-lg tracking-wider" data-testid="text-team-temp-password">{issued.tempPassword}</b></div>
          </div>
          <div className="flex flex-wrap gap-2">
            <a href={`https://wa.me/?text=${encodeURIComponent(shareText(issued))}`} target="_blank" rel="noopener noreferrer"
              className="px-4 py-2 rounded-xl bg-[#25D366] text-white font-bold" data-testid="link-team-whatsapp">إرسال عبر واتساب</a>
            <button type="button" onClick={copy} className="px-4 py-2 rounded-xl border border-[#DFE5F2] bg-white font-bold text-[#1C54CB]" data-testid="button-team-copy">{copied ? 'نُسخت ✓' : 'نسخ الرسالة'}</button>
            <button type="button" onClick={() => setIssued(null)} className="px-4 py-2 rounded-xl border border-[#DFE5F2] bg-white font-bold text-[#5F6B92]" data-testid="button-team-hide">تم، إخفاء</button>
          </div>
        </div>
      )}

      {adding && (
        <form onSubmit={add} className="bg-white rounded-2xl border border-[#DFE5F2] p-6 shadow-sm space-y-4" data-testid="form-staff">
          <h3 className="text-xl font-display font-bold text-[#101A38]">موظف جديد</h3>
          <div className="grid md:grid-cols-3 gap-4">
            <label className="block"><span className="text-sm font-bold text-[#5F6B92]">الاسم</span>
              <input required maxLength={100} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="mt-1 w-full p-3 rounded-xl border border-[#DFE5F2]" data-testid="input-staff-name" /></label>
            <label className="block"><span className="text-sm font-bold text-[#5F6B92]">البريد الإلكتروني</span>
              <input required type="email" dir="ltr" autoComplete="off" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className="mt-1 w-full p-3 rounded-xl border border-[#DFE5F2]" data-testid="input-staff-email" /></label>
            <label className="block"><span className="text-sm font-bold text-[#5F6B92]">الدور</span>
              <select value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value as Role })} className="mt-1 w-full p-3 rounded-xl border border-[#DFE5F2] bg-white" data-testid="select-staff-role">
                <option value="staff">موظف: كل الأقسام ما عدا الفريق</option>
                <option value="manager">مدير: يستطيع إدارة الفريق أيضاً</option>
              </select></label>
          </div>
          <p className="text-xs text-[#5F6B92]">سننشئ كلمة مرور مؤقتة تظهر لك مرة واحدة لترسلها له.</p>
          {formErr && <div role="alert" className="p-3 rounded-xl bg-[#FBE7E5] text-[#C2362B] font-bold" data-testid="text-staff-form-error">{formErr}</div>}
          <div className="flex gap-2">
            <button type="submit" disabled={busy === 'add'} className="px-5 py-3 rounded-xl bg-[#1C54CB] text-white font-bold disabled:opacity-50" data-testid="button-save-staff">{busy === 'add' ? 'جارٍ الإنشاء…' : 'إنشاء الحساب'}</button>
            <button type="button" onClick={() => setAdding(false)} className="px-5 py-3 rounded-xl border border-[#DFE5F2] font-bold text-[#5F6B92]">إلغاء</button>
          </div>
        </form>
      )}

      {list.length > 0 && (
        <input type="search" placeholder="ابحث بالاسم أو البريد" value={q} onChange={(e) => setQ(e.target.value)}
          className="w-full md:w-80 p-3 rounded-xl border border-[#DFE5F2] bg-white" data-testid="input-search-staff" />
      )}

      {loading ? <p className="text-[#5F6B92]">جارٍ التحميل…</p> : list.length === 0 ? (
        <div className="bg-white rounded-2xl border border-dashed border-[#DFE5F2] p-8 text-center text-[#5F6B92]" data-testid="text-team-empty">
          لا يوجد موظفون بعد. أضف أول موظف، أو أنشئ حساب مدير باسمك لتستخدمه يومياً بدلاً من رمز المالك.
        </div>
      ) : (
        <ul className="grid gap-3" data-testid="list-team">
          {list.filter((s) => !q.trim() || `${s.name} ${s.email}`.toLowerCase().includes(q.trim().toLowerCase())).map((s) => {
            const me = s.id === myStaffId;
            const status = !s.active ? 'موقوف' : s.mustChangePassword ? 'بانتظار أول دخول' : 'نشط';
            const statusClass = !s.active ? 'bg-[#FBE7E5] text-[#C2362B]' : s.mustChangePassword ? 'bg-[#FFF7DB] text-[#B76E00]' : 'bg-[#E3F5EC] text-[#178A5B]';
            return (
              <li key={s.id} className={`bg-white rounded-2xl border border-[#DFE5F2] p-4 shadow-sm ${s.active ? '' : 'opacity-75'}`} data-testid={`row-staff-${s.id}`}>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="font-bold text-[#101A38] text-lg">{s.name}{me && <span className="text-sm text-[#5F6B92] font-normal"> (أنت)</span>}</div>
                    <div dir="ltr" className="text-sm text-[#5F6B92] text-right break-all">{s.email}</div>
                    <div className="text-xs text-[#5F6B92] mt-1">آخر دخول: {fmtDate(s.lastLoginAt)}</div>
                  </div>
                  <div className="flex gap-2 flex-wrap">
                    <span className="px-3 py-1 rounded-full text-xs font-bold bg-[#F0F5FF] text-[#1C54CB]">{ROLE_LABEL[s.role]}</span>
                    <span className={`px-3 py-1 rounded-full text-xs font-bold ${statusClass}`} data-testid={`text-staff-status-${s.id}`}>{status}</span>
                  </div>
                </div>
                {editing?.id === s.id && (
                  <form className="grid md:grid-cols-3 gap-3 mt-3 p-3 rounded-xl bg-[#F6F3FF]" data-testid={`form-staff-edit-${s.id}`}
                    onSubmit={(e) => { e.preventDefault(); act(s, 'update', { name: editing.name.trim(), email: editing.email.trim() }); }}>
                    <label className="block"><span className="text-xs font-bold text-[#5F6B92]">الاسم</span>
                      <input required maxLength={100} value={editing.name} onChange={(e) => setEditing({ ...editing, name: e.target.value })} className="mt-1 w-full p-2 rounded-lg border border-[#DFE5F2]" data-testid={`input-staff-edit-name-${s.id}`} /></label>
                    <label className="block"><span className="text-xs font-bold text-[#5F6B92]">البريد (تغييره يُخرجه من كل الأجهزة)</span>
                      <input required type="email" dir="ltr" value={editing.email} onChange={(e) => setEditing({ ...editing, email: e.target.value })} className="mt-1 w-full p-2 rounded-lg border border-[#DFE5F2]" data-testid={`input-staff-edit-email-${s.id}`} /></label>
                    <div className="flex gap-2 items-end">
                      <button type="submit" disabled={!!busy} className="px-4 py-2 rounded-lg bg-[#1C54CB] text-white font-bold disabled:opacity-50" data-testid={`button-staff-edit-save-${s.id}`}>حفظ</button>
                      <button type="button" onClick={() => setEditing(null)} className="px-4 py-2 rounded-lg border border-[#DFE5F2] font-bold text-[#5F6B92]">إلغاء</button>
                    </div>
                  </form>
                )}
                <div className="flex flex-wrap gap-2 mt-3">
                  <button disabled={!!busy} onClick={() => { setEditing({ id: s.id, name: s.name, email: s.email }); setNotice(''); setLoadErr(''); }}
                    className="px-3 py-2 rounded-lg border border-[#DFE5F2] text-sm font-bold text-[#1C54CB] disabled:opacity-50" data-testid={`button-staff-edit-${s.id}`}>تعديل البيانات</button>
                  {!me && (
                    <button disabled={!!busy} onClick={() => act(s, 'reset_password', {}, `إعادة تعيين كلمة مرور ${s.name}؟ سيخرج من كل الأجهزة.`)}
                      className="px-3 py-2 rounded-lg border border-[#DFE5F2] text-sm font-bold text-[#1C54CB] disabled:opacity-50" data-testid={`button-staff-reset-${s.id}`}>كلمة مرور جديدة</button>
                  )}
                  <button disabled={!!busy} onClick={() => act(s, 'sign_out', {}, `تسجيل خروج ${s.name} من كل الأجهزة؟`)}
                    className="px-3 py-2 rounded-lg border border-[#DFE5F2] text-sm font-bold text-[#1C54CB] disabled:opacity-50" data-testid={`button-staff-signout-${s.id}`}>خروج من كل الأجهزة</button>
                  {!me && (
                    <button disabled={!!busy} onClick={() => act(s, 'set_role', { role: s.role === 'manager' ? 'staff' : 'manager' })}
                      className="px-3 py-2 rounded-lg border border-[#DFE5F2] text-sm font-bold text-[#1C54CB] disabled:opacity-50" data-testid={`button-staff-role-${s.id}`}>{s.role === 'manager' ? 'اجعله موظفاً' : 'اجعله مديراً'}</button>
                  )}
                  {!me && (s.active ? (
                    <button disabled={!!busy} onClick={() => act(s, 'disable', {}, `إيقاف حساب ${s.name}؟ سيخرج فوراً ولن يستطيع الدخول.`)}
                      className="px-3 py-2 rounded-lg border border-[#F0B9B2] text-sm font-bold text-[#C2362B] disabled:opacity-50" data-testid={`button-staff-disable-${s.id}`}>إيقاف الحساب</button>
                  ) : (
                    <button disabled={!!busy} onClick={() => act(s, 'enable')}
                      className="px-3 py-2 rounded-lg border border-[#BFE6D2] text-sm font-bold text-[#178A5B] disabled:opacity-50" data-testid={`button-staff-enable-${s.id}`}>إعادة التفعيل</button>
                  ))}
                  {!me && (
                    <button disabled={!!busy} onClick={() => act(s, 'delete', {}, `حذف حساب ${s.name} نهائياً؟ لا يمكن التراجع. (الإيقاف يكفي إن أردت الاحتفاظ بالحساب.)`)}
                      className="px-3 py-2 rounded-lg bg-[#C2362B] text-sm font-bold text-white disabled:opacity-50" data-testid={`button-staff-delete-${s.id}`}>حذف</button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}

      <div className="bg-white rounded-2xl border border-[#F0B9B2] p-5 space-y-2" data-testid="panel-team-emergency">
        <h3 className="font-display font-bold text-[#C2362B]">طوارئ</h3>
        <p className="text-sm text-[#5F6B92]">إذا فُقد هاتف أو شككت أن أحداً يعرف كلمة مرور: سجّل خروج الجميع من كل الأجهزة، بمن فيهم من دخل برمز المالك. ستبقى أنت مسجّلاً.</p>
        <button disabled={busy === 'everyone'} onClick={signOutEveryone} className="px-4 py-2 rounded-xl bg-[#C2362B] text-white font-bold disabled:opacity-50" data-testid="button-team-signout-everyone">تسجيل خروج الجميع</button>
        <p className="text-xs text-[#5F6B92]">رمز المالك نفسه يُغيَّر من إعدادات Replit: <bdi dir="ltr">Secrets → ADMIN_PASSWORD</bdi></p>
      </div>
    </div>
  );
}
