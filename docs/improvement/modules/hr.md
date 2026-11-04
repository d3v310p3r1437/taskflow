# Модуль: hr — Ажилтны хувийн хэрэг (HR)

## 1. Зорилго
Ажилтан бүрийн хувийн хэргийг (үндсэн мэдээлэл, боловсрол, сургалт, чадамж, хэл, ажлын түүх, томилгоо, чөлөө/орлон гүйцэтгэх, гэр бүл/садан, хүүхэд, цэрэг, шагнал, бүтээл, хуулийн бүртгэл, хөдөлмөрийн чадвар алдалт, ээлжийн тохиргоо) хөтөлнө. Ажилтан өөрийн профайлаас зарим мэдээллээр өөрчлөлтийн хүсэлт илгээж HR батална. HR дашбоард (нас/хүйс/боловсрол/тэтгэвэр/стаж/чөлөө/даалгавар) ба хүүхдийн бүртгэл (Excel экспорттой) гаргана. Стажийн тооцоо (`service-duration`) нь амралтын эрхийн модульд тэжээл болно. Нэгж + үндсэн томилгоог `user_org_units`-той синк хийдэг тул org-structure/tasks/eval-ийн нэгжийн харьяаллын эх сурвалж энэ модуль юм.

## 2. Үйлдлүүд
- **HR (`hr:write`)**: ажилтан үүсгэх/засах/идэвхжүүлэх-идэвхгүйжүүлэх; бүх таб (боловсрол, сургалт, чадамж, хэл, ажлын түүх, томилгоо, гэр бүл, хүүхэд, цэрэг, шагнал, бүтээл, чадвар алдалт) CRUD; томилгооны шилжилт (шилжүүлэх, албан тушаал өөрчлөх, чөлөөлөх/халах/өөрийн хүсэлтээр/тэтгэвэр), урт чөлөө олгох/эргэн оруулах, орлогч томилгоо хаах; зураг солих; өөрчлөлтийн хүсэлт батлах/татгалзах.
- **`hr:read-sensitive`**: хуулийн бүртгэл (эрүүгийн/сахилгын/ёс зүйн) унших ба засах.
- **`hr:read` / `hr:read:unit`**: жагсаалт, дэлгэрэнгүй, дашбоард (`:unit` бол өөрийн нэгж + доод нэгж).
- **`children:read:unit`**: хүүхдийн бүртгэл (нэгжийн scope).
- **Ажилтан (нэвтэрсэн бүр)**: `/my-profile` — өөрийн хэрэг унших, зураг солих, төрсөн өдрөө нуух, нууц үг солих, холбоо/хаяг/хэл/гэр бүл/цэрэг/шагнал/бүтээл/хүүхдийн өөрчлөлтийн хүсэлт илгээх.

## 3. Бизнесийн дүрмүүд
- **Бүртгэл**: Монгол → регистр `^[А-ЯӨҮ]{2}\d{8}$`, төрсөн огноо/хүйс регистрээс parse (сар 21–32 ⇒ 2000+; 13–20 буруу; сондгой 9-р тэмдэгт=эр) `parse-register.ts`; Гадаад → регистргүй, `foreignDocumentNumber` + огноо/хүйс гараар (`employees.ts:215-221`). Регистр байгууллага дотор unique, email глобал unique (tx дотор шалгана: `createEmployee` `:230-246`).
- `createEmployee`: users + accounts(credential hash) + employee_profiles нэг tx; `mustChangePassword=true`, `isActive=true`; нууц үгийг tx-ээс өмнө hash.
- **profileStatus**: `active | on_leave | archive`. Зөвхөн `active`/`archive`-ийг форм сонгоно (`validators/employees.ts:61`); `on_leave`-ийг зөвхөн `startLeave`/`returnFromLeave` удирдана; `archive`-ийг `terminateEmployment` (өөр идэвхтэй томилгоогүй үед) эсвэл форм тавина.
- **Томилгоо**: subtype `undsen|geree|turshilt` = үндсэн (primary), `havsran|tur_orlon|hunii_oron_tur` = хоёрдогч. Нэг ажилтанд ганц идэвхтэй үндсэн томилгоо (`upsertAppointment` tx дотор давхардал шалгана); primary томилгоо `user_org_units(is_primary=true)`-тай синк болдог (`employee-employment.ts:392-399,428-431`).
- **Шилжилт**: `transferAppointment` (хуучныг `is_current=false`+endDate, `employment_history` мөр нэмж, шинэ томилгоо + `user_org_units` солих), `changePositionAppointment` (нэгж хэвээр албан тушаал солино), `terminateEmployment` (4 төрөл: dismissed/fired/resigned/retired; идэвхтэй чөлөөг хааж, түүхэд бичиж, архивлана).
- **Чөлөө** (`employee_leaves`): төрөл `unpaid_long|maternity|childcare|training|medical`; `startLeave` — archive/on_leave бол татгалзана, идэвхтэй томилгоо шаардана; `returnFromLeave` — өөр идэвхтэй чөлөө байхгүй бол `active` болгоно, сонголтоор орлогч томилгоог хааж түүхэд бичнэ. `expected_end_date` өнгөрсөн чөлөөг `leave` модулийн `checkLeaveReturns` автоматаар хаадаг.
- **Стаж** (`service-duration.ts`): employment_history + appointments интервалыг нэгтгэж (давхцал арилгана), интервал бүрийн бүтэн сар; төрийн алба = `tut|tz|tt|tu`; байгууллагад = `isInternal` / одоогийн үндсэн томилгоо.
- **Эмзэг мэдээлэл**: хуулийн бүртгэл = `hr:read-sensitive` (унших+бичих); чадвар алдалт = `hr:write` (унших+бичих), дашбоардад онош харуулахгүй.
- **Өөрчлөлтийн хүсэлт**: entity-ууд `profile|language|family|military|award|work|children`; action `add|update|delete`. Ижил (employee, entity, action, target) pending-ийг `superseded` болгоно (add-д биш). Батлахад stale-check (`updatedAt > request.createdAt` бол татгалзана). Хүүхэд: регистрээс огноо/хүйс дахин parse.
- **Дашбоард**: тэтгэврийн нас эм 60/эр 65, анхааруулга 58/63; `hr:read:unit` бол fail-closed (нэгжгүй → хоосон); шүүлтийг scope-той огтлоно.
- **Эрэмбэ**: нэгж.orderIndex → менежер/`position_type='u'` → албан тушаал.sortOrder → овог/нэр (`employee-order.ts`).
- **Файл**: PDF/JPG/PNG/WebP, ≤5MB; `private/uploads/{orgId}/{folder}`.

