# Модуль: meetings (Хурлын үүрэг)

> Эх сурвалж: `docs/improvement/modules/_files/meetings.txt` (29 файл). Код өөрчлөөгүй, зөвхөн уншсан.
> Мөрийн дугаар бүр уншсан үеийн төлөвөөр.

## 1. Зорилго
Удирдлагын хурал бүртгэж (огноо, дугаар, тэмдэглэл), хурлаас гарсан үүргийг албан тушаалаар эсвэл хүнээр хуваарилж, хариуцагч бүр биелэлтээ бичиж/илгээж, эрх бүхий хүн 0–100 оноогоор үнэлэх модуль. Хурлын нэгдсэн тайлан (dashboard) нь төлөв, онооны тархалт, сарын явц, хариуцагчийн жагсаалтыг харуулна. Үнэлгээний оноо KPI модулийн `meeting_score` метрикт ордог (`src/lib/kpi/metrics.ts:64-77`).

## 2. Үйлдлүүд
- Хурал үүсгэх / засах (гарчиг, огноо, дугаар, тэмдэглэл) / устгах (hard delete) — `meeting:manage`.
- Хуралд үүрэг нэмэх (агуулга, хугацаа, хариуцагчид: албан тушаал ба/эсвэл хэрэглэгч), үүрэг засах, устгах — `meeting:manage`.
- Байгаа үүрэгт нэмэлт хариуцагч нэмэх — `meeting:manage`.
- Хариуцагч: биелэлт бичих/засах, мэргэжилтэнд (өөрийн нэгжийн хүн) даатгах, илгээх ("Зөвшөөрөх" товч).
- Даатгагдсан мэргэжилтэн: биелэлт бичих (илгээх эрхгүй).
- Үнэлэгч: илгээсэн/үнэлэгдсэн биелэлтэд 0–100 оноо + тайлбар өгөх, дахин үнэлэх — `meeting:evaluate`.
- Үнэлгээний дараа хариуцагч/мэргэжилтэн 1 удаа засах эрхтэй (засвал үнэлгээ хүчингүй болж `submitted` руу буцна).
- Хурлын тайлан (dashboard) — `meeting:manage` эсвэл `meeting:evaluate`; огноо/нэгжээр шүүх.

