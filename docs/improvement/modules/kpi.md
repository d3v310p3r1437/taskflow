# KPI модуль

## 1. Зорилго
Байгууллага ажилтны гүйцэтгэлийн зорилт (KPI)-ыг тодорхойлж, хамрах хүрээгээр (бүх ажилтан / албан тушаал / тодорхой ажилтан) оноож, сонгосон хугацаанд биелэлтийг тооцно. Биелэлт нь автомат (даалгавар, хурлын үүрэг, үйлчилгээний хүсэлт, тест, хуваарь зэрэг одоо байгаа эх сурвалжаас) эсвэл гараар оруулсан утгаас гарна. Жинтэй дундажаар нийт оноо, зэрэглэл (ногоон/шар/улаан) гаргаж, гүйцэтгэлийн үнэлгээний лавлагаанд ашиглагдана.

## 2. Үйлдлүүд
- Ажилтан: өөрийн KPI-г мөчлөг (сар/улирал/хагас жил/жил/тодорхой хугацаа) сонгож харах (`/kpi`).
- Удирдлага/HR: KPI тайлан — ажилтнаар нийт биелэлт, зэрэглэлийн тархалт (`/kpi/report`; хүрээ org/unit/self).
- `kpi:manage`: KPI тодорхойлолт үүсгэх, засах, идэвхжүүлэх/идэвхгүй болгох; manual KPI-д ажилтны бодит утгыг хугацаагаар оруулах (`/kpi/manage`).
- Устгах үйлдэл байхгүй (зөвхөн идэвхгүй болгоно).

## 3. Бизнесийн дүрмүүд
| Дүрэм | Байршил |
|---|---|
| Эх сурвалж: `auto` \| `manual`; нэгж: `percent` \| `count`; хүрээ: `position` \| `user` \| `all` | `src/db/schema/kpi.ts:8-15` |
| Нэр 1–255, тайлбар ≤1000, зорилт > 0, жин бүхэл 0–100, sortOrder ≥0 | `src/lib/validators/kpi.ts:11-21` |
| `auto` бол хүчинтэй `autoMetric` заавал | `src/lib/validators/kpi.ts:24-27` |
| `position`/`user` хүрээнд `scopeId` заавал | `src/lib/validators/kpi.ts:29-32` |
| Manual утга ≥ 0, огноо `yyyy-MM-dd` | `src/lib/validators/kpi.ts:6,37-44` |
| Хугацаа: ISO формат + `start <= end` (сервер) | `src/server/actions/kpi.ts:25-29` |
| Хүрээний бай (position/user) тухайн org-д байх ёстой | `src/server/actions/kpi.ts:551-566` |
| `auto` KPI-ийн нэгжийг метрикийн тодорхойлолтоос серверт дарж тогтооно (клиентийн unit-ийг үл тооно) | `src/server/actions/kpi.ts:569-576` |
| Хамаарах эсэх: user → scopeId=userId; position → primary албан тушаал = scopeId; all → үргэлж | `src/lib/kpi/compute.ts:43-51` |
| Primary албан тушаал: `user_org_units.is_primary=true`, `orgUnitId`-аар эрэмбэлээд эхнийх | `src/lib/kpi/compute.ts:132-144`, `:208-228`, `src/server/actions/kpi.ts:299-305` |
| Биелэлт % = actual/target×100, 0.1 нарийвчлалтай; target ≤0 эсвэл actual null бол null | `src/lib/kpi/compute.ts:77-78` |
| Manual утга оруулаагүй бол `hasValue=false`, actual=null | `src/lib/kpi/compute.ts:69-76` |
| Нийт оноо = жинтэй дундаж (зөвхөн биелэлттэй ба жин>0 KPI); Σжин=0 бол null. Жингийн нийлбэр 100 байхыг шаардахгүй (нормчилно) | `src/lib/kpi/compute.ts:96-105` |
| Зэрэглэл: ≥100 green, 80–99.9 amber, <80 red | `src/lib/kpi/metric-defs.ts:83-88` |
| Зөвхөн `is_active=true` тодорхойлолт тооцоонд орно | `src/lib/kpi/compute.ts:149-153`, `:232-236` |
| Manual утга нь (def, user, periodStart, periodEnd) яг тэнцүү хугацаагаар таарна | `src/lib/kpi/compute.ts:174-185`; UNIQUE `src/db/schema/kpi.ts:70` |
| Manual утга upsert (давхар оруулбал дарж бичнэ) | `src/server/actions/kpi.ts:312-327` |
| Manual утга зөвхөн `source=manual` KPI-д, тухайн org-ийн ажилтанд, хүрээ таарах үед | `src/server/actions/kpi.ts:283-310` |
| Автомат метрикүүд (7): task_completion (cohort created_at, цуцлагдсан хасах), task_count (closed_at), meeting_score (evaluated_at, AVG score), request_completed, request_rate (cohort, rejected хасах), quiz_avg (standard горим, quiz бүрийн хамгийн сайн %), attendance (is_day_off=false хуваарийн өдөр) | `src/lib/kpi/metric-defs.ts:26-69`, `src/lib/kpi/metrics.ts:39-192`, `:430-441` |
| Batch resolver: мөргүй хэрэглэгч → count=0, %=null (single-тэй ижил) | `src/lib/kpi/metrics.ts:405-422` |
| Тайлан: эрэмбэ totalScore буурахаар, null хамгийн доор; дундаж нь зөвхөн оноотой мөрөөр | `src/server/actions/kpi.ts:492-497` |
| Тайлангийн хүрээ: `*`/`hr:read`/`kpi:manage` → org; `hr:read:unit` → unit; бусад → self | `src/server/actions/kpi.ts:431-434` |
| Тайланд зөвхөн `employee_profiles.profile_status='active'` ажилтан (org/unit хүрээнд) | `src/server/actions/kpi.ts:460,467` |

