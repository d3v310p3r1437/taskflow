# Модуль: requests (Үйлчилгээний хүсэлт)

Нотолгоо: бүх `файл:мөр` нь `D:\taskflow` дотор. Код өөрчлөөгүй.

## 1. Зорилго
Ажилтан нэг хамт олондоо (өөр нэг ажилтан) үйлчилгээний хүсэлт (гарчиг, rich text агуулга, ач холбогдол, хавсралт) илгээж, хүлээн авагч нь хүсэлтийг нээж, "гүйцэтгэсэн" эсвэл "татгалзсан" гэж шийдвэрлэх 1:1 урсгал. Мөн гүйцэтгэлийн тайлан (org / unit / self хамрах хүрээтэй) байна.

## 2. Үйлдлүүд
- Хүсэлт үүсгэх (хүлээн авагч сонгох, ач холбогдол, rich text, зураг, 1+ файл хавсаргах) — `NewRequestForm.tsx:75-90`
- Ирсэн / илгээсэн жагсаалт, хайлт, төлөв/ач холбогдлоор шүүх — `RequestListClient.tsx:181-321`
- Хүсэлт нээх; хүлээн авагч нээхэд `new` → `in_progress` автоматаар — `service-requests.ts:368-381`
- Хүлээн авагч "Гүйцэтгэсэн" (тэмдэглэлтэй) / "Татгалзах" (шалтгаантай) — `RequestDetail.tsx:80-102`
- Хавсралт татах (зөвхөн хоёр тал) — `api/requests/attachments/[attachmentId]/route.ts`
- Тайлан: нийт/гүйцэтгэсэн/дуусаагүй/татгалзсан, дундаж хугацаа, сараар, ач холбогдлоор, ажилтнаар — `requests/report/*`
- Хүсэлтийг цуцлах / дахин хуваарилах / сэтгэгдэл бичих / засах: **байхгүй**.

## 3. Бизнесийн дүрмүүд
| # | Дүрэм | Байршил |
|---|---|---|
| 1 | Zod: title 1..255, body ≥1, assigneeId uuid, priority ∈ urgent/normal/low, attachments[] (fileUrl/fileName/fileType/fileSize зөвхөн `min(1)`/string) | `validators/service-requests.ts:4-15` |
| 2 | Өөртөө хүсэлт илгээх боломжгүй | `service-requests.ts:110-112` |
| 3 | Хүлээн авагч: өөр org-д/идэвхгүй/`activeProfileFilter` (чөлөөтэй/ажлаас гарсан) бол "олдсонгүй" | `service-requests.ts:115-129`, `lib/leave-guard.ts:31-34` |
| 4 | Хавсралтын `fileUrl` нь `/uploads/service-requests/{orgId}/attachments/` -оор эхлэх ёстой; таарахгүйг **чимээгүй** хасна | `service-requests.ts:154-157` |
| 5 | Хүсэлт + хавсралт нэг `db.transaction` | `service-requests.ts:138-170` |
| 6 | Гүйцэтгэх/татгалзах: зөвхөн `assigneeId === session.user.id`; `completed`/`rejected` төлөвт дахин үйлдэх боломжгүй | `:435-438`, `:511-514` |
| 7 | completionNote/rejectionReason 1..2000 заавал | `validators:17-23` |
| 8 | Харах эрх: requester эсвэл assignee; бусад (HR/admin ч) "Хандах эрхгүй" | `service-requests.ts:362-366` |
| 9 | Жагсаалт: "Ирсэн" дээр `new` эхэнд, дараа нь createdAt DESC | `:282-286` |
| 10 | Хавсралт upload: ≤20MB (UI/action), MIME allow-list: pdf, jpeg/png/webp, doc/docx, xls/xlsx, pptx; **magic byte шалгахгүй** (зөвхөн зурагт шалгана) | `service-request-file-upload.ts:8-20,64-68` |
| 11 | Зураг upload (агуулгад): ≤5MB, jpeg/png/webp/gif + magic bytes | `:36-55` |
| 12 | Тайлан хамрах хүрээ: `*`/`hr:read` → org; `hr:read:unit` → өөрийн нэгж+дэд нэгж (зөвхөн PRIMARY нэгжийн идэвхтэй хүн); бусад → self (assignee=би) | `:623-662` |
| 13 | "Гүйцэтгэсэн" = completed_at огнооноор (action-based), "Ирсэн" = created_at (cohort), "Татгалзсан" = rejected_at; "Дуусаагүй" = (new,in_progress) cohort | `:707-711` |
| 14 | Шийдвэрлэлт% = completedCohort / (receivedCohort − rejectedCohort) ×100, 1 орон; хуваагч ≤0 бол `null` | `:817,826-828` |
| 15 | Дундаж хугацаа = AVG(completed_at − created_at) мс, зөвхөн completed; UI-д <24ц бол цаг, өөрөөр өдөр | `:711`, `RequestMetricCards.tsx:4-8` |
| 16 | Огнооны шүүлт `::date` cast; sd/ed байхгүй бол `0001-01-01`/`9999-12-31` sentinel | `:667-671` |

