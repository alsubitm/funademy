'use client';

import { useEffect, useRef, useState, useTransition } from 'react';
import { trackTrialStep } from '@/lib/analytics';
import { adSource, getAttribution, getConsent, googleClick, track } from '@/lib/tracking';
import { bookDict } from '@/app/(ar)/book/dict';
import { WEEKDAYS_AR, WEEKDAYS_EN } from '@/lib/constants';
import { getSavedAge, saveAge } from '@/lib/savedAge';
import { AccountFlow } from '@/components/account/AccountFlow';
import { classroomLocation, isCityOnlyLocation } from '@/lib/classroom-location';
import { ClassroomLocation } from '@/components/ClassroomLocation';
import '@/app/(ar)/account/page.css';
import { useContact } from '@/components/SiteSettingsProvider';

type Lang = 'ar' | 'en';
type Format = 'online' | 'in_person';
type Program = {
  id: number; slug: string; nameAr: string; nameEn: string; ageMin: number; ageMax: number; kitCode?: string | null;
  color?: string | null; taglineAr?: string | null; taglineEn?: string | null;
};
type Slot = {
  id: number; programId: number; weekday: number; time: string; format: string;
  location?: string | null; seatsLeft: number;
  /** Next weekly date (seats are counted per date) — set by the book pages. */
  nextStartsAt?: string; dateLabel?: string; timeLabel?: string;
};
type Family = { phone: string; parentName: string; students: { id: number; firstName: string; birthYear: number }[] };
type Details = { parentName: string; childFirstName: string; childBirthYear: string; email: string; contactConsent: boolean };
type Booked = { when: string; meetUrl: string | null; emailInvite: boolean };
/** 1 programme · 2 online/in-person · 3 time · 4 details · 5 phone verification · 6 booked */
type Step = 1 | 2 | 3 | 4 | 5 | 6;

type BookingFlowProps = {
  programs: Program[];
  slots: Slot[];
  lang: Lang;
  preselectProgramSlug?: string;
  preselectAge?: number;
};

const FORMATS: Format[] = ['online', 'in_person'];
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const EMPTY_DETAILS: Details = { parentName: '', childFirstName: '', childBirthYear: '', email: '', contactConsent: false };

/** Online slots never need a venue; in-person ones need a confirmed venue (not just "Riyadh"). */
/**
 * How the family found us, saved with the booking so the owner sees which ads
 * bring real bookings. The ad click id goes only with cookie consent.
 */
function bookingAttribution() {
  const { source, campaign, clickId } = adSource(getAttribution());
  return { source, ...(campaign ? { campaign } : {}), ...(clickId && getConsent() === 'granted' ? { clickId } : {}) };
}

const isBookable = (s: Slot) => s.seatsLeft > 0 && !(s.format === 'in_person' && isCityOnlyLocation(s.location));

const toFamily = (me: { phone?: string; parentName?: string; students?: Family['students'] }): Family => ({
  phone: me.phone ?? '',
  parentName: me.parentName ?? '',
  students: Array.isArray(me.students) ? me.students : [],
});

/**
 * Free-trial booking (owner, 19 Dec 2026: "age first"): the child's birth year
 * comes FIRST and only the programmes that fit that age are offered, so a
 * parent can never pick a trial class that does not suit the child.
 * Birth year + programme → online/in-person → time → parent & child
 * details → phone verification LAST (reuses the family OTP sign-in; the server
 * only books for a verified family session) → booking is created automatically
 * with the saved details.
 *
 * NOTE: src/tests/classroom-location-rendering.test.ts seeds this component's
 * useState values BY CALL ORDER: step, programId, format, slotId, ageFilter,
 * details, family, booked, error, validationAttempted. Keep it in sync.
 */
