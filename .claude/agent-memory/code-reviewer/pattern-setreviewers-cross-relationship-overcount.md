---
name: pattern-setreviewers-cross-relationship-overcount
description: setReviewers counts toAdd against same-relationship existing set, but UNIQUE is (subject,reviewer) across ALL relationships → over-count + silent no-op
metadata:
  type: project
---

review-cycles.ts setReviewers: `existing` query filters `relationship = X`, so `existingIds` only holds same-relationship reviewers. But review_assignments UNIQUE is (subject_id, reviewer_user_id) — a reviewer can hold only ONE relationship per subject.

Bug: if a person is already assigned as manager and you add them as peer, they are NOT in the peer `existingIds` → counted in toAdd, counted in peer finalCount (min/max check), notified (active mode), and audit "+N". But the INSERT onConflictDoNothing SILENTLY no-ops (row already exists). Result: peer count check validated against a phantom, returned `added`/audit inflated, notify fires to non-added user, and UI gives no feedback why the peer wasn't added.

**Why:** edge case (same person two relationships) but real correctness/UX bug. **How to apply:** to fix, dedup toAdd against ALL existing assignments for the subject (any relationship), not just the target relationship; surface a message when a candidate is skipped due to existing conflicting relationship. Flag 🟡 if reviewing further review360 phases.
