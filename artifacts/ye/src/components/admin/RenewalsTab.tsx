'use client';

import { useCallback, useEffect, useState } from 'react';
import { useAdminParam, setAdminParams } from './useAdminQuery';
import { WhatsAppButton } from './WhatsAppButton';

const PHASES = ['all', 'due_soon', 'grace', 'paused'] as const;
type Phase = Exclude<(typeof PHASES)[number], 'all'>;

export const RENEWAL_PHASE: Record<Phase, { label: string; cls: string }> = {
  due_soon: { label: 'التجديد خلال ٧ أيام', cls: 'bg-[rgba(255,202,23,0.2)] text-[#8a6d00]' },
  grace: { label: 'أيام السماح', cls: 'bg-[rgba(211,144,27,0.15)] text-[#9a6a0e]' },
  paused: { label: 'موقوف', cls: 'bg-[#FDECEC] text-[#B3261E]' },
};

type Row = {
  enrollmentId: number;
  phase: Phase;
  childName: string;
  familyId: number;
  parentName: string;
  phone: string;
  groupLabel: string;
  paidThrough: string;
  daysOverdue: number;
  graceEndsAt: string;
  seatReleaseAt: string;
  seatReleased: boolean;
  amountSar: number;
  whatsappUrl: string | null;
};

const fmtDate = (d: string) => new Date(d).toLocaleDateString('en-GB', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'Asia/Riyadh' });

/** «متأخر ٣ أيام» / «يستحق خلال ٤ أيام» / «يستحق اليوم». */
export function overdueText(days: number): string {
  if (days > 0) return `متأخر ${days} ${days === 1 ? 'يوم' : days <= 10 ? 'أيام' : 'يوماً'}`;
  if (days === 0) return 'يستحق اليوم';
  const left = -days;
  return `يستحق خلال ${left} ${left === 1 ? 'يوم' : left <= 10 ? 'أيام' : 'يوماً'}`;
}

/**
 * «التجديدات»: children due within 7 days, in the 7 grace days, or paused
 * (auto-paused after grace; the seat is kept 7 more days). One tap sends the
 * parent a prefilled WhatsApp reminder with the child, group, amount and the
 * portal link. Automatic reminder SMS go out separately (7, 3 and 0 days).
 */
export function RenewalsTab() {
  const [phase, setPhase] = useAdminParam('rnphase', PHASES, 'all');
  const [rows, setRows] = useState<Row[]>([]);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(false);
    try {
      const res = await fetch(`/svc/admin/renewals${phase === 'all' ? '' : `?phase=${phase}`}`, { cache: 'no-store' });
      if (res.status === 401) { window.location.reload(); return; }
      if (!res.ok) throw new Error('load');
      const data = await res.json();
      setRows(data.rows ?? []);
      setCounts(data.counts ?? {});
    } catch {
      setError(true);
    } finally {
      setLoading(false);
    }
  }, [phase]);
  useEffect(() => { void load(); }, [load]);

  const total = Object.values(counts).reduce((a, b) => a + b, 0);

  return (
    <div className="space-y-4" data-testid="tab-renewals">
      <div>
        <h2 className="font-display font-extrabold text-2xl text-[#101A38]">التجديدات والمتابعة</h2>
        <p className="text-sm text-[#5F6B92] mt-1 leading-7">
          الاشتراك الشهري يُجدَّد من البوابة. بعد انتهاء الشهر تستمر الحصص ٧ أيام سماح، ثم يُوقَف الطفل تلقائياً ويُحتفظ بمقعده ٧ أيام أخرى قبل تحريره.
          تصل لأولياء الأمور رسائل تذكير SMS تلقائية قبل ٧ أيام و٣ أيام ويوم الاستحقاق؛ زر واتساب هنا للمتابعة الشخصية.
        </p>
      </div>

      <div className="flex flex-wrap gap-2" role="tablist" aria-label="حالة التجديد">
        {PHASES.map((p) => (
          <button
            key={p} role="tab" aria-selected={phase === p} onClick={() => setPhase(p)}
            className="px-3 py-1.5 rounded-full text-sm font-bold border min-h-[38px]"
            data-testid={`filter-renewals-${p}`}
            style={phase === p
              ? { background: '#101A38', color: '#FFFFFF', borderColor: '#101A38' }
              : { background: '#FFFEFA', color: '#101A38', borderColor: '#E8DCC4' }}
          >
            {p === 'all' ? 'الكل' : RENEWAL_PHASE[p].label} ({p === 'all' ? total : counts[p] ?? 0})
          </button>
        ))}
      </div>

      {error ? (
        <div className="adm-state err" role="alert"><b>تعذّر تحميل القائمة</b><button className="adm-btn line" onClick={() => void load()}>إعادة المحاولة</button></div>
      ) : loading ? (
        <div className="text-[#5F6B92]" aria-busy="true">جارٍ التحميل…</div>
      ) : rows.length === 0 ? (
        <div className="adm-state"><b>لا يوجد أطفال في هذه القائمة الآن</b><p>كل الاشتراكات مدفوعة لأكثر من ٧ أيام.</p></div>
      ) : (
        <div className="grid gap-3">
          {rows.map((r) => (
            <article key={r.enrollmentId} className="bg-white border border-[#DFE5F2] rounded-2xl p-4" data-testid={`renewal-row-${r.enrollmentId}`}>
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="font-display font-bold text-[#101A38] text-lg">{r.childName} <span className="text-sm font-body text-[#5F6B92]">— {r.parentName}</span></div>
                  <div className="text-sm text-[#101A38] mt-0.5"><bdi>{r.groupLabel}</bdi></div>
                </div>
                <span className={`px-2.5 py-1 rounded-full text-xs font-bold ${RENEWAL_PHASE[r.phase].cls}`}>{RENEWAL_PHASE[r.phase].label}</span>
              </div>
              <div className="text-sm text-[#101A38] leading-7 mt-2">
                <div>مدفوع حتى <span className="font-mono font-bold" dir="ltr">{fmtDate(r.paidThrough)}</span> · <b>{overdueText(r.daysOverdue)}</b></div>
                {r.phase === 'grace' && <div>يُوقَف تلقائياً في <span className="font-mono" dir="ltr">{fmtDate(r.graceEndsAt)}</span> إن لم يُجدَّد.</div>}
                {r.phase === 'paused' && (r.seatReleased
                  ? <div className="text-[#B3261E] font-bold">حُرِّر المقعد — العودة حسب توفر مقعد في المجموعة.</div>
                  : <div>المقعد محجوز حتى <span className="font-mono" dir="ltr">{fmtDate(r.seatReleaseAt)}</span>.</div>)}
                <div>المبلغ: <b>{r.amountSar} ر.س</b> · <span className="font-mono text-xs" dir="ltr">{r.phone}</span></div>
              </div>
              <div className="flex flex-wrap gap-2 mt-3 pt-3 border-t border-[#DFE5F2]">
                {r.whatsappUrl && <WhatsAppButton href={r.whatsappUrl} label="واتساب: تذكير بالتجديد" testId={`link-renewal-whatsapp-${r.enrollmentId}`} />}
                <button
                  type="button" className="adm-btn line"
                  onClick={() => setAdminParams({ tab: 'families', fam: String(r.familyId), fq: null }, 'push')}
                  data-testid={`button-renewal-family-${r.enrollmentId}`}
                >
                  ملف العائلة والإجراءات
                </button>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
