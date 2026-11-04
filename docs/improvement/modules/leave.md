# Модуль: leave — Ээлжийн амралт, давхцлын дүрэм, баярын өдөр

## 1. Зорилго
Ажилтны жилийн ээлжийн амралтын эрхийг Хөдөлмөрийн тухай хуулийн 99-р зүйлээр (суурь 15/20 өдөр + ажилласан жилийн нэмэгдэл + гар нэмэлт) автоматаар тооцоолно. Ажилтан амралт хүсэх → HR (`hr:write`) зөвшөөрөх/татгалзах/цуцлах, мөн HR шууд олгох урсгалыг хэрэгжүүлнэ. Нэгжийн "зэрэг амрах дээд тоо" ба "зөрчилдөх хос" дүрмээр давхцлын анхааруулга өгнө. Байгууллага бүрийн баярын өдрийн жагсаалт ажлын өдрийн тооцоонд хэрэглэгдэнэ. Хажуугаар нь lifecycle чөлөөний (`employee_leaves`) автомат дуусгалтыг (`checkLeaveReturns`) агуулна.

## 2. Үйлдлүүд
- **Ажилтан**: өөрийн эрх/ашигласан/хүлээгдэж буй/үлдэгдэл харах; амралт хүсэх (эхлэх огноо + ажлын өдөр эсвэл дуусах огноо, шалтгаан); хүлээгдэж буй хүсэлтээ цуцлах; хүсэх үедээ давхцлын анхааруулга харах.
- **HR (`hr:write`)**: бүх хүсэлтийг харах, зөвшөөрөх (давхцлын урьдчилсан шалгалттай), татгалзах (шалтгаан заавал), бүрэн/хэсэгчлэн цуцлах; үлдэгдлийн хүснэгтээс амралт шууд олгох (бодлогын дүрмийг давж "Үргэлжлүүлэх" боломжтой); баярын өдөр нэмэх/засах/устгах.
- **`hr:read` / `leave:read:unit`**: амралтын календарь (сарын timeline + жилийн тойм), үлдэгдлийн хүснэгт харах (unit-scope-тэй).
- **`leave:manage` / `leave:manage:unit`**: нэгжийн зэрэг амрах дээд тоо тохируулах, зөрчилдөх хос нэмэх/устгах.

## 3. Бизнесийн дүрмүүд
### Эрхийн тооцоо
- Суурь 15 өдөр, хөгжлийн бэрхшээлтэй/насанд хүрээгүй бол 20 — `src/lib/utils/leave-entitlement.ts:82`.
- Нэмэгдэл хүснэгт (normal/harmful): 6–10 жил 3/5, 11–15 5/7, 16–20 7/9, 21–25 9/12, 26–31 11/15, 32+ 14/18 — `leave-entitlement.ts:62-69`, тооцоо `:76-93`. Нийт = суурь + нэмэгдэл + `leaveExtraDays` (гар нэмэлт).
- Ажилласан жил = `floor(totalServiceMonths / 12)` (`calcServiceDuration` employment_history + appointments-аас) — `src/server/actions/annual-leave.ts:83-101`.
- Тухайн жилд хөдөлмөрийн чадвар алдалтын бичлэг давхцвал суурь 20 болно (`isDisabledOrMinor || disabledInYear`) — `annual-leave.ts:115-121`, `leave-entitlement.ts:103-111`.
- Ашиглалт = тухайн жилд `start_date` нь орсон approved (used) + pending хүсэлтийн `work_days` нийлбэр — `annual-leave.ts:124-144`. Үлдэгдэл = `max(0, эрх − used − pending)` — `annual-leave.ts:279`.
- Одоогийн он Asia/Ulaanbaatar-аар (`currentYearUB`) — `annual-leave.ts:104-108`.

### Ажлын өдрийн тооцоо
- Бямба/ням + байгууллагын `public_holidays` хасагдана — `leave-entitlement.ts:15-18, 26-58`. `addWorkDays` start-ыг 1-р өдөр гэж тоолно (`:25-40`).
- Хүсэлтийн `end_date` нь серверт `addWorkDays(start, workDays, holidays)`-аар canonical байдлаар тооцогдоно (клиентийн endDate-ийг хүлээж авахгүй) — `annual-leave.ts:459-463`.
- HR шууд олголтод `countWorkDays(start, end)` → дахин `addWorkDays`-аар canonical end — `annual-leave.ts:1169-1177`; 0 ажлын өдөр бол алдаа `:1174`.

