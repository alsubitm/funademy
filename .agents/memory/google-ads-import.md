---
name: Google Ads booking import
description: Offline click-conversion file/feed for trial bookings; owner decisions, consent states, privacy-wording dependency, format caveats.
---
- Owner decision (Dec 2026): default inclusion = "everyone except visitors who pressed No thanks" (accepted + never answered). Other options kept: all Google-click bookings, accepted only.
  **Why:** the browser tag only fired with consent, so Google saw ~1 of 5 Google-ad bookings; owner chose to respect explicit refusals.
- Consent at booking is three-state: accepted / declined / none. Bookings with no stored value (before the change) count as "none" — owner's rule, even though older ad click ids were only saved with consent.
- The fa_consent cookie now carries "denied" as well as "granted"; every server reader must keep treating only "granted" as consent.
- Privacy policy (AR+EN) promises the click reference is NOT sent after "No thanks". Choosing the "all" option breaks that promise — the owner card warns about it. Never edit cookie notice / privacy text unless asked.
- File must contain no personal data (click id, conversion name "Trial booked (site import)", time only; trials have no value).
- Google's help does not publish GBRAID/WBRAID header spellings for file uploads; compare with a template from the owner's account if uploads error.
- Feed is off unless both basic-auth secrets are set; never invent or set them ourselves.
**How to apply:** any change to booking attribution, consent handling, or privacy text must keep these in sync.