## 4. Төлөвийн шилжилт
KPI тодорхойлолт: `is_active` true ↔ false (`kpi:manage`, нөхцөлгүй) — `src/server/actions/kpi.ts:220-252`. Өөр төлөвийн машин байхгүй.

## 5. Файлууд
- **Routes:** `src/app/(app)/(guarded)/kpi/page.tsx`, `kpi/report/page.tsx`, `kpi/manage/page.tsx`
- **Components:** `kpi/_components/MyKpiClient.tsx`, `kpi/_components/PeriodPicker.tsx`, `kpi/_components/grade.ts`, `kpi/manage/_components/KpiManageClient.tsx`, `kpi/report/_components/KpiReportClient.tsx`
- **Actions:** `src/server/actions/kpi.ts`
- **Validators:** `src/lib/validators/kpi.ts`
- **Schema:** `src/db/schema/kpi.ts`
- **Lib:** `src/lib/kpi/compute.ts`, `src/lib/kpi/metrics.ts`, `src/lib/kpi/metric-defs.ts`
- Холбогдох гадаад файл: `src/lib/rbac/index.ts`, `src/lib/utils/period.ts` (`computePeriodDates`), `src/lib/audit` (`writeAuditLog`), `src/components/layout/sidebar.tsx:167-174`, `src/lib/default-roles.ts:26`, `scripts/seed.ts:144,270`, `src/server/actions/performance-evaluations.ts`, `src/lib/okr/auto-progress.ts`.

## 6. Өгөгдлийн хүснэгтүүд
| Хүснэгт | Гол багана | FK / cascade | Unique | organization_id |
|---|---|---|---|---|
| `kpi_definitions` | name, description, source, auto_metric, unit, target_value (numeric), weight (int), scope_type, scope_id (FK-гүй uuid), is_active, sort_order, created_by | organization → cascade; created_by → users restrict | — | Тийм (`schema/kpi.ts:28`) |
| `kpi_values` | kpi_definition_id, user_id, period_start, period_end (date), actual_value (numeric), note, entered_by | definition → cascade; org → cascade; user → cascade; entered_by → restrict | `uq_kpi_value(kpi_definition_id, user_id, period_start, period_end)` | Тийм (`schema/kpi.ts:57`) |

Тэмдэглэл: `scope_id` нь polymorphic (position/user) тул FK байхгүй — албан тушаал/ажилтан устгагдвал dangling болно (`schema/kpi.ts:40`). `kpi_values`-д `updated_at` байхгүй (upsert үед хэзээ дарагдсан нь мэдэгдэхгүй; audit log-оор л мөшгинө).