### Хүсэлтийн дүрмүүд (requestLeave)
- Профайлгүй / `archive` / `on_leave` төлөвтэй ажилтан хүсэх боломжгүй — `annual-leave.ts:413-421`.
- Zod: огноо `YYYY-MM-DD`, ажлын өдөр 1–365, шалтгаан ≤500, өнгөрсөн огноо хориглоно (UTC өдрөөр) — `src/lib/validators/annual-leave.ts:4-11`.
- **10 сарын дүрэм (хатуу)**: тухайн байгууллага дахь хамгийн эртний томилгооноос 10 сар болоогүй бол татгалзана — `annual-leave.ts:431-443`. Томилгоогүй бол шалгалт алгасна.
- **6 сарын зай (хатуу)**: сүүлийн approved амралтын `end_date` + 6 сар > хүссэн эхлэх огноо бол татгалзана — `annual-leave.ts:446-457`.
- **Он дамнахгүй**: canonical end өөр онд орвол татгалзана — `annual-leave.ts:466-468`.
- **Эрхийн хязгаар + өөрийн давхцал**: `pg_advisory_xact_lock(hashtext(profileId))` дотор used+pending+шинэ > эрх бол `OVER_LIMIT`, өөрийн approved/pending амралттай огноо давхцвал `OVERLAP` — `annual-leave.ts:485-534`.

### Батлах (approveLeaveRequest)
- Зөвхөн `pending`; org шалгалт — `annual-leave.ts:584-586`.
- Транзакц + ижил advisory lock, status дахин шалгана, эрхийг lock-ийн дараа дахин тооцож **зөвхөн approved**-ийн нийлбэр + энэ хүсэлт > эрх бол татгалзана — `annual-leave.ts:592-659`.
- 10/6 сарын дүрэм, давхцлын дүрэм (max concurrent/pair) батлах үед серверт дахин шалгагдахгүй.

### HR шууд олголт (grantLeaveDirectly)
- Он дамнахгүй (HR ч давахгүй) — `annual-leave.ts:1129-1131`.
- 10/6 сарын дүрэм — `forceOverride`-гүй бол `isWarning: true` анхааруулга буцаана; `forceOverride=true` бол алгасна — `annual-leave.ts:1134-1165`.
- Эрхийн хязгаар (approved+pending) + давхцал транзакц/lock дотор; шууд `approved` төлөвтэй, `reviewNote: "HR шууд олгосон"` — `annual-leave.ts:1191-1227`.

### Цуцлалт
- Ажилтан: зөвхөн өөрийн `pending`; `WHERE status='pending'` атомик update — `annual-leave.ts:1274-1286`.
- HR: `cancelled`/`rejected`-ээс бусдыг. Эхэлсэн approved (start ≤ өнөөдөр < end) + `cancelDate > start` бол хэсэгчилсэн: `cancelDate ≤ өнөөдөр`, `cancelDate < end`, шинэ end = cancelDate−1, `work_days` дахин тоолж, `early_terminated=true`, `original_end_date` анхныхыг хадгална — `annual-leave.ts:1346-1397`. Бусад бүх тохиолдолд бүрэн цуцлалт — `:1399-1410`.

### Давхцлын дүрэм (leave-rules)
- Нэгжид нэг `leave_overlap_rules` мөр (`org_unit_id` unique), `max_concurrent` NULL = хязгааргүй, ≥1 бүхэл — `src/db/schema/annual-leave.ts:83-90`, `src/lib/validators/leave-rules.ts:4-10`.
- `exceedsMax = approvedCount >= maxConcurrent` (pending тооцохгүй, өөрийгөө хасна, давхардалгүй хүний тоо) — `src/server/actions/leave-rules.ts:69-118, 173`.
- Зөрчилдөх хос: (A,B)/(B,A) нэг мөр болгож эрэмбэлнэ, unique(unit, p1, p2), хоёр профайл нэг байгууллагад байх — `leave-rules.ts:442-471`; адил хүн хориглоно — `validators/leave-rules.ts:18-21`.
- Бүх давхцлын дүрэм **зөвхөн анхааруулга** (UI текст "хориглохгүй" — `OverlapRulesClient.tsx:184`); `requestLeave`/`approveLeaveRequest`/`grantLeaveDirectly` серверт хэрэгжүүлэхгүй.

### Баярын өдөр
- (org, date) unique — `schema/annual-leave.ts:17`. Нэмэх интервал ≤60 хоног, end ≥ start — `validators/public-holidays.ts:6-27`. Оруулалт `onConflictDoNothing` — `public-holidays.ts:155-159`.
- Баяр нэмэх/засах/устгах бүрт тухайн байгууллагын **бүх** approved+pending хүсэлтийн `end_date`-ийг `work_days` тогтмолоор дахин тооцно (он дамнавал алгасна); `early_terminated` хүсэлтийн хувьд end тогтмол, `work_days`-ыг дахин тоолно — `public-holidays.ts:17-87`. Транзакц дотор — `:154-162, 183-205, 229-232, 252-261`.
- Шинэ байгууллага үүсэхэд 2024–2028 оны стандарт баяр идемпотент оруулна — `src/lib/default-holidays.ts:11-19`, `src/lib/mn-holiday-data.ts:6-89`, дуудалт `src/server/actions/organizations.ts:134`.