## 3. Бизнесийн дүрмүүд
| # | Дүрэм | Байршил |
|---|---|---|
| R1 | "Менежер" = `*` эсвэл `meeting:manage` (`meeting:evaluate` тооцогдохгүй) | `src/server/actions/meetings.ts:120-122` |
| R2 | Албан тушаал → хүн snapshot: `userOrgUnits` JOIN `orgUnits` (org шүүлтүүр), `users.isActive=true`, profile байхгүй эсвэл `active` | `meetings.ts:282-303`, `806-826` |
| R3 | Хүнээр сонгосон хариуцагч: тухайн org, идэвхтэй, `activeProfileFilter` (чөлөөнд байгаа хасагдана) | `meetings.ts:326-339`, `849-862`; `src/lib/leave-guard.ts:31-34` |
| R4 | Хасагдсан (чөлөөтэй/идэвхгүй) хүний тоо warning-ээр буцна ("N ажилтан чөлөөтэй байсан тул хасагдсан") | `meetings.ts:304-309`, `341`, `408-411`; `904-907` |
| R5 | Давхардал сэргийлэх: `Map<userId>` (эхэлж орсон эх үүсвэр—position—давамгайлна) + `onConflictDoNothing` + DB UNIQUE(assignment_id, assignee_user_id) | `meetings.ts:274`, `319-321`, `343-345`, `379`, `889`; `src/db/schema/meetings.ts:93` |
| R6 | Хариуцагч 0 бол алдаа | `meetings.ts:350-352`, `873-875` |
| R7 | Үүрэг + target-ууд нэг `db.transaction` дотор | `meetings.ts:355-382` |
| R8 | Хурал/үүрэг засах, устгахдаа `organizationId` шалгана | `meetings.ts:187-192`, `433-440`, `673-678`, `724-729`, `785-790` |
| R9 | Хурал устгах = hard delete, cascade-аар assignment, target (биелэлт, оноо) устана | `meetings.ts:690-691`, `736-737`; schema `meetings.ts:49-50`, `68-69` |
| R10 | Биелэлт бичих: зөвхөн assignee эсвэл delegate; `assigned` үед зөвхөн текст; `evaluated && editAllowed` үед текст + `status=submitted`, score/evalNote/evaluatedBy/evaluatedAt=null, `editAllowed=false`; бусад төлөвт хориглоно | `meetings.ts:1038-1040`, `1050-1112` |
| R11 | Даатгах: зөвхөн assignee, зөвхөн `assigned` төлөвт, өөртөө биш, мэргэжилтэн тухайн org-д идэвхтэй, даатгагчтай ижил org unit-д | `meetings.ts:1146-1179` |
| R12 | Илгээх: зөвхөн assignee, зөвхөн `assigned`, биелэлтийн текст хоосон биш; `submittedAt=now` | `meetings.ts:1230-1243` |
| R13 | Үнэлэх: `meeting:evaluate`; төлөв `submitted` эсвэл `evaluated` (дахин үнэлэх); оноо бүхэл 0–100; үнэлгээ бүр `editAllowed=true` (1 засах слот дахин нээгдэнэ) | `meetings.ts:1270`, `1292-1309`; `src/lib/validators/meetings.ts:50` |
| R14 | Нэгдсэн оноо (assignment): бүх target-ийн дундаж, үнэлэгдээгүй = 0, `Math.round`; хоосон → null | `src/lib/utils/meeting-utils.ts:4-8`; ашиглалт `meetings/[id]/page.tsx:150` |
| R15 | Хурлын жагсаалтын дундаж оноо: SQL `SUM(COALESCE(score,0))/COUNT(DISTINCT target)` ROUND (үнэлэгдээгүй = 0) | `meetings.ts:488-494`, `540-546` |
| R16 | Dashboard дундаж: үнэлэгдээгүй = 0; хугацаа хэтэрсэн = `dueDate < today(UTC)` ба `status != evaluated`; төлөв задаргаа 3 төлөв (`approved` хасагдана); онооны 5 бүс 0–19…80–100; Top 10 = дундаж оноогоор буурах | `meetings.ts:1408`, `1479-1486`, `1491-1495`, `1517-1529`, `1532-1558` |
| R17 | Dashboard нэгжийн шүүлтүүр: зөвхөн primary `userOrgUnits`; unitId өөр org-ийнх бол хоосон үр дүн | `meetings.ts:1418-1438` |
| R18 | Dashboard анхдагч хугацаа = энэ сар (серверийн локал цаг) | `meetings/dashboard/page.tsx:19-34` |
| R19 | UI: хугацаа 2 хоногийн дотор → шар, өнгөрсөн → улаан "хугацаа хэтэрсэн" | `meetings/[id]/page.tsx:22-29`, `168-182` |
| R20 | Онооны өнгө: жагсаалт/дэлгэрэнгүй/TargetRow ≥90 ногоон, ≥70 шар; dashboard карт ≥80/≥60; Top-ын зэрэг A≥90,B≥80,C≥70,D≥60,F (hardcode) | `meetings/page.tsx:8-16`; `MeetingMetricCards.tsx:8-13`; `TopPerformersTable.tsx:9-16` |
| R21 | Validation: гарчиг 1–255, огноо заавал (формат шалгахгүй), дугаар ≤100, recipient uuid, ≥1 recipient, биелэлт ≥1 тэмдэгт | `src/lib/validators/meetings.ts:4-52` |

## 4. Төлөвийн шилжилт (`meeting_assignment_targets.status`)
| Аас → Руу | Хэн | Нөхцөл | Байршил |
|---|---|---|---|
| (шинэ) → `assigned` | `meeting:manage` | addAssignment / addTargets | `meetings.ts:376`, `886` |
| `assigned` → `assigned` (текст) | assignee / delegate | — | `meetings.ts:1050-1055` |
| `assigned` → `submitted` | зөвхөн assignee | текст хоосон биш | `meetings.ts:1230-1243` |
| `submitted` → `evaluated` | `meeting:evaluate` | оноо 0–100 | `meetings.ts:1292-1309` |
| `evaluated` → `evaluated` (дахин үнэлэх) | `meeting:evaluate` | — (editAllowed дахин true) | `meetings.ts:1296-1309` |
| `evaluated` → `submitted` | assignee / delegate | `editAllowed=true`; оноо цэвэрлэгдэнэ | `meetings.ts:1068-1084` |
| `approved` | — | Хэрэглэгддэггүй (schema-д л байгаа) | schema `meetings.ts:9-21`, `78` |

## 5. Файлууд
- **routes**: `meetings/page.tsx`, `meetings/new/page.tsx`, `meetings/[id]/page.tsx`, `meetings/dashboard/page.tsx`, `meetings/dashboard/loading.tsx` (бүгд `src/app/(app)/(guarded)/` дор)
- **components**: `meetings/new/_components/NewMeetingForm.tsx`; `meetings/[id]/_components/{AddAssignmentDialog, AddTargetsDialog, DelegateDialog, DeleteAssignmentButton, DeleteMeetingButton, EditAssignmentDialog, EditMeetingDialog, EvaluateDialog, FulfillmentDialog, TargetRow}.tsx`; `meetings/dashboard/_components/{MeetingDashFilters, MeetingMetricCards, MonthlyTrendChart, ScoreDistChart, StatusPieChart, TopPerformersTable}.tsx`
- **actions**: `src/server/actions/meetings.ts`; `src/server/actions/assignments.ts` (**анхаар:** энэ нь хурлын биш, `user_org_units` — хэрэглэгчийн нэгж/албан тушаалын хуваарилалт; users модульд хамаарна)
- **validators**: `src/lib/validators/meetings.ts`; `src/lib/validators/assignments.ts` (user_org_units-д)
- **schema**: `src/db/schema/meetings.ts`
- **lib**: `src/lib/utils/meeting-utils.ts`, `src/lib/utils/meeting-utils.test.ts`

