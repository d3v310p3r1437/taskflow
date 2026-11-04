# Модуль: work-schedule (Цагийн хуваарь / ээлжийн хуваарь)

> ТӨЛӨВ: БҮРЭН — жагсаалтын 22 файл бүтнээр уншигдсан.

## 1. Зорилго
Байгууллага цагийн төрөл (ээлж)-ийг тодорхойлж, албан тушаал / ажилтан тус бүрт default ээлж оноож, ротацийн (is_rotating) ажилтнуудын сарын хуваарийг матрицаар (ажилтан × өдөр) бөглөнө. Хуваарьаас ажилласан цаг, шөнийн цаг (22:00–06:00), ээлжийн тоо, ээлжийн амралтыг тооцсон тайлан гаргана. Ажилтан өөрийн хуваарийг `/my-schedule`-ээс харна.

## 2. Үйлдлүүд
- Цагийн төрөл үүсгэх / засах / идэвхгүй болгох (нэр, эхлэх-дуусах, завсарлага, ротаци эсэх, өнгө, ажлын цаг).
- Албан тушаалд default цагийн төрөл оноох / цэвэрлэх (`/work-schedule/positions`).
- Ажилтанд override (цагийн төрөл ба/эсвэл custom эхлэх/дуусах) — HR хуудаснаас дуудагдана (`hr/[id]/page.tsx:43`, UI энэ жагсаалтад байхгүй).
- Сарын хуваарийн матриц: нүд сонгох (ээлж оноох), цэвэрлэх, 24 цагийн ээлжийн D+4 автомат бөглөлт, нэгж/албан тушаалаар шүүх, PNG/Excel экспорт.
- Тайлан: сарын нэгтгэл (ажилтан бүрийн ээлж/цаг/шөнийн цаг + chart), ажилтан × сар матриц (≤12 сар).
- Миний хуваарь: өөрийн сарын жагсаалт + нэгтгэл.

## 3. Бизнесийн дүрмүүд
| # | Дүрэм | Байршил |
|---|---|---|
| 1 | Шөнийн цаг = ээлж ба 22:00–06:00 цонхны давхцал. 3 салангид цонх [0,360],[1320,1440],[1440,1800]; `end<=start` бол end+=1440 (шөнөөр дамжих). Хугацаа 24 цаг хүртэл давхар тооцохгүй. 2 орон хүртэл бөөрөнхийлнө. | `night-hours.ts:11-35` |
| 2 | `end==start` → 24 цагийн ээлж (08:00–08:00 → 8ц шөнө). Тестээр баталгаажсан (15 тест, цонхны хил 22:00/06:00 орно). | `night-hours.ts:26`, `night-hours.test.ts:13,37,58` |
| 3 | Шөнийн цаг нь **завсарлагыг хасдаггүй**, зөвхөн хуваарьт цагийн цонхны давхцал. workHours харин завсарлага хасна. | `night-hours.ts:23`, `shift-types.ts(validators):8-18` |
| 4 | Ажлын цаг = (end-start (overnight +24ц) − завсарлага)/60, 0-ээс доошгүй, 2 орон. Клиент автоматаар тооцож form-д тавина; `workHours` нь клиентээс тусдаа талбар болж ирдэг (0.1–24). | `validators/shift-types.ts:8-18,26`, `ShiftTypeDialog.tsx:76-83` |
| 5 | Ээлж идэвхтэй: effective shift = employee.shiftTypeId > position.shiftTypeId; цаг = employee.custom > shiftType. `source` талбар: employee/custom/position. | `work-schedule.ts:346-408` |
| 6 | Матрицад зөвхөн `profileStatus='active'`, `users.isActive`, effective ээлж нь `isRotating=true` ажилтан орно (override байвал override-ийн isRotating, үгүй бол position-ийнх). | `monthly-schedule.ts:142-185` |
| 7 | Нүд бичихэд огноо нь хуваарийн сарт хамаарах (`startsWith(YYYY-MM)` + regex), ажилтан/ээлж org-д хамаарах, баталгаажсан амралттай давхцахгүй. Амралт шалгалт + INSERT нэг транзакцад (TOCTOU). | `monthly-schedule.ts:466-531` |
| 8 | Нүд upsert (`onConflictDoUpdate` UNIQUE(schedule,employee,date)). | `monthly-schedule.ts:521-529` |
| 9 | Bulk: амралттай давхцсан нэг ч өдөр байвал бүгд татгалзана; `onConflictDoNothing` (дарж бичихгүй). | `monthly-schedule.ts:632-649` |
| 10 | 24 цагийн ээлж (workHours===24) сонгоход тухайн сард анхны 24ц бол (хөрш нүд хоосон, амралтгүй) D+4, D+8… автомат бөглөнө (клиентийн логик; сарын хилээр дуусна). | `MonthlyScheduleClient.tsx:25-37,123-215` |
| 11 | Тайлан: ээлж тооцох нөхцөл `!isDayOff && shiftTypeId && start && end`. Нийт цаг = Σ shiftType.workHours (snapshot биш, одоогийн утга). | `schedule-report.ts:191-211,376-385` |
| 12 | Ээлжийн амралт (ЭА) = зөвшөөрөгдсөн `annualLeaveRequests`-ийг сарын хилээр clamp хийж, `countWorkDays` (Да–Ба, баярыг хасна)-аар тоолно. | `schedule-report.ts:486-502,710-718`, `leave-entitlement.ts:43-58` |
| 13 | Matrix тайлан хамгийн ихдээ 12 сар; эхлэх>дуусах бол алдаа. | `schedule-report.ts:258,284-293` |
| 14 | Ээлжгүй зөвхөн амралттай ажилтныг ч тайланд оруулна (leave-only), нэгжийг `employeeAppointments.isCurrent` (undsen давуу)-аар шүүнэ. | `schedule-report.ts:417-478` |
| 15 | Албан тушаалд ээлж оноох: `position_shift_types` UNIQUE(position_id) → `onConflictDoUpdate`; position/shiftType org шалгана. | `work-schedule.ts:198-228`, `shift-types.ts(schema):41` |
| 16 | Excel: томьёоны injection-оос хамгаалж `=+-@` эхлэлтэй нүдэнд `'` угтвар. | `MonthlyScheduleClient.tsx:310-312` |
| 17 | Сарын хуваарийн толгой org-wide (`org_unit_id=NULL`) үргэлж; нэгжийн шүүлт зөвхөн ажилтны жагсаалт шүүнэ. | `monthly-schedule.ts:318-327` |

