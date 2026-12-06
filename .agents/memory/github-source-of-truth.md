---
name: GitHub main is the source of truth
description: After changing app code here, commit and push to GitHub main (alsubitm/funademy).
---
When you change tracking or any app code in this workspace, commit it and push to GitHub main (normal push, never force) so GitHub stays the single source of truth.

**Why:** the owner asked (Dec 2026). PRs are developed against GitHub and synced here, so unpushed workspace edits go missing from GitHub or turn into merge conflicts.

**How to apply:** after verifying a code change, commit it and push it with `DANGEROUSLY_ALLOW_GIT=1`. Never publish unless asked.