Холбогдох гадаад файл (жагсаалтад ороогүй, лавлахаар уншсан): `src/lib/rbac/index.ts`, `src/lib/notify.ts`, `src/lib/leave-guard.ts`, `src/lib/default-roles.ts`, `scripts/seed.ts`, `scripts/backfill-permissions.ts`, `src/components/layout/sidebar.tsx`, `src/lib/kpi/metrics.ts`.

## 6. Өгөгдлийн хүснэгтүүд (`src/db/schema/meetings.ts`)
| Хүснэгт | Гол багана | FK / cascade | Unique | org_id |
|---|---|---|---|---|
| `meetings` (30-42) | title varchar(255), meeting_date date, meeting_no varchar(100), note text, created_by | organization_id→organizations CASCADE; created_by→users RESTRICT | — | Тийм |
| `meeting_assignments` (45-57) | meeting_id, content text, due_date date, created_by | meeting_id→meetings CASCADE; org CASCADE; created_by RESTRICT | — | Тийм |
| `meeting_assignment_targets` (62-95) | assignee_user_id, source_type varchar(20), source_position_id, status varchar(20) default `assigned`, fulfillment_text, submitted_at, approved_at, score integer, eval_note, evaluated_by, evaluated_at, delegated_to_user_id, edit_allowed bool default false | assignment_id→assignments CASCADE; assignee→users RESTRICT; source_position→positions SET NULL; evaluated_by, delegated_to→users SET NULL | `mat_assignment_assignee_unique (assignment_id, assignee_user_id)` (93) | Тийм |

Тэмдэглэл: `score`-д DB CHECK (0–100) байхгүй (79) — зөвхөн Zod. `status`, `source_type` varchar, enum/CHECK-гүй. `delegated_to_user_id`, `edit_allowed` CLAUDE.md-ийн өгөгдлийн загварт тусгагдаагүй. CLAUDE.md-д `tasks.meeting_id` гэж бичсэн ч `src/db/schema/tasks.ts`-д `meeting` гэсэн багана олдсонгүй (grep).

## 7. Server action / API route
| Action | Зорилго | Эрх | Org шүүлтүүр | Transaction | Revalidate | Audit |
|---|---|---|---|---|---|---|
| `createMeeting` (126) | Хурал үүсгэх | `requirePermission("meeting:manage")` | orgId сессээс | — (1 insert) | `/meetings` | Тийм |
| `updateMeeting` (170) | Хурал засах + мэдэгдэл | `meeting:manage` | Тийм (187-192) | — | `/meetings/[id]`, `/meetings` | Тийм |
| `addAssignment` (244) | Үүрэг + targets | `meeting:manage` | Тийм (261-266, 297, 335) | **Тийм** (355) | `/meetings/[id]` | Тийм |
| `updateAssignment` (416) | Үүрэг засах + мэдэгдэл | `meeting:manage` | Тийм (436-438) | — | `/meetings/[id]` | **Үгүй** |
| `getMeetings` (471) | Жагсаалт (менежер бүгд; бусад зөвхөн өөрт target-тай) | `requireSession` + perms | Тийм (502, 554) | — | — | — |
| `getMeetingById` (571) | Дэлгэрэнгүй | session; менежер биш бол assignee байх ёстой (588-604) | Тийм (582) | — | — | — |
| `deleteMeeting` (669) | Hard delete | `meeting:manage` | Тийм | — (1 delete) | `/meetings` | Тийм |
| `deleteAssignment` (720) | Hard delete | `meeting:manage` | Тийм | — | `/meetings/[id]` | Тийм |
| `addTargets` (769) | Нэмэлт хариуцагч | `meeting:manage` | Тийм | — (1 insert) | `/meetings/[id]` | **Үгүй** |
| `getOrgPositions` (912) | Сонголт | `canManageMeetings` (үгүй бол []) | Тийм | — | — | — |
| `getOrgActiveUsers` (926) | Сонголт | `canManageMeetings` | Тийм | — | — | — |
| `getOrgUsersForDelegation` (963) | Өөрийн нэгжийн хүмүүс | `requireSession` | Тийм | — | — | — |
| `writeFulfillment` (1010) | Биелэлт бичих/дахин засах | session + assignee/delegate | Тийм (1033) | re-edit үед 1 update-ийг tx-д (1070) | `/meetings/[id]` | Үгүй |
| `delegateFulfillment` (1122) | Даатгах | session + assignee | Тийм | — | `/meetings/[id]` | Үгүй |
| `submitFulfillment` (1211) | Илгээх | session + assignee | Тийм | — | `/meetings/[id]` | Үгүй |
| `evaluateTarget` (1266) | Үнэлэх | `meeting:evaluate` | Тийм (1287) | — | `/meetings/[id]` | Тийм |
| `getMeetingDashboard` (1395) | Тайлан | inline: `*`/`meeting:manage`/`meeting:evaluate`, үгүй бол `AuthError FORBIDDEN` | Тийм | — | — | — |