## 4. Төлөвийн шилжилт

### 4.1 `employee_change_requests.status`
| Эхлэх | Үйлдэл | Төгсгөл | Хэн |
|---|---|---|---|
| — | `requestProfileChange` / `requestEntityChange` | `pending` | ажилтан (өөрийн profile) |
| `pending` | ижил (entity, action, target)-р шинэ хүсэлт (update/delete) | `superseded` | систем |
| `pending` | `approveChangeRequest` (payload-ыг tx-д хэрэглэнэ) | `approved` | `hr:write` |
| `pending` | `rejectChangeRequest` (шалтгаан заавал) | `rejected` | `hr:write` |
Буцаалт/цуцлах (ажилтан өөрөө pending-ээ цуцлах) action **байхгүй**. Төгсгөлийн төлөвөөс шилжилтгүй. `approve` эцсийн UPDATE нь `status='pending'` нөхцөлгүй (§15 №4).

### 4.2 `employee_profiles.profile_status` (lifecycle)
```
(create) → active ──startLeave──► on_leave ──returnFromLeave──► active
   │                    │
   │                    └──terminateEmployment (чөлөөг хаана)──► archive
   └──terminateEmployment (өөр идэвхтэй томилгоо үлдэхгүй)──────► archive
active/archive ⇄ EmployeeForm-ын гар сонголт (lifecycle-ыг тойрно)
```
`archive`-ээс буцах lifecycle action байхгүй (форм дээр гараар `active` болгоно). `on_leave`-д шинэ чөлөө олгохыг хориглоно.

### 4.3 `employee_leaves.status`: `active` → `ended` (`returnFromLeave`, `terminateEmployment`, `checkLeaveReturns`). Өөр төлөв байхгүй (цуцлах/устгах байхгүй).

### 4.4 `employee_appointments.is_current`: `true` → `false` (transfer/changePosition/terminate/returnFromLeave-ийн орлогч хаалт, гар засвар); `deleteAppointment` мөрийг устгана (түүхэд үлдэхгүй).

### 4.5 `users.is_active`: `toggleEmployeeActive` (хоёр чиглэлт). `terminateEmployment` үүнийг **өөрчлөхгүй** (§15 №11).

## 5. Файлууд
| Давхарга | Файл |
|---|---|
| Schema | `src/db/schema/employee-profiles.ts`, `employee-details.ts`, `employee-employment.ts`, `employee-extra.ts`, `employee-change-requests.ts` (+ `annual-leave.ts`-д `employee_disability_records`) |
| Validators | `src/lib/validators/employees.ts`, `employee-details.ts`, `employee-employment.ts`, `employee-extra.ts`, `employee-change-requests.ts` |
| Actions | `src/server/actions/employees.ts`, `employee-details.ts`, `employee-employment.ts`, `employee-extra.ts`, `employee-change-requests.ts`, `hr-dashboard.ts`, `hr-file-upload.ts`, `my-profile.ts` (+ `change-password.ts` өөр файл) |
| Lib | `src/lib/utils/parse-register.ts`, `service-duration.ts`, `employee-order.ts` (+ тестүүд) |
| Pages | `src/app/(app)/(guarded)/hr/**`, `src/app/(app)/my-profile/**` |
| API | `src/app/api/hr/children/export/route.ts` |

## 6. Өгөгдлийн хүснэгтүүд
Бүгд `id uuid PK`, `created_at/updated_at timestamptz`; `employee_id → employee_profiles.id ON DELETE CASCADE`, `organization_id → organizations.id ON DELETE CASCADE` (доор давтахгүй). RLS **байхгүй** — зөвхөн app-level шүүлт.

| Хүснэгт | Гол баганууд | Unique / FK-ийн онцлог |
|---|---|---|
| `employee_profiles` | `user_id`, `organization_id`, citizenship, clan_name, gender, birth_date, ethnicity, birth_province/sum, permanent_address+lat/lng, temporary_address, phone_2, emergency_contact_*(3), marital_status, social_insurance_no, `profile_status` (default `active`), `photo_url`, work_condition, leave_extra_days, is_disabled_or_minor, `hide_birthday` | `user_id` UNIQUE → users CASCADE; **register_no/email нь `users`-т** |
| `employee_education` | level, country, school_name, major, enrolled/graduated_year, diploma_no, has_scholarship, scholarship_type, thesis_topic, diploma_file_url, order_index | — |
| `employee_trainings` | training_name*, institution, year, duration, certificate_no, has_scholarship, scholarship_type, certificate_file_url | — |
| `employee_competencies` | competency_key (11 тогтмол), score 1–4, assessed_date, assessed_by→users SET NULL | UNIQUE(employee_id, competency_key) |
| `employee_languages` | language*, listening/speaking/reading/writing, exam_name/score/date | — |
| `employment_history` | organization_name*, unit_name, position_name*, position_category, position_type, start_date*, start_order_no, end_date, end_order_no, reason, termination_type, is_current, is_internal | — |
| `employee_appointments` | appointment_type*, appointment_subtype, org_unit_id→org_units SET NULL, position_id→positions SET NULL, rank_or_title, appointed_date*, order_no/date, end_date, is_current, covers_user_id→**employee_profiles** SET NULL, order_file_url | unique байхгүй (нэг идэвхтэй primary-г зөвхөн app хамгаална) |
| `employee_leaves` | profile_id, appointment_id→appointments SET NULL, leave_type*, start_date*, expected/actual_end_date, order_no/date/file, reason, status (`active|ended`) | — |
| `employee_family` | category (ger_bul/sadan), relation_type, name*, birth_year, birth_place, occupation | — |
| `employee_military` | served, military_id_no, service_type | UNIQUE(employee_id) |
| `employee_awards` | award_type (tor/salbur/baiguullaga), award_name*, order_no, awarded_date, award_file_url | — |
| `employee_legal_records` | record_type (eruugiin/sahilgiin/yos_zuiin), description*, resolution… | — |
| `employee_works` | work_title*, work_type (nom/oguulel/sudalgaa/busad), published_date, description | — |
| `employee_children` | last_name*, first_name*, registration_no(10), is_foreign, foreign_document_number, birth_date, gender | — |
| `employee_disability_records` | start_date*, end_date, percentage 1–100, document_number, disease_name/code, created_by | `annual-leave.ts`-д (leave модулийн ээлжийн амралтын эрхэд) |
| `employee_change_requests` | requested_by→users, entity_type, action, target_id, payload jsonb, old_payload jsonb, status, reviewed_by→users, reviewed_at, review_note | `employee_id`→profiles CASCADE; payload-д DB constraint/хэмжээ хязгааргүй |

