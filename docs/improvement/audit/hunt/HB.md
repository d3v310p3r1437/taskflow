# HB — Алгассан асуудал хайлт (hr, leave, work-schedule, briefings, tasks, meetings, evaluations, review360, kpi, okr, dashboard)

Арга: server action, lib/тооцоолол, validator-ыг эх кодоор нь уншсан. Хайлтын дараа `audit/INDEX.md` болон `audit/sections/G*.md` ("Бага (товч)" жагсаалт орно)-тай тулгасан. Аудит энэ бүлгийг маш нарийн хамарсан тул ихэнх олдвор өмнө бүртгэгдсэн байв; доор зөвхөн **ШИНЭ** олдворуудыг дэлгэрэнгүй, давхардлыг товч жагсаав. UI компонентуудыг (tsx) дэлгэрэнгүй уншаагүй, эрх/өгөгдлийн талаас л харсан.

## ШИНЭ олдворууд

#### H-HB-01 — Хурлын үүргийн агуулга/хугацааг үнэлэгдсэн (submitted/evaluated) төлөвт ч засна
- Ач холбогдол: Дунд · Ангилал: В
- Байршил: `src/server/actions/meetings.ts:416-467` (`updateAssignment`), `src/lib/validators/meetings.ts:25-29`
- `updateAssignment` үүргийн `content`/`due_date`-г ямар ч target-ийн төлөв шалгахгүй `UPDATE ... WHERE id` хийнэ; target-ууд `submitted`/`evaluated` байсан ч оноо, биелэлт хэвээр үлдэж, "үнэлэгдсэн" оноо өөр агуулгад хамаарах болно. Хугацааг хойшлуулбал хугацаа хэтэрсэн тооцоо ба KPI түүх нуугдмал өөрчлөгдөнө (мэдэгдэл явах боловч audit бичигдэхгүй — G3:232 зөвхөн audit-ыг дурдсан).
- Санал болгох засвар: үнэлэгдсэн/илгээсэн target-тэй үүргийн `content`-ыг түгжиж (эсвэл засахад үнэлгээг хүчингүй болгож), хугацааны өөрчлөлтийг audit-д бичих.
- Тулгалт: ШИНЭ

#### H-HB-02 — Бүх ажилтан бусдын хувийн (user түвшний) OKR болон check-in тэмдэглэлийг харна
- Ач холбогдол: Дунд · Ангилал: Б/В
- Байршил: `src/server/actions/okr.ts:314-343` (`getOkrTree` — `requireSession` л), `:411-448` (`getKeyResultCheckins`), `:143-169` (`loadTree` user түвшний зорилгыг шүүлтгүй татна)
- `getOkrTree` мөчлөгийн БҮХ зорилгыг (бусдын `level='user'` зорилго, KR-ийн утга) дурын нэвтэрсэн ажилтанд буцаана; `getKeyResultCheckins` KR id-аар ямар ч KR-ийн check-in түүх, `note`, оруулсан хүний нэрийг эрх/эзэмшил шалгахгүй өгнө. Q-27 хувийн зорилгыг эзэмшигчийн гэж тодорхойлсон; UI зөвхөн `/okr/my`-д шүүдэг ч server шүүдэггүй.
- Санал болгох засвар: хувийн зорилгыг эзэмшигч, шууд менежер (Q-31 нэгжийн хүрээ) эсвэл `okr:manage*`-д л харуулж, `getKeyResultCheckins`-д KR-ийн зорилгын харагдах эрхийг шалгах.
- Тулгалт: ШИНЭ (OKR-004 зөвхөн ажлаас гарсан эзэмшигчийн өнчин зорилго)

#### H-HB-03 — Ээлжийн амралтын нэмэгдэл хоногийн хүснэгтийн босго нь хуулийн текстээр баталгаажаагүй (26–31 / 32+)
- Ач холбогдол: Дунд · Ангилал: А
- Байршил: `src/lib/utils/leave-entitlement.ts:62-69` (`ADDITIONAL_DAYS`: `[26,31,11,15]`, `[32,∞,14,18]`), `src/lib/utils/leave-entitlement.test.ts` (тестүүд энэ утгыг "зөв" гэж түгжсэн)
- Хүснэгтийн сүүлийн хоёр мужийн хил (26–31 жил, 32+) ХТХ 99.5-ийн "26–30 / 31 ба түүнээс дээш" мужтай нэг жилээр зөрж болзошгүй (31 жил ажилласан хүн 14 биш 11 хоног авч байж магадгүй). Q-42 хуулийн текстээр баталгаажуулахыг шаардсан; одоогийн LEAVE-002 стажийн сар тооцоог л хөндсөн, хүснэгтийн утгыг тулгаагүй. Хуулийн эх сурвалжаар (иштэй) шалгаж баталгаажуулах шаардлагатай — би хуулийн текстийг энд уншаагүй.
- Санал болгох засвар: хуулийн 99.5-ыг иш татаж хүснэгтийн хил/утгыг баталгаажуулж, тестийг эх сурвалжтай нь тулган засах.
- Тулгалт: ШИНЭ

