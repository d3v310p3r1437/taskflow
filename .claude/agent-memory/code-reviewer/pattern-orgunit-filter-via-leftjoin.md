---
name: pattern-orgunit-filter-via-leftjoin
description: HR org-wide list queries filter by orgUnitId on a LEFT-JOINed orgUnits.id, silently dropping rows whose current appointment is missing
metadata:
  type: project
---

HR org-wide aggregation queries (e.g. getOrgChildrenData in employee-extra.ts) LEFT JOIN
employeeAppointments (isCurrent=true) → orgUnits, then apply the unit filter as
`eq(orgUnits.id, orgUnitId)` inside the main WHERE.

Two recurring problems with this shape:
1. Because the filter sits on the LEFT-joined table, it implicitly turns the join into an
   INNER filter — but only when a unit is selected. Employees with NO current appointment
   (orgUnits.id IS NULL) silently vanish from the filtered view, while appearing in the
   unfiltered "Бүгд нэгж" view. Inconsistent counts between filtered/unfiltered.
2. Same isCurrent fan-out risk as [[pattern-leftjoin-fanout]]: if an employee has 2 current
   appointments, their children rows duplicate.

**Why:** no unique constraint guarantees exactly one isCurrent appointment per employee, and
unit filtering on a nullable left-joined column is an outer-join footgun.

**How to apply:** when reviewing org-wide HR list/dashboard queries, check whether the
orgUnitId filter is applied on a left-joined column. Prefer a subquery/EXISTS against
appointments, or document that unassigned employees are intentionally excluded when filtered.
