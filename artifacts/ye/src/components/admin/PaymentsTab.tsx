'use client';

import { useState, useEffect, useCallback } from 'react';
import { setAdminParams, useAdminParam } from './useAdminQuery';

const fmtDate = (d: string | Date) =>
  new Date(d).toLocaleDateString('en-GB', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'Asia/Riyadh' });

const STATUS_LABEL: Record<string, { label: string; cls: string }> = {
  paid: { label: 'مدفوعة', cls: 'bg-[rgba(34,218,255,0.15)] text-[#0e7a94]' },
  initiated: { label: 'قيد الدفع', cls: 'bg-[rgba(255,202,23,0.2)] text-[#8a6d00]' },
  failed: { label: 'فاشلة', cls: 'bg-[#FDECEC] text-[#B3261E]' },
  expired: { label: 'منتهية', cls: 'bg-[#F0F5FF] text-[#5F6B92]' },
  refunding: { label: 'جارٍ الاسترجاع', cls: 'bg-[#EFE7FD] text-[#6B3FD1]' },
  refunded: { label: 'مُستردة', cls: 'bg-[#EFE7FD] text-[#6B3FD1]' },
};
const STATUS_FILTERS = ['all', 'paid', 'initiated', 'refunded', 'refunding', 'failed', 'expired'] as const;

type PaymentRow = {
  id: number;
  kind: string;
  provider: string;
  method: string;
  manual: boolean;
  reference: string;
  status: string;
  totalSar: number;
  classSar: number;
  kitSar: number;
  discountSar: number;
  simulated: boolean;
  createdAt: string;
  familyId: number;
  parentName: string;
  phone: string;
  students: string[];
  attentionRequired: boolean;
  enrollmentIssue?: string | null;
};
type Totals = { count: number; shown: number; paidCount: number; paidTotalSar: number; paidKitSar: number; paidClassSar: number };

/** Current Riyadh month as YYYY-MM (the default month filter is "all"). */
const riyadhMonth = () => new Date(Date.now() + 3 * 3600_000).toISOString().slice(0, 7);

