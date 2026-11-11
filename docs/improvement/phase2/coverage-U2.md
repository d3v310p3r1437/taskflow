# Coverage U2 (ХН: hr, leave, work-schedule, briefings, notifications)

| Q/олдвор | Дүрэм (товч) | Тест (файл) | Төлөв |
|---|---|---|---|
| Q-11 | attendance метрик = хуваарьт өдөр (бодит ирц шинэ боломж) | - | хэрэгжээгүй (4-р үе шат) |
| Q-13 / HR-013 | Нийт = isActive ∧ профайл archive биш | src/lib/hr/hr.test.ts | known-bug HR-013 |
| Q-13 / HR-010 | архив тоо ("archive" vs "archived") | src/lib/hr/hr.test.ts | known-bug HR-010 |
| Q-39 | чөлөөтэй тусдаа тоологдоно (active/on_leave) | src/lib/hr/hr.test.ts | pass |
| Q-21, Q-30, Q-33 (briefings хэсэг) | тусдаа эрх, resolveUnitAudience, validateUpload | - | хэрэгжээгүй (4-р үе шат) |
| Q-35 / HR-003 | ажлаас гарахад is_active=false+session | - | гаргаагүй: DB/session урсгал (e2e) |
| Q-36 | орлох/шилжүүлэх | - | хэрэгжээгүй (4-р үе шат) |
| Q-37 | undsen/geree/turshilt үндсэн; havsran/tur_orlon хоёрдогч | src/lib/hr/hr.test.ts | pass |
| Q-37 / HR-009 | hunii_oron_tur үндсэн | src/lib/hr/hr.test.ts | known-bug HR-009 |
| Q-37 / HR-007 | "...-ийн оронд" шошго зөвхөн tur_orlon/hunii_oron_tur | - | гаргаагүй: UI компонент доторх (e2e) |
| Q-38 | Орлогч: covers_user_id-аас | - | хэрэгжээгүй (4-р үе шат) |
| Q-40 / LEAVE-011 | амралттай давхцахад анхааруулга (даалгавар/үүрэг) | - | хэрэгжээгүй (4-р үе шат; U1/U3 модуль) |
| Q-41 / LEAVE-001 | эрх 6 сарын дараа | src/lib/leave/eligibility.test.ts | known-bug LEAVE-001 |
| Q-41 / LEAVE-001 | 6 сарын зай анхдагч идэвхгүй | src/lib/leave/eligibility.test.ts | known-bug LEAVE-001 |
| Q-41 | одоогийн 10 сар/6 сар хэмжээс, давхцал(tx) | src/lib/leave/eligibility.test.ts | pass (хэмжээс); давхцал/дахин шалгах = хэрэгжээгүй |
| Q-41 | хэсэгчилсэн нэг хэсэг >=10 ажлын өдөр (99.8) | - | хэрэгжээгүй (4-р үе шат) |
| Q-42 | үлдэгдэл/эрх (calcLeaveEntitlement хүснэгт) | src/lib/utils/leave-entitlement.test.ts (одоо байгаа) | pass |
| Q-42 | approved/pending нийлбэр | src/lib/leave/eligibility.test.ts | pass |
| LEAVE-002 | стажийн сар төгсгөлийг оролцуулна | src/lib/leave/eligibility.test.ts | known-bug LEAVE-002 |
| LEAVE-004 | 18 нас автоматаар, Журам А/191 | - | хэрэгжээгүй (4-р үе шат) |
| LEAVE-005/006/008/009/010 | өөрийгөө батлах, мэдэгдэл, эрх, UI | - | e2e / хэрэгжээгүй |
| Q-46 / HR-004 | pending цуцлах, өөрийгөө батлахгүй, status guard | - | хэрэгжээгүй (4-р үе шат) |
| Q-46 / HR-016 | stale-check (зөрүү харуулах) | - | гаргаагүй: tx доторх DB уншилттай шигтгэгдсэн |
| Q-50 / BRIEF-006 | Asia/Ulaanbaatar tz helper | - | хэрэгжээгүй (нийтлэг util src/lib/utils/* -ийн helper хэрэгтэй, U3/platform) |
| Q-52 / SCHED-001/002 | томилгооны түүхээр хуваарийн матриц | - | гаргаагүй: SQL query (e2e) |
| Q-53 / SCHED-004 | ноорог -> батлагдсан -> түгжигдсэн | - | хэрэгжээгүй (4-р үе шат) |
| Q-54 | 22:00-06:00, 24ц ээлж, өдрийн цаг | src/lib/work-schedule/schedule.test.ts (+ night-hours.test.ts) | pass |
| Q-54 / SCHED-005 | өдрийн цаг сөрөг болохгүй | src/lib/work-schedule/schedule.test.ts | known-bug SCHED-005 |
| Q-54 | 24ц хуулийн анхааруулга, нөхөн амралт 88.2 | - | хэрэгжээгүй (4-р үе шат) |
| Q-55 | хүүхдийн нас босго тохируулга | - | хэрэгжээгүй (4-р үе шат) |
| Q-56 / HR-012 | тэтгэврийн нас төрсөн оноор | — | гаргаагүй: босго hr-dashboard SQL-д шигтгэгдсэн (тогтмол 60/65); 4-р үе шатанд тооцоог функц болгоход тест |
| Q-56 | calcAge, threshDate | src/lib/hr/hr.test.ts | pass |
| Q-57 | баяр өөрчлөхөд end_date/work_days дахин тооцоо | src/lib/leave/holiday-recalc.test.ts | pass |
| Q-57 / LEAVE-003 | заавал мэдэгдэл + HR баталгаа | - | хэрэгжээгүй (4-р үе шат) |
| Q-57 / LEAVE-007 | 2029+ баярын өгөгдөл | src/lib/leave/holiday-recalc.test.ts | known-bug LEAVE-007 |
| Q-58 | цэг дээр дарж уншсан<->уншаагүй, read_at | - | хэрэгжээгүй (4-р үе шат) |
| Q-60 | өөртөө notify хаах, actor шошго | src/lib/notifications/actor-label.test.ts | pass |
| Q-60 / NOTIF-002 | нэг notify() зам, await->void, mention | - | хэрэгжээгүй (4-р үе шат) |
| NOTIF-001/003 | unread count, алдаа залгих | - | гаргаагүй: DB query / perf |
| BRIEF-001/002/004/006 | 500 алдаа, ack, scope, "өнөөдөр" | - | e2e |
| BRIEF-003 | дундаж ирээдүйн өдөргүй | src/lib/briefing/briefing.test.ts | known-bug BRIEF-003 |
| BRIEF-003 | хувь/today тооцоо | src/lib/briefing/briefing.test.ts | pass |
| BRIEF-005 | sanitizer class атрибут | src/lib/briefing/briefing.test.ts | known-bug BRIEF-005 |
| HR-001/002/005/006/008/011/014/015/017, SCHED-003/006/007/008/009 | upload/scope/is_manager/tenant/audit/tx | - | гаргаагүй: DB/UI/tx шигтгэгдсэн (e2e/гар) |

## Гаргасан функцүүд
- src/lib/leave/eligibility.ts (addMonths, tenureEligibleFrom, gapNextEligible, violates*, sumYearUsage) -> annual-leave.ts (addMonths, sumYearUsage дуудлага; `checkEligibility`/`requestLeave`-ийн 10/6 сарын нөхцөл action-д шууд үлдсэн, addMonths-ийг л импортолсон)
- src/lib/leave/holiday-recalc.ts (computeHolidayRecalc) -> public-holidays.ts recalcLeaveEndDate (~мөр 55-70)
- src/lib/hr/headcount.ts (calcHeadcount) -> hr-dashboard.ts (snapshot тоо ~мөр 770)
- src/lib/hr/retirement.ts (threshDate, calcAge, тогтмол) -> hr-dashboard.ts (тэтгэвэр)
- src/lib/hr/appointment-subtype.ts (isPrimarySubtype) -> employee-employment.ts
- src/lib/briefing/report-stats.ts (generateDates, calcBriefingStats) -> daily-briefing.ts getBriefingReport
- src/lib/work-schedule/day-hours.ts (calcDayHours) -> ScheduleReportClient.tsx
- src/lib/notifications/actor-label.ts (formatActorLabel, shouldSkipSelfNotify) -> src/lib/notify.ts
