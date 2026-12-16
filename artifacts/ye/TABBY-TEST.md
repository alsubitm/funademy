# Funademy — Tabby Saudi test checkout

Open `/tabby-test?lang=ar&amount=1950` or `/tabby-test?lang=en&amount=1380` in the development site in a full browser tab. Use **only** Tabby's [test scenarios](https://docs.tabby.sa/testing-guidelines/testing-credentials) and test OTP `8888`. Never supply a real card, phone or identity. The success profile also supports cancellation. The result page offers half and remaining-balance refunds in the originating browser for 24 hours. Reopen that result in the same browser if confirmation is interrupted.

## Boundary

Only Next development on a Replit preview host (or isolated tests) accepts the test configuration. `TABBY_SECRET_KEY` and `TABBY_PUBLIC_KEY` must both be test keys. Set `TABBY_MERCHANT_CODE` for Saudi Arabia. Never put the secret in a client variable. Production does not expose the preview, payment API or widgets. This is **not** a switchable live gateway.

The programme preview quotes monthly tuition. The enrollment cart links to a synthetic order with the current total (including discounts and kit). Only the amount and language carry over. The synthetic checkout has no account history and uses a new test buyer fixture, a test address and one course item. Its amount is selectable by the tester; it is **not a trusted price for enrollment**. The provider stores the test transaction with a signed order reference. A verified full capture completes only that test order. No family cart, enrollment, ledger, notification, booking, invoice, ad conversion or seat is created, cleared or fulfilled. Never route a test callback to live pay-core.

## Callback setup for QA

No automatic registration: a workspace URL can change, and registration sends merchant-wide test events. From `artifacts/ye` on the approved, reachable QA workspace, use `NODE_ENV=development pnpm exec tsx scripts/tabby-test-webhook.ts check`, then replace `check` with `register` and check again. The script uses the Saudi v1 webhook API and a dedicated authentication header for `/svc/tabby-test?webhook=1`. Use `remove` before retiring the workspace or rotating keys. Do not leave a disposable fork registered. Without registration, the return page verifies and captures, but closing the browser before returning can leave an authorization uncaptured.

## [Checklist](https://docs.tabby.sa/pay-in-4-custom-integration/full-testing-checklist) — not submitted

| Area | Evidence and outstanding QA |
|---|---|
| Keys and environment | Test key guards, server-only secret, minimal public configuration, Saudi host, v2 payments. Automated tests reject live keys and deployments. Recheck network traffic in the final QA environment. |
| Product, cart, checkout | Official Saudi Promo and Card scripts, SAR to two decimals and AR/EN. Checked Arabic programme and test checkout, English checkout. The widget required an origin referrer. Verify Learn more / View options popups, signed-in cart additions/removals and mobile widths in both languages. Confirm plans with Tabby: the widget can advertise up to 24 months; the tested hosted plan was four payments. |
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
