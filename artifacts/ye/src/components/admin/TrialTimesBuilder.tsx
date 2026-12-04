'use client';

import { useMemo, useState } from 'react';
import { WEEKDAYS_AR } from '@/lib/constants';

/**
 * One tap: online free-trial times for all programmes. Default follows the
 * owner's choice (Dec 2026): Sun/Tue/Thu at 17:00 and 19:00, matching each
 * programme's January groups so instructors keep one schedule.
 * Calls POST /svc/admin/slots/batch.
 */
export function TrialTimesBuilder({ onCreated }: { onCreated: () => void }) {
  const [days, setDays] = useState<number[]>([0, 2, 4]);
  const [timesText, setTimesText] = useState('17:00, 19:00');
  const [capacity, setCapacity] = useState('4');
  const [mode, setMode] = useState<'groups' | 'all'>('groups');
  const [retireInPerson, setRetireInPerson] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  const times = useMemo(
    () => [...new Set(timesText.split(/[,،\s]+/).map((t) => t.trim()).filter((t) => /^\d{2}:\d{2}$/.test(t)))].sort(),
    [timesText],
  );
  const toggleDay = (d: number) => setDays((cur) => (cur.includes(d) ? cur.filter((x) => x !== d) : [...cur, d]));

  const create = async () => {
    setMessage(null);
    if (days.length === 0 || times.length === 0) {
      setMessage({ ok: false, text: 'اختر يوماً واحداً على الأقل ووقتاً صحيحاً مثل 17:00.' });
      return;
    }
    setBusy(true);
    try {
      const res = await fetch('/svc/admin/slots/batch', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode, weekdays: [...days].sort((a, b) => a - b), times, capacity: Number(capacity), retireInPerson }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const reasons: Record<string, string> = {
          validation: 'تحقق من الأيام والأوقات وعدد المقاعد (١–١٠٠).',
          no_groups: 'ما فيه دفعات أونلاين في هذه الأيام والأوقات بعد. أنشئ الدفعات أولاً من تبويب «الدفعات» (+ جدول كامل)، أو اختر «كل البرامج في كل الأوقات».',
        };
        setMessage({ ok: false, text: reasons[data.error] ?? 'تعذّر الإنشاء — حاول مرة أخرى.' });
        return;
      }
      const parts = [`تم إنشاء ${data.created} موعد تجريبي أونلاين`];
      if (data.reactivated) parts.push(`وإعادة تفعيل ${data.reactivated}`);
      if (data.skipped) parts.push(`وتخطي ${data.skipped} موجود مسبقاً`);
      if (data.retiredInPerson) parts.push(`وإيقاف ${data.retiredInPerson} موعد حضوري قديم`);
      setMessage({ ok: true, text: `${parts.join('، ')}.` });
      onCreated();
    } finally {
      setBusy(false);
    }
  };

  const label = 'block text-[13px] font-bold text-[#5F6B92] mb-2';
  const chip = (on: boolean) =>
    on
      ? { background: '#7C3AED', color: '#FFFFFF', borderColor: '#7C3AED' }
      : { background: '#FFFEFA', color: '#101A38', borderColor: '#E8DCC4' };

  return (
    <div className="bg-white p-6 sm:p-8 rounded-[24px] border border-[#DFE5F2] grid gap-5" data-testid="trial-times-builder">
      <div>
        <h3 className="font-display font-extrabold text-xl text-[#101A38]">مواعيد تجريبية لكل البرامج</h3>
        <p className="text-sm text-[#5F6B92] mt-1">تُنشأ مواعيد الحصص التجريبية الأونلاين لكل البرامج بضغطة واحدة. الأفضل: أنشئ دفعات يناير أولاً، ثم اختر «حسب أوقات الدفعات».</p>
      </div>

      <div>
        <span className={label}>الأيام</span>
        <div className="flex flex-wrap gap-2">
          {WEEKDAYS_AR.map((d, i) => (
            <button key={i} type="button" aria-pressed={days.includes(i)} onClick={() => toggleDay(i)}
              className="px-3 py-1.5 rounded-full text-sm font-bold border" style={chip(days.includes(i))}>
              {d}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div>
          <label className={label} htmlFor="trial-times">الأوقات (مفصولة بفاصلة)</label>
          <input id="trial-times" dir="ltr" className="input-hq font-mono" value={timesText} onChange={(e) => setTimesText(e.target.value)} placeholder="17:00, 19:00" />
        </div>
        <div>
          <label className={label} htmlFor="trial-cap">عدد الأطفال في كل حصة تجريبية</label>
          <input id="trial-cap" type="number" min="1" max="100" className="input-hq font-mono text-center" value={capacity} onChange={(e) => setCapacity(e.target.value)} />
        </div>
      </div>

      <div className="grid gap-2">
        <span className={label}>لأي برامج؟</span>
        {([
          ['groups', 'حسب أوقات الدفعات (مُوصى به)', 'كل برنامج يأخذ مواعيد تجريبية في نفس أيام وأوقات دفعاته الأونلاين — نفس جدول المدرّبين.'],
          ['all', 'كل البرامج في كل الأوقات', 'كل برنامج في كل يوم ووقت مختار، حتى لو ما له دفعة في هذا الوقت.'],
        ] as const).map(([value, title, desc]) => (
          <label key={value} className="flex items-start gap-3 border rounded-2xl p-3 cursor-pointer" style={{ borderColor: mode === value ? '#7C3AED' : '#E8DCC4' }}>
            <input type="radio" name="trial-mode" value={value} checked={mode === value} onChange={() => setMode(value)} className="mt-1" />
            <span><b className="text-[#101A38]">{title}</b><span className="block text-sm text-[#5F6B92]">{desc}</span></span>
          </label>
        ))}
      </div>

      <label className="flex items-start gap-3 cursor-pointer">
        <input type="checkbox" checked={retireInPerson} onChange={(e) => setRetireInPerson(e.target.checked)} className="mt-1" data-testid="trial-retire-in-person" />
        <span className="text-sm text-[#101A38]"><b>إيقاف كل مواعيد الحضوري القديمة</b> — دورات يناير أونلاين فقط (تبقى محفوظة ويمكن تفعيلها لاحقاً).</span>
      </label>

      {message && <div role={message.ok ? 'status' : 'alert'} className="text-sm font-bold" style={{ color: message.ok ? '#146c3c' : '#a12622' }}>{message.text}</div>}

      <div className="flex justify-end">
        <button type="button" disabled={busy} onClick={create} data-testid="trial-times-create"
          className="text-white px-8 py-3.5 rounded-xl font-display font-bold text-lg disabled:opacity-60" style={{ background: '#7C3AED' }}>
          {busy ? 'جاري الإنشاء…' : 'إنشاء المواعيد التجريبية'}
        </button>
      </div>
    </div>
  );
}