#### H-HB-04 — Ажлаас гарсан ажилтны хүлээгдэж буй/батлагдсан ирээдүйн ээлжийн амралт хэвээр үлдэнэ
- Ач холбогдол: Бага · Ангилал: В
- Байршил: `src/server/actions/employee-employment.ts:525-583` (`terminateEmployment` tx — зөвхөн `employee_leaves`, appointments, history, profile, user_org_units хөндөнө; `annual_leave_requests` хөндөхгүй)
- Халсны дараа `pending` амралт HR-ийн батлах жагсаалтад, `approved` амралт календарь/давхцлын тооцоо (`leave-rules.ts` `checkConflictsCore`)-д үлдэж, нэгжийн `max_concurrent` хязгаарыг хуурамчаар дүүргэнэ; `pending`-ийг батлах/татгалзахад ажилтны профайл `archive` хэвээр (`approveLeaveRequest` профайлын төлөв шалгадаггүй).
- Санал болгох засвар: халахад ирээдүйн `pending`/`approved` амралтыг `cancelled` болгож (audit-тай), `approveLeaveRequest`-д профайл `archive` эсэхийг шалгах.
- Тулгалт: ШИНЭ (HR-003/Q-35 даалгавар, үүрэг, OKR-ыг дурдсан, амралтыг үгүй)

#### H-HB-05 — Цагийн төрлийн `work_hours` клиентээс орж ирнэ, эхлэх/дуусах/завсарлагаас сервер тооцдоггүй
- Ач холбогдол: Бага · Ангилал: В
- Байршил: `src/server/actions/work-schedule.ts:95-99,122-126`; `src/lib/validators/shift-types.ts:12-21` (`computeWorkHours` байгаа ч server ашигладаггүй), `:28` (`workHours: z.coerce.number().min(0.1).max(24)`)
- Server `workHours`-ыг клиентийн утгаар хадгалдаг; `startTime/endTime` нь шөнийн цаг (`calcNightHours`)-д, `workHours` нь нийт цаг/KPI-д ордог тул гараар тохируулсан зөрүүтэй утга тайланд "шөнийн цаг > нийт цаг" эсвэл дутуу цаг үүсгэнэ (G2:389 зөвхөн UI-ийн useEffect дарах асуудлыг дурдсан).
- Санал болгох засвар: server дээр `computeWorkHours`-аар дахин тооцох (эсвэл зөрүүг татгалзах).
- Тулгалт: ШИНЭ (хэсэгчлэн G2:389)

#### H-HB-06 — Хурлын dashboard-ын "хугацаа хэтэрсэн" нь илгээсэн (submitted) үүргийг ч хэтэрсэнд тооцно
- Ач холбогдол: Бага · Ангилал: В
- Байршил: `src/server/actions/meetings.ts:1484-1486` (`t.dueDate < today && t.status !== "evaluated"`)
- Хугацаандаа биелэлтээ илгээсэн (`submitted`), үнэлэгдэхийг хүлээж буй target "хэтэрсэн" болж ажилтны буруугүй тоо өсдөг (Q-04 "үнэлэгдээгүй ≠ ажилтны буруу"-тай нийцэхгүй). MEET-005 зөвхөн UTC өдрийн асуудал.
- Санал болгох засвар: `submitted_at <= due_date` бол хэтэрсэнд тооцохгүй (зөвхөн `assigned`, эсвэл `submitted_at > due`).
- Тулгалт: ШИНЭ

#### H-HB-07 — Хугацаа сунгалтыг зөвшөөрөхөд даалгаврын одоогийн төлөв шалгагддаггүй
- Ач холбогдол: Бага · Ангилал: В
- Байршил: `src/server/actions/tasks.ts:1108-1130` (`reviewExtensionRequest` approved — `tasks` UPDATE нь `WHERE id` л, `status` үгүй; даалгаврыг уншихдаа ч төлөв авдаггүй)
- Хүсэлт гаргасны дараа даалгавар `submitted`/`closed`/`cancelled` болсон бол ч өгөгч "зөвшөөрөх" дарахад `due_date`, `dueWarningSent=false` солигдож хаагдсан даалгаварт дахин мэдэгдэл явуулах нөхцөл үүснэ. TASK-006 нь хүсэлтийн статус guard-ыг дурдсан, даалгаврын төлвийг үгүй.
- Санал болгох засвар: зөвшөөрөхөд `tasks.status IN ('new','in_progress','returned')` нөхцөл нэмэх.
- Тулгалт: ШИНЭ

