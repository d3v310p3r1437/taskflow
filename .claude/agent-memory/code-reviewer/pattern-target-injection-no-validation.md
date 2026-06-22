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

**RESOLVED (2026-06-22):** `updateAnnouncement` now diffs recipients. Before the tx it
computes oldRecipientSet via resolveRecipientIds(orgId, ann.audienceType[OLD], oldTargetIds);
after tx+revalidate it computes newRecipientIds via resolveRecipientIds(orgId, audienceType[NEW],
validTargetIds) and fires "announcement_updated" only to net-new recipients (filter
!oldRecipientSet.has). Correct: old uses old type, new uses new type; all vars in scope; void
Promise.all fire-and-forget. Note the notify TYPE differs from create ("announcement_updated"
vs "announcement") — intentional, distinguishes edit pings.

**How to apply:** for any new persist-client-FK action, still verify the validated set ==
inserted set. The recipient-diff-on-update pattern here is the validated template for "re-notify
only net-new" — reuse its old-set-before-tx / new-set-after-tx shape.
