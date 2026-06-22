---
name: convention-task-self-assign-guard
description: Self-assignment prevention in tasks module — both list-exclusion and server-side guard
metadata:
  type: project
---

Tasks module prevents a user from assigning a task to themselves at two layers (`src/server/actions/tasks.ts`):
1. `getAssignableUsers()` excludes self via `ne(users.id, session.user.id)` — applied in BOTH the `wide` and `unit` scope branches of `baseCondition`. `ne` is imported from drizzle-orm at top of file.
2. `createTasks()` server guard: `if (assigneeIds.includes(session.user.id)) return {ok:false,...}` — runs BEFORE any DB query (right after Zod parse, before the validAssignees lookup). Defense-in-depth: even if a crafted request bypasses the UI list, the server rejects self-assignment.

**Why:** users must not grade/close their own director tasks; self-assignment would corrupt the star-rating/evaluation flow.
**How to apply:** if either layer is removed (e.g. ne dropped from one branch, or the includes-check moved after DB work), flag it. The server guard is the authoritative one; the list-exclusion is UX only.
