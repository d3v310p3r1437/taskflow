---
name: convention-compliance-access-gate
description: Quiz 5B compliance access-gate design — checkComplianceGate fail-safe, layout redirect, two lockout footguns
metadata:
  type: project
---

Quiz Үе 5B "compliance" (заавал) тест системд хандалт хаах gate нэмэгдсэн.

**Дизайн (secure baseline — дахин бүү flag):**
- `src/lib/compliance-guard.ts` `checkComplianceGate(userId, orgId)` — `cache()`, NOT "use server". try/catch→null (fail-safe: эргэлзвэл НЭЭХ). Correlated `notExists(passedSub)` + `lt(complianceDueAt, now)` + mode=compliance + status=published; бүх дэд асуулга organizationId шүүлттэй.
- `(guarded)/layout.tsx`: `onQuizPath = pathname==="/quiz" || startsWith("/quiz/")` → /quiz дээр gate алгасна (loop-оос сэргийлнэ). pathname нь proxy.ts x-pathname header-ээс. super-admin `includes("*")` gate-ээс өмнө шалгагдана.
- `(app)/layout.tsx` мөн gate дуудна (sidebar complianceLocked). cache()-ээр 1 query болж нэгтгэгдэнэ.
- startAttempt: mode==="compliance" үед max_attempts алгасна; sentinel window (now/2099) тул due хэтэрсэн ч өгнө.
- getMyQuizzes mode="standard" шүүнэ → compliance leak болохгүй.
- Redirect loop БАЙХГҮЙ (redirect→proxy дахин ажиллаж x-pathname шинэчлэгдэнэ). super-admin хэзээ ч хаагдахгүй. Эдгээрийг дахин бүү flag.

**Хоёр footgun (lockout эрсдэл — flag хийсэн):**
1. Unpassable compliance quiz = мөнхийн түгжээ. publishQuiz composition хоосон эсэхийг шалгахгүй; асуултын сан хоосрох (isActive=false) → startAttempt "noqs" → ажилтан тэнцэж чадахгүй. Escape зөвхөн admin closeQuiz (status=closed → gate идэвхгүй). Locked admin /quiz/manage руу орж чадна (startsWith "/quiz/").
2. complianceDueAt future эсэхийг шалгахгүй → past date + publish = бүх target ажилтан шууд түгжигдэнэ.

**Migration**: compliance_due_at багана schema-д нэмэгдсэн ч src/db/migrations/-д migration ҮГҮЙ (recurring [[pattern-missing-drizzle-migration]]). Gate fail-safe тул false-lockout болохгүй ч createQuiz/updateQuiz/getQuizDetail/getMyComplianceQuizzes runtime алдаа өгнө.

**How to apply:** compliance/quiz gate-ийн дараагийн review-д baseline-ийг дахин бүү flag; publish-validation + future-date + migration-ийг л шалга.