## 4. Төлөвийн шилжилт
`new` → `in_progress` → `completed` | `rejected` (`schema/service-requests.ts:9-12`).
| Шилжилт | Хэн | Нөхцөл | Байршил |
|---|---|---|---|
| (үүсэх) → `new` | requester | assignee идэвхтэй, өөр хүн | `service-requests.ts:148` |
| `new` → `in_progress` | assignee (нээх үед автомат, GET-render дотор) | `isAssignee && status==="new"`; `read_at=now` | `:369-381` |
| `new`/`in_progress` → `completed` | assignee | completionNote заавал | `:435-444` |
| `new`/`in_progress` → `rejected` | assignee | rejectionReason заавал | `:511-520` |
| `completed`/`rejected` → * | **хэн ч үгүй** (терминал) | — | `:436,512` |
Анхаар: `new` → `completed/rejected` шууд (нээлгүйгээр) боломжтой — UI `canAct` нь `new`-д ч харуулдаг (`RequestDetail.tsx:76`). UPDATE-д `WHERE status IN (...)` guard **байхгүй** (§15-1).

## 5. Файлууд
- Routes: `src/app/(app)/(guarded)/requests/{page,new/page,[id]/page,report/page}.tsx`
- Components: `requests/_components/{AssigneeSelector,NewRequestForm,RequestDetail,RequestListClient}.tsx`; `requests/report/_components/{RequestByAssigneeTable,RequestMetricCards,RequestPriorityChart,RequestReportClient,RequestTrendChart}.tsx`
- API route: `src/app/api/requests/attachments/[attachmentId]/route.ts`
- Actions: `src/server/actions/service-requests.ts`, `src/server/actions/service-request-file-upload.ts`
- Validator: `src/lib/validators/service-requests.ts`
- Schema: `src/db/schema/service-requests.ts`
- Гадаад: `src/app/uploads/[...path]/route.ts`, `src/lib/storage/{index,local}.ts`, `src/lib/leave-guard.ts`, `src/lib/rbac/index.ts` (`getUnitScopeIds`, `getMyPermissions`), `src/lib/notify.ts`, `next.config.*:7-8`, `components/layout/sidebar.tsx:73,254`

## 6. Өгөгдлийн хүснэгтүүд (`schema/service-requests.ts`)
| Хүснэгт | Гол багана | FK / cascade | Индекс | org_id |
|---|---|---|---|---|
| `service_requests` | title varchar(255), body text, priority, status, read_at, completion_note, completed_at, rejection_reason, rejected_at | org CASCADE; requester/assignee → users **RESTRICT** | (org,assignee), (org,requester), status | тийм |
| `service_request_attachments` | request_id, file_url text, file_name, file_type, file_size varchar | request CASCADE, org CASCADE | — | тийм |
Статус/ач холбогдол нь varchar (DB CHECK/enum байхгүй) — Бага. Хүсэлтийг хэзээ ч устгадаггүй (hard delete байхгүй).

