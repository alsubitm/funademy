'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { KiteMark } from '@/components/brand/FunAdemyMark';
import { TextsView } from './TextsView';
import { ReviewsView } from './ReviewsView';
import { ProgramsView } from './ProgramsView';
import { MediaSeoView } from './MediaSeoView';
import { GoogleAdsImportCard } from './GoogleAdsImportCard';
import { setAdminParams, useAdminParam } from '@/components/admin/useAdminQuery';
import { BookingsTab } from '@/components/admin/BookingsTab';
import { SlotsTab } from '@/components/admin/SlotsTab';
import { ContentTab } from '@/components/admin/ContentTab';
import { BlogTab } from '@/components/admin/BlogTab';
import { BricksTab } from '@/components/admin/BricksTab';
import { RunsTab } from '@/components/admin/RunsTab';
import { ProgressTab } from '@/components/admin/ProgressTab';
import { KpisTab } from '@/components/admin/KpisTab';
import { MakeupTab } from '@/components/admin/MakeupTab';
import { PaymentsTab } from '@/components/admin/PaymentsTab';
import { RenewalsTab } from '@/components/admin/RenewalsTab';
import { FamiliesTab } from '@/components/admin/FamiliesTab';
import { KitsTab } from '@/components/admin/KitsTab';
import CurriculumTab from '@/components/admin/CurriculumTab';
import { NelcTab } from '@/components/admin/NelcTab';
import { SupportTab } from '@/components/admin/SupportTab';
import { InstructorsTab } from '@/components/admin/InstructorsTab';
import { TeamTab } from '@/components/admin/TeamTab';

type OwnerTab = 'dashboard' | 'settings' | 'texts' | 'programs' | 'media' | 'reviews' | 'log';
type Tab = OwnerTab | 'team' | 'instructors' | 'families' | 'bookings' | 'renewals' | 'runs' | 'makeup' | 'payments' | 'kits'
  | 'progress' | 'curriculum' | 'nelc' | 'content' | 'kpis' | 'slots' | 'blog' | 'bricks' | 'support';

/** Every section of the owner panel, grouped. The admin sections reuse the admin panel's own screens. */
const GROUPS: { id: string; label: string; tabs: { id: Tab; label: string }[] }[] = [
  { id: 'owner', label: 'الموقع', tabs: [
    { id: 'dashboard', label: 'الأرقام' }, { id: 'settings', label: 'إعدادات الموقع' }, { id: 'texts', label: 'النصوص' },
    { id: 'programs', label: 'البرامج' }, { id: 'media', label: 'الصور وجوجل' }, { id: 'reviews', label: 'آراء الأهالي' },
    { id: 'log', label: 'سجل التغييرات' },
  ] },
  { id: 'users', label: 'المستخدمون', tabs: [
    { id: 'families', label: 'الأهالي والأطفال' }, { id: 'instructors', label: 'المدرّبون' }, { id: 'team', label: 'الموظفون' },
  ] },
  { id: 'ops', label: 'العمليات', tabs: [
    { id: 'bookings', label: 'الحجوزات' }, { id: 'renewals', label: 'التجديدات' }, { id: 'runs', label: 'الدفعات' },
    { id: 'makeup', label: 'التعويض' }, { id: 'payments', label: 'المدفوعات' }, { id: 'kits', label: 'الأطقم' },
  ] },
  { id: 'learning', label: 'التعلّم', tabs: [
    { id: 'progress', label: 'التقدم' }, { id: 'curriculum', label: 'المناهج' }, { id: 'nelc', label: 'نيلك' }, { id: 'content', label: 'المحتوى' },
  ] },
  { id: 'reports', label: 'التقارير والمدونة', tabs: [
    { id: 'kpis', label: 'المؤشرات' }, { id: 'slots', label: 'المواعيد' }, { id: 'blog', label: 'المدونة' },
    { id: 'bricks', label: 'الوطن' }, { id: 'support', label: 'الدعم' },
  ] },
];
const ALL_TABS = GROUPS.flatMap((g) => g.tabs.map((t) => t.id));
type ProgramOption = { id: number; nameAr: string; nameEn: string };
type Period = { salesSar: number; payments: number; refundsSar: number; trialBookings: number; trialsAttended: number; newFamilies: number };
type Dashboard = {
  generatedAt: string;
  periods: { today: Period; week: Period; month: Period };
  students: { active: number; activeEnrollments: number; monthlyRecurringSar: number };
  renewals: { dueSoon: number; grace: number; paused: number };
  seats: { total: number; filled: number; filledPct: number; activeGroups: number };
  kitsToShip: number;
  openSupport: number;
  trialToEnrolledPctThisMonth: number | null;
  sources: { source: string | null; label: string; paid: boolean; bookings: number; attended: number; enrolled: number }[];
};
type Setting = {
  key: string; group: string; label: string; help: string | null; kind: string; min: number | null; max: number | null;
  options?: { value: string; label: string }[] | null;
  value: string | number | boolean; default: string | number | boolean; changedAt: string | null;
};
type Group = { id: string; label: string; help: string };
type LogEntry = { id: number; at: string; actor: string; action: string; target: string; label: string | null; before: unknown; after: unknown };