`assignments.ts` (user_org_units): `getUserAssignments` (42), `addAssignment` (73), `removeAssignment` (126), `setPrimaryAssignment` (146) — бүгд `users:update`; super-admin org шалгалтыг алгасна (18, 33); transaction байхгүй; audit байхгүй; revalidate `/users/[id]/edit`.

API route: байхгүй.

## 8. Background / SSE / lazy check
Байхгүй. Хугацаа хэтрэлт зөвхөн render/query үед тооцогдоно (`[id]/page.tsx:27-29`, `meetings.ts:1484-1486`), хугацааны сануулга мэдэгдэл үүсгэдэггүй.

## 9. Мэдэгдэл (`notify`, бүгд `void`, actor нэртэй; `notify` өөрт нь илгээхгүй — `src/lib/notify.ts:19`)
| Үйл явдал | Хэнд | Байршил |
|---|---|---|
| `meeting_updated` | хурлын бүх target | `meetings.ts:225-235` |
| `meeting_assignment` (шинэ үүрэг) | шинэ target бүр | `meetings.ts:395-405` |
| `meeting_assignment` (addTargets) | сонгосон бүх хүн — **аль хэдийн target байсан ч** | `meetings.ts:891-901` |
| `meeting_assignment_updated` | үүргийн target-ууд | `meetings.ts:453-463` |
| `meeting_deleted` | хурлын target-ууд | `meetings.ts:702-712` |
| `meeting_assignment_deleted` | үүргийн target-ууд | `meetings.ts:749-759` |
| `meeting_fulfillment_written` | assignee (delegate бичсэн үед) | `meetings.ts:1057-1067` |
| `meeting_eval_invalidated` | өмнөх үнэлэгч + үүрэг үүсгэгч | `meetings.ts:1087-1109` |
| `meeting_fulfillment_delegated` | мэргэжилтэн | `meetings.ts:1193-1201` |
| `meeting_fulfillment_submitted` | үүрэг үүсгэгч (`createdBy`) — үнэлэгчид биш | `meetings.ts:1246-1256` |
| `meeting_target_evaluated` | assignee + delegate | `meetings.ts:1336-1343` |

## 10. Үүрэг бүрийн эрх
Эрх хуваарилалт: `scripts/seed.ts:257-258` (org-admin-д `meeting:manage`, `meeting:evaluate`), `scripts/backfill-permissions.ts:58-59, 97`. **`src/lib/default-roles.ts:6-29`-д (апп-аар шинэ байгууллага үүсгэхэд) `meeting:manage`/`meeting:evaluate` байхгүй** — зөвхөн хуучин `meetings:list/create/update` (код дотор хэрэглэгддэггүй).

| Үйлдэл | super-admin (`*`) | org-admin (seed) | HR | Зөвхөн `meeting:evaluate` (custom) | Энгийн ажилтан (target) | Даатгагдсан мэргэжилтэн | Тест өгөгч |
|---|---|---|---|---|---|---|---|
| Жагсаалт харах | Бүгд | Бүгд | Өөрт target-тай | Өөрт target-тай | Өөрт target-тай | Өөрт target-тай (даатгасныг биш) | quiz gate-ээр хаагдана |
| Дэлгэрэнгүй | Бүгд | Бүгд | target бол | target бол | target бол | **Үгүй (FORBIDDEN)** | — |
| Хурал/үүрэг CRUD, хариуцагч нэмэх | ✓ | ✓ | ✗ | ✗ | ✗ | ✗ | ✗ |
| Биелэлт бичих | assignee/delegate бол | мөн | мөн | мөн | ✓ (өөрийн) | action ✓, UI хүрэхгүй | — |
| Даатгах / Илгээх | assignee бол | мөн | мөн | мөн | ✓ | ✗ | — |
| Үнэлэх | ✓ | ✓ | ✗ | action ✓, хуудсанд хүрэхгүй (target биш бол) | ✗ | ✗ | — |
| Dashboard | ✓ | ✓ | ✗ | ✓ | ✗ | ✗ | — |

