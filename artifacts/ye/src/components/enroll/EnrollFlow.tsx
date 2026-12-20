'use client';

import { TabbyPreview } from '@/components/TabbyPreview';
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { track } from '@/lib/tracking';
import { enrollDict } from '@/app/(ar)/enroll/dict';
import { ClassroomLocation } from '@/components/ClassroomLocation';
import { isCityOnlyLocation } from '@/lib/classroom-location';
import { arabicDigits, WEEKDAYS_AR, WEEKDAYS_EN } from '@/lib/constants';
import { ONLINE_PLACE } from '@/lib/class-place';

type Lang = 'ar' | 'en';
type Student = { id: number; firstName: string; birthYear: number };
type Run = {
  id: number;
  program: { id: number; slug: string; nameAr: string; nameEn: string; ageMin: number; ageMax: number; color: string; kitCode: string };
  titleAr: string | null;
  titleEn: string | null;
  weekday: number;
  time: string;
  format: string;
  location: string | null;
  seatsLeft: number;
  monthlyPriceSar: number;
  /** One-time kit fee for new online enrollments (0 for in-person). */
  kitFeeSar: number;
  startDate: string;
  endDate: string;
};
type CartItem = {
  studentId: number;
  studentName: string;
  courseRunId: number;
  programNameAr: string;
  programNameEn: string;
  weekday: number;
  time: string;
  baseSar: number;
  /** Original monthly price, crossed out at the first checkout (welcome code). */
  listSar?: number;
  promoSar?: number;
  discountPct: number;
  kitSar: number;
  totalSar: number;
};
type Cart = {
  items: CartItem[]; subtotalSar: number; discountSar: number; totalSar: number; kitSar: number; needsDelivery: boolean;
  promoCode?: string | null; promoSar?: number;
};
const EMPTY_CART: Cart = { items: [], subtotalSar: 0, discountSar: 0, totalSar: 0, kitSar: 0, needsDelivery: false, promoCode: null, promoSar: 0 };
const DELIVERY_FIELDS = ['recipientName', 'recipientPhone', 'city', 'district', 'addressLine', 'nationalAddressCode', 'postalCode'] as const;
type Delivery = Record<(typeof DELIVERY_FIELDS)[number], string>;
type DoneItem = Partial<CartItem> & { studentName: string; programNameAr: string; programNameEn: string; totalSar: number; studentId: number; courseRunId: number };
type Done = { reference: string; totalSar: number; discountSar: number; items: DoneItem[]; simulated?: boolean };

const fmt = (lang: Lang, v: number | string) => (lang === 'ar' ? arabicDigits(v) : String(v));

function seatLabel(lang: Lang, count: number) {
  const d = enrollDict[lang];
  if (count <= 0) return d.full;
  if (count === 1) return d.oneSeat;
  if (lang === 'ar' && count === 2) return enrollDict.ar.twoSeats;
  const suffix = lang === 'ar' && count >= 3 && count <= 10 ? enrollDict.ar.fewSeats : d.seats;
  return `${fmt(lang, count)} ${suffix}`;
}

