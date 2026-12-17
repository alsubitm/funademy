# Funademy — Tabby Saudi test checkout

Open `/tabby-test?lang=ar&amount=1950` or `/tabby-test?lang=en&amount=1380` in the development site in a full browser tab. Use **only** Tabby's [test scenarios](https://docs.tabby.sa/testing-guidelines/testing-credentials) and test OTP `8888`. Never supply a real card, phone or identity. The success profile also supports cancellation. The result page offers half and remaining-balance refunds in the originating browser for 24 hours. Reopen that result in the same browser if confirmation is interrupted.

## Boundary

Only Next development on a Replit preview host (or isolated tests) accepts the test configuration. `TABBY_SECRET_KEY` and `TABBY_PUBLIC_KEY` must both be test keys. Set `TABBY_MERCHANT_CODE` for Saudi Arabia. Never put the secret in a client variable. Production does not expose the preview, payment API or widgets. This is **not** a switchable live gateway.

The programme preview quotes monthly tuition. The enrollment cart links to a synthetic order with the current total (including discounts and kit). Only the amount and language carry over. The synthetic checkout has no account history and uses a new test buyer fixture, a test address and one course item. Its amount is selectable by the tester; it is **not a trusted price for enrollment**. The provider stores the test transaction with a signed order reference. A verified full capture completes only that test order. No family cart, enrollment, ledger, notification, booking, invoice, ad conversion or seat is created, cleared or fulfilled. Never route a test callback to live pay-core.

## Callback setup for QA

No automatic registration: a workspace URL can change, and registration sends merchant-wide test events. From `artifacts/ye` on the approved, reachable QA workspace, use `NODE_ENV=development pnpm exec tsx scripts/tabby-test-webhook.ts check`, then replace `check` with `register` and check again. The script uses the Saudi v1 webhook API and a dedicated authentication header for `/svc/tabby-test?webhook=1`. Use `remove` before retiring the workspace or rotating keys. Do not leave a disposable fork registered. Without registration, the return page verifies and captures, but closing the browser before returning can leave an authorization uncaptured.

## Mobile QA — 16 December 2026

Before browser testing, Tabby's Saudi [widget service](https://checkout.tabby.sa/widgets/api/web) returned these offers for the configured **test merchant** (SAR, monthly). Each cell is the advertised installment **/ total fees** for that plan, not the amount due to FunAdemy. Compare the cart with the principal, not with rounded installments multiplied by their count.

| Payments | 1,380 principal | 2,622 principal | 1,950 principal |
|---|---:|---:|---:|
| 3 | 460 / 0 | 874 / 0 | 650 / 0 |
| 4 | 348.97 / 15.87 | 663.04 / 30.15 | 493.10 / 22.42 |
| 6 | 245.84 / 95.03 | 467.11 / 180.66 | 347.39 / 134.34 |
| 8 | 192.23 / 157.84 | 365.24 / 299.92 | 271.63 / 223.05 |
| 12 | 134.89 / 238.66 | 256.30 / 453.60 | 190.61 / 337.30 |
| 24 | 78.39 / 501.36 | 148.95 / 952.80 | 110.77 / 708.46 |

Tabby's [checkout API](https://docs.tabby.sa/api-reference/checkout/session-payload-model) returned a test schedule with two future payments of 460 or 874 respectively for the success buyer at 1,380 and 2,622, consistent with three payments including the initial payment. The earlier hosted four-payment observation was a different session. Widget offers are **not** approval for every buyer, confirmation of live merchant terms or a guarantee of the hosted options.

### Browser results (390 × 844 viewport, not a physical device)