Sidebar: `/meetings` эрхгүй, `/meetings/dashboard` `anyPermission: [meeting:manage, meeting:evaluate]` (`src/components/layout/sidebar.tsx:122-123`).

## 11. Хэрэглэгчийн урсгалууд
1. **Хурал үүсгэх**: `/meetings` "Шинэ хурал" (canManage, `page.tsx:32-40`) → `/meetings/new` (`guard(requirePermission)`, `new/page.tsx:6`) → `NewMeetingForm` (useState, react-hook-form биш) → `createMeeting` → Zod → insert → audit → revalidate → toast → `/meetings/[id]`.
2. **Үүрэг хуваарилах**: дэлгэрэнгүй → `AddAssignmentDialog` (албан тушаал/хэрэглэгч таб, chip) → `addAssignment` → Zod → meeting org шалгах → position/user шийдвэрлэх (R2–R5) → tx insert → audit → notify → warning toast эсвэл success → `router.refresh()`.
3. **Биелэлт**: target → `TargetRow` → `FulfillmentDialog` → `writeFulfillment` → (сонголттой) `DelegateDialog` → `getOrgUsersForDelegation` → `delegateFulfillment` → "Зөвшөөрөх" → `submitFulfillment` → үүрэг үүсгэгчид мэдэгдэл.
4. **Үнэлэх**: `canEvaluate` хэрэглэгч → `EvaluateDialog` → `evaluateTarget` → `evaluated`, `editAllowed=true` → audit → assignee/delegate-д мэдэгдэл.
5. **Дахин засах**: assignee/delegate `evaluated && editAllowed` → анхааруулгатай `FulfillmentDialog` → `writeFulfillment` → `submitted`, оноо цэвэрлэгдэнэ → үнэлэгч + үүсгэгчид мэдэгдэл.
6. **Устгах**: `DeleteMeetingButton` (үнэлэгдсэн бол шар анхааруулга, `DeleteMeetingButton.tsx:66-72`) → `deleteMeeting` → cascade → мэдэгдэл → `/meetings`.
7. **Тайлан**: sidebar → `/meetings/dashboard?startDate&endDate&unitId` → `guard(getMeetingDashboard)` → карт, pie, bar, composed chart, top 10.

## 12. Хуудаснууд
| Route | Зорилго / өгөгдөл | Үйлдэл | Хэн харна | Орох зам |
|---|---|---|---|---|
| `/meetings` | Хурлын жагсаалт: нэр, огноо, дугаар, үүрэг/хариуцагчийн тоо, дундаж оноо; mobile карт | "Шинэ хурал" | Нэвтэрсэн бүх хүн (менежер бүгдийг, бусад өөрийнхийг) | Sidebar "Хурлын үүрэг" |
| `/meetings/new` | Хурал үүсгэх форм | Үүсгэх | `meeting:manage` (бусад → /forbidden) | Жагсаалтын товч |
| `/meetings/[id]` | Хурлын мэдээлэл, үүрэг бүр (агуулга, хугацаа, нэгдсэн оноо, x/y үнэлэгдсэн), target мөр бүр (нэр, төлөв, хугацаанууд, биелэлт, оноо) | Засах/устгах/үүрэг нэмэх/хариуцагч нэмэх (manage); бичих/даатгах/илгээх (assignee); үнэлэх (evaluate) | Менежер эсвэл тухайн хурлын target | Жагсаалт, мэдэгдлийн линк |
| `/meetings/dashboard` | 6 карт, төлөвийн pie, онооны тархалт, сарын явц, top 10 | Нэгж/огноо шүүлтүүр | `meeting:manage`/`meeting:evaluate` | Sidebar "Хурлын тайлан" |

## 13. Бусад модультай хамаарал
- **KPI**: `meeting_score` = үнэлэгдсэн target-уудын `AVG(score)` (evaluated_at хугацаанд), үнэлэгдээгүйг тооцохгүй (`src/lib/kpi/metrics.ts:64-77`, `227-247`, `412`, `436`) — модулийн "үнэлэгдээгүй=0" томьёоноос ялгаатай.
- **Чөлөө/HR**: `activeProfileFilter`, `profileStatus` (`leave-guard.ts`); `meeting:*` нь `MANAGEMENT_PERMS`-д (чөлөөнд байсан ч хандалт хаагдахгүй) (`leave-guard.ts:14`).
- **Users/Org**: `userOrgUnits`, `positions`, `orgUnits`.
- **Notifications** (`src/lib/notify.ts`), **Audit** (`writeAuditLog`).
- `scripts/cleanup-test-data.ts:64` хурлын 3 хүснэгтийг цэвэрлэдэг.

