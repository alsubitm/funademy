'use client';

import { useCallback, useEffect, useState } from 'react';
import { setAdminParams, useAdminSearch } from './useAdminQuery';
import { WhatsAppButton } from './WhatsAppButton';
import { RENEWAL_PHASE } from './RenewalsTab';
import { addOneMonth, renewalPeriodStart } from '@/lib/billing';
import { kitStatusLabel } from '@/lib/kit-labels';

const fmtDate = (d: string | Date | null | undefined) =>
  d ? new Date(d).toLocaleDateString('en-GB', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'Asia/Riyadh' }) : '—';

type SearchHit = { id: number; parentName: string; phone: string; children: string[]; activeEnrollments: number; pausedEnrollments: number };

type Enrollment = {
  id: number;
  status: 'pending' | 'active' | 'paused' | 'cancelled';
  phase: 'paid' | 'due_soon' | 'grace' | 'paused' | 'none' | null;
  groupLabel: string;
  groupTitle: string;
  startDate: string;
  endDate: string;
  paidThrough: string | null;
  graceEndsAt: string | null;
  seatReleaseAt: string | null;
  seatReleased: boolean;
  monthlyPriceSar: number;
  discountPct: number;
  amountSar: number;
  renewable: boolean;
  onlinePaymentPending: boolean;
  kit: { status: string; trackingNumber: string | null } | null;
  moveTargets: { id: number; label: string; seatsLeft: number }[];
  whatsappUrl: string | null;
};

type Profile = {
  family: { id: number; parentName: string; phone: string; email: string | null; createdAt: string; whatsappUrl: string | null };
  children: { id: number; firstName: string; birthYear: number; enrollments: Enrollment[] }[];
  payments: {
    id: number; kind: string; method: string; manual: boolean; reference: string; status: string; simulated: boolean;
    totalSar: number; kitSar: number; classSar: number; discountSar: number; createdAt: string; enrollmentIssue: string | null;
    items: { studentName: string; programEn: string; periodStart: string; periodEnd: string; totalSar: number; kitFeeSar: number }[];
  }[];
  kits: { id: number; studentName: string; programEn: string; status: string; trackingNumber: string | null; city: string; createdAt: string }[];
  trials: { id: number; childFirstName: string; programEn: string; trialStartsAt: string | null; trialAttendance: string; status: string; createdAt: string }[];
};

const STATUS_LABEL: Record<Enrollment['status'], { label: string; cls: string }> = {
  active: { label: 'نشط', cls: 'bg-[#e8f7ee] text-[#146c3c]' },
  paused: { label: 'موقوف', cls: 'bg-[#FDECEC] text-[#B3261E]' },
  pending: { label: 'بانتظار تأكيد الدفع', cls: 'bg-[rgba(255,202,23,0.2)] text-[#8a6d00]' },
  cancelled: { label: 'ملغى', cls: 'bg-[#F0F5FF] text-[#5F6B92]' },
};
const PAY_STATUS: Record<string, string> = {
  paid: 'مدفوعة', initiated: 'قيد الدفع', failed: 'فاشلة', expired: 'منتهية', refunding: 'جارٍ الاسترجاع', refunded: 'مُستردة',
};
const TRIAL_ATT: Record<string, string> = { pending: 'لم يُسجَّل الحضور بعد', present: 'حضر', absent: 'لم يحضر' };