## 4. Төлөвийн шилжилт
Албан ёсны төлөвийн машин байхгүй. Зөвхөн `shift_types.is_active` (toggle, `work-schedule.ts:142-167`): идэвхтэй ↔ хаасан, `schedule:manage`. Хуваарьт "ноорог/батлагдсан/түгжигдсэн" төлөв **байхгүй** (хуучин сарыг ч засах боломжтой).

## 5. Файлууд
- **Routes:** `work-schedule/page.tsx`, `work-schedule/positions/page.tsx`, `work-schedule/monthly/page.tsx`, `work-schedule/report/page.tsx`, `my-schedule/page.tsx`
- **Components:** `ShiftTypesClient`, `ShiftTypeDialog`, `PositionShiftClient`, `MonthlyScheduleClient`, `ScheduleMatrix`, `CellPopover`, `ScheduleReportTabs`, `ScheduleReportClient`, `ScheduleMatrixReport`, `MyScheduleClient`
- **Actions:** `server/actions/work-schedule.ts`, `monthly-schedule.ts`, `schedule-report.ts`
- **Validators:** `lib/validators/shift-types.ts`
- **Schema:** `db/schema/shift-types.ts`
- **Lib:** `lib/utils/night-hours.ts` (+ `.test.ts`)
- **Холбогдох гадаад:** `lib/utils/leave-entitlement.ts` (countWorkDays), `components/layout/sidebar.tsx:101,187-190`, `scripts/seed.ts:133,260`, `scripts/backfill-permissions.ts:68,97`, `hr/[id]/page.tsx:43`, `lib/rbac`, `lib/audit`

## 6. Өгөгдлийн хүснэгтүүд
| Хүснэгт | Гол баганууд | FK / Unique | org_id |
|---|---|---|---|
| shift_types | name, start_time, end_time (time), break_minutes, is_rotating, work_hours (double), color varchar(7), is_active | org CASCADE | тийм |
| position_shift_types | position_id, shift_type_id | UNIQUE(position_id); position/shift CASCADE | тийм |
| employee_shift_settings | employee_id, shift_type_id?, custom_start/end_time | UNIQUE(employee_id); shift SET NULL | тийм |
| monthly_schedules | year, month, org_unit_id?, created_by | UNIQUE(org,year,month,org_unit_id) — NULL үед PG давхардал зөвшөөрнө | тийм |
| schedule_entries | schedule_id, employee_id, work_date (date), shift_type_id?, is_day_off, note | UNIQUE(schedule,employee,date); schedule CASCADE; shift SET NULL | тийм |
`work_hours` нь double (float) — цаг, мөнгө биш. Хуваарьт ээлжийн snapshot (цаг/эхлэл) хадгалагдахгүй.