## 14. Хэрэгжилтийн байдал
- Үе 1 (хурал, үүрэг, snapshot, dedup, мэдэгдэл) — **бүрэн**.
- Үе 2 (биелэлт, даатгах, илгээх, үнэлэх, 1 удаа засах, нэгдсэн оноо) — **хэрэгжсэн**, гэхдээ даатгалын урсгал менежер биш мэргэжилтэнд **ажиллахгүй** (I1).
- `approved` төлөв / `approved_at` — **орхисон** (код хаана ч тохируулдаггүй; `meetings.ts:1291` тайлбарт "approved skipped in Phase 2").
- Dashboard — бүрэн.
- Тест: зөвхөн `calcAssignmentScore` (10 тохиолдол); action-уудад тест байхгүй.

## 15. Анзаарсан асуудлууд (аудитын урьдчилсан тэмдэглэл)

**I1 — Ноцтой: Даатгагдсан мэргэжилтэн хурлыг нээж чадахгүй (даатгалын урсгал эвдэрхий).**
`getMeetingById` менежер биш хэрэглэгчийг зөвхөн `assigneeUserId`-аар шалгана (`meetings.ts:588-604`), `getMeetings` ч мөн (`518-525`). `delegatedToUserId` тооцогдохгүй тул мэргэжилтэн мэдэгдлийн линкээр (`1200`) орвол `/forbidden` руу (`[id]/page.tsx:54`) шилжинэ; `writeFulfillment` нь delegate-ийг зөвшөөрдөг (`1039`) ч UI-д хүрэх зам байхгүй. Давтах: A ажилтанд үүрэг өгөх → A өөрийн нэгжийн B-д даатгах → B (meeting:manage-гүй) мэдэгдлээр орох → Хандах эрхгүй.

**I2 — Дунд: Target хэрэглэгч бусдын биелэлт, оноо, үнэлгээний тайлбарыг харна.**
Менежер биш хэрэглэгч нэг target-тай бол хурлын **бүх** үүргийн бүх target-ыг (fulfillmentText, score, evalNote) авна (`meetings.ts:606-646`, `[id]/page.tsx:224-230`, `TargetRow.tsx:114-135`). Хувийн гүйцэтгэлийн мэдээлэл задарна. Давтах: 2 хүнд нэг үүрэг өгч, нэгийг үнэлээд нөгөөгөөр нэвтрэх.

**I3 — Дунд: Зөвхөн `meeting:evaluate` эрхтэй хүн үнэлэх хуудсандаа хүрэхгүй.**
`canManageMeetings` нь зөвхөн `meeting:manage` (`120-122`); `getMeetings`/`getMeetingById` evaluate-ийг харгалзахгүй. Dashboard-д (`1401-1404`) орж чадна, гэвч хурал нээж үнэлэх боломжгүй (target биш бол). Давтах: зөвхөн `meeting:evaluate`-тэй custom role.

**I4 — Дунд: Өөрийгөө үнэлэх боломжтой.**
`evaluateTarget` assignee/delegate == үнэлэгч эсэхийг шалгадаггүй (`1278-1309`); UI ч (`TargetRow.tsx:54`). `meeting:evaluate`-тэй хүн өөрт ногдсон үүрэгт оноо тавьж чадна (KPI-д орно).

**I5 — Дунд: Шинэ байгууллагын org-admin-д `meeting:manage`/`meeting:evaluate` олгогддоггүй.**
`src/lib/default-roles.ts:6-29` (байгууллага үүсгэх үеийн seed)-д байхгүй; зөвхөн `scripts/seed.ts:257-258` болон `backfill-permissions.ts`. Апп-аар үүсгэсэн шинэ org-д хурлын модуль ашиглах эрхгүй үлдэнэ (backfill ажиллуулах хүртэл). Хуучин `meetings:list/create/update` key-ууд кодод хэрэглэгддэггүй.

**I6 — Дунд: Hard delete нь үнэлгээ/оноог бүрмөсөн устгаж KPI түүхийг өөрчилнө.**
`deleteMeeting` (`691`), `deleteAssignment` (`737`) cascade-аар үнэлэгдсэн оноог устгана; KPI `meeting_score` үүнээс уншдаг. CLAUDE.md-д "No hard delete" гэсэн (meetings хэсэг). UI зөвхөн анхааруулга өгнө (`DeleteMeetingButton.tsx:66-72`).

