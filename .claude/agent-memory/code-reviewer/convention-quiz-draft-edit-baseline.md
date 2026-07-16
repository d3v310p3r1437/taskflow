---
name: convention-quiz-draft-edit-baseline
description: updateQuiz/getQuizForEdit draft-edit path + live-create publish ordering (secure baseline)
metadata:
  type: project
---

Quiz draft-edit + live-create additions (src/server/actions/quiz.ts, QuizForm.tsx) reviewed 2026-07-16 — tenant isolation SOLID, do NOT re-flag:
- `getQuizForEdit` + `updateQuiz`: `requirePermission("quiz:manage")` + orgId from session; `and(eq(id), eq(organizationId, orgId))` on the read guard; draft-only check (`status !== "draft"` → reject) on BOTH.
- `updateQuiz` in `db.transaction`: update quiz → delete+reinsert `quizComposition` (standard only) → delete+reinsert `quizTargets`. `resolveTargetUserIds` intersects client `targetIds` with org membership, so client can't inject cross-tenant users. Zod (`quizFormSchema.safeParse`) → authorize → mutate → revalidate order correct.
- Live-create flow fixed: `createQuiz(draft) → publishQuiz → createLiveSession` (createLiveSession requires published; the missing publish was the "тест нийтлэгдсэн байх ёстой" bug). NOT atomic across the 3 calls — if createLiveSession fails post-publish, quiz stays published w/ no session; recoverable from detail page. 🔵 acceptable.
- QuizForm edit mode: no session creation, redirects to `/quiz/manage/[id]`; question-selection validation skipped when `isEdit` (questions belong to sessions, not the draft).
- QuizManageClient: removed dead `useState(initial)` — it was never updated after mutations (relied on router.refresh); prop-direct is correct.

Open items worth flagging on future passes: [[pattern-target-snapshot-not-reconstructable-on-edit]] (unit/position selection lost on edit); `toDatetimeLocal` helper added inline in quiz.ts rather than src/lib/utils/format.ts (format.ts has no datetime-local formatter, so justified — 🔵).
