---
name: pattern-shared-parent-delete-guard-blind-to-new-child
description: When a new module FKs into an existing shared table, the owner module's delete/in-use guard still counts only its own children
metadata:
  type: pattern
---

Recurring gap: a new module adds an FK into an existing shared parent table, but the parent's
"in use → cannot delete" guard in the owning module is never updated, so the guard passes and
the new module's rows silently lose the reference (or cascade).

First seen 2026-08-27: `crossword_questions.category_id` → `quiz_categories`
(`onDelete: "set null"`). `deleteCategory` in src/server/actions/quiz-questions.ts counts only
`quizQuestions` for that category — a category with 0 quiz questions but N crossword questions
deletes cleanly and all N crossword questions become uncategorised with no warning.

**How to apply:** whenever a review diff adds `.references(() => <existing shared table>)`,
grep the owning module for its delete/archive guard and check whether the new child table is
counted. Also check whether `isActive`-style filters on the parent (e.g. crossword's category
dropdown loads only `isActive` quiz categories) can strand existing rows.
Related: [[convention-crossword-module-baseline]], [[convention-org-isolation-fk]].
