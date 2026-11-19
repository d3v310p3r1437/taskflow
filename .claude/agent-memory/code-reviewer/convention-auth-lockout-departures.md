---
name: convention-auth-lockout-departures
description: Phase 4.2 D-26 sign-in lockout + Q-35 departures sweep baseline — what was verified secure and which gaps stayed open
metadata:
  type: project
---

D-26 lockout (src/lib/auth/lockout.ts + server.ts hooks) verified 2026-11-15 against Better-Auth 1.7.15:
after-hook DOES see the endpoint APIError in ctx.context.returned (dispatch.mjs sets it before runAfterHooks);
before-hook throw (locked/inactive) skips after-hooks, so locked attempts are not counted. Counter row-locked
(FOR UPDATE). Only other 401 on /sign-in/email = FAILED_TO_CREATE_SESSION (rare).
Open at review: check-then-verify gap (in-flight parallel guesses all verified before lock lands → burst
bypass bounded by IP rate limit 60/min), admin notify on every re-lock (spam/DoS), awaited after-hook =
small timing oracle, counter never decays, resetUserPassword does not clear lock.

Q-35 departures (src/server/jobs/departures.ts): findDeparted under withOrg (user_roles RLS) correct;
mirrors leave-auto daily cache (CURRENT_DATE UB). Open: terminateEmployment awaits deactivateDeparted
after commit → throw returns ok:false for a committed termination; handover sent even when other current
appointments remain; UPDATE does not re-check archive/no-current (TOCTOU vs re-hire).

**Why:** avoid re-deriving BA hook semantics; do NOT re-flag the verified parts.
**How to apply:** when auth hooks or departures change, re-check only the open items. See [[pattern-no-session-revocation]].
