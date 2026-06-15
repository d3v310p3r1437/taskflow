---
name: pattern-calendar-overlap-scope
description: Leave calendar overlap "давхцал" badge counts 2+ employees org-wide, not per-unit — meaningless when no unit filter is active
metadata:
  type: project
---

LeaveTimeline.overlapCount and LeaveCalendarClient.hasOverlap both count any 2+
distinct users on leave on the same day across the WHOLE loaded dataset. When the
unit filter is "Бүх нэгж" (no unitId), the dataset spans every unit, so the overlap
badge fires whenever two unrelated people from different units happen to overlap.

**Why:** Overlap is operationally meaningful only within a unit (who covers whom).
Org-wide overlap is noise. The header badge "Давхцал бий" and the per-day amber dot
both light up constantly with no actionable meaning unless a single unit is selected.

**How to apply:** When reviewing calendar/coverage overlap logic, check whether the
count groups by the relevant scope (unit/team) or just globally. Flag global-only
overlap detection as a logic defect, not just UX.
