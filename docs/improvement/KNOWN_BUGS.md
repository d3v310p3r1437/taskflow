# Мэдэгдэж буй алдааны тестүүд

Автоматаар үүсгэсэн: `node docs/improvement/tools/known-bugs.mjs`. Засвар хийгдэхэд тест улаан болно → жирийн тест болгож шилжүүлээд энэ файлыг дахин үүсгэнэ.

Нийт: 46 тест, 34 олдвор.

| ID | Төрөл | Тест | Файл |
|---|---|---|---|
| ANN-004 | unit | Q-30: units/users аудиторитай зарлал хоосон targetIds-тэй байж болохгүй | `src/lib/validators/announcements.test.ts` |
| ANN-009 | unit | Q-34: агуулга 20 000 тэмдэгтээс хэтэрвэл татгалзана | `src/lib/validators/announcements.test.ts` |
| AUTH-003 | unit | Q-24: өөр байгууллагын дүрийг хэрэглэгчид оноохыг татгалзана | `src/lib/rbac/rbac.test.ts` |
| AUTH-003 | unit | Q-24: super-admin ч гэсэн өөр байгууллагын дүрийг оноож болохгүй | `src/lib/rbac/rbac.test.ts` |
| BADGE-001 | unit | босго 0 tier бүх ажилтанд олгогдохгүй байх ёстой (босго ≥1) | `src/lib/badges/tier-decision.test.ts` |
| BRIEF-003 | unit | дундаж хувь ирээдүйн өдрийг оролцуулахгүй | `src/lib/briefing/briefing.test.ts` |
| BRIEF-005 | unit | class атрибут зөвшөөрөгдөхгүй (UI давхарлалт) | `src/lib/briefing/briefing.test.ts` |
| CW-002 | unit | Q-17: хоосон утгатай draft-тай оролдлогыг 0 оноогоор дуусгана | `src/lib/crossword/close.test.ts` |
| CW-002 | unit | Q-17: draft_answers NULL оролдлогыг 0 оноогоор дуусгана | `src/lib/crossword/close.test.ts` |
| EVAL-002 | unit | Q-07: completed үнэлгээг дахин эцэслэхийг хаана (reopen-оор л) | `src/lib/evaluations/transitions.test.ts` |
| EVAL-004 | unit | Q-06: Анхаарал шаардсан = оноо <60 (эрэмбийн сүүл биш) | `src/lib/evaluations/transitions.test.ts` |
| EVAL-005 | unit | Q-07: self хүлээлгүй (initiated) шууд эцэслэхгүй | `src/lib/evaluations/transitions.test.ts` |
| HR-009 | unit | Q-37: hunii_oron_tur нь шинэ ажилтны үндсэн томилгоо | `src/lib/hr/hr.test.ts` |
| HR-010 | unit | Q-13: архивын тоо DB-ийн 'archive' статусаар тоологдоно | `src/lib/hr/hr.test.ts` |
| HR-013 | unit | Q-13: Нийт = архив биш (чөлөөтэй орно) | `src/lib/hr/hr.test.ts` |
| KPI-001 | unit | Q-09: нийт оноонд KPI бүр дээд тал нь 120% | `src/lib/kpi/assemble.test.ts` |
| LEAVE-001 | unit | Q-41: эрх 6 сарын дараа үүснэ (ХТХ 99.2), 10 сар биш | `src/lib/leave/eligibility.test.ts` |
| LEAVE-001 | unit | Q-41: 6 сарын зай анхдагчаар идэвхгүй (байгууллагын тохиргоо) | `src/lib/leave/eligibility.test.ts` |
| LEAVE-002 | unit | Q-42: стажийн сар төгсгөлийн өдрийг оролцуулна (01-01 -> 12-31 = 12 сар) | `src/lib/leave/eligibility.test.ts` |
| LEAVE-007 | unit | Q-57: 2029 оны баярын өгөгдөл бэлэн байх | `src/lib/leave/holiday-recalc.test.ts` |
| LET-002 | unit | Q-29/Q-34: захидлын агуулга ≤20 000 тэмдэгт | `src/lib/letters/rules.test.ts` |
| LET-002 | unit | Q-29: хүлээн авагч ≤500 | `src/lib/letters/rules.test.ts` |
| MEET-003 | unit | Q-04: зөвхөн үнэлэгдсэнийг дундажлана (null = хасна) | `src/lib/meetings/status.test.ts` |
| MEET-007 | unit | өөрийгөө үнэлэхийг хориглоно | `src/lib/meetings/status.test.ts` |
| ORG-003 | unit | Q-19: өөр байгууллагын (өөрийн org-ийн жагсаалтад байхгүй) нэгжийг эцэг болгохыг татгалзана | `src/lib/org-structure/tree.test.ts` |
| PLAT-001 | unit | клиентээс орсон folder замын traversal хийж өөр байгууллагын хавтас руу бичиж болохгүй | `src/lib/files/rules.test.ts` |
| PLAT-003 | unit | tasks.ts#collectDescendantUnitIds calls a session/permission guard | `tests/unit/static-guards.test.ts` |
| Q-21 | unit | tasks:assign:org нь байгууллагын хэмжээний эрх; organizations:update нууц тэмдэг биш | `src/lib/tasks/rules.test.ts` |
| Q-34 | unit | захидлын хариу ≤20 000 тэмдэгт | `src/lib/letters/rules.test.ts` |
| R360-003 | unit | Q-15: текстийн хаалганд менежер тоологдохгүй (нэргүй бүлгийн доод хязгаар 3) | `src/lib/review/gates.test.ts` |
| REQ-003 | e2e |  | `` |
| REQ-003 | unit | Q-47: хүсэлтийг нээх (GET-render) нь төлвийг өөрчлөхгүй; 'Хүлээн авлаа' товчоор л in_progress болно | `src/lib/requests/rules.test.ts` |
| SCHED-005 | unit | Q-54: 'өдрийн цаг' сөрөг болохгүй | `src/lib/work-schedule/schedule.test.ts` |
| SEC-001 | e2e | getUnitTypes rejects a forged session cookie | `` |
| SEC-001 | unit | unit-types.ts#getUnitTypes calls a session/permission guard | `tests/unit/static-guards.test.ts` |
| SEC-001 | unit | tasks.ts#getOverdueTasks calls a session/permission guard | `tests/unit/static-guards.test.ts` |
| SEC-001 | unit | tasks.ts#checkDueSoonNotifications calls a session/permission guard | `tests/unit/static-guards.test.ts` |
| SEC-001 | unit | badges-auto.ts#checkBadgesDaily calls a session/permission guard | `tests/unit/static-guards.test.ts` |
| SEC-001 | unit | leave-auto.ts#checkLeaveReturns calls a session/permission guard | `tests/unit/static-guards.test.ts` |
| SEC-001 | unit | feed-auto.ts#checkAutoFeedPosts calls a session/permission guard | `tests/unit/static-guards.test.ts` |
| SEC-004 | e2e | inactive user cannot sign in with an upper-cased email | `` |
| SURV-004 | unit | Q-49: draft судалгааг шууд closed болгохыг хориглоно | `src/lib/survey/survey-rules.test.ts` |
| TASK-004 | unit | үндсэн нэгжгүй авагч нэгжийн хүрээний шалгалтыг тойрч болохгүй | `src/lib/tasks/rules.test.ts` |
| TASK-008 | unit | Q-44: буцаасан (returned) даалгаврыг өгөгч цуцалж болно | `src/lib/tasks/rules.test.ts` |
| TASK-009 | unit | Q-51: хугацаа = тухайн өдрийн 23:59:59 UB — өнөөдрийн огноог зөвшөөрнө | `src/lib/tasks/validators.test.ts` |
| TASK-009 | unit | Q-51: сунгалтын шинэ хугацаа өнөөдөр (өдрийн төгсгөл) байж болно | `src/lib/tasks/validators.test.ts` |
