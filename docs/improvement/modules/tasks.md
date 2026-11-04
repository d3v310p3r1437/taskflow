# Модуль: tasks (Даалгавар)

## 1. Зорилго
Удирдлага (эрх `tasks:assign`) нэг даалгаврыг нэг буюу олон ажилтанд "batch" хэлбэрээр өгч, авагч биелэлт илгээх → өгөгч буцаах эсвэл 1–5 одоор үнэлж хаах урсгалыг хэрэгжүүлнэ. Хугацаа сунгах хүсэлт, хугацаа дөхсөн/хэтэрсэн сануулга (layout-ын lazy check + modal), нэгжийн даалгаврын жагсаалт/статистик багтана. CLAUDE.md-д бичигдсэн `tasks` загвараас (todo/review/done, progress_percent, task_progress, plan_item_id, meeting_id) **бодит schema өөр** — бодит загвар нь `new/in_progress/submitted/returned/closed/cancelled` + од үнэлгээ.

## 2. Үйлдлүүд
- Даалгавар өгөх (олон авагч, хугацаа, зэрэг, хавсралт) — `tasks:assign`.
- Миний даалгавар харах, шүүх (таб, хайлт, зэрэг, хэтэрсэн).
- Биелэлт илгээх (тайлбар заавал + хавсралт) — авагч.
- Буцаах (тайлбар заавал) / Хаах (1–5 од + тайлбар) / Цуцлах — өгөгч.
- Хугацаа сунгах хүсэлт гаргах — авагч; зөвшөөрөх / татгалзах (шалтгаан заавал) — өгөгч.
- Өгсөн даалгаврыг batch-аар харах (идэвхтэй / хянах / хаагдсан).
- Нэгжийн даалгавар (өөрийн нэгж + доод нэгжүүд эсвэл бүх байгууллага) + ажилтны статистик.
- Хугацаа хэтэрсэн даалгаврын modal (хуудас солих бүрт), хугацаа дөхсөн мэдэгдэл.
- `startTask` (new → in_progress) action байгаа ч UI-д **дуудагддаггүй** (14-р хэсгийг үз).

## 3. Бизнесийн дүрмүүд
**Хамрах хүрээ (assigner scope)** — `actions/tasks.ts:78-98`
- super-admin эсвэл `organizations:update` эрхтэй (org-admin маркер) → `wide` (бүх байгууллага) — `:82-86`.
- Бусад нь primary `user_org_units` нэгж + бүх доод нэгж (`collectDescendantUnitIds`, BFS) → `unit` — `:88-97, 45-71`.
- Primary нэгжгүй бол `none` — даалгавар өгөх боломжгүй — `:94, 547-549`; UI мессеж `NewTaskForm.tsx:135-146`.

**Авагч сонгох** — `getAssignableUsers` `:115-169`
- Нэг байгууллага, `users.is_active=true`, өөрийгөө хасна, `activeProfileFilter` (profile байхгүй эсвэл `active`) — `:124-133`; `leave-guard.ts:31-34`.
- Эрэмбэ: нэгжийн `order_index` → албан тушаалын `sort_order` → овог/нэр (`localeCompare "mn"`) — `:154-166`.