export function EnrollFlow({ lang, preselectProgramSlug, trialBookingId }: { lang: Lang; preselectProgramSlug?: string; trialBookingId?: number }) {
  const childHeadingId = useId();
  const childHeading = useRef<HTMLHeadingElement>(null);
  const focusAfterAdd = useRef(false);
  const d = enrollDict[lang];
  const weekdays = lang === 'ar' ? WEEKDAYS_AR : WEEKDAYS_EN;
  const accountHref = lang === 'ar' ? '/account' : '/en/account';

  const [loading, setLoading] = useState(true);
  const [selectedRunId, setSelectedRunId] = useState<number | null>(null);
  const [authed, setAuthed] = useState(false);
  const [students, setStudents] = useState<Student[]>([]);
  const [runs, setRuns] = useState<Run[]>([]);
  const [cart, setCart] = useState<Cart>(EMPTY_CART);
  const cartHeading = useRef<HTMLHeadingElement>(null);
  const removeButtons = useRef<(HTMLButtonElement | null)[]>([]);
  const removedIndex = useRef<number | null>(null);

  const [childId, setChildId] = useState<number | null>(null);
  const [provider, setProvider] = useState<string>('moyasar_mada');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<Done | null>(null);
  const [live, setLive] = useState<{ moyasar: boolean; tamara: boolean }>({ moyasar: false, tamara: false });
  const [avail, setAvail] = useState<{ moyasar: boolean; tamara: boolean }>({ moyasar: true, tamara: true });
  // Declared after the original state so existing hook order stays stable.
  const [delivery, setDelivery] = useState<Delivery>({ recipientName: '', recipientPhone: '', city: '', district: '', addressLine: '', nationalAddressCode: '', postalCode: '' });
  const [badField, setBadField] = useState<string | null>(null);
  const [removing, setRemoving] = useState(false);
  const [cartStatus, setCartStatus] = useState('');

  useLayoutEffect(() => {
    if (!focusAfterAdd.current || childId !== null) return;
    focusAfterAdd.current = false;
    childHeading.current?.focus();
  }, [childId]);

  useLayoutEffect(() => {
    const index = removedIndex.current;
    if (index === null || removing) return;
    removedIndex.current = null;
    // The next class takes the removed row's position unless it was last.
    const target = removeButtons.current[Math.min(index, cart.items.length - 1)];
    (target ?? cartHeading.current)?.focus();
  }, [cart, removing]);

  const errMsg = (k: string | null) => (k ? d.errors[k] ?? d.errors.generic : null);

  useEffect(() => {
    (async () => {
      // Returning from a live payment redirect?
      const params = new URLSearchParams(window.location.search);
      setSelectedRunId(Number(params.get('run')) || null);
      const paidId = params.get('paid');
      if (params.get('payfail')) setError('payment_failed');
      if (params.get('paypending')) setError('payment_pending');
      if (params.get('payreview')) setError('payment_review');
      if (paidId) {
        const doneRes = await fetch(`/svc/enroll/checkout?paymentId=${encodeURIComponent(paidId)}`, { cache: 'no-store' });
        if (doneRes.ok) {
          const dp = await doneRes.json();
          if (dp.enrollmentUnconfirmed) setError('payment_review');
          if (dp.paid) {
            setDone(dp);
            // Verified, family-scoped payment: report the enrollment to the ad platforms once.
            track('purchase', { id: paidId, value: dp.totalSar });
          }
        }
      }

      const [meRes, runsRes, cfgRes] = await Promise.all([
        fetch('/svc/account/me', { cache: 'no-store' }),
        fetch('/svc/enroll/runs', { cache: 'no-store' }),
        fetch('/svc/pay/config', { cache: 'no-store' }),
      ]);
      if (cfgRes.ok) {
        const cfg = await cfgRes.json();
        setLive({ moyasar: !!cfg.moyasar, tamara: !!cfg.tamara });
        const av = cfg.available ?? { moyasar: true, tamara: true };
        setAvail(av);
        // Never leave a hidden method selected.
        setProvider((p) => {
          const ok = (key: string) => (key === 'tamara' ? av.tamara : av.moyasar);
          if (ok(p)) return p;
          return av.moyasar ? 'moyasar_mada' : av.tamara ? 'tamara' : p;
        });
      }
      if (meRes.ok) {
        const me = await meRes.json();
        setAuthed(true);
        setStudents(me.students);
        if (me.students.length === 1) setChildId(me.students[0].id);
        // Prefill the kit delivery address from the last online checkout.
        const saved = me.deliveryAddress && typeof me.deliveryAddress === 'object' ? me.deliveryAddress : null;
        setDelivery((cur) => {
          const next = { ...cur };
          for (const f of DELIVERY_FIELDS) next[f] = typeof saved?.[f] === 'string' ? saved[f] : next[f];
          if (!next.recipientName && typeof me.parentName === 'string') next.recipientName = me.parentName;
          return next;
        });
        const cartRes = await fetch('/svc/enroll/cart', { cache: 'no-store' });
        if (cartRes.ok) setCart(await cartRes.json());
      }
      if (runsRes.ok) setRuns((await runsRes.json()).runs);
      setLoading(false);
    })().catch(() => {
      setError('generic');
      setLoading(false);
    });
  }, []);

  const year = new Date().getFullYear();
  const selectedChild = students.find((s) => s.id === childId) ?? null;

  const eligibleRuns = useMemo(() => {
    if (!selectedChild) return [];
    const age = year - selectedChild.birthYear;
    const list = runs.filter((r) => age >= r.program.ageMin && age <= r.program.ageMax)
      .sort((a, b) => Number(b.id === selectedRunId) - Number(a.id === selectedRunId));
    // preselected program first
    return preselectProgramSlug
      ? [...list].sort((a, b) => Number(b.program.slug === preselectProgramSlug) - Number(a.program.slug === preselectProgramSlug))
      : list;
  }, [runs, selectedChild, preselectProgramSlug, year, selectedRunId]);

  function applyCartChange(next: Cart) {
    setCart(next);
    const label = next.kitSar > 0 ? d.totalFirst : d.total;
    const discount = next.discountSar > 0
      ? ` ${d.siblingDiscount}: ${fmt(lang, next.discountSar)} ${d.sar}.`
      : '';
    setCartStatus(`${d.cartUpdated(fmt(lang, next.items.length))} ${label}: ${fmt(lang, next.totalSar)} ${d.sar}.${discount}`);
  }

  async function addToCart(courseRunId: number) {
    if (!childId) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch('/svc/enroll/cart', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ studentId: childId, courseRunId, trialBookingId }),
      });
      const data = await res.json();
      if (!res.ok) return setError(data.error ?? 'generic');
      focusAfterAdd.current = true;
      applyCartChange(data);
      setChildId(null);
    } catch {
      setError('generic');
    } finally {
      setBusy(false);
    }
  }

  async function removeItem(it: CartItem, index: number) {
    setRemoving(true);
    setError(null);
    try {
      const res = await fetch(`/svc/enroll/cart?studentId=${it.studentId}&courseRunId=${it.courseRunId}`, { method: 'DELETE' });
      if (!res.ok) return setError('remove_failed');
      const updated: Cart = await res.json();
      removedIndex.current = index;
      applyCartChange(updated);
    } catch {
      setError('remove_failed');
    } finally {
      setRemoving(false);
    }
  }

  async function checkout() {
    setBusy(true);
    setError(null);
    track('begin_checkout', { value: cart.totalSar, items: cart.items.length });
    try {
      const res = await fetch('/svc/enroll/checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ provider, lang, ...(cart.needsDelivery ? { delivery } : {}) }),
      });
      const data = await res.json();
      if (!res.ok) {
        setBadField(data.error === 'delivery_address_invalid' ? data.field ?? null : null);
        return setError(data.error ?? 'generic');
      }
      setBadField(null);
      if (data.redirectUrl) {
        // LIVE payment — continue on the provider's secure page.
        window.location.assign(data.redirectUrl);
        return;
      }
      setDone(data);
      setCart(EMPTY_CART);
    } catch {
      setError('generic');
    } finally {
      setBusy(false);
    }
  }

  if (loading) return <div className="enr-box" style={{ maxWidth: 640, margin: '40px auto 0' }} aria-busy="true" />;

  if (!authed) {
    return (
      <div className="enr-box" style={{ maxWidth: 900, margin: '40px auto 0' }}>
        <h2 style={{ fontSize: 26 }}>{lang === 'ar' ? 'المجموعات والأسعار الحالية' : 'Current groups and prices'}</h2>
        <p>{lang === 'ar' ? 'تصفّح دون تسجيل الدخول. يلزم حساب العائلة لاختيار الطفل وإتمام التسجيل.' : 'Browse without signing in. A family account is needed to select a child and enroll.'}</p>
        {error && <p role="alert">{errMsg(error)}</p>}
        {!runs.length && <p role="status">{lang === 'ar' ? 'لا توجد مجموعات متاحة للتسجيل حاليًا. تواصل معنا لمعرفة المستجدات.' : 'No groups are currently available for enrollment. Contact us for updates.'}</p>}
        {runs.map(r => {
          const unconfirmed = r.format === 'in_person' && (!r.location?.trim() || /^(riyadh|الرياض)$/i.test(r.location.trim()));
          const next = `${lang === 'ar' ? '' : '/en'}/enroll?program=${encodeURIComponent(r.program.slug)}&run=${r.id}`;
          return <article key={r.id} className="enr-run" style={{ marginBlock: 16, flexWrap: 'wrap' }}>
            <div className="r-main">
              <h3><bdi>{r.program.nameEn}</bdi></h3>
              <p>{r.format === 'online' ? ONLINE_PLACE[lang] : (lang === 'ar' ? 'حضوري' : 'In person')} · {weekdays[r.weekday]} {r.time} ({lang === 'ar' ? 'بتوقيت الرياض' : 'Riyadh time'})</p>
              <p>{new Date(r.startDate).toLocaleDateString(lang === 'ar' ? 'ar-SA-u-ca-gregory' : 'en-GB', { timeZone: 'Asia/Riyadh' })} – {new Date(r.endDate).toLocaleDateString(lang === 'ar' ? 'ar-SA-u-ca-gregory' : 'en-GB', { timeZone: 'Asia/Riyadh' })}</p>
              {r.format === 'in_person' && <ClassroomLocation location={r.location} lang={lang} />}
              <p>{fmt(lang, r.monthlyPriceSar)} {d.perMonth}</p>
              <TabbyPreview amount={r.monthlyPriceSar} lang={lang} source="product" />
              {r.kitFeeSar > 0 && <p>{d.kitOnce(fmt(lang, r.kitFeeSar))}</p>}
              <p>{lang === 'ar' ? 'السعر شامل ضريبة القيمة المضافة، وحصة واحدة في الأسبوع. يتجدد الاشتراك شهريًا من حساب العائلة. خصم ١٠٪ للإخوة على رسوم الحصص.' : 'Price includes VAT; one lesson a week. Renew monthly from your family account. 10% sibling discount on class fees.'}</p>
              {unconfirmed ? <p>{lang === 'ar' ? 'المقر قيد التأكيد — التسجيل غير متاح لهذه المجموعة.' : 'Venue to be confirmed — enrollment unavailable for this group.'}</p>
                : r.seatsLeft <= 0 ? <p>{d.full}</p>
                : <a className="acct-btn" style={{ width: 'auto', display: 'inline-flex' }} href={`${accountHref}?next=${encodeURIComponent(next)}`}>{d.goLogin}</a>}
            </div>
          </article>;
        })}
        <p style={{ marginBottom: 16 }}>{d.loginNeeded}</p>
        <a className="acct-btn" style={{ width: 'auto', textDecoration: 'none' }} href={accountHref}>
          {d.goLogin}
        </a>
      </div>
    );
  }

  if (done) {
    return (
      <div className="enr-box enr-done" style={{ maxWidth: 640, margin: '40px auto 0' }}>
        <div className="icon">🎉</div>
        <h2>{d.doneTitle}</h2>
        {done.simulated !== false && (
          <div className="enr-stub-note" style={{ display: 'inline-block', marginTop: 10 }}>{d.doneSimNote}</div>
        )}
        <p style={{ marginTop: 8 }}>
          {d.doneSub} <span className="ref">{done.reference}</span>
        </p>
        <h3 style={{ marginTop: 20 }}>{d.enrolled}</h3>
        {done.items.map((it) => (
          <div key={`${it.studentId}-${it.courseRunId}`} className="enr-cart-line" style={{ textAlign: 'start' }}>
            <div className="c-info">
              <div className="c-kid">{it.studentName}</div>
              <div className="c-prog">
                <bdi>{it.programNameEn}</bdi>
                {it.weekday != null ? ` — ${weekdays[it.weekday]} ${it.time ?? ''}` : ''}
                <div>{runs.find(r => r.id === it.courseRunId)?.format === 'online'
                  ? ONLINE_PLACE[lang]
                  : runs.some(r => r.id === it.courseRunId) && <ClassroomLocation location={runs.find((r) => r.id === it.courseRunId)?.location} lang={lang} />}</div>
              </div>
            </div>
            <div className="c-price">
              <span className="final">
                {fmt(lang, it.totalSar)} {d.sar}
              </span>
            </div>
          </div>
        ))}
        <div className="enr-cta-row">
          <a className="acct-btn" style={{ width: 'auto', textDecoration: 'none' }} href={accountHref}>
            {d.goPortal}
          </a>
          <a className="acct-btn ghost" style={{ textDecoration: 'none' }} href={lang === 'ar' ? '/' : '/en'}>
            {d.backHome}
          </a>
        </div>
      </div>
    );
  }

  if (students.length === 0) {
    return (
      <div className="enr-box" style={{ maxWidth: 560, margin: '40px auto 0', textAlign: 'center' }}>
        <p style={{ marginBottom: 16 }}>{d.noKids}</p>
        <a className="acct-btn" style={{ width: 'auto', textDecoration: 'none' }} href={accountHref}>
          {d.goKids}
        </a>
      </div>
    );
  }

  return (
    <div className="enr-grid">
      {/* Left: pick child + run */}
      <div className="enr-box enr-picker">
        {error && error !== 'remove_failed' && <div className="acct-err" role="alert">{errMsg(error)}</div>}
        <h3 id={childHeadingId} ref={childHeading} tabIndex={-1}>{d.chooseChild}</h3>
        <div className="enr-kids" role="group" aria-labelledby={childHeadingId}>
          {students.map((s) => (
            <button key={s.id} type="button" aria-pressed={childId === s.id} className={`enr-kid ${childId === s.id ? 'sel' : ''}`} onClick={() => setChildId(s.id)}>
              {s.firstName}
              <small>{d.ageNote(year - s.birthYear)}</small>
            </button>
          ))}
        </div>

        {selectedChild && (
          <>
            <h3>{d.chooseRun}</h3>
            {eligibleRuns.length === 0 && <div className="acct-empty">{d.noEligible}</div>}
            <div className="enr-runs">
              {eligibleRuns.map((r) => {
                const full = r.seatsLeft <= 0;
                const inCart = cart.items.some((i) => i.studentId === selectedChild.id && i.courseRunId === r.id);
                return (
                  <div key={r.id} className="enr-run">
                    <div className="r-dot" style={{ background: r.program.color }} />
                    <div className="r-main">
                      <div className="r-name"><bdi>{r.program.nameEn}</bdi></div>
                      <div className="r-meta">
                        {(lang === 'ar' ? r.titleAr : r.titleEn) ?? ''} · {weekdays[r.weekday]} {r.time}
                        {' · '}{r.format === 'online' ? ONLINE_PLACE[lang] : <ClassroomLocation location={r.location} lang={lang} />}
                      </div>
                      <div className={`r-seats ${r.seatsLeft <= 3 ? 'low' : ''}`}>
                        {seatLabel(lang, r.seatsLeft)}
                      </div>
                    </div>
                    <div className="r-actions">
                      <div className="r-price">
                        {fmt(lang, r.monthlyPriceSar)} {d.perMonth}
                      </div>
                      {r.kitFeeSar > 0 && <div className="r-meta">{d.kitOnce(fmt(lang, r.kitFeeSar))}</div>}
                      <button
                        className="acct-btn"
                        disabled={busy || removing || full || inCart || (r.format === 'in_person' && isCityOnlyLocation(r.location))}
                        onClick={() => addToCart(r.id)}
                      >
                        {inCart ? d.inCart : full ? d.full : busy ? d.adding : d.addToCart}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        )}
      </div>

      {/* Right: cart + payment */}
      <div className="enr-box enr-cart">
        <h3 ref={cartHeading} tabIndex={-1}>{d.cartTitle}</h3>
        <div
          role="status"
          aria-live="polite"
          aria-atomic="true"
          style={{ position: 'absolute', width: 1, height: 1, overflow: 'hidden', clipPath: 'inset(50%)' }}
        >
          {cartStatus}
        </div>
        {cart.items.length === 0 ? (
          <div className="acct-empty">{d.cartEmpty}</div>
        ) : (
          <>
            {cart.items.map((it, index) => (
              <div key={`${it.studentId}-${it.courseRunId}`} className="enr-cart-line">
                <div className="c-info">
                  <div className="c-kid">{it.studentName}</div>
                  <div className="c-prog">
                    <bdi>{it.programNameEn}</bdi> — {weekdays[it.weekday]} {it.time}
                  </div>
                </div>
                <div className="c-price">
                  {(it.discountPct > 0 || (it.promoSar ?? 0) > 0) && (
                    <div className="base off">
                      {fmt(lang, (it.listSar ?? it.baseSar) + it.kitSar)} {d.sar}
                    </div>
                  )}
                  <div className="final">
                    {fmt(lang, it.totalSar)} {d.sar}
                  </div>
                  {(it.promoSar ?? 0) > 0 && cart.promoCode && <span className="tag promo">{d.promoTag(cart.promoCode)}</span>}
                  {it.discountPct > 0 && <span className="tag">{d.siblingDiscount}</span>}
                  {it.kitSar > 0 && <div className="base">{d.kitIncluded(fmt(lang, it.kitSar))}</div>}
                </div>
                <button
                  className="acct-btn danger"
                  disabled={busy || removing}
                  aria-label={d.removeClass(it.studentName, it.programNameEn, weekdays[it.weekday], it.time)}
                  ref={(button) => { removeButtons.current[index] = button; }}
                  onClick={() => removeItem(it, index)}
                >
                  {d.remove}
                </button>
              </div>
            ))}
            {error === 'remove_failed' && <div className="acct-err" role="alert">{d.removeFailed}</div>}
            <div className="enr-totals">
              <div className="row">
                <span>{cart.kitSar > 0 ? d.classFees : d.subtotal}</span>
                <span>
                  {fmt(lang, cart.subtotalSar - cart.kitSar + (cart.promoSar ?? 0))} {d.sar}
                </span>
              </div>
              {(cart.promoSar ?? 0) > 0 && cart.promoCode && (
                <div className="row promo" data-testid="row-welcome-code">
                  <span>{d.promoLine(cart.promoCode)}</span>
                  <span>
                    −{fmt(lang, cart.promoSar ?? 0)} {d.sar}
                  </span>
                </div>
              )}
              {cart.kitSar > 0 && (
                <div className="row">
                  <span>{d.kitLine}</span>
                  <span>
                    {fmt(lang, cart.kitSar)} {d.sar}
                  </span>
                </div>
              )}
              {cart.discountSar > 0 && (
                <div className="row">
                  <span>{(cart.promoSar ?? 0) > 0 ? d.siblingDiscount : d.discount}</span>
                  <span>
                    −{fmt(lang, cart.discountSar)} {d.sar}
                  </span>
                </div>
              )}
              <div className="row grand">
                <span>{cart.kitSar > 0 ? d.totalFirst : d.total}</span>
                <span>
                  {fmt(lang, cart.totalSar)} {d.sar}
                </span>
              </div>
            </div>

            <TabbyPreview amount={cart.totalSar} lang={lang} source="cart" />
            {cart.needsDelivery && (
              <fieldset className="enr-delivery" style={{ marginTop: 20, border: 0, padding: 0 }}>
                <legend><h3 style={{ margin: 0 }}>{d.deliveryTitle}</h3></legend>
                <p style={{ margin: '6px 0 12px' }}>{d.deliveryNote}</p>
                {DELIVERY_FIELDS.map((f) => (
                  <div key={f} className="acct-field">
                    <label htmlFor={`delivery-${f}`}>{d.deliveryFields[f]}</label>
                    <input
                      id={`delivery-${f}`}
                      value={delivery[f]}
                      onChange={(e) => { setDelivery({ ...delivery, [f]: e.target.value }); if (badField === f) setBadField(null); }}
                      aria-invalid={badField === f}
                      dir={f === 'recipientPhone' || f === 'nationalAddressCode' || f === 'postalCode' ? 'ltr' : undefined}
                      inputMode={f === 'recipientPhone' || f === 'postalCode' ? 'numeric' : undefined}
                      autoComplete={f === 'recipientName' ? 'name' : f === 'recipientPhone' ? 'tel' : f === 'city' ? 'address-level2' : f === 'postalCode' ? 'postal-code' : f === 'addressLine' ? 'street-address' : 'off'}
                      required={f === 'recipientName' || f === 'city' || f === 'district' || f === 'addressLine'}
                      style={badField === f ? { borderColor: '#c0392b' } : undefined}
                    />
                  </div>
                ))}
              </fieldset>
            )}

            <h3 style={{ marginTop: 20 }}>{d.payTitle}</h3>
            {!avail.moyasar && !avail.tamara ? (
              <div className="acct-err" role="alert">{d.noPayMethods}</div>
            ) : (
              <>
                <div className="enr-stub-note">
                  {(provider === 'tamara' ? live.tamara : live.moyasar) ? d.liveNote : d.stubNote}
                </div>
                <div className="enr-pay-opts">
                  {Object.entries(d.providers)
                    .filter(([key]) => (key === 'tamara' ? avail.tamara : avail.moyasar))
                    .map(([key, label]) => (
                      <button key={key} className={`enr-pay ${provider === key ? 'sel' : ''}`} aria-pressed={provider === key} onClick={() => setProvider(key)}>
                        {label}
                      </button>
                    ))}
                </div>
                <button className="acct-btn" onClick={checkout} disabled={busy || removing}>
                  {busy ? d.paying : (provider === 'tamara' ? live.tamara : live.moyasar) ? d.payNowReal : d.payNow}
                </button>
              </>
            )}
          </>
        )}
      </div>
    </div>
  );
}
