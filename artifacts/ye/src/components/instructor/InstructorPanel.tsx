'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import './instructor.css';
import { KiteMark } from '@/components/brand/FunAdemyMark';
import type { Dashboard, Lang } from './types';
import { t } from './strings';
import { PasswordChange } from './PasswordChange';
import { LiveSessions } from './LiveSessions';
import { Icon, ICONS, Lab, Notes, Overview, Resources, Roster, Schedule, type NoteState } from './InstructorViews';
import { refreshNote } from './note-state';

const TABS = ['overview', 'schedule', 'roster', 'notes', 'resources', 'lab', 'live', 'settings'] as const;
type Tab = (typeof TABS)[number];

async function readError(res: Response) {
  try { const j = await res.json(); return typeof j?.error === 'string' ? j.error : ''; } catch { return ''; }
}

function Login({ lang, onDone, notice }: { lang: Lang; onDone: () => void; notice?: string }) {
  const s = t(lang);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true); setErr('');
    try {
      const res = await fetch('/svc/instructor/session', { method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'include', body: JSON.stringify({ email: email.trim(), password }) });
      if (res.ok) { setPassword(''); onDone(); return; }
      setPassword('');
      setErr(res.status === 401 ? s.errInvalid : res.status === 429 ? s.errRate : res.status === 503 ? s.errUnavailable : s.errGeneric);
    } catch { setErr(s.errGeneric); } finally { setBusy(false); }
  };
  return (
    <div className="ip ip-login" dir={lang === 'ar' ? 'rtl' : 'ltr'}>
      <form className="ip-login-card" onSubmit={submit} data-testid="form-instructor-login">
        <div style={{ display: 'flex', gap: 12, alignItems: 'center', marginBottom: 18 }}>
          <div className="ip-brand-mark"><KiteMark size={26} dark full={false} /></div>
          <div><div className="ip-kick">FunAdemy</div><h1 className="ip-h" style={{ fontSize: 26, margin: 0 }}>{s.loginTitle}</h1></div>
        </div>
        <p className="ip-lead" style={{ marginBottom: 6 }}>{s.loginLead}</p>
        {notice && <p role="status">{notice}</p>}
        <label htmlFor="ip-email">{s.email}</label>
        <input id="ip-email" className="ip-input" type="email" dir="ltr" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} data-testid="input-instructor-email" />
        <label htmlFor="ip-pass">{s.password}</label>
        <input id="ip-pass" className="ip-input" type="password" dir="ltr" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} data-testid="input-instructor-password" />
        {err && <div className="ip-error" role="alert" style={{ marginTop: 14 }} data-testid="text-login-error">{err}</div>}
        <button className="ip-btn gold" style={{ width: '100%', marginTop: 20 }} disabled={busy} data-testid="button-instructor-login">{busy ? s.signingIn : s.signIn}</button>
      </form>
    </div>
  );
}

function Skeleton() {
  return (
    <div className="ip" data-testid="status-instructor-loading" aria-busy="true">
      <aside className="ip-side" />
      <main className="ip-main">
        <div className="ip-skel" style={{ height: 36, width: 280, marginBottom: 24 }} />
        <div className="ip-stats">{[0, 1, 2, 3].map((i) => <div key={i} className="ip-skel" style={{ height: 96 }} />)}</div>
        <div className="ip-skel" style={{ height: 320 }} />
      </main>
    </div>
  );
}

