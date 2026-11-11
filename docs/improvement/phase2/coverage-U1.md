# Coverage U1 (гүйцэтгэл)

Тест: `src/lib/{kpi,meetings,evaluations,badges,review,okr}/*.test.ts`. vitest: 66 pass + 8 expected-fail (known-bug), tsc/eslint цэвэр.

| Q/олдвор | Дүрэм (товч) | Тест (файл) | Төлөв |
|---|---|---|---|
| Q-01 | spec-д "хэрэгжээгүй" тэмдэглэх | — | хэрэгжээгүй (docs) |
| Q-02 | менежерийн эцсийн оноо албан ёсны | evaluations/transitions.test.ts (эцэслэх) | pass (хэсэгчлэн) |
| Q-03 | A–F 90/80/70/60 нэг босго | evaluations/transitions.test.ts (bucket), kpi/assemble.test.ts (KPI ногоон/шар/улаан) | гаргаагүй: оноо→зэрэг 6 газар UI-д шигтгэгдсэн (EVAL-003), нэг helper байхгүй |
| Q-04 | зөвхөн үнэлэгдсэнийг дундажлах | meetings/status.test.ts | known-bug MEET-003 |
| Q-05 | KPI meeting_score = зөвхөн evaluated | — | гаргаагүй: SQL AVG дотор (metrics.ts, DB); getMeetings/dashboard SQL = MEET-003 |
| Q-06 | Шилдэг ≥90 / Анхаарал <60 | evaluations/transitions.test.ts | known-bug EVAL-004 |
| Q-07 | self хүлээх, completed түгжих, огноо | evaluations/transitions.test.ts, okr/progress.test.ts (period) | pass (self/completed өөрийн шалгалт, период), known-bug EVAL-002, EVAL-005 |
| Q-08 | OKR оноонд орохгүй | okr/progress.test.ts | pass (OKR тусдаа цэвэр тооцоо); оноонд холбогдоогүй нь e2e |
| Q-09 | жин Σ=100, KPI ≤120% | kpi/assemble.test.ts | pass (мөрөнд бодит %, жинтэй дундаж), known-bug KPI-001 (120% cap); Σжин=100 шалгалт гаргаагүй: validator-д байхгүй (хэрэгжээгүй) |
| Q-10 | тогтсон мөчлөг, manual хугацаа | kpi/assemble.test.ts (manual алга) | pass; KPI-002 гаргаагүй: DB query (periodStart/End eq) |
| Q-13 | Нийт ажилтан нэг helper | — | гаргаагүй: dashboard/page.tsx SQL, helper байхгүй (DASH-001, 4-р үе) |
| Q-15 | нэргүй бүлгийн доод хязгаар 3 | review/gates.test.ts | pass (босго), known-bug R360-003; minResponses min(2) schema гаргаагүй (use server файлд, R360-003) |
| Q-16 | эхлүүлэх/хаах, pending→expired | review/gates.test.ts | pass (start/close шилжилт); R360-004 (менежергүй subject, expired) гаргаагүй/хэрэгжээгүй: шалгалт код-д байхгүй |
| Q-18 | tier буурахгүй, null→олгохгүй | badges/tier-decision.test.ts | pass; BADGE-001 known-bug (босго 0); BADGE-002 гаргаагүй: SQL (metrics.ts) |
| Q-31 | KPI scope = primary | kpi/assemble.test.ts (isKpiApplicable) | pass (position/user scope); EVAL-008/KPI-006/OKR scope SQL: гаргаагүй (DB join) |
| Q-32 | үүрэг snapshot | — | гаргаагүй: addAssignment дотор DB-тэй холилдсон (dedup Map нь query-тэй) |
| Q-35 | гарсан ажилтны үүрэг/OKR шилжүүлэх | — | хэрэгжээгүй (4-р үе; OKR-004) |
| Q-36, Q-40 | орлогч, амралттай давхцал анхааруулга | — | хэрэгжээгүй (4-р үе) |
| Q-45 | soft delete, approved төлөв хасах | — | MEET-004 гаргаагүй: hard delete DB үйлдэл; хэрэгжээгүй (4-р үе) |
| Q-49 | төлөвийн шилжилтийн хүснэгт | meetings/status.test.ts, evaluations/transitions.test.ts, review/gates.test.ts | pass (одоо байгаа); OKR-001/002 гаргаагүй: шалгалт огт байхгүй (UPDATE WHERE id,org) → 4-р үе |
| Q-50 | UB цагийн бүс | meetings/status.test.ts (isTargetOverdue today параметр) | MEET-005 гаргаагүй: `today` UTC-ээр action дотор; KPI-003 DB TZ |
| Q-51 | due=өдрийн төгсгөл | meetings/status.test.ts | pass (today-тэй харьцуулалт) |
| EVAL-001 | status race | — | гаргаагүй: DB UPDATE WHERE guard |
| EVAL-006/007 | snapshot, default-roles | — | гаргаагүй: DB / seed (U3 хамаарал) |
| MEET-001/002/006/008 | access, TOCTOU, эрх | — | гаргаагүй: DB query/session |
| MEET-007 | өөрийгөө үнэлэхгүй | meetings/status.test.ts | known-bug MEET-007 |
| KPI-004/005/007/008 | label, re-edit, null/0 тогтворгүй, популяци | — | гаргаагүй: SQL/resolver closure (metrics.ts) |
| R360-001/002/005/006/007 | үр дүн хаагдахаас өмнө, текст, race, UI | — | гаргаагүй/e2e: getReviewResult DB-тэй; cycleStatus шалгалт байхгүй |
| BADGE-003/004/005 | cron алдаа, race, UI | — | гаргаагүй: DB/UI |
| OKR-003/005 | KR хугацаа, дундажийн дундаж | — | гаргаагүй: DB / okr.ts тайлан дотор; OKR-005 тайланд шигтгэгдсэн |
| DASH-001/002 | нийт ажилтан, join үржилт | — | гаргаагүй: page.tsx SQL |

## Гаргасан функцүүд
- `src/lib/kpi/assemble.ts` (assembleSummary) ← `src/lib/kpi/compute.ts` (computeUserKpi, computeUsersKpi)
- `src/lib/meetings/status.ts` (resolveWriteMode, checkSubmit, checkEvaluate, isTargetOverdue) ← `server/actions/meetings.ts` writeFulfillment / submitFulfillment / evaluateTarget / getMeetingDashboard
- `src/lib/evaluations/transitions.ts` (checkSelfEvaluation, checkFinalize, bucketScores, SCORE_BUCKETS, splitPerformers) ← `performance-evaluations.ts` submitSelfEvaluation / finalizeEvaluation / getEvaluationDashboard; `EvalPerformerTable.tsx`
- `src/lib/badges/tier-decision.ts` (resolveTier, decideBadge) ← `src/lib/badges/compute.ts` computeBadgesForUsers
- `src/lib/review/gates.ts` (isGroupHidden, isTextGateMet, checkStartCycle, checkCloseCycle, checkAnswersComplete) ← `review-report.ts` getReviewResult, `review-cycles.ts` start/close, `review-take.ts` submitReview

Тэмдэглэл: startReviewCycle-д status шалгалт subject count query-ийн ДАРАА шилжсэн (үр дүн ижил, 1 нэмэлт query). Одоо байгаа `src/lib/utils/meeting-utils.test.ts` (null=0) Q-04-ийг зөрчсөн зан үйлийг пин хийдэг — нийтлэг файл тул хөндөөгүй, MEET-003 засахад хамт шинэчлэх.