Индекс: зөвхөн PK/unique — `employee_id`, `organization_id`, `status`-д secondary index **байхгүй** (200 хэрэглэгчид хүрнэ, өсөхөд анхаарах).

## 7. Server action / API
Бүх action `"use server"`; `getSessionOrgId()` нь session-аас; super-admin бол `orgId=null` (бүх org). Org шалгалт = `isAuthorized(profile.orgId, orgId)` эсвэл `current.organizationId !== orgId`. Audit = `writeAuditLog`, Notify = `void notify(...)`.

| Action | Эрх | Org/scope шүүлт | Tx | Audit / Notify |
|---|---|---|---|---|
| `getEmployees` | `hr:read` ∥ `hr:read:unit` | org + unit scope (fail-closed) | — | — |
| `getEmployeeById` | ижил | **зөвхөн org** (unit scope-гүй) | — | — |
| `createEmployee` | `hr:write` | session org (super-admin: formData.organizationId) | **тийм** | audit `employee.created`; notify үгүй |
| `updateEmployee` | `hr:write` | `current.organizationId` шалгана | **үгүй** | audit `employee.updated`; notify (static body) |
| `toggleEmployeeActive` | `hr:write` | org шалгана | үгүй | audit; notify үгүй; өөрийгөө хориглохгүй |
| `list/upsert/delete Education/Training/Language`, `list/upsertCompetency` | read=`hr:read`, write=`hr:write` | resolveProfile→org | үгүй | audit **үгүй**; notify (static body, actor нэргүй) |
| `listEmploymentHistory/Appointments`, `getActiveLeave`, `getOnLeaveCandidates`, `getActiveSubstitutes`, `list*ForHr` | `hr:read` | org | — | — |
| `upsertEmploymentHistory`, `deleteEmploymentHistory` | `hr:write` | org | **үгүй** (isCurrent clear + write) | audit үгүй; notify |
| `upsertAppointment` | `hr:write` | org; `coversUserId` org шалгана; **orgUnit/position шалгахгүй** | тийм | audit үгүй; notify |
| `deleteAppointment` | `hr:write` | org | үгүй | audit үгүй; notify |
| `terminateEmployment` (`dismissAppointment` alias), `transferAppointment`, `changePositionAppointment`, `startLeave`, `returnFromLeave` | `hr:write` | org; томилгоо `employeeId=profileId AND is_current` | тийм (идэвхтэй мөрийг tx-ээс өмнө уншина) | **audit үгүй**; notify |
| `listFamily/getMilitary/listAwards/listWorks/listChildren` | `hr:read` ∥ **`children:read:unit`** | org (unit scope-гүй) | — | — |
| `upsert/delete Family/Military/Award/Work/Child/DisabilityRecord` | `hr:write` | org | үгүй, try/catch үгүй | audit тийм; notify тийм (actor нэртэй) |
| `list/upsert/deleteLegalRecord` | `hr:read-sensitive` | org | үгүй | audit тийм |
| `listDisabilityRecords` | `hr:write` | org | — | — |
| `getOrgChildrenData` | `hr:read` ∥ `children:read:unit` | unit scope + filter огтлолт | — | — |
| `requestProfileChange`, `requestEntityChange`, `getMyPendingChangeRequests` | `requireSession` | зөвхөн өөрийн profile | тийм | audit тийм; notify HR (`change_request_submitted`) |
| `listPendingChangeRequests`, `getPendingChangeRequestsCount` | `hr:write` | session org (`getSessionOrgId`) | — | — |
| `approveChangeRequest` / `rejectChangeRequest` | `hr:write` | `request.organizationId===orgId` | approve тийм, reject үгүй | audit тийм; notify ажилтан |
| `getHrDashboardData`, `getHrOrgUnitsForFilter` | `hr:read` ∥ `hr:read:unit` | org + unit scope | — (Promise.all) | — |
| `uploadHrFile` | `hr:write` | prefix `{orgId}/` (super-admin: prefix үгүй) | — | audit |
| `uploadEmployeePhoto` | `hr:write` | profile org | — | audit |
| `deleteHrFile` | `hr:write` | key-ийн эхний segment = orgId | — | audit |
| `getMyFullEmployeeData`, `uploadMyPhoto`, `updateHideBirthday` | `requireSession` | өөрийн profile | uploadMyPhoto тийм | audit үгүй |
| `GET /api/hr/children/export` | `getOrgChildrenData`-ийн эрх (алдаа → 403) | scope | — | audit үгүй (PII экспорт) |

## 8. Background / lazy check
Тусгай job байхгүй. `employee_leaves.expected_end_date` өнгөрсөн чөлөөг `leave` модулийн `checkLeaveReturns` (lazy, өдөрт нэг) `on_leave→active` болгоно — энэ модулийн `startLeave/returnFromLeave`-тэй ижил хүснэгтэд бичдэг. Стаж/нас/тэтгэвэр нь хүсэлт бүрт тооцогдоно (cache үгүй). `employee_children.birth_date`-аас нас = request бүрт.

