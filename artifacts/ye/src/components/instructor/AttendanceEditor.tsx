'use client';

import { useEffect, useRef, useState } from 'react';
import type { Lang, Run } from './types';
import { dayKey, fmtDate } from './types';
import { statusLabel, t } from './strings';

type Row = { id: number; firstName: string; makeup: boolean; paused?: boolean; status: string | null; version: string | null };

/**
 * Most recent classes first (today on top), then the future ones, so the
 * class being marked is near the top instead of after every earlier date.
 */
export function attendanceOptionOrder<T extends { date: string }>(sessions: T[], now = Date.now()): T[] {
  const cutoff = now + 3 * 3600_000;
  const done = sessions.filter((x) => new Date(x.date).getTime() <= cutoff).sort((a, b) => b.date.localeCompare(a.date));
  const later = sessions.filter((x) => new Date(x.date).getTime() > cutoff).sort((a, b) => a.date.localeCompare(b.date));
  return [...done, ...later];
}

/** One-tap persisted marks: no optimistic "saved" state or unsaved bulk draft. */
export function AttendanceEditor({ run, lang, onSaved, initialSessionId = null }: {
  run: Run; lang: Lang; onSaved: (sessionId: number, studentId: number, status: string) => void;
  /** Opens the editor on this class (e.g. from the «حصتك القادمة» card). */
  initialSessionId?: number | null;
}) {
  const s = t(lang);
  const ar = lang === 'ar';
  const [sessionId, setSessionId] = useState(initialSessionId ? String(initialSessionId) : '');
  const [rows, setRows] = useState<Row[]>([]);
  const [refresh, setRefresh] = useState(0);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState<number | null>(null);
  const [message, setMessage] = useState('');
  const [blocked, setBlocked] = useState(false);
  const [failed, setFailed] = useState(false);
  const onSavedRef = useRef(onSaved);
  onSavedRef.current = onSaved;
  const boxRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!initialSessionId) return;
    setSessionId(String(initialSessionId));
    boxRef.current?.scrollIntoView?.({ block: 'start', behavior: 'smooth' });
  }, [initialSessionId]);
  const today = dayKey(new Date().toISOString());
  useEffect(() => {
    let cancelled = false;
    setRows([]); setMessage(''); setBlocked(false); setFailed(false);
    if (!sessionId) return;
    setLoading(true);
    fetch(`/svc/instructor/attendance?sessionId=${sessionId}`, { cache: 'no-store', credentials: 'include' })
      .then(async res => {
        if (!res.ok) throw new Error('load');
        const data = await res.json();
        if (!cancelled) {
          setRows(data.students);
          // Refresh the surrounding summary as well as the editable roster.
          for (const row of data.students as Row[]) {
            if (row.status) onSavedRef.current(Number(sessionId), row.id, row.status);
          }
        }
      }).catch(() => {
        if (!cancelled) { setFailed(true); setMessage(s.loadError); }
      }).finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [sessionId, refresh, s.loadError]);

  async function save(row: Row, status: string) {
    if (busy !== null || blocked) return;
    setBusy(row.id); setMessage(''); setFailed(false);
    try {
      const res = await fetch('/svc/instructor/attendance', {
        method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sessionId: Number(sessionId), studentId: row.id, status, expectedVersion: row.version }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setFailed(true);
        setBlocked(true);
        setMessage(data.error === 'attendance_conflict'
          ? (ar ? 'تغيّر سجل الحضور. أعد تحميله وراجعه قبل الحفظ.' : 'Attendance changed elsewhere. Reload and review before saving.')
          : res.status === 401 || res.status === 403
            ? (ar ? 'لم تعد لديك صلاحية. حدّث الصفحة أو سجّل الدخول مجدداً.' : 'Access is no longer available. Refresh the page or sign in again.')
            : s.saveFailed);
        return;
      }
      const mark = await res.json();
      setRows(prev => prev.map(r => r.id === row.id ? { ...r, status: mark.status, version: mark.version } : r));
      onSaved(Number(sessionId), row.id, mark.status);
      setMessage(`${row.firstName}: ${s.saved}`);
    } catch {
      // A lost response may have committed: force a fresh version before retry.
      setFailed(true); setBlocked(true); setMessage(s.saveFailed);
    } finally { setBusy(null); }
  }

  return <div ref={boxRef} style={{ marginTop: 20, scrollMarginTop: 80 }} data-testid={`attendance-editor-${run.id}`}>
    <label htmlFor={`attendance-session-${run.id}`}>{ar ? 'تسجيل حضور الحصة' : 'Record session attendance'}</label>
    <div className="ip-filters">
      <select id={`attendance-session-${run.id}`} data-testid={`select-attendance-session-${run.id}`} className="ip-select" value={sessionId} disabled={busy !== null}
        onChange={e => setSessionId(e.target.value)}>
        <option value="">{ar ? 'اختر الحصة' : 'Choose a session'}</option>
        {attendanceOptionOrder(run.sessions).map(x => <option key={x.id} value={x.id}>
          {dayKey(x.date) === today ? `${s.todayTag} · ` : ''}{fmtDate(x.date, lang, { dateStyle: 'medium', timeStyle: 'short' })} · {statusLabel(s, x.status)}
        </option>)}
      </select>
      {sessionId && <button className="ip-btn line" disabled={loading || busy !== null} onClick={() => setRefresh(v => v + 1)} data-testid={`button-attendance-reload-${run.id}`}>{s.reload}</button>}
    </div>
    <div role={failed ? 'alert' : 'status'} aria-live="polite" className={`ip-att-status${failed ? ' bad' : ''}`} data-testid={`status-attendance-${run.id}`} data-state={loading ? 'loading' : busy !== null ? 'saving' : failed ? 'error' : message ? 'saved' : 'idle'}>{loading ? (ar ? 'جارٍ التحميل…' : 'Loading…') : busy !== null ? s.saving : message}</div>
    {!loading && sessionId && !rows.length && !failed && <p>{s.noStudents}</p>}
    {rows.map(row => <div className="ip-save-row" key={row.id} data-testid={`attendance-student-${row.id}`}>
      <b>{row.firstName}{row.makeup ? (ar ? ' · تعويض' : ' · Makeup') : ''}{row.paused ? <span className="ip-pill bad" style={{ marginInlineStart: 6 }} data-testid={`attendance-paused-${row.id}`}>{statusLabel(s, 'paused')}</span> : null}</b>
      <span>{row.status ? statusLabel(s, row.status) : s.noAttendance}</span>
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
        {(['present', 'absent', 'late', 'excused'] as const).map(status =>
          <button key={status} className={`ip-btn ${row.status === status ? 'gold' : 'line'}`}
            aria-pressed={row.status === status} aria-label={`${row.firstName}: ${statusLabel(s, status)}`}
            data-testid={`button-attendance-${row.id}-${status}`}
            disabled={busy !== null || blocked || row.status === status} onClick={() => save(row, status)}>
            {statusLabel(s, status)}
          </button>)}
      </div>
    </div>)}
  </div>;
}