## 7. Server action
| Action | Эрх | Org шүүлт | Тэмдэглэл |
|---|---|---|---|
| listShiftTypes | schedule:manage | тийм | `work-schedule.ts:66` |
| listActiveShiftTypes | hr:read/hr:read:unit/hr:write/schedule:manage | тийм | `:77` |
| createShiftType / updateShiftType / toggleShiftType | schedule:manage | тийм (update-д WHERE-д) | Zod, audit, revalidate `/work-schedule`; транзакцгүй |
| listPositionShiftAssignments / assignShiftToPosition | schedule:manage | тийм | `:171,198` |
| setEmployeeShiftSetting / getEmployeeShiftSetting / getEmployeeEffectiveShift | hr:write эсвэл schedule:manage | тийм | `:249,320,349` |
| getScheduleOrgUnits, getRotatingPositions | schedule:manage | тийм | `monthly-schedule.ts:200,246` |
| getOrCreateScheduleMatrix | schedule:manage | тийм | GET үед header INSERT хийнэ (`:321`) |
| setScheduleEntry / clearScheduleEntry | schedule:manage | schedule+employee тийм; clear-д employee шалгахгүй | `:448,537` |
| bulkSetEntries | schedule:manage | schedule+employee тийм; shiftType шалгахгүй | `:566`, tx `:636` |
| getScheduleSummary / getScheduleMatrixReport | schedule:manage | тийм | `schedule-report.ts:101,273` |
| getMyMonthlySchedule | зөвхөн session | тийм (өөрийн profile) | `:536` |
Дээрх нь `revalidatePath`-г зөвхөн shift-type/position/employee action-д дууддаг; сарын хуваарийн action-д дуудахгүй (клиент өөрөө state удирддаг).

## 8. Background / lazy
Байхгүй. Сарын хуваарийн header нь `getOrCreateScheduleMatrix` дуудагдахад lazy үүснэ (`monthly-schedule.ts:96-139`).

## 9. Мэдэгдэл
`notify` дуудлага **байхгүй**. Ажилтанд хуваарь оноогдох/өөрчлөгдөхөд мэдэгдэхгүй. Зөвхөн `writeAuditLog` (shift-type, position, employee setting, bulk) — `setScheduleEntry`/`clearScheduleEntry` аудитгүй.

## 10. Үүрэг × эрх
| Үйлдэл | super-admin | org-admin | HR (hr:write) | Нэгжийн удирдлага | Энгийн ажилтан |
|---|---|---|---|---|---|
| Цагийн төрөл CRUD, position тохиргоо, сарын хуваарь, тайлан | тийм | тийм (`seed.ts:260`) | үгүй (schedule:manage нэмэх хэрэгтэй) | үгүй (`default-roles.ts`-д байхгүй) | үгүй |
| Ажилтны override | тийм | тийм | тийм | үгүй | үгүй |
| listActiveShiftTypes | тийм | тийм | тийм (hr:read) | hr:read:unit бол тийм | үгүй |
| Миний хуваарь | тийм | тийм | тийм | тийм | тийм (ротаци бол өгөгдөлтэй) |
`schedule:manage:unit` гэх нэгж-хязгаарт эрх **байхгүй**: нэгжийн дарга зөвхөн өөрийн нэгжийн хуваарийг хийх боломжгүй.

## 11. Хэрэглэгчийн урсгал
1. Админ `/work-schedule` → "Нэмэх" → ShiftTypeDialog: цаг оруулахад workHours автомат → Zod (`createShiftTypeSchema`) → `createShiftType` (schedule:manage) → INSERT + audit → `router.refresh()`.
2. `/work-schedule/positions` → select-ээр сонгоход шууд `assignShiftToPosition` (upsert/delete) → toast.
3. `/work-schedule/monthly` → сар/нэгж сонгох → `getOrCreateScheduleMatrix` → матриц. Нүд дээр дарж ээлж сонгох → optimistic update → `setScheduleEntry` → алдаа бол matrix дахин ачаална. 24ц бол `bulkSetEntries` (D+4…).
4. `/work-schedule/report` → сар/нэгж → `getScheduleSummary`; "Ажилтан × сар" таб → `getScheduleMatrixReport`.
5. Ажилтан `/my-schedule` → `getMyMonthlySchedule`.