export function BookingFlow({ programs, slots, lang, preselectProgramSlug, preselectAge }: BookingFlowProps) {
  const { waLink } = useContact();
  const d = bookDict[lang];
  const [step, setStep] = useState<Step>(1);
  const milestones = useRef(new Set<string>());
  const [programId, setProgramId] = useState<number | null>(() => {
    if (preselectProgramSlug) {
      const p = programs.find((p) => p.slug === preselectProgramSlug);
      if (p) return p.id;
    }
    return null;
  });
  const [format, setFormat] = useState<Format | null>(null);
  const [slotId, setSlotId] = useState<number | null>(null);
  const [ageFilter, setAgeFilterState] = useState<number | null>(preselectAge ?? null);
  const [details, setDetails] = useState<Details>(EMPTY_DETAILS);
  // undefined = still checking, null = not signed in, object = verified family session.
  const [family, setFamily] = useState<Family | null | undefined>(undefined);
  const [booked, setBooked] = useState<Booked | null>(null);
  const [error, setError] = useState('');
  const [validationAttempted, setValidationAttempted] = useState(false);
  const [isPending, startTransition] = useTransition();
  const submitting = useRef(false);
  const boxRef = useRef<HTMLDivElement>(null);

  // Fall back to the age remembered from other pages (sessionStorage);
  // an explicit ?age= in the URL takes priority.
  useEffect(() => {
    if (preselectAge != null) {
      saveAge(preselectAge);
      return;
    }
    const saved = getSavedAge();
    if (saved !== null) setAgeFilterState(saved);
  }, [preselectAge]);

  // Already signed in? Then the code step is skipped and the parent name prefilled.
  useEffect(() => {
    let alive = true;
    fetch('/svc/account/me', { cache: 'no-store' })
      .then(async (res) => (res.ok ? toFamily(await res.json()) : null))
      .catch(() => null)
      .then((me) => {
        if (!alive) return;
        setFamily(me);
        if (me?.parentName) setDetails((prev) => (prev.parentName.trim() ? prev : { ...prev, parentName: me.parentName }));
      });
    return () => {
      alive = false;
    };
  }, []);

  const setAgeFilter = (a: number | null) => {
    setAgeFilterState(a);
    saveAge(a);
  };
  // An age remembered from other pages (or ?age=) pre-fills the birth year.
  useEffect(() => {
    if (ageFilter === null) return;
    setDetails((prev) => (prev.childBirthYear ? prev : { ...prev, childBirthYear: String(new Date().getFullYear() - ageFilter) }));
  }, [ageFilter]);
  const setBirthYear = (year: string) => {
    setDetails((prev) => ({ ...prev, childBirthYear: year }));
    setAgeFilter(year ? new Date().getFullYear() - Number(year) : null);
  };
  const setField = <K extends keyof Details>(key: K, value: Details[K]) => setDetails((prev) => ({ ...prev, [key]: value }));

  // Derived
  const weekdays = lang === 'ar' ? WEEKDAYS_AR : WEEKDAYS_EN;
  const selectedProgram = programs.find((p) => p.id === programId);
  // English e² programme names on Arabic pages too (owner decision, 6 Dec 2026).
  const programName = selectedProgram ? selectedProgram.nameEn : '';
  const programSlots = slots.filter((s) => s.programId === programId);
  const formats = FORMATS.filter((f) => programSlots.some((s) => s.format === f && isBookable(s)));
  const formatSlots = programSlots
    .filter((s) => s.format === format)
    .sort((a, b) => (a.nextStartsAt && b.nextStartsAt ? a.nextStartsAt.localeCompare(b.nextStartsAt) : 0));
  const selectedSlot = slots.find((s) => s.id === slotId);
  // All trials are online today (owner, Dec 2026): when only ONE class type can
  // be booked, the "online or in person" step is skipped (and hidden).
  const bookableFormats = selectedProgram ? formats : FORMATS.filter((f) => slots.some((s) => s.format === f && isBookable(s)));
  const skipFormat = bookableFormats.length === 1;
  const slotWhen = (s: Slot) => (s.dateLabel && s.timeLabel ? `${s.dateLabel} — ${s.timeLabel}` : `${weekdays[s.weekday]} — ${s.time}`);

  const currentYear = new Date().getFullYear();
  const baseYears = Array.from({ length: 15 }, (_, i) => currentYear - 18 + i).reverse();
  const chosenYear = Number(details.childBirthYear);
  const years = chosenYear && !baseYears.includes(chosenYear) ? [chosenYear, ...baseYears] : baseYears;
  const childAge = chosenYear ? currentYear - chosenYear : null;
  const fits = (p: Program) => childAge !== null && childAge >= p.ageMin && childAge <= p.ageMax;
  const fittingPrograms = programs.filter(fits);
  const ageOk = !selectedProgram || childAge === null || fits(selectedProgram);
  const email = details.email.trim();
  const emailOk = !email || (email.length <= 254 && EMAIL_RE.test(email));
  const invalidFields = {
    parentName: validationAttempted && !details.parentName.trim(),
    childFirstName: validationAttempted && !details.childFirstName.trim(),
    childBirthYear: validationAttempted && (!details.childBirthYear || !ageOk),
    email: validationAttempted && !emailOk,
    contactConsent: validationAttempted && !details.contactConsent,
  };
  const fieldErrorProps = (invalid: boolean, hintId?: string) => ({
    'aria-invalid': invalid || undefined,
    'aria-describedby': invalid && error ? 'book-error' : hintId,
  });
  const ageError = selectedProgram ? d.ageError(selectedProgram.ageMin, selectedProgram.ageMax) : d.valError;
  const detailsProblem = () => {
    if (!details.parentName.trim() || !details.childFirstName.trim() || !details.childBirthYear || !details.contactConsent) return d.valError;
    if (!ageOk) return ageError;
    if (!emailOk) return d.emailError;
    return '';
  };

  useEffect(() => {
    if (childAge === null || !selectedProgram || fits(selectedProgram)) return;
    setProgramId(null);
    setFormat(null);
    setSlotId(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [childAge, programId]);

  const go = (next: Step) => {
    setStep(next);
    boxRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const submitBooking = (fam: Family) => {
    if (submitting.current || !selectedProgram || !selectedSlot) return;
    submitting.current = true;
    trackTrialStep(milestones.current, 'trial_submitted', lang, selectedProgram.slug, format);
    setError('');
    startTransition(async () => {
      try {
        const res = await fetch('/svc/bookings', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            programId: selectedProgram.id,
            slotId: selectedSlot.id,
            nextStartsAt: selectedSlot.nextStartsAt,
            parentName: details.parentName.trim() || fam.parentName,
            phone: fam.phone,
            childFirstName: details.childFirstName.trim(),
            childBirthYear: Number(details.childBirthYear),
            neighborhood: 'riyadh',
            email: email || undefined,
            contactConsent: details.contactConsent,
            attribution: bookingAttribution(),
            // Google Ads click id, kept on our server for the Google Ads import file (owner panel).
            googleClick: googleClick(getAttribution()) ?? undefined,
          }),
        });
        const data = await res.json().catch(() => null);
        if (res.status === 201) {
          setBooked({
            when: (lang === 'ar' ? data?.trial?.whenAr : data?.trial?.whenEn) || slotWhen(selectedSlot),
            meetUrl: data?.appointment?.meetUrl ?? null,
            emailInvite: Boolean(email && data?.appointment),
          });
          track('lead', { id: data?.id, program: selectedProgram.slug, format: selectedSlot.format });
          go(6);
        } else if (['slot_full', 'slot_not_found', 'venue_unconfirmed', 'slot_unavailable'].includes(data?.error)) {
          setError(data?.error === 'slot_unavailable' ? d.slotUnavailable : d.slotFullError);
          setSlotId(null);
          go(3);
        } else if (res.status === 401) {
          setFamily(null);
          setError(d.verifyAgain);
          go(5);
        } else if (data?.error === 'already_booked') {
          setError(d.alreadyBooked);
        } else if (data?.error === 'time_conflict') {
          setError(d.timeConflict);
          setSlotId(null);
          go(3);
        } else if (data?.error === 'booking_closed') {
          setError(d.bookingClosed);
        } else if (data?.error === 'program_not_eligible') {
          setError(ageError);
          go(4);
        } else if (data?.error === 'trial_limit' || data?.error === 'rate_limited') {
          setError(d.limitError);
        } else {
          setError(d.genericError);
        }
      } catch {
        setError(d.genericError);
      } finally {
        submitting.current = false;
      }
    });
  };

  const nextStep = () => {
    setError('');
    if (step === 1) {
      if (childAge === null) return setError(d.birthYearFirstError);
      if (!selectedProgram || !fits(selectedProgram)) return setError(d.pickProgramError);
      trackTrialStep(milestones.current, 'trial_program_selected', lang, selectedProgram.slug);
      if (!format || !formats.includes(format)) setFormat(formats.length === 1 ? formats[0] : null);
      if (formats.length === 1) {
        trackTrialStep(milestones.current, 'trial_format_selected', lang, selectedProgram.slug, formats[0]);
        if (selectedSlot && selectedSlot.format !== formats[0]) setSlotId(null);
        return go(3);
      }
      return go(2);
    }
    if (step === 2) {
      if (!format || !formats.includes(format)) return setError(d.valError);
      if (selectedProgram) trackTrialStep(milestones.current, 'trial_format_selected', lang, selectedProgram.slug, format);
      if (selectedSlot && selectedSlot.format !== format) setSlotId(null);
      return go(3);
    }
    if (step === 3) {
      if (!selectedSlot) return setError(d.valError);
      if (selectedSlot.format !== format || !isBookable(selectedSlot)) return setError(d.slotUnavailable);
      if (selectedProgram) trackTrialStep(milestones.current, 'trial_slot_selected', lang, selectedProgram.slug, format);
      return go(4);
    }
    if (step === 4) {
      setValidationAttempted(true);
      const problem = detailsProblem();
      if (problem) return setError(problem);
      if (selectedProgram) trackTrialStep(milestones.current, 'trial_details_validated', lang, selectedProgram.slug, format);
      if (family) return submitBooking(family);
      return go(5);
    }
  };

  const prevStep = () => {
    setError('');
    if (step === 3 && skipFormat) return go(1);
    go(Math.max(1, step - 1) as Step);
  };

  const confirmWaLink = (when: string, meetUrl: string | null) => {
    let msg = `${d.confirmMsg} (${details.childFirstName.trim()}) — ${programName}\n${d.sumWhen}: ${when}`;
    if (meetUrl) msg += `\n${d.sumLink}: ${meetUrl}`;
    return waLink(msg);
  };

  /** Programme, time (Riyadh), format and place — before verification and on confirmation. */
  const summary = (done: Booked | null) => {
    if (!selectedSlot) return null;
    const online = selectedSlot.format === 'online';
    const child = details.childFirstName.trim();
    return (
      <dl className="bk-sum">
        <div><dt>{d.sumProgram}</dt><dd><bdi>{programName}</bdi></dd></div>
        {child && <div><dt>{d.sumChild}</dt><dd>{child}</dd></div>}
        <div><dt>{d.sumWhen}</dt><dd>{done?.when ?? slotWhen(selectedSlot)}</dd></div>
        <div><dt>{d.sumFormat}</dt><dd>{online ? `💻 ${d.onlineTitle}` : `🏫 ${d.inPersonTitle}`}</dd></div>
        {online ? (
          done && (
            <div>
              <dt>{d.sumLink}</dt>
              <dd>
                {done.meetUrl ? (
                  <a href={done.meetUrl} target="_blank" rel="noopener noreferrer" dir="ltr">{done.meetUrl}</a>
                ) : d.linkLater}
              </dd>
            </div>
          )
        ) : (
          <div><dt>{d.sumPlace}</dt><dd><ClassroomLocation location={selectedSlot.location} lang={lang} /></dd></div>
        )}
      </dl>
    );
  };

  if (step === 6) {
    const done = booked ?? { when: selectedSlot ? slotWhen(selectedSlot) : '', meetUrl: null, emailInvite: false };
    return (
      <div className="w-box" ref={boxRef}>
        <div className="success-box">
          <div className="icon" aria-hidden="true">🎉</div>
          <h3>{d.successTitle}</h3>
          <p>{d.successDesc(details.childFirstName.trim())}</p>
          {summary(done)}
          {done.emailInvite && <p className="bk-note">{d.apptEmailSent}</p>}
          <a href={confirmWaLink(done.when, done.meetUrl)} target="_blank" rel="noopener noreferrer" className="btn bk-wa">
            {d.successWaBtn}
          </a>
        </div>
      </div>
    );
  }

  const allSteps: { n: Step; label: string }[] = [
    { n: 1, label: d.step1 }, { n: 2, label: d.step2 }, { n: 3, label: d.step3 }, { n: 4, label: d.step4 }, { n: 5, label: d.step5 },
  ];
  const visibleSteps = allSteps.filter(({ n }) => !(n === 2 && skipFormat) && !(n === 5 && family));
  const stepNumber = (i: number) => (lang === 'ar' ? (i + 1).toLocaleString('ar-SA') : String(i + 1));
  const headings: Record<number, string> = { 1: d.selectProgram, 2: d.selectFormat, 3: d.selectSlot, 4: d.fillDetails, 5: d.verifyTitle };

  return (
    <div className="w-box" ref={boxRef}>
      <div className="w-header">
        {/* WCAG 1.3.1: step indicators as semantic ordered list with aria-current */}
        <ol className="w-steps" aria-label={d.stepsLabel}>
          {visibleSteps.map(({ n, label }, i) => {
            // "٢. نوع الحصة" → name; numbers follow the VISIBLE steps. On phones only the current step shows its name.
            const name = label.split('. ').slice(1).join('. ');
            const done = step > n;
            return (
              <li
                key={n}
                className={`w-step ${step === n ? 'active' : done ? 'done' : ''}`}
                aria-current={step === n ? 'step' : undefined}
              >
                <span className="w-step-num">{done ? '✓' : stepNumber(i)}</span>
                <span className="w-step-name">. {name}</span>
              </li>
            );
          })}
        </ol>
        {step === 1 && (
          <ul className="bk-perks" aria-label={d.perksLabel}>
            {d.perks.map((perk) => <li key={perk}>{perk}</li>)}
          </ul>
        )}
        <h3>{headings[step]}</h3>
      </div>

      <div id="book-error" role="alert" aria-atomic="true" className={error ? 'err-box' : undefined}>{error}</div>

      <div className="w-content">
        {step === 1 && (
          <>
            {family && family.students.length > 0 && (
              <div className="bk-kids" role="group" aria-label={d.pickChild}>
                <span>{d.pickChild}</span>
                {family.students.map((kid) => {
                  const picked = details.childFirstName === kid.firstName && details.childBirthYear === String(kid.birthYear);
                  return (
                    <button
                      key={kid.id}
                      type="button"
                      aria-pressed={picked}
                      className={`fmt-q-btn ${picked ? 'sel' : ''}`}
                      onClick={() => {
                        setField('childFirstName', kid.firstName);
                        setBirthYear(String(kid.birthYear));
                      }}
                    >
                      {kid.firstName}
                    </button>
                  );
                })}
              </div>
            )}
            <div className="f-group bk-age-first">
              <label htmlFor="book-birth-year-first">{d.birthYearFirst}</label>
              <select id="book-birth-year-first" value={details.childBirthYear} onChange={(e) => setBirthYear(e.target.value)}>
                <option value="">--</option>
                {years.map((y) => <option key={y} value={y}>{y}</option>)}
              </select>
              <small className="f-hint">{childAge === null ? d.birthYearFirstHint : fittingPrograms.length > 0 ? d.childAgeIs(childAge) : d.childAgeOnly(childAge)}</small>
            </div>
            {childAge !== null && fittingPrograms.length === 0 && (
              <div className="bk-empty"><p>{d.noProgramForAge}</p></div>
            )}
            {childAge !== null && fittingPrograms.length > 0 && (
              <div className="prog-grid">
                {fittingPrograms.map((p) => {
                  const isSelected = p.id === programId;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      aria-pressed={isSelected}
                      className={`prog-card ${isSelected ? 'sel' : ''}`}
                      style={p.color ? ({ '--pc': p.color } as React.CSSProperties) : undefined}
                      onClick={() => {
                        if (p.id !== programId) {
                          setFormat(null);
                          setSlotId(null);
                        }
                        setProgramId(p.id);
                      }}
                    >
                      <div className="check">✓</div>
                      <h4><bdi>{p.nameEn}</bdi></h4>
                      {(lang === 'ar' ? p.taglineAr : p.taglineEn) && <p className="p-tag">{lang === 'ar' ? p.taglineAr : p.taglineEn}</p>}
                      <div className="p-age">{d.ageRange} {lang === 'ar' ? `${p.ageMin.toLocaleString('ar-SA')}–${p.ageMax.toLocaleString('ar-SA')}` : `${p.ageMin}–${p.ageMax}`} {d.years}</div>
                    </button>
                  );
                })}
              </div>
            )}
          </>
        )}

        {step === 2 && (formats.length === 0 ? (
          <div className="bk-empty">
            <p>{d.noFormats}</p>
            <button type="button" className="btn" onClick={() => go(1)}>
              {d.otherProgram}
            </button>
          </div>
        ) : (
          <div className="prog-grid fmt-grid" role="group" aria-label={d.selectFormat}>
            {formats.map((f) => {
              const isSelected = format === f;
              const count = programSlots.filter((s) => s.format === f && isBookable(s)).length;
              return (
                <button
                  key={f}
                  type="button"
                  aria-pressed={isSelected}
                  className={`prog-card fmt-card ${isSelected ? 'sel' : ''}`}
                  onClick={() => {
                    setFormat(f);
                    if (selectedSlot && selectedSlot.format !== f) setSlotId(null);
                  }}
                >
                  <div className="check">✓</div>
                  <div className="fmt-icon" aria-hidden="true">{f === 'online' ? '💻' : '🏫'}</div>
                  <h4>{f === 'online' ? d.onlineTitle : d.inPersonTitle}</h4>
                  <div className="p-age">{f === 'online' ? d.onlineDesc : d.inPersonDesc}</div>
                  <div className="fmt-count">{d.availableTimes(count)}</div>
                </button>
              );
            })}
          </div>
        ))}

        {step === 3 && (
          <div className="slot-list">
            {format === 'online' ? (
              <p className="slot-where">{d.onlineWhere}</p>
            ) : selectedSlot && selectedSlot.format === 'in_person' ? (
              <p className="slot-where"><ClassroomLocation location={selectedSlot.location} lang={lang} /></p>
            ) : null}
            {formatSlots.length === 0 ? (
              <div style={{ textAlign: 'center', padding: '40px 0', color: 'var(--mut)' }}>
                <p>{d.noSlots}</p>
                <button type="button" className="btn" style={{ marginTop: 14 }} onClick={() => window.location.reload()}>
                  {d.refreshSlots}
                </button>
              </div>
            ) : null}
            {formatSlots.map((s) => {
              const isFull = s.seatsLeft <= 0;
              const isSelected = s.id === slotId;
              const unconfirmed = s.format === 'in_person' && isCityOnlyLocation(s.location);
              const fmtLabel = s.format === 'online' ? d.online : d.inPerson;
              const slotInfo = (
                <>
                  <div className="slot-main">
                    <div className="slot-time">{slotWhen(s)}</div>
                    {s.format !== 'online' && (
                      <div className="slot-meta">
                        <span className="slot-fmt in-person">{fmtLabel}</span>
                        <span>{`📍 ${classroomLocation(s.location, lang)}`}</span>
                      </div>
                    )}
                  </div>
                  <div className="slot-action">
                    <div className="slot-seats">
                      {unconfirmed ? d.venueUnconfirmed : isFull ? d.fullSlot : s.seatsLeft === 1 ? d.availableOne : d.seatsLeft(s.seatsLeft)}
                    </div>
                  </div>
                </>
              );
              if (isFull || unconfirmed) {
                return (
                  <div key={s.id} className="slot-item full" aria-disabled="true">
                    {slotInfo}
                  </div>
                );
              }
              return (
                <button
                  key={s.id}
                  type="button"
                  aria-pressed={isSelected}
                  className={isSelected ? 'slot-item sel' : 'slot-item'}
                  onClick={() => setSlotId(s.id)}
                >
                  {slotInfo}
                </button>
              );
            })}
          </div>
        )}

        {step === 4 && (
          <div className="form-grid">
            {family && (
              <p className="bk-verified">
                {d.verifiedAs} <bdo dir="ltr">{family.phone}</bdo>
              </p>
            )}
            {family && family.students.some((kid) => String(kid.birthYear) === details.childBirthYear) && (
              <div className="bk-kids" role="group" aria-label={d.pickChild}>
                <span>{d.pickChild}</span>
                {family.students.filter((kid) => String(kid.birthYear) === details.childBirthYear).map((kid) => {
                  const picked = details.childFirstName === kid.firstName;
                  return (
                    <button
                      key={kid.id}
                      type="button"
                      aria-pressed={picked}
                      className={`fmt-q-btn ${picked ? 'sel' : ''}`}
                      onClick={() => setField('childFirstName', kid.firstName)}
                      disabled={isPending}
                    >
                      {kid.firstName}
                    </button>
                  );
                })}
              </div>
            )}
            <div className="f-group">
              <label htmlFor="book-parent-name">{d.parentName}</label>
              <input id="book-parent-name" {...fieldErrorProps(invalidFields.parentName)} type="text" autoComplete="name" maxLength={80} value={details.parentName} onChange={(e) => setField('parentName', e.target.value)} disabled={isPending} />
            </div>
            <div className="f-group">
              <label htmlFor="book-child-name">{d.childName}</label>
              <input id="book-child-name" {...fieldErrorProps(invalidFields.childFirstName)} type="text" maxLength={40} value={details.childFirstName} onChange={(e) => setField('childFirstName', e.target.value)} disabled={isPending} />
            </div>
            <div className="f-group">
              <span className="f-label" id="book-birth-year">{d.birthYear}</span>
              <p className="bk-fixed-year" aria-labelledby="book-birth-year">
                <bdi>{details.childBirthYear}</bdi>{childAge !== null && <> · {d.childAgeIs(childAge)}</>}{' '}
                <button type="button" className="bk-link" onClick={() => go(1)} disabled={isPending}>{d.changeAge}</button>
              </p>
            </div>
            <div className="f-group">
              <label htmlFor="book-email">{d.email}</label>
              <input id="book-email" {...fieldErrorProps(invalidFields.email, 'book-email-hint')} type="email" autoComplete="email" dir="ltr" style={{ textAlign: lang === 'ar' ? 'right' : 'left' }} value={details.email} onChange={(e) => setField('email', e.target.value)} disabled={isPending} />
              <small id="book-email-hint" className="f-hint">{d.emailHint}</small>
            </div>
            <label className="bk-consent">
              <input
                type="checkbox"
                {...fieldErrorProps(invalidFields.contactConsent)}
                checked={details.contactConsent}
                onChange={(e) => setField('contactConsent', e.target.checked)}
                disabled={isPending}
              />
              <span>{d.contactConsent}</span>
            </label>
          </div>
        )}

        {step === 5 && (
          <div className="bk-verify">
            <p className="bk-lead">{d.verifyDesc}</p>
            {summary(null)}
            {family ? (
              <p className="bk-verified" role="status">
                {isPending ? d.bookingNow : <>{d.verifiedAs} <bdo dir="ltr">{family.phone}</bdo></>}
              </p>
            ) : (
              <AccountFlow
                lang={lang}
                verifyOnly
                presetParentName={details.parentName}
                onAuthenticated={(me) => {
                  const fam = toFamily(me);
                  setFamily(fam);
                  submitBooking(fam);
                }}
              />
            )}
          </div>
        )}
      </div>

      <div className="w-acts">
        {step > 1 ? (
          <button type="button" className="btn ghost" style={{ color: 'var(--mut)', borderColor: 'var(--line)' }} onClick={prevStep} disabled={isPending}>{d.back}</button>
        ) : <div />}

        {step < 4 && !(step === 2 && formats.length === 0) && (
          <button type="button" className="btn y" onClick={nextStep}>{d.continue}</button>
        )}
        {step === 4 && (
          <button type="button" className="btn y" onClick={nextStep} disabled={isPending}>
            {family ? (isPending ? d.submitting : d.submit) : d.continue}
          </button>
        )}
        {step === 5 && family && (
          <button type="button" className="btn y" onClick={() => submitBooking(family)} disabled={isPending}>
            {isPending ? d.submitting : d.submit}
          </button>
        )}
      </div>
    </div>
  );
}