#### H-HB-08 — Өдрийн мэдээлэл (briefing) "өөрчлөгдсөн" шалгалт нэгж солиход өөр нэгжийн version-тэй харьцуулагдана
- Ач холбогдол: Бага · Ангилал: В
- Байршил: `src/server/actions/daily-briefing.ts:137-138` (`(ackRow.briefingVersion ?? -1) < briefing.version`), `:186-199` (`ack` нь тухайн өдрийн нэг мөр, нэгжийн id-гүй version хадгална)
- Ажилтан өдөрт нэг ack хийсний дараа үндсэн нэгж нь солигдвол шинэ нэгжийн briefing-ийн `version` нь өмнөх нэгжийнхээс бага/тэнцүү байхад "өөрчлөгдөөгүй" гэж тооцогдож тэр өдөр шинэ нэгжийн заавар харагдахгүй (version нь нэгж бүрт тусдаа тоолуур). BRIEF-002 зөвхөн "ack хийх мөчийн version"-ыг дурдсан.
- Санал болгох засвар: ack-д `org_unit_id`-г шалгаж (үндсэн нэгж өөр бол дахин харуулах).
- Тулгалт: ШИНЭ

#### H-HB-09 — Амралтын хуанли/үлдэгдлийн `unitId` шүүлт super-admin-д үл хэрэгжинэ
- Ач холбогдол: Бага · Ангилал: В
- Байршил: `src/server/actions/annual-leave.ts:797` (`if (unitId && orgId)`), `:956` (`else if (unitId && orgId)`)
- `orgId` super-admin-д `null` тул `unitId`-аар шүүх үед шүүлт чимээгүй алгасагдаж бүх байгууллагын мөр буцна (`orgAnnualCond`-д org нөхцөл ч үгүй). Super-admin-ийн профайлтай байгууллага дундын тоон дээр "нэгж сонгосон ч бүгд" гарна.
- Санал болгох засвар: super-admin-д `unitId`-ийн org-ыг орлуулан тодорхойлж шүүх (эсвэл super-admin-д энэ хуудас хаах).
- Тулгалт: ШИНЭ (LEAVE-007 зөвхөн баярын action)

#### H-HB-10 — KPI гараар утга оруулахад өмнөх утга хадгалагдахгүй, өөрийн KPI-д өөрөө утга оруулж болно
- Ач холбогдол: Бага · Ангилал: В
- Байршил: `src/server/actions/kpi.ts:312-338` (`onConflictDoUpdate` — өмнөх `actual_value` дарагдана, audit metadata-д зөвхөн шинэ утга), `:257,288-293` (`kpi:manage` эзэмшигч `userId === session.user.id`-д ч оруулж болно)
- Албан ёсны оноонд лавлагаа болох KPI-ийн гар утгыг `kpi:manage`-тэй хүн өөрийн нэр дээр шууд тохируулж, дараа нь өөрчилсөн ч өмнөх утга/хэн/хэзээ нь сэргээгдэхгүй (зөвхөн `entered_by` сүүлийнх). `kpi_values`-д `updated_at` ч алга.
- Санал болгох засвар: өөртөө утга оруулахыг хориглох (эсвэл тэмдэглэх), audit-д `previousValue` бичих.
- Тулгалт: ШИНЭ

#### H-HB-11 — Серверийн action-ууд Zod-гүй/хязгааргүй оролттой (Q-34 ба "бүх оролтыг Zod-оор")
- Ач холбогдол: Бага · Ангилал: Г
- Байршил: `src/lib/validators/meetings.ts:7,21,28,40,48-49` (`note`, `content`, `text`, `evalNote` max-гүй; `recipients` массив дээд хязгааргүй), `src/lib/validators/tasks.ts:7,23,30,32,58,61` (`title`, `note`, `reason`, `assigneeIds` дээд хязгааргүй), `src/server/actions/review-cycles.ts:598-602` (`setReviewers(subjectId, relationship, userIds: string[])` — Zod үгүй, uuid шалгахгүй)
- Server Action нь клиентээс дурын урт текст/массив авна (6MB body хүртэл), `setReviewers` uuid биш утгад PG алдаа цацна; G3:233 зөвхөн огнооны форматыг дурдсан.
- Санал болгох засвар: текстэд `max`, массивт `max(500)`, `setReviewers`-д Zod схем.
- Тулгалт: ШИНЭ (хэсэгчлэн G3:233)

