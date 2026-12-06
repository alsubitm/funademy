import Link from 'next/link';
import { ClassPlace } from '@/components/ClassPlace';
import { ProgramName, RunName } from '@/components/RunName';
import { isTransientDatabaseError, prisma } from '@/lib/db';
import { arabicDigits } from '@/lib/constants';
import { portalDict } from '@/app/(ar)/portal/dict';
import { MakeupButton } from './MakeupButton';
import { PortalNav } from './PortalNav';
import {
  canPayRenewalNow, canRenewBefore, effectiveMonthlySar, graceEndsAt, payWindowOpensAt, renewalPhase, seatReleaseAt,
  subscriptionState,
} from '@/lib/billing';
import { formatTrialDate } from '@/lib/trial-when';
import { RenewButton } from '@/components/portal/RenewButton';
import { portalSessions, joinUrlFor } from '@/lib/portal-sessions';
import { formatRiyadh } from '@/lib/appointments';
import { moyasarLive, tamaraLive, paymentAvailability } from '@/lib/payments';
import { LINK_SOON } from '@/lib/class-place';
import { runTitle, runWhen } from '@/lib/run-label';

type Lang = 'ar' | 'en';
/** The portal writes times with the page's digits (١٧:٠٠ in Arabic). */
const digitsFor = (lang: Lang) => (lang === 'ar' ? 'arab' : 'latn') as 'arab' | 'latn';

const BADGE_ICONS: Record<string, string> = {
  star: '★', gear: '⚙', rocket: '▲', crown: '♛', bolt: 'ϟ', kite: '◆',
};

function fmtDate(lang: Lang, d: Date): string {
  const s = d.toLocaleDateString('en-GB', { day: '2-digit', month: '2-digit', year: 'numeric' });
  return lang === 'ar' ? arabicDigits(s) : s;
}

/** Calendar day (YYYY-MM-DD) in Riyadh time, for today/tomorrow labels. */
function riyadhDay(d: Date): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Riyadh', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
}
const fmt = (lang: Lang, v: number | string) => (lang === 'ar' ? arabicDigits(v) : String(v));
const safeExternalUrl = (value: string | null): string | null => {
  if (!value) return null;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.toString() : null;
  } catch {
    return null;
  }
};

export async function PortalView(props: { lang: Lang; familyId: number; selectedChild?: number; payNotice?: 'paid' | 'pending' | 'fail' }) {
  try {
    return await PortalViewContent(props);
  } catch (error) {
    if (!isTransientDatabaseError(error)) throw error;
    console.error('[portal] database temporarily unavailable', error);
    return (
      <div className="ptl-card" role="alert" style={{ textAlign: 'center' }}>
        <p style={{ marginBottom: 14, color: 'var(--mut)' }}>
          {props.lang === 'ar'
            ? 'تعذّر تحميل بوابة العائلة مؤقتاً. بياناتك محفوظة، يرجى المحاولة مرة أخرى.'
            : 'The family portal is temporarily unavailable. Your data is safe; please try again.'}
        </p>
        <Link className="btn b" style={{ padding: '12px 26px', fontSize: 15 }} href={props.lang === 'ar' ? '/portal' : '/en/portal'}>
          {props.lang === 'ar' ? 'إعادة المحاولة' : 'Try again'}
        </Link>
      </div>
    );
  }
}