## 7. Server action / API route
| Нэр | Эрх | Org шүүлт | Tx | Revalidate |
|---|---|---|---|---|
| `createRequest` (`:97`) | session | assignee org+active; insert orgId | тийм | `/requests` |
| `getMyRequests` (`:206`), `getAssignedRequests` (`:249`) | session | тийм | — | — |
| `getUnreadRequestCount` (`:296`) | session | тийм | — | — |
| `getRequestById` (`:317`) | requester/assignee | тийм; **GET дотор UPDATE** | үгүй | `/requests`, `/requests/{id}` |
| `completeRequest` (`:408`), `rejectRequest` (`:484`) | assignee | SELECT-д org; **UPDATE-д зөвхөн id** (`:444`,`:520`) | үгүй | `/requests`, `/requests/{id}` |
| `getRequestReport` (`:614`) | session (scope-ийг эрхээр) | `organizationId` + assignee scope | — | — |
| `getOrgUsersForRequest` (`:847`) | session | тийм, өөрөөс бусад | — | — |
| `uploadServiceRequestImage/Attachment` (`service-request-file-upload.ts`) | session | зам `service-requests/{orgId}/...` | — | — |
| `GET /api/requests/attachments/[id]` | requester/assignee | `attachment.organizationId = users.org` | — | — |

## 8. Background / SSE / lazy
Байхгүй. Зөвхөн "lazy" төлөвийн шилжилт: хүлээн авагч хуудас нээхэд `new`→`in_progress` (`getRequestById`).

## 9. Мэдэгдэл
- Шинэ хүсэлт → assignee, type `service_request`, `/requests/{id}` — `service-requests.ts:176-184`
- Гүйцэтгэсэн → requester — `:453-461`
- Татгалзсан → requester — `:529-537`
- `new→in_progress` (нээсэн) үед requester-д мэдэгдэл **явахгүй**.
- Бүгд `void notify(...)`, actor нэр орсон. Audit log: `created/completed/rejected` (`:186-195,463-472,539-548`).
- Sidebar-ын уншаагүй тоо: `getUnreadRequestCount` → `sidebar.tsx:254`.

## 10. Үүрэг бүрийн эрх
| Үйлдэл | super-admin | org-admin | HR (`hr:read`) | Нэгжийн удирдлага (`hr:read:unit`) | Энгийн ажилтан |
|---|---|---|---|---|---|
| Хүсэлт илгээх | тийм | тийм | тийм | тийм | тийм |
| Өөрийн ирсэн/илгээсэн харах | тийм | тийм | тийм | тийм | тийм |
| Бусдын хүсэлт харах | **үгүй** | үгүй | үгүй | үгүй | үгүй |
| Гүйцэтгэх/татгалзах | зөвхөн assignee | ижил | ижил | ижил | assignee бол |
| Хавсралт татах (API) | зөвхөн хоёр тал | ижил | ижил | ижил | ижил |
| Тайлан | org | org (`hr:read` байвал) | org | unit | self |
Тайлангийн scope нь `hr:read`/`hr:read:unit` (HR эрх) дээр суурилсан — "requests"-д тусгай permission байхгүй.

## 11. Хэрэглэгчийн урсгалууд
1. **Илгээх**: `/requests/new` → `getOrgUsersForRequest` (өөрөөс бусад идэвхтэй) → `AssigneeSelector` (хайлт + нэгжийн шүүлт) → priority → RichTextEditor (зураг `uploadServiceRequestImage`) → файл нэмэх (`uploadServiceRequestAttachment` → `{url,fileName,fileType,fileSize}` client state-д) → "Илгээх" → `createRequest` → Zod → assignee шалгах → tx insert → notify+audit → `/requests/{id}`.
2. **Хүлээн авах**: `/requests` "Ирсэн" tab (шинэ нь тод+цэг) → `/requests/{id}` → `getRequestById` → `new`→`in_progress` → хавсралт `/api/requests/attachments/{id}`.
3. **Шийдвэрлэх**: "Гүйцэтгэсэн"/"Татгалзах" → modal, тэмдэглэл/шалтгаан заавал → action → status update → requester-д notify → `router.refresh()`.
4. **Тайлан**: `/requests/report` → `getRequestReport()` → огноо шүүх → client `getRequestReport({startDate,endDate})`.

