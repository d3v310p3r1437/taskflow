---
name: convention-self-attempt-ownership-gate
description: Player-facing read actions that deliberately skip requirePermission must use the 3-check ownership gate (org + own userId + terminal status); shared query helpers take orgId as a parameter
metadata:
  type: project
---

Player-facing (non-admin) read actions may deliberately omit `requirePermission(...)` and use only
`requireSession()`, **provided** they carry the full 3-check ownership gate, in this order:

1. row fetched with `and(eq(tbl.id, id), eq(tbl.organizationId, orgId))` where `orgId` comes from
   `getSessionOrgId()` — never a client argument;
2. `if (row.userId !== session.user.id) return { ok: false, error: "Хандах эрхгүй." }`;
3. terminal-state check (`status !== "submitted"` → reject) so in-progress/draft snapshots never
   feed a shared view.

Canonical examples: `getCrosswordAttemptResult` and `getCrosswordAttemptLeaderboard`
(src/server/actions/crossword-play.ts). Both verified correct — do NOT re-flag as missing
permission checks.

**Shared query helpers**: when admin and player paths need the same query, extract a *pure*
function that takes `orgId` as an explicit parameter and does no authz
(e.g. `getCrosswordLeaderboardRows(orgId, crosswordId)` in src/lib/crossword/leaderboard.ts).
This is the SAFE shape — contrast with [[pattern-live-quiz-shared-helper-no-org-filter]], where the
shared helper had no org filter at all and leaked cross-tenant.

**Why:** these pages are the user's own result/attempt view, so a `*:manage` permission would lock
out the very audience they exist for. The ownership gate is what replaces the permission check —
the attack path it closes is passing someone *else's* attemptId to read a competition/leaderboard
the caller never took part in.

**How to apply:** when reviewing a new `requireSession()`-only read action, do not flag the missing
permission by itself — check all three gates are present and un-bypassable. Flag if any is missing,
if orgId is client-supplied, or if the guard is duplicated across sibling actions without a shared
helper (drift risk: relaxing one silently diverges from the other).