export function PaymentsTab() {
  const [payments, setPayments] = useState<PaymentRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [confirmId, setConfirmId] = useState<number | null>(null);
  const [totals, setTotals] = useState<Totals | null>(null);
  const [status, setStatus] = useAdminParam('pstatus', STATUS_FILTERS, 'all');
  const [month, setMonth] = useAdminParam<string>('pmonth', null, '');

  const query = new URLSearchParams({
    ...(status !== 'all' ? { status } : {}),
    ...(/^\d{4}-\d{2}$/.test(month) ? { month } : {}),
  }).toString();

  const fetchPayments = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`/svc/admin/payments${query ? `?${query}` : ''}`, { cache: 'no-store' });
      if (res.status === 401) { window.location.reload(); return; }
      const data = await res.json();
      setPayments(data.payments || []);
      setTotals(data.totals ?? null);
    } finally {
      setLoading(false);
    }
  }, [query]);
  useEffect(() => { fetchPayments(); }, [fetchPayments]);

  const refund = async (id: number, cancelEnrollment: boolean) => {
    setBusyId(id);
    try {
      const res = await fetch('/svc/admin/payments', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id, cancelEnrollment }),
      });
      if (res.ok) {
        setConfirmId(null);
        await fetchPayments();
      } else {
        const data = await res.json().catch(() => ({}));
        alert(
          data.error === 'refund_status_unknown'
            ? 'تعذّر تأكيد نتيجة الاسترجاع لدى المزود — الدفعة الآن بحالة «جارٍ الاسترجاع». راجع لوحة المزود قبل أي إجراء آخر (لن يُنفَّذ استرجاع مكرر).'
            : data.error === 'refund_in_progress'
              ? 'هناك عملية استرجاع جارية لهذه الدفعة بالفعل.'
              : data.error === 'not_refundable'
            ? 'هذه الدفعة ليست في حالة تسمح بالاسترجاع.'
            : data.error === 'provider_not_configured'
              ? 'مزود الدفع غير مفعّل حالياً — لا يمكن تنفيذ الاسترجاع.'
              : 'تعذّر تنفيذ الاسترجاع لدى مزود الدفع — أعد المحاولة أو راجع لوحة المزود.',
        );
      }
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-4">
      <h2 className="font-display font-bold text-xl text-[#101A38]">المدفوعات</h2>

      <div className="adm-filters" data-testid="payments-filters">
        <label className="adm-field">
          الحالة
          <select value={status} onChange={(e) => setStatus(e.target.value)} data-testid="select-payments-status">
            {STATUS_FILTERS.map((s) => <option key={s} value={s}>{s === 'all' ? 'كل الحالات' : STATUS_LABEL[s].label}</option>)}
          </select>
        </label>
        <label className="adm-field">
          الشهر (بتوقيت الرياض)
          <input type="month" value={month} onChange={(e) => setMonth(e.target.value)} dir="ltr" data-testid="input-payments-month" />
        </label>
        <button type="button" className="adm-btn line" onClick={() => setMonth(riyadhMonth())}>هذا الشهر</button>
        {(status !== 'all' || month) && (
          <button type="button" className="adm-btn line" onClick={() => setAdminParams({ pstatus: null, pmonth: null })}>مسح التصفية</button>
        )}
        <a className="adm-btn navy" href={`/svc/admin/payments?format=csv${query ? `&${query}` : ''}`} data-testid="link-payments-csv">تصدير CSV</a>
      </div>

      {totals && (
        <div className="bg-white border border-[#DFE5F2] rounded-2xl p-4 text-sm text-[#101A38] leading-7" data-testid="payments-totals">
          <b>{totals.count}</b> دفعة مطابقة{totals.shown < totals.count && <> (يُعرض أحدث {totals.shown}؛ التصدير يشمل الكل)</>}
          <br />
          المبالغ المستلمة ({totals.paidCount} دفعة مدفوعة): <b>{totals.paidTotalSar} ر.س</b>
          {' — '}رسوم الحصص <b>{totals.paidClassSar} ر.س</b> · الأطقم <b>{totals.paidKitSar} ر.س</b>
          <span className="block text-xs text-[#5F6B92]">المبالغ شاملة ضريبة القيمة المضافة. الدفعات التجريبية (وضع المحاكاة) محسوبة إن وُجدت.</span>
        </div>
      )}

      {loading ? (
        <div className="flex flex-col items-center justify-center py-20 gap-4">
          <div className="w-8 h-8 border-4 border-[#DFE5F2] border-t-[#1C54CB] rounded-full animate-spin"></div>
          <div className="text-[#5F6B92] font-bold text-sm">جارٍ التحميل…</div>
        </div>
      ) : payments.length === 0 ? (
        <div className="bg-white p-8 rounded-2xl border border-[#DFE5F2] text-center text-[#5F6B92]">
          لا توجد دفعات مطابقة.
        </div>
      ) : (
        payments.map((p) => {
          const st = STATUS_LABEL[p.status] ?? { label: p.status, cls: 'bg-[#F0F5FF] text-[#5F6B92]' };
          return (
            <div key={p.id} className="bg-white p-5 rounded-2xl border border-[#DFE5F2] space-y-3" data-testid={`payment-${p.id}`}>
              <div className="flex items-start justify-between gap-3 flex-wrap">
                <div>
                  <div className="font-display font-bold text-[#101A38]">
                    {p.parentName}
                    <span className="text-xs text-[#5F6B92] font-body font-normal"> — {p.students.join('، ') || (p.kind === 'renewal' ? 'تجديد اشتراك' : 'تسجيل')}</span>
                  </div>
                  <div className="text-sm text-[#5F6B92] mt-0.5">
                    {p.kind === 'renewal' ? 'تجديد اشتراك' : 'تسجيل جديد'} · {p.method}
                    {' · '}<span className="font-mono" dir="ltr">{fmtDate(p.createdAt)}</span>
                  </div>
                  <div className="text-sm text-[#101A38] mt-0.5" data-testid={`payment-split-${p.id}`}>
                    رسوم الحصص {p.classSar} ر.س{p.kitSar > 0 && <> + الطقم {p.kitSar} ر.س</>}{p.discountSar > 0 && <> (بعد خصم {p.discountSar} ر.س)</>}
                  </div>
                  <div className="font-mono text-xs text-[#5F6B92] mt-0.5" dir="ltr">{p.phone} · #{p.id} · {p.reference}</div>
                  <button type="button" className="adm-link text-xs mt-1" onClick={() => setAdminParams({ tab: 'families', fam: String(p.familyId), fq: null }, 'push')}>ملف العائلة</button>
                </div>
                <div className="flex items-center gap-2 flex-wrap">
                  {p.simulated && (
                    <span className="text-xs font-bold px-3 py-1.5 rounded-full bg-[rgba(255,202,23,0.2)] text-[#8a6d00]">تجريبية</span>
                  )}
                  {p.manual && (
                    <span className="text-xs font-bold px-3 py-1.5 rounded-full bg-[#EFE7FD] text-[#6B3FD1]">يدوية</span>
                  )}
                  <span className={`text-xs font-bold px-3 py-1.5 rounded-full ${st.cls}`}>{st.label}</span>
                  <span className="font-display font-bold text-[#101A38]">{p.totalSar} ر.س</span>
                </div>
              </div>
              {p.attentionRequired && (
                <div className="rounded-xl border border-[#F3C3C0] bg-[#FDECEC] px-4 py-3 text-sm font-bold text-[#B3261E]">
                  {p.enrollmentIssue
                    ? 'دفعة مستلمة دون تأكيد المقعد. راجع التسجيل وتوفّر المقاعد واتخذ قرارًا موثقًا؛ لا تطلب دفعًا جديدًا ولا تسترجع المبلغ تلقائيًا.'
                    : 'تنبيه: تعذّر تأكيد إنشاء عملية الدفع أو حفظ مرجعها. لا تُعد المحاولة قبل مراجعة مزود الدفع؛ ستتم المصالحة تلقائياً.'}
                </div>
              )}
              {p.status === 'paid' && p.manual && (
                <div className="pt-2 border-t border-[#DFE5F2] text-xs text-[#5F6B92]">
                  دفعة سجّلتها الإدارة يدوياً — أي استرداد يتم خارج النظام (نقداً أو بتحويل بنكي).
                </div>
              )}
              {p.status === 'paid' && !p.manual && (
                <div className="pt-2 border-t border-[#DFE5F2]">
                  {confirmId === p.id ? (
                    <div className="space-y-2">
                      <span className="block text-sm text-[#B3261E] font-bold">استرجاع {p.totalSar} ريال لولي الأمر؟ لا يمكن التراجع.</span>
                      <span className="block text-xs text-[#5F6B92]">سياسة الاسترداد: رسوم الحصص تُسترد كاملة خلال ٧ أيام من الدفع أو قبل أول حصة؛ رسوم الطقم فقط إذا أُرجع الطقم كاملاً.</span>
                      <div className="flex items-center gap-2 flex-wrap">
                      <button
                        disabled={busyId === p.id}
                        onClick={() => refund(p.id, false)}
                        className="bg-[#B3261E] text-white px-5 py-2.5 rounded-xl font-display font-bold text-sm disabled:opacity-70"
                      >
                        {busyId === p.id ? 'جارٍ الاسترجاع…' : 'استرجاع فقط'}
                      </button>
                      <button
                        disabled={busyId === p.id}
                        onClick={() => refund(p.id, true)}
                        className="bg-white text-[#B3261E] border-2 border-[#B3261E] px-5 py-2.5 rounded-xl font-display font-bold text-sm disabled:opacity-70"
                      >
                        استرجاع وإلغاء التسجيل وتحرير المقعد
                      </button>
                      <button
                        disabled={busyId === p.id}
                        onClick={() => setConfirmId(null)}
                        className="bg-white text-[#5F6B92] border-2 border-[#DFE5F2] px-5 py-2.5 rounded-xl font-display font-bold text-sm disabled:opacity-70"
                      >
                        إلغاء
                      </button>
                      </div>
                    </div>
                  ) : (
                    <button
                      onClick={() => setConfirmId(p.id)}
                      className="bg-white text-[#B3261E] border-2 border-[#F3C3C0] px-5 py-2.5 rounded-xl font-display font-bold text-sm"
                    >
                      ↩ استرجاع المبلغ
                    </button>
                  )}
                </div>
              )}
            </div>
          );
        })
      )}
    </div>
  );
}