- **Product:** `/enroll` (Arabic RTL) and `/en/enroll` (English LTR), signed out. Learn more opened all six offers at 1,380. Internal scrolling reached Continue shopping without moving the underlying page. X dismissed both.
- **Cart:** signed in with two test children, same online run, no kit. Adding the sibling or removing them initially blanked the widget until reload, despite correct totals. After remounting the widget per quote, both languages passed without reloading: 1,380 → 2,760 − 138 sibling discount = 2,622 → 1,380 → empty. One widget at each non-empty step. Opened and closed the popup each time: three-payment amounts 460 → 874 → 460 and 24-payment amounts 78.39 → 148.95 → 78.39. Empty cart removed both widget and test link.
- **Test checkout:** followed the cart link with `amount=2622.00` and matching `lang` in both languages. Promo Learn more and Card View options opened and closed with the expected 874 and 148.95 endpoints. No order or charge. English checkout content was LTR inside an Arabic RTL document. The floating chat control could overlap cart controls at this width, notably Arabic Remove.

## [Checklist](https://docs.tabby.sa/pay-in-4-custom-integration/full-testing-checklist) — not submitted

| Area | Evidence and outstanding QA |
|---|---|
| Keys and environment | Test key guards, server-only secret, minimal public configuration, Saudi host, v2 payments. Automated tests reject live keys and deployments. Recheck network traffic in the final QA environment. |
| Product, cart, checkout | Official Saudi Promo and Card scripts, SAR to two decimals and AR/EN. Keep the origin referrer. Both languages passed mobile popup and signed-in cart checks above. Test offers confirmed via Tabby’s widget API; live merchant terms not assessed. |
| Eligibility and placement | Test API accepted success and hosted-rejection fixtures; pre-scoring rejection disabled placement. Full session only on click, same-window redirect, fresh signed order per attempt. No reusable checkout URL saved. Verify repeated-account history, checkout expiry and cart clearing only if implementing live enrollment. |
| Hosted flows | Browser verified success at SAR 1,950 with full capture, pre-scoring reject, hosted reject and cancellation. Both unsuccessful hosted flows showed zero captured. Repeat on Arabic and mobile. |
| Verification and webhooks | Handler authenticates and retrieves authoritative state before acting. Automated tests cover lost return, duplicate and late callbacks, wrong identity/amount/currency and timeout retry with the same reference. **Pending on registered QA host:** authorize and close tab before redirect, verify authorized → authorized with full capture → closed and HTTP 200 delivery. Confirm in merchant dashboard. |
| Refunds and close | Browser verified SAR 975 partial, then SAR 975 remaining, final refunded SAR 1,950. Reference replay and refund limits checked with fixtures. Confirm dashboard totals, provider replay of the same reference, full single refund and release of an uncaptured authorization before signoff. |
| Scope | KSA web only. Native SDK and other countries not applicable. Do not submit for QA until pending checks are resolved or Tabby agrees on exclusions. |

## Workspace QA attempt — 2026-12-16

Test only. The script returned **Not registered → registered → Registered**. The English success fixture passed eligibility and reached hosted plan selection after test OTP. The browser did not retain the payment UUID from the create response across same-tab navigation. Without that ID the payment and capture could not be verified, so testing stopped before approval. No retry or substitute ID was used. The script removed the webhook and the final check returned **Not registered**. The hosted tab was closed without approving or returning to Funademy.

| Item | Result | Tabby payment ID | Amount / evidence |
|---|---|---|---|
| Temporary registration and cleanup | Passed | N/A | Registration and removal confirmed by separate checks. |
| Close tab after authorization; HTTP 200 and exactly one full capture | Could not complete | Not recorded | SAR 1,950.00 requested. No approval; delivery, capture count and closed status not verified. |
| Single full refund | Could not complete | N/A | Not attempted; no verified captured payment for this run. |
| Release uncaptured authorization | Could not complete | N/A | Not attempted; no authorization approved. |
| Arabic/mobile success, rejection, cancellation and Learn more / View options popups | Could not complete | N/A | Not attempted after the stop condition. |
| Plan comparison | Passed (observation only) | Not recorded | For SAR 1,950.00 the widget advertised from SAR 110.77/month, up to 24 payments. Hosted checkout showed 4 payments by default (SAR 493.10/month displayed, including SAR 5.62 monthly processing fee) and a 3-payment option. No 24-payment option was shown. |

