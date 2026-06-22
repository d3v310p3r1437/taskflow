---
name: pattern-meeting-hard-delete-not-transactional
description: deleteMeeting/deleteAssignment hard-delete via cascade then notify — delete not wrapped in tx; meetings are the only HARD-delete module (rest soft-delete)
metadata:
  type: project
---

meetings.ts `deleteMeeting` (~line 587) and `deleteAssignment` (~line 629) do a HARD delete
(`db.delete(meetings)` relying on FK cascade to remove assignments+targets). This breaks the
project-wide "No hard delete" convention that announcements (isArchived), tasks, plans all
follow. Confirmed intentional per CLAUDE.md meetings note ("Hard delete — cascade"), so report
as 🔵 awareness not a bug — but flag if evaluated scores/history must be retained for audit.

Secondary: the delete itself is a single statement so atomicity is OK, but createMeeting (~line
119) inserts the meeting WITHOUT a transaction (single insert, fine) while addAssignment DOES
use db.transaction for assignment+targets. Consistent with "multi-step → tx" rule.

**Why:** meetings module chose cascade-delete for simplicity; single-statement deletes are atomic.
**How to apply:** when auditing meetings, don't flag delete-not-in-tx as a race (single stmt);
DO note hard-delete diverges from the soft-delete norm and loses evaluation history.