export const ACTION_ERRORS: Record<string, string> = {
  no_seat: 'لا يوجد مقعد متاح في المجموعة.',
  invalid_target: 'المجموعة المختارة غير متاحة (ليست من البرنامج نفسه أو انتهت).',
  same_group: 'اختر مجموعة أخرى.',
  already_in_group: 'الطفل مسجّل في هذه المجموعة بالفعل.',
  target_has_history: 'للطفل سجل دفع سابق في هذه المجموعة — تواصل مع الدعم الفني.',
  not_movable: 'يمكن نقل التسجيلات النشطة أو الموقوفة فقط.',
  not_active: 'التسجيل ليس نشطاً.',
  not_paused: 'التسجيل ليس موقوفاً.',
  unpaid: 'الشهر غير مدفوع وانتهت أيام السماح — سجّل دفعة يدوية أولاً (تعيد التفعيل تلقائياً).',
  pending_payment: 'التسجيل بانتظار تأكيد الدفع الأول — لا يمكن إلغاؤه الآن.',
  already_cancelled: 'التسجيل ملغى بالفعل.',
  not_renewable: 'لا يمكن تسجيل دفعة لهذا التسجيل.',
  run_ended: 'الاشتراك مدفوع حتى نهاية المجموعة — لا يوجد شهر آخر للدفع.',
  online_payment_pending: 'هناك دفعة إلكترونية قيد التأكيد لهذا التسجيل — انتظر نتيجتها قبل تسجيل دفعة يدوية.',
  invalid_method: 'اختر طريقة الدفع.',
};

/** «العائلات»: search by phone or name, then one profile page per family with enrollment actions. */
export function FamiliesTab() {
  const params = useAdminSearch();
  const famId = Number(params.get('fam'));
  if (Number.isInteger(famId) && famId > 0) return <FamilyProfileView id={famId} />;
  return <FamilySearch query={params.get('fq') ?? ''} />;
}

