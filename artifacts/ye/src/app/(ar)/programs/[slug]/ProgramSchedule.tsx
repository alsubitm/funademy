"use client";

import { useEffect, useState } from 'react';
import { formatTrialWhen } from '@/lib/trial-when';
import { arabicDigits } from '@/lib/constants';
import type { ProgramSlot } from '@/lib/program-detail-data';
import { retryProgramSchedule } from './retryProgramSchedule';
import { programDict } from './dict';

export function ProgramSchedule({ slug, initialSlots, lang }: {
  slug: string;
  initialSlots: ProgramSlot[];
  lang: 'ar' | 'en';
}) {
  const [updatedSlots, setUpdatedSlots] = useState<ProgramSlot[] | null>(null);
  const [refreshDue, setRefreshDue] = useState(false);
  const [checking, setChecking] = useState(false);
  const [failed, setFailed] = useState(false);
  const slots = updatedSlots ?? initialSlots;
  const unconfirmed = slots.some(slot => slot.seatsLeft === null);
  const d = programDict[lang];
  const isAr = lang === 'ar';

  useEffect(() => {
    setRefreshDue(false);
    if (!slots.length || unconfirmed) return;
    const timer = setTimeout(() => setRefreshDue(true), 5 * 60_000);
    return () => clearTimeout(timer);
  }, [slots, unconfirmed]);

  async function retry() {
    setChecking(true);
    setFailed(false);
    try {
      const fresh = await retryProgramSchedule(slug).catch(() => null);
      if (fresh) {
        setUpdatedSlots(fresh);
        setRefreshDue(false);
      } else {
        setUpdatedSlots(slots.map(slot => ({ ...slot, seatsLeft: null })));
        setFailed(true);
      }
    } finally {
      setChecking(false);
    }
  }

  return (
    <div className="prog-slots" aria-live="polite" aria-busy={checking}>
      <h4>{d.scheduleTitle}</h4>
      {slots.length === 0 ? (
        <div className="text-center text-sm opacity-60 py-4" style={{fontFamily: 'var(--font-mono)'}}>
          {isAr ? 'لا توجد مواعيد متاحة حالياً.' : 'No slots currently available.'}
        </div>
      ) : (
        <div className="sched-list">
          {slots.map(slot => {
            const isFull = slot.seatsLeft !== null && slot.seatsLeft <= 0;
            return (
              <div key={slot.id} className={`sched-item ${isFull ? 'full' : ''}`}>
                <div>
                  <time className="sched-time" dateTime={slot.nextStartsAt.toISOString()}>
                    {formatTrialWhen(slot.nextStartsAt, lang)}
                  </time>
                  {slot.location && <div className="sched-loc">{slot.location}</div>}
                </div>
                <div className={`sched-seats ${slot.seatsLeft === null ? 'unknown' : isFull ? 'full' : ''}`}>
                  {slot.seatsLeft === null ? d.availabilityUnconfirmed
                    : isFull ? d.fullWaitlist
                    : slot.seatsLeft === 1 ? d.oneSeat
                    : `${isAr ? arabicDigits(slot.seatsLeft) : slot.seatsLeft} ${d.seatsLeft}`}
                </div>
              </div>
            );
          })}
        </div>
      )}
      {(unconfirmed || refreshDue) && (
        <>
          <button type="button" className="btn-ghost-dark mt-3" disabled={checking} onClick={retry}>
            {checking ? d.checkingSeats : unconfirmed ? d.retrySeats : d.refreshSeats}
          </button>
          {failed && <p>{d.retryFailed}</p>}
        </>
      )}
    </div>
  );
}