## 7. Server action
| Action | Зорилго | Эрх | Org шүүлтүүр | Transaction | Revalidate |
|---|---|---|---|---|---|
| `getKpiScopeOptions` | Форм дахь албан тушаал/ажилтны жагсаалт | `getMyPermissions` дотор `*`/`kpi:manage`, эс бөгөөс хоосон (`:62-66`) | Тийм (`:73,78`) | — | — |
| `listKpiDefinitions` | Тодорхойлолтын жагсаалт + scope label | `requirePermission("kpi:manage")` (`:88`) | Defs тийм (`:94`); label-ийн position/user lookup-д org шүүлтүүргүй (`:103,106`) — id нь org-ийн defs-ээс гарсан тул бага эрсдэл | — | — |
| `createKpiDefinition` | Үүсгэх | `kpi:manage` (`:134`) | Тийм | Үгүй (нэг insert) | `/kpi/manage`, `/kpi` |
| `updateKpiDefinition` | Засах | `kpi:manage` (`:174`) | Тийм (`:185,195`) | Үгүй | `/kpi/manage`, `/kpi` |
| `setKpiDefinitionActive` | Идэвх toggle | `kpi:manage` (`:222`) | Тийм (`:228`) | Үгүй | `/kpi/manage`, `/kpi` |
| `enterKpiValue` | Manual утга upsert | `kpi:manage` (`:257`) | Тийм (def `:280`, user `:291`) | Үгүй (уншилт + нэг upsert) | `/kpi` |
| `getMyKpi` | Өөрийн KPI | `requireSession` (`:353`) | Тийм (compute) | — | — |
| `getKpiForUser` | Тодорхой ажилтны KPI | `*`/`kpi:manage`/`hr:read` эсвэл `hr:read:unit` (+нэгж шалгалт) эсвэл өөрөө (`:382-409`) | Тийм (`:395`) | — | — |
| `getKpiReport` | 3 түвшний тайлан | `requireSession` + permission-аар хүрээ (`:431-434`) | Тийм | — | — |

Бүх mutation `writeAuditLog`-ийг `void` хэлбэрээр дуудна (`:149,197,232,329`). `getKpiForUser` нь энэ модулийн UI-д ашиглагдаагүй (grep-ээр зөвхөн тодорхойлолт олдсон) — Шалгах: өөр газраас дуудагддаг эсэх (grep үр дүнд олдсонгүй).

## 8. Background / цагийн ажил
Байхгүй. Бүх тооцоо хүсэлт бүрт (on-demand) хийгдэнэ; snapshot хадгалахгүй (`schema/kpi.ts:22-23` "snapshot" гэж дурдсан ч хэрэгжээгүй).

## 9. Мэдэгдэл
`notify` дуудлага байхгүй. KPI үүсгэх/өөрчлөх, утга оруулахад ажилтанд мэдэгдэл очихгүй. Зөвхөн audit log.

## 10. Үүрэг бүрийн эрх
| Үйлдэл | super-admin | org-admin | HR (`hr:read`) | Нэгжийн удирдлага (`hr:read:unit`) | Энгийн ажилтан | Тест өгөгч |
|---|---|---|---|---|---|---|
| Миний KPI (`/kpi`) | ✓ | ✓ | ✓ | ✓ | ✓ | Шалгах боломжгүй (quiz-taker gate /quiz руу хумидаг тул орохгүй байх магадлалтай) |
| KPI тайлан org хүрээ | ✓ (`*`) | ✓ (`hr:read`,`kpi:manage`) | ✓ | — | — | — |
| KPI тайлан unit хүрээ | — | — | — | ✓ | — | — |
| KPI тайлан self (URL-аар) | — | — | — | — | ✓ (цэсэнд харагдахгүй) | — |
| Тодорхойлолт CRUD, manual утга | ✓ | ✓ (`kpi:manage`) | ✗ | ✗ | ✗ | ✗ |

Эрхийн key: `kpi:manage` (org-admin-д олгогдсон `src/lib/default-roles.ts:26`, `scripts/seed.ts:270`). Sidebar: `/kpi/report` anyPermission `hr:read`,`hr:read:unit`,`kpi:manage`; `/kpi/manage` `kpi:manage` (`src/components/layout/sidebar.tsx:170-172`).

## 11. Хэрэглэгчийн урсгалууд
**A. KPI тодорхойлох:** `/kpi/manage` → "Шинэ KPI" → DefinitionDialog (нэр, эх сурвалж, метрик/нэгж, зорилт, жин, эрэмбэ, хүрээ) → `createKpiDefinition` → Zod (`kpiDefinitionSchema`) → `requirePermission("kpi:manage")` → `buildDefinitionValues` (хүрээний бай org-д байгаа эсэх, auto-д unit-ийг метрикээс) → insert → audit → revalidate → `router.refresh()`.
**B. Manual утга оруулах:** "Гараар утга оруулах" → KPI, ажилтан, хугацаа (анхдагч: энэ сар), утга → `enterKpiValue` → Zod → эрх → def нь org-д, manual эсэх → ажилтан org-д → хүрээ таарах → upsert → audit → `/kpi` revalidate.
**C. Миний KPI:** `/kpi` → PeriodPicker автоматаар (анхдагч: одоогийн сар) `getMyKpi` дуудна → `computeUserKpi` (profile+primary position → идэвхтэй defs → хүрээ шүүлт → auto метрик бүр + manual утга) → нийт оноо карт + KPI карт.
**D. Тайлан:** `/kpi/report` → PeriodPicker → `getKpiReport` → хүрээ тодорхойлох → ажилтнууд → `computeUsersKpi` (batch, ≤8 query) → дүн, зэрэглэлийн bar chart, ажилтны хүснэгт/карт.

