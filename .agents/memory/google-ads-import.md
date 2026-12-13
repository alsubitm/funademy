---
name: Google Ads booking import
description: Offline click-conversion file/feed for trial bookings; owner decisions, privacy-wording dependency, format caveats.
---
- Owner decision (Dec 2026): report every confirmed trial booking with a Google click id (gclid/gbraid/wbraid) to Google Ads by import file; default includes visitors who did NOT accept the cookie notice. A setting can restrict to consented only.
  **Why:** the browser tag only fired with consent, so Google saw ~1 of 5 Google-ad bookings.
- The Google click id is now stored server-side regardless of consent, separate from the older consent-gated ad click id. The live privacy policy (AR+EN) said the click reference is saved only after consent — the owner must update that wording before this ships; agents must not edit the cookie notice/privacy text without being asked.
- File must contain no personal data (click id, conversion name "Trial booked (site import)", time only; trials have no value).
- Google's help page does not publish GBRAID/WBRAID column header spellings for file uploads; compare against a template downloaded from the owner's Google Ads account if uploads error.
- Feed is off unless both basic-auth secrets are set; never invent or set them ourselves.
**How to apply:** any change to booking attribution, consent handling, or privacy text must keep these in sync.