## 12. Хуудаснууд
| Route | Зорилго | Орох зам / эрх |
|---|---|---|
| /work-schedule | Цагийн төрлүүдийн жагсаалт, CRUD | sidebar:187, schedule:manage (`guard`) |
| /work-schedule/positions | Албан тушаал ↔ default ээлж | sidebar:188 |
| /work-schedule/monthly | Сарын хуваарийн матриц + экспорт | sidebar:189 |
| /work-schedule/report | Нэгтгэл тайлан (2 таб) | sidebar:190 |
| /my-schedule | Миний хуваарь | sidebar:101 (эрхгүй, бүгдэд) |

## 13. Бусад модультай хамаарал
- **Ээлжийн амралт (annualLeaveRequests, publicHolidays):** матрицад ногоон "АМ" блок, нүд бичихийг хориглоно, тайланд ЭА өдөр.
- **HR (employeeProfiles, employeeAppointments, userOrgUnits):** ажилтны жагсаалт, нэгж, албан тушаал; HR хуудас override-ийг дуудна.
- **Audit log, sidebar/permissions.**

## 14. Хэрэгжилтийн байдал
- Цагийн төрөл, position/employee тохиргоо, матриц, тайлан, миний хуваарь: **ажиллана**.
- **Дутуу:** "Амралт (хуваарийн)" нүдийг UI-аас оноох боломжгүй (доорх №1). Нэгжээр шүүлт тайланд буруу (№2). Хуваарийн батлах/түгжих урсгал, мэдэгдэл, 11 цагийн амралт/илүү цагийн хяналт байхгүй. custom start/end цаг хуваарийн тооцоонд ашиглагддаггүй (№6).
- Unit test зөвхөн `calcNightHours`-д (15 тест); бусад тооцоонд (workHours, leave, тайлан) тест байхгүй.