## 12. Хуудаснууд
| Route | Зорилго | Өгөгдөл | Үйлдэл | Харагдах | Орох зам |
|---|---|---|---|---|---|
| `/kpi` (`kpi/page.tsx`) | Миний KPI | Нийт биелэлт, KPI карт (зорилт, бодит, %, жин, progress) | Мөчлөг сонгох | Бүх нэвтэрсэн | Sidebar "Миний KPI" |
| `/kpi/report` (`kpi/report/page.tsx`) | KPI тайлан | Хүрээ, ажилтны тоо, дундаж, зэрэглэлийн chart, ажилтны жагсаалт | Мөчлөг сонгох | Хуудас gate-гүй; цэс `hr:read`/`hr:read:unit`/`kpi:manage` | Sidebar "KPI тайлан" |
| `/kpi/manage` (`kpi/manage/page.tsx`) | Тохиргоо | Тодорхойлолтын хүснэгт/карт | Шинэ, засах, идэвх toggle, manual утга | `kpi:manage` (`page.tsx:10-14` → `/forbidden`) | Sidebar "KPI тохиргоо" |

## 13. Бусад модультай хамаарал
- **Гүйцэтгэлийн үнэлгээ:** `computeUserKpi` + `src/lib/kpi/metrics.ts`-ийн stat helper-ууд үнэлгээний лавлагааны эх сурвалж (`src/server/actions/performance-evaluations.ts:16-17,174,210-213`; UI `evaluations/[id]/_components/EvaluationReferenceCards.tsx:271-279`).
- **OKR:** автомат KR нь `AUTO_METRICS`/`buildUsersMetricResolver`-ийг дахин ашиглана (`src/lib/okr/auto-progress.ts:20-21`, `OkrDialogs.tsx:20`).
- **Эх сурвалж модулиуд (уншина):** tasks, meetings (`meeting_assignment_targets`), service-requests, quiz (`quiz_attempts`,`quizzes.mode`), shift/schedule (`schedule_entries`), HR (`employee_profiles`), users/`user_org_units`, positions.
- **Audit log:** `writeAuditLog`.

## 14. Хэрэгжилтийн байдал
- Тодорхойлолт CRUD (устгалгүй), manual утга, миний KPI, 3 түвшний тайлан, batch тооцоо — **бүрэн**.
- Snapshot/хадгалсан утга — **орхисон** (schema-ийн тайлбарт дурдсан ч `computeUserKpi` үргэлж live тооцно).
- Manual утгын жагсаалт/засах/устгах UI — **дутуу** (оруулсан утгыг харах, түүх харах дэлгэц байхгүй; зөвхөн upsert dialog).
- Мэдэгдэл — **байхгүй**.
- `getKpiForUser` — тодорхойлогдсон боловч UI-д хэрэглээгүй (энэ модульд).

