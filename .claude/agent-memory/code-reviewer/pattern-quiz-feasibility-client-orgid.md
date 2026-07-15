---
name: pattern-quiz-feasibility-client-orgid
description: checkCompositionFeasibility takes orgId as client param + no requirePermission; client passes "" so feature broken AND cross-tenant enum gap
metadata:
  type: project
---

`checkCompositionFeasibility(orgId, compositions)` in src/server/actions/quiz.ts is the one quiz action that breaks the org-scope rule: it uses the **client-supplied `orgId` param** directly in `eq(quizQuestions.organizationId, orgId)` and has **no `requirePermission`/session check** and **no Zod parse** of compositions.

CompositionBuilder.tsx calls it as `checkCompositionFeasibility("", ...)` with empty string (comment lies: "orgId resolved server-side"). Effect: feature is broken (uuid = "" throws) AND any authenticated caller can pass a real orgId to enumerate another org's per-category question counts.

**Why:** Violates the project-wide rule "Never trust a client-supplied organizationId — read from session." Every other quiz action (createQuiz, getQuizzes, startAttempt, etc.) correctly does `requirePermission("quiz:manage")` + `getSessionOrgId()`.

**How to apply:** Fix = drop the orgId param, add `await requirePermission("quiz:manage")`, `const orgId = await getSessionOrgId()`, and `quizCompositionRowSchema.array().safeParse(...)`. Flag this shape wherever a server action accepts orgId as an argument.
