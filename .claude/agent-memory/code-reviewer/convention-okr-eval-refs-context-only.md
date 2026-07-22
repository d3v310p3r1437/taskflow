---
name: convention-okr-eval-refs-context-only
description: OKR eval-refs is display-only context in perf-eval, additive, mirrors loadTree progress; score never reads it
metadata:
  type: convention
---

`src/lib/okr/eval-refs.ts` `getUserOkrEvalStats` feeds the 7th reference card in
performance-evaluations (`getEvaluationReferences`). It is CONTEXT ONLY — score is
never derived from it.

**Why:** OKR is a stretch goal; tying it to score causes sandbagging (documented at
top of eval-refs.ts). Score comes only from `parsed.data.score` (self/final), refs
are a display DTO passed into `EvaluationDetail.references`.

**How to apply / do NOT re-flag:**
- Score independence: verified — `selfScore`/`finalScore` set from submitted `score`,
  refs.okr never read in any scoring/aggregate path. Do not flag as scoring risk.
- Additive: `okr` appended to Promise.all tuple + return object; existing 6 refs
  (tasks/meetingTargets/schedule/serviceRequests/quiz/kpi) unchanged.
- Parity with `loadTree` (okr.ts): identical `computed = isAuto ? autoValues.get(id) ?? null : Number(currentValue)`,
  same `keyResultProgress`. User-level O is ALWAYS a leaf (OKR_LEVEL_RANK: parent rank
  must be < child, user is highest → nothing can child under user), so
  `objectiveProgress = avg(own KRs)` with no children fallback is correct.
- N+1-free: all objs level="user" → `resolveAutoKrValues` members = [ownerUserId],
  union = single user; never touches unit/org active-user rows.
- Multi-tenant: every query org-filtered (cycles, objectives, keyResults, resolver).
- avgProgress excludes cancelled; null → "—". objectiveCount INCLUDES cancelled by
  design (minor intentional inconsistency, documented).
- Overlap: `period_start <= evalEnd AND period_end >= evalStart` — standard interval.

Related: [[convention-okr-phase2-baseline]], [[pattern-kpi-report-n-plus-1]], [[convention-kpi-single-batch-parity]]
