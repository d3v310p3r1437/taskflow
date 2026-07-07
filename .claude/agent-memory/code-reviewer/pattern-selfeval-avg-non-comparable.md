---
name: pattern-selfeval-avg-non-comparable
description: perf-eval avgSelf averages ALL self-scored rows but avgFinal only completed rows; dashboard-level gap = avgSelf - avgFinal mixes two different row populations
metadata:
  type: project
---

In `getEvaluationDashboard` stats: `avgSelf` = AVG(selfScore) over ALL rows where selfScore IS NOT NULL (incl. self_evaluated, not-yet-finalized). `avgFinal` = AVG(finalScore) over completed rows only. EvalMetricCards computes `gap = avgSelfScore - avgFinalScore` from these two org-level averages — so the gap can compare self-scores of employees who were never finalized against final-scores of a DIFFERENT set of employees.

Contrast: my-evaluations/page.tsx computes its gap from `bothScored` (per-row, completed AND both scores present) — this one IS row-matched and correct.

**Why:** The dashboard gap is a rough directional indicator, not a paired stat. Not a crash, but the number is statistically not a true self-vs-manager delta when the two populations diverge.

**How to apply:** Flag as MEDIUM when a "gap/delta" metric subtracts two independently-filtered aggregates. Correct pattern = average the per-row difference over rows that have BOTH values (the my-evaluations approach).