export function InstructorPanel({ lang }: { lang: Lang }) {
  const s = t(lang);
  const dir = lang === 'ar' ? 'rtl' : 'ltr';
  const [state, setState] = useState<'loading' | 'auth' | 'error' | 'ready'>('loading');
  const [data, setData] = useState<Dashboard | null>(null);
  const [tab, setTab] = useState<Tab>('overview');
  const [runCtx, setRunCtx] = useState<number | null>(null);
  const [refresh, setRefresh] = useState<{ state: 'idle' | 'refreshing' | 'done' | 'failed'; at?: string }>({ state: 'idle' });
  const dataRef = useRef<Dashboard | null>(null);
  const draftOwner = useRef<string | null>(null);
  const viewerGeneration = useRef(0);
  dataRef.current = data;
  const [labMounted, setLabMounted] = useState(false);
  const [authNotice, setAuthNotice] = useState('');
  const [notes, setNotes] = useState<Record<number, NoteState>>({});
  // Class opened for attendance from «حصتك القادمة» (?view=roster&run=…&session=…).
  const [sessionCtx, setSessionCtx] = useState<number | null>(null);

  const load = useCallback(async () => {
    const isRefresh = !!dataRef.current;
    if (isRefresh) setRefresh({ state: 'refreshing' }); else setState('loading');
    try {
      const res = await fetch('/svc/instructor/dashboard', { cache: 'no-store', credentials: 'include' });
      if (res.status === 401) { setData(null); setRefresh({ state: 'idle' }); setState('auth'); return; }
      if (!res.ok) throw new Error('load');
      const d: Dashboard = await res.json();
      // Drafts survive reauthentication only for the same viewer. A different
      // instructor must never inherit private notes on a shared device.
      const viewerKey = `${d.viewer.role}:${d.viewer.id}`;
      const sameViewer = draftOwner.current === viewerKey;
      if (!sameViewer) viewerGeneration.current++;
      draftOwner.current = viewerKey;
      setData(d);
      setNotes((prev) => {
        const next: Record<number, NoteState> = {};
        d.runs.forEach((r) => r.sessions.forEach((x) => {
          const p = sameViewer ? prev[x.id] : undefined;
          next[x.id] = refreshNote(p, { text: x.preparationNote, version: x.preparationNoteVersion });
        }));
        return next;
      });
      setState('ready');
      if (isRefresh) setRefresh({ state: 'done', at: new Date().toISOString() });
    } catch {
      // Keep the last good data (and every unsaved draft) on a failed refresh.
      if (isRefresh) { setRefresh({ state: 'failed' }); setState('ready'); } else setState('error');
    }
  }, []);
  useEffect(() => { load(); }, [load]);

  // URL-backed view (?view=) and class context (?run=); unknown values fall back safely.
  useEffect(() => {
    const sync = () => {
      const sp = new URLSearchParams(window.location.search);
      const v = sp.get('view');
      const next = (TABS as readonly string[]).includes(v ?? '') ? (v as Tab) : 'overview';
      const r = Number(sp.get('run'));
      const sid = Number(sp.get('session'));
      if (next === 'lab') setLabMounted(true);
      setTab(next);
      setRunCtx(Number.isInteger(r) && r > 0 ? r : null);
      setSessionCtx(next === 'roster' && Number.isInteger(sid) && sid > 0 ? sid : null);
    };
    sync();
    window.addEventListener('popstate', sync);
    return () => window.removeEventListener('popstate', sync);
  }, []);

  const notesRef = useRef(notes);
  notesRef.current = notes;
  const anyDirty = Object.values(notes).some((n) => n.draft !== n.base || !!n.conflict);
  useEffect(() => {
    if (!anyDirty) return;
    const h = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ''; };
    window.addEventListener('beforeunload', h);
    return () => window.removeEventListener('beforeunload', h);
  }, [anyDirty]);

  const isAdmin = data?.viewer.role === 'admin';

  const setDraft = useCallback((id: number, v: string) => {
    setNotes((p) => ({ ...p, [id]: { ...(p[id] ?? { base: '', status: 'idle' }), draft: v, status: p[id]?.status === 'error' ? 'idle' : (p[id]?.status ?? 'idle'), error: undefined } as NoteState }));
  }, []);

  const resolve = (id: number, useLatest: boolean) => {
    if (useLatest && !window.confirm(s.replaceNoteDraft)) return;
    setNotes(p => {
      const n = p[id];
      if (!n?.conflict) return p;
      return { ...p, [id]: { ...n, base: n.conflict.text, version: n.conflict.version,
        draft: useLatest ? n.conflict.text : n.draft, conflict: undefined, status: 'idle', error: undefined } };
    });
  };

  const save = useCallback(async (id: number) => {
    const n = notesRef.current[id];
    if (!n || n.status === 'saving' || n.conflict || isAdmin) return;
    const text = n.draft;
    const owner = draftOwner.current;
    const generation = viewerGeneration.current;
    const stillOwner = () => owner === draftOwner.current && generation === viewerGeneration.current;
    const updateNote = (update: (current: NoteState) => NoteState) =>
      setNotes(p => stillOwner() && p[id] ? { ...p, [id]: update(p[id]) } : p);
    setNotes((p) => ({ ...p, [id]: { ...p[id], status: 'saving', error: undefined } }));
    try {
      const res = await fetch('/svc/instructor/notes', { method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'include', body: JSON.stringify({ sessionId: id, text, expectedVersion: n.version }) });
      if (!stillOwner()) return;
      if (res.status === 401) {
        updateNote(current => ({ ...current, status: 'error', error: s.saveFailed }));
        setData(null); setState('auth'); return;
      }
      if (res.status === 409) {
        const j = await res.json();
        if (typeof j.current?.text !== 'string' ||
          !(j.current.version === null || typeof j.current.version === 'string')) throw new Error('invalid_conflict');
        updateNote(current => ({ ...current, status: 'conflict', conflict: j.current }));
        return;
      }
      if (!res.ok) {
        const code = await readError(res);
        const msg = res.status === 403 || code === 'forbidden' ? s.noteForbidden : /long|max|length/i.test(code) ? s.noteTooLong : s.saveFailed;
        updateNote(current => ({ ...current, status: 'error', error: msg }));
        return;
      }
      const j = await res.json();
      if (typeof j.text !== 'string' || typeof j.version !== 'string') throw new Error('invalid_response');
      updateNote(current => ({ ...current, draft: current.draft === text ? j.text : current.draft,
        base: j.text, version: j.version, conflict: undefined, status: 'saved', savedAt: j.updatedAt }));
    } catch {
      updateNote(current => ({ ...current, status: 'error', error: s.saveFailed }));
    }
  }, [s, isAdmin]);

  const writeUrl = (view: Tab, run: number | null, mode: 'push' | 'replace', session: number | null = null) => {
    const url = new URL(window.location.href);
    if (view === 'overview') url.searchParams.delete('view'); else url.searchParams.set('view', view);
    if (run && ['schedule', 'roster', 'notes'].includes(view)) url.searchParams.set('run', String(run)); else url.searchParams.delete('run');
    if (session && run && view === 'roster') url.searchParams.set('session', String(session)); else url.searchParams.delete('session');
    const next = `${url.pathname}${url.search}${url.hash}`;
    if (next !== `${window.location.pathname}${window.location.search}${window.location.hash}`) window.history[mode === 'push' ? 'pushState' : 'replaceState'](window.history.state, '', next);
  };
  const go = (next: string, runId?: number | null, sessionId: number | null = null) => {
    const n = (TABS as readonly string[]).includes(next) ? (next as Tab) : 'overview';
    const r = runId === undefined ? (['schedule', 'roster', 'notes'].includes(n) ? runCtx : null) : runId;
    const sid = n === 'roster' && r ? sessionId : null;
    if (n === 'lab') setLabMounted(true);
    setTab(n);
    setRunCtx(r);
    setSessionCtx(sid);
    writeUrl(n, r, 'push', sid);
    if (!sid) window.scrollTo({ top: 0 });
  };
  const changeRun = (runId: number | null) => { setRunCtx(runId); setSessionCtx(null); writeUrl(tab, runId, 'replace'); };

  const logout = async () => {
    if (anyDirty && !window.confirm(s.leaveWarn)) return;
    await fetch('/svc/instructor/session', { method: 'DELETE', credentials: 'include' }).catch(() => undefined);
    draftOwner.current = null; viewerGeneration.current++;
    setData(null); setNotes({}); setLabMounted(false); setTab('overview'); setRunCtx(null); setRefresh({ state: 'idle' }); setState('auth');
  };

  if (state === 'loading' && !data) return <Skeleton />;
  if (state === 'auth') return <Login lang={lang} onDone={load} notice={authNotice} />;
  if (state === 'error' || !data) {
    return (
      <div className="ip ip-login" dir={dir}>
        <div className="ip-login-card">
          <h1 className="ip-h" style={{ fontSize: 24 }}>{s.loadError}</h1>
          <button className="ip-btn" style={{ marginTop: 16 }} onClick={load} data-testid="button-instructor-retry">{s.retry}</button>
        </div>
      </div>
    );
  }

  const adminHref = '/admin';
  const navBtn = (id: Tab, mobile = false) => (
    <button key={id} aria-current={tab === id ? 'page' : undefined} onClick={() => go(id)} data-testid={`${mobile ? 'mobnav' : 'nav'}-instructor-${id}`}>
      <Icon d={ICONS[id]} size={mobile ? 20 : 20} /><span>{s.nav[id]}</span>
    </button>
  );
  const exitControl = isAdmin
    ? <a className="ip-ghost" href={adminHref} data-testid="link-instructor-back-admin">{s.backAdmin}</a>
    : <button className="ip-ghost" onClick={logout} data-testid="button-instructor-logout"><Icon d={ICONS.logout} size={16} />{s.logout}</button>;

  return (
    <div className="ip" dir={dir} lang={lang}>
      <aside className="ip-side" aria-label={s.menu}>
        <div className="ip-brand">
          <div className="ip-brand-mark"><KiteMark size={26} dark full={false} /></div>
          <div><h1>{s.brand}</h1><small>{s.sub}</small></div>
        </div>
        <nav className="ip-nav">{TABS.map((id) => navBtn(id))}</nav>
        <div className="ip-side-foot">
          <div className="ip-who"><b data-testid="text-viewer-name">{data.viewer.name}</b>{isAdmin ? s.roleAdmin : s.roleInstructor}</div>
          {exitControl}
        </div>
      </aside>
      <header className="ip-top">
        <h1>{s.brand}</h1>
        {isAdmin
          ? <a href={adminHref} className="ip-ghost" style={{ padding: '6px 10px', fontSize: 12 }} data-testid="link-instructor-back-admin-mobile">{s.backAdmin}</a>
          : <button onClick={logout} aria-label={s.logout} data-testid="button-instructor-logout-mobile"><Icon d={ICONS.logout} size={18} /></button>}
      </header>
      <nav className="ip-mobnav" aria-label={s.menu}>{TABS.map((id) => navBtn(id, true))}</nav>

      <main className="ip-main">
        {isAdmin && (
          <div className="ip-banner" role="status" data-testid="banner-admin-preview">
            <span>{s.adminPreview}</span><a href={adminHref}>{s.backAdmin}</a>
          </div>
        )}
        <div className="ip-refresh" data-testid="bar-instructor-refresh">
          <span role={refresh.state === 'failed' ? 'alert' : 'status'} aria-live="polite" data-testid="status-instructor-refresh" data-state={refresh.state}>
            {refresh.state === 'refreshing' && <span className="ip-state" style={{ color: 'var(--blue)' }}>{s.refreshing}</span>}
            {refresh.state === 'done' && <span className="ip-state" style={{ color: 'var(--ok)' }}>{s.refreshed}{refresh.at ? ` · ${new Intl.DateTimeFormat(lang === 'ar' ? 'ar-SA-u-nu-latn' : 'en-GB', { timeStyle: 'short', timeZone: 'Asia/Riyadh' }).format(new Date(refresh.at))}` : ''}</span>}
            {refresh.state === 'failed' && <span className="ip-state" style={{ color: 'var(--bad)' }}>{s.refreshFailed}</span>}
            {anyDirty && refresh.state !== 'refreshing' && <span className="ip-state" style={{ color: 'var(--warn)', marginInlineStart: 10 }} data-testid="status-instructor-drafts">{s.draftsKept}</span>}
          </span>
          <button className="ip-btn line sm" onClick={() => void load()} disabled={refresh.state === 'refreshing'} data-testid="button-instructor-refresh">
            <Icon d={ICONS.reload} size={16} />{refresh.state === 'refreshing' ? s.refreshing : s.refresh}
          </button>
        </div>
        {tab === 'overview' && <Overview data={data} lang={lang} s={s} notes={notes} go={go} />}
        {tab === 'schedule' && <Schedule data={data} lang={lang} s={s} runCtx={runCtx} onRun={changeRun} />}
        {tab === 'roster' && <Roster data={data} lang={lang} s={s} runCtx={runCtx} sessionCtx={sessionCtx} onRun={changeRun} onAttendanceSaved={(sessionId, studentId, status) => {
          setData(prev => prev && ({ ...prev, runs: prev.runs.map(run => ({
            ...run, sessions: run.sessions.map(session => session.id !== sessionId ? session : {
              ...session, attendance: [...session.attendance.filter(a => a.studentId !== studentId), { studentId, status }],
            }),
          })) }));
        }} />}
        {tab === 'notes' && <Notes data={data} lang={lang} s={s} runCtx={runCtx} onRun={changeRun} notes={notes} setDraft={setDraft} save={save} resolve={resolve} readOnly={isAdmin} />}
        {tab === 'resources' && <Resources lang={lang} s={s} go={go} />}
        {labMounted && <Lab s={s} visible={tab === 'lab'} />}
        {tab === 'live' && <LiveSessions lang={lang} admin={isAdmin} />}
        {tab === 'settings' && (
          <section>
            <h2 className="ip-h">{s.nav.settings}</h2>
            <p className="ip-lead">{s.readOnly}</p>
            <div className="ip-card" style={{ maxWidth: 640 }}>
              <h3>{s.profile}</h3>
              <dl className="ip-dl">
                <dt>{s.name}</dt><dd data-testid="text-profile-name">{data.viewer.name}</dd>
                <dt>{s.email}</dt><dd dir="ltr" style={{ textAlign: 'start' }} data-testid="text-profile-email">{data.viewer.email ?? '—'}</dd>
                <dt>{s.role}</dt><dd data-testid="text-profile-role">{isAdmin ? s.roleAdmin : s.roleInstructor}</dd>
              </dl>
              <p style={{ color: 'var(--mute)', fontSize: 14, lineHeight: 1.7, margin: '18px 0' }}>{s.contactAdmin}</p>
              {isAdmin
                ? <a className="ip-btn" href={adminHref} data-testid="link-settings-back-admin">{s.backAdmin}</a>
                : <button className="ip-btn" onClick={logout} data-testid="button-settings-logout"><Icon d={ICONS.logout} size={16} />{s.logout}</button>}
            </div>
            {!isAdmin && <PasswordChange lang={lang}
              beforeSubmit={() => !anyDirty || window.confirm(s.leaveWarn)}
              onSignedOut={(changed) => {
                draftOwner.current = null; viewerGeneration.current++;
                setData(null); setNotes({}); setLabMounted(false); setTab('overview');
                setAuthNotice(changed
                  ? (lang === 'ar' ? 'تم تغيير كلمة المرور وإنهاء جميع جلساتك. سجّل الدخول بكلمة المرور الجديدة.' : 'Password changed. All sessions have ended. Sign in with your new password.')
                  : (lang === 'ar' ? 'انتهت جلستك. سجّل الدخول مجدداً.' : 'Your session has ended. Please sign in again.'));
                setState('auth');
              }} />}
          </section>
        )}
      </main>
    </div>
  );
}
