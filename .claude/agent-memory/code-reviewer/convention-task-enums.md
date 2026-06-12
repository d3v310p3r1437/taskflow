---
name: convention-task-enums
description: Actual task status and priority enum values used in TaskFlow tasks module (differ from CLAUDE.md data-model doc)
metadata:
  type: project
---

The live tasks module uses these enum values (from `@/db/schema/tasks`), which differ from the older CLAUDE.md data-model section:

- Task status: `new | in_progress | submitted | returned | closed | cancelled`
  (CLAUDE.md doc still lists `todo|review|done` — the code has moved on. Trust the code.)
- Task priority: `normal | urgent | very_urgent` (labels via TASK_PRIORITY_LABELS)
- Active statuses (treated as "live" for overdue/sorting): `["new", "in_progress", "returned"]`

**Why:** Reviewing against the stale CLAUDE.md enum list would produce false-positive findings. The schema file is authoritative.

**How to apply:** When checking task status/priority logic, validate against these values, not the CLAUDE.md data-model prose. Re-grep `@/db/schema/tasks` if unsure — enums may keep evolving.