## 12. Хуудаснууд
| Route | Зорилго | Өгөгдөл | Үйлдэл | Орох зам |
|---|---|---|---|---|
| `/requests` | Ирсэн/илгээсэн | `getAssignedRequests`, `getMyRequests` | шүүх, шинэ хүсэлт, тайлан | Sidebar |
| `/requests/new` | Шинэ хүсэлт | `getOrgUsersForRequest` | илгээх | "Шинэ хүсэлт" |
| `/requests/[id]` | Дэлгэрэнгүй | `getRequestById` | гүйцэтгэх/татгалзах, файл татах | Жагсаалт, notification |
| `/requests/report` | Тайлан | `getRequestReport` | огнооны шүүлт | "Тайлан" товч |
Алдаа: `[id]` → `notFound()` (`[id]/page.tsx:19`); тайлан → `/forbidden` (`report/page.tsx:16`) (гэхдээ энгийн ажилтанд self scope тул хэзээ ч forbidden биш).

## 13. Бусад модультай хамаарал
`notifications`, `audit`, `employee_profiles`/`leave-guard` (assignee-ийн ажлын төлөв), `rbac` (`hr:read`, `hr:read:unit`, `getUnitScopeIds`), `user_org_units/org_units/positions` (хүн сонгох, нэгжийн scope), `storage` + `/uploads` route, shared `RichTextEditor/RichTextContent/StatusBadge/DataCardField/EmptyState`, `recharts`.

## 14. Хэрэгжилтийн байдал
- Үүсгэх/харах/гүйцэтгэх/татгалзах/мэдэгдэл/тайлан: **ажиллана**.
- 20MB хавсралт: **ажиллахгүй** — `next.config:7-8` `bodySizeLimit: "6mb"` тул 6MB-аас том файл server action дээр буцна (UI "20MB хүртэл" гэж хэлдэг, `NewRequestForm.tsx:212`; `MAX_FILE_BYTES`, `service-request-file-upload.ts:8`).
- Цуцлах, дахин хуваарилах, хариу/сэтгэгдэл, хугацаа (due date), SLA, шилжүүлэх: **байхгүй**.
- Хавсралтыг хүсэлт үүсгэсний дараа нэмэх/устгах: **байхгүй**.