## Workspace QA attempt 2 — 2026-12-16

Direct preview `POST /svc/tabby-test` recorded the UUID before navigation. The browser used the returned hosted URL and the published English success fixture. No code changes. All amounts are test SAR.

| Item | Result | Tabby payment ID | Amount / evidence |
|---|---|---|---|
| Temporary webhook registration and cleanup | Passed | N/A | Script: Not registered → register → Registered → remove → Not registered. |
| Authorization and one full capture | Passed | `01a27df6-7ea0-874b-bf15-92d65037186b` | Read-only Tabby API observations (UTC): 08:27:30 CREATED; 08:28:17 AUTHORIZED with no captures; 08:28:24 CLOSED with exactly one capture of 1,950.00 and no refunds. |
| Close before return and confirm webhook HTTP 200 | Could not complete | `01a27df6-7ea0-874b-bf15-92d65037186b` | Hosted success redirected before the tab-close action. Preview logs show the success return and ordinary status POST, not a POST to `/svc/tabby-test?webhook=1`. Cannot attribute the 1,950.00 capture to a webhook. Stopped here. |
| Single full refund | Could not complete | `01a27df6-7ea0-874b-bf15-92d65037186b` | Not attempted after stop; 0.00 refunded of 1,950.00. |
| Release uncaptured authorization | Could not complete | N/A | No further test order created. |
| Arabic/mobile success, rejection, cancellation and both popups | Could not complete | N/A | Not attempted after stop. |
| Plan comparison | Observed | `01a27df6-7ea0-874b-bf15-92d65037186b` | Widget: from 110.77/month, up to 24 payments. Hosted default: four payments, 493.10/month displayed including 5.62 monthly processing fee. |

## Workspace QA attempt 3 — 2026-12-16

Preview only, published Tabby test fixtures. Each new checkout used a direct `POST /svc/tabby-test` create; the payment UUID was recorded before hosted navigation. Amounts below are SAR, timestamps UTC. A and B used immediate tab closure on hosted approval, not request interception. The browser actions and preview logs agree: A had only eligibility and creation POSTs, B only creation in its approval window. Neither UUID appeared in a return GET, and no extra ordinary status POST followed either approval. Logs show paths, not POST bodies. Payment reads went directly to Tabby; cleanup used the existing test settlement actions.

