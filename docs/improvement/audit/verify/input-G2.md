# Шалгах олдворууд — G2

| ID | Ач холбогдол | Гарчиг | Байршил |
|---|---|---|---|
| HR-001 | Ноцтой | `uploadHrFile` path traversal: `folder` шалгагдаагүй, бусад байгууллага/public руу файл бичдэг | `src/server/actions/hr-file-upload.ts:17-32`, `src/lib/storage/local.ts:23-31` |
| HR-002 | Ноцтой | Нэгжийн scope-той эрх (`children:read:unit`, `hr:read:unit`) нь scope шалгахгүйгээр бусад ажилтны эмзэг мэдээллийг задруулдаг | `src/server/actions/employee-extra.ts:49-55,96-99,165-168,220-223,459-462,528-531`; `src/s |
| HR-003 | Ноцтой | Q-35: ажлаас гарсан/идэвхгүй болгосон хүн нэвтэрсээр; хүлээлцэх жагсаалт, шилжүүлэлт байхгүй | `src/server/actions/employee-employment.ts:488-591` (`:569-574` зөвхөн `profileStatus="arc |
| HR-004 | Ноцтой | Q-46: өөрчлөлтийн хүсэлтийн батлах урсгал — цуцлах, өөрийгөө батлахыг хориглох, `WHERE status='pending'` guard байхгүй | `src/server/actions/employee-change-requests.ts:487-502,727-736`; цуцлах action байхгүй (` |
| LEAVE-001 | Ноцтой | Q-41/Q-42: "10 сар" ба "6 сарын зай" нь хуулиас (ХТХ 99.2) зөрүүтэй, батлахад дахин шалгагдахгүй, серверийн давхцлын хориг байхгүй | `src/server/actions/annual-leave.ts:216-227,430-443,229-240,445-457,1133-1165`; `:565-659` |
| LEAVE-002 | Ноцтой | Стажийн сар тооцоо хугацааны төгсгөлийг оролцуулдаггүй тул ээлжийн амралтын нэмэгдлийн босго дутуу тоологдоно | `src/lib/utils/service-duration.ts:40-45,47-52,112-117`; `src/server/actions/annual-leave. |
| LEAVE-003 | Ноцтой | Q-57: баяр өөрчлөхөд батлагдсан/өнгөрсөн амралтын огноо чимээгүй дахин бичигдэнэ (мэдэгдэл, audit, HR баталгаажуулалт байхгүй) | `src/server/actions/public-holidays.ts:17-87,154-162,183-` (`recalcLeaveEndDate`); `notify |
| SCHED-001 | Ноцтой | Тайлангийн нэгжийн шүүлт үргэлж хоосон үр дүн буцаана | `src/server/actions/schedule-report.ts:141,325` vs `src/server/actions/monthly-schedule.ts |
| BRIEF-001 | Дунд | Тайлангийн буруу параметр 500 алдаа өгдөг (`guard` зөвхөн FORBIDDEN барьдаг) | `src/server/actions/daily-briefing.ts:437-445`; `src/app/(app)/(guarded)/briefings/report/ |
| BRIEF-002 | Дунд | Танилцсан тэмдэглэгээ: үр дүн шалгагдахгүй, version нь ack хийх мөчийнх, модал заавал биш | `src/components/shared/DailyBriefingModal.tsx:29-39`; `src/server/actions/daily-briefing.t |
| BRIEF-003 | Дунд | Тайлангийн хуваагч/дундаж: ирээдүйн, амралтын өдөр, одоогийн хүн тоо | `src/server/actions/daily-briefing.ts:600-612`; `src/app/(app)/(guarded)/briefings/report/ |
| BRIEF-004 | Дунд | Нэгжийн тоо/шүүлт/scope тайланд зөрүүтэй | `src/server/actions/daily-briefing.ts:518-540` (dropdown тоо: бүх `userOrgUnits`), `:552-5 |
| BRIEF-005 | Дунд | HTML sanitizer `class` атрибут зөвшөөрдөг (UI давхарлах) | `src/lib/sanitize.ts:35` (`ALLOWED_ATTR` дотор `"class"`) |
| BRIEF-006 | Дунд | "Өнөөдөр" гурван өөр цагаар (серверийн local / хөтөч / UTC) | `src/server/actions/daily-briefing.ts:65-67,425-428`; `report/page.tsx:22-29`; `BriefingFi |
| HR-005 | Дунд | Томилгоо солиход `is_manager` чимээгүй алдагдана | `src/server/actions/employee-employment.ts:396,430,685,1037` (бүгд `isManager: false`); `: |
| HR-006 | Дунд | Томилгоонд org-unit/position-ийн байгууллага шалгагдаагүй (cross-tenant FK) | `src/server/actions/employee-employment.ts:345-350` (зөвхөн `coversUserId` шалгана), `:615 |
| HR-007 | Дунд | U-13: "…-ийн оронд" шошго нь томилгооны төрлийг үл харгалзан `covers_user_id` байвал харагдана (хавсран = орлон болно) | шошго харуулах: `src/app/(app)/(guarded)/hr/_components/EmployeesTable.tsx:189-193` (дескт |
| HR-008 | Дунд | U-02: албан тушаалын баганад чөлөөний төрөл/хугацаа харагдахгүй (хүүхдийн бүртгэл, ажилтны жагсаалт) | `src/server/actions/employee-extra.ts:635-650,694-734` (`OrgChildRow`-д `profileStatus`/чө |
| HR-009 | Дунд | Q-37/Q-38: `hunii_oron_tur` нь "хоёрдогч" гэж кодлогдсон тул тухайн хүн үндсэн нэгж/албан тушаалгүй; чөлөөтэй хүний жагсаалтад "Орлогч:" байхгүй | `src/server/actions/employee-employment.ts:64-68,393-399,428-431` (`PRIMARY_SUBTYPES = und |
| HR-010 | Дунд | `"archive"` ба `"archived"` зөрүү: дашбоардын архив=0, жагсаалтын "Архив" шүүлт хоосон | `src/app/(app)/(guarded)/hr/_components/EmployeesTable.tsx:32,38,123`; `src/server/actions |
| HR-011 | Дунд | `on_leave` ажилтныг засахад форм хадгалагдахгүй / lifecycle-ыг тойрно | `src/app/(app)/(guarded)/hr/_components/EmployeeForm.tsx:155,420-424`; `src/lib/validators |
| HR-012 | Дунд | Q-56: тэтгэврийн нас 60/65 тогтмол — хуулийн (НДТХ 5) төрсөн оноор нэмэгдэх дүрэм биш; гадаад иргэнийг хасаагүй | `src/server/actions/hr-dashboard.ts:33-36,229-238,561-594,971-994` |
| HR-013 | Дунд | Q-13: "нийт ажилтан"-ы тодорхойлолт модуль бүрд өөр (HR нийт архивыг оруулна, dashboard `isActive`-аар) | `src/server/actions/hr-dashboard.ts:775` (`totalEmployees = Σ бүх profile_status`), `src/a |
| HR-014 | Дунд | `hr:read:unit` менежерт `/hr/[id]` 500; `/hr/new` эрхгүй үед 500 (SEC-002 дэд) | `src/server/actions/employee-details.ts:47-52` (read нь `requirePermission("hr:read")`), ` |
| HR-015 | Дунд | Audit дутуу: томилгоо, халалт, чөлөө, шилжилт, дэлгэрэнгүй табын засвар | `writeAuditLog` тоо: `employee-employment.ts` 0, `employee-details.ts` 0, `my-profile.ts` |
| HR-016 | Дунд | Stale-check буруу талбараар: профайлын зураг/төрсөн өдөр нуух нь хүлээгдэж буй "profile" хүсэлтийг батлагдахгүй болгоно | `src/server/actions/employee-change-requests.ts:513-527`; `src/server/actions/my-profile.t |
| HR-017 | Дунд | Томилгооны шилжилт tx-ээс гадна уншиж, давхар илгээлтэд хоёр current томилгоо үүсч болно | `src/server/actions/employee-employment.ts:617-636` (apt уншилт tx-ээс өмнө), `:638-689`; |
| LEAVE-004 | Дунд | ХТХ 99.4: "18 нас хүрээгүй" автоматаар тодорхойлогдохгүй (гар флаг); Журам А/191 (ажлын жилээр, эхний жил харьцуулсан) хэрэгжээгүй | `src/server/actions/annual-leave.ts:67-81,115-121,267-273,470-480`; `src/lib/utils/leave-e |
| LEAVE-005 | Дунд | Батлах/татгалзах: өөрийгөө батлах, зэрэг үйлдлийн race; HR-ээр бүрэн цуцлах нь амарсан хугацааг эрхэд буцаана | `src/server/actions/annual-leave.ts:565-586` (өөрийгөө шалгахгүй), `:721-724` (`rejectLeav |
| LEAVE-006 | Дунд | Шинэ хүсэлт/ажилтны цуцлалтад HR-д мэдэгдэл явдаггүй | `src/server/actions/annual-leave.ts:550-562` (`requestLeave`), `:1288-1299` (`cancelLeaveR |
| LEAVE-007 | Дунд | Super-admin баяр нэмэх/засахад `organization_id=null` → алдаа; 2029+ оны баяр, 11-р сарын сануулга байхгүй | `src/server/actions/public-holidays.ts:133-144,171-181` (`orgId = superAdmin ? null`, `org |
| LEAVE-008 | Дунд | `leave:read:unit` менежерт календарь/үлдэгдлийн хуудас `/forbidden` | `src/app/(app)/(guarded)/leave/calendar/page.tsx:11-15` (`getYearlyLeaveStats` → `hr:read` |
| LEAVE-009 | Дунд | Эрхийн карт UI/сервер зөрүүтэй: "боломжтой" харагдаж сервер татгалзана | `src/server/actions/annual-leave.ts:207-243,284-285` vs `:445-457` |
| LEAVE-010 | Дунд | Амралтын хуанлид хатуу кодлосон баяр DB-ээс зөрнө | `src/app/(app)/(guarded)/leave/calendar/_components/LeaveTimeline.tsx:22-39`; `src/lib/mn- |
| LEAVE-011 | Дунд | Q-40: даалгавар/хурлын үүрэг оноохдоо амралттай давхцалын анхааруулга байхгүй (бусад бүлэгт хамаарна) | `annual_leave_requests`-ийг ашигладаг файл: `annual-leave.ts`, `leave-rules.ts`, `public-h |
| SCHED-002 | Дунд | U-01: Сарын хуваарьт гарсан/шилжсэн ажилтны өмнөх хугацааны хуваарь харагдахгүй (шалтгаан) | `src/server/actions/monthly-schedule.ts:142-185` (`fetchRotatingEmployees`), `:309-327,330 |
| SCHED-003 | Дунд | U-14: "Зураг татах" html2canvas-д дэмжигдээгүй өнгөний функцээс болж унадаг | `src/app/(app)/(guarded)/work-schedule/monthly/_components/MonthlyScheduleClient.tsx:242-3 |
| SCHED-004 | Дунд | Q-53: сарын хуваарьт төлөв (ноорог→батлагдсан→түгжигдсэн), мэдэгдэл, audit байхгүй | `src/db/schema/shift-types.ts:72-84` (status багана үгүй); `src/server/actions/monthly-sch |
| SCHED-005 | Дунд | Q-54: "Өдрийн цаг" сөрөг болно; 24 цагийн ээлжид хуулийн анхааруулга үгүй; custom цаг тайланд тооцогдохгүй | `src/app/(app)/(guarded)/work-schedule/report/_components/ScheduleReportClient.tsx:119`; ` |
| SCHED-006 | Дунд | Матриц ачаалах нь бичлэг үүсгэнэ; `year/month` Zod-гүй; NULL `org_unit_id` дээр UNIQUE ажиллахгүй | `src/server/actions/monthly-schedule.ts:96-139,309-323`; `src/db/schema/shift-types.ts:84` |
| SCHED-007 | Дунд | `bulkSetEntries`: өөр байгууллагын `shiftTypeId` шалгагдаагүй, чимээгүй `DoNothing` | `src/server/actions/monthly-schedule.ts:566-651` (`:649` `onConflictDoNothing`; `shiftType |
| SCHED-008 | Дунд | Тайлан одоогийн ээлжийн цагаар тооцдог (snapshot үгүй) — ээлжийн цаг засахад өнгөрсөн сарын тайлан өөрчлөгдөнө | `src/server/actions/schedule-report.ts:128-130,195-196`; `src/server/actions/monthly-sched |
| SCHED-009 | Дунд | `/work-schedule/positions` эрхгүй ажилтанд 500 (SEC-002) | `src/app/(app)/(guarded)/work-schedule/positions/page.tsx:7-10` |