**I7 — Дунд: Timezone (UTC+8) — хугацаа хэтрэлт буруу.**
- Сервер: `today = new Date().toISOString().substring(0,10)` (`meetings.ts:1408`) — UTC огноо; 00:00–08:00 (UB) хооронд өчигдрийн огноо болж хэтэрсэн тоо дутуу.
- UI: `new Date("yyyy-MM-dd")` нь UTC шөнө дунд (`[id]/page.tsx:22-29`) → UB-д хугацааны өдрийн 08:00-аас "хугацаа хэтэрсэн" гэж улаанаар харагдана; мөн бүх target үнэлэгдсэн ч "хэтэрсэн" гэж харуулна (`168-182`). Dashboard default range серверийн локал цагаар (`dashboard/page.tsx:19-25`).

**I8 — Дунд: Онооны томьёо зөрүүтэй.**
Модуль: үнэлэгдээгүй = 0 (`meeting-utils.ts:4-8`, `meetings.ts:488-494`, `1479-1482`); KPI: зөвхөн үнэлэгдсэний AVG (`kpi/metrics.ts:69-77`). Dashboard-ын A–F зэрэг hardcode (`TopPerformersTable.tsx:9-16`), байгууллагын `grade_scale`-г ашигладаггүй. Өнгөний босго 90/70 vs 80/60 зөрүүтэй (`page.tsx:8-16` vs `MeetingMetricCards.tsx:8-13`). Top 10 нь target тоо харгалзахгүй (1 үүрэгтэй 100 оноотой хүн тэргүүлнэ) (`1557`).

**I9 — Дунд: addTargets давхар мэдэгдэл.**
`onConflictDoNothing`-оор алгассан (аль хэдийн target) хүмүүст ч "Хурлын үүрэг хуваарилагдлаа" мэдэгдэл явна (`meetings.ts:877-901`); warning-д алгассан тоо тусгагдахгүй.

**I10 — Дунд: Race / TOCTOU.**
`writeFulfillment`, `submitFulfillment`, `evaluateTarget`, `delegateFulfillment` төлөвийг SELECT-ээр шалгаад UPDATE-д `WHERE status=…` нөхцөлгүй (`1052-1055`, `1072-1083`, `1240-1243`, `1298-1309`, `1181-1184`). Жишээ: үнэлэгч дахин үнэлэх үед хариуцагч зэрэг re-edit хийвэл нэг нь нөгөөгийн үр дүнг дарна. Re-edit tx (`1070-1084`) ганц update-ийг ороосон тул хамгаалалт өгөхгүй.

**I11 — Дунд: `assignments.ts` (user_org_units) — транзакцгүй олон алхам, org шалгалт дутуу.**
`setPrimaryAssignment` бүх primary-г арилгаад дараа нь тохируулна (`159-168`) — буруу `assignmentId` өгвөл хэрэглэгч primary-гүй үлдэнэ; транзакцгүй. `addAssignment` primary clear + insert транзакцгүй (`107-120`), давхардал шалгалт race (`97-104`). `positionId` org-д харьяалагдах эсэхийг шалгахгүй (`90`, `117`; validator `validators/assignments.ts:5` uuid ч биш). Энэ файл users модульд хамаарах ёстой.

**I12 — Бага: Validation дутуу.** `meetingDate`, `dueDate` огнооны формат шалгахгүй (`validators/meetings.ts:6`, `23`, `30`) → буруу утга DB алдаа (500). `note`, `content`, `fulfillment text`, `recipients` массивын дээд хязгааргүй (`8`, `22`, `24`, `40`). Dashboard `startDate/endDate` searchParams шууд SQL-д (`meetings.ts:1442-1443`, параметртэй тул injection биш, буруу формат 500).

**I13 — Бага: Даатгалын жижиг дутагдал.** `delegateFulfillment` мэргэжилтний чөлөөний төлөвийг шалгахгүй (`1153-1157`, харин жагсаалт `activeProfileFilter`-тэй `997`); дахин даатгахад өмнөх мэргэжилтэнд мэдэгдэл явахгүй, даатгалыг цуцлах боломжгүй.

**I14 — Бага: Audit дутуу.** `updateAssignment`, `addTargets`, `writeFulfillment`, `delegateFulfillment`, `submitFulfillment` audit бичихгүй.

**I15 — Бага: Мэдэгдэл.** Илгээсэн биелэлтийн мэдэгдэл зөвхөн үүрэг үүсгэгчид очно (`1246-1256`), `meeting:evaluate`-тэй үнэлэгчид биш.

**I16 — Бага: Шууд бичигдсэн өнгө.** Chart-ууд hex (`MonthlyTrendChart.tsx:41-45, 81-82, 88, 97, 105, 107`; `ScoreDistChart.tsx:17, 39-43`; `StatusPieChart.tsx:15-19, 39-41, 51`); modal overlay `bg-black/50` (`FulfillmentDialog.tsx:59` г.м. бүх dialog); palette өнгө (`TargetRow.tsx:141, 174`, `EvaluateDialog.tsx:58`) — `--success/--warning` токен байхгүй (CLAUDE.md-ийн түр workaround).