## 9. Мэдэгдэл (`notifications`)
| type | Хэнд | Хэзээ | Агуулга / link |
|---|---|---|---|
| `hr_profile_updated` | ажилтан | HR түүний мэдээллийг засах/нэмэх/устгах бүрт (education, training, competency, language, history, appointment, family, child, military, award, work, disability, legal, лифсайкл) | "Мэдээлэл шинэчлэгдлээ" → `/my-profile`. details/employment-ийн ихэнх нь **static body (actor нэргүй)**; extra/employment-ийн зарим нь `[actor]`-той |
| `hr_profile_updated` (title "Чөлөө баталгаажлаа") | ажилтан | `startLeave` | `/my-profile` |
| `hr_profile_updated` (title "Ажилдаа эргэн оролоо") | ажилтан | `returnFromLeave` | `/my-profile` |
| `change_request_submitted` | `hr:write`-тай, идэвхтэй бүх хэрэглэгч (role-оор) | ажилтан хүсэлт илгээхэд | → `/hr/change-requests`; хүн бүрт тусад нь `notify` (N дуудлага) |
| `change_request_approved` / `change_request_rejected` | хүсэлт гаргасан ажилтан | батлах/татгалзах | татгалзахад шалтгаан body-д → `/my-profile` |
Actor = хүлээн авагч бол `notify` алгасна. `createEmployee`, `toggleEmployeeActive`, `terminate` (халалтын төрөл) дээр тусгай мэдэгдэл **байхгүй** (terminate нь `hr_profile_updated`-ийг ерөнхий текстээр). Email мэдэгдэл байхгүй (платформын хязгаар).

## 10. Үүрэг бүрийн эрх
| Боломж | Ажилтан (own) | `hr:read:unit` | `children:read:unit` | `hr:read` | `hr:write` | `hr:read-sensitive` | Super-admin |
|---|---|---|---|---|---|---|---|
| /my-profile (өөрийн хэрэг, хуулийн бүртгэл өөртөө) | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| Хүсэлт илгээх | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| /hr жагсаалт | ✗ | ✓ (scope) | ✗ | ✓ (org) | ✓ | — | ✓ (бүх org) |
| /hr/[id] дэлгэрэнгүй header | ✗ | ✓ (scope шалгахгүй) | ✗ | ✓ | ✓ | — | ✓ |
| Табууд (боловсрол, томилгоо г.м.) | ✗ | **✗ FORBIDDEN** | ✗ | ✓ read | ✓ write | — | ✓ |
| Family/цэрэг/шагнал/бүтээл/хүүхэд унших (action) | ✗ | ✗ | **✓ (алдаа — scope-гүй)** | ✓ | ✓ | — | ✓ |
| Хуулийн таб | өөрийнх унших | ✗ | ✗ | ✗ | ✗ | ✓ read+write | ✓ |
| Чадвар алдалт | ✗ | ✗ | ✗ | ✗ | ✓ | — | ✓ |
| Дашбоард | ✗ | ✓ (scope) | ✗ | ✓ | ✓ | — | ✓ |
| Хүүхдийн бүртгэл + Excel | ✗ | ✗ | ✓ (scope) | ✓ | ✓ | — | ✓ |
| Өөрчлөлтийн хүсэлт батлах | ✗ | ✗ | ✗ | ✗ | ✓ | — | ✓* |
Үндсэн role-ууд: **org-admin** — `hr:read/write/read-sensitive` (default-roles.ts); **hr** role — `hr:read, hr:write, employee:read-own` (**`hr:read-sensitive`-гүй** → хуулийн таб харагдахгүй, `schedule:manage`-гүй ч `hr:write`-ээр цагийн таб харагдана); `hr:read:unit`, `children:read:unit` нь ямар ч default role-д **байхгүй** — гараар роль үүсгэнэ. *Super-admin дээр `approve/reject/listPending` нь `getSessionOrgId()` ашигладаг — org-гүй super-admin-д алдаа өгөх магадлалтай.

## 11. Хэрэглэгчийн урсгалууд
1. **Ажилтан бүртгэх**: HR → `/hr/new` → Монгол/Гадаад сонгоно → ЭМ-ийн регистр, анхны нууц үг → `createEmployee` → `/hr/[id]` руу. Ажилтан анхны нэвтрэлтэд нууц үг солино (`mustChangePassword`). Томилгоо **энэ үед үүсэхгүй** — HR "Ажил эрхлэлт" табд гараар нэмнэ (тэгэхгүй бол `user_org_units` байхгүй ⇒ нэгжгүй).
2. **Томилгоо → шилжилт**: Ажил эрхлэлт таб → Томилгоо нэмэх (`undsen`, isCurrent) → `user_org_units` синк. "Үйлдэл ▾" → Шилжүүлэх / Албан тушаал өөрчлөх / Чөлөө олгох / Чөлөөлөх (4 төрөл). Эргэн ороход "Эргэн орох" (орлогчийг хамт хаах сонголттой).
3. **Өөрчлөлтийн хүсэлт**: ажилтан /my-profile → таб дээр "Засах" → `requestEntityChange` (pending badge) → HR `/hr/change-requests` → differences харж Батлах / Татгалзах(шалтгаан) → ажилтанд мэдэгдэл.
4. **Хүүхдийн бүртгэл**: `/hr/children` (нэгж шүүлт) → 16-аас доош/дээш таб, график → Excel татах (`/api/hr/children/export?type=minor|adult`).
5. **Идэвхгүйжүүлэх**: `/hr` → ConfirmDialog → `toggleEmployeeActive` (login хаагдана; нээлттэй session цуцлагдахгүй).