## 15. Анзаарсан асуудлууд
| # | Ач | Байршил | Тайлбар / давтах зам |
|---|---|---|---|
| 1 | Дунд | `CellPopover.tsx:82-100` | Popover зөвхөн ээлжийн төрлүүдийг жагсаана; `onSelect(...,true)` (isDayOff) хаанаас ч дуудагддаггүй. Тиймээс "АМ-Амралт (хуваарь)" legend, `dayOffCount`, Excel "АМ" мөр нь UI-аас үүсэхгүй (dead path). Хэрэглэгч амралтыг зөвхөн "Амралт" нэртэй ээлж үүсгэж орлуулна. |
| 2 | Ноцтой | `schedule-report.ts:141,325` vs `monthly-schedule.ts:321` | Матриц үргэлж `org_unit_id=NULL` header-т бичдэг тул тайланд "нэгж" сонговол `monthlySchedules.orgUnitId = X` шүүлт **үргэлж хоосон** үр дүн (leave-only ажилтнаас бусад). Давтах: /work-schedule/report → нэгж сонгох → "Өгөгдөл байхгүй". |
| 3 | Дунд | `schedule-report.ts:466` vs `:335` | Нэгжийн шүүлт хоёр өөр эх сурвалжтай (leave-only: `employeeAppointments`; бусад: header) — тайлан зөрнө. |
| 4 | Дунд | `monthly-schedule.ts:120-138` | NULL orgUnitId дээр UNIQUE ажилладаггүй (PG NULL≠NULL) → хоёр хүн зэрэг "Сарын хуваарь" нээхэд 2 header үүсч, `onConflictDoNothing` юу ч хийхгүй. Дараа нь `limit(1)` нэгийг нь л авах тул нөгөө header-ийн бичлэгүүд харагдахгүй, харин тайлан (`getScheduleSummary` all-schedules) давхарыг `seenDay`-ээр л нуух. Засвар: `NULLS NOT DISTINCT` / partial unique index. |
| 5 | Дунд | `monthly-schedule.ts:321`, `getOrCreateScheduleMatrix` | GET төрлийн ачаалалт бичлэг үүсгэнэ (өмнөх/ирээдүйн ямар ч сар, year/month Zod-гүй; `year=99999` эсвэл `month=13` → `new Date(...)` буруу `daysInMonth`, мөр тусдаа header). |
| 6 | Дунд | `work-schedule.ts:399-400` vs `monthly-schedule.ts:339-341`, `schedule-report.ts:128-130` | `employee_shift_settings.custom_start/end_time` зөвхөн `getEmployeeEffectiveShift`-д; матриц, тайлан, миний хуваарь, шөнийн цаг бүгд shiftType-ийн цагаар тооцно → custom цагтай ажилтны цаг/шөнийн цаг буруу. |
| 7 | Дунд | `monthly-schedule.ts:566-651` | `bulkSetEntries` `shiftTypeId` org-д хамаарахыг шалгадаггүй (setScheduleEntry шалгана :478). Өөр org-ийн UUID FK зөвшөөрч, тайланд өөр org-ийн ээлжийн цаг орно (cross-tenant data leak). Мөн isDayOff=false+shiftTypeId=null зэрэг зөрчилтэй хосыг шалгахгүй; entries-д хэмжээний хязгаар, Zod байхгүй. |
| 8 | Дунд | `monthly-schedule.ts:566-651` | `onConflictDoNothing` — "upsert" гэж тайлбарласан ч байгаа нүдийг шинэчлэхгүй. Бусад утгаар дуудвал чимээгүй алгасна. |
| 9 | Бага | `monthly-schedule.ts:537-562` | `clearScheduleEntry` ажилтны org-ийг шалгахгүй (schedule org-ийг шалгасан тул аюул бага), аудитгүй; `setScheduleEntry` ч аудитгүй (bulk-д audit байна). |
| 10 | Дунд | `schedule-report.ts:128-130,195-196`, `ShiftTypeDialog.tsx:47-83` | workHours/startTime тайланд **одоогийн** ээлжийн утгаар → ээлжийн цагийг засвал өнгөрсөн сарын тайлан өөрчлөгдөнө (snapshot байхгүй). Мөн edit нээхэд `useEffect` workHours-ийг дахин тооцдог тул хадгалсан гараар тохируулсан утга чимээгүй алдагдана (`:76-83`, reset-ийн дараа). |
| 11 | Дунд | `ScheduleReportClient.tsx:119`, `night-hours.ts:23` | "Өдрийн цаг" = totalHours − nightHours; шөнийн цаг завсарлага хасахгүй тул 22:00–06:00 (завсарлага 60мин) → 7 − 8 = **−1** өдрийн цаг (хасах баар). |
| 12 | Дунд (UTC+8) | `night-hours.ts:23-35`, `monthly-schedule.ts:415`, `schedule-report.ts:196` | Цаг нь wall-clock `time` (TZ-гүй) тул UTC+8 шилжилт тооцоололд нөлөөлөхгүй (зөв). Гэхдээ шөнөөр дамжих ээлж (22:00–06:00) **бүтнээрээ эхлэх өдрийн сард** тооцогдоно: сарын сүүлийн өдрийн ээлжийн 6 цаг маргааш сард хамаарах ёстой ч энэ сард орно; мөн дараа өдрийн 00:00–06:00 хэсэг хөрш нүдтэй давхцахыг шалгадаггүй. Сервер TZ-д `new Date(year,month,0)` (local) хэрэглэсэн нь мөн UTC+8-ын сервер дээр тогтвортой, UTC серверт ч зөв (day count). |
| 13 | Дунд | `schedule-report.ts:497`, `leave-entitlement.ts:43-58` | Ээлжийн амралтыг Да–Ба + баяр гэж тоолно; ротацийн ажилтан бямба/ням ажилладаг тул амралтаар алдагдсан бодит ээлжийг тусгахгүй. |
| 14 | Дунд | `monthly-schedule.ts:25-83`, `schedule-report.ts:61-71` | Ээлж хоорондын хугацаа (11ц амралт), 24ц ээлжийн дараах амралт, сарын норм цаг хэтрэх, нэг ажилтан нэг өдөр хоёр header-д орох (давхардал) шалгалт байхгүй; тайланд `seenDay` зөвхөн нуух. |
| 15 | Бага | `monthly-schedule.ts:25` ScheduleMatrixData, `schedule-report.ts:253` | Хоёр өөр `ScheduleMatrixData` төрөл нэг нэртэй (хоёр модульд) — төөрөгдүүлнэ. |
| 16 | Бага | `ScheduleMatrix.tsx:103,260`, `CellPopover.tsx:94`, `ScheduleMatrixReport.tsx:188`, `ScheduleReportClient.tsx:333-334`, `ShiftTypesClient.tsx:27` | Шууд бичигдсэн өнгө: `#6b7280` fallback, chart `#6366f1`/`#f59e0b`, inline style `background`. Ээлжийн өнгө хэрэглэгчийн өгөгдөл тул inline зөв, харин fallback/chart өнгө token байх ёстой. `CellBadge` текст `text-white` — цайвар өнгөнд контраст муу. |
| 17 | Бага | `ScheduleMatrix.tsx:93-116` | Ээлжийн богино нэр `slice(0,3)` — "Өдөр"/"Өглөө" хоёр ижил "Өдө"/"Өгл"... зөрчилдөж болно; legend "АМ" нь амралт ба зөвшөөрсөн амралт хоёрын хувьд ижил товчлол (өнгөөр л ялгагдана). |
| 18 | Бага | `work-schedule/page.tsx:3`, `positions/page.tsx:7-10` | Ашиглаагүй import (`listActiveShiftTypes`); positions хуудас `listActiveShiftTypes()`-ийг `guard`-гүй дуудна — эрхгүй хэрэглэгчид exception (хэдийгээр өмнөх guard redirect хийх ёстой). |
| 19 | Бага | `CellPopover.tsx:61-69` | `div role=button` дотор `<button>`, зөвхөн Enter дэмжинэ (Space, Escape, sr-only listbox, aria-expanded байхгүй) — keyboard/a11y сул. |
| 20 | Бага | `ShiftTypeDialog.tsx`, `ShiftTypesClient.tsx:221-224` | `updateShiftType` нь олдсонгүй (id буруу) үед ч `ok:true` буцаана (`work-schedule.ts:123-139`); "Цагийн төрөл хаах" нь одоо хуваарьт ашиглагдаж буй ээлжийг шалгадаггүй. `breakMinutes` ≥ ээлжийн урт ч workHours=0 болж 0.1 min-тэй зөрчилдөнө. |
| 21 | Бага | `ShiftTypeDialog.tsx:206` | Хоёр өөр "Ротаци" ярианд "Ротацийн ээлж", "Ээлжийн эсэх" нэр андуурч болзошгүй; UI-д англи `is_rotating`, `rotating` нэр (ScheduleMatrix.tsx:177, MyScheduleClient.tsx:114) харагдана — монгол бус текст. |
| 22 | Бага | `monthly-schedule.ts:142-195`, `getRotatingPositions` | `selectDistinct` + хэд хэдэн `userOrgUnits.isPrimary` мөр байвал ижил ажилтан нэгээс олон (position/unit тус бүрээр) орж болно; `getMyMonthlySchedule`-д `orderBy(createdAt).limit(1)` нь тогтворгүй сонголт. |