**I17 — Бага: Монгол бус UI текст.** "target" (`MeetingMetricCards.tsx:26, 38`; `ScoreDistChart.tsx:33, 64`), алдааны мессеж "Target олдсонгүй." (`meetings.ts:1036, 1145, 1229, 1290`), "Энэ төлөвт байгаа target-д…" (`1147`). Илгээх товч "Зөвшөөрөх" (`TargetRow.tsx:177`) — үйлдэл нь илгээх, утга төөрөгдүүлнэ.

**I18 — Бага: Конвенцийн зөрчил / UX.** Формууд react-hook-form + `FormField` биш, useState (`NewMeetingForm.tsx`, бүх dialog); shadcn Dialog/ConfirmDialog биш өөрийн modal — `role="dialog"`, focus trap, Esc байхгүй (a11y). `EditAssignmentDialog`/`EditMeetingDialog` state-ийг зөвхөн mount үед авна (`EditAssignmentDialog.tsx:19-21`, `EditMeetingDialog.tsx:19-23`) — refresh-ийн дараа хуучин утга. `DelegateDialog` жагсаалтыг нэг удаа cache-лна (`24-28`). `requirePermission` throw хийдэг тул client талд `AuthError` toast-гүй unhandled болно (жишээ `NewMeetingForm.tsx:23`). `getMeetingDashboard` `requirePermission` биш inline эрх шалгалт (`1400-1405`).

**I19 — Бага: Тестийн нэр буруу.** "0.5-аас доош → доош дугуйлна" гэсэн тест дээш дугуйлсан утга (71) шалгана (`meeting-utils.test.ts:39-42`).

**I20 — Бага: CLAUDE.md-тэй зөрүү.** `tasks.meeting_id` schema-д байхгүй; meetings "No hard delete" гэсэн ч hard delete; `approved` төлөв хэрэгжээгүй.

Байгууллагын (`organization_id`) шүүлтүүр дутуу query: **олдсонгүй** — бүх мутаци org шалгадаг, хамаарал бүхий query-ууд org-оор шүүгдсэн эх мөрөөс (meeting/assignment id) гаралтай.

## 16. Уншсан файлууд
- [x] src/app/(app)/(guarded)/meetings/[id]/_components/AddAssignmentDialog.tsx
- [x] src/app/(app)/(guarded)/meetings/[id]/_components/AddTargetsDialog.tsx
- [x] src/app/(app)/(guarded)/meetings/[id]/_components/DelegateDialog.tsx
- [x] src/app/(app)/(guarded)/meetings/[id]/_components/DeleteAssignmentButton.tsx
- [x] src/app/(app)/(guarded)/meetings/[id]/_components/DeleteMeetingButton.tsx
- [x] src/app/(app)/(guarded)/meetings/[id]/_components/EditAssignmentDialog.tsx
- [x] src/app/(app)/(guarded)/meetings/[id]/_components/EditMeetingDialog.tsx
- [x] src/app/(app)/(guarded)/meetings/[id]/_components/EvaluateDialog.tsx
- [x] src/app/(app)/(guarded)/meetings/[id]/_components/FulfillmentDialog.tsx
- [x] src/app/(app)/(guarded)/meetings/[id]/_components/TargetRow.tsx
- [x] src/app/(app)/(guarded)/meetings/[id]/page.tsx
- [x] src/app/(app)/(guarded)/meetings/dashboard/_components/MeetingDashFilters.tsx
- [x] src/app/(app)/(guarded)/meetings/dashboard/_components/MeetingMetricCards.tsx
- [x] src/app/(app)/(guarded)/meetings/dashboard/_components/MonthlyTrendChart.tsx
- [x] src/app/(app)/(guarded)/meetings/dashboard/_components/ScoreDistChart.tsx
- [x] src/app/(app)/(guarded)/meetings/dashboard/_components/StatusPieChart.tsx
- [x] src/app/(app)/(guarded)/meetings/dashboard/_components/TopPerformersTable.tsx
- [x] src/app/(app)/(guarded)/meetings/dashboard/loading.tsx
- [x] src/app/(app)/(guarded)/meetings/dashboard/page.tsx
- [x] src/app/(app)/(guarded)/meetings/new/_components/NewMeetingForm.tsx
- [x] src/app/(app)/(guarded)/meetings/new/page.tsx
- [x] src/app/(app)/(guarded)/meetings/page.tsx
- [x] src/db/schema/meetings.ts
- [x] src/lib/utils/meeting-utils.test.ts
- [x] src/lib/utils/meeting-utils.ts
- [x] src/lib/validators/assignments.ts
- [x] src/lib/validators/meetings.ts
- [x] src/server/actions/assignments.ts
- [x] src/server/actions/meetings.ts
