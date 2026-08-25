---
name: pattern-yearly-leave-stats-boundaries
description: getYearlyLeaveStats — startDate-only year filter drops cross-year leaves; todayStr from server-local new Date() drifts under UTC
metadata:
  type: project
---

`getYearlyLeaveStats(year, unitId)` in src/server/actions/annual-leave.ts has two
correctness boundaries:

1. **Cross-year leave dropped.** WHERE filters `startDate BETWEEN year-01-01 AND year-12-31`.
   A leave that STARTED in Dec of the previous year but continues into Jan of `year` is
   excluded entirely → January count/done and todayActiveCount (early Jan) undercounted.
   Proper fix: overlap filter `startDate <= year-12-31 AND endDate >= year-01-01`.

2. **todayStr timezone drift.** `todayStr` built from server `new Date()` local, compared
   lexicographically vs DB `date` strings (safe, zero-padded ISO). But if the server runs
   UTC while users are Mongolia (UTC+8), every morning 00:00–08:00 local todayStr = yesterday
   → done/todayActiveCount off-by-one for that window daily. Client (LeaveCalendarClient
   leaveCounts) computes today from browser `new Date()` (Mongolia local) → the two counters
   can disagree. See [[pattern-date-only-string-tz-shift]]. Robust fix: compute today in
   Asia/Ulaanbaatar tz on server.

**How to apply:** flag both as 🟡 when this action or its callers change; neither is a
tenancy/security leak, both are bounded correctness gaps.