| Item | Result | Tabby payment ID | Amounts and evidence |
|---|---|---|---|
| A — Release authorization without webhook | Passed | `01a27e00-b3e8-88c0-a414-bf2c0d4daa27` | Not registered. Hosted success detected 1.503 s after Continue; tab closed before return. 08:39:32 AUTHORIZED 1,950.00 with no captures. After close, 08:39:33 CLOSED, captured 0.00. |
| B — Register callback | Passed | N/A | Check: Not registered → register → check: Registered. |
| B — Capture by webhook alone | Could not complete | `01a27e02-1760-8bdb-8c12-4fd053dc57f2` | Hosted success detected 1.266 s after Continue; tab closed before return. CREATED 08:40:31 → AUTHORIZED 1,950.00 at 08:40:38. Still AUTHORIZED at 08:45:11 with zero captures. No `POST /svc/tabby-test?webhook=1` in preview logs through removal, so no HTTP 200 or webhook capture to confirm. Delivery cause unknown. Released for cleanup: CLOSED 08:45:12, captured 0.00. |
| C — Single full refund of attempt 2 | Passed | `01a27df6-7ea0-874b-bf15-92d65037186b` | Before: one 1,950.00 capture, zero refunds. One full refund action; Tabby confirmed exactly one 1,950.00 refund at 08:41:00. |
| D — Arabic desktop success | Passed | `01a27e07-0518-8a94-bb12-dcf325d76a9b` | Arabic hosted success and matching return. Hosted tab opened at desktop size; separate mobile run below. Captured 1,950.00, refunded 1,950.00. |
| D — Arabic mobile success | Passed | `01a27e0a-e930-88f0-a41a-9da92f3a357a` | Arabic confirmation, CLOSED; captured 1,950.00, refunded 1,950.00. |
| D — Arabic mobile rejection | Passed | `01a27e08-a710-8d30-af19-03ff0087e13e` | 1,950.00 requested. Hosted rejection → return-to-store button → Arabic failure message. REJECTED, captured 0.00. |
| D — Arabic mobile cancellation | Passed | `01a27e0a-0e70-80bb-bb11-80db5b58d406` | 1,950.00 requested. Cancelled at OTP, Arabic cancellation message. EXPIRED, captured 0.00. |
| D — English mobile success | Passed | `01a27e0b-cfa8-8df8-921c-6254f023e8c1` | English confirmation, CLOSED; captured 1,950.00, refunded 1,950.00. |
| D — English mobile rejection | Passed | `01a27e0c-d178-8962-a612-7e67737ac25a` | 1,950.00 requested. Hosted rejection → Back to store → English failure message. REJECTED, captured 0.00. |
| D — English mobile cancellation | Passed | `01a27e0d-ac38-8754-a31d-11da42995734` | 1,950.00 requested. Cancelled at OTP, English cancellation message. EXPIRED, captured 0.00. |
| D — Programme popups (AR/EN) | Passed | N/A | Bricks Challenge 1,380.00: tapped Learn more inside the promo in each language. Both panels opened, fit and closed. Arabic text was exposed as static text in the accessibility snapshot. |
| D — Test cart and checkout popups (AR/EN) | Passed | N/A | Learn more and View options opened, fit and closed in both languages. At 1,950.00 the panels listed 3, 4, 6, 8, 12 and 24 payments (from 110.77/month). Hosted default observed: four payments, 493.10/month including 5.62 monthly processing fee. Longer hosted plans not verified. |
| E — Remove temporary webhook | Passed | N/A | Removed via the registration script; final check: Not registered. |

Mobile checks used a 390 × 844 browser viewport, not physical devices. Final provider reads at 08:53:18–20 confirmed all ten IDs: two releases, four fully refunded captures, two rejections and two expirations. No open authorizations or unrefunded captures. No live fulfillment or QA submission.

## Main workspace sandbox QA — 2026-12-16 (UTC)

Payment `01a27f49-ca00-8b98-971a-1be05a1bab61`, SAR 1,950.00. **Not ready for permanent API signoff.** No submission or publication.

| Check | Outcome | Evidence |
|---|---|---|
| Registration and browser closure | Passed | Initially absent. Tabby listed the exact callback URL, expected header name and test flag. Hosted success at +1,269 ms, closed tab at +1,363 ms. No return GET or subsequent status POST for this order. |
| Automatic webhook capture | Not demonstrated | CREATED 14:38:33; AUTHORIZED with no captures 14:38:57 through 14:44:32. No callback POST observed in app logs through removal. Authorization, capture, close and both refund deliveries and their HTTP 200s remain unverified. Obtain provider-side attempt logs; retries may outlast this window. |
| Test recovery, not webhook capture | Passed | Explicit sandbox status reconciliation at 14:44:32. Tabby then showed CLOSED with exactly one full capture. |
| Refunds and balance | Passed | SAR 975.00 at 14:44:40 and SAR 975.00 at 14:44:43. At 14:46:20 provider confirmed exactly one capture and two refunds, three distinct operation references, SAR 0.00 net. |
| Cleanup | Passed | Removed test callback; check returned Not registered at 14:46:02. |

10/10 isolated Tabby tests passed. Fixture coverage does not substitute for delivery evidence. See the accompanying Funademy Tabby sandbox QA evidence report for official checklist coverage and remaining gaps.