## 15. Анзаарсан асуудлууд
| # | Ач холбогдол | Асуудал | Байршил | Давтах зам |
|---|---|---|---|---|
| 1 | **Ноцтой** | Төлөвийн шилжилт race-prone: `SELECT status` → `UPDATE ... WHERE id` (status/assignee guard-гүй, tx/`FOR UPDATE` үгүй). Хоёр таб/давхар товшилтоор `completed`↔`rejected` давхар бичигдэж, notify хоёр удаа явна; терминал төлөв дараа нь дарагдана. | `service-requests.ts:422-444`, `498-520` | Нэг хүсэлтийг хоёр табаар зэрэг "Гүйцэтгэсэн"/"Татгалзах" |
| 2 | **Ноцтой** | Хавсралтын "хандалт хоёр талд" хязгаарлалт тойруулагдана: ижил файл `/uploads/service-requests/{orgId}/attachments/{uuid}.ext` замаар **org-ийн ямар ч нэвтэрсэн хэрэглэгчид** нээлттэй (хүсэлтийн тал эсэхийг шалгахгүй; зөвхөн org шалгана). `RequestAttachment.fileUrl` client-д буцдаг (`:52-58,383-389`). Тусгай API route-ийн хамгаалалт утгагүй болно. Мөн зураг (агуулгын) ч адил. UUID таамаглашгүй тул Дунд-Ноцтой. | `uploads/[...path]/route.ts:15,92-110`; `service-requests.ts:383-389` | Хүлээн авагч биш org-ийн хэрэглэгч URL-ыг мэдвэл татна |
| 3 | Дунд | Upload-ийн MIME нь зөвхөн `file.type` (клиентийн header); хавсралтад magic bytes шалгадаггүй (зургийн upload-д л байгаа). `.exe`-г `application/pdf` гэж зарлан хуулж болно. Өргөтгөл `file.name`-ээс (`local.ts:21`) тул `x.html`/`x.svg`-ээр хадгалагдана. | `service-request-file-upload.ts:57-82`; `lib/storage/local.ts:21-23` | `file.name="a.html"`, `type=application/pdf` |
| 4 | Дунд | Татах API нь `Content-Type`-ыг DB-ийн `file_type`-ээс авдаг, энэ нь `createRequest`-д **клиентээс** ирсэн (шалгаагүй) утга. Хэрэглэгч `fileType:"text/html"` бичиж болно. `Content-Disposition: attachment` байгаа тул browser render хийхгүй (хамгаалагдсан), гэвч `nosniff` header алга. `fileName`, `fileSize` ч клиентийн утга (хэмжээг хуурамчаар харуулна). | `service-requests.ts:158-167`; `api/.../route.ts:66-75`; `validators:9-14` | createRequest-д гараар `attachments:[...]` |
| 5 | Дунд | `createRequest` хавсралтын шалгалт нь зөвхөн `startsWith(prefix)`: файлын оршихуй, `..` (татах үед л блоклогдоно), давхардал, тоо хэмжээ хязгаар, өөр хүний upload хийсэн файлыг дахин хавсаргах — шалгахгүй. Хүчингүй нь **чимээгүй** хасагдаж хэрэглэгчид мэдэгдэхгүй. | `service-requests.ts:154-157` | `fileUrl` дурын prefix-тэй замтай |
| 6 | Дунд | Хэрэглэгч хавсралтаа remove хийсэн ч (`removeAttachment`) эсвэл хүсэлт илгээхгүй гарсан ч файл серверээс устахгүй (orphan; цэвэрлэгээний ажил алга). | `NewRequestForm.tsx:71-73`; `local.ts:30-34` | Файл хуулж, "x" дарж, илгээхгүй |
| 7 | Дунд | Хязгаарын зөрүү: UI/action 20MB, гэтэл `bodySizeLimit 6mb`. Үүнээс гадна `file.arrayBuffer()` бүтнээр санах ойд; татах route `readFile` бүтнээр (stream биш). | `next.config:7-8`; `service-request-file-upload.ts:8`; `api/.../route.ts:65` | 10MB PDF upload |
| 8 | Дунд | Тайлангийн огноо `createdAt::date` нь DB session timezone (ихэвчлэн UTC) дээр cast хийгдэнэ — Монголын (UTC+8) 00:00–08:00 цагийн хүсэлт өмнөх өдөрт тоологдоно; `TO_CHAR(..., 'YYYY-MM')` сарын төгсгөл/эхэнд буруу сард орно. | `service-requests.ts:675-686,707-711,742,753,764` | Сарын 1-нд өглөө үүссэн хүсэлт |
| 9 | Дунд | `getRequestReport` `startDate/endDate`-г Zod-гүй шууд `::date` cast хийнэ (параметрчилсэн тул injection биш); буруу формат бол 500 → ерөнхий "Тайлан авахад алдаа" (client дахь `result.ok` false нь чимээгүй). `sd > ed` шалгахгүй. | `:614-621,667-671`; `RequestReportClient.tsx:30-35` | `startDate="abc"` гар дуудалт |
| 10 | Дунд | Тайлан: `hr:read:unit` scope зөвхөн PRIMARY нэгжийн хүмүүсийг тоолно (хоёрдогч нэгжийн ажилтан алгасна); assignee-ээр шүүдэг тул тухайн нэгжийн хүмүүст ирсэн хүсэлтийн *илгээгчийн* үзүүлэлт харагдахгүй. Мөн "Дуусаагүй" нь `new`+`in_progress` хоёуланг нэгтгэж "Гүйцэтгэж буй" гэсэн шошготой (`RequestMetricCards.tsx:37`) — `new` нь гүйцэтгэж эхлээгүй. | `:639-658`, `:710` | — |
| 11 | Дунд | `getRequestById` нь GET-render дотор төлөв өөрчилдөг, мөн requester-д мэдэгдэл явуулдаггүй; prefetch/refresh-аар "нээсэн" болж болно. `read_at` нь "нээсэн" хугацаа гэдэг утгаар л (чиглэлтэй). | `:368-381` | Link prefetch / bot |
| 12 | Дунд | Хүлээн авагч дараа нь идэвхгүй/чөлөөнд орвол хүсэлт гацна (дахин хуваарилах, цуцлах арга алга; requester зөвхөн хүлээх). Мөн assignee чөлөөтэй үед "Хүлээн авагч олдсонгүй." гэсэн төөрөгдүүлэх алдаа (шалтгаан заагаагүй). | `:127-129`; FK `restrict` (`schema:37-40`) | Assignee чөлөөлөгдсөн |
| 13 | Дунд | Зөвхөн session шаардана (permission байхгүй); org-ийн бүх идэвхтэй ажилтны жагсаалт (нэр, зураг, нэгж) ямар ч ажилтанд буцна, нэгжийн хязгаар байхгүй. `CLAUDE.md`-ийн "requirePermission" дүрэмтэй зөрнө. | `service-requests.ts:847-888` | — |
| 14 | Бага | Төлөв/ач холбогдол `varchar` — DB-д CHECK/enum байхгүй; `index sr_status_idx` нь org-гүй (бага селективтэй). | `schema:43-44,57` | — |
| 15 | Бага | Шууд өнгө: диаграммд hex (`#ef4444`, `#6366f1`, `#94a3b8`, `#1e293b`, `#ffffff`, `#334155`, `#e2e8f0`, `#0f172a`, `#22c55e`, `#64748b`, `#94a3b8`), `bg-red-500 text-white` (ач холбогдлын сонголт, dark-гүй), `bg-black/50` overlay, `text-white` татгалзах товч. Theme token ашиглаагүй. | `RequestPriorityChart.tsx:20-24,45-48`; `RequestTrendChart.tsx:39-41,77-79`; `NewRequestForm.tsx:135-137`; `RequestDetail.tsx:254,292,319` | Dark theme |
| 16 | Бага | `formatBytes`, `PRIORITY_VARIANT/STATUS_VARIANT`, `PersonInfo` давхар бичигдсэн (RequestDetail/List/NewForm); `RequestTable` дотор `hidden sm:table-cell` нь `md:block` дотор тул утгагүй. | `RequestDetail.tsx:20-39`; `NewRequestForm.tsx:20-26`; `RequestListClient.tsx:117,120` | — |
| 17 | Бага | `getUnreadRequestCount`, `getRequestById` зэрэг нь бүх алдааг `catch {}` залгина (AuthError ч); `createRequest` алдааны шалтгааныг (DB алдаа) логлохгүй. | `:199,242,309-311,401` | — |
| 18 | Бага | `AssigneeSelector` dropdown: гар (keyboard) навигаци, aria-role (listbox) байхгүй; modal-д `role="dialog"`, focus trap, Escape байхгүй. | `AssigneeSelector.tsx:80-189`; `RequestDetail.tsx:253-326` | A11y |
| 19 | Бага | Dedupe/идемпотент байдал: давхар "Илгээх" дарвал (pending disabled боловч) ижил хүсэлт хоёр үүсэх боломж бага зэрэг; unique/idempotency key үгүй. | `NewRequestForm.tsx:228-235`; `service-requests.ts:138-150` | Хурдан давхар дарах |

