---
name: pattern-version-tracking-shouldshow
description: Daily-briefing shouldShow uses ack.version < current.version; re-acking re-shows ALL content, not just changed part
metadata:
  type: project
---

Daily Briefing (`getMyBriefing` in src/server/actions/daily-briefing.ts) gates the modal with
`visionChanged || briefingChanged` where changed = `(ack.version ?? -1) < current.version`.

Two known sharp edges in this design:
- **acknowledgeBriefing writes BOTH versions at once.** A user who only needed to re-read the vision
  (because vision bumped) also gets briefingVersion stamped to current — so a briefing that changes
  later still re-shows correctly, but there is no per-section ack. The modal always shows both
  vision+briefing together even if only one changed. Acceptable UX, but flag if per-section ack is wanted.
- **Modal payload still includes unchanged sections.** When only briefing changed, `vision` is still
  returned non-null (shown for context). Intentional, not a bug.

**Why:** version is a monotonic counter bumped via `sql\`version + 1\`` in upsert. ack stores the
version seen. Downgrade is impossible because version only increments.

**How to apply:** Don't flag the "shows both sections" behavior as a bug — it's intentional. Do flag
if someone changes acknowledgeBriefing to stamp only one version (would cause the other to never clear).
