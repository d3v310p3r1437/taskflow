---
name: pattern-target-injection-no-validation
description: announcement create/update now validate targetIds against org; but update never re-notifies newly-added recipients
metadata:
  type: project
---

Announcement targeting: as of Phase 2, both `createAnnouncement` AND `updateAnnouncement`
re-validate client `targetIds` against the org (orgUnits.organizationId /
users.organizationId+isActive) before insert. The split-brain insert-vs-notify gap from
Phase 1 — where notify filtered by org but the persistence path did not — is now CLOSED.
Same class as [[convention-org-isolation-fk]].

**Remaining gap (Phase 2):** `updateAnnouncement` replaces `announcementTargets` rows but
sends NO notification. If an edit widens the audience (adds a unit/user, or switches
"users"→"all"), newly-targeted recipients never get an "announcement" notification — only
the original create recipients were notified.

**Why:** notify is fire-and-forget at create time only; the update path has no notify call.
**How to apply:** when reviewing announcement edits, flag that audience-widening on update
is silent. Decide whether re-notify of net-new recipients is desired before calling it done.
For any new persist-client-FK action, still verify the validated set == inserted set.
