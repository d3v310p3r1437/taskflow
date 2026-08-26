---
name: convention-currentyear-ub-tz-safe
description: currentYearUB() Asia/Ulaanbaatar TZ-safe year replaces new Date().getFullYear() in leave entitlement
metadata:
  type: project
---

`currentYearUB()` in src/server/actions/annual-leave.ts computes the current year via `Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Ulaanbaatar"})` instead of server-local `new Date().getFullYear()`. Introduced with the disability-record leave-entitlement feature (leave base 15→20, Labor Law 99.2).

**Why:** server TZ may not be UB; near Jan 1 boundary `new Date().getFullYear()` drifts. Ties into [[pattern-yearly-leave-stats-boundaries]] (todayStr UTC drift still open elsewhere).

**How to apply:** for any NEW leave/entitlement code that needs "current year", prefer `currentYearUB()`. Note: year DERIVED FROM a leave's own startDate correctly uses `new Date(startDate + "T00:00:00").getFullYear()` (local parse of a date-only string — safe, see [[pattern-date-only-string-tz-shift]]); only the "today's year" case needs the UB helper.

Overlap pure fn `disabilityOverlapsYear(startDate, endDate|null, year)` in src/lib/utils/leave-entitlement.ts mirrors getYearlyLeaveStats' formula (`startDate <= yearEnd && (endDate===null || endDate >= yearStart)`) on zero-padded ISO strings — verified consistent. NULL end_date = open-ended = true for any future year.