const sar = (n: number) => `${n.toLocaleString('en-US')} ر.س`;
const fmtWhen = (iso: string) => new Date(iso).toLocaleString('ar-SA-u-nu-latn', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Riyadh' });
const show = (v: unknown) => {
  const s = v === true ? 'مفعّل' : v === false ? 'موقوف' : v === '' || v == null ? '(فارغ)' : Array.isArray(v) ? v.join(' · ')
    : typeof v === 'object' ? Object.values(v as Record<string, unknown>).filter((x) => x != null && x !== '').join(' · ') : String(v);
  return s.length > 160 ? `${s.slice(0, 160)}…` : s;
};

async function getJson<T>(url: string): Promise<T | null> {
  const res = await fetch(url, { cache: 'no-store', credentials: 'include' }).catch(() => null);
  if (res?.status === 401) { window.location.reload(); return null; }
  if (!res?.ok) return null;
  return res.json();
}

export function OwnerPanel({ programs }: { programs: ProgramOption[] }) {
  const [tab] = useAdminParam<Tab>('tab', ALL_TABS, 'dashboard');
  const group = GROUPS.find((g) => g.tabs.some((t) => t.id === tab)) ?? GROUPS[0];
  const go = (id: Tab) => {
    if (id === tab) return;
    // Families opens on its search, not on the last family profile.
    setAdminParams({ tab: id === 'dashboard' ? null : id, fam: null }, 'push');
    window.scrollTo({ top: 0 });
  };
  const logout = async () => {
    await fetch('/svc/owner/login', { method: 'DELETE' }).catch(() => null);
    window.location.reload();
  };
  const ownerView = GROUPS[0].tabs.some((t) => t.id === tab);
  return (
    <div className="min-h-[100dvh] bg-[#F6F3FF]" dir="rtl">
      <header className="sticky top-0 z-20 bg-[#101A38] text-white">
        <div className="max-w-6xl mx-auto px-4 py-3 flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#6B3FD1] flex items-center justify-center"><KiteMark size={26} dark full={false} /></div>
          <div className="flex-1">
            <div className="font-display font-bold text-lg leading-tight">لوحة المالك</div>
            <div className="text-xs text-white/60">كل شيء في مكان واحد: الموقع والمستخدمون والعمليات</div>
          </div>
          <button onClick={logout} className="text-xs font-bold text-white/80 border border-white/20 rounded-lg px-3 py-2" data-testid="button-owner-logout">خروج</button>
        </div>
        <nav className="max-w-6xl mx-auto px-3 pb-2 flex gap-2 overflow-x-auto" aria-label="مجموعات لوحة المالك">
          {GROUPS.map((g) => (
            <button key={g.id} onClick={() => go(g.tabs[0].id)} aria-current={group.id === g.id ? 'true' : undefined}
              className={`px-4 py-2 rounded-full text-sm font-bold whitespace-nowrap ${group.id === g.id ? 'bg-[#FFCA17] text-[#101A38]' : 'bg-white/10 text-white/80'}`}
              data-testid={`group-owner-${g.id}`}>{g.label}</button>
          ))}
        </nav>
        <nav className="max-w-6xl mx-auto px-2 flex gap-1 overflow-x-auto border-t border-white/10" aria-label={`أقسام ${group.label}`}>
          {group.tabs.map((t) => (
            <button key={t.id} onClick={() => go(t.id)} aria-current={tab === t.id ? 'page' : undefined}
              className={`px-4 py-3 text-sm font-bold whitespace-nowrap border-b-4 ${tab === t.id ? 'border-[#FFCA17] text-white' : 'border-transparent text-white/60'}`}
              data-testid={`tab-owner-${t.id}`}>{t.label}</button>
          ))}
        </nav>
      </header>
      <main className={`${ownerView ? 'max-w-5xl' : 'max-w-6xl'} mx-auto px-4 py-6`}>
        {!ownerView && (
          <div className="adm-bp">
            {/* Admin screens expect the admin layout's content wrapper; drop its sidebar spacing here. */}
            <div className="admin-content" style={{ margin: 0, padding: 0, minHeight: 'auto' }}>
              {tab === 'families' && <FamiliesTab canManage />}
              {tab === 'instructors' && <InstructorsTab canManage />}
              {tab === 'team' && <TeamTab myStaffId={null} />}
              {tab === 'bookings' && <BookingsTab />}
              {tab === 'renewals' && <RenewalsTab />}
              {tab === 'runs' && <RunsTab programs={programs} />}
              {tab === 'makeup' && <MakeupTab />}
              {tab === 'payments' && <PaymentsTab />}
              {tab === 'kits' && <KitsTab />}
              {tab === 'progress' && <ProgressTab />}
              {tab === 'curriculum' && <CurriculumTab />}
              {tab === 'nelc' && <NelcTab />}
              {tab === 'content' && <ContentTab />}
              {tab === 'kpis' && <KpisTab />}
              {tab === 'slots' && <SlotsTab programs={programs} />}
              {tab === 'blog' && <BlogTab />}
              {tab === 'bricks' && <BricksTab />}
              {tab === 'support' && <SupportTab />}
            </div>
          </div>
        )}
        {tab === 'dashboard' && <DashboardView />}
        {tab === 'settings' && <SettingsView />}
        {tab === 'texts' && <TextsView />}
        {tab === 'programs' && <ProgramsView />}
        {tab === 'media' && <MediaSeoView />}
        {tab === 'reviews' && <ReviewsView />}
        {tab === 'log' && <LogView />}
      </main>
    </div>
  );
}

function Stat({ label, value, sub, tone = 'navy', testid }: { label: string; value: string; sub?: string; tone?: 'navy' | 'green' | 'amber' | 'red'; testid?: string }) {
  const color = { navy: 'text-[#101A38]', green: 'text-[#178A5B]', amber: 'text-[#B76E00]', red: 'text-[#C2362B]' }[tone];
  return (
    <div className="bg-white rounded-2xl border border-[#E4DCFA] p-4" data-testid={testid}>
      <div className="text-xs font-bold text-[#5F6B92]">{label}</div>
      <div className={`text-2xl font-display font-bold mt-1 ${color}`}>{value}</div>
      {sub && <div className="text-xs text-[#5F6B92] mt-1">{sub}</div>}
    </div>
  );
}

function DashboardView() {
  const [d, setD] = useState<Dashboard | null>(null);
  const [err, setErr] = useState(false);
  const [period, setPeriod] = useState<'today' | 'week' | 'month'>('month');
  const load = useCallback(async () => {
    setErr(false);
    const r = await getJson<Dashboard>('/svc/owner/dashboard');
    if (r) setD(r); else setErr(true);
  }, []);
  useEffect(() => { load(); }, [load]);

  if (err) return <p role="alert" className="p-4 rounded-xl bg-[#FBE7E5] text-[#C2362B] font-bold">تعذّر تحميل الأرقام. <button onClick={load} className="underline">إعادة المحاولة</button></p>;
  if (!d) return <p className="text-[#5F6B92]">جارٍ التحميل…</p>;
  const p = d.periods[period];
  const periodLabel = { today: 'اليوم', week: 'آخر ٧ أيام', month: 'هذا الشهر' }[period];
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-2" role="group" aria-label="الفترة">
        {(['today', 'week', 'month'] as const).map((k) => (
          <button key={k} onClick={() => setPeriod(k)} aria-pressed={period === k}
            className={`px-4 py-2 rounded-full text-sm font-bold border ${period === k ? 'bg-[#6B3FD1] text-white border-[#6B3FD1]' : 'bg-white text-[#101A38] border-[#E4DCFA]'}`}
            data-testid={`button-period-${k}`}>{{ today: 'اليوم', week: '٧ أيام', month: 'الشهر' }[k]}</button>
        ))}
        <button onClick={load} className="ms-auto text-sm font-bold text-[#6B3FD1]" data-testid="button-owner-refresh">تحديث</button>
      </div>

      <section aria-labelledby="sec-sales">
        <h2 id="sec-sales" className="font-display font-bold text-[#101A38] mb-3">المبيعات والإقبال — {periodLabel}</h2>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          <Stat label="المبيعات" value={sar(p.salesSar)} sub={`${p.payments} دفعة`} tone="green" testid="stat-sales" />
          <Stat label="حجوزات التجربة" value={String(p.trialBookings)} sub={`حضر ${p.trialsAttended}`} testid="stat-trials" />
          <Stat label="عائلات جديدة" value={String(p.newFamilies)} testid="stat-families" />
          <Stat label="المسترد" value={sar(p.refundsSar)} tone={p.refundsSar ? 'red' : 'navy'} testid="stat-refunds" />
        </div>
      </section>

      <section aria-labelledby="sec-now">
        <h2 id="sec-now" className="font-display font-bold text-[#101A38] mb-3">الآن</h2>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          <Stat label="الطلاب النشطون" value={String(d.students.active)} sub={`${d.students.activeEnrollments} اشتراك`} testid="stat-students" />
          <Stat label="الدخل الشهري المتكرر" value={sar(d.students.monthlyRecurringSar)} tone="green" testid="stat-mrr" />
          <Stat label="المقاعد المشغولة" value={`${d.seats.filledPct}٪`} sub={`${d.seats.filled} من ${d.seats.total} · ${d.seats.activeGroups} مجموعة`} testid="stat-seats" />
          <Stat label="التحويل من التجربة" value={d.trialToEnrolledPctThisMonth === null ? '—' : `${d.trialToEnrolledPctThisMonth}٪`} sub="هذا الشهر" testid="stat-conversion" />
        </div>
      </section>

      <section aria-labelledby="sec-sources">
        <h2 id="sec-sources" className="font-display font-bold text-[#101A38] mb-1">من أين جاءت الحجوزات — آخر ٣٠ يوماً</h2>
        <p className="text-xs text-[#5F6B92] mb-3">مسجّل في الموقع نفسه لكل حجز، حتى لو رفض الزائر ملفات تعريف الارتباط. الإعلانات المدفوعة بالبنفسجي.</p>
        {(d.sources ?? []).length === 0 ? (
          <p className="bg-white rounded-2xl border border-[#E4DCFA] p-4 text-sm text-[#5F6B92]" data-testid="text-sources-empty">لا توجد حجوزات تجربة في آخر ٣٠ يوماً.</p>
        ) : (
          <div className="bg-white rounded-2xl border border-[#E4DCFA] overflow-x-auto">
            <table className="w-full text-sm" data-testid="table-sources">
              <thead>
                <tr className="text-[#5F6B92] text-xs">
                  <th scope="col" className="text-start p-3">المصدر</th>
                  <th scope="col" className="p-3">حجوزات</th>
                  <th scope="col" className="p-3">حضروا</th>
                  <th scope="col" className="p-3">سجّلوا ودفعوا</th>
                </tr>
              </thead>
              <tbody>
                {d.sources.map((r) => (
                  <tr key={r.source ?? 'none'} className="border-t border-[#F0EBFF]" data-testid={`row-source-${r.source ?? 'none'}`}>
                    <th scope="row" className={`text-start p-3 ${r.paid ? 'text-[#6B3FD1] font-bold' : 'font-normal text-[#101A38]'}`}>{r.label}</th>
                    <td className="p-3 text-center font-bold">{r.bookings}</td>
                    <td className="p-3 text-center">{r.attended}</td>
                    <td className="p-3 text-center text-[#178A5B] font-bold">{r.enrolled}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <GoogleAdsImportCard />

      <section aria-labelledby="sec-todo">
        <h2 id="sec-todo" className="font-display font-bold text-[#101A38] mb-3">يحتاج متابعة</h2>
        <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
          <Stat label="تجديد قريب (٧ أيام)" value={String(d.renewals.dueSoon)} tone={d.renewals.dueSoon ? 'amber' : 'navy'} testid="stat-due" />
          <Stat label="في مهلة السماح" value={String(d.renewals.grace)} tone={d.renewals.grace ? 'amber' : 'navy'} testid="stat-grace" />
          <Stat label="موقوفون لعدم الدفع" value={String(d.renewals.paused)} tone={d.renewals.paused ? 'red' : 'navy'} testid="stat-paused" />
          <Stat label="أطقم بانتظار الشحن" value={String(d.kitsToShip)} tone={d.kitsToShip ? 'amber' : 'navy'} testid="stat-kits" />
          <Stat label="طلبات دعم مفتوحة" value={String(d.openSupport)} tone={d.openSupport ? 'amber' : 'navy'} testid="stat-support" />
        </div>
        <p className="text-xs text-[#5F6B92] mt-3">المبيعات تشمل الدفعات الحقيقية فقط. آخر تحديث: {fmtWhen(d.generatedAt)}</p>
      </section>
    </div>
  );
}

function SettingsView() {
  const [groups, setGroups] = useState<Group[]>([]);
  const [settings, setSettings] = useState<Setting[]>([]);
  const [draft, setDraft] = useState<Record<string, string | number | boolean>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [loadErr, setLoadErr] = useState(false);

  const load = useCallback(async () => {
    const r = await getJson<{ groups: Group[]; settings: Setting[] }>('/svc/owner/settings');
    if (!r) { setLoadErr(true); return; }
    setGroups(r.groups); setSettings(r.settings); setDraft({}); setErrors({});
  }, []);
  useEffect(() => { load(); }, [load]);

  const byGroup = useMemo(() => {
    const m = new Map<string, Setting[]>();
    for (const s of settings) m.set(s.group, [...(m.get(s.group) ?? []), s]);
    return m;
  }, [settings]);

  const current = (s: Setting) => (s.key in draft ? draft[s.key] : s.value);
  const dirtyIn = (g: string) => (byGroup.get(g) ?? []).filter((s) => s.key in draft && draft[s.key] !== s.value);

  const save = async (g: string, changes: Record<string, unknown>) => {
    setBusy(g); setNotice(''); setErrors({});
    const res = await fetch('/svc/owner/settings', {
      method: 'PATCH', headers: { 'Content-Type': 'application/json' }, credentials: 'include', body: JSON.stringify({ changes }),
    }).catch(() => null);
    setBusy(null);
    if (res?.status === 401) { window.location.reload(); return; }
    const j = await res?.json().catch(() => null);
    if (!res?.ok) {
      if (j?.fields) setErrors(j.fields);
      setNotice(j?.fields ? 'بعض القيم غير صحيحة. صحّحها ثم احفظ.' : 'تعذّر الحفظ. حاول مرة أخرى.');
      return;
    }
    setNotice(j.changed?.length ? 'تم الحفظ. يظهر التغيير في الموقع خلال دقائق.' : 'لا يوجد تغيير.');
    await load();
  };

  if (loadErr) return <p role="alert" className="p-4 rounded-xl bg-[#FBE7E5] text-[#C2362B] font-bold">تعذّر تحميل الإعدادات.</p>;
  if (!settings.length) return <p className="text-[#5F6B92]">جارٍ التحميل…</p>;

  return (
    <div className="space-y-5">
      {notice && <div role="status" className="p-4 rounded-xl bg-[#E3F5EC] text-[#178A5B] font-bold border border-[#BFE6D2]" data-testid="text-owner-settings-notice">{notice}</div>}
      {groups.map((g) => {
        const dirty = dirtyIn(g.id);
        return (
          <section key={g.id} className="bg-white rounded-2xl border border-[#E4DCFA] p-5 space-y-4" data-testid={`group-${g.id}`}>
            <div>
              <h2 className="font-display font-bold text-lg text-[#101A38]">{g.label}</h2>
              <p className="text-sm text-[#5F6B92]">{g.help}</p>
            </div>
            {(byGroup.get(g.id) ?? []).map((s) => (
              <Field key={s.key} s={s} value={current(s)} error={errors[s.key]}
                onChange={(v) => setDraft((d) => ({ ...d, [s.key]: v }))}
                onReset={() => save(g.id, { [s.key]: null })} />
            ))}
            <div className="flex gap-2 pt-1">
              <button disabled={!dirty.length || busy === g.id}
                onClick={() => save(g.id, Object.fromEntries(dirty.map((s) => [s.key, draft[s.key]])))}
                className="px-5 py-3 rounded-xl bg-[#6B3FD1] text-white font-bold disabled:opacity-40" data-testid={`button-save-${g.id}`}>
                {busy === g.id ? 'جارٍ الحفظ…' : dirty.length ? `حفظ (${dirty.length})` : 'حفظ'}
              </button>
              {dirty.length > 0 && (
                <button onClick={() => setDraft((d) => Object.fromEntries(Object.entries(d).filter(([k]) => !dirty.some((s) => s.key === k))))}
                  className="px-5 py-3 rounded-xl border border-[#E4DCFA] font-bold text-[#5F6B92]">تراجع</button>
              )}
            </div>
          </section>
        );
      })}
    </div>
  );
}

function Field({ s, value, error, onChange, onReset }: {
  s: Setting; value: string | number | boolean; error?: string;
  onChange: (v: string | number | boolean) => void; onReset: () => void;
}) {
  const id = `set-${s.key}`;
  const ltr = ['whatsapp', 'email', 'url', 'trackingId', 'digits', 'int', 'date'].includes(s.kind) || /English|Banner|Notice|Term/.test(s.label);
  const base = `mt-1 w-full p-3 rounded-xl border ${error ? 'border-[#C2362B]' : 'border-[#E4DCFA]'} bg-white`;
  return (
    <div className="border-t border-[#F0EBFF] pt-4 first:border-0 first:pt-0" data-testid={`field-${s.key}`}>
      {s.kind === 'bool' ? (
        <label htmlFor={id} className="flex items-center justify-between gap-4 cursor-pointer">
          <span>
            <span className="font-bold text-[#101A38] block">{s.label}</span>
            {s.help && <span className="text-xs text-[#5F6B92] block">{s.help}</span>}
          </span>
          <input id={id} type="checkbox" role="switch" checked={value === true} onChange={(e) => onChange(e.target.checked)}
            className="w-12 h-7 accent-[#6B3FD1] shrink-0" data-testid={`input-${s.key}`} />
        </label>
      ) : (
        <label htmlFor={id} className="block">
          <span className="font-bold text-[#101A38] block">{s.label}</span>
          {s.help && <span className="text-xs text-[#5F6B92] block">{s.help}</span>}
          {s.kind === 'choice' ? (
            <select id={id} value={String(value)} onChange={(e) => onChange(e.target.value)} className={base} data-testid={`input-${s.key}`}>
              {(s.options ?? []).map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
          ) : s.kind === 'textarea' ? (
            <textarea id={id} rows={3} maxLength={s.max ?? undefined} dir={ltr ? 'ltr' : 'rtl'} value={String(value)}
              onChange={(e) => onChange(e.target.value)} className={base} data-testid={`input-${s.key}`} />
          ) : (
            <input id={id} dir={ltr ? 'ltr' : 'rtl'}
              type={s.kind === 'int' ? 'number' : s.kind === 'date' ? 'date' : s.kind === 'email' ? 'email' : 'text'}
              inputMode={s.kind === 'int' || s.kind === 'digits' || s.kind === 'whatsapp' ? 'numeric' : undefined}
              min={s.min ?? undefined} max={s.kind === 'int' ? s.max ?? undefined : undefined} maxLength={s.kind !== 'int' ? s.max ?? undefined : undefined}
              value={String(value)}
              onChange={(e) => onChange(s.kind === 'int' ? (e.target.value === '' ? '' : Number(e.target.value)) : e.target.value)}
              className={base} data-testid={`input-${s.key}`} />
          )}
        </label>
      )}
      <div className="flex flex-wrap items-center gap-3 mt-1 text-xs text-[#5F6B92]">
        {error && <span role="alert" className="text-[#C2362B] font-bold">القيمة غير صحيحة</span>}
        {s.changedAt && <span>عُدّل {fmtWhen(s.changedAt)}</span>}
        {s.changedAt && (
          <button type="button" onClick={onReset} className="font-bold text-[#6B3FD1]" data-testid={`button-reset-${s.key}`}>
            إرجاع الأصلي ({s.options?.find((o) => o.value === s.default)?.label ?? show(s.default)})
          </button>
        )}
      </div>
    </div>
  );
}

function LogView() {
  const [rows, setRows] = useState<LogEntry[] | null>(null);
  useEffect(() => { getJson<{ entries: LogEntry[] }>('/svc/owner/audit').then((r) => setRows(r?.entries ?? [])); }, []);
  if (!rows) return <p className="text-[#5F6B92]">جارٍ التحميل…</p>;
  if (!rows.length) return <p className="text-[#5F6B92]">لا توجد تغييرات بعد.</p>;
  const label: Record<string, string> = {
    'owner.login': 'دخول', 'setting.update': 'تعديل', 'setting.reset': 'إرجاع الأصلي',
    'text.update': 'تعديل نص', 'text.reset': 'إرجاع نص أصلي', 'program.update': 'تعديل برنامج', 'image.update': 'تغيير صورة', 'image.reset': 'إرجاع صورة أصلية', 'review.create': 'إضافة رأي', 'review.update': 'تعديل رأي', 'review.delete': 'حذف رأي',
    'staff.create': 'إضافة موظف', 'staff.update': 'تعديل موظف', 'staff.delete': 'حذف موظف', 'staff.disable': 'إيقاف موظف',
    'staff.enable': 'تفعيل موظف', 'staff.reset_password': 'كلمة مرور جديدة لموظف', 'staff.sign_out': 'إخراج موظف', 'staff.set_role': 'تغيير دور موظف',
    'family.update': 'تعديل عائلة', 'family.block': 'إيقاف عائلة', 'family.unblock': 'تفعيل عائلة', 'family.delete': 'حذف عائلة',
    'child.update': 'تعديل طفل', 'child.delete': 'حذف طفل', 'instructor.delete': 'حذف مدرّب',
  };
  const userAction = (a: string) => /^(staff|family|child|instructor)\./.test(a);
  return (
    <ul className="space-y-2" data-testid="list-owner-log">
      {rows.map((r) => (
        <li key={r.id} className="bg-white rounded-xl border border-[#E4DCFA] p-3 text-sm">
          <div className="flex flex-wrap justify-between gap-2">
            <b className="text-[#101A38]">{label[r.action] ?? r.action}{/^(setting|text|review|program|image)/.test(r.action) ? `: ${r.label ?? r.target}` : ''}</b>
            <span className="text-xs text-[#5F6B92]">{fmtWhen(r.at)}</span>
          </div>
          {(/^(setting|text|review|program)/.test(r.action) || (userAction(r.action) && (r.before != null || r.after != null))) && (
            <div className="text-xs text-[#5F6B92] mt-1 flex flex-wrap gap-x-4">
              <span>قبل: <bdi>{show(r.before)}</bdi></span>
              <span className="text-[#101A38] font-bold">بعد: <bdi>{show(r.after)}</bdi></span>
            </div>
          )}
        </li>
      ))}
    </ul>
  );
}
