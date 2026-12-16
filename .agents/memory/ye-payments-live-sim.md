---
name: YE payments live/simulated switching
description: How Funademy payment providers go live and the invariants around pending enrollments/seats
---

Providers auto-switch to live by secret presence: Moyasar when `MOYASAR_SECRET_KEY` set, Tamara when `TAMARA_API_TOKEN` set. No flag needed — absence means simulated mode, clearly badged in UI/receipts.

**Why:** dev/preview must keep working with no credentials; the merchant adds secrets and live payments start with zero code changes.

**Key invariants:**
- Seats + `pending` enrollments + `initiated` payment created atomically BEFORE redirect to provider page.
- Settlement (return URL and webhooks) re-verifies status via provider API (`verifyPayment`) — never trusts redirect params. Guarded `updateMany` makes initiated→paid/failed idempotent.
- Tamara: only returns `paid` after capture succeeds or status is `fully_captured`. Authorised-but-uncaptured → `pending`.
- Timeout sweep marks overdue payments `expired` (not `failed`): seats released but payment remains reconcilable. If provider later confirms paid, `finalizePayment` re-seats or logs for refund. Terminal failure uses `failed` status only when provider explicitly declines.
- Payment creation failures are classified by certainty: definitive non-retryable 4xx rejections release enrollment holds immediately; timeout/network/5xx/incomplete 2xx outcomes remain `initiated` and must never trigger a blind retry.
- Internal `INIT-*` references are resolved by the provider order reference before every verification path (return, webhook, sweep). Unknown lookup remains pending with an admin alert; only a found provider reference may be verified.
- Renewal creation is serialized per enrollment and reuses an outstanding initiated operation, preventing a client retry after a lost response from creating a second provider checkout.

**Why:** a provider can create a real checkout even when its response is lost or incomplete; releasing the seat or retrying creation in that state can cause overselling or duplicate charges.

**How to apply:** check `providerLive()` in `src/lib/payments.ts`; never hardcode a test-mode boolean. Any new creation path must preserve the definitive-vs-ambiguous distinction and reconcile placeholders centrally before provider verification. Webhook expiry uses `SWEEP_SECRET` or `ADMIN_PASSWORD`.

## Refunds (admin)
Provider refunds are external financial ops: claim `paid → refunding` atomically (guarded updateMany) BEFORE calling the provider so concurrent requests can't duplicate the refund. Classify failures — definitive pre-execution rejections (4xx, lookup failures) roll back to `paid`; ambiguous outcomes (timeout/5xx/lost response) reconcile by re-reading provider state, and if still unknown stay `refunding` (fail closed, manual reconciliation) — never auto-retry an unknown refund.

## Webhook verification schemes (per official docs — do not "generalize" to HMAC headers)
- Moyasar does NOT sign webhooks with an HMAC header: every payload carries a `secret_token` field to compare (timing-safe) against MOYASAR_WEBHOOK_SECRET.
- Tamara sends a JWT `tamaraToken` (HS256, signed with the notification token) in `Authorization: Bearer` and/or `?tamaraToken=` query param — verify sig + alg pin + exp; no body HMAC.
**Why:** initial implementation assumed body-HMAC headers for both; real production webhooks would all have been 401-rejected.
**How to apply:** any new payment provider webhook — check the provider's actual notification-auth spec before coding; never assume a signature header convention.

## Findings from production systems check (2026-08-12)
- Tamara live rejected ALL checkouts with `payment_type_unsupported`; the
  merchant account itself had NO payment types enabled — verify with
  `GET https://api.tamara.co/checkout/payment-types?country=SA&currency=SAR`
  (Bearer TAMARA_API_TOKEN). `[]` means an account-side problem (Tamara must
  enable PAY_BY_INSTALMENTS) — no code fix applies.
- MOYASAR_WEBHOOK_SECRET being set does NOT mean cards are live: without
  MOYASAR_SECRET_KEY the published site completed a real family's 1380 SAR
  enrollment as a flagged SIMULATED payment. Sim-in-prod is a revenue hole;
  either set the key or hide unconfigured methods in prod (follow-up task).
- Live-by-presence keys leak into vitest unless stripped in tests/setup-env.ts
  (see ye-tests-isolation).

## Tabby sandbox boundaries
The owner requested test API only, not real fulfillment. Use a full browser tab for hosted checkout. Tabby's widget backend requires a Referer; strict-origin works without sharing the path or query.
**Why:** no-referrer caused HTTP 400 and fallback plan copy even though checkout succeeded. The editor also reported REPLIT_ENVIRONMENT=production during Next dev, so that label alone cannot identify a deployment.
**How to apply:** keep test keys, preview host and non-deployment guards together. Do not relax existing live payment gates or register disposable fork URLs as permanent webhooks.