## 4. Төлөвийн шилжилт (`annual_leave_requests.status`)
| Өмнө | Дараа | Хэн | Нөхцөл | Байршил |
|---|---|---|---|---|
| — | pending | Ажилтан (session) | 10/6 сар, эрх, давхцал, он | `annual-leave.ts:523-532` |
| — | approved | HR `hr:write` | шууд олголт | `annual-leave.ts:1221-1226` |
| pending | approved | HR `hr:write` | lock + эрх | `annual-leave.ts:653-656` |
| pending | rejected | HR `hr:write` | шалтгаан заавал | `annual-leave.ts:721-724` |
| pending | cancelled | Ажилтан (өөрийн) | — | `annual-leave.ts:1278-1282` |
| pending/approved | cancelled | HR `hr:write` | бүрэн цуцлалт | `annual-leave.ts:1401-1408` |
| approved | approved (`early_terminated`) | HR `hr:write` | эхэлсэн, cancelDate | `annual-leave.ts:1380-1391` |

Lifecycle чөлөө (`employee_leaves`): `active → ended` автоматаар (expected_end_date < CURRENT_DATE), профайл `on_leave → active` (өөр идэвхтэй чөлөөгүй бол) — `src/server/actions/leave-auto.ts:88-128`.

## 5. Файлууд
- **Routes**: `leave/page.tsx`, `leave/requests/page.tsx`, `leave/balances/page.tsx`, `leave/calendar/page.tsx`, `leave/holidays/page.tsx`, `leave/rules/page.tsx` (бүгд `src/app/(app)/(guarded)/` доор)
- **Components**: `leave/_components/{LeavePageClient, LeaveEntitlementCard, RequestLeaveDialog, MyLeaveRequestsTable, ConflictWarning}.tsx`; `requests/_components/LeaveRequestsTable.tsx`; `balances/_components/{LeaveBalancesClient, GrantLeaveDialog}.tsx`; `calendar/_components/{LeaveCalendarClient, LeaveTimeline}.tsx`; `holidays/_components/HolidaysClient.tsx`; `rules/_components/OverlapRulesClient.tsx`
- **Actions**: `src/server/actions/{annual-leave, leave-rules, public-holidays, leave-auto}.ts`
- **Validators**: `src/lib/validators/{annual-leave, leave-rules, public-holidays}.ts`
- **Schema**: `src/db/schema/annual-leave.ts`
- **Lib**: `src/lib/utils/leave-entitlement.ts` (+ `.test.ts`), `src/lib/leave-guard.ts`, `src/lib/default-holidays.ts`, `src/lib/mn-holiday-data.ts`
- **Scripts**: `scripts/apply-leave-migration.mjs` (employee_leaves + termination_type), `scripts/create-holidays-table.mjs`, `scripts/backfill-holidays.ts`

## 6. Өгөгдлийн хүснэгтүүд (`src/db/schema/annual-leave.ts`)
| Хүснэгт | Гол багана | FK / cascade | Unique | org_id |
|---|---|---|---|---|
| `public_holidays` | holiday_date, name, created_by | org CASCADE, created_by SET NULL | (organization_id, holiday_date) | ✔ |
| `annual_leave_requests` | employee_id, requested_by, start/end_date, work_days, status(varchar20), reviewed_by/at, review_note, early_terminated, original_end_date | org CASCADE, employee_profiles CASCADE, requested_by→users CASCADE, reviewed_by SET NULL | — (DB түвшний давхцлын хамгаалалт байхгүй, advisory lock-оор) | ✔ |
| `employee_disability_records` | start/end_date (NULL=тодорхойгүй), percentage, document_number, disease_* | org, employee CASCADE | — | ✔ |
| `leave_overlap_rules` | org_unit_id, max_concurrent | org, org_units CASCADE | org_unit_id | ✔ |
| `leave_conflict_pairs` | org_unit_id, profile_id_1/2, note | org, unit, profiles CASCADE | (org_unit_id, profile_id_1, profile_id_2) | ✔ |

`status` нь varchar (pg enum/CHECK байхгүй); утгууд `ANNUAL_LEAVE_STATUSES` — `schema/annual-leave.ts:23-30`. Index тодорхойлогдоогүй (employee_id, status, start_date дээр query их).

