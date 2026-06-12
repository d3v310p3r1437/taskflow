---
name: pattern-status-colors
description: Recurring CLAUDE.md violation — raw Tailwind color classes instead of design tokens, concentrated in tasks module and layout
metadata:
  type: project
---

The tasks module and layout components repeatedly hardcode Tailwind palette colors instead of CSS-variable design tokens, violating CLAUDE.md "All styling via design tokens / CSS variables; never hardcode colors."

Recurring offenders (semantic, intentional — but still token-less):
- Overdue / danger text: `text-red-600 dark:text-red-400` (MyTasksTabs, UnitTasksTabs, BatchList, UnitTaskStats)
- Due-soon warning: `text-amber-600 dark:text-amber-400`
- Star ratings: `text-yellow-400` / `text-yellow-300` (StarPicker, StarRow, StarDisplay everywhere)
- Closed/success count: `text-emerald-600 dark:text-emerald-400`
- Review badge: `bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-400`
- Server-error box in NewTaskForm: `border-red-200 bg-red-50 text-red-700 ...`
- Required-field asterisk: `text-red-500` (NewTaskForm uses this; TaskActions correctly uses `text-destructive`)

**Why:** `src/app/globals.css` has NO semantic tokens for warning/success/star/overdue — only the shadcn defaults (primary, destructive, muted, etc.). So devs reach for raw palette. The fix is project-level: add `--warning`, `--success`, `--star` tokens, then sweep. Until then these recur in every new task/dashboard component.

**How to apply:** When reviewing tasks/dashboard/HR components, expect and flag these. The pattern is consistent enough that the right recommendation is "add semantic tokens once" rather than per-file patching. Note `text-destructive` IS a token and is the correct pattern already used in TaskActions.tsx — point devs to it as the model.