## 15. Анзаарсан асуудлууд
1. **[Дунд] Manual утга хугацаа яг таарахгүй бол харагдахгүй.** `compute.ts:181-182` `periodStart`/`periodEnd`-ийг яг тэнцүүгээр шүүнэ. Сараар оруулсан утга улирал/жилээр харахад "оруулаагүй" болж, жинтэй дундажаас унана. Давтах: manual KPI-д 2026-10-01..2026-10-31 утга оруулаад `/kpi`-д "Улирал 4" сонгох.
2. **[Дунд] Timezone (UTC+8) — `timestamptz::date`.** `metrics.ts:43-46,77,129-134,180` `closed_at::date`, `evaluated_at::date`, `created_at::date`, `submitted_at::date` нь DB session-ий TimeZone-оор (ихэвчлэн UTC) огноо болно. Улаанбаатарын 00:00–08:00 хооронд хаагдсан даалгавар өмнөх өдөрт/сард тоологдоно. Давтах: сарын 1-ний 07:00 (UB)-д даалгавар хаах → өмнөх сарын KPI-д орно. (DB TimeZone тохиргоог шалгах боломжгүй.)
3. **[Дунд] Нэгжийн хүрээ хэт өргөн байж болзошгүй.** `hr:read:unit` хүрээг `getUnitScopeIds` (`src/lib/rbac/index.ts:175-205`) — хэрэглэгчийн ХАРЬЯАЛАГДАХ бүх нэгж (зөвхөн менежер биш) + удам. Энгийн гишүүнд `hr:read:unit` олгогдвол хамт олныхоо KPI-г харна. Модулийн буруу биш ч хүрээ тодорхойлолтыг баталгаажуулах хэрэгтэй. `kpi.ts:400-409,453`.
4. **[Бага] Тайлангийн unit хүрээнд давхар мөр.** `kpi.ts:456` `userOrgUnits.isPrimary=true`-ээр join хийдэг; хэрэглэгч олон primary мөртэй бол давхардаж гарна (compute талд first-wins хийдэг ч энд distinct байхгүй). Давтах: нэг хэрэглэгчид 2 primary assignment.
5. **[Бага] Primary албан тушаал сонголт тогтворгүй утгатай.** `compute.ts:143`, `kpi.ts:303` — олон primary үед `orgUnitId` (uuid)-ээр эрэмбэлсэн эхнийхийг авна; бизнес утгагүй сонголт.
6. **[Бага] Toggle үр дүн шалгахгүй / confirm байхгүй.** `KpiManageClient.tsx:42-47` `setKpiDefinitionActive`-ийн `ok:false`-ийг үл тоож, toast/алдаа харуулахгүй; идэвхгүй болгох нь бүх ажилтны нийт оноог өөрчилдөг ч ConfirmDialog байхгүй.
7. **[Бага] Manual утга дарж бичихэд анхааруулгагүй.** `kpi.ts:324-327` upsert; dialog одоо байгаа утгыг харуулахгүй (`KpiManageClient.tsx:374-474`).
8. **[Бага] Хариу ирэх дарааллын race.** `MyKpiClient.tsx:16-23`, `KpiReportClient.tsx:41-48` — мөчлөгийг хурдан солиход хуучин хүсэлтийн хариу сүүлд ирвэл буруу хугацааны өгөгдөл харагдана (cancel/sequence шалгалтгүй).
9. **[Бага] Шууд бичигдсэн өнгө.** `KpiReportClient.tsx:30-34` (`#22c55e` г.м), `:151-156` (grid/tooltip hex, inline style); `grade.ts:5-16`, `KpiManageClient.tsx:57,109,152,307` palette class (CLAUDE.md-д түр зөвшөөрөгдсөн ч semantic token дутуу).
10. **[Бага] Форм нь react-hook-form/FormField конвенц ашиглахгүй.** `KpiManageClient.tsx:189-371` гар state + өөрийн `Field`; шилжүүлэгч ConfirmDialog, toast байхгүй.
11. **[Бага] Polymorphic `scope_id` FK-гүй.** `schema/kpi.ts:40` — position/user устсан бол KPI хэнд ч хамаарахгүй, label "Албан тушаал"/"Ажилтан" болж харагдана (`kpi.ts:118-119`).
12. **[Бага] Тайлангийн хуудас эрхийн gate-гүй.** `kpi/report/page.tsx` — эрхгүй ажилтан URL-аар орвол "self" хүрээ харагдана (өгөгдөл алдагдахгүй, UX зөрүү).
13. **[Бага] Хугацааны урт хязгааргүй.** `kpi.ts:27-29` — маш урт custom хугацаа (олон жил) өгвөл бүх эх сурвалжийг scan хийнэ (тайланд бүх ажилтнаар).
14. **[Бага] `KpiReportClient` дэх "ш" нэгж/текст монгол — асуудалгүй.** Монгол бус UI текст олдсонгүй ("KPI" нэр томьёо).

## 16. Уншсан файлууд
- [x] src/app/(app)/(guarded)/kpi/_components/MyKpiClient.tsx
- [x] src/app/(app)/(guarded)/kpi/_components/PeriodPicker.tsx
- [x] src/app/(app)/(guarded)/kpi/_components/grade.ts
- [x] src/app/(app)/(guarded)/kpi/manage/_components/KpiManageClient.tsx
- [x] src/app/(app)/(guarded)/kpi/manage/page.tsx
- [x] src/app/(app)/(guarded)/kpi/page.tsx
- [x] src/app/(app)/(guarded)/kpi/report/_components/KpiReportClient.tsx
- [x] src/app/(app)/(guarded)/kpi/report/page.tsx
- [x] src/db/schema/kpi.ts
- [x] src/lib/kpi/compute.ts
- [x] src/lib/kpi/metric-defs.ts
- [x] src/lib/kpi/metrics.ts
- [x] src/lib/validators/kpi.ts
- [x] src/server/actions/kpi.ts