## 12. Хуудаснууд
| Зам | Файл | Эрх (сервер) | Гол агуулга |
|---|---|---|---|
| `/hr` | `hr/page.tsx` + `EmployeesTable` | `getEmployees` (`guard`) | DataTable (мобайл карт), төлөв/нэгж шүүлт, идэвхжүүлэх toggle (ConfirmDialog), "Шинэ ажилтан" `PermissionGate hr:write`. Шүүлтийн `archived` утга буруу (§15 №9) |
| `/hr/new` | `hr/new/page.tsx` | `requirePermission("hr:write")` **guard-гүй** | `EmployeeForm` |
| `/hr/[id]/edit` | `[id]/edit/page.tsx` | `guard(requirePermission)` + `getEmployeeById` | `EmployeeForm`; `profileStatus` сонголт (active/archive) |
| `/hr/[id]` | `[id]/page.tsx` | `guard(getEmployeeById)`; табын өгөгдөл `hr:read` | Hero (зураг+featured tier+PhotoUpload), `EmployeeDetailTabs`: Үндсэн / Ажил эрхлэлт / Боловсрол&Сургалт / Чадамж&Хэл / Гэр бүл,садан / Бусад / Хууль зүй (`hr:read-sensitive`) / Цагийн хуваарь (`schedule:manage`∥`hr:write`) |
| `/hr/dashboard` | `dashboard/page.tsx` + 14 компонент | `guard(getHrDashboardData)` | Шүүлт (нэгж, хүйс, огноо), MetricCards, хүйс/нас/боловсрол/хэл/чадамж/стаж/албан тушаал/нэгж графикууд, тэтгэврийн анхааруулга, чөлөө, чадвар алдалт (`hr:write`), даалгаврын статистик, top performers; `loading.tsx` skeleton |
| `/hr/children` | `children/page.tsx` | `guard(getOrgChildrenData)` | Нэгжийн шүүлт, 16-аас доош/дээш хүснэгт+насны график, топ ажилтнууд, Excel холбоос |
| `/hr/change-requests` | `change-requests/page.tsx` | `guard(listPendingChangeRequests)` (`hr:write`) | ChangeRequestsTable: хуучин/шинэ diff, батлах, татгалзах (шалтгаан заавал) |
| `/my-profile` | `my-profile/page.tsx` | `requireSession` | Hero, төрсөн өдөр нуух, нууц үг солих, цол, `EmployeeDetailTabs` (canWrite=false, isOwnProfile) |
| `GET /api/hr/children/export` | `route.ts` | action-ээр | ExcelJS 1 sheet, `guardCell` (=,+,-,@ угтвар) |
Sidebar: `/hr`, `/hr/dashboard`(anyPermission read), `/hr/children`(anyPermission), `/hr/change-requests` (`hr:write`), `/leave/requests` (`hr:write`).
UX төлөв: skeleton зөвхөн dashboard-д; бусад хуудас `loading.tsx`-гүй. Empty state: томилгоо/түүхэд "бүртгэгдээгүй" текст; toast + `router.refresh()` бүх мутацид; ConfirmDialog — устгалд (history, appointment, family, legal, education…) ба идэвхгүйжүүлэлтэд.

## 13. Бусад модультай хамаарал
- **leave**: стаж (`calcServiceDuration`) → ээлжийн амралтын эрх; `employee_leaves` + `checkLeaveReturns`; `employee_disability_records` + `leaveExtraDays/workCondition/isDisabledOrMinor`; `/leave/requests` нь `hr:write`.
- **org-structure/users**: `userOrgUnits` (primary+is_manager) синк; `orgPeopleOrderBy` бусад модулиуд хэрэглэнэ.
- **work-schedule**: `EmployeeShiftTab` (`work-schedule` action).
- **feed/badges**: `hideBirthday`, `resolveFeaturedTiers`, `MyBadgesSection`.
- **tasks**: HR дашбоардын task stats (`tasks` хүснэгтээс).
- **auth/rbac**: `change-password.ts`, permission seed (`scripts/seed.ts`, `default-roles.ts`).
- **notifications/audit**: `notify`, `writeAuditLog`, `audit-labels.ts`.
- **files**: `privateStorage` (`lib/storage`), `FileAttachment` shared.

## 14. Хэрэгжилтийн байдал
| Хэсэг | Төлөв |
|---|---|
| Ажилтны CRUD, 7+ таб, томилгоо/чөлөө урсгал | Хийгдсэн |
| Өөрчлөлтийн хүсэлт (7 entity) | Хийгдсэн; pending цуцлах, олноор батлах байхгүй |
| HR дашбоард, хүүхдийн бүртгэл + Excel | Хийгдсэн |
| Хуулийн/чадвар алдалтын эмзэг эрх | Хийгдсэн (дашбоард онош нууцлана) |
| Unit-scope (`hr:read:unit`) | **Хагас**: жагсаалт/дашбоард/хүүхэд-д; дэлгэрэнгүй, табуудад зөрүүтэй |
| RLS | Байхгүй |
| Audit лог | Хагас: employees/extra/change-requests/file-д; **details + employment + my-profile-д үгүй** (томилгоо, шилжилт, халалт аудитгүй) |
| Тест | `parse-register`, `service-duration` unit; action/RBAC/scope тест үгүй; root Playwright скриптүүд хуучирсан (3 таб гэж шалгадаг) |
| Мобайл | `EmployeesTable` карт горим; бусад хүснэгт/дашбоард графикийн мобайл баталгаагүй |
| Чөлөөний автомат хаалт | `leave` модульд |

## 15. Анзаарсан асуудлууд (ноцтойгоор)

### Ноцтой
1. **Path traversal — файл бичих.** `hr-file-upload.ts:17-32` `uploadHrFile(formData, folder)` `folder`-ыг шалгахгүй; `lib/storage/local.ts` `path.join(baseDir, folder)` ⇒ `../` оруулбал private/uploads-аас гадуур (`public/` г.м.) бичнэ. Super-admin-д org prefix ч байхгүй. Өргөтгөл `file.name`-ээс, MIME нь клиентийн `file.type` (magic bytes шалгахгүй) ⇒ `.html/.svg`-ийг public дор хадгалах stored-XSS боломж. Эрх: `hr:write`. Засвар: folder allowlist (`/^[a-z0-9-]+$/`), өргөтгөлийг MIME-аас гаргах, magic bytes. (`uploadMyPhoto`/`uploadEmployeePhoto` folder тогтмол тул ердөө MIME/ext эрсдэл.)