#### H-HB-12 — `toggleEmployeeActive` нь "солих" (flip) action: давхар дарахад буцаж, өөрийгөө идэвхгүй болгож болно
- Ач холбогдол: Бага · Ангилал: В
- Байршил: `src/server/actions/employees.ts:524-551` (`newIsActive = !current.isActive`, `UPDATE ... WHERE id` — зорилтот төлөв параметргүй, өөрийн id шалгалтгүй)
- Хоёр HR зэрэг/давхар дарахад эцсийн төлөв таамаглагдахгүй; `hr:write` эзэмшигч өөрийн хэрэглэгчийг идэвхгүй болгож өөрийгөө түгжиж болно.
- Санал болгох засвар: зорилтот `isActive`-г параметрээр авч `WHERE is_active = <өмнөх>` guard нэмэх, өөрийн id-г хориглох.
- Тулгалт: ШИНЭ

## Өмнө бүртгэгдсэнийг баталгаажуулсан (Давхардал)

Дараахыг кодоор дахин баталгаажуулсан, шинэ мэдээлэл нэмэхгүй:
- Сул талын тооцоо/төлөв: LEAVE-001 (10/6 сар), LEAVE-002 (стаж сар), LEAVE-003 (баяр дахин тооцоо чимээгүй), LEAVE-005 (reject-д status guard байхгүй `annual-leave.ts:721-724`), LEAVE-007, MEET-003/004/006/007 (null=0 `meeting-utils.ts:4-8`, hard delete, status guard, өөрийгөө үнэлэх), MEET-002 (`getMeetingById` бусдын оноо), KPI-001 (cap 120% `compute.ts:99-105`), KPI-003 (`::date` DB TZ, `metrics.ts:43-46`), KPI-004, TASK-001/004/005/006/008/009, EVAL-002/004/005 (`finalizeEvaluation` status guard-гүй), R360-001/003/004/005 (`review-report.ts` cycleStatus шалгахгүй; `minResponses min(2)`), OKR-001 (`setCycleStatus` state machine үгүй), HR-001..HR-006, HR-012 (60/65 тогтмол `hr-dashboard.ts:33-36`), HR-015 (audit 0: `employee-employment.ts`, `employee-details.ts`), SCHED-004/007/008, BRIEF-002/003/006, DASH-001/002.
- `listFamily/getMilitary/listAwards/listWorks/listChildren` нь `children:read:unit`-ээр org-ийн дурын профайлд хандана: HR-002 (`employee-extra.ts:49-55,97,166,221,460,529`).
- `checkLeaveConflictsForProfile`-ийн клиентийн `orgUnitId` org-д баталгаажаагүй, `checkConflictsCore` org шүүлтгүй (өөр байгууллагын нэгжийн тоо/`maxConcurrent`/хос нэр): G2:283-ийн "leave-rules.ts org шүүлтгүй" Бага-тай ижил шалтгаан (`leave-rules.ts:69-179,217-256`).
- `checkLeaveReturns` кэшийг ажлаас өмнө тогтоодог, `catch {}` хоосон: G4:355-356. `deletePublicHolidays`-ийн org шүүлтгүй recalc: G2:283.
- `uploadBriefingImage` `safety:manage:unit`-д хаалттай, MIME клиентийнх: G2:459. `updateShiftType` олдохгүй үед `ok:true`: G2:389. `OverdueModal`, `RecentActivity` UTC: G3:132,628.
- Файл хадгалалт: `uploadTaskFile`/`uploadSubmissionFile` MIME-г `file.type`-аар (клиентийн) шалгана, магик байт үгүй (Q-33); `local.ts` өргөтгөл `file.name.split(".").pop()` — `/` агуулсан өргөтгөлөөр path traversal БОЛОХГҮЙ (өргөтгөл цэг агуулахгүй тул `..` үүсэхгүй; дэд хавтас байхгүй бол ENOENT) — шинэ эрсдэл олдсонгүй. `HR-001`-ийн traversal нь `folder` параметрээс.
- `tasks.ts` `attachmentUrl` `z.string()` (гадаад URL/phishing): G3:127.

## Дүгнэлт: ШИНЭ олдвор
- Ноцтой: 0
- Дунд: 3 (H-HB-01, H-HB-02, H-HB-03)
- Бага: 9 (H-HB-04..H-HB-12)
- Нийт ШИНЭ: 12

Ажиглалт: server TZ нь prod-д `TZ=Asia/Ulaanbaatar` (`Dockerfile:42`, `docker-compose.yml:33`) тул `new Date().setHours/getFullYear` хэлбэрийн тооцоо зөв; харин DB контейнерт TZ тохируулаагүй (compose-д зөвхөн app-д) — KPI-003/`CURRENT_DATE` асуудлын үндэс.
