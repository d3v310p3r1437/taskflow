# Бизнесийн дүрмийн тестийн хамралт (2-р үе шат)

Автоматаар үүсгэсэн: `node docs/improvement/tools/rule-coverage.mjs` (эх: `phase2/coverage-U1…U4.md`). Мэдэгдэж буй алдааны тестүүд: `KNOWN_BUGS.md`.

Нийт 156 мөр: хэрэгжээгүй 27, pass 40, гаргаагүй 49, known-bug 26, e2e 12, гар 2.
Q-01…Q-61-ээс coverage мөргүй: байхгүй.

Төлөв: **pass** — одоогийн код батлагдсан дүрмийг хангаж, тестээр бэхлэгдсэн; **known-bug** — дүрмийг зөрчиж буйг `it.fails`-ээр бэхэлсэн; **e2e/гар** — unit-аар боломжгүй; **хэрэгжээгүй** — батлагдсан шинэ боломж (4-р үе шат); **гаргаагүй** — логик DB/SQL/UI-д шигтгэгдсэн, шалтгааныг тайлбарласан.

## Q-01…Q-61

| Q | Бүлэг: төлөв |
|---|---|
| Q-01 | U1: хэрэгжээгүй |
| Q-02 | U1: pass |
| Q-03 | U1: гаргаагүй |
| Q-04 | U1: known-bug (MEET-003) |
| Q-05 | U1: гаргаагүй |
| Q-06 | U1: known-bug (EVAL-004) |
| Q-07 | U1: pass (pass (self/completed өөрийн шалгалт, период), known-bug EVAL-002, EVAL-005) |
| Q-08 | U1: pass |
| Q-09 | U1: pass (pass (мөрөнд бодит %, жинтэй дундаж), known-bug KPI-001 (120% cap); Σжин=100 шалгалт гаргаагүй: validator-д байхгүй (хэрэгжээгүй)) |
| Q-10 | U1: pass |
| Q-11 | U2: хэрэгжээгүй |
| Q-12 | U3: гаргаагүй |
| Q-13 | U1: гаргаагүй; U2: known-bug (HR-013); U2: known-bug (HR-010) |
| Q-14 | U4: pass; U4: гаргаагүй; U4: гаргаагүй |
| Q-15 | U1: pass (pass (босго), known-bug R360-003; minResponses min(2) schema гаргаагүй (use server файлд, R360-003)) |
| Q-16 | U1: pass |
| Q-17 | U4: known-bug (CW-002); U4: pass; U4: pass; U4: гаргаагүй |
| Q-18 | U1: pass (pass; BADGE-001 known-bug (босго 0); BADGE-002 гаргаагүй: SQL (metrics.ts)) |
| Q-19 | U3: e2e |
| Q-20 | U3: pass |
| Q-21 | U2: хэрэгжээгүй; U3: known-bug (Q-21 (+ pass: tasks:assign ганцаараа wide биш)) |
| Q-22 | U3: гаргаагүй |
| Q-23 | U3: гаргаагүй |
| Q-24 | U3: known-bug (AUTH-003 (x2: org-admin, super-admin); pass: өөрийн org дүр, системийн дүрийн эрх) |
| Q-25 | U3: гаргаагүй |
| Q-26 | U3: гаргаагүй; U4: pass; U4: гаргаагүй |
| Q-27 | U3: pass; U3: хэрэгжээгүй |
| Q-28 | U3: хэрэгжээгүй |
| Q-29 | U3: known-bug (LET-002 (x2); pass: dedupe, subject ≤500, min 1 хүлээн авагч, enum) |
| Q-30 | U2: хэрэгжээгүй; U3: хэрэгжээгүй; U4: хэрэгжээгүй |
| Q-31 | U1: pass; U3: pass (pass (олон үндэс, хүрээ шалгалт). TASK-004 known-bug); U3: pass |
| Q-32 | U1: гаргаагүй; U4: гаргаагүй |
| Q-33 | U2: хэрэгжээгүй; U3: гаргаагүй; U4: хэрэгжээгүй |
| Q-34 | U3: known-bug (LET-002 (захидал), known-bug Q-34 (хариу). Tasks/чат текст = хэрэгжээгүй (тоо тогтоогдоогүй)); U4: known-bug (ANN-009); U4: pass; U4: гаргаагүй; U4: гаргаагүй |
| Q-35 | U1: хэрэгжээгүй; U2: гаргаагүй; U3: хэрэгжээгүй |
| Q-36 | U1/U2/U3: хэрэгжсэн (RM-04) — `src/lib/delegation/rules.test.ts`, `src/lib/requests/rules.test.ts`, e2e `flows/delegation.spec.ts`, DB `rls-db.test.ts` |
| Q-37 | U2: pass; U2: known-bug (HR-009); U2: гаргаагүй |
| Q-38 | U2: хэрэгжээгүй |
| Q-39 | U2: pass |
| Q-40 | U1: хэрэгжээгүй; U2: хэрэгжээгүй |
| Q-41 | U2: known-bug (LEAVE-001); U2: known-bug (LEAVE-001); U2: pass; U2: хэрэгжээгүй |
| Q-42 | U2: pass; U2: pass |
| Q-43 | U3: гар |
| Q-44 | U3: pass (pass (шилжилтийн хүснэгт, эрх) / known-bug TASK-008 (returned цуцлах). Reopen, startTask хасах, in_progress авто = хэрэгжээгүй (4-р үе шат)) |
| Q-45 | U1: гаргаагүй |
| Q-46 | U2: хэрэгжээгүй; U2: гаргаагүй |
| Q-47 | U3: pass (pass (new→completed/rejected, терминал) / known-bug REQ-003 (нээхэд авто in_progress). 'Хүлээн авлаа' товч, read_at тусад нь = хэрэгжээгүй (4-р үе шат)) |
| Q-48 | U4: e2e; U4: e2e; U4: pass; U4: гаргаагүй |
| Q-49 | U1: pass; U3: pass; U4: pass; U4: known-bug (SURV-004); U4: pass; U4: хэрэгжээгүй |
| Q-50 | U1: гаргаагүй; U2: хэрэгжээгүй; U3: known-bug (TASK-009 хамарна; нийтлэг tz helper (src/lib/utils/*) = хэрэгжээгүй, нийтлэг файл тул хүрээгүй) |
| Q-51 | U1: pass; U3: known-bug (TASK-009 (x2: createTasks, requestExtension); pass: өнгөрсөн татгалзах, ирээдүй зөвшөөрөх, буруу огноо); U3: гаргаагүй |
| Q-52 | U2: гаргаагүй |
| Q-53 | U2: хэрэгжээгүй |
| Q-54 | U2: pass; U2: known-bug (SCHED-005); U2: хэрэгжээгүй |
| Q-55 | U2: хэрэгжээгүй |
| Q-56 | U2: гаргаагүй; U2: pass |
| Q-57 | U2: pass; U2: хэрэгжээгүй; U2: known-bug (LEAVE-007) |
| Q-58 | U2: хэрэгжээгүй |
| Q-59 | U4: хэрэгжээгүй |
| Q-60 | U2: pass; U2: хэрэгжээгүй; U3: гаргаагүй |
| Q-61 | U3: pass |

## Бүх мөр

| Бүлэг | Q/олдвор | Дүрэм | Тест | Төлөв |
|---|---|---|---|---|
| U1 | Q-01 | spec-д "хэрэгжээгүй" тэмдэглэх | — | хэрэгжээгүй (docs) |
| U1 | Q-02 | менежерийн эцсийн оноо албан ёсны | evaluations/transitions.test.ts (эцэслэх) | pass (хэсэгчлэн) |
| U1 | Q-03 | A–F 90/80/70/60 нэг босго | evaluations/transitions.test.ts (bucket), kpi/assemble.test.ts (KPI ногоон/шар/улаан) | гаргаагүй: оноо→зэрэг 6 газар UI-д шигтгэгдсэн (EVAL-003), нэг helper байхгүй |
| U1 | Q-04 | зөвхөн үнэлэгдсэнийг дундажлах | meetings/status.test.ts | known-bug MEET-003 |
| U1 | Q-05 | KPI meeting_score = зөвхөн evaluated | — | гаргаагүй: SQL AVG дотор (metrics.ts, DB); getMeetings/dashboard SQL = MEET-003 |
| U1 | Q-06 | Шилдэг ≥90 / Анхаарал <60 | evaluations/transitions.test.ts | known-bug EVAL-004 |
| U1 | Q-07 | self хүлээх, completed түгжих, огноо | evaluations/transitions.test.ts, okr/progress.test.ts (period) | pass (self/completed өөрийн шалгалт, период), known-bug EVAL-002, EVAL-005 |
| U1 | Q-08 | OKR оноонд орохгүй | okr/progress.test.ts | pass (OKR тусдаа цэвэр тооцоо); оноонд холбогдоогүй нь e2e |
| U1 | Q-09 | жин Σ=100, KPI ≤120% | kpi/assemble.test.ts | pass (мөрөнд бодит %, жинтэй дундаж), known-bug KPI-001 (120% cap); Σжин=100 шалгалт гаргаагүй: validator-д байхгүй (хэрэгжээгүй) |
| U1 | Q-10 | тогтсон мөчлөг, manual хугацаа | kpi/assemble.test.ts (manual алга) | pass; KPI-002 гаргаагүй: DB query (periodStart/End eq) |
| U1 | Q-13 | Нийт ажилтан нэг helper | — | гаргаагүй: dashboard/page.tsx SQL, helper байхгүй (DASH-001, 4-р үе) |
| U1 | Q-15 | нэргүй бүлгийн доод хязгаар 3 | review/gates.test.ts | pass (босго), known-bug R360-003; minResponses min(2) schema гаргаагүй (use server файлд, R360-003) |
| U1 | Q-16 | эхлүүлэх/хаах, pending→expired | review/gates.test.ts | pass (start/close шилжилт); R360-004 (менежергүй subject, expired) гаргаагүй/хэрэгжээгүй: шалгалт код-д байхгүй |
| U1 | Q-18 | tier буурахгүй, null→олгохгүй | badges/tier-decision.test.ts | pass; BADGE-001 known-bug (босго 0); BADGE-002 гаргаагүй: SQL (metrics.ts) |
| U1 | Q-31 | KPI scope = primary | kpi/assemble.test.ts (isKpiApplicable) | pass (position/user scope); EVAL-008/KPI-006/OKR scope SQL: гаргаагүй (DB join) |
| U1 | Q-32 | үүрэг snapshot | — | гаргаагүй: addAssignment дотор DB-тэй холилдсон (dedup Map нь query-тэй) |
| U1 | Q-35 | гарсан ажилтны үүрэг/OKR шилжүүлэх | — | хэрэгжээгүй (4-р үе; OKR-004) |
| U1 | Q-36, Q-40 | орлогч, амралттай давхцал анхааруулга | `flows/delegation.spec.ts` | орлогч хэрэгжсэн (RM-04); Q-40 хэвээр |
| U1 | Q-45 | soft delete, approved төлөв хасах | — | MEET-004 гаргаагүй: hard delete DB үйлдэл; хэрэгжээгүй (4-р үе) |
| U1 | Q-49 | төлөвийн шилжилтийн хүснэгт | meetings/status.test.ts, evaluations/transitions.test.ts, review/gates.test.ts | pass (одоо байгаа); OKR-001/002 гаргаагүй: шалгалт огт байхгүй (UPDATE WHERE id,org) → 4-р үе |
| U1 | Q-50 | UB цагийн бүс | meetings/status.test.ts (isTargetOverdue today параметр) | MEET-005 гаргаагүй: `today` UTC-ээр action дотор; KPI-003 DB TZ |
| U1 | Q-51 | due=өдрийн төгсгөл | meetings/status.test.ts | pass (today-тэй харьцуулалт) |
| U1 | EVAL-001 | status race | — | гаргаагүй: DB UPDATE WHERE guard |
| U1 | EVAL-006/007 | snapshot, default-roles | — | гаргаагүй: DB / seed (U3 хамаарал) |
| U1 | MEET-001/002/006/008 | access, TOCTOU, эрх | — | гаргаагүй: DB query/session |
| U1 | MEET-007 | өөрийгөө үнэлэхгүй | meetings/status.test.ts | known-bug MEET-007 |
| U1 | KPI-004/005/007/008 | label, re-edit, null/0 тогтворгүй, популяци | — | гаргаагүй: SQL/resolver closure (metrics.ts) |
| U1 | R360-001/002/005/006/007 | үр дүн хаагдахаас өмнө, текст, race, UI | — | гаргаагүй/e2e: getReviewResult DB-тэй; cycleStatus шалгалт байхгүй |
| U1 | BADGE-003/004/005 | cron алдаа, race, UI | — | гаргаагүй: DB/UI |
| U1 | OKR-003/005 | KR хугацаа, дундажийн дундаж | — | гаргаагүй: DB / okr.ts тайлан дотор; OKR-005 тайланд шигтгэгдсэн |
| U1 | DASH-001/002 | нийт ажилтан, join үржилт | — | гаргаагүй: page.tsx SQL |
| U2 | Q-11 | attendance метрик = хуваарьт өдөр (бодит ирц шинэ боломж) | - | хэрэгжээгүй (4-р үе шат) |
| U2 | Q-13 / HR-013 | Нийт = isActive ∧ профайл archive биш | src/lib/hr/hr.test.ts | known-bug HR-013 |
| U2 | Q-13 / HR-010 | архив тоо ("archive" vs "archived") | src/lib/hr/hr.test.ts | known-bug HR-010 |
| U2 | Q-39 | чөлөөтэй тусдаа тоологдоно (active/on_leave) | src/lib/hr/hr.test.ts | pass |
| U2 | Q-21, Q-30, Q-33 (briefings хэсэг) | тусдаа эрх, resolveUnitAudience, validateUpload | - | хэрэгжээгүй (4-р үе шат) |
| U2 | Q-35 / HR-003 | ажлаас гарахад is_active=false+session | - | гаргаагүй: DB/session урсгал (e2e) |
| U2 | Q-36 | орлох/шилжүүлэх | `delegation/rules.test.ts`, `flows/delegation.spec.ts` | хэрэгжсэн (RM-04) |
| U2 | Q-37 | undsen/geree/turshilt үндсэн; havsran/tur_orlon хоёрдогч | src/lib/hr/hr.test.ts | pass |
| U2 | Q-37 / HR-009 | hunii_oron_tur үндсэн | src/lib/hr/hr.test.ts | known-bug HR-009 |
| U2 | Q-37 / HR-007 | "...-ийн оронд" шошго зөвхөн tur_orlon/hunii_oron_tur | - | гаргаагүй: UI компонент доторх (e2e) |
| U2 | Q-38 | Орлогч: covers_user_id-аас | - | хэрэгжээгүй (4-р үе шат) |
| U2 | Q-40 / LEAVE-011 | амралттай давхцахад анхааруулга (даалгавар/үүрэг) | - | хэрэгжээгүй (4-р үе шат; U1/U3 модуль) |
| U2 | Q-41 / LEAVE-001 | эрх 6 сарын дараа | src/lib/leave/eligibility.test.ts | known-bug LEAVE-001 |
| U2 | Q-41 / LEAVE-001 | 6 сарын зай анхдагч идэвхгүй | src/lib/leave/eligibility.test.ts | known-bug LEAVE-001 |
| U2 | Q-41 | одоогийн 10 сар/6 сар хэмжээс, давхцал(tx) | src/lib/leave/eligibility.test.ts | pass (хэмжээс); давхцал/дахин шалгах = хэрэгжээгүй |
| U2 | Q-41 | хэсэгчилсэн нэг хэсэг >=10 ажлын өдөр (99.8) | - | хэрэгжээгүй (4-р үе шат) |
| U2 | Q-42 | үлдэгдэл/эрх (calcLeaveEntitlement хүснэгт) | src/lib/utils/leave-entitlement.test.ts (одоо байгаа) | pass |
| U2 | Q-42 | approved/pending нийлбэр | src/lib/leave/eligibility.test.ts | pass |
| U2 | LEAVE-002 | стажийн сар төгсгөлийг оролцуулна | src/lib/leave/eligibility.test.ts | known-bug LEAVE-002 |
| U2 | LEAVE-004 | 18 нас автоматаар, Журам А/191 | - | хэрэгжээгүй (4-р үе шат) |
| U2 | LEAVE-005/006/008/009/010 | өөрийгөө батлах, мэдэгдэл, эрх, UI | - | e2e / хэрэгжээгүй |
| U2 | Q-46 / HR-004 | pending цуцлах, өөрийгөө батлахгүй, status guard | - | хэрэгжээгүй (4-р үе шат) |
| U2 | Q-46 / HR-016 | stale-check (зөрүү харуулах) | - | гаргаагүй: tx доторх DB уншилттай шигтгэгдсэн |
| U2 | Q-50 / BRIEF-006 | Asia/Ulaanbaatar tz helper | - | хэрэгжээгүй (нийтлэг util src/lib/utils/* -ийн helper хэрэгтэй, U3/platform) |
| U2 | Q-52 / SCHED-001/002 | томилгооны түүхээр хуваарийн матриц | - | гаргаагүй: SQL query (e2e) |
| U2 | Q-53 / SCHED-004 | ноорог -> батлагдсан -> түгжигдсэн | - | хэрэгжээгүй (4-р үе шат) |
| U2 | Q-54 | 22:00-06:00, 24ц ээлж, өдрийн цаг | src/lib/work-schedule/schedule.test.ts (+ night-hours.test.ts) | pass |
| U2 | Q-54 / SCHED-005 | өдрийн цаг сөрөг болохгүй | src/lib/work-schedule/schedule.test.ts | known-bug SCHED-005 |
| U2 | Q-54 | 24ц хуулийн анхааруулга, нөхөн амралт 88.2 | - | хэрэгжээгүй (4-р үе шат) |
| U2 | Q-55 | хүүхдийн нас босго тохируулга | - | хэрэгжээгүй (4-р үе шат) |
| U2 | Q-56 / HR-012 | тэтгэврийн нас төрсөн оноор | — | гаргаагүй: босго hr-dashboard SQL-д шигтгэгдсэн (тогтмол 60/65); 4-р үе шатанд тооцоог функц болгоход тест |
| U2 | Q-56 | calcAge, threshDate | src/lib/hr/hr.test.ts | pass |
| U2 | Q-57 | баяр өөрчлөхөд end_date/work_days дахин тооцоо | src/lib/leave/holiday-recalc.test.ts | pass |
| U2 | Q-57 / LEAVE-003 | заавал мэдэгдэл + HR баталгаа | - | хэрэгжээгүй (4-р үе шат) |
| U2 | Q-57 / LEAVE-007 | 2029+ баярын өгөгдөл | src/lib/leave/holiday-recalc.test.ts | known-bug LEAVE-007 |
| U2 | Q-58 | цэг дээр дарж уншсан<->уншаагүй, read_at | - | хэрэгжээгүй (4-р үе шат) |
| U2 | Q-60 | өөртөө notify хаах, actor шошго | src/lib/notifications/actor-label.test.ts | pass |
| U2 | Q-60 / NOTIF-002 | нэг notify() зам, await->void, mention | - | хэрэгжээгүй (4-р үе шат) |
| U2 | NOTIF-001/003 | unread count, алдаа залгих | - | гаргаагүй: DB query / perf |
| U2 | BRIEF-001/002/004/006 | 500 алдаа, ack, scope, "өнөөдөр" | - | e2e |
| U2 | BRIEF-003 | дундаж ирээдүйн өдөргүй | src/lib/briefing/briefing.test.ts | known-bug BRIEF-003 |
| U2 | BRIEF-003 | хувь/today тооцоо | src/lib/briefing/briefing.test.ts | pass |
| U2 | BRIEF-005 | sanitizer class атрибут | src/lib/briefing/briefing.test.ts | known-bug BRIEF-005 |
| U2 | HR-001/002/005/006/008/011/014/015/017, SCHED-003/006/007/008/009 | upload/scope/is_manager/tenant/audit/tx | - | гаргаагүй: DB/UI/tx шигтгэгдсэн (e2e/гар) |
| U3 | Q-12 | Хувь=cohort, тоо=үйлдлийн огноо (tasks/requests тайлан) | - | гаргаагүй: тайлангийн тооцоо SQL-д шигтгэгдсэн (getRequestReport); U1 kpi-тэй хамт 4-р үе шат |
| U3 | Q-19 | Cross-org тусгаарлалтын тест; RLS 3-р үе шат | tests/e2e (U-guard e2e), rules/tree.test.ts (ORG-003) | e2e / хэрэгжээгүй (RLS: 3-р үе шат) |
| U3 | Q-20 | ':unit' загвар; түлхүүр тусдаа эрх | rbac/rbac.test.ts | pass (түлхүүр яг таарна, :unit өргөнийг орлохгүй). `user_roles.org_unit_id` багана хасах = хэрэгжээгүй (4-р үе шат) |
| U3 | Q-21 | `tasks:assign:org` тусдаа эрх; organizations:update нууц тэмдэг биш | tasks/rules.test.ts | known-bug Q-21 (+ pass: tasks:assign ганцаараа wide биш) |
| U3 | Q-22 | Идэвхгүй байгууллагын хэрэглэгч нэвтрэхгүй | - | гаргаагүй: sign-in hook (better-auth+DB) дотор; org.is_active шалгалт байхгүй (AUTH-002) - e2e/4-р үе шат |
| U3 | Q-23 | Идэвхгүй болгох/дүр өөрчлөх үед session устгах | - | гаргаагүй: toggleUserActive/assignRole DB+session. Одоо зөвхөн resetUserPassword устгана; бусад хэрэгжээгүй (4-р үе шат) |
| U3 | Q-24 / AUTH-003 | Дүрийн org = хэрэглэгчийн org эсвэл NULL | rbac/rbac.test.ts | known-bug AUTH-003 (x2: org-admin, super-admin); pass: өөрийн org дүр, системийн дүрийн эрх |
| U3 | Q-25 | Нууц үг: min 8 + blocklist + throttling + forceChange засвар | - | гаргаагүй: schema нь change-password.ts ("use server")-д локал; blocklist/throttling/AUTH-001 = хэрэгжээгүй (4-р үе шат) |
| U3 | Q-26 | Compliance fail-open + log; authz fail-closed | - | гаргаагүй: compliance-guard.ts нь U4 (quiz)-ийн хүрээ; authz fail-closed: getMyPermissions catch->[] (DB), requirePermission throw - e2e |
| U3 | Q-27 / FILE-002 | Эзэмшигч + files:manage админ засах/устгах/шилжүүлэх | files/rules.test.ts | pass (эзэмшигч). Админ/өнчин = хэрэгжээгүй: "админ" гэж хэн болох нь тодорхойгүй (бүх action files:manage шаарддаг) → DECISIONS D-17; эзэмшил шилжүүлэх = 4-р үе шат |
| U3 | FILE-003 / Q-27 | Давхар нэр дарахгүй '(2)' | - | хэрэгжээгүй (4-р үе шат); одоогийн дарж бичих логик uploadRepositoryFile дотор DB-тэй хутгалдсан (гаргаагүй) |
| U3 | Q-28 / REQ-004 | request:manage: бүх хүсэлт харах + reassign | - | хэрэгжээгүй (4-р үе шат) |
| U3 | Q-29 / LET-002 | Хүлээн авагч ≤500, агуулга ≤20 000 | letters/rules.test.ts | known-bug LET-002 (x2); pass: dedupe, subject ≤500, min 1 хүлээн авагч, enum |
| U3 | Q-30 | Нэгж аудитор = зөвхөн сонгосон (+ сонголтоор дэд) | - | хэрэгжээгүй (4-р үе шат, resolveUnitAudience helper). Tasks-ийн assigner scope (өөрийн + удам) нь тусдаа, org-structure/tree.test.ts pass |
| U3 | Q-31 | Харах эрх = бүх гишүүнчлэл; тооцоо = үндсэн нэгж | org-structure/tree.test.ts, tasks/rules.test.ts | pass (олон үндэс, хүрээ шалгалт). TASK-004 known-bug |
| U3 | TASK-004 | Үндсэн нэгжгүй авагч unit-scope-ийг тойрно | tasks/rules.test.ts | known-bug TASK-004 |
| U3 | Q-33 | Нэг validateUpload helper, allowlist+magic bytes, хэмжээ | files/rules.test.ts (хориотой өргөтгөл, нэр цэвэрлэгээ) | хэсэгчлэн pass (одоогийн repo-ийн blocklist); нэг helper/magic bytes = хэрэгжээгүй (4-р үе шат); FILE-001/004/005/006, PLAT-002, REQ-005: e2e/гар (multipart, хост тохиргоо) |
| U3 | Q-34 | Текстийн дээд урт 20 000 (захидал/хариу) | letters/rules.test.ts | known-bug LET-002 (захидал), known-bug Q-34 (хариу). Tasks/чат текст = хэрэгжээгүй (тоо тогтоогдоогүй) |
| U3 | Q-35 | Ажлаас гарахад нээлттэй даалгаврыг менежерт шилжүүлэх | - | хэрэгжээгүй (4-р үе шат) |
| U3 | Q-36 | Даалгавар/хүсэлтийн 'шилжүүлэх', орлогч | `delegation/rules.test.ts`, `requests/rules.test.ts`, `flows/delegation.spec.ts` | хэрэгжсэн (RM-04) |
| U3 | Q-43 | Даалгаврын загвар: код үнэн (CLAUDE.md засвар) | - | гар (баримтын засвар, тестгүй) |
| U3 | Q-44 / TASK-008 | Хаасныг reopen; returned цуцлах; in_progress авто; шилжилт серверт хатуу | tasks/rules.test.ts | pass (шилжилтийн хүснэгт, эрх) / known-bug TASK-008 (returned цуцлах). Reopen, startTask хасах, in_progress авто = хэрэгжээгүй (4-р үе шат) |
| U3 | TASK-001 / TASK-006 / REQ-001 | UPDATE-д `WHERE status` guard (race) | - | гаргаагүй: SQL WHERE-ийн шинж, DB шаардлагатай - e2e/concurrency (4-р үе шат) |
| U3 | TASK-002, TASK-003, PLAT-003 | getLatestExtensionRequest org шалгалтгүй; collectDescendantUnitIds "use server"-ээс export | - | TASK-003/PLAT-003: static-guards (SEC-001 анги) хамарна; TASK-002: e2e/гар. Сануулга: export-ыг хасахад annual-leave.ts, employee-extra*.ts (U2) импорт өөрчлөгдөнө |
| U3 | TASK-005 | tasks:assign эрхтэй хэн ч бүх даалгаврыг харна | tasks/rules.test.ts | pass (одоогийн ажиллагааг тайлбарласан; зөв дүрэм батлагдаагүй) |
| U3 | TASK-007 | 'Дөхсөн' мэдэгдэл атомик биш, await notify | tasks/rules.test.ts (зөвхөн formatDueSoonRemaining) | pass (текст форматлалт); атомик/await = гаргаагүй: DB+notify уялдсан (Q-60, 4-р үе шат) |
| U3 | TASK-009 / Q-51 | Due = өдрийн 23:59:59 UB; өнөөдөр зөвшөөрнө | tasks/validators.test.ts | known-bug TASK-009 (x2: createTasks, requestExtension); pass: өнгөрсөн татгалзах, ирээдүй зөвшөөрөх, буруу огноо |
| U3 | Q-51 | Дөхсөн мэдэгдэл 24ц өмнө, өнгө 2 хоногийн өмнөөс; хэтэрсэн = маргааш | - | гаргаагүй: SQL `lte/gt/lt(dueDate)` дотор (checkDueSoon/getOverdueTasks); хэрэгжээгүй (4-р үе шат) |
| U3 | Q-47 | new→шууд completed/rejected; нээх нь төлөв өөрчлөхгүй; 'Хүлээн авлаа' товч | requests/rules.test.ts | pass (new→completed/rejected, терминал) / known-bug REQ-003 (нээхэд авто in_progress). 'Хүлээн авлаа' товч, read_at тусад нь = хэрэгжээгүй (4-р үе шат) |
| U3 | Q-49 | Шилжилтийн хүснэгт, терминал буцахгүй (tasks, requests) | tasks/rules.test.ts, requests/rules.test.ts | pass; reopen = хэрэгжээгүй |
| U3 | REQ-002, REQ-005, REQ-006 | Хавсралтын хандалт, мета, тайлангийн timezone | requests/rules.test.ts (хавсралтын угтвар) | хэсэгчлэн pass (угтвар); бусад e2e/гар |
| U3 | Q-50 | Бүх 'өнөөдөр' = Asia/Ulaanbaatar нэг helper | tasks/validators.test.ts (TASK-009 дундуур) | known-bug TASK-009 хамарна; нийтлэг tz helper (src/lib/utils/*) = хэрэгжээгүй, нийтлэг файл тул хүрээгүй |
| U3 | Q-60 | Мэдэгдлийн нэгдсэн дүрэм (void notify, нэг зам) | - | гаргаагүй: notify() нь U2-ийн notifications; tasks/letters-д `await notify` (requestExtension, checkDueSoon) - 4-р үе шат |
| U3 | Q-61 / AUD-001 / AUD-002 | Audit: заавал бүртгэх жагсаалт, failure+IP, tx дотор, INSERT-only, хадгалалт | audit.test.ts | pass (талбарын mapping, default). IP/tx = гаргаагүй: `writeAuditLog`-ийн интерфейс өөрчлөлт шаардана (одоо ipAddress/tx параметргүй), засвартай хамт тест (4-р үе шат). Бусад action-д audit дуудлага байхгүй (AUD-001 гол хэсэг), INSERT-only/хадгалалт 12с+5ж = хэрэгжээгүй (4-р үе шат) |
| U3 | ORG-001 | unit_types update/delete-д org шалгалтгүй | - | e2e (cross-org isolation): action DB-д шууд update хийдэг, цэвэр логикгүй |
| U3 | ORG-002 | deleteOrgUnit чимээгүй cascade | - | гаргаагүй: DB cascade/FK; e2e |
| U3 | ORG-003 | Cross-org parent/unitType/position лавлагаа | org-structure/tree.test.ts | known-bug ORG-003 (parent). unitType/position/orgUnit лавлагаа = e2e |
| U3 | ORG-004, ORG-005, ORG-006 | Атомик биш томилгоо/байгууллага үүсгэх; deletePosition шалгалт | - | гаргаагүй: DB транзакц/FK шинж, цэвэр логик байхгүй - e2e |
| U3 | ORG-007 | Админ хуудас guard()-гүй | tests/unit/static-guards, e2e access matrix | e2e |
| U3 | Q-31 (cycle) / нэгжийн мод | Эцэг солих: өөрийгөө/удмыг эцэг болгохгүй; cascade disable жагсаалт | org-structure/tree.test.ts | pass |
| U3 | PLAT-001 | HR upload folder параметр traversal | files/rules.test.ts | known-bug PLAT-001 |
| U3 | PLAT-002, PLAT-004..007 | Аватар upload шалгалт, layout 11 query, security header, dark variant, format helper | - | гаргаагүй/e2e/гар: IO, хост тохиргоо, CSS |
| U3 | AUTH-001, AUTH-002, AUTH-004..009 | forceChangePassword, session/идэвхгүй, эрхийн тааз, org шүүлт, email case, RLS, endpoint, gate | - | e2e/гар (DB+session); AUTH-005/AUTH-007 cross-org e2e |
| U3 | FILE-001, FILE-004, FILE-005, FILE-006 | bodySizeLimit, upload шалгалт, /uploads entity хандалт, delete* эзэмшил | - | e2e/гар |
| U3 | LET-001 | sendLetter attachments шалгадаггүй | - | гаргаагүй: шалгалт огт байхгүй, tx дотор; e2e (4-р үе шат) |
| U3 | LET-003, LET-004 | read_at render дунд; жагсаалт бүгдийг татна | - | гаргаагүй: DB/render; e2e |
| U4 | Q-14 (1) | Оноо тооцоо points-оор, босго, Math.round | src/lib/quiz/attempt-scoring.test.ts | pass |
| U4 | Q-14 (1) / QUIZ-005 | Дүнг илгээх үед snapshot (points одоогийн quiz_questions-оос JOIN-оор уншигдана) | - | гаргаагүй: алдаа DB query-д (JOIN), цэвэр логик биш; snapshot багана шаардана (4-р үе шат) |
| U4 | Q-14 (2) | KPI/цолд хамгийн сайн оролдлого | - | гаргаагүй: SQL агрегат (kpi/badges нь U1-ийн файл) |
| U4 | QUIZ-013 | Math.round босго | attempt-scoring.test.ts (одоогийн ажиллагаа) | pass |
| U4 | QUIZ-001/002/003/004/006/011/012 | UI overlay, resultVisibility, live review, path traversal, XSS, tick | - | e2e / гаргаагүй: IO/DB/UI |
| U4 | Q-17 / CW-002 | Хаахад хоосон draft-тай in_progress ч 0 оноотой auto_finished | src/lib/crossword/close.test.ts | known-bug CW-002 |
| U4 | Q-17 | Бүтэн зөв эсвэл 0 grading; фаз; wordsearch оноо (хоосон=0) | crossword/close.test.ts, wordsearch/close-score.test.ts | pass |
| U4 | Q-17 / WS-004 | WS хаахад бүх in_progress дуусна (код нийцнэ) | wordsearch/close-score.test.ts (оноо хэсэг) | pass (хаалтын query нь DB: e2e) |
| U4 | Q-17 / CW-003 | unpublishCrossword оролдлоготой бол хориглох | - | гаргаагүй: attempt count DB query нэмэх шаардлагатай (query-ийн тоо өөрчлөгдөнө) |
| U4 | CW-001, WS-001 | raw SQL-д JS Date параметр | - | гаргаагүй: SQL/DB-ийн ажиллагаа (e2e) |
| U4 | CW-004 | Үүсгэгч өөрийн торыг харахгүй | - | гаргаагүй: DB query |
| U4 | Q-26 | Compliance exempt (super-admin, quiz:manage, organizations:update) | src/lib/compliance-guard.test.ts | pass |
| U4 | Q-26 / QUIZ-007 | fail-open алдааг log-д бүртгэх | - | гаргаагүй: catch блок DB-тэй; log нэмэх нь 4-р үе шат |
| U4 | Q-30 / ANN-005 | "дэд нэгжүүдийг оруулах" сонголт, resolveUnitAudience | - | хэрэгжээгүй (4-р үе шат) |
| U4 | ANN-004 | Хоосон targetIds-тэй units/users зарлал | src/lib/validators/announcements.test.ts | known-bug ANN-004 |
| U4 | Q-32 / CW-005, SURV-006, QUIZ-008 | "all" динамик, бусад snapshot | - | гаргаагүй: audience нь DB-д суурилсан (e2e); QUIZ-008 хэрэгжээгүй |
| U4 | Q-33 / ANN-003, CHAT-001, FEED-002, ANN-001/002 | Нэгдсэн validateUpload | - | хэрэгжээгүй (4-р үе шат; U3 files-ийн helper) |
| U4 | Q-34 / ANN-009 | Зарлалын агуулга ≤20 000 | validators/announcements.test.ts | known-bug ANN-009 |
| U4 | Q-34 | Зарлалын гарчиг ≤500, хоосон агуулга татгалзана | validators/announcements.test.ts | pass |
| U4 | Q-34 / CHAT-005 | Чат илгээхэд ≤5 000 | - | гаргаагүй: sendMessage-д шалгалт байхгүй, editMessage-д inline `>5000`; нэг мөр шалгалтыг гаргах нь тест-only эрсдэл (action нь аль хэдийн inline) |
| U4 | Q-34 feed | feed сэтгэгдэл/пост урт | - | гаргаагүй: validator байхгүй (inline) |
| U4 | Q-48 (1) SURV-005 | isMandatory зөвхөн сануулга | - | e2e (gate код байхгүй) |
| U4 | Q-48 (2) SURV-001/002 | Анонимын мэдэгдэл, тайлангийн босго ≥5 | - | e2e/UI; SURV-002 гаргаагүй: survey-report.ts 160 мөр DB агрегат |
| U4 | Q-48 (3) | Хариулах цонх (opens/closes) | src/lib/survey/survey-rules.test.ts | pass |
| U4 | Q-48 (3) SURV-003 | closes_at өнгөрвөл статус автомат closed | - | гаргаагүй: статус шинэчлэлт DB-д; production-д дуудагдах цэвэр функц байхгүй |
| U4 | Q-49 survey | Төлөвийн хүснэгт: зөвхөн draft нийтлэнэ, closed буцахгүй | survey-rules.test.ts | pass |
| U4 | Q-49 / SURV-004 | draft → closed хориглох | survey-rules.test.ts | known-bug SURV-004 |
| U4 | Q-49 crossword | status normalize, фаз | crossword/close.test.ts | pass |
| U4 | Q-49 / "reopen" action | Терминал буцахгүй, зөвхөн reopen (audit) | - | хэрэгжээгүй (4-р үе шат); crossword `reopenCrossword` байгаа ч WHERE guard DB-д |
| U4 | Q-59 / WS-003 | Оролцогчоос үг цуглуулах урсгал | - | хэрэгжээгүй (4-р үе шат) |
| U4 | CHAT-002/003/004/006/007/008/009 | UI гацалт, markAsRead, replyTo, mention notify, SSE, perf, утас | - | e2e / гаргаагүй: DB/IO |
| U4 | FEED-001/003/005 | Зөвхөн медиа пост, сэтгэгдэл limit 50, давхар авто пост | - | гаргаагүй: UI/DB |
| U4 | FEED-004 | Авто постын timezone | - | гар |
| U4 | ANN-006/007 | Дуусах огнооны TZ, markRead аудитори | - | гаргаагүй: DB/inline огнооны хөрвүүлэлт (EditAnnouncementForm UI) |
| U4 | WS-002, WS-005, WS-006, QUIZ-010, CHAT-007 | forbidden/SSE/rate limit | - | e2e |
