# FunAdemy — CTO re-review (3 Dec 2026)

Scope: latest `main` (incl. ~26 commits since 26 Nov, most by Replit Agent) + the live site. Four parallel reviews (security, money, operations, product/live) + my own checks.

**Technical health:** typecheck clean · 932 + 27 tests pass · production build OK · `pnpm audit`: 0 known vulnerabilities · live pages 0.3–0.5 s.

## Fixed since 26 Nov
Online→in-person boot rewrite · trial seats per date · sweep secret + constant-time checks · fractional discount · renew-on-pending · Next.js advisories · simulated payments in prod · paid-but-no-seat visibility · expiry/settlement races · OTP old codes · public catalog prices · CSRF Origin middleware · OpenAI call outside DB transaction · font preloads (13 → 1) · kit pricing + shipments · bulk timetable tool · Watanona wall consent · privacy page names OpenAI/Moyasar/Tamara.

## Launch blockers (fix before opening enrollment)
### Bookings impossible today
- Live `/enroll` and program pages show only 7 demo in-person groups (Sept–Dec 2026, no venue, fake seat counts); trial slots are demo in-person slots that the booking flow rejects for "venue unconfirmed". No January online groups or online trial slots exist.
- The timetable tool creates groups, **not trial slots** — online trial slots must be created too (Slots tab).

### Money
- **N1 (High):** first paid month starts on the payment date, not the first class (`svc/enroll/checkout/route.ts:72`). December payers for 3 Jan classes would pay ~1 extra month over the term.
- **N4:** renewals not capped at the group's end date (`svc/account/renew/route.ts`).
- **N2/N3:** refunds always full (incl. unreturned kit), no 7-day rule, shipments not cancelled on refund; "refund + cancel" on a duplicate-flagged payment can cancel a seat another payment paid for.
- Published **terms** promise "full refund before start, pro-rata after" — contradicts the owner's 7-day rule.
- Receipts render "Total paid" for failed/expired payments; not labelled "not a tax invoice".
- Moyasar invoices have no `expired_at` (late payment after our 45-min hold); `sk_test_` keys accepted in production; creation reconciliation trusts the first provider result.

### Website (conversion)
- **/programs headings and program names invisible** (white on cream) — `globals.css:455` `.bg-white{color:#fff}`.
- Homepage says online-only; `/programs`, program pages, `/book`, `/enroll`, `/contact`, meta and `llms.txt` say in-person-only. "حضور من البيت في الرياض" wrongly limits online to Riyadh. Catalog caps 12/16 vs plan 8.
- No "book a free trial" button in the homepage hero/header (hero → #programs; header → mailto form that stores nothing). No sticky mobile CTA.
- Trial flow: phone code first, email required (owner approved optional email).
- Chat button covers WhatsApp, the OTP button, enroll links and the motion-pause toggle.
- Staff links (admin/instructor) and member-only links on the public homepage.
- Prices: no mention of VAT-inclusive 1380, 1950 first online month, kit by SMSA; `/enroll` still says "tax… confirm before paying".

### Ads readiness
- No analytics, no Meta/Snap/TikTok/Google tags, no UTM capture, no conversion events, no ads landing page.

### Operations
- Background jobs (payment sweep, trial reminders, NELC flush, retention) only run while the server is awake (in-process timer on autoscale); no cron; `SWEEP_SECRET` unset; trial-followup trigger uses `SESSION_SECRET`.
- `/healthz` is unreachable from outside (Google front end returns 404) and doesn't check the DB → no uptime monitoring possible.
- No renewal enforcement (7 grace days → pause) — join links ignore payment status.
- No CI for the main app; no destructive-schema check before publish; no restore drill/off-Replit backup copy.

### Security & privacy
- Rate limits keyed on spoofable first `X-Forwarded-For`; OTP send capped only per phone (SMS pumping).
- One shared admin password; 7-day stateless admin sessions (logout doesn't revoke); admin now exposes national IDs and home addresses.
- National IDs stored/returned in full (plaintext); ID existence check/squatting via `national_id_taken`.
- JSON-LD not escaped on program/blog pages + CSP report-only → admin-to-public stored XSS.
- Trial calendar events add all parents to one event without hiding guests (emails visible); consult booking needs no login and relays visitor text in Google invites.
- Privacy policy misses national IDs/NELC, Authentica SMS, delivery address/SMSA, hosting outside KSA, 3-year retention.

## Medium / later
Sibling discount only within one checkout · kit charged again when a child switches group (owner decision) · batch tool: holidays (Eid/Ramadan) not handled, no Meet links, no bounds · cascade deletes of payments/attendance · no VAT stored per payment, Tamara `tax_amount: 0` · fonts still 1.1–1.2 MB TTF per page · invented data (brick counter seeded 1847, LocalBusiness opening hours, "exclusive agent") · AI images unlabelled, off-brand share image · Arabic grammar/letter-spacing issues, 9px sideways scroll on phones · dead code (components/home, legacy schema probe, screenshots/) · agent notes contradict facts · Replit↔GitHub drift workflow.

## Owner decisions needed
1. Kit fee when a child switches group or re-enrolls (one kit per child vs every new enrollment).
2. Ramadan/Eid: pause, move, or keep classes (19:00 is near iftar); make-up policy.
3. Term: 3 Jan–3 Jun gives ~22 lessons, not 36–37 — confirm.
4. Approve refund wording for the terms page (7-day full refund; kit refundable only if returned).

## Recommended plan (4 weeks to 3 Jan)
1. **Week 1 — can't-book & money blockers:** billing start = first class; renewal cap; receipts; Moyasar expiry + test-key guard; website facts consistent; /programs headings; hero/header/sticky trial CTA; trial flow (choose → details → phone code, email optional); chat button position; remove staff links. Then owner creates groups + online trial slots.
2. **Week 2 — measure & run:** analytics + pixels + UTM + conversion events + ads landing page; cron tick endpoint + uptime monitor + `/svc/status`; IP/OTP abuse caps; admin session revocation + staff accounts.
3. **Week 3 — money policy:** refund rules (7-day, kit only if returned, cancel shipments), grace → pause job, Tamara sandbox test, Tabby, Daftra invoices.
4. **Week 4 — compliance & rehearsal:** privacy policy, national-ID masking, calendar privacy, JSON-LD escaping + CSP, CI, restore drill; full launch rehearsal with a test family.
