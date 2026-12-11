---
name: Owner panel user controls
description: How /owner relates to /admin and the delete/block policy for people records.
---
The owner panel is the single "everything" panel; /admin stays for staff. The owner cookie is accepted by admin APIs, not the reverse.
**Why:** the owner asked (Dec 2026) to control everything, including users, from /owner.
**How to apply:** new admin sections must also be added to the owner panel's group list. Never hard-delete people with payment/kit history or non-cancelled enrollments; offer block instead. Block/delete are owner/manager only; edits are any admin. Log user changes to the owner change log.
