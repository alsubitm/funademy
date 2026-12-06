'use client';

import { useState } from 'react';
import { WEEKDAYS_AR } from '@/lib/constants';
import { adminListQuery, emptyPagination, useAdminList, useAdminSearch, pick, setAdminParams, type AdminPagination } from './useAdminQuery';
import { AdminPaging } from './AdminPaging';
import { TimetableBuilder } from './TimetableBuilder';
import { MeetLinksButton } from './MeetLinksButton';
import { NEW_RUN_DEFAULTS, showsLocationField } from '@/lib/run-defaults';
import { programName } from '@/lib/run-label';
import { kitStatusLabel } from '@/lib/kit-labels';

const R_STATE = ['all', 'active', 'inactive'] as const;
const R_SEATS = ['all', 'available', 'full'] as const;

const fmtDate = (d: string | Date) => new Date(d).toLocaleDateString('en-GB', { day: '2-digit', month: '2-digit', year: 'numeric' });

const ATT_OPTIONS = [
  { value: 'present', label: 'حضر', cls: 'bg-[rgba(34,218,255,0.15)] text-[#0C85A3] border-[rgba(34,218,255,0.3)]' },
  { value: 'absent', label: 'غاب', cls: 'bg-[rgba(211,144,27,0.15)] text-[#9a6a0e] border-[rgba(211,144,27,0.3)]' },
  { value: 'late', label: 'تأخر', cls: 'bg-[rgba(255,202,23,0.2)] text-[#8a6d00] border-[rgba(255,202,23,0.4)]' },
  { value: 'excused', label: 'بعذر', cls: 'bg-[#F0F5FF] text-[#5F6B92] border-[#DFE5F2]' },
];

/** Renewal state next to "paid until" (grace = classes continue for 7 days after paidThrough). */
const PHASE_BADGE: Record<string, { label: string; cls: string }> = {
  due_soon: { label: 'التجديد خلال ٧ أيام', cls: 'bg-[rgba(255,202,23,0.2)] text-[#8a6d00]' },
  grace: { label: 'أيام السماح', cls: 'bg-[rgba(211,144,27,0.15)] text-[#9a6a0e]' },
  paused: { label: 'موقوف', cls: 'bg-[#FDECEC] text-[#B3261E]' },
};

const NO_ID_BADGE = (
  <span className="text-[10px] font-body font-bold text-[#9a2c2c] bg-[rgba(220,53,69,0.12)] border border-[rgba(220,53,69,0.25)] rounded-full px-2 py-0.5 whitespace-nowrap" title="حضور هذا الطفل لا يصل إلى سجل نيلك الرسمي حتى يُدخل رقم هويته">
    ⚠ بلا رقم هوية
  </span>
);