## 16. Уншсан файлууд
- [x] src/app/(app)/(guarded)/requests/[id]/page.tsx
- [x] src/app/(app)/(guarded)/requests/_components/AssigneeSelector.tsx
- [x] src/app/(app)/(guarded)/requests/_components/NewRequestForm.tsx
- [x] src/app/(app)/(guarded)/requests/_components/RequestDetail.tsx
- [x] src/app/(app)/(guarded)/requests/_components/RequestListClient.tsx
- [x] src/app/(app)/(guarded)/requests/new/page.tsx
- [x] src/app/(app)/(guarded)/requests/page.tsx
- [x] src/app/(app)/(guarded)/requests/report/_components/RequestByAssigneeTable.tsx
- [x] src/app/(app)/(guarded)/requests/report/_components/RequestMetricCards.tsx
- [x] src/app/(app)/(guarded)/requests/report/_components/RequestPriorityChart.tsx
- [x] src/app/(app)/(guarded)/requests/report/_components/RequestReportClient.tsx
- [x] src/app/(app)/(guarded)/requests/report/_components/RequestTrendChart.tsx
- [x] src/app/(app)/(guarded)/requests/report/page.tsx
- [x] src/app/api/requests/attachments/[attachmentId]/route.ts
- [x] src/db/schema/service-requests.ts
- [x] src/lib/validators/service-requests.ts
- [x] src/server/actions/service-request-file-upload.ts
- [x] src/server/actions/service-requests.ts

Холбогдох гадаад: бүтэн уншсан `src/app/uploads/[...path]/route.ts`, `src/lib/storage/{index,local,types}.ts`; хэсэгчлэн: `src/lib/leave-guard.ts`, `src/lib/rbac/index.ts`, `src/lib/notify.ts`, `src/components/layout/sidebar.tsx`, `next.config.*`.