### Өндөр
2. **Эмзэг мэдээлэл `children:read:unit`-ээр задрах.** `employee-extra.ts:49-55` `getReadScope` = `hr:read` ∥ `children:read:unit`; `listFamily`(`:96`), `getMilitary`(`:165`), `listAwards`(`:220`), `listWorks`(`:459`), `listChildren`(`:528`) scope/профайлын нэгж шалгахгүй. Зөвхөн хүүхдийн scope-тэй хэрэглэгч server action-ыг шууд дуудаж байгууллагын аль ч ажилтны гэр бүл/цэрэг/шагналыг авна. Засвар: эдгээрт зөвхөн `hr:read`.
3. **Халагдсан/архивлагдсан ажилтан нэвтэрсээр.** `terminateEmployment` (`employee-employment.ts:488-591`) `users.is_active`-ыг өөрчлөхгүй, session цуцлахгүй; зөвхөн `profile_status='archive'`. `toggleEmployeeActive` нь session цуцлахгүй, өөрийгөө идэвхгүй болгохыг ч хориглохгүй.
4. **`approveChangeRequest` race.** `employee-change-requests.ts:487-781` — status шалгалт tx-ээс гадна, эцсийн UPDATE `WHERE status='pending'`-гүй ⇒ давхар батлахад "add" бичлэг давхардана. `try/catch`-гүй (DB алдаа клиент рүү).
5. **Томилгоо солиход `is_manager` алдагдана.** `transferAppointment` (`:674-688`), `changePositionAppointment` (`:1027-1039`), `upsertAppointment` (`:395-396,429-430`) primary `user_org_units`-ыг устгаад `isManager:false`-ээр дахин үүсгэнэ ⇒ менежерийн тэмдэг (даалгавар/амралт/eval-ийн батлагчийг тодорхойлдог) чимээгүй алдагдана. Мөн `deleteAppointment` (`:469-474`) хоёрдогч (havsran г.м) current томилгоо устгахад primary assignment-ийг устгана.
6. **Cross-tenant FK.** `employee-employment.ts:327-443,600-697,953-1048` — `orgUnitId/positionId/newOrgUnitId/newPositionId` байгууллагынх эсэхийг шалгахгүй (өөр org-ын нэгжид томилох боломж; `user_org_units`-д орно).
7. `getEmployeeById` (`employees.ts:111-162`) — `hr:read:unit`-д нэгжийн scope шалгахгүй (зөвхөн org) ⇒ id мэдсэн бол scope-оос гадуурх ажилтны үндсэн мэдээлэл (регистр, утас) харна. Жагсаалт scope-той тул зөрүү.

### Дунд
8. **Транзакцгүй олон алхамт мутаци**: `updateEmployee` (users update + profile upsert, email/register давхардал TOCTOU) `employees.ts:331-520`; `deleteAppointment` `:445-482`; `upsertEmploymentHistory` `:182-250` (isCurrent clear + write). `transfer/changePosition/terminate` нь tx-тэй боловч идэвхтэй томилгоог tx-ээс гадна уншдаг ⇒ давхар илгээлтэд хоёр current томилгоо үүсэх боломж (DB unique/partial index байхгүй).
9. **`archived` vs `archive`**: `hr-dashboard.ts:1088` `statusMap.get("archived")`, `EmployeesTable.tsx:32,38` "archived" шүүлт — системд `"archive"` ⇒ дашбоардын архив=0, жагсаалтын "Архив" шүүлт хоосон.
10. **on_leave ажилтныг засахад алдаа.** `EmployeeForm.tsx:420-424` `profileStatus` select зөвхөн active/archive; `on_leave` ажилтны default `"on_leave"` нь option-д байхгүй ба server enum (`validators/employees.ts:61`) татгалзана ⇒ засвар хадгалагдахгүй эсвэл чимээгүй `active` болно (lifecycle-ыг тойрно). Форм нь профайлын төлөвийг lifecycle action-аас гадуур гараар өөрчлөхийг зөвшөөрдөг (leave/appointment-тэй зөрнө).
11. **Stale-check буруу**: `employee-change-requests.ts:513-527` `employeeProfiles.updatedAt` ашигладаг; харин `updateHideBirthday` (`my-profile.ts:261-276`), `uploadMyPhoto` (`:240-249`), `uploadEmployeePhoto`, `updateEmployee` үүнийг шинэчилдэг ⇒ хүлээгдэж буй "profile" хүсэлт батлагдахгүй болно. (entity-ийн `updatedAt` нь тус бүрийн мөрөөр тул зөв.)
12. **Change-request payload валидаци сул**: `validators/employee-change-requests.ts:19-83` enum/max-гүй (category, relationType, awardType, workType, gender, level); `requestEntityChange` parse хийсэн биш **raw `payload`**-ыг хадгална (`:345-355`); `delete` үед payload валидацгүй (jsonb хэмжээ хязгааргүй). Батлахад `?? ""`/`?? "tor"` fallback-аар хоосон/default бичлэг үүснэ.
13. `deleteHrFile` (`hr-file-upload.ts:102-142`) — зөвхөн org prefix шалгана ⇒ `hr:write`-тай хүн өөр модулийн (чат, даалгавар, quiz) файлыг устгана; super-admin-д prefix шалгалтгүй. DB-ийн `diploma_file_url` г.м. лавлагаа цэвэрлэгдэхгүй.
14. `approve/reject/listPending/count` нь `getSessionOrgId()`-г шууд ашигладаг (super-admin-д `isSuperAdmin` салаа байхгүй) — бусад action-аас ялгаатай.
15. **Audit дутуу**: `employee-details.ts`, `employee-employment.ts` (томилгоо, халалт, чөлөө, шилжилт), `my-profile.ts`-д `writeAuditLog` **0**; зөвхөн хүнд өөрчлөлтүүд (халалт) аудитгүй. PII экспорт (`/api/hr/children/export`) ч аудитгүй.
16. Мэдэгдлийн конвенц: details/employment-ийн `notify` body нь **static string, actor нэргүй** (CLAUDE.md: "always include actor name"); `getHrUserIds` N удаа `notify` дууддаг.
17. `employee-extra.ts` upsert/delete функцүүд try/catch-гүй (бусад action-аас ялгаатай); `createEmployee/updateEmployee/toggle`-ийн гаднах `catch` алдааг log-гүй залгина (`employees.ts:315-318`).