export function RunsTab({ programs }: { programs: any[] }) {
  const params = useAdminSearch();
  const { data, loading, error: loadError, refresh: fetchRuns } = useAdminList<{
    runs: any[]; pagination: AdminPagination;
  }>('/svc/admin/runs', adminListQuery(params, 'r'));
  const runs = data?.runs ?? [];
  const pagination = data?.pagination ?? emptyPagination;
  const rq = params.get('rq') ?? '';
  const rState = pick(params, 'rstate', R_STATE, 'all');
  const rSeats = pick(params, 'rseats', R_SEATS, 'all');
  const rawProg = params.get('rprogram') ?? 'all';
  const rProgram = rawProg;
  const runFiltersOn = !!rq.trim() || rState !== 'all' || rSeats !== 'all' || rProgram !== 'all';
  const clearRunFilters = () => setAdminParams({ rq: null, rstate: null, rseats: null, rprogram: null });
  const [submitting, setSubmitting] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [showTimetable, setShowTimetable] = useState(false);

  // create form
  const [programId, setProgramId] = useState(programs[0]?.id || '');
  const [titleAr, setTitleAr] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [weekday, setWeekday] = useState('0');
  // January 2027 is online only: new groups default to online, 8 seats, no venue.
  const [time, setTime] = useState<string>(NEW_RUN_DEFAULTS.time);
  const [format, setFormat] = useState<string>(NEW_RUN_DEFAULTS.format);
  const [location, setLocation] = useState<string>(NEW_RUN_DEFAULTS.location);
  const [capacity, setCapacity] = useState<string>(NEW_RUN_DEFAULTS.capacity);
  const [price, setPrice] = useState<string>(NEW_RUN_DEFAULTS.monthlyPriceSar);
  // Suggested kit fee for online runs (owner decision Nov 2026: 570 SAR incl. VAT + SMSA delivery).
  const [kitFee, setKitFee] = useState<string>(NEW_RUN_DEFAULTS.kitFeeSar);
  const [meetUrl, setMeetUrl] = useState('');

  // drill-down
  const [openRun, setOpenRun] = useState<any | null>(null);
  const [roster, setRoster] = useState<any[]>([]);
  const [sessions, setSessions] = useState<any[]>([]);
  const [openSession, setOpenSession] = useState<any | null>(null);
  const [attStudents, setAttStudents] = useState<any[]>([]);

  // edit form (run detail)
  const [editing, setEditing] = useState(false);
  const [eTitle, setETitle] = useState('');
  const [eTime, setETime] = useState('');
  const [eCap, setECap] = useState('');
  const [ePrice, setEPrice] = useState('');
  const [eKit, setEKit] = useState('');
  const [eLoc, setELoc] = useState('');
  const [eMeet, setEMeet] = useState('');
  const [saving, setSaving] = useState(false);

  const startEdit = (run: any) => {
    setETitle(run.titleAr || '');
    setETime(run.time);
    setECap(String(run.capacity));
    setEPrice(String(run.monthlyPriceSar));
    setEKit(String(run.kitFeeSar ?? 0));
    setELoc(run.location || '');
    setEMeet(run.meetingUrl || '');
    setEditing(true);
  };

  const saveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    const res = await fetch('/svc/admin/runs', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        id: openRun.id, titleAr: eTitle || null, time: eTime,
        capacity: Number(eCap), monthlyPriceSar: Number(ePrice), location: eLoc || null,
        ...(openRun.format === 'online' ? { meetingUrl: eMeet.trim() || null, kitFeeSar: Number(eKit || 0) } : {}),
      }),
    });
    if (res.ok) {
      const { run } = await res.json();
      setOpenRun({ ...openRun, ...run });
      setEditing(false);
      fetchRuns();
    } else {
      const err = (await res.json().catch(() => ({}))).error;
      alert(
        err === 'capacity_below_enrolled' ? 'لا يمكن تقليل السعة تحت عدد المسجلين الحالي.' :
        err === 'conflict_retry' ? 'تغيّرت بيانات المقاعد أثناء الحفظ — أعد المحاولة.' :
        err === 'bad_url' ? 'رابط الاجتماع غير صالح — يجب أن يبدأ بـ https://' :
        'تأكد من صحة البيانات.',
      );
    }
    setSaving(false);
  };

  const openRoster = async (run: any) => {
    setOpenRun(run);
    setOpenSession(null);
    setEditing(false);
    const res = await fetch(`/svc/admin/roster?runId=${run.id}`);
    if (res.ok) {
      const data = await res.json();
      setRoster(data.roster || []);
      setSessions(data.sessions || []);
    }
  };

  // session links (meeting override + recording)
  const [sMeet, setSMeet] = useState('');
  const [sRec, setSRec] = useState('');
  const [sSaving, setSSaving] = useState(false);

  const openAttendance = async (session: any) => {
    setOpenSession(session);
    setSMeet(session.meetingUrl || '');
    setSRec(session.recordingUrl || '');
    const res = await fetch(`/svc/admin/attendance?sessionId=${session.id}`);
    if (res.ok) setAttStudents((await res.json()).students || []);
  };

  const saveSessionLinks = async (e: React.FormEvent) => {
    e.preventDefault();
    setSSaving(true);
    const res = await fetch('/svc/admin/sessions', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        id: openSession.id,
        ...(openRun.format === 'online' ? { meetingUrl: sMeet.trim() || null } : {}),
        recordingUrl: sRec.trim() || null,
      }),
    });
    if (res.ok) {
      const { session } = await res.json();
      setOpenSession({ ...openSession, ...session });
      setSessions((prev) => prev.map((s) => (s.id === session.id ? { ...s, ...session } : s)));
    } else {
      const err = (await res.json().catch(() => ({}))).error;
      alert(err === 'bad_url' ? 'رابط غير صالح — يجب أن يبدأ بـ https://' : 'تعذّر الحفظ — حاول مجدداً.');
    }
    setSSaving(false);
  };

  // admin national-ID entry/correction (NELC learner identity)
  const [idEditing, setIdEditing] = useState<number | null>(null); // studentId
  const [idValue, setIdValue] = useState('');
  const [idSaving, setIdSaving] = useState(false);

  const saveNationalId = async (studentId: number) => {
    setIdSaving(true);
    const res = await fetch('/svc/admin/roster', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ studentId, nationalId: idValue.trim() || null }),
    });
    if (res.ok) {
      const { student } = await res.json();
      setRoster((prev) => prev.map((r) => (r.student.id === studentId ? { ...r, student: { ...r.student, nationalId: student.nationalId } } : r)));
      setAttStudents((prev) => prev.map((s) => (s.id === studentId ? { ...s, nationalId: student.nationalId } : s)));
      setIdEditing(null);
      setIdValue('');
    } else {
      const err = (await res.json().catch(() => ({}))).error;
      alert(
        err === 'invalid_national_id' ? 'رقم الهوية غير صالح — 10 أرقام تبدأ بـ 1 أو 2.' :
        err === 'national_id_taken' ? 'رقم الهوية مسجّل لطفل آخر.' :
        err === 'national_id_locked' ? 'لا يمكن تغيير رقم الهوية بعد إرسال سجلات تعلم رسمية به.' :
        'تعذّر الحفظ — حاول مجدداً.',
      );
    }
    setIdSaving(false);
  };

  const idCell = (student: { id: number; nationalId?: string | null }) => (
    idEditing === student.id ? (
      <span className="inline-flex items-center gap-2">
        <input
          value={idValue}
          onChange={(e) => setIdValue(e.target.value)}
          className="input-hq font-mono text-xs py-1.5 w-[130px]"
          dir="ltr"
          placeholder="1XXXXXXXXX"
          maxLength={10}
          autoFocus
        />
        <button disabled={idSaving} onClick={() => saveNationalId(student.id)} className="text-xs font-bold text-white bg-[#1C54CB] px-3 py-1.5 rounded-lg disabled:opacity-60">
          {idSaving ? '…' : 'حفظ'}
        </button>
        <button onClick={() => { setIdEditing(null); setIdValue(''); }} className="text-xs font-bold text-[#5F6B92]">إلغاء</button>
      </span>
    ) : student.nationalId ? (
      <span className="inline-flex items-center gap-2">
        <span className="font-mono text-xs text-[#101A38]" dir="ltr">{student.nationalId}</span>
        <button onClick={() => { setIdEditing(student.id); setIdValue(student.nationalId || ''); }} className="text-[11px] font-bold text-[#1C54CB]">تعديل</button>
      </span>
    ) : (
      <span className="inline-flex items-center gap-2">
        {NO_ID_BADGE}
        <button onClick={() => { setIdEditing(student.id); setIdValue(''); }} className="text-[11px] font-bold text-[#1C54CB]">إدخال</button>
      </span>
    )
  );

  const mark = async (studentId: number, status: string) => {
    setAttStudents((prev) => prev.map((s) => (s.id === studentId ? { ...s, status } : s)));
    const res = await fetch('/svc/admin/attendance', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sessionId: openSession.id, studentId, status }),
    });
    if (!res.ok) openAttendance(openSession);
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    const res = await fetch('/svc/admin/runs', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        programId: Number(programId), titleAr: titleAr || null, startDate, endDate,
        weekday: Number(weekday), time, format,
        location: format === 'in_person' ? location : null,
        meetingUrl: format === 'online' ? meetUrl.trim() || null : null,
        capacity: Number(capacity), monthlyPriceSar: Number(price),
        kitFeeSar: format === 'online' ? Number(kitFee || 0) : 0,
      }),
    });
    if (res.ok) {
      setShowForm(false);
      setTitleAr('');
      setMeetUrl('');
      // A new run is at the start of the ID-ordered list.
      setAdminParams({ rq: null, rstate: null, rseats: null, rprogram: null, rcursor: null });
      await fetchRuns();
    } else {
      const err = (await res.json().catch(() => ({}))).error;
      alert(
        err === 'no_sessions_in_range' ? 'لا توجد جلسات ضمن الفترة المحددة — تحقق من التواريخ واليوم.' :
        err === 'bad_url' ? 'رابط الاجتماع غير صالح — يجب أن يبدأ بـ https://' :
        'تأكد من صحة البيانات.',
      );
    }
    setSubmitting(false);
  };

  const toggleActive = async (run: any) => {
    const res = await fetch('/svc/admin/runs', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: run.id, active: !run.active }),
    });
    if (!res.ok) alert('تعذّر تغيير الحالة — حاول مجدداً.');
    await fetchRuns();
  };

  const visibleRuns = runs;

  /* ——— attendance screen ——— */
  if (openRun && openSession) {
    return (
      <div className="space-y-6">
        <button onClick={() => setOpenSession(null)} className="text-[#1C54CB] font-bold flex items-center gap-2">→ رجوع إلى الدفعة</button>
        <div className="bg-white p-6 rounded-[24px] border border-[#DFE5F2] shadow-[0_8px_30px_rgba(7,17,42,0.04)]">
          <h2 className="text-xl font-display font-bold text-[#101A38]">تحضير جلسة {fmtDate(openSession.date)}</h2>
          <p className="text-sm text-[#5F6B92] mt-1"><bdi>{programName(openRun.program)}</bdi> · {WEEKDAYS_AR[openRun.weekday]} {openRun.time}</p>
          <form onSubmit={saveSessionLinks} className="grid grid-cols-1 sm:grid-cols-2 gap-4 mt-5 pt-5 border-t border-[#DFE5F2]">
            {openRun.format === 'online' && (
              <div>
                <label className="block text-[13px] font-bold text-[#5F6B92] mb-2">رابط اجتماع خاص بهذه الجلسة (يتجاوز رابط الدفعة — اختياري)</label>
                <input type="url" value={sMeet} onChange={(e) => setSMeet(e.target.value)} className="input-hq font-mono text-sm" dir="ltr" placeholder={openRun.meetingUrl || NEW_RUN_DEFAULTS.meetingUrlPlaceholder} />
              </div>
            )}
            <div>
              <label className="block text-[13px] font-bold text-[#5F6B92] mb-2">رابط تسجيل الحصة (يظهر للأهالي بعد الجلسة)</label>
              <input type="url" value={sRec} onChange={(e) => setSRec(e.target.value)} className="input-hq font-mono text-sm" dir="ltr" placeholder="https://..." />
            </div>
            <div className="sm:col-span-2 flex justify-end">
              <button disabled={sSaving} type="submit" className="bg-[#1C54CB] text-white px-6 py-2.5 rounded-xl font-display font-bold shadow-[0_4px_0_#11388E] disabled:opacity-70">
                {sSaving ? 'جاري الحفظ…' : 'حفظ الروابط'}
              </button>
            </div>
          </form>
        </div>
        <div className="space-y-3">
          {attStudents.map((s) => (
            <div key={s.id} className="bg-white p-4 rounded-2xl border border-[#DFE5F2] flex flex-col sm:flex-row sm:items-center gap-3">
              <div className="flex-1">
                <div className="font-display font-bold text-[#101A38]">
                  {s.firstName}
                  {s.makeup && <span className="text-[10px] font-body font-bold text-[#0e7a94] bg-[rgba(34,218,255,0.15)] rounded-full px-2 py-0.5 mr-2">تعويض</span>}
                </div>
                {!s.nationalId && <div className="mt-1">{idCell(s)}</div>}
              </div>
              <div className="flex gap-2 flex-wrap">
                {ATT_OPTIONS.map((o) => (
                  <button
                    key={o.value}
                    onClick={() => mark(s.id, o.value)}
                    className={`px-4 py-2.5 rounded-xl text-sm font-bold border-2 transition-all ${
                      s.status === o.value ? o.cls + ' scale-105' : 'bg-white text-[#5F6B92] border-[#DFE5F2]'
                    }`}
                  >
                    {o.label}
                  </button>
                ))}
              </div>
            </div>
          ))}
          {attStudents.length === 0 && <div className="text-center py-12 text-[#5F6B92] font-bold bg-white rounded-2xl border border-[#DFE5F2]">لا يوجد طلاب مسجلون في هذه الدفعة.</div>}
        </div>
      </div>
    );
  }

  /* ——— run detail (roster + sessions) ——— */
  if (openRun) {
    return (
      <div className="space-y-6">
        <button onClick={() => setOpenRun(null)} className="text-[#1C54CB] font-bold flex items-center gap-2">→ رجوع إلى الدفعات</button>
        <div className="bg-white p-6 rounded-[24px] border border-[#DFE5F2] shadow-[0_8px_30px_rgba(7,17,42,0.04)]">
          <div className="flex items-start justify-between gap-4 flex-wrap">
            <div>
              <h2 className="text-2xl font-display font-bold text-[#101A38]"><bdi>{programName(openRun.program)}</bdi> · {WEEKDAYS_AR[openRun.weekday]} {openRun.time}</h2>
              <p className="text-sm text-[#5F6B92] mt-1">{openRun.titleAr ? `${openRun.titleAr} · ` : ''}{openRun.format === 'in_person' ? 'حضوري' : 'أونلاين عبر Google Meet'}{openRun.format === 'in_person' && openRun.location ? ` · ${openRun.location}` : ''} · السعة {openRun.capacity} · {openRun.monthlyPriceSar} ر.س/شهر{openRun.format === 'online' ? ` · الطقم ${openRun.kitFeeSar ?? 0} ر.س` : ''}</p>
            </div>
            <button onClick={() => (editing ? setEditing(false) : startEdit(openRun))} className="text-[#1C54CB] font-bold text-sm bg-[#F0F5FF] px-4 py-2 rounded-xl hover:bg-[#E0EBFF] transition-colors">
              {editing ? 'إلغاء' : 'تعديل الدفعة'}
            </button>
          </div>
          {editing && (
            <form onSubmit={saveEdit} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 mt-5 pt-5 border-t border-[#DFE5F2]">
              <div>
                <label className="block text-[13px] font-bold text-[#5F6B92] mb-2">اسم الدفعة</label>
                <input value={eTitle} onChange={(e) => setETitle(e.target.value)} className="input-hq" />
              </div>
              <div>
                <label className="block text-[13px] font-bold text-[#5F6B92] mb-2">الوقت</label>
                <input type="time" value={eTime} onChange={(e) => setETime(e.target.value)} className="input-hq font-mono text-center" dir="ltr" required />
              </div>
              <div>
                <label className="block text-[13px] font-bold text-[#5F6B92] mb-2">السعة</label>
                <input type="number" value={eCap} onChange={(e) => setECap(e.target.value)} className="input-hq font-mono text-center" min="1" max="100" required />
              </div>
              <div>
                <label className="block text-[13px] font-bold text-[#5F6B92] mb-2">السعر الشهري (ر.س)</label>
                <input type="number" value={ePrice} onChange={(e) => setEPrice(e.target.value)} className="input-hq font-mono text-center" min="0" required />
              </div>
              {showsLocationField(openRun.format) && (
                <div>
                  <label className="block text-[13px] font-bold text-[#5F6B92] mb-2">الموقع</label>
                  <input value={eLoc} onChange={(e) => setELoc(e.target.value)} className="input-hq" />
                </div>
              )}
              {openRun.format === 'online' && (
                <div>
                  <label className="block text-[13px] font-bold text-[#5F6B92] mb-2">رسوم الطقم — مرة واحدة مع الشهر الأول (ر.س)</label>
                  <input type="number" value={eKit} onChange={(e) => setEKit(e.target.value)} className="input-hq font-mono text-center" min="0" max="10000" required />
                </div>
              )}
              {openRun.format === 'online' && (
                <div className="sm:col-span-2">
                  <label className="block text-[13px] font-bold text-[#5F6B92] mb-2">رابط الحصة (Google Meet)</label>
                  <input type="url" value={eMeet} onChange={(e) => setEMeet(e.target.value)} className="input-hq font-mono text-sm" dir="ltr" placeholder={NEW_RUN_DEFAULTS.meetingUrlPlaceholder} />
                </div>
              )}
              <div className="flex items-end">
                <button disabled={saving} type="submit" className="w-full bg-[#1C54CB] text-white px-6 py-3 rounded-xl font-display font-bold shadow-[0_4px_0_#11388E] disabled:opacity-70">
                  {saving ? 'جاري الحفظ…' : 'حفظ التعديلات'}
                </button>
              </div>
            </form>
          )}
        </div>

        <div className="bg-white rounded-[24px] border border-[#DFE5F2] overflow-hidden">
          <div className="p-5 border-b border-[#DFE5F2] font-display font-bold text-[#101A38]">الطلاب المسجلون ({roster.length})</div>
          <div className="overflow-x-auto">
          <table className="data-table">
            <thead><tr><th>الطالب</th><th>رقم الهوية</th><th>ولي الأمر</th><th>الهاتف</th><th>الاشتراك</th><th>مدفوع حتى</th><th>الطقم</th><th>الحالة</th></tr></thead>
            <tbody>
              {roster.map((r) => (
                <tr key={r.enrollmentId}>
                  <td data-label="الطالب" className="font-display font-bold text-[#101A38]">{r.student.firstName} <span className="text-xs text-[#5F6B92] font-body">({r.student.birthYear})</span></td>
                  <td data-label="رقم الهوية">{idCell(r.student)}</td>
                  <td data-label="ولي الأمر" className="text-sm font-bold text-[#5F6B92]">{r.student.parentName || '-'}</td>
                  <td data-label="الهاتف" className="font-mono text-xs" dir="ltr">{r.student.phone}</td>
                  <td data-label="الاشتراك" className="font-mono text-sm font-bold text-[#101A38]">
                    {Math.round(r.monthlyPriceSar * (100 - r.discountPct)) / 100} ر.س
                    {r.discountPct > 0 && <span className="text-[10px] text-[#8a6d00] bg-[rgba(255,202,23,0.2)] rounded-full px-2 py-0.5 mr-1">-{r.discountPct}٪</span>}
                  </td>
                  <td data-label="مدفوع حتى" data-testid={`roster-paid-${r.enrollmentId}`}>
                    <span className="font-mono text-sm font-bold text-[#101A38]" dir="ltr">{r.paidThrough ? fmtDate(r.paidThrough) : '—'}</span>
                    {PHASE_BADGE[r.phase] && <span className={`block w-fit mt-1 text-[11px] font-bold rounded-full px-2 py-0.5 ${PHASE_BADGE[r.phase].cls}`}>{PHASE_BADGE[r.phase].label}</span>}
                  </td>
                  <td data-label="الطقم" data-testid={`roster-kit-${r.enrollmentId}`} className="text-sm font-bold text-[#5F6B92]">
                    {kitStatusLabel(r.kit?.status)}
                    {r.kit?.trackingNumber && <span className="block font-mono text-[11px]" dir="ltr">{r.kit.trackingNumber}</span>}
                  </td>
                  <td data-label="الحالة">
                    <span className={`status-badge ${r.status === 'active' ? 'enrolled' : 'new'}`}>{r.status === 'active' ? 'نشط' : r.status === 'paused' ? (r.seatReleased ? 'موقوف · المقعد مُحرَّر' : 'موقوف') : 'معلق'}</span>
                    {r.familyId && (
                      <button type="button" className="adm-link block mt-1 text-xs" onClick={() => setAdminParams({ tab: 'families', fam: String(r.familyId), fq: null }, 'push')}>ملف العائلة</button>
                    )}
                  </td>
                </tr>
              ))}
              {roster.length === 0 && <tr><td colSpan={8} className="text-center py-12 text-[#5F6B92] font-bold">لا يوجد مسجلون بعد.</td></tr>}
            </tbody>
          </table>
          </div>
        </div>

        <div className="bg-white rounded-[24px] border border-[#DFE5F2] overflow-hidden">
          <div className="p-5 border-b border-[#DFE5F2] font-display font-bold text-[#101A38]">الجلسات ({sessions.length}) — اضغط جلسة للتحضير</div>
          <div className="p-4 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
            {sessions.map((s, i) => {
              const past = new Date(s.date) <= new Date();
              return (
                <button
                  key={s.id}
                  onClick={() => openAttendance(s)}
                  className={`p-3 rounded-xl border-2 text-center transition-all hover:border-[#1C54CB] ${past ? 'bg-[#F0F5FF] border-[#DFE5F2]' : 'bg-white border-dashed border-[#DFE5F2]'}`}
                >
                  <div className="text-[10px] font-mono text-[#5F6B92]">جلسة {i + 1}</div>
                  <div className="font-mono text-sm font-bold text-[#101A38]" dir="ltr">{fmtDate(s.date)}</div>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    );
  }

  /* ——— runs list ——— */
  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 bg-white p-6 sm:p-8 rounded-[24px] shadow-[0_8px_30px_rgba(7,17,42,0.04)] border border-[#DFE5F2]">
        <div>
          <h2 className="text-3xl font-display font-bold text-[#101A38]">الدفعات الشهرية</h2>
          <p className="text-sm text-[#5F6B92] mt-1 font-medium">إنشاء دفعة يولّد جلساتها الأسبوعية تلقائياً</p>
        </div>
        <div className="flex flex-wrap gap-3 items-start">
          <MeetLinksButton onDone={fetchRuns} />
          <button onClick={() => { setShowTimetable(!showTimetable); setShowForm(false); }} className="px-6 py-3 rounded-xl font-display font-bold border-2" style={{ borderColor: '#7C3AED', color: '#7C3AED', background: '#FFFEFA' }}>
            {showTimetable ? 'إغلاق الجدول' : '+ جدول كامل'}
          </button>
          <button onClick={() => { setShowForm(!showForm); setShowTimetable(false); }} className="bg-[#1C54CB] text-white px-6 py-3 rounded-xl font-display font-bold shadow-[0_4px_0_#11388E] hover:translate-y-[-2px] hover:shadow-[0_6px_0_#11388E] transition-all">
            {showForm ? 'إغلاق' : '+ دفعة جديدة'}
          </button>
        </div>
      </div>

      {showTimetable && <TimetableBuilder programs={programs} onCreated={fetchRuns} />}

      {showForm && (
        <form onSubmit={handleCreate} className="bg-white p-6 sm:p-8 rounded-[24px] border border-[#DFE5F2] grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5">
          <div className="lg:col-span-2">
            <label className="block text-[13px] font-bold text-[#5F6B92] mb-2">البرنامج</label>
            <select value={programId} onChange={(e) => setProgramId(e.target.value)} className="input-hq">
              {programs.map((p) => <option key={p.id} value={p.id}>{programName(p)}</option>)}
            </select>
          </div>
          <div className="lg:col-span-2">
            <label className="block text-[13px] font-bold text-[#5F6B92] mb-2">اسم الدفعة (اختياري)</label>
            <input value={titleAr} onChange={(e) => setTitleAr(e.target.value)} className="input-hq" placeholder="مثال: دفعة يناير ٢٠٢٧" />
          </div>
          <div>
            <label className="block text-[13px] font-bold text-[#5F6B92] mb-2">من تاريخ</label>
            <input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} className="input-hq font-mono" dir="ltr" required />
          </div>
          <div>
            <label className="block text-[13px] font-bold text-[#5F6B92] mb-2">إلى تاريخ</label>
            <input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} className="input-hq font-mono" dir="ltr" required />
          </div>
          <div>
            <label className="block text-[13px] font-bold text-[#5F6B92] mb-2">اليوم</label>
            <select value={weekday} onChange={(e) => setWeekday(e.target.value)} className="input-hq">
              {WEEKDAYS_AR.map((d, i) => <option key={i} value={i}>{d}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-[13px] font-bold text-[#5F6B92] mb-2">الوقت</label>
            <input type="time" value={time} onChange={(e) => setTime(e.target.value)} className="input-hq font-mono text-center" dir="ltr" required />
          </div>
          <div>
            <label className="block text-[13px] font-bold text-[#5F6B92] mb-2">النوع</label>
            <select value={format} onChange={(e) => setFormat(e.target.value)} className="input-hq" data-testid="select-new-run-format">
              <option value="online">أونلاين (Google Meet)</option>
              <option value="in_person">حضوري</option>
            </select>
          </div>
          <div>
            <label className="block text-[13px] font-bold text-[#5F6B92] mb-2">السعة</label>
            <input type="number" value={capacity} onChange={(e) => setCapacity(e.target.value)} className="input-hq font-mono text-center" min="1" max="100" required />
          </div>
          <div>
            <label className="block text-[13px] font-bold text-[#5F6B92] mb-2">السعر الشهري (ر.س)</label>
            <input type="number" value={price} onChange={(e) => setPrice(e.target.value)} className="input-hq font-mono text-center" min="0" required />
          </div>
          {showsLocationField(format) && (
            <div className="lg:col-span-3">
              <label className="block text-[13px] font-bold text-[#5F6B92] mb-2">الموقع (اختياري)</label>
              <input value={location} onChange={(e) => setLocation(e.target.value)} className="input-hq" placeholder="مثال: مدرسة أطياف، حي الصحافة..." />
            </div>
          )}
          {format === 'online' && (
            <div>
              <label className="block text-[13px] font-bold text-[#5F6B92] mb-2">رسوم الطقم — مرة واحدة (ر.س)</label>
              <input type="number" value={kitFee} onChange={(e) => setKitFee(e.target.value)} className="input-hq font-mono text-center" min="0" max="10000" required />
              <p className="text-xs text-[#5F6B92] mt-1">تُضاف للشهر الأول لكل طفل جديد، شاملة الضريبة والتوصيل (بدون خصم إخوة)</p>
            </div>
          )}
          {format === 'online' && (
            <div className="lg:col-span-3">
              <label className="block text-[13px] font-bold text-[#5F6B92] mb-2">رابط الحصة (Google Meet — اختياري، أو من زر «روابط Meet للدفعات»)</label>
              <input type="url" value={meetUrl} onChange={(e) => setMeetUrl(e.target.value)} className="input-hq font-mono text-sm" dir="ltr" placeholder={NEW_RUN_DEFAULTS.meetingUrlPlaceholder} />
            </div>
          )}
          <div className="lg:col-span-4 flex justify-end">
            <button disabled={submitting} type="submit" className="w-full sm:w-auto bg-[#1C54CB] text-white px-8 py-3.5 rounded-xl font-display font-bold text-lg shadow-[0_4px_0_#11388E] disabled:opacity-70">
              {submitting ? 'جاري الإنشاء…' : 'إنشاء الدفعة وتوليد الجلسات'}
            </button>
          </div>
        </form>
      )}

      <div className="adm-filters" role="search" aria-label="تصفية الدفعات">
        <label className="adm-field grow">
          <span>بحث</span>
          <input type="search" value={rq} maxLength={200} placeholder="البرنامج أو اسم الدفعة أو الموقع" onChange={(e) => setAdminParams({ rq: e.target.value })} data-testid="input-runs-search" />
        </label>
        <label className="adm-field">
          <span>البرنامج</span>
          <select value={rProgram} onChange={(e) => setAdminParams({ rprogram: e.target.value })} data-testid="select-runs-program">
            <option value="all">كل البرامج</option>
            {programs.map((p) => <option key={p.id} value={String(p.id)}>{programName(p)}</option>)}
          </select>
        </label>
        <label className="adm-field">
          <span>الحالة</span>
          <select value={rState} onChange={(e) => setAdminParams({ rstate: e.target.value })} data-testid="select-runs-state">
            <option value="all">الكل</option>
            <option value="active">نشطة</option>
            <option value="inactive">موقفة</option>
          </select>
        </label>
        <label className="adm-field">
          <span>المقاعد</span>
          <select value={rSeats} onChange={(e) => setAdminParams({ rseats: e.target.value })} data-testid="select-runs-seats">
            <option value="all">الكل</option>
            <option value="available">بها مقاعد متاحة</option>
            <option value="full">ممتلئة</option>
          </select>
        </label>
        <div className="adm-count" role="status" aria-live="polite" data-testid="text-runs-count">{loadError ? 'تعذّر تحديث الأعداد' : loading ? 'جارٍ التحميل…' : `${pagination.matching} من ${pagination.total} دفعة · المعروض ${visibleRuns.length}`}</div>
        {runFiltersOn && <button type="button" className="adm-btn line" onClick={clearRunFilters} data-testid="button-runs-clear">مسح التصفية</button>}
      </div>
      <AdminPaging page={pagination} prefix="r" busy={loading && !loadError} refresh={() => void fetchRuns()} />
      {loadError && <div className="adm-state err" role="alert" data-testid={data ? 'status-runs-refresh-error' : 'status-runs-error'}>تعذّر تحديث القائمة؛ المعروض إن وجد آخر نسخة محمّلة. <button type="button" className="adm-link" onClick={() => void fetchRuns()}>إعادة المحاولة</button></div>}

      <div className="bg-white rounded-[24px] border border-[#DFE5F2] overflow-x-auto shadow-[0_8px_30px_rgba(7,17,42,0.04)]">
        <table className="data-table">
          <thead><tr><th>البرنامج / الدفعة</th><th>الجدول</th><th>الفترة</th><th>المسجلون</th><th>المقاعد</th><th>السعر</th><th>الحالة</th><th>إجراءات</th></tr></thead>
          <tbody>
            {visibleRuns.map((r) => (
              <tr key={r.id} data-testid={`row-run-${r.id}`} className={!r.active ? 'opacity-60 bg-[#F7FAFF]' : ''}>
                <td data-label="البرنامج">
                  <div className="font-display font-bold text-[15px]" style={{ color: r.program?.color || '#1C54CB' }}><bdi>{programName(r.program)}</bdi></div>
                  <div className="text-xs text-[#5F6B92] mt-0.5">{r.titleAr || '-'}</div>
                </td>
                <td data-label="الجدول" className="text-sm font-bold text-[#101A38]"><span className="whitespace-nowrap">{WEEKDAYS_AR[r.weekday]} <span className="font-mono">{r.time}</span></span></td>
                <td data-label="الفترة" className="font-mono text-xs text-[#5F6B92]"><span dir="ltr">{fmtDate(r.startDate)} → {fmtDate(r.endDate)}</span></td>
                <td data-label="المسجلون" className="font-mono text-sm font-bold text-[#1C54CB]">{r._count?.enrollments ?? 0}</td>
                <td data-label="المقاعد" className="font-mono text-sm font-bold text-[#101A38]">{r.capacity - r.seatsLeft}/{r.capacity}</td>
                <td data-label="السعر" className="font-mono text-sm font-bold text-[#101A38]">{r.monthlyPriceSar}</td>
                <td data-label="الحالة">
                  <button onClick={() => toggleActive(r)} className={`text-xs font-bold px-3 py-1.5 rounded-lg border ${r.active ? 'bg-[rgba(28,84,203,0.1)] text-[#1C54CB] border-[rgba(28,84,203,0.2)]' : 'bg-[#F7FAFF] text-[#5F6B92] border-[#DFE5F2]'}`}>
                    {r.active ? 'نشطة' : 'موقفة'}
                  </button>
                </td>
                <td data-label="إجراءات">
                  <button onClick={() => openRoster(r)} className="text-[#1C54CB] font-bold text-sm bg-[#F0F5FF] px-4 py-2 rounded-xl hover:bg-[#E0EBFF] transition-colors">
                    الطلاب والتحضير
                  </button>
                </td>
              </tr>
            ))}
            {!loading && !loadError && pagination.total === 0 && <tr><td colSpan={8} className="text-center py-16 text-[#5F6B92] font-bold" data-testid="empty-runs">لا توجد دفعات.</td></tr>}
            {!loading && !loadError && pagination.total > 0 && visibleRuns.length === 0 && (
              <tr><td colSpan={8} className="text-center py-12" data-testid="empty-runs-filtered">
                <b>لا توجد دفعات في هذه الصفحة.</b>{' '}
                <button type="button" className="adm-link" onClick={clearRunFilters} data-testid="button-runs-clear-empty">مسح التصفية</button>
              </td></tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
