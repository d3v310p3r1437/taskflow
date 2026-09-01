---
name: pattern-global-db-inside-transaction
description: Calling a helper that uses the module-level `db` pool from inside `db.transaction(async (tx) => ...)` — burns a 2nd pooled connection while holding one, risking pool-starvation deadlock (postgres-js max:20)
metadata:
  type: convention
---

`src/db/index.ts` uses postgres-js with `max: 20`. A `db.transaction()` callback **reserves one
connection for the whole tx**. If code inside the callback calls a shared helper that imports the
module-level `db` (instead of taking the `tx` handle), that query asks the pool for a *second*
connection while the first is still held.

**Why it matters:** with N concurrent requests where N ≥ max, every connection is held by a
transaction and every transaction is waiting for a connection that will never free → the pool
deadlocks (queries hang until `connect_timeout`, not a Postgres deadlock so PG will not break it).
Scale target is ~200 concurrent users, so 20 simultaneous txs on the same action is reachable
(everyone clicking the same button after a notification).

Concrete instance found 2026-08-28: `startCrosswordAttempt` (src/server/actions/crossword-play.ts)
calls `isCrosswordAudienceMember(...)` — which uses the global `db` — inside its transaction, after
taking the `crosswords` row `FOR UPDATE`. `quiz-take.ts`'s `startAttempt` is the correct precedent:
everything inside the tx goes through `tx`.

**How to apply:** when reviewing any new `db.transaction()` block, check every helper called inside
it. Either thread `tx` through the helper signature (`finalizeAttempt(tx, ...)` style), or hoist the
read outside the tx when the data it reads is immutable. Related:
[[convention-crossword-close-expiry]], [[convention-leave-advisory-lock]].