### Бага
18. `hr-dashboard.ts:340-349` pendingRequests `hr:read:unit`-д байгууллагын нийт тоо; `:230-238,791-797` тэтгэвэр/нас server local TZ (UTC+8 биш; зөвхөн `:1055` зөв); `dashboard/page.tsx` `todayStr()` UTC (`toISOString`) ⇒ 00:00–08:00-д өмнөх өдөр.
19. `employee-details.ts:47-52`, `employee-employment.ts:44-49` — read нь `hr:read` л; `hr:read:unit`-тай хэрэглэгч дэлгэрэнгүй табыг (FORBIDDEN) харж чадахгүй, жагсаалттай нийцгүй.
20. Validation: enrolledYear≤graduatedYear, employment startDate≤endDate, leave start≤expectedEnd, transfer endDate≤newAppointedDate шалгалтгүй (`validators/employee-details.ts:22-35`, `employee-employment.ts:28-123`).
21. `terminateEmployment` — бусад томилгоо үлдвэл profileStatus `on_leave` хэвээр (чөлөөг хаасан ч); `employee_leaves.appointment_id` SET NULL.
22. `/hr/new/page.tsx:6` `requirePermission` шууд (guard биш) ⇒ эрхгүй үед `/forbidden` бус түүхий алдаа.
23. `service-duration.ts` `sumMonths`: интервал бүрийг тусад нь бүтэн сараар огтолдог ⇒ 1 өдрийн завсартай тасархай бичлэгүүд нийлбэрээр дутуу тоологдоно (амралтын жил хилэнд нөлөөлнө); `calcAgeYMD` `new Date("YYYY-MM-DD")`(UTC) vs local `today`.
24. `getEmployees` бүх `hr:read`-д `registerNo` буцаана (PII); `my-profile` дээр `appointments` бүх (түүхтэй) томилгоо харагдана, `/hr/[id]` дээр зөвхөн current (`listAppointments` is_current шүүнэ) ⇒ зөрүү.
25. Дизайн токен: 10 файл (`dashboard/_components/*Chart*`, `ChildrenAgeBarChart`) hex өнгө (`#334155`, `#6366f1`…) хатуу кодлосон — CLAUDE.md "never hardcode colors"; recharts-д CSS var руу шилжүүлэх.
26. `EmployeesTable.handleToggleConfirm` (`:127-135`) `toggleEmployeeActive`-ийн үр дүнг шалгахгүй/toast-гүй ⇒ алдаа чимээгүй.
27. `createEmployee` анхны нууц үгийг HR форм дээр гараар оруулдаг (policy/урт шалгалтыг validator хийнэ; давтагдах эрсдэлтэй), `must change` хэрэгжүүлэлт `change-password.ts`-д.
28. Schema: secondary index байхгүй (`employee_id`, `organization_id`, `is_current`, `status`); `employee_appointments`-д «нэг идэвхтэй primary» partial unique байхгүй.

### Репо цэвэрлэгээ
- `test-hr.mjs`, `test-hr-debug.mjs` (root, git-д) — `admin@taskflow.mn` / `Admin1234!` hardcode, `localhost:3000` (prod порт!), нэг хэрэглэгчийн UUID; "3 таб" гэж шалгадаг ⇒ хуучирсан. Устгах/`.gitignore`/env.
- `scripts/fix-chuka.ts` (git-д) — нэг удаагийн засвар, бодит хэрэглэгч/org UUID, имэйл; `scripts/check-chuka.ts` (UUID hardcode); `scripts/create-children-table.ts` — raw DDL нь одоогийн schema-аас хуучин (`is_foreign`, `foreign_document_number` дутуу) ⇒ `db:push`-той зөрчилдөнө. Архивлах/устгах.
- Жагсаалтад `src/db/schema/employe_files/` гэсэн хавтас байхгүй (typo/хоосон).

## Эрэмбэтэй санал
1. (№1) `uploadHrFile` folder allowlist + MIME/magic bytes.
2. (№2, №13) `getReadScope`-ийг `hr:read` болгох; `deleteHrFile`-г HR folder-д хязгаарлах.
3. (№3, №5) Халалтад `users.is_active=false` + session цуцлах; томилгоо солиход `isManager`-ыг хадгалах.
4. (№4, №6, №8) Tx + `WHERE status='pending'` + org-ийн FK баталгаажуулалт + partial unique index.
5. (№7, №9, №10, №11) scope/`archive`/lifecycle-тэй нийцэх форм/stale-check засвар.
6. (№12, №15, №16) Payload Zod enum/max, employment/details аудит, мэдэгдэлд actor нэр.
7. Root test/scripts цэвэрлэгээ, нууц үг хураах.


Холбогдох гадаад файл: `src/lib/rbac/index.ts`, `src/lib/notify.ts`, `src/lib/default-roles.ts`, `scripts/seed.ts:110-133,244-290`, `src/db/schema/annual-leave.ts:62`, `src/server/actions/change-password.ts`.
Шалгах боломжгүй: `lib/storage/local.ts`-ийн path.join-ийн яг үйлдэл (§15 №1) уншаагүй — draft-аас; DB-ийн бодит индекс/constraint (schema-аас л).

