---
name: pattern-void-async-iife-no-catch
description: Fire-and-forget `void (async () => …)()` blocks in server actions call bare db queries with no .catch — unlike notify(), which swallows internally; unhandled rejection can kill the Node process
metadata:
  type: convention
---

The house fire-and-forget convention is `void notify(...)` / `void writeAuditLog(...)`, and
that is safe ONLY because `notify` (src/lib/notify.ts) and `writeAuditLog` wrap their whole
body in an internal `try/catch`. When a newer action instead writes its own
`void (async () => { const rows = await db.select(...); ... })()`, nothing catches a
rejection.

**Why:** a floating rejected promise is outside the request lifecycle, so Next.js will not
turn it into a 500 — Node's default since v15 (`--unhandled-rejections=throw`) is to crash
the process. For an SSE/realtime feature that means every connected user in every org drops
at once, from one transient DB blip.

**How to apply:** whenever a server action fires work after the response (broadcast,
recompute, backfill), require either a helper with an internal try/catch or an explicit
`.catch((err) => console.error("…", err))` on the IIFE. Flag the bare form in review.

Known instances (2026-09-04):
- `findWord` in src/server/actions/wordsearch-play.ts — leaderboard SSE broadcast IIFE
  (`getWordSearchLiveLeaderboardRows`), no catch. NEW, worth fixing.
- `startWordSearchPlay` in src/server/actions/wordsearch.ts — the `db.select` of participant
  ids inside the notify IIFE is unguarded (the `notify` calls themselves are safe).

Related: [[convention-wordsearch-module-baseline]] (Үе 5), [[convention-audit-log]].
