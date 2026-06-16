---
name: convention-leave-workdays-fixed
description: annual leave model — work_days is FIXED at request time, end_date is VARIABLE (recalculated when holidays change)
metadata:
  type: project
---

Annual leave (annualLeaveRequests) data model invariant as of 2026-06:
- `work_days` is FIXED — stored at request/grant time, never recalculated.
- `end_date` is VARIABLE — recalculated via `addWorkDays(start, work_days, holidays)`
  whenever public holidays change (add/replace/delete).

**Why:** Day-count is the legal entitlement quantity (Labor Law art. 99); it must not
drift when a holiday is added/removed. The calendar end date shifts instead.

**How to apply:**
- `recalcLeaveEndDate(orgId)` in public-holidays.ts updates end_date for approved+pending
  requests; it MUST skip `earlyTerminated` rows (partial-cancelled leaves are frozen).
- Year-boundary guard: recalc and both write paths (requestLeave, grantLeaveDirectly)
  reject/skip when recomputed end crosses into the next calendar year.
- `getLastApprovedLeaveEnd` (6-month spacing rule) reads end_date — note this value can
  shift after a holiday edit, which subtly moves the next-eligible date.
- Date math convention across this module: construct `new Date(d + "T00:00:00")` (local),
  output `.toISOString().slice(0,10)`. Correct only for positive-UTC-offset deployments
  (Mongolia UTC+8). Consistent project-wide but latent risk if ever deployed elsewhere.