async function PortalViewContent({ lang, familyId, selectedChild, payNotice }: { lang: Lang; familyId: number; selectedChild?: number; payNotice?: 'paid' | 'pending' | 'fail' }) {
  const d = portalDict[lang];
  const digits = digitsFor(lang);
  const base = lang === 'ar' ? '' : '/en';

  const students = await prisma.student.findMany({
    where: { familyId },
    orderBy: { id: 'asc' },
  });

  if (students.length === 0) {
    return (
      <div className="ptl-card" style={{ textAlign: 'center' }}>
        <p style={{ marginBottom: 14, color: 'var(--mut)' }}>{d.noKids}</p>
        <Link className="btn b" style={{ padding: '12px 26px', fontSize: 15 }} href={`${base}/account`}>{d.goKids}</Link>
      </div>
    );
  }

  const selected = selectedChild === undefined ? students[0] : students.find((s) => s.id === selectedChild);
  if (!selected) {
    return (
      <div className="ptl-card" role="alert" style={{ textAlign: 'center' }}>
        <p style={{ marginBottom: 14, color: 'var(--mut)' }}>
          {lang === 'ar' ? 'تعذّر العثور على الطفل المحدد في حساب عائلتك.' : 'The selected child was not found in your family account.'}
        </p>
        <Link className="btn b" style={{ padding: '12px 26px', fontSize: 15 }} href={`${base}/portal`}>
          {lang === 'ar' ? 'عرض أطفال العائلة' : 'View family children'}
        </Link>
      </div>
    );
  }
  const child = selected;
  const now = new Date();

  const [enrollments, attendance, studentSkills, makeupRequests, studentBadges] = await Promise.all([
    prisma.enrollment.findMany({
      where: { studentId: child.id, status: { not: 'cancelled' } },
      include: { courseRun: { include: { program: true } } },
      orderBy: { createdAt: 'asc' },
    }),
    prisma.attendance.findMany({
      where: { studentId: child.id },
      include: { session: { include: { courseRun: { include: { program: true } } } } },
      orderBy: { session: { date: 'desc' } },
      take: 20,
    }),
    prisma.studentSkill.findMany({ where: { studentId: child.id } }),
    prisma.makeupRequest.findMany({
      where: { studentId: child.id },
      include: {
        session: { include: { courseRun: { include: { program: true } } } },
        makeupSession: { include: { courseRun: { include: { program: true } } } },
      },
      orderBy: { createdAt: 'desc' },
    }),
    prisma.studentBadge.findMany({
      where: { studentId: child.id },
      include: { badge: true },
      orderBy: { awardedAt: 'desc' },
    }),
  ]);

  const programIds = [...new Set(enrollments.map((e) => e.courseRun.programId))];

  const [{ upcoming, recorded }, programSkills] = await Promise.all([
    portalSessions(child.id, now),
    programIds.length
      ? prisma.skill.findMany({ where: { programId: { in: programIds } }, orderBy: [{ programId: 'asc' }, { position: 'asc' }] })
      : Promise.resolve([]),
  ]);

  const skillState = new Map(studentSkills.map((s) => [s.skillId, s.status]));
  const statusLabel: Record<string, string> = {
    active: d.statusActive, pending: d.statusPending, paused: d.statusPaused, cancelled: d.statusCancelled,
  };
  const attLabel: Record<string, string> = { present: d.present, absent: d.absent, late: d.late, excused: d.excused };
  const mkLabel: Record<string, string> = { pending: d.mkPending, approved: d.mkApproved, rejected: d.mkRejected };
  const makeupBySession = new Map(makeupRequests.map((m) => [m.sessionId, m]));

  // Approved makeup slots join the child's upcoming calendar alongside regular sessions.
  const upcomingIds = new Set(upcoming.map((s) => s.id));
  const makeupUpcoming = makeupRequests
    .filter((m) => m.status === 'approved' && m.makeupSession && m.makeupSession.status === 'scheduled' && m.makeupSession.date >= now && !upcomingIds.has(m.makeupSession.id))
    .map((m) => ({ ...m.makeupSession!, isMakeup: true }));
  const allUpcoming = [...upcoming.map((s) => ({ ...s, isMakeup: false })), ...makeupUpcoming]
    .sort((a, b) => a.date.getTime() - b.date.getTime());

  // A child paused for not renewing (not a pause by staff while still paid).
  const pausedLapsed = enrollments.some((e) => e.status === 'paused' && !(e.paidThrough && e.paidThrough > now));

  // Nearest upcoming session (regular or approved makeup) for the hero card.
  const next = allUpcoming[0];
  const nextJoinUrl = next ? joinUrlFor(next) : null;
  const todayRiyadh = riyadhDay(now);
  const nextIsToday = next ? riyadhDay(next.date) === todayRiyadh : false;
  const nextWhen = next
    ? nextIsToday
      ? d.nextToday
      : riyadhDay(next.date) === riyadhDay(new Date(now.getTime() + 86400000))
        ? d.nextTomorrow
        : fmtDate(lang, next.date)
    : '';

  // Family appointments (trial classes & consultations) are matched by the
  // account phone number — they may predate the family account itself.
  const family = await prisma.family.findUnique({ where: { id: familyId } });
  const appointments = family
    ? await prisma.appointment.findMany({
        where: { phone: family.phone, status: 'scheduled', startsAt: { gte: now } },
        orderBy: { startsAt: 'asc' },
        take: 6,
      })
    : [];
  // A trial's place comes from the slot it was booked on. Trials without a
  // booking (or an online slot) are online — every trial is on Google Meet
  // since the 3 Dec 2026 online-only decision.
  const trialBookingIds = appointments.flatMap((a) => (a.kind === 'trial' && a.bookingId ? [a.bookingId] : []));
  const trialSlots = new Map(
    (trialBookingIds.length
      ? await prisma.booking.findMany({
          where: { id: { in: trialBookingIds } },
          select: { id: true, slot: { select: { format: true, location: true } } },
        })
      : []
    ).map((b) => [b.id, b.slot]),
  );
  const trialPlace = (a: { bookingId: number | null }) =>
    (a.bookingId ? trialSlots.get(a.bookingId) : undefined) ?? { format: 'online' as const, location: null };
  const skillLabel: Record<string, string> = { mastered: d.mastered, in_progress: d.inProgress, locked: d.locked };

  return (
    <>
      {/* renewal reminder banner */}
      <RenewalAlert lang={lang} familyId={familyId} d={d} />

      <PortalNav
        base={base}
        childId={child.id}
        kids={students.map((s) => ({ id: s.id, firstName: s.firstName, birthYear: s.birthYear }))}
        childLabel={d.navChildren}
        sectionsLabel={d.navSections}
        labels={{ upcoming: d.upcoming, enrollments: d.enrollments, attendance: d.attendance, skills: d.skills, payments: d.payments }}
        sectionLabels={{
          upcoming: fmt(lang, allUpcoming.length),
          enrollments: fmt(lang, enrollments.length),
          attendance: attendance.length ? `${fmt(lang, attendance.filter((a) => a.status === 'present' || a.status === 'late').length)}/${fmt(lang, attendance.length)}` : '—',
          skills: programSkills.length ? `${fmt(lang, programSkills.filter((sk) => skillState.get(sk.id) === 'mastered').length)}/${fmt(lang, programSkills.length)}` : '—',
          payments: '',
        }}
      />

      {/* next session hero — first, so the Join button is on the first phone screen */}
      <div className="ptl-card ptl-next" id="ptl-upcoming-next">
        <div className="hd">
          <span className="ico" aria-hidden="true" />
          <span className="ttl">{d.nextTitle}</span>
          {next && <span className={`ptl-next-when ${nextIsToday ? 'today' : ''}`}>{nextWhen}</span>}
          {allUpcoming.length > 1 && <a className="all" href={`${base}/portal?child=${child.id}#ptl-upcoming`}>{d.nextAll} ({fmt(lang, allUpcoming.length)})</a>}
        </div>
        {next ? (
          <div className="bd">
            <div className="info">
              <div className="nm">
                <ProgramName program={next.courseRun.program} />
                {next.isMakeup && <span className="ptl-mk approved" style={{ marginInlineStart: 8 }}>{d.mkTag}</span>}
              </div>
              <div className="mt">
                {child.firstName} · {runWhen(next.courseRun, lang, digits)} · {fmtDate(lang, next.date)}
              </div>
              <div className="mt">
                <ClassPlace format={next.courseRun.format} location={next.courseRun.location} lang={lang} />
              </div>
            </div>
            {nextJoinUrl ? (
              <a className="ptl-join" href={nextJoinUrl} target="_blank" rel="noopener noreferrer" data-testid="link-portal-join">
                {d.joinLive}
              </a>
            ) : next.courseRun.format === 'online' ? (
              <p className="ptl-link-soon" role="status" data-testid="text-portal-link-soon">{LINK_SOON[lang]}</p>
            ) : null}
          </div>
        ) : pausedLapsed ? null : (
          <p className="ptl-next-empty">
            {d.nextNone}
            {enrollments.length === 0 && (
              <Link className="btn y" style={{ padding: '8px 20px', fontSize: 13 }} href={`${base}/enroll`}>{d.goEnroll}</Link>
            )}
          </p>
        )}
        {/* A paused child has no classes or class link until the family renews. */}
        {pausedLapsed && (
          <p className="ptl-paused-note" role="status" data-testid="text-portal-paused">
            {d.pausedNext} <a href="#ptl-renew">{d.pausedRenewLink}</a>
          </p>
        )}
      </div>

      {/* Learning: an explicit profile choice — course students and learning profiles are separate records. */}
      <div className="ptl-card ptl-learn" data-testid="card-portal-learning">
        <div>
          <div className="ptl-learn-t">{d.learnTitle}</div>
          <p>{d.learnBody}</p>
        </div>
        <Link className="ptl-learn-go" href={`${base}/learn`} data-testid="link-portal-learning-chooser">{d.learnCta}</Link>
      </div>

      {/* enrollments */}
      <div className="ptl-card" id="ptl-enrollments" tabIndex={-1}>
        <h3><span className="ico" aria-hidden="true" />{d.enrollments}</h3>
        {enrollments.length === 0 ? (
          <div className="ptl-empty">
            {d.noEnroll}
            <div style={{ marginTop: 12 }}>
              <Link className="btn y" style={{ padding: '10px 24px', fontSize: 14 }} href={`${base}/enroll`}>{d.goEnroll}</Link>
            </div>
          </div>
        ) : (
          enrollments.map((e) => (
            <div key={e.id} className="ptl-enr">
              <div className="bar" style={{ background: e.courseRun.program.color }} />
              <div className="info">
                <div className="nm"><RunName run={e.courseRun} lang={lang} digits={digits} /></div>
                <div className="mt">
                  {runTitle(e.courseRun, lang) && <>{runTitle(e.courseRun, lang)} · </>}
                  <ClassPlace format={e.courseRun.format} location={e.courseRun.location} lang={lang} />
                </div>
              </div>
              <div style={{ textAlign: 'end' }}>
                <span className={`ptl-tag ${e.status}`}>{statusLabel[e.status]}</span>
                <div className="ptl-price">
                  {fmt(lang, Math.round(e.monthlyPriceSar * (100 - e.discountPct)) / 100)} {d.perMonth}
                </div>
                {e.discountPct > 0 && <span className="ptl-tag gold">{d.siblingOff}</span>}
              </div>
            </div>
          ))
        )}
      </div>

      {/* appointments (trial / consultation meetings) */}
      {appointments.length > 0 && (
        <div className="ptl-card">
          <h3><span className="ico" aria-hidden="true" />{d.appointments}</h3>
          {appointments.map((a) => (
            <div key={a.id} className="ptl-enr">
              <div className="info">
                <div className="nm">
                  {a.kind === 'trial' ? d.apptTrial : d.apptConsult}
                  {a.childFirstName ? ` — ${a.childFirstName}` : ''}
                </div>
                <div className="mt">{formatRiyadh(a.startsAt, lang)}</div>
                {a.kind === 'trial' && (
                  <div className="mt"><ClassPlace format={trialPlace(a).format} location={trialPlace(a).location} lang={lang} /></div>
                )}
              </div>
              {a.meetUrl ? (
                <a className="btn b" style={{ padding: '8px 18px', fontSize: 13 }} href={a.meetUrl} target="_blank" rel="noopener noreferrer">
                  {d.apptJoin}
                </a>
              ) : a.kind === 'trial' && trialPlace(a).format === 'online' ? (
                <p className="ptl-link-soon sm" role="status">{LINK_SOON[lang]}</p>
              ) : null}
            </div>
          ))}
        </div>
      )}

      {/* upcoming sessions */}
      <div className="ptl-card" id="ptl-upcoming" tabIndex={-1}>
        <span id="upcoming" aria-hidden="true" />
        <h3><span className="ico" aria-hidden="true" />{d.upcoming}</h3>
        {allUpcoming.length === 0 ? (
          <div className="ptl-empty">{d.noUpcoming}</div>
        ) : (
          allUpcoming.map((s) => {
            // One clear Join per class: the list only offers it on the day itself.
            const joinUrl = riyadhDay(s.date) === todayRiyadh ? joinUrlFor(s) : null;
            return (
              <div key={s.id} className="ptl-sess ptl-up" data-testid={`row-portal-upcoming-${s.id}`}>
                <span className="d">{fmtDate(lang, s.date)}</span>
                <span className="p">
                  <RunName run={s.courseRun} lang={lang} digits={digits} />
                  {s.isMakeup && <span className="ptl-mk approved" style={{ marginInlineStart: 8 }}>{d.mkTag}</span>}
                  <span className="loc">
                    <ClassPlace format={s.courseRun.format} location={s.courseRun.location} lang={lang} />
                  </span>
                </span>
                {joinUrl && (
                  <a className="ptl-live" href={joinUrl} target="_blank" rel="noopener noreferrer">
                    {d.joinLive}
                  </a>
                )}
              </div>
            );
          })
        )}
      </div>

      {/* recorded classes */}
      {recorded.some((session) => safeExternalUrl(session.recordingUrl)) && (
        <div className="ptl-card">
          <h3><span className="ico" aria-hidden="true" />{d.recordings}</h3>
          {recorded.map((s) => {
            const recordingUrl = safeExternalUrl(s.recordingUrl);
            if (!recordingUrl) return null;
            return (
              <div key={s.id} className="ptl-sess">
                <span className="d">{fmtDate(lang, s.date)}</span>
                <span className="p"><ProgramName program={s.courseRun.program} /></span>
                <a className="ptl-rec" href={recordingUrl} target="_blank" rel="noopener noreferrer">
                  {d.watchRecording}
                </a>
              </div>
            );
          })}
        </div>
      )}

      {/* attendance history */}
      <div className="ptl-card" id="ptl-attendance" tabIndex={-1}>
        <h3><span className="ico" aria-hidden="true" />{d.attendance}</h3>
        {attendance.length === 0 ? (
          <div className="ptl-empty">{d.noAttendance}</div>
        ) : (
          attendance.map((a) => {
            const missed = a.status === 'absent' || a.status === 'excused';
            const mk = makeupBySession.get(a.sessionId);
            return (
              <div key={a.id} className="ptl-sess">
                <span className="d">{fmtDate(lang, a.session.date)}</span>
                <span className="p"><RunName run={a.session.courseRun} lang={lang} digits={digits} /></span>
                <span className={`ptl-att ${a.status}`}>{attLabel[a.status] ?? a.status}</span>
                {missed && (mk ? (
                  <span className={`ptl-mk ${mk.status}`}>{mkLabel[mk.status]}</span>
                ) : (
                  <MakeupButton
                    studentId={child.id}
                    sessionId={a.sessionId}
                    labels={{ request: d.mkRequest, sending: d.mkSending, failed: d.mkFailed }}
                  />
                ))}
              </div>
            );
          })
        )}
      </div>

      {/* makeup requests */}
      {makeupRequests.length > 0 && (
        <div className="ptl-card">
          <h3><span className="ico" aria-hidden="true" />{d.makeups}</h3>
          {makeupRequests.map((m) => (
            <div key={m.id} className="ptl-sess ptl-mk-row">
              <span className="d">{fmtDate(lang, m.session.date)}</span>
              <span className="p">
                <RunName run={m.session.courseRun} lang={lang} digits={digits} />
                {m.makeupSession && (
                  <span className="loc">
                    {d.mkSlot}: {fmtDate(lang, m.makeupSession.date)} — <RunName run={m.makeupSession.courseRun} lang={lang} digits={digits} />
                    {' · '}<ClassPlace format={m.makeupSession.courseRun.format} location={m.makeupSession.courseRun.location} lang={lang} />
                  </span>
                )}
                {m.adminNote && <span className="loc">{m.adminNote}</span>}
              </span>
              <span className={`ptl-mk ${m.status}`}>{mkLabel[m.status]}</span>
            </div>
          ))}
        </div>
      )}

      {/* skill map */}
      <div className="ptl-card" id="ptl-skills" tabIndex={-1}>
        <h3><span className="ico" aria-hidden="true" />{d.skills}</h3>
        {programSkills.length === 0 ? (
          <div className="ptl-empty">{enrollments.length === 0 ? d.noEnroll : d.noSkills}</div>
        ) : (
          programIds.map((pid) => {
            const list = programSkills.filter((sk) => sk.programId === pid);
            if (list.length === 0) return null;
            const prog = enrollments.find((e) => e.courseRun.programId === pid)!.courseRun.program;
            return (
              <div key={pid}>
                <div className="ptl-prog-name"><ProgramName program={prog} /></div>
                <div className="ptl-skills">
                  {list.map((sk) => {
                    const st = skillState.get(sk.id) ?? 'locked';
                    return (
                      <div key={sk.id} className={`ptl-skill ${st}`}>
                        <span className="st">{st === 'mastered' ? '★' : st === 'in_progress' ? '⚙' : '·'}</span>
                        <span className="lbl">{lang === 'ar' ? sk.nameAr : sk.nameEn}</span>
                        <span className="state">{skillLabel[st]}</span>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* payments & subscription */}
      <PaymentsSection lang={lang} familyId={familyId} d={d} payNotice={payNotice} />

      {/* badges */}
      <div className="ptl-card">
        <h3><span className="ico" aria-hidden="true" />{d.badges}</h3>
        {studentBadges.length === 0 ? (
          <div className="ptl-empty">{d.noBadges}</div>
        ) : (
          <div className="ptl-badges">
            {studentBadges.map((b) => (
              <div key={b.id} className="ptl-badge">
                <div className="ico">{BADGE_ICONS[b.badge.iconKey] ?? '★'}</div>
                <div className="nm">{lang === 'ar' ? b.badge.nameAr : b.badge.nameEn}</div>
                <div className="dt">{d.awardedOn} {fmtDate(lang, b.awardedAt)}</div>
              </div>
            ))}
          </div>
        )}
      </div>
    </>
  );
}

/**
 * Renewal banner (owner decisions, 6 Dec 2026): from 7 days before the month
 * ends, during the 7 grace days, and while paused. It says when classes pause
 * (or why they did), the amount, and offers the renew button.
 */
async function RenewalAlert({ lang, familyId, d }: { lang: Lang; familyId: number; d: (typeof portalDict)['ar'] }) {
  const subs = await prisma.enrollment.findMany({
    where: { student: { familyId }, status: { in: ['active', 'paused'] } },
    include: { student: true, courseRun: { include: { program: true } } },
    orderBy: { createdAt: 'asc' },
  });

  const now = new Date();
  const flagged = subs
    .map((e) => ({ e, phase: renewalPhase(e.paidThrough, e.status, now) }))
    .filter(({ e, phase }) =>
      (phase === 'due_soon' || phase === 'grace' || phase === 'paused')
      && canRenewBefore(e.courseRun.endDate, e.paidThrough, now)
      // Paused by staff while still paid (e.g. a family's request) is not a renewal matter.
      && !(phase === 'paused' && e.paidThrough && e.paidThrough > now));
  if (flagged.length === 0) return null;

  const paused = flagged.some(({ phase }) => phase === 'paused');
  const grace = flagged.some(({ phase }) => phase === 'grace');
  const available = await paymentAvailability();
  const day = (date: Date) => formatTrialDate(date, lang);

  return (
    <div className={`ptl-alert ${paused ? 'paused' : grace ? 'due' : 'due_soon'}`} role="alert" id="ptl-renew" data-testid="portal-renewal-alert">
      <div className="hd">
        <span className="ico" aria-hidden="true" />
        <span className="ttl">{paused ? d.alertPausedTitle : grace ? d.alertGraceTitle : d.alertDueSoonTitle}</span>
      </div>
      {!paused && <div className="sub">{d.alertRenewNow}</div>}
      {flagged.map(({ e, phase }) => {
        const amount = Math.round(effectiveMonthlySar(e.monthlyPriceSar, e.discountPct));
        const pt = e.paidThrough;
        return (
          <div key={e.id} className="row" data-testid={`portal-renewal-${e.id}`} data-phase={phase}>
            <span className="who">
              {e.student.firstName} — <RunName run={e.courseRun} lang={lang} digits={digitsFor(lang)} withTitle />
              <span className="why">
                {phase === 'paused' ? (
                  <>
                    {d.alertPausedWhy}{' '}
                    {pt && now < seatReleaseAt(pt) ? `${d.alertSeatKept} ${day(seatReleaseAt(pt))}.` : d.alertSeatGone}
                  </>
                ) : phase === 'grace' && pt ? (
                  <>{d.alertEnded} {day(pt)}. {d.alertGraceUntil} {day(graceEndsAt(pt))}{lang === 'ar' ? '،' : ','} {d.alertGraceThen}</>
                ) : pt ? (
                  <>{d.alertEnds} {day(pt)}.</>
                ) : null}
              </span>
              <span className="amt">{d.alertAmount}: {fmt(lang, amount)} {d.sar}</span>
            </span>
            <RenewButton
              lang={lang} enrollmentId={e.id} amountSar={amount}
              label={phase === 'paused' ? d.renewReactivate : undefined}
              live={{ moyasar: moyasarLive(), tamara: tamaraLive() }} available={available}
            />
          </div>
        );
      })}
    </div>
  );
}

async function PaymentsSection({ lang, familyId, d, payNotice }: { lang: Lang; familyId: number; d: (typeof portalDict)['ar']; payNotice?: 'paid' | 'pending' | 'fail' }) {
  const base = lang === 'ar' ? '' : '/en';
  const [subs, payments, kits] = await Promise.all([
    prisma.enrollment.findMany({
      where: { student: { familyId }, status: { in: ['active', 'pending', 'paused'] } },
      include: { student: true, courseRun: { include: { program: true } } },
      orderBy: { createdAt: 'asc' },
    }),
    prisma.payment.findMany({
      where: { familyId },
      include: { items: true },
      orderBy: { createdAt: 'desc' },
      take: 20,
    }),
    prisma.kitShipment.findMany({
      where: { familyId, status: { not: 'cancelled' } },
      orderBy: { createdAt: 'desc' },
      take: 20,
    }),
  ]);
  const kitStatus: Record<string, string> = lang === 'ar'
    ? { to_ship: 'قيد التجهيز للشحن', shipped: 'تم الشحن مع سمسا', delivered: 'تم التسليم', returned: 'تم الإرجاع' }
    : { to_ship: 'Being prepared for shipping', shipped: 'Shipped with SMSA', delivered: 'Delivered', returned: 'Returned' };

  const stateLabel: Record<string, string> = {
    paid: d.subPaid, due_soon: d.subDueSoon, due: d.subDue, none: d.subNone, paused: d.subPaused,
  };
  const available = await paymentAvailability();
  const now = new Date();

  return (
    <div className="ptl-card" id="ptl-payments" tabIndex={-1}>
      <h3><span className="ico" aria-hidden="true" />{d.payments}</h3>
      {payments.some(p => p.enrollmentIssue && p.status !== 'refunded') && (
        <p role="status">
          {lang === 'ar'
            ? 'توجد دفعة مستلمة لم يتأكد مقعدها. تواصل مع الإدارة لمراجعة الحالة؛ لا تدفع مرة أخرى.'
            : 'A payment was received but its seat is not confirmed. Contact the academy for review; do not pay again.'}
        </p>
      )}

      {payNotice && (
        <div
          role="status"
          style={{
            margin: '10px 0 14px',
            padding: '10px 14px',
            borderRadius: 10,
            fontSize: 14,
            fontWeight: 600,
            background: payNotice === 'paid' ? '#e8f7ee' : payNotice === 'pending' ? '#fff7e0' : '#fdeaea',
            color: payNotice === 'paid' ? '#146c3c' : payNotice === 'pending' ? '#8a6d00' : '#a12622',
          }}
        >
          {payNotice === 'paid' ? d.payOk : payNotice === 'pending' ? d.payPending : d.payFail}
        </div>
      )}

      {/* subscription status per child */}
      {subs.length > 0 && (
        <>
          <div className="ptl-prog-name">{d.subFor}</div>
          {subs.map((e) => {
            const phase = renewalPhase(e.paidThrough, e.status, now);
            const st = phase === 'grace' ? 'due' : phase === 'paused' ? 'paused' : subscriptionState(e.paidThrough, now);
            const amount = Math.round(effectiveMonthlySar(e.monthlyPriceSar, e.discountPct));
            const byStaff = e.status === 'paused' && e.paidThrough !== null && e.paidThrough > now;
            // Pay button only from 7 days before paidThrough, during grace and while
            // paused (owner decision, 6 Dec 2026) — the renew route enforces the same.
            const payable = (e.status === 'active' || e.status === 'paused') && !byStaff
              && canRenewBefore(e.courseRun.endDate, e.paidThrough, now)
              && canPayRenewalNow(e.paidThrough, e.status, now);
            return (
              <div key={e.id} className="ptl-enr" data-testid={`portal-sub-${e.id}`}>
                <div className={`bar sub-${st}`} style={{ background: e.courseRun.program.color }} />
                <div className="info">
                  <div className="nm">{e.student.firstName} — <RunName run={e.courseRun} lang={lang} digits={digitsFor(lang)} withTitle /></div>
                  <div className="mt">
                    {fmt(lang, amount)} {d.perMonth}
                    {e.paidThrough ? ` · ${d.paidThrough} ${fmtDate(lang, e.paidThrough)}` : ''}
                  </div>
                  {byStaff && <div className="mt">{d.pausedByStaff}</div>}
                </div>
                <div className="ptl-sub-side">
                  <span className={`ptl-tag sub-${st}`}>{stateLabel[st]}</span>
                  {payable ? (
                    <RenewButton
                      lang={lang} enrollmentId={e.id} amountSar={amount}
                      label={e.status === 'paused' ? d.renewReactivate : undefined}
                      live={{ moyasar: moyasarLive(), tamara: tamaraLive() }} available={available}
                    />
                  ) : e.status === 'active' && e.paidThrough && canRenewBefore(e.courseRun.endDate, e.paidThrough, now) ? (
                    <span className="ptl-paid-until" data-testid={`portal-paid-until-${e.id}`}>
                      {d.paidThrough} {fmtDate(lang, e.paidThrough)}
                      <small>{d.payFrom} {fmtDate(lang, payWindowOpensAt(e.paidThrough))}</small>
                    </span>
                  ) : null}
                </div>
              </div>
            );
          })}
        </>
      )}

      {/* payment history + receipts */}
      {kits.length > 0 && (
        <>
          <div className="ptl-prog-name">{lang === 'ar' ? 'أطقم الأطفال' : 'Children’s kits'}</div>
          {kits.map((k) => (
            <div key={k.id} className="ptl-pay" data-testid="portal-kit">
              <span className="d">{fmtDate(lang, k.shippedAt ?? k.createdAt)}</span>
              <span className="p">
                {k.studentName} — <bdi>{k.programEn}</bdi>
                <span className="ptl-tag" style={{ marginInlineStart: 8 }}>{kitStatus[k.status] ?? k.status}</span>
              </span>
              <span className="amt" dir="ltr">{k.trackingNumber ?? ''}</span>
            </div>
          ))}
        </>
      )}

      <div className="ptl-prog-name">{d.history}</div>
      {payments.length === 0 ? (
        <div className="ptl-empty">
          {d.noPayments}
          {subs.length === 0 && (
            <div style={{ marginTop: 12 }}>
              <Link className="btn y" style={{ padding: '10px 24px', fontSize: 14 }} href={`${base}/enroll`}>{d.goEnroll}</Link>
            </div>
          )}
        </div>
      ) : (
        payments.map((p) => (
          <div key={p.id} className="ptl-pay">
            <span className="d">{fmtDate(lang, p.createdAt)}</span>
            <span className="p">
              {p.kind === 'renewal' ? d.kindRenewal : d.kindEnrollment}
              {' — '}
              {p.items.map((i) => i.studentName).join(lang === 'ar' ? '، ' : ', ')}
              {p.simulated && <span className="ptl-tag gold" style={{ marginInlineStart: 8 }}>{d.simulatedPay}</span>}
              {p.status === 'refunded' && <span className="ptl-tag" style={{ marginInlineStart: 8, background: '#EFE7FD', color: '#6B3FD1' }}>{d.refundedPay}</span>}
              {(p.status === 'initiated' || p.status === 'failed' || p.status === 'expired') && (
                <span className="ptl-tag" style={{ marginInlineStart: 8 }}>
                  {p.status === 'initiated'
                    ? (lang === 'ar' ? 'قيد التأكيد' : 'Being confirmed')
                    : (lang === 'ar' ? 'لم تكتمل — لم يُخصم مبلغ' : 'Not completed — not charged')}
                </span>
              )}
            </span>
            <span className="amt">{fmt(lang, p.totalSar)} {d.sar}</span>
            {(p.status === 'paid' || p.status === 'refunding' || p.status === 'refunded') && (
              <a className="rcpt" href={`/svc/account/payments/${p.id}/receipt?lang=${lang}`} target="_blank" rel="noopener">
                {d.receipt}
              </a>
            )}
          </div>
        ))
      )}
    </div>
  );
}
