---
name: convention-state-guard-cas
description: Phase-4 status transitions use compare-and-set UPDATE (src/lib/state-guard.ts) + UB day boundaries (src/lib/utils/tz.ts); review checklist and known residual gaps
metadata:
  type: project
---

Since commit 3d51fd8 (phase 4.0, 2026-11) status changes must be `UPDATE ... WHERE id AND status = <checked> RETURNING` + `expectTransitioned()`; `staleAsResult()` turns StaleStateError into `{ok:false}`; `actionErrorMessage` passes its message through. Since a4f3a5a DB sessions run `TimeZone=Asia/Ulaanbaatar` (src/db/index.ts) and all "today" goes through `ubToday()/ubEndOfDay()`; date-only deadlines stored as 23:59:59.999 UB.

**Why:** audit findings TASK-001/006, MEET-006, REQ-001, EVAL-001, LEAVE-005, HR-004, SURV-004, R360-005, QUIZ-013 (lost update), Q-50/Q-51 (UTC day boundaries).

**How to apply when reviewing:**
- Returning `{ok:false}` from inside `db.transaction` COMMITS earlier writes — CAS must be the first write or throw (expectTransitioned) instead.
- Re-entrant states (re-finalize `completed`, meeting re-eval `evaluated`) — `eq(status, sameStatus)` still allows last-writer-wins; needs updatedAt/version CAS.
- Residuals at 2026-11-14 review: service-requests auto-start-on-open unguarded; quiz saveAnswer writes after finalize; leave module still server-local "today" (setHours / toLocalDateStr); feed-auto eventDate via toISOString (UTC) vs CURRENT_DATE (UB).
- Tests constructing `new Date(y,m,d,h)` (local) and expecting formatter output break on UTC CI (ubuntu-latest has no TZ set) once formatters are UB-fixed — run `TZ=UTC npx vitest run` to check.
- Static guard (tests/unit/static-guards.test.ts "dates (Q-50)") only matches `new Date().toISOString().slice(` — misses `new Date(x).toISOString()`, `getFullYear()`, `toLocalDateStr(new Date())`.

Related: [[pattern-insert-based-idempotency-race]], [[convention-currentyear-ub-tz-safe]], [[pattern-date-only-string-tz-shift]]