## 16. Уншсан файлууд
- [x] src/app/(app)/(guarded)/my-schedule/_components/MyScheduleClient.tsx
- [x] src/app/(app)/(guarded)/my-schedule/page.tsx
- [x] src/app/(app)/(guarded)/work-schedule/_components/PositionShiftClient.tsx
- [x] src/app/(app)/(guarded)/work-schedule/_components/ShiftTypeDialog.tsx
- [x] src/app/(app)/(guarded)/work-schedule/_components/ShiftTypesClient.tsx
- [x] src/app/(app)/(guarded)/work-schedule/monthly/_components/CellPopover.tsx
- [x] src/app/(app)/(guarded)/work-schedule/monthly/_components/MonthlyScheduleClient.tsx
- [x] src/app/(app)/(guarded)/work-schedule/monthly/_components/ScheduleMatrix.tsx
- [x] src/app/(app)/(guarded)/work-schedule/monthly/page.tsx
- [x] src/app/(app)/(guarded)/work-schedule/page.tsx
- [x] src/app/(app)/(guarded)/work-schedule/positions/page.tsx
- [x] src/app/(app)/(guarded)/work-schedule/report/_components/ScheduleMatrixReport.tsx
- [x] src/app/(app)/(guarded)/work-schedule/report/_components/ScheduleReportClient.tsx
- [x] src/app/(app)/(guarded)/work-schedule/report/_components/ScheduleReportTabs.tsx
- [x] src/app/(app)/(guarded)/work-schedule/report/page.tsx
- [x] src/db/schema/shift-types.ts
- [x] src/lib/utils/night-hours.test.ts
- [x] src/lib/utils/night-hours.ts
- [x] src/lib/validators/shift-types.ts
- [x] src/server/actions/monthly-schedule.ts
- [x] src/server/actions/schedule-report.ts
- [x] src/server/actions/work-schedule.ts
