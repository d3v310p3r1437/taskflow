---
name: pattern-leave-overlap-date-string-compare
description: Schedule↔leave overlap uses PG date columns (YYYY-MM-DD strings) compared via lte/gte; lexicographic string compare is correct ONLY because format is zero-padded ISO
metadata:
  type: project
---

monthly-schedule.ts leave-overlap detection: annualLeaveRequests.startDate/endDate and
publicHolidays.holidayDate are PG `date` columns → Drizzle returns "YYYY-MM-DD" strings.
Overlap test `lte(startDate, lastDay) AND gte(endDate, firstDay)` and per-cell guard
`lte(startDate, workDate) AND gte(endDate, workDate)` work via lexicographic string compare.

**Why:** This is only safe because every value is zero-padded ISO (dateKey/zeroPad ensures it).
Any non-padded date string (e.g. "2026-6-1") would break ordering silently.

**How to apply:** When reviewing date-range filters on PG `date` columns, confirm both sides
are zero-padded ISO before trusting lte/gte. The day-by-day map build uses
`new Date(str + "T00:00:00")` (local midnight) + getFullYear/getMonth/getDate (local) —
internally consistent, no UTC off-by-one. annualLeaveRequests.employeeId = employeeProfiles.id
(same id space as scheduleEntries.employeeId — see [[pattern-schedule-entry-employeeid-is-profileid]]).
earlyTerminated rows carry an already-shortened endDate, so overlap auto-respects termination.