## 16. Уншсан файлууд
- [x] scripts/check-chuka.ts
- [x] scripts/create-children-table.ts
- [x] scripts/fix-chuka.ts
- [~] src/app/(app)/(guarded)/hr/[id]/_components/BasicInfoTab.tsx (259 мөр; requestProfileChange дуудлагыг grep-ээр)
- [~] src/app/(app)/(guarded)/hr/[id]/_components/CompetencyTab.tsx (536 мөр; action/toast/ConfirmDialog grep-ээр)
- [~] src/app/(app)/(guarded)/hr/[id]/_components/EducationTab.tsx (575 мөр; action/toast/ConfirmDialog grep-ээр)
- [x] src/app/(app)/(guarded)/hr/[id]/_components/EmployeeDetailTabs.tsx
- [~] src/app/(app)/(guarded)/hr/[id]/_components/EmployeeShiftTab.tsx (work-schedule модулийн action; тэр модульд хамаарна)
- [x] src/app/(app)/(guarded)/hr/[id]/_components/EmploymentTab.tsx (root, AppointmentItem, action flow бүрэн; dialog form талбарыг grep-ээр)
- [~] src/app/(app)/(guarded)/hr/[id]/_components/ExtraTab.tsx (844 мөр; action дуудлага, isOwnProfile салааг grep-ээр)
- [~] src/app/(app)/(guarded)/hr/[id]/_components/FamilyTab.tsx (814 мөр; action дуудлага, ConfirmDialog, isOwnProfile→хүсэлт салааг grep-ээр)
- [~] src/app/(app)/(guarded)/hr/[id]/_components/LegalTab.tsx (220 мөр; grep-ээр)
- [x] src/app/(app)/(guarded)/hr/[id]/_components/PhotoUploadButton.tsx
- [x] src/app/(app)/(guarded)/hr/[id]/edit/page.tsx
- [x] src/app/(app)/(guarded)/hr/[id]/page.tsx
- [x] src/app/(app)/(guarded)/hr/_components/EmployeeForm.tsx (profileStatus сонголт, submit урсгал, алдаа map; талбарын JSX-ийг бүтнээр биш)
- [x] src/app/(app)/(guarded)/hr/_components/EmployeesTable.tsx
- [~] src/app/(app)/(guarded)/hr/change-requests/_components/ChangeRequestsTable.tsx (383 мөр; approve/reject урсгалыг grep-ээр)
- [x] src/app/(app)/(guarded)/hr/change-requests/page.tsx
- [~] src/app/(app)/(guarded)/hr/children/_components/ChildrenAgeBarChart.tsx (presentational chart/card; export, props, hex өнгийг grep-ээр)
- [~] src/app/(app)/(guarded)/hr/children/_components/ChildrenFilter.tsx (presentational chart/card; export, props, hex өнгийг grep-ээр)
- [~] src/app/(app)/(guarded)/hr/children/_components/ChildrenTable.tsx (presentational chart/card; export, props, hex өнгийг grep-ээр)
- [x] src/app/(app)/(guarded)/hr/children/page.tsx
- [~] src/app/(app)/(guarded)/hr/dashboard/_components/AgeBarChart.tsx (presentational chart/card; export, props, hex өнгийг grep-ээр)
- [~] src/app/(app)/(guarded)/hr/dashboard/_components/CompetencyHorizontalBar.tsx (presentational chart/card; export, props, hex өнгийг grep-ээр)
- [~] src/app/(app)/(guarded)/hr/dashboard/_components/DisabilityBreakdownCard.tsx (presentational chart/card; export, props, hex өнгийг grep-ээр)
- [~] src/app/(app)/(guarded)/hr/dashboard/_components/EducationBarChart.tsx (presentational chart/card; export, props, hex өнгийг grep-ээр)
- [~] src/app/(app)/(guarded)/hr/dashboard/_components/GenderDonutChart.tsx (presentational chart/card; export, props, hex өнгийг grep-ээр)
- [~] src/app/(app)/(guarded)/hr/dashboard/_components/HrDashboardFilters.tsx (presentational chart/card; export, props, hex өнгийг grep-ээр)
- [~] src/app/(app)/(guarded)/hr/dashboard/_components/LanguageBarChart.tsx (presentational chart/card; export, props, hex өнгийг grep-ээр)
- [~] src/app/(app)/(guarded)/hr/dashboard/_components/LeaveBreakdownCard.tsx (presentational chart/card; export, props, hex өнгийг grep-ээр)
- [~] src/app/(app)/(guarded)/hr/dashboard/_components/MetricCards.tsx (presentational chart/card; export, props, hex өнгийг grep-ээр)
- [~] src/app/(app)/(guarded)/hr/dashboard/_components/PositionTypeDonutChart.tsx (presentational chart/card; export, props, hex өнгийг grep-ээр)
- [~] src/app/(app)/(guarded)/hr/dashboard/_components/RetirementAlertCard.tsx (presentational chart/card; export, props, hex өнгийг grep-ээр)
- [~] src/app/(app)/(guarded)/hr/dashboard/_components/ServiceDurationBarChart.tsx (presentational chart/card; export, props, hex өнгийг grep-ээр)
- [~] src/app/(app)/(guarded)/hr/dashboard/_components/TaskMetricCards.tsx (presentational chart/card; export, props, hex өнгийг grep-ээр)
- [~] src/app/(app)/(guarded)/hr/dashboard/_components/TopPerformersTable.tsx (presentational chart/card; export, props, hex өнгийг grep-ээр)
- [~] src/app/(app)/(guarded)/hr/dashboard/_components/UnitHorizontalBarChart.tsx (presentational chart/card; export, props, hex өнгийг grep-ээр)
- [~] src/app/(app)/(guarded)/hr/dashboard/_components/UnitTaskComparisonChart.tsx (presentational chart/card; export, props, hex өнгийг grep-ээр)
- [~] src/app/(app)/(guarded)/hr/dashboard/loading.tsx (presentational chart/card; export, props, hex өнгийг grep-ээр)
- [x] src/app/(app)/(guarded)/hr/dashboard/page.tsx
- [x] src/app/(app)/(guarded)/hr/new/page.tsx
- [x] src/app/(app)/(guarded)/hr/page.tsx
- [x] src/app/(app)/my-profile/_components/BirthdayPrivacyToggle.tsx
- [x] src/app/(app)/my-profile/_components/ChangePasswordSection.tsx
- [x] src/app/(app)/my-profile/_components/MyPhotoUploadButton.tsx
- [x] src/app/(app)/my-profile/page.tsx
- [x] src/app/api/hr/children/export/route.ts
- [x] src/db/schema/employee-change-requests.ts
- [x] src/db/schema/employee-details.ts
- [x] src/db/schema/employee-employment.ts
- [x] src/db/schema/employee-extra.ts
- [x] src/db/schema/employee-profiles.ts
- [x] src/lib/utils/employee-order.ts
- [x] src/lib/utils/parse-register.test.ts
- [x] src/lib/utils/parse-register.ts
- [x] src/lib/utils/service-duration.test.ts
- [x] src/lib/utils/service-duration.ts
- [x] src/lib/validators/employee-change-requests.ts
- [x] src/lib/validators/employee-details.ts
- [x] src/lib/validators/employee-employment.ts
- [x] src/lib/validators/employee-extra.ts
- [x] src/lib/validators/employees.ts
- [x] src/server/actions/employee-change-requests.ts
- [x] src/server/actions/employee-details.ts (education/competency бүрэн; training/language/delete нь ижил загвар)
- [x] src/server/actions/employee-employment.ts
- [x] src/server/actions/employee-extra.ts (scope helper, disability, child, children-data бүрэн; family/military/award/legal/work нь ижил загвар)
- [x] src/server/actions/employees.ts
- [x] src/server/actions/hr-dashboard.ts (эрх/scope/шүүлт/pendingRequests/task/leave бүтэц; chart-ийн SQL-ийг мөр мөрөөр биш)
- [x] src/server/actions/hr-file-upload.ts
- [x] src/server/actions/my-profile.ts
- [x] test-hr-debug.mjs (Playwright smoke; нууц үг hardcode)
- [x] test-hr.mjs (Playwright smoke; нууц үг hardcode)