**Үүсгэх** — `createTasks` `:491-611`
- Zod: `title` заавал, `priority ∈ normal|urgent|very_urgent`, `assigneeIds` ≥1 uuid, `dueDate` хоосон эсвэл ирээдүйн огноо — `validators/tasks.ts:5-22`.
- Өөртөө өгөхийг хориглоно — `:504-506`.
- Авагч бүр тухайн org-д, идэвхтэй, чөлөөгүй байх; эс бөгөөс нэрсийг жагсааж татгалзана — `:509-543`.
- `unit` scope-д авагчийн primary нэгж scope-д байх — `:550-556` (primary нэгжгүй авагч шалгалтыг алгасна — асуудал #4).
- Нэг `batchId` (randomUUID) бүх авагчид; `orgUnitId` = авагчийн primary нэгж; status `new` — `:558-574`.
- `tasks` + `task_actions("created")` insert `db.transaction` дотор — `:562-587`.
- Хавсралт: 5MB, PDF/JPG/PNG/WebP/DOCX/XLSX — `:459-487`; `privateStorage` `tasks/{orgId}` — `:482`.

**Биелэлт** — `submitTask` `:673-732`: зөвхөн авагч (`:689`), статус `new|in_progress|returned` (`:690`), `note` заавал (`validators:26-30`) → `submitted` + action (`:696-705`, tx).

**Буцаах** — `returnTask` `:734-783`: зөвхөн өгөгч (`:750`), зөвхөн `submitted` (`:751`), `note` заавал → `returned` (tx `:753-756`).

**Хаах** — `closeTask` `:785-846`: зөвхөн өгөгч, зөвхөн `submitted`, `starRating` int 1–5 (`validators:37-41`) → `closed`, `star_rating`, `closed_at` (tx `:807-818`).

**Цуцлах** — `cancelTask` `:848-899`: зөвхөн өгөгч, зөвхөн `new|in_progress` (`:865`) → `cancelled` (tx). `returned` төлөвтэйг цуцалж болохгүй.

**Хугацаа сунгалт**
- Хүсэлт: зөвхөн авагч, статус `new|in_progress|returned`, нэг зэрэг нэг `pending` — `:1032-1043`; шинэ огноо ирээдүйд — `validators:52-65`.
- Шийдвэр: зөвхөн өгөгч (`:1115`), `pending` байх (`:1106`), татгалзвал шалтгаан заавал (`:1089-1091`), зөвшөөрөхөд шинэ огноо өнгөрсөн бол татгалзана (`:1120-1122`). Зөвшөөрвөл `tasks.due_date` шинэчилж `due_warning_sent=false` (tx `:1123-1130`).

**Хугацаа дөхсөн / хэтэрсэн**
- Дөхсөн: `now < due_date ≤ now+24ц`, статус `new|in_progress|returned`, `due_warning_sent=false` → мэдэгдэл + flag `true` — `:907-950`. Үлдсэн хугацааг "N цаг M минут" — `:930-935`.
- Хэтэрсэн: `due_date < now`, идэвхтэй статус — `:955-976`.
- UI "хэтэрсэн" = `dueMs < now` ба идэвхтэй статус (`MyTasksTabs.tsx:88`, `UnitTasksTabs.tsx:73`); "дөхсөн" өнгө = 2 хоногоос бага (`[id]/page.tsx:49-55`, `MyTasksTabs.tsx:39-45`).

**Жагсаалт/статистик**
- Өгсөн batch ангилал: аль нэг `submitted` → "Хянах"; бүгд `closed|cancelled` → "Хаагдсан"; бусад → "Идэвхтэй" — `AssignedTasksTabs.tsx:23-28`. "Хянах" табын тоо = `submitted` даалгаврын тоо (batch биш) — `:90-102`.
- Эрэмбэ: хэтэрсэн (эртнийх эхэнд) → хугацаатай (ойрх эхэнд) → хугацаагүй — `AssignedTasksTabs.tsx:30-45` (ижил логик `MyTasksTabs.tsx:57-72`, `UnitTasksTabs.tsx:110-125`).
- Batch статистик: хаагдсан/хянагдаж буй/хэтэрсэн тоо, дундаж од `toFixed(1)` (0-д хуваахаас `stars.length>0` хамгаална) — `BatchList.tsx:57-102`.
- Нэгжийн статистик: ажилтан тус бүр хаагдсан тоо (хугацааны шүүлт `closed_at`-аар: бүгд / 30 хоног / энэ сар), дундаж од, идэвхтэй, хэтэрсэн; дундаж одоор буурахаар, одгүй нь сүүлд — `UnitTaskStats.tsx:25-88`. Эхний 3-т дугаар — `:159-161`.
- Нэгжийн таб: `wide` үед нэгжээр бүлэглэнэ (`unitName ?? "Нэгж тодорхойгүй"`) — `UnitTasksTabs.tsx:127-170`.

**Дэлгэрэнгүй харах эрх** — `getTaskById` `:383-455`: org шүүлт (`:408`), авагч/өгөгч эсвэл `tasks:assign`/`*` эрхтэй (`:414-420`), үгүй бол `null` → `notFound()` (`[id]/page.tsx:82`).

## 4. Төлөвийн шилжилт
| Өмнөх → Дараах | Хэн | Нөхцөл | Байршил |
|---|---|---|---|
| (үүсгэх) → `new` | `tasks:assign`, scope дотор | — | `actions/tasks.ts:569` |
| `new` → `in_progress` | авагч | `startTask` (UI-д ашиглагдаагүй) | `:650-654` |
| `new`/`in_progress`/`returned` → `submitted` | авагч | note заавал | `:690-697` |
| `submitted` → `returned` | өгөгч | note заавал | `:751-754` |
| `submitted` → `closed` | өгөгч | 1–5 од | `:802-810` |
| `new`/`in_progress` → `cancelled` | өгөгч | — | `:865-870` |
| Extension `pending` → `approved`/`rejected` | өгөгч | approve: шинэ огноо > now; reject: шалтгаан | `:1106-1154` |

`closed`, `cancelled` — эцсийн төлөв. Өгөгч батч дотор нэг нэгээр нь шийдвэрлэнэ.

## 5. Файлууд
- **routes**: `tasks/[id]/page.tsx`, `tasks/assigned/page.tsx`, `tasks/my/page.tsx`, `tasks/new/page.tsx`, `tasks/unit/page.tsx` (бүгд `src/app/(app)/(guarded)/` дор)
- **components**: `tasks/[id]/_components/TaskActions.tsx`, `tasks/assigned/_components/{AssignedTasksTabs,BatchList}.tsx`, `tasks/my/_components/MyTasksTabs.tsx`, `tasks/new/_components/NewTaskForm.tsx`, `tasks/unit/_components/{UnitTasksTabs,UnitTaskStats}.tsx`, `src/components/shared/OverdueModal.tsx`
- **actions**: `src/server/actions/tasks.ts`
- **validators**: `src/lib/validators/tasks.ts`
- **schema**: `src/db/schema/tasks.ts`
- Холбогдох гадаад файл: `src/lib/rbac/index.ts`, `src/lib/leave-guard.ts`, `src/lib/notify.ts`, `src/lib/audit.ts`, `src/lib/storage/index.ts`, `src/app/uploads/[...path]/route.ts`, `src/app/(app)/layout.tsx:16,25,55-59,163`, `src/components/layout/sidebar.tsx:114-116`, `scripts/seed.ts:119,253`, `Dockerfile:42`.

## 6. Өгөгдлийн хүснэгтүүд
| Хүснэгт | Гол багана | FK / cascade | organization_id | Unique |
|---|---|---|---|---|
| `tasks` (`schema/tasks.ts:32-50`) | batch_id, title(text), description, due_date(timestamptz), priority(varchar20, default normal), status(varchar20, default new), assigned_by, assigned_to, org_unit_id, attachment_url, star_rating(int), closed_at, due_warning_sent | organization→cascade; assigned_by/assigned_to→users **cascade**; org_unit→set null | тийм | байхгүй |
| `task_extension_requests` (`:55-68`) | task_id, requested_by, new_due_date, reason, status(pending/approved/rejected), reviewed_by, reviewed_at, review_note | org→cascade, task→cascade, requested_by→cascade, reviewed_by→set null | тийм | байхгүй (нэг pending-ийг app түвшинд л шалгана) |
| `task_actions` (`:70-78`) | task_id, actor_id, action_type(created/started/submitted/returned/closed/cancelled/comment), note, attachment_url | task→cascade, actor→users cascade | **байхгүй** | байхгүй |

- `priority`, `status` нь varchar — DB түвшинд CHECK/enum байхгүй.
- `star_rating`-д DB CHECK (1–5) байхгүй, зөвхөн Zod.
- Индекс тодорхойлогдоогүй (`assigned_to`, `assigned_by`, `organization_id`, `batch_id`, `due_date`).

## 7. Server action / API route
| Нэр | Зорилго | Эрх | Org шүүлт | tx | revalidate |
|---|---|---|---|---|---|
| `collectDescendantUnitIds(orgId, rootIds)` `:45` | доод нэгж BFS | **байхгүй** (export, параметр client-ээс) | параметрийн orgId | — | — |
| `getAssignableUsers` `:115` | авагчийн жагсаалт | `tasks:assign` | тийм | — | — |
| `getMyTasks` `:184` | миний даалгавар | session | тийм | — | — |
| `getAssignedByMe` `:231` | өгсөн batch | session | тийм | — | — |
| `getUnitTasks` `:307` | нэгжийн даалгавар | `tasks:assign` + scope | тийм | — | — |
| `getTaskById` `:383` | дэлгэрэнгүй + timeline | session + party/`tasks:assign` | тийм | — | — |
| `uploadTaskFile` `:468` | хавсралт | `tasks:assign` | path-д orgId | — | — |
| `createTasks` `:491` | batch үүсгэх | `tasks:assign` + scope | тийм | тийм | `/tasks/assigned` |
| `uploadSubmissionFile` `:615` | биелэлтийн хавсралт | session (авагч эсэхийг шалгахгүй) | path-д orgId | — | — |
| `startTask` `:638` | эхлүүлэх | session + авагч | тийм | тийм | id, my, unit |
| `submitTask` `:673` | биелэлт | session + авагч | тийм | тийм | id, my, assigned, unit |
| `returnTask` `:734` | буцаах | session + өгөгч | тийм | тийм | id, my, assigned, unit |
| `closeTask` `:785` | хаах | session + өгөгч | тийм | тийм | id, my, assigned, unit |
| `cancelTask` `:848` | цуцлах | session + өгөгч | тийм | тийм | id, my, assigned, unit |
| `checkDueSoonNotifications(userId, orgId)` `:907` | дөхсөн мэдэгдэл | **байхгүй** (export) | параметр | үгүй | — |
| `getOverdueTasks(userId, orgId)` `:955` | хэтэрсэн жагсаалт | **байхгүй** (export) | параметр | — | — |
| `getLatestExtensionRequest(taskId)` `:992` | сүүлийн сунгалт | session | **байхгүй** | — | — |
| `requestExtension` `:1015` | сунгалт хүсэх | session + авагч | тийм | үгүй (1 insert) | id |
| `reviewExtensionRequest` `:1078` | зөвшөөрөх/татгалзах | session + өгөгч | тийм | тийм | id |

Бүх мутаци `writeAuditLog` (`void`) дууддаг. Ихэнх нь "validate → authorize" дарааллыг баримтладаг ч `requirePermission` биш "party" шалгалт (авагч/өгөгч) хийдэг. API route байхгүй.

## 8. Background / lazy check
- `(app)/layout.tsx:58-59` хүсэлт бүрт (`orgId` байвал) `getOverdueTasks` + `checkDueSoonNotifications` зэрэг ажиллана. Цагийн ажил (cron) байхгүй — хэрэглэгч нэвтэрч хуудас ачаалахгүй бол дөхсөн мэдэгдэл үүсэхгүй.
- `OverdueModal` (`OverdueModal.tsx:32-36`) `pathname` солигдох бүрт дахин нээгдэнэ; `/tasks/my` ба даалгаврын дэлгэрэнгүй дээр дарагдана (`:26-30`); quiz taker горимд харуулахгүй (`layout.tsx:163`).

## 9. Мэдэгдэл
| Үйл явдал | Хэнд | Байршил | Дуудлага |
|---|---|---|---|
| Даалгавар өгсөн (`task_assigned`) | авагч бүр | `actions/tasks.ts:589-599` | `void` |
| Биелэлт илгээсэн (`task_submitted`) | өгөгч | `:717-725` | `void` |
| Буцаасан (`task_returned`) | авагч | `:768-776` | `void` |
| Хаасан (`task_closed`, одтой) | авагч | `:831-839` | `void` |
| Цуцалсан (`task_cancelled`) | авагч | `:884-892` | `void` |
| Хугацаа дөхсөн (`task_due_soon`) | авагч (actor = өгөгч) | `:936-944` | **`await`** |
| Сунгалт хүссэн (`task_extension_requested`) | өгөгч | `:1064-1072` | **`await`** (конвенц `void`) |
| Сунгалт зөвшөөрсөн / татгалзсан | авагч | `:1141-1149`, `:1166-1174` | `void` |
`startTask` мэдэгдэл илгээдэггүй.

## 10. Үүрэг бүрийн эрх
`tasks:assign` нь seed-д зөвхөн org-admin (+ super-admin бүх эрх) — `scripts/seed.ts:243-253`; HR role-д байхгүй (`seed.ts:274`). "Нэгжийн удирдлага" = `tasks:assign` бүхий custom role, `organizations:update`-гүй.

| Үйлдэл | super-admin | org-admin | HR (default) | нэгжийн удирдлага (custom `tasks:assign`) | энгийн ажилтан | тест өгөгч |
|---|---|---|---|---|---|---|
| Даалгавар өгөх | ✓ wide | ✓ wide | ✗ | ✓ өөрийн нэгж+доод | ✗ | ✗ |
| Өгсөн даалгавар цэс | ✓ | ✓ | ✗ (цэс нуугдана; route нээлттэй, хоосон) | ✓ | ✗ (route нээлттэй) | — |
| Нэгжийн даалгавар | ✓ бүгд | ✓ бүгд | ✗ | ✓ scope | ✗ (/forbidden) | — |
| Миний даалгавар | ✓ | ✓ | ✓ | ✓ | ✓ | layout-оор /quiz руу хумина (шалгаагүй) |
| Биелэлт илгээх / сунгалт хүсэх | авагч бол | авагч бол | авагч бол | авагч бол | авагч бол | — |
| Буцаах / хаах / цуцлах / сунгалт шийдэх | өгөгч бол | өгөгч бол | — | өгөгч бол | — | — |
| Ямар ч даалгаврын дэлгэрэнгүй | ✓ (`*`) | ✓ (org бүхэлдээ) | ✗ | ✓ **org бүхэлдээ** (scope шалгахгүй) | зөвхөн оролцогч | — |

## 11. Хэрэглэгчийн урсгалууд
**А. Даалгавар өгөх**: Sidebar "Өгсөн даалгавар" → "Даалгавар өгөх" (`assigned/page.tsx:18-26`, `PermissionGate tasks:assign`) → `/tasks/new` `guard(getAssignableUsers())` (`new/page.tsx:7`) → форм (react-hook-form + `createTasksSchema`, `NewTaskForm.tsx:39-48`) → файл байвал `uploadTaskFile` (`:109-118`) → `createTasks` (`requirePermission` → Zod → өөртөө өгөх/идэвхтэй/scope шалгалт → tx insert) → авагч бүрт notify + audit → `router.push("/tasks/assigned")` (`:130`). Алдаа: `fieldErrors` → `setError`, ерөнхий мессеж (`:121-128`).

**Б. Биелэлт**: `/tasks/my` → карт → `/tasks/[id]` → "Биелэлт илгээх" (`TaskActions.tsx:279-284`) → dialog: тайлбар заавал (client `:112-115`) → файл `uploadSubmissionFile` → `submitTask` → `submitted` + өгөгчид notify → toast + `router.refresh()`.

**В. Хянах**: өгөгч мэдэгдэл/`/tasks/assigned` "Хянах" таб → batch задлах → авагч → `/tasks/[id]` → "Буцаах" (шалтгаан заавал) эсвэл "Хаах" (од заавал, `StarPicker`) → action → авагчид notify.

**Г. Сунгалт**: авагч "Хугацаа сунгах" (pending байхгүй үед, `TaskActions.tsx:267-270`) → datetime-local + шалтгаан → `requestExtension` → өгөгч дэлгэрэнгүй хуудсанд "Зөвшөөрөх" (шууд, confirm-гүй, `:316-319`) / "Татгалзах" (dialog, шалтгаан) → `reviewExtensionRequest`.

**Д. Цуцлах**: өгөгч "Цуцлах" → confirm dialog (`:464-481`) → `cancelTask`.

**Е. Хэтэрсэн сануулга**: хуудас бүрт layout `getOverdueTasks` → `OverdueModal` → "Даалгавар руу очих" (1 бол дэлгэрэнгүй, олон бол `/tasks/my`).

## 12. Хуудаснууд
| Route | Зорилго | Өгөгдөл | Үйлдэл | Харагдах үүрэг | Орох зам |
|---|---|---|---|---|---|
| `/tasks/my` | Надад өгөгдсөн | `getMyTasks` — гарчиг, тайлбар, хугацаа, зэрэг, статус, од, өгөгч | 4 таб (Идэвхтэй/Илгээсэн/Хаагдсан/Цуцлагдсан), хайлт, зэрэг, хэтэрсэн шүүлт | бүх нэвтэрсэн | Sidebar "Миний даалгавар" (`sidebar.tsx:114`), modal |
| `/tasks/assigned` | Миний өгсөн batch | `getAssignedByMe` | 3 таб, шүүлт, batch задлах, "Даалгавар өгөх" | цэс: `tasks:assign`; route: бүх нэвтэрсэн | Sidebar (`:115`) |
| `/tasks/new` | Шинэ даалгавар | `getAssignableUsers` | форм, бүгдийг сонгох, файл | `tasks:assign` (`guard`) | "Даалгавар өгөх" товч |
| `/tasks/unit` | Нэгжийн бүх даалгавар | `getUnitTasks` | 3 таб + "Статистик", шүүлт | `tasks:assign` (try/catch → `/forbidden`) | Sidebar (`:116`) |
| `/tasks/[id]` (`?from=unit`) | Дэлгэрэнгүй | `getTaskById`, `getLatestExtensionRequest` — мэдээлэл, сунгалтын карт, биелэлт # (submit↔return хос), timeline | `TaskActions` товчнууд | оролцогч эсвэл `tasks:assign` | Жагсаалтын карт, мэдэгдлийн link |

## 13. Бусад модультай хамаарал
- **HR dashboard** `tasks` хүснэгтээс статус, `star_rating`, `due_date`-аар KPI тооцдог (`hr-dashboard.ts:616-639`); `collectDescendantUnitIds`-г `annual-leave.ts`, `employee-extra.ts`, `hr-dashboard.ts` import хийдэг.
- **KPI** (`src/lib/kpi/metrics.ts`) tasks-ийг ашигладаг (дэлгэрэнгүйг шалгаагүй).
- **Чөлөө/HR profile**: `activeProfileFilter` — чөлөөтэй ажилтанд өгөхгүй.
- **Notification, Audit log, Storage (`/uploads/tasks/{orgId}/…`)**.
- **Байгууллагын бүтэц**: scope нь `user_org_units.is_primary` + `org_units.parent_id`.
- CLAUDE.md-д дурдсан `meeting_id`, `plan_item_id`, `task_progress`, "director tasks" оноо — энэ schema-д **байхгүй**; хурлын үүрэг тусдаа хүснэгтэд (`meeting_assignment_targets`).

## 14. Хэрэгжилтийн байдал
- Өгөх / илгээх / буцаах / хаах / цуцлах / сунгалт / жагсаалт / статистик: **бүрэн**.
- `startTask` + `in_progress` төлөв: **ажиллахгүй (UI-гүй)** — `startTask`-г ямар ч файл import хийдэггүй (grep); иймээс `in_progress` төлөв, `"started"` action хэзээ ч үүсэхгүй, харин бүх шүүлт/өнгө түүнийг тооцсон хэвээр.
- `description` багана: **орхисон** — үүсгэх формд байхгүй (`validators/tasks.ts:5-12`), харуулах код байгаа (`[id]/page.tsx:155`, `MyTasksTabs.tsx:100`).
- `TASK_ACTION_TYPE "comment"`: **орхисон** — бичих action байхгүй.
- Дэлгэрэнгүй хуудсанд batch-ын бусад авагч рүү шилжих, засварлах (гарчиг/хугацаа өөрчлөх) **байхгүй**.
- Хүснэгтүүдэд `DataTable`/pagination ашиглаагүй — бүх даалгаврыг нэг дор ачаалж client-д шүүнэ.

## 15. Анзаарсан асуудлууд
1. **Ноцтой** — `actions/tasks.ts:955-976` `getOverdueTasks(userId, orgId)` ба `:907-950` `checkDueSoonNotifications(userId, orgId)`: `"use server"` файлаас export хийгдсэн тул client-ээс дуудах боломжтой public server action болно, гэтэл **session/эрх шалгалтгүй**, `userId`/`orgId`-г параметрээр итгэж авна. Аливаа нэвтэрсэн (эсвэл нэвтрээгүй) хүсэлт өөр байгууллагын хэрэглэгчийн хэтэрсэн даалгаврын гарчгийг уншиж, мэдэгдэл үүсгүүлж чадна (UUID мэдэх шаардлагатай). "Never trust client-supplied organizationId" дүрмийг зөрчинө. Давтах: server action ID-г олж `getOverdueTasks("<өөр userId>", "<өөр orgId>")` дуудах. Засах санаа: server-only helper модуль руу шилжүүлэх эсвэл дотор нь `requireSession` + `getSessionOrgId` ашиглах.
2. **Дунд** — `:45-71` `collectDescendantUnitIds(orgId, rootIds)` мөн export хийгдсэн, эрх шалгалтгүй → дурын байгууллагын нэгжийн ID бүтцийг буцаана. Бусад модуль import хийдэг тул server-only файл руу салгах.
3. **Дунд** — `:992-1013` `getLatestExtensionRequest(taskId)`: зөвхөн session шалгана, `organization_id` шүүлт ба оролцогч эсэхийн шалгалт **байхгүй** → task UUID мэдвэл өөр байгууллагын сунгалтын шалтгаан, тайлбарыг уншина. Хуудас `getTaskById` null бол notFound хийдэг ч action-ыг шууд дуудах боломжтой.
4. **Дунд** — `:552`: `unit` scope шалгалт `u.unitId && !scopeSet.has(u.unitId)` — primary нэгжгүй авагч шалгалтыг **алгасна**. UI жагсаалтад гарахгүй ч (`:131` `inArray`), гараар бүрдүүлсэн хүсэлтээр нэгжийн удирдлага байгууллагын нэгжгүй дурын ажилтанд даалгавар өгч чадна.
5. **Дунд** — `:414-420`: `tasks:assign` эрхтэй хэн ч (unit-scoped удирдлага ч) байгууллагын **бүх** даалгаврын дэлгэрэнгүй, биелэлт, хавсралтыг харна — `resolveAssignerScope` хэрэглэгддэггүй. Нэгжийн жагсаалт (`getUnitTasks`) scope-оор шүүдэгтэй зөрнө.
6. **Дунд** — Race condition: `submitTask/returnTask/closeTask/cancelTask/startTask` статусыг транзакцын гадна уншаад (`:642-650` г.м.) `UPDATE ... WHERE id = ?` (статус нөхцөлгүй) хийдэг (`:653, 697, 754, 810, 870`). Жишээ: өгөгч "Хаах" ба "Буцаах"-ыг зэрэг, эсвэл авагч дахин илгээх ба өгөгч хаах зэрэг явбал хоёулаа амжилттай болж timeline зөрчилдөнө. Засах: `WHERE status IN (...)` + `returning()` эсвэл `SELECT ... FOR UPDATE`.
7. **Дунд** — `:1038-1052`: "нэг pending" шалгалт транзакцгүй, DB unique (partial index) байхгүй → давхар дарахад 2 pending хүсэлт үүсч болно. `reviewExtensionRequest` (`:1093-1130`) мөн статусыг tx-гүй уншина → давхар зөвшөөрөл/зөрчилтэй шийдвэр.
8. **Дунд** — `:907-950`: `checkDueSoonNotifications` хүсэлт бүрт layout-аас дуудагдана; "унших → notify → flag шинэчлэх" атомик биш, `await notify` давталтад → зэрэг ачаалсан хуудсууд (олон таб, prefetch) **давхар мэдэгдэл** үүсгэж болно; мөн хуудас бүрийн render-ийг удаашруулна. Засах: `UPDATE ... SET due_warning_sent=true WHERE ... AND due_warning_sent=false RETURNING` claim хийх.
9. **Дунд** — `in_progress` төлөв хүрэх боломжгүй (`startTask` UI-гүй, §14). Үр дүнд нь `cancelTask` зөвхөн `new` дээр л ажиллана, `returned` даалгаврыг цуцлах арга байхгүй (`:865`).
10. **Дунд** — Огноо/цагийн формат: `formatDate` функцийг 4 файлд `Intl.DateTimeFormat("mn-MN")`-ээр дахин тодорхойлсон (`[id]/page.tsx:42-47`, `BatchList.tsx:34-45`, `MyTasksTabs.tsx:32-37`, `UnitTasksTabs.tsx:44-49`, `TaskActions.tsx:541`) — `src/lib/utils/format.ts`-ийн `formatDateTime` стандартыг зөрчинө. Client component-ууд SSR (сервер TZ) ба браузер (хэрэглэгчийн TZ)-д өөр утга гаргаж hydration mismatch үүсэх эрсдэлтэй (`Date.now()`-д тулгуурласан "хэтэрсэн" badge/өнгө мөн адил).
11. **Дунд** — Timezone: `NewTaskForm.tsx:33-37` ба `TaskActions.tsx:498` `min`-ийг `toISOString().slice(0,16)` (UTC)-ээр тооцдог — UTC+8-д `min` 8 цагаар хоцорч, өнгөрсөн цаг сонгох боломж олгоно (сервер Zod барина). `datetime-local` утга TZ-гүй мөрөөр серверт очиж `new Date()`-ээр серверийн TZ-д parse хийгдэнэ (`actions/tasks.ts:559, 1049`; `validators:15, 59`) — prod-д `TZ=Asia/Ulaanbaatar` (`Dockerfile:42`) тул зөв, гэхдээ dev/өөр орчинд TZ-ээс хамааралтай.
12. **Бага** — `:615-634` `uploadSubmissionFile`: зөвхөн session шаардана — байгууллагын дурын гишүүн `tasks/{orgId}` руу файл байршуулж болно (квот/хог). `attachmentUrl` нь `z.string()` (`validators:11, 29`) — дурын гадаад URL хадгалж `<a href>`-д харуулна (`[id]/page.tsx:164, 311`) → phishing линк. `/uploads/tasks/{orgId}/…` зөвхөн org түвшинд хамгаалагдсан (`uploads/[...path]/route.ts:118-119`) — URL мэдвэл байгууллагын аль ч гишүүн бусдын хавсралтыг татна.
13. **Бага** — `schema/tasks.ts:41-42, 73`: `assigned_by`/`assigned_to`/`actor_id` → users `onDelete: cascade` — хэрэглэгч устгавал түүний өгсөн бүх даалгавар, timeline устана (түүх алдагдана). `task_actions`-д `organization_id` байхгүй (CLAUDE.md "core table бүрт organization_id" зарчим).
14. **Бага** — `schema/tasks.ts`: индекс, CHECK constraint (status/priority/star_rating 1–5) байхгүй.
15. **Бага** — `:1064` `await notify(...)` (конвенц `void`), `:936` давталтад `await`.
16. **Бага** — `OverdueModal.tsx:26-30`: `KNOWN_TASK_PAGES`-д `"unit"` байхгүй → `/tasks/unit` "дэлгэрэнгүй хуудас" гэж тооцогдоод modal дарагдана. `:36` useEffect dependency-д `overdueTasks`, `isSuppressed` ороогүй.
17. **Бага** — `TaskActions.tsx:316-319`: Сунгалтыг confirm-гүй шууд зөвшөөрнө (CLAUDE.md "important actions confirm dialog"). Хаах/буцаахад `ConfirmDialog` shared биш өөрийн Dialog.
18. **Бага** — Шууд өнгө: `NewTaskForm.tsx:231, 310` `text-red-500` (`dark:`-гүй, `text-destructive` байх ёстой), `:152` red palette; `[id]/page.tsx:52-53, 61` (`text-yellow-400` `dark:`-гүй), `:219-227` amber/green palette; `TaskActions.tsx:57` `hover:text-yellow-300`; `AssignedTasksTabs.tsx:134`, `UnitTasksTabs.tsx:235` amber palette. Бусад газар `text-star/text-warning/text-overdue/text-success` token ашигладаг тул зөрүүтэй.
19. **Бага** — `[id]/page.tsx:78-81`: `getTaskById` ба `getLatestExtensionRequest`-ийг зэрэг ажиллуулдаг — хандах эрхгүй үед ч сунгалтын query ажиллана. `getTaskById` нэрсийг тусдаа 2 query-ээр авдаг (`:423-426`) — join-оор нэгтгэж болно.
20. **Бага** — `unit/page.tsx:9-13`: `guard()` биш try/catch → **бүх** алдааг (DB алдаа ч) `/forbidden` руу чиглүүлнэ. `assigned/page.tsx:10`-д эрх шаардлагагүй тул `guard` утгагүй.
21. **Бага** — Pagination байхгүй: `getMyTasks/getAssignedByMe/getUnitTasks` (`:190-206, 237-257, 325-348`) бүх түүхийг ачаална; wide scope-д байгууллагын бүх даалгавар нэг хуудсанд.
22. **Бага** — `createTasks` (`:502`) `orgUnitId` = авагчийн одоогийн primary нэгж — ажилтан нэгж солиход хуучин даалгавар хуучин нэгжид үлдэнэ (нэгжийн удирдлага шинэ ажилтныхаа хуучин даалгаврыг харахгүй). Зориуд эсэх нь тодорхойгүй.
23. **Бага** — `AssignedTasksTabs.tsx:98-102`: "Хянах" табын тоо даалгаврын тоо, бусад таб batch-ын тоо — тоолох нэгж зөрүүтэй.
24. **Бага** — `UnitTaskStats.tsx:144, 156`: тогтмол 5 баганат grid (`grid-cols-[1fr_80px_100px_80px_80px]`) — гар утсанд багтахгүй (responsive байхгүй).

## 16. Уншсан файлууд
- [x] src/app/(app)/(guarded)/tasks/[id]/_components/TaskActions.tsx
- [x] src/app/(app)/(guarded)/tasks/[id]/page.tsx
- [x] src/app/(app)/(guarded)/tasks/assigned/_components/AssignedTasksTabs.tsx
- [x] src/app/(app)/(guarded)/tasks/assigned/_components/BatchList.tsx
- [x] src/app/(app)/(guarded)/tasks/assigned/page.tsx
- [x] src/app/(app)/(guarded)/tasks/my/_components/MyTasksTabs.tsx
- [x] src/app/(app)/(guarded)/tasks/my/page.tsx
- [x] src/app/(app)/(guarded)/tasks/new/_components/NewTaskForm.tsx
- [x] src/app/(app)/(guarded)/tasks/new/page.tsx
- [x] src/app/(app)/(guarded)/tasks/unit/_components/UnitTaskStats.tsx
- [x] src/app/(app)/(guarded)/tasks/unit/_components/UnitTasksTabs.tsx
- [x] src/app/(app)/(guarded)/tasks/unit/page.tsx
- [x] src/components/shared/OverdueModal.tsx
- [x] src/db/schema/tasks.ts
- [x] src/lib/validators/tasks.ts
- [x] src/server/actions/tasks.ts