function FamilySearch({ query }: { query: string }) {
  const [text, setText] = useState(query);
  const [hits, setHits] = useState<SearchHit[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);

  useEffect(() => {
    if (query.trim().length < 2) { setHits(null); return; }
    let cancelled = false;
    setLoading(true);
    setError(false);
    fetch(`/svc/admin/families?q=${encodeURIComponent(query)}`, { cache: 'no-store' })
      .then(async (res) => {
        if (res.status === 401) { window.location.reload(); return; }
        if (!res.ok) throw new Error('load');
        const data = await res.json();
        if (!cancelled) setHits(data.families ?? []);
      })
      .catch(() => { if (!cancelled) setError(true); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [query]);

  return (
    <div className="space-y-4" data-testid="tab-families">
      <div>
        <h2 className="font-display font-extrabold text-2xl text-[#101A38]">ملفات العائلات</h2>
        <p className="text-sm text-[#5F6B92] mt-1">ابحث برقم الجوال أو اسم ولي الأمر أو اسم الطفل لعرض الأطفال والتسجيلات والمدفوعات والأطقم والحصص التجريبية في صفحة واحدة.</p>
      </div>
      <form
        className="adm-filters" role="search"
        onSubmit={(e) => { e.preventDefault(); setAdminParams({ fq: text.trim() || null }, 'push'); }}
      >
        <label className="adm-field grow">
          رقم الجوال أو الاسم
          <input
            value={text} onChange={(e) => setText(e.target.value)} inputMode="search" autoComplete="off"
            placeholder="مثال: 0551234567 أو سارة" data-testid="input-family-search"
          />
        </label>
        <button type="submit" className="adm-btn" data-testid="button-family-search">بحث</button>
      </form>
      {error ? (
        <div className="adm-state err" role="alert"><b>تعذّر البحث</b>حاول مرة أخرى.</div>
      ) : loading ? (
        <div className="text-[#5F6B92]" aria-busy="true">جارٍ البحث…</div>
      ) : hits === null ? (
        <div className="adm-state"><b>ابدأ بالبحث</b><p>يكفي جزء من رقم الجوال (٤ أرقام على الأقل) أو حرفان من الاسم.</p></div>
      ) : hits.length === 0 ? (
        <div className="adm-state"><b>لا توجد عائلة مطابقة</b></div>
      ) : (
        <div className="grid gap-3">
          {hits.map((f) => (
            <button
              key={f.id} type="button" onClick={() => setAdminParams({ fam: String(f.id) }, 'push')}
              className="text-start bg-white border border-[#DFE5F2] rounded-2xl p-4 hover:border-[#6B3FD1]" data-testid={`family-hit-${f.id}`}
            >
              <div className="font-display font-bold text-[#101A38] text-lg">{f.parentName}</div>
              <div className="font-mono text-sm text-[#5F6B92]" dir="ltr">{f.phone}</div>
              <div className="text-sm text-[#101A38] mt-1">
                الأطفال: {f.children.join('، ') || '—'}
                {f.activeEnrollments > 0 && <> · نشط: {f.activeEnrollments}</>}
                {f.pausedEnrollments > 0 && <span className="text-[#B3261E] font-bold"> · موقوف: {f.pausedEnrollments}</span>}
              </div>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function FamilyProfileView({ id }: { id: number }) {
  const [profile, setProfile] = useState<Profile | null>(null);
  const [error, setError] = useState<'not_found' | 'load' | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const res = await fetch(`/svc/admin/families?id=${id}`, { cache: 'no-store' });
      if (res.status === 401) { window.location.reload(); return; }
      if (res.status === 404) { setError('not_found'); return; }
      if (!res.ok) throw new Error('load');
      setProfile(await res.json());
    } catch {
      setError('load');
    }
  }, [id]);
  useEffect(() => { setProfile(null); void load(); }, [load]);

  const back = (
    <button type="button" className="text-[#6B3FD1] font-bold" onClick={() => setAdminParams({ fam: null }, 'push')} data-testid="button-family-back">
      → رجوع إلى البحث
    </button>
  );
  if (error) return <div className="space-y-4">{back}<div className="adm-state err" role="alert"><b>{error === 'not_found' ? 'العائلة غير موجودة' : 'تعذّر تحميل ملف العائلة'}</b></div></div>;
  if (!profile) return <div className="space-y-4">{back}<div className="text-[#5F6B92]" aria-busy="true">جارٍ التحميل…</div></div>;

  const { family } = profile;
  return (
    <div className="space-y-4" data-testid="family-profile">
      {back}
      <section className="bg-white border border-[#DFE5F2] rounded-2xl p-4">
        <h2 className="font-display font-extrabold text-2xl text-[#101A38]">{family.parentName}</h2>
        <div className="text-sm text-[#5F6B92] mt-1 leading-7">
          <a className="font-mono font-bold text-[#101A38]" dir="ltr" href={`tel:${family.phone}`}>{family.phone}</a>
          {family.email && <> · <span dir="ltr">{family.email}</span></>}
          {' · '}عائلة منذ <span className="font-mono" dir="ltr">{fmtDate(family.createdAt)}</span>
        </div>
        {family.whatsappUrl && <div className="mt-3"><WhatsAppButton href={family.whatsappUrl} label="محادثة واتساب" testId="link-family-whatsapp" /></div>}
      </section>

      <h3 className="font-display font-bold text-xl text-[#101A38]">الأطفال والتسجيلات</h3>
      {profile.children.length === 0 && <div className="adm-state"><b>لم تُضف العائلة أطفالاً بعد</b></div>}
      {profile.children.map((child) => (
        <section key={child.id} className="bg-white border border-[#DFE5F2] rounded-2xl p-4 space-y-3" data-testid={`family-child-${child.id}`}>
          <div className="font-display font-bold text-lg text-[#101A38]">{child.firstName} <span className="text-sm font-body text-[#5F6B92]">({child.birthYear})</span></div>
          {child.enrollments.length === 0
            ? <div className="text-sm text-[#5F6B92]">لا توجد تسجيلات.</div>
            : child.enrollments.map((e) => <EnrollmentCard key={e.id} e={e} childName={child.firstName} onChanged={load} />)}
        </section>
      ))}

      <h3 className="font-display font-bold text-xl text-[#101A38]">المدفوعات</h3>
      {profile.payments.length === 0 ? <div className="text-sm text-[#5F6B92]">لا توجد دفعات.</div> : (
        <div className="grid gap-2">
          {profile.payments.map((p) => (
            <div key={p.id} className="bg-white border border-[#DFE5F2] rounded-2xl p-3 text-sm" data-testid={`family-payment-${p.id}`}>
              <div className="flex flex-wrap justify-between gap-2">
                <b className="text-[#101A38]">{p.kind === 'renewal' ? 'تجديد اشتراك' : 'تسجيل جديد'} · {p.method}</b>
                <span className="font-display font-bold text-[#101A38]">{p.totalSar} ر.س</span>
              </div>
              <div className="text-[#5F6B92] mt-1 leading-6">
                <span className="font-mono" dir="ltr">{fmtDate(p.createdAt)}</span> · {PAY_STATUS[p.status] ?? p.status}
                {p.manual && <span className="text-[#6B3FD1] font-bold"> · يدوية</span>}
                {p.simulated && <span className="text-[#8a6d00] font-bold"> · تجريبية</span>}
                <br />رسوم الحصص {p.classSar} ر.س{p.kitSar > 0 && <> · الطقم {p.kitSar} ر.س</>}{p.discountSar > 0 && <> · خصم {p.discountSar} ر.س</>}
                <br />{p.items.map((i) => `${i.studentName}: ${fmtDate(i.periodStart)} → ${fmtDate(i.periodEnd)}`).join(' · ')}
                <span className="block font-mono text-xs" dir="ltr">#{p.id} · {p.reference}</span>
                {p.enrollmentIssue && <span className="block text-[#B3261E] font-bold">دفعة تحتاج مراجعة: {p.enrollmentIssue}</span>}
              </div>
            </div>
          ))}
        </div>
      )}

      <h3 className="font-display font-bold text-xl text-[#101A38]">الأطقم</h3>
      {profile.kits.length === 0 ? <div className="text-sm text-[#5F6B92]">لا توجد أطقم.</div> : (
        <div className="grid gap-2">
          {profile.kits.map((k) => (
            <div key={k.id} className="bg-white border border-[#DFE5F2] rounded-2xl p-3 text-sm">
              <b className="text-[#101A38]">{k.studentName} — <bdi>{k.programEn}</bdi></b> · {kitStatusLabel(k.status)}
              <span className="block text-[#5F6B92]">{k.city}{k.trackingNumber && <> · <span className="font-mono" dir="ltr">{k.trackingNumber}</span></>}</span>
            </div>
          ))}
        </div>
      )}

      <h3 className="font-display font-bold text-xl text-[#101A38]">الحصص التجريبية</h3>
      {profile.trials.length === 0 ? <div className="text-sm text-[#5F6B92]">لا توجد حجوزات تجريبية بهذا الرقم.</div> : (
        <div className="grid gap-2">
          {profile.trials.map((t) => (
            <div key={t.id} className="bg-white border border-[#DFE5F2] rounded-2xl p-3 text-sm">
              <b className="text-[#101A38]">{t.childFirstName} — <bdi>{t.programEn}</bdi></b>
              <span className="block text-[#5F6B92]">
                {t.trialStartsAt ? <span className="font-mono" dir="ltr">{fmtDate(t.trialStartsAt)}</span> : 'بلا موعد'} · {TRIAL_ATT[t.trialAttendance] ?? t.trialAttendance}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

type Mode = 'move' | 'pause' | 'resume' | 'cancel' | 'pay';

function EnrollmentCard({ e, childName, onChanged }: { e: Enrollment; childName: string; onChanged: () => Promise<void> }) {
  const [mode, setMode] = useState<Mode | null>(null);
  const [toRunId, setToRunId] = useState('');
  const [method, setMethod] = useState<'manual_cash' | 'manual_bank_transfer'>('manual_bank_transfer');
  const [reference, setReference] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  const open = (m: Mode) => { setMode(m); setMessage(null); if (m === 'move') setToRunId(String(e.moveTargets.find((t) => t.seatsLeft > 0)?.id ?? '')); };
  const target = e.moveTargets.find((t) => String(t.id) === toRunId);
  const nextPaidThrough = addOneMonth(renewalPeriodStart(e.paidThrough ? new Date(e.paidThrough) : null, e.status, new Date()));
  const live = e.status === 'active' || e.status === 'paused';

  const confirmText: Record<Mode, string> = {
    move: target
      ? `نقل ${childName} إلى «${target.label}»؟ يبقى «مدفوع حتى» ${fmtDate(e.paidThrough)} كما هو، ولا يُحسب طقم جديد (البرنامج نفسه).`
      : 'اختر المجموعة الجديدة.',
    pause: `إيقاف ${childName} مؤقتاً؟ يبقى المقعد محجوزاً، ولا يظهر رابط الحصة في البوابة حتى الاستئناف.`,
    resume: `استئناف ${childName} في المجموعة نفسها؟${e.seatReleased ? ' حُرِّر المقعد سابقاً، فسيُحجز مقعد جديد إن توفر.' : ''}`,
    cancel: `إلغاء تسجيل ${childName} دون استرداد؟ يُحرَّر المقعد، ولا يمكن التراجع إلا بتسجيل جديد.`,
    pay: `تسجيل دفعة ${method === 'manual_cash' ? 'نقدية' : 'بتحويل بنكي'} بمبلغ ${e.amountSar} ر.س؟ يُمدَّد الاشتراك حتى ${fmtDate(nextPaidThrough)}${e.status === 'paused' ? ' ويُعاد تفعيل الطفل' : ''}.`,
  };

  const submit = async () => {
    if (!mode) return;
    setBusy(true);
    setMessage(null);
    try {
      const body: Record<string, unknown> = { enrollmentId: e.id, action: mode === 'pay' ? 'manual_payment' : mode };
      if (mode === 'move') body.toRunId = Number(toRunId);
      if (mode === 'pay') Object.assign(body, { method, reference });
      const res = await fetch('/svc/admin/enrollments', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
      });
      if (res.status === 401) { window.location.reload(); return; }
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setMessage({ ok: false, text: ACTION_ERRORS[data.error] ?? 'تعذّر تنفيذ الإجراء — حدّث الصفحة وحاول مرة أخرى.' });
        return;
      }
      setMode(null);
      setReference('');
      setMessage({
        ok: true,
        text: mode === 'pay' ? `سُجّلت الدفعة #${data.paymentId} — مدفوع حتى ${fmtDate(data.paidThrough)}.` : 'تم تنفيذ الإجراء.',
      });
      await onChanged();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="border border-[#E8DCC4] rounded-xl p-3" data-testid={`family-enrollment-${e.id}`}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="font-bold text-[#101A38]"><bdi>{e.groupLabel}</bdi></div>
          {e.groupTitle && <div className="text-xs text-[#5F6B92]">{e.groupTitle}</div>}
        </div>
        <div className="flex flex-wrap gap-1">
          <span className={`px-2.5 py-1 rounded-full text-xs font-bold ${STATUS_LABEL[e.status].cls}`}>{STATUS_LABEL[e.status].label}</span>
          {e.phase && e.phase !== 'paid' && e.phase !== 'none' && e.phase !== 'paused' && (
            <span className={`px-2.5 py-1 rounded-full text-xs font-bold ${RENEWAL_PHASE[e.phase].cls}`}>{RENEWAL_PHASE[e.phase].label}</span>
          )}
        </div>
      </div>
      <div className="text-sm text-[#101A38] leading-7 mt-1">
        مدفوع حتى <b className="font-mono" dir="ltr">{fmtDate(e.paidThrough)}</b>
        {' · '}{e.amountSar} ر.س/شهر{e.discountPct > 0 && <> (خصم أشقاء {e.discountPct}٪)</>}
        {' · '}الطقم: {kitStatusLabel(e.kit?.status)}
        {e.status === 'paused' && (e.seatReleased
          ? <span className="block text-[#B3261E] font-bold">حُرِّر المقعد — العودة حسب توفر مقعد.</span>
          : e.seatReleaseAt && <span className="block">المقعد محجوز حتى <span className="font-mono" dir="ltr">{fmtDate(e.seatReleaseAt)}</span>.</span>)}
        {e.onlinePaymentPending && <span className="block text-[#8a6d00] font-bold">دفعة إلكترونية قيد التأكيد.</span>}
      </div>

      {(live || e.whatsappUrl) && (
        <div className="flex flex-wrap gap-2 mt-2">
          {e.whatsappUrl && <WhatsAppButton href={e.whatsappUrl} label="واتساب: تذكير بالتجديد" testId={`link-enrollment-whatsapp-${e.id}`} />}
          {live && e.renewable && !e.onlinePaymentPending && (
            <button type="button" className="adm-btn" onClick={() => open('pay')} data-testid={`button-action-pay-${e.id}`}>تسجيل دفعة يدوية</button>
          )}
          {live && e.moveTargets.length > 0 && (
            <button type="button" className="adm-btn line" onClick={() => open('move')} data-testid={`button-action-move-${e.id}`}>نقل لمجموعة أخرى</button>
          )}
          {e.status === 'active' && <button type="button" className="adm-btn line" onClick={() => open('pause')} data-testid={`button-action-pause-${e.id}`}>إيقاف مؤقت</button>}
          {e.status === 'paused' && <button type="button" className="adm-btn line" onClick={() => open('resume')} data-testid={`button-action-resume-${e.id}`}>استئناف</button>}
          {live && (
            <button type="button" className="adm-btn line" style={{ color: '#B3261E' }} onClick={() => open('cancel')} data-testid={`button-action-cancel-${e.id}`}>إلغاء دون استرداد</button>
          )}
        </div>
      )}

      {mode && (
        <div className="mt-3 rounded-xl border-2 border-[#6B3FD1] bg-[#FFFBF2] p-3 space-y-3" role="dialog" aria-label="تأكيد الإجراء" data-testid={`panel-action-${e.id}`}>
          {mode === 'move' && (
            <label className="adm-field">
              المجموعة الجديدة (البرنامج نفسه)
              <select value={toRunId} onChange={(ev) => setToRunId(ev.target.value)} data-testid={`select-move-target-${e.id}`}>
                <option value="">اختر المجموعة</option>
                {e.moveTargets.map((t) => (
                  <option key={t.id} value={t.id} disabled={t.seatsLeft <= 0}>{t.label} — {t.seatsLeft > 0 ? `${t.seatsLeft} مقاعد متاحة` : 'ممتلئة'}</option>
                ))}
              </select>
            </label>
          )}
          {mode === 'pay' && (
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="adm-field">
                طريقة الدفع
                <select value={method} onChange={(ev) => setMethod(ev.target.value as typeof method)} data-testid={`select-pay-method-${e.id}`}>
                  <option value="manual_bank_transfer">تحويل بنكي</option>
                  <option value="manual_cash">نقداً</option>
                </select>
              </label>
              <label className="adm-field">
                رقم الحوالة أو الإيصال (اختياري)
                <input value={reference} onChange={(ev) => setReference(ev.target.value)} maxLength={60} dir="ltr" data-testid={`input-pay-reference-${e.id}`} />
              </label>
            </div>
          )}
          <p className="text-sm font-bold text-[#101A38] leading-7" data-testid={`text-confirm-${e.id}`}>{confirmText[mode]}</p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button" className="adm-btn" disabled={busy || (mode === 'move' && !target)} onClick={() => void submit()}
              style={mode === 'cancel' ? { background: '#B3261E' } : undefined} data-testid={`button-confirm-${e.id}`}
            >
              {busy ? 'جارٍ التنفيذ…' : 'تأكيد'}
            </button>
            <button type="button" className="adm-btn line" disabled={busy} onClick={() => setMode(null)}>إلغاء</button>
          </div>
        </div>
      )}
      {message && (
        <p role={message.ok ? 'status' : 'alert'} className={`mt-2 text-sm font-bold ${message.ok ? 'text-[#146c3c]' : 'text-[#B3261E]'}`} data-testid={`text-action-result-${e.id}`}>
          {message.text}
        </p>
      )}
    </div>
  );
}
