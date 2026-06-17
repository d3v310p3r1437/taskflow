---
name: pattern-target-injection-no-validation
description: announcement targetIds (orgUnit/user UUIDs) inserted into targets table without verifying they belong to session org — cross-org target injection
metadata:
  type: project
---

createAnnouncement (src/server/actions/announcements.ts) inserts client-supplied `targetIds` into `announcement_targets` with NO org-membership check on the units/users branch. `resolveRecipientIds` filters by orgId for notify, but the *stored* targets are unvalidated.

**Why:** Recurring multi-tenant gap — same class as [[convention-org-isolation-fk]]. Client FK ids trusted without re-validating against session org. Here it is split-brained: notify path validates, persistence path does not, so they diverge.

**How to apply:** For any action that persists client-supplied unit/user/FK ids, the validated-org id set used for notify MUST be the same set that gets inserted. Insert only the rows that survive org filtering, or validate count(targetIds belonging to org) === targetIds.length before insert. Watch for the divergence pattern where one code path filters and a parallel path does not.