## 7. Server action / API
| Action | Зорилго | Эрх | Org шүүлтүүр | Транзакц | Revalidate |
|---|---|---|---|---|---|
| `getMyLeaveEntitlement` | өөрийн эрх | session | өөрийн профайл | — | — |
| `getMyLeaveRequests` | өөрийн хүсэлтүүд | session | өөрийн профайл | — | — |
| `listLeaveRequests` | бүх хүсэлт | `hr:write` | ✔ (super-admin бүх org) | — | — |
| `requestLeave` | хүсэлт | session | профайлын org | ✔ + advisory lock | `/leave` layout |
| `approveLeaveRequest` | батлах | `hr:write` | ✔ | ✔ + lock | `/leave` layout |
| `rejectLeaveRequest` | татгалзах | `hr:write` | ✔ | ✗ | `/leave` layout |
| `getLeaveCalendarData` | календарь | `hr:read` \| `leave:read:unit` | ✔ + unit scope | — | — |
| `getAllLeaveBalances` | үлдэгдэл | `hr:read` \| `leave:read:unit` | ✔ + unit scope, limit 1000 | — | — |
| `grantLeaveDirectly` | шууд олгох | `hr:write` | ✔ | ✔ + lock | `/leave` layout |
| `cancelLeaveRequest` | ажилтан цуцлах | session (өөрийн) | профайл | атомик update | `/leave` layout |
| `cancelLeaveByHr` | HR цуцлах | `hr:write` | ✔ | ✗ | `/leave` layout |
| `getYearlyLeaveStats` | жилийн тойм | `hr:read` | ✔ | — | — |
| `getCalendarOrgUnits` | нэгжийн жагсаалт | `hr:read` \| `leave:read:unit` | ✔ (+scope) | — | — |
| `checkLeaveConflictsAsEmployee` | давхцлын анхааруулга | session | ✗ (unit-аар, org шүүлтгүй) | — | — |
| `checkLeaveConflictsForProfile` | HR анхааруулга | `hr:read` | ✔ профайл | — | — |
| `getOverlapRules`, `getUnitEmployees`, `getOrgUnitsForRules` | дүрэм унших | `leave:manage` \| `:unit` | ✔ + scope | — | — |
| `setMaxConcurrent` | upsert | `leave:manage` \| `:unit` | ✔ + scope | upsert | `/leave/rules` |
| `addConflictPair` / `removeConflictPair` | хос | `leave:manage` \| `:unit` | ✔ + scope | — | `/leave/rules` |
| `getPublicHolidays` | баяр жагсаах | `hr:read` | ✔ (super-admin бүх org) | — | — |
| `addPublicHoliday` / `replacePublicHoliday` | баяр нэмэх/засах | `hr:write` | ✔ (super-admin → `orgId!` = null) | ✔ + recalc | `/leave` layout |
| `deletePublicHoliday(s)` | устгах | `hr:write` | ✔ | ✔ + recalc | `/leave` layout |
| `checkLeaveReturns` | lifecycle auto-return | эрх шалгалтгүй (layout дуудна) | ✔ orgId | ✔ мөр тус бүр | `/hr` |

API route байхгүй.

## 8. Background / lazy check
- `checkLeaveReturns(userId, orgId)` — `(app)/layout.tsx:62`-аас хуудас ачаалах бүрт; процесс дотор `orgDailyCache` (org → өдөр) өдөрт нэг удаа — `leave-auto.ts:22, 59-60`. Өдрийг PG `CURRENT_DATE`-ээр (DB серверийн TZ) — `:56-57`. Алдааг бүрэн залгина — `:169-171`.
- Давхцлын шалгалт клиентээс 600ms debounce — `RequestLeaveDialog.tsx:82-96`, `GrantLeaveDialog.tsx:94-113`.
- `recalcLeaveEndDate` — баяр өөрчлөгдөх бүрт синхрон, 20-оор chunk — `public-holidays.ts:51-86`.

## 9. Мэдэгдэл
| Үйл явдал | Хэнд | Байршил |
|---|---|---|
| Батлагдсан (`leave_approved`) | ажилтан | `annual-leave.ts:680-688` |
| Татгалзсан (`leave_rejected`, шалтгаантай) | ажилтан | `annual-leave.ts:744-752` |
| HR шууд олгосон (`leave_approved`) | ажилтан | `annual-leave.ts:1250-1255` |
| HR цуцалсан/хэсэгчилсэн (`leave_cancelled`) | ажилтан | `annual-leave.ts:1432-1442` |
| Lifecycle auto-return (`leave_auto_return`) | `hr:write`-тэй идэвхтэй хэрэглэгчид (нэгтгэсэн) | `leave-auto.ts:149-166` (`notify` биш, шууд `notifications` insert, await loop) |
| **Шинэ хүсэлт гаргах / ажилтан цуцлах** | **хэнд ч мэдэгдэхгүй** | `annual-leave.ts:550-562`, `:1288-1299` |

Audit log: `leave.requested/approved/rejected/granted/cancelled/cancelled_by_hr/auto_return`.

## 10. Үүрэг бүрийн эрх
Seed: org-admin = `hr:read, hr:write, leave:manage` (`scripts/seed.ts:243-273`), HR роль = `hr:read, hr:write` (`seed.ts:274`). `leave:read:unit`, `leave:manage:unit` нь seed-д ямар ч default роль-д оноогдоогүй (`seed.ts:129-130`) — custom роль-оор.

