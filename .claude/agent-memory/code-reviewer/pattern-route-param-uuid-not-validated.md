---
name: pattern-route-param-uuid-not-validated
description: Read-by-id server actions take a raw route param and pass it straight to a uuid column, so a bad URL becomes a PG 22P02 error + console.error spam instead of a clean not-found
metadata:
  type: project
---

Read-by-id server actions in this repo (crossword, quiz, letters, meetings…) take
`id: string` positionally with no Zod parse and pass it directly into
`eq(table.id, id)` on a `uuid` column. A non-UUID route param therefore reaches Postgres and
raises `22P02 invalid input syntax for type uuid`, which the catch-all turns into a generic
Mongolian error plus a `console.error` line. Pages that fan out (e.g.
/crossword/attempts/[id] calls both `getCrosswordAttemptResult` and
`getCrosswordAttemptLeaderboard`) multiply the noise per bad request.

Related, broader: [[pattern-server-action-no-zod-validate]].

**Why:** CLAUDE.md requires every server action to validate input with Zod; here the miss is not a
security hole (the query still fails closed) but it turns a user-triggerable 404-ish case into
error-log noise and an unnecessary DB round trip.

**How to apply:** flag as 🟡 (not 🔴). Suggested fix is one line before the query:
`if (!z.string().uuid().safeParse(id).success) return { ok: false, error: "…олдсонгүй." };`
Do not escalate this on read paths that already fail closed; do escalate if the id is used to
build a filter that could fail *open*.
