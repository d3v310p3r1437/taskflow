---
name: pattern-target-snapshot-not-reconstructable-on-edit
description: Audience snapshots store resolved userIds only; editing a draft loses the original unit/position selection
metadata:
  type: project
---

Quiz (and similar) targeting is stored as a **resolved user-id snapshot** (`quiz_targets` = userId rows via `resolveTargetUserIds`). The original selection (which units/positions the manager picked) is NOT persisted.

Consequence in `getQuizForEdit` (src/server/actions/quiz.ts): only `audienceType === "users"` is exactly reconstructable. For `units`/`positions` it returns `targetIds: []`; `all` re-resolves fine server-side. The edit form then forces re-selection (QuizForm validate: `audienceType !== "all" && targetIds.length === 0` blocks save) — so no silent wipe, but the user must re-pick units/positions with no memory of the prior choice.

**Why:** snapshot model chosen so target set is frozen at create-time even if org membership changes later.
**How to apply:** when reviewing any "edit draft" flow over a resolved-snapshot table, check whether the source selection can be reconstructed. If not, confirm validation blocks an empty overwrite AND ideally the UI surfaces "дахин сонгоно уу". Same shape as announcement targets ([[pattern-target-injection-no-validation]]).