| Үйлдэл | super-admin | org-admin | HR | Нэгжийн удирдлага (`leave:read:unit`/`leave:manage:unit` custom) | Энгийн ажилтан | Тест өгөгч |
|---|---|---|---|---|---|---|
| Өөрийн эрх харах / хүсэх / цуцлах | ✔ (профайлтай бол) | ✔ | ✔ | ✔ | ✔ | ✗ (`/quiz` руу чиглэнэ) |
| Хүсэлт батлах/татгалзах/цуцлах (`hr:write`) | ✔ | ✔ | ✔ | ✗ | ✗ | ✗ |
| Шууд олгох (`hr:write`) | ✔ | ✔ | ✔ | ✗ (товч харагдана, сервер хориглоно) | ✗ | ✗ |
| Календарь | ✔ | ✔ | ✔ | ✗ **хуудас унана** (асуудал #3) | ✗ | ✗ |
| Үлдэгдэл хяналт | ✔ | ✔ | ✔ | ✗ **хуудас унана** (асуудал #3) | ✗ | ✗ |
| Давхцлын дүрэм (`leave:manage`) | ✔ | ✔ | ✗ | ✔ (`:unit` scope) | ✗ | ✗ |
| Баяр удирдах (`hr:write`) | ✔ (гэхдээ нэмэх/засах алддаг #1) | ✔ | ✔ | ✗ | ✗ | ✗ |

## 11. Хэрэглэгчийн урсгалууд
**A. Амралт хүсэх** — `/leave` → "Амралт хүсэх" (eligibilityError байвал disabled, `LeavePageClient.tsx:22-46`) → огноо + ажлын өдөр (дуусах огноо хоёр чиглэлтэй тооцоо, `RequestLeaveDialog.tsx:57-79`) → давхцлын анхааруулга (`:82-96`) → Zod → `requestLeave` → профайл/төлөв → 10/6 сар → canonical end → он → tx+lock: эрх+давхцал → insert pending → audit → revalidate → toast + refresh. Мэдэгдэл явахгүй.

**B. HR батлах** — `/leave/requests` → "Зөвшөөрөх" → `checkLeaveConflictsForProfile` (`LeaveRequestsTable.tsx:146-150`) → exceedsMax/pair байвал confirm dialog → `approveLeaveRequest` → `hr:write` → org → tx+lock: status, эрх → approved → audit → notify ажилтан.

**C. HR татгалзах** — RejectDialog (шалтгаан заавал) → `rejectLeaveRequest` → update → audit → notify.

**D. HR цуцлах** — HrCancelDialog: pending/ирээдүйн approved = бүрэн; эхэлсэн = cancelDate сонгож preview (`LeaveRequestsTable.tsx:268-280`) → `cancelLeaveByHr` → бүрэн эсвэл хэсэгчилсэн → audit → notify.

**E. HR шууд олгох** — `/leave/balances` → "Олгох" → огноо/өдөр → давхцлын анхааруулга → `grantLeaveDirectly` → (10/6 сар зөрчил бол `isWarning` → "Үргэлжлүүлэх" → `forceOverride: true`) → tx+lock → approved insert → notify.

**F. Баяр засах** — `/leave/holidays?year=` → нэмэх/засах (`replacePublicHoliday` устгаад дахин оруулна)/устгах (ConfirmDialog) → tx: баяр + `recalcLeaveEndDate` → revalidate.

**G. Давхцлын дүрэм** — `/leave/rules?unitId=` → max тоо хадгалах (upsert) / хос нэмэх/устгах.

## 12. Хуудаснууд
| Route | Зорилго / өгөгдөл | Үйлдэл | Харагдах | Орох зам |
|---|---|---|---|---|
| `/leave` | өөрийн эрх карт + хүсэлтүүд | хүсэх, цуцлах | бүх session | sidebar "Ээлжийн амралт" (эрхгүй) `sidebar.tsx:95` |
| `/leave/requests` | бүх хүсэлт + жил бүрийн баяр (preview) | батлах/татгалзах/цуцлах | `hr:write` (`guard`) | sidebar `:96` |
| `/leave/balances` | идэвхтэй ажилтнуудын эрх/үлдэгдэл, нэгж шүүлт | шууд олгох | sidebar: `hr:read`\|`leave:read:unit`; бодитоор `hr:read` шаардана | sidebar `:98` |
| `/leave/calendar` | сарын timeline, жилийн bar chart, давхцлын тэмдэг | сар/нэгж солих, төрөл шүүх | sidebar: `hr:read`\|`leave:read:unit`; бодитоор `hr:read` | sidebar `:97` |
| `/leave/holidays` | жилийн баярын жагсаалт (сараар бүлэглэсэн) | нэмэх/засах/устгах | `hr:write` (try/redirect) | sidebar `:100` |
| `/leave/rules` | нэгж сонгох, max тоо, хос | хадгалах/нэмэх/устгах | `leave:manage`\|`:unit` | sidebar `:99` |

## 13. Бусад модультай хамаарал
- **HR / employee profiles**: `employee_profiles` (workCondition, leaveExtraDays, isDisabledOrMinor, profileStatus), `employment_history`, `employee_appointments` (ажилласан жил, 10 сар, нэгж), `employee_disability_records` (employee-extra, my-profile, hr-dashboard-д хэрэглэгдэнэ).
- **Lifecycle чөлөө** `employee_leaves` (HR модуль) — календарьт "Чөлөө, тусгай амралт" болж харагдана; `on_leave` төлөвтэй ажилтан хүсэх боломжгүй; `leave-guard.ts` restrictedMode (`(app)/layout.tsx:86-87`).
- **Organizations**: шинэ org-д стандарт баяр seed (`organizations.ts:134`).
- **Tasks**: `collectDescendantUnitIds` (`annual-leave.ts:20`). `activeProfileFilter` (`leave-guard.ts:31`) tasks/meetings/review-cycles/service-requests/org-values-д.
- **Work schedule**: `schedule-report.ts`, `monthly-schedule.ts` нь `countWorkDays`/`annual_leave_requests`-ийг ашиглана.
- `src/lib/utils/service-duration.ts`, `src/lib/notify.ts`, `src/lib/audit.ts`, `src/lib/rbac`.

## 14. Хэрэгжилтийн байдал
- **Бүрэн**: эрхийн тооцоо (unit test-тэй, `leave-entitlement.test.ts`), хүсэлт/батлах/татгалзах/цуцлах, хэсэгчилсэн цуцлалт, шууд олголт, баяр CRUD + recalc, давхцлын дүрэм CRUD, календарь, үлдэгдэл, lifecycle auto-return.
- **Дутуу**:
  - Удирдлага (нэгжийн менежер) батлах урсгал байхгүй — бүх шийдвэр `hr:write`-ээр (CLAUDE.md "удирдлага/HR зөвшөөрөх" гэсэн).
  - Шинэ хүсэлтийн мэдэгдэл HR-д очдоггүй (#6).
  - Давхцлын дүрэм зөвхөн анхааруулга, серверт хэрэгжихгүй.
  - Баярын стандарт өгөгдөл 2028 онд дуусна (`mn-holiday-data.ts:69`) — 2029+ жилд баяр хасагдахгүй.
- **Ажиллахгүй**: `leave:read:unit`-тэй (hr:read-гүй) хэрэглэгчид календарь/үлдэгдэл хуудас (#3); super-admin баяр нэмэх/засах (#1).

## 15. Анзаарсан асуудлууд (аудитын урьдчилсан тэмдэглэл)

1. **[Ноцтой] super-admin баяр нэмэх/засах үед `organization_id = null`** — `public-holidays.ts:135-144, 171-180`. `orgId = superAdmin ? null : ...`, дараа нь `effectiveOrgId = orgId!` → `organization_id` NOT NULL зөрчиж insert унана (500), `recalcLeaveEndDate(null)` ч дуудагдана. `:137, :173` дахь шалгалт super-admin-д үргэлж давна. Давтах: super-admin-аар `/leave/holidays` → "Баяр нэмэх".

2. **[Ноцтой] Баяр өөрчлөхөд өнгөрсөн/дууссан амралтын түүх дахин бичигдэнэ** — `public-holidays.ts:27-30` нь огнооноос үл хамааран бүх approved+pending хүсэлтийн `end_date`-ийг (эсвэл early_terminated-ийн `work_days`) өөрчилнө. Аль хэдийн амарсан амралтын дуусах огноо хойшилж/урагшилна, шинэ end нь бусад амралттай давхцах, 6 сарын дүрмийг өөрчлөх эсэхийг шалгахгүй; audit үлдэхгүй. Давтах: өнгөрсөн approved амралтын хугацаанд баяр нэмэх → `end_date` өөрчлөгдөнө.

3. **[Дунд] `leave:read:unit` хэрэглэгчид календарь/үлдэгдэл хуудас FORBIDDEN** — `calendar/page.tsx:11-15` нь `getYearlyLeaveStats` (`hr:read` шаардана, `annual-leave.ts:1458`)-ыг, `balances/page.tsx:8-12` нь `getPublicHolidays` (`hr:read`, `public-holidays.ts:100`)-ыг `Promise.all`+`guard` дотор дуудна → `/forbidden`. Sidebar энэ хэрэглэгчид цэс харуулдаг (`sidebar.tsx:97-98`). Анхаар: `getYearlyLeaveStats` нь unit scope-гүй тул эрхийг шууд сулруулбал байгууллагын нийт статистик задрана.

4. **[Дунд] `rejectLeaveRequest` race** — `annual-leave.ts:721-724` update-д `status='pending'` нөхцөлгүй, транзакц/lock-гүй. Зэрэг батлах/татгалзах үед approved болсон хүсэлтийг rejected болгож дарж бичнэ (ажилтанд хоёр зөрүүтэй мэдэгдэл).

5. **[Дунд] `cancelLeaveByHr` серверт дууссан амралтыг бүрэн цуцлах боломжтой** — `annual-leave.ts:1332-1334, 1399-1410`: `approved` бөгөөд `end_date < өнөөдөр` (бүрэн амарсан) эсвэл эхэлсэн амралтыг `cancelDate`-гүйгээр бүрэн `cancelled` болгоно → ашигласан өдөр эрхэд буцна. UI нуудаг (`LeaveRequestsTable.tsx:265`) ч сервер хориглохгүй. Мөн хэсэгчилсэн update ба бүрэн update транзакцгүй.

6. **[Дунд] Шинэ хүсэлт / ажилтны цуцлалтын мэдэгдэл байхгүй** — `requestLeave` (`annual-leave.ts:550-562`) болон `cancelLeaveRequest` (`:1288-1299`) `notify` дууддаггүй; HR хүсэлтийг зөвхөн `/leave/requests`-ийг гараар нээж мэднэ.

7. **[Дунд] 6 сарын дүрэм UI/сервер зөрүүтэй** — карт `checkEligibility` өнөөдрөөр харьцуулна (`annual-leave.ts:230-240`), сервер хүссэн эхлэх огноогоор (`:446-457`); мөн `usedDays > 0` үед анхааруулгыг нуудаг (`:284-285`). Үр дүн: ирээдүйд боломжтой хүсэлтийн товч disabled болох, эсвэл товч идэвхтэй атлаа сервер татгалзах.

8. **[Дунд] Timeline-ийн hardcoded баяр DB/seed-ээс зөрүүтэй** — `LeaveTimeline.tsx:23-32`: `01-02`, `12-31` (seed-д `12-29`), 2025 Цагаан сар `01-29..31` (seed `02-28..03-03`), 2028 `01-27..29` (seed `02-25..28`). Байгууллагын баяраас үл хамааран буруу өдрүүдийг баяр гэж тэмдэглэнэ (зөвхөн дэлгэц).

9. **[Дунд] Давхцлын дүрэм серверт хэрэгжихгүй, max-тоо approved-ийг л тоолно** — `leave-rules.ts:173`; `approveLeaveRequest`/`grantLeaveDirectly` шалгахгүй. Клиент шалгалт алдаа гарвал анхааруулгагүйгээр шууд батална (`LeaveRequestsTable.tsx:158-160`). Хоёр HR зэрэг баталбал хязгаар давна.

10. **[Бага] `checkLeaveConflictsAsEmployee` / `checkConflictsCore` org шүүлтүүргүй** — `leave-rules.ts:76-91, 124-133` unit-ID-аар л шүүнэ (ажилтны өөрийн unit тул бодит задрал бага). Defense-in-depth дутуу.

11. **[Бага] super-admin үед unit шүүлтүүр ажиллахгүй / бүх org холилдоно** — `getLeaveCalendarData` `unitId && orgId` (`annual-leave.ts:797`), `getAllLeaveBalances` (`:956`); `getCalendarOrgUnits`, `getPublicHolidays`, `listLeaveRequests` бүх org-ийн өгөгдлийг холино; calendar-д `orgHolidays` хоосон (`:841`).

12. **[Бага] `deletePublicHolidays` нөлөөлсөн org-ийг org шүүлтгүй уншина** — `public-holidays.ts:246-250`: өөр org-ийн ID дамжуулбал устгахгүй ч тэр org-ийн бүх амралтын recalc ажиллана.

13. **[Бага] Timezone** — `requestLeaveSchema` өнгөрсөн огноог UTC өдрөөр (`validators/annual-leave.ts:9`; УБ 00:00–08:00 хооронд өчигдрөөр хүсэх боломжтой); `checkEligibility`/`requestLeave`/`cancelLeaveByHr` `today` серверийн local TZ (`annual-leave.ts:213-214, 435-436, 1336-1338`); `LeaveRequestsTable.tsx:35-43` `toISOString()` (UTC); `LeaveTimeline.tsx:47-50` хөтөчийн TZ; хуудаснуудын он/сар серверийн TZ (`calendar/page.tsx:7-9`, `balances/page.tsx:11`, `holidays/page.tsx:19`, `public-holidays.ts:104`); `checkLeaveReturns` PG `CURRENT_DATE` (DB TZ, `leave-auto.ts:56`).

14. **[Бага] Жилийн тоймын нэгжийн шүүлт зөрүүтэй** — `getYearlyLeaveStats` `uid === unitId` яг тэнцүү (`annual-leave.ts:1502`, `:1523`), календарь доод нэгжүүдийг оролцуулна (`:798`). Нэгж сонгоход тойм ба timeline зөрнө.

15. **[Бага] `/leave/rules` дээр scope гадуурх `unitId` raw алдаа** — `rules/page.tsx:20-21` `getOverlapRules`/`getUnitEmployees`-ийг `guard`-гүй дуудна → `AuthError` алдааны хуудас (CLAUDE.md: `/forbidden` руу). Мөн `OverlapRulesClient.tsx:26` `maxValue` state нэгж солигдоход шинэчлэгдэхгүй байж болзошгүй (ижил компонент instance).

16. **[Бага] `/leave/holidays?year=abc`** — `holidays/page.tsx:19` `parseInt` → NaN → `"NaN-01-01"` DB алдаа.

17. **[Бага] UI эрхийн нуулт дутуу** — "Олгох" товч `PermissionGate`-гүй (`LeaveBalancesClient.tsx:150, 218`) — `leave:read:unit` хэрэглэгчид харагдана (сервер хориглоно).

18. **[Бага] Шууд бичигдсэн өнгө** — hex: `LeaveCalendarClient.tsx:55-58, 148-154, 174-177, 195-203`; `text-white`: `LeaveRequestsTable.tsx:226, 395`, `GrantLeaveDialog.tsx:222`, `LeaveCalendarClient.tsx:23`; `bg-green-600` (`LeaveRequestsTable.tsx:226`), `bg-amber-500` (`GrantLeaveDialog.tsx:222`) — semantic token (`--success`/`--warning`) дутуу.

19. **[Бага] Конвенц зөрчил** — огноог `toLocaleDateString("mn-MN")`-оор форматлана, `formatDate` стандарт биш (`MyLeaveRequestsTable.tsx:20-24`, `LeaveRequestsTable.tsx:29-33, 497, 547`, `LeaveEntitlementCard.tsx:35-38`); native `confirm()` (`MyLeaveRequestsTable.tsx:53`) ConfirmDialog биш; хос устгахад баталгаажуулалтгүй (`OverlapRulesClient.tsx:84-94`); `leave-auto.ts:156-165` `notify` биш шууд insert, actor-гүй, await loop.

20. **[Бага] Бусад** — `LeaveEntitlementCard.tsx:48` он хөтчийн `new Date()`; хүсэх диалог зөвхөн одоогийн оны баяр/үлдэгдлийг хэрэглэдэг тул дараа оны хүсэлтийн preview зөрнө (`annual-leave.ts:263`, `RequestLeaveDialog.tsx:34-37`); `approveLeaveRequest` транзакц дотор `calcServiceYears`/`hasActiveDisabilityInYear` `tx` биш `db` ашиглана (`annual-leave.ts:622-625`); `annual_leave_requests`-д index байхгүй; `scripts/create-holidays-table.mjs:3` нууц үгтэй default `DATABASE_URL` (localhost:5432 — production порт) hardcode.

## 16. Уншсан файлууд
- [x] scripts/apply-leave-migration.mjs
- [x] scripts/backfill-holidays.ts
- [x] scripts/create-holidays-table.mjs
- [x] src/app/(app)/(guarded)/leave/_components/ConflictWarning.tsx
- [x] src/app/(app)/(guarded)/leave/_components/LeaveEntitlementCard.tsx
- [x] src/app/(app)/(guarded)/leave/_components/LeavePageClient.tsx
- [x] src/app/(app)/(guarded)/leave/_components/MyLeaveRequestsTable.tsx
- [x] src/app/(app)/(guarded)/leave/_components/RequestLeaveDialog.tsx
- [x] src/app/(app)/(guarded)/leave/balances/_components/GrantLeaveDialog.tsx
- [x] src/app/(app)/(guarded)/leave/balances/_components/LeaveBalancesClient.tsx
- [x] src/app/(app)/(guarded)/leave/balances/page.tsx
- [x] src/app/(app)/(guarded)/leave/calendar/_components/LeaveCalendarClient.tsx
- [x] src/app/(app)/(guarded)/leave/calendar/_components/LeaveTimeline.tsx
- [x] src/app/(app)/(guarded)/leave/calendar/page.tsx
- [x] src/app/(app)/(guarded)/leave/holidays/_components/HolidaysClient.tsx
- [x] src/app/(app)/(guarded)/leave/holidays/page.tsx
- [x] src/app/(app)/(guarded)/leave/page.tsx
- [x] src/app/(app)/(guarded)/leave/requests/_components/LeaveRequestsTable.tsx
- [x] src/app/(app)/(guarded)/leave/requests/page.tsx
- [x] src/app/(app)/(guarded)/leave/rules/_components/OverlapRulesClient.tsx
- [x] src/app/(app)/(guarded)/leave/rules/page.tsx
- [x] src/db/schema/annual-leave.ts
- [x] src/lib/default-holidays.ts
- [x] src/lib/leave-guard.ts
- [x] src/lib/mn-holiday-data.ts
- [x] src/lib/utils/leave-entitlement.test.ts
- [x] src/lib/utils/leave-entitlement.ts
- [x] src/lib/validators/annual-leave.ts
- [x] src/lib/validators/leave-rules.ts
- [x] src/lib/validators/public-holidays.ts
- [x] src/server/actions/annual-leave.ts
- [x] src/server/actions/leave-auto.ts
- [x] src/server/actions/leave-rules.ts
- [x] src/server/actions/public-holidays.ts

Холбогдох гадаад файл (жагсаалтад ороогүй): `src/lib/rbac/index.ts` (guard, requireAnyPermission, getUnitScopeIds), `scripts/seed.ts` (эрхийн хуваарилалт), `src/components/layout/sidebar.tsx:95-100`, `src/app/(app)/layout.tsx`, `src/server/actions/types.ts` (isWarning), `src/server/actions/organizations.ts:134`.
