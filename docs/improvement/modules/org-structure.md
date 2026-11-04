# Модуль: org-structure (байгууллага, нэгж, нэгжийн төрөл, албан тушаал, хэрэглэгч, branding)

> Эх сурвалж: `docs/improvement/modules/_files/org-structure.txt` (48 файл). Код өөрчлөөгүй, зөвхөн уншсан. Мөрийн дугаар уншсан үеийн төлөвөөр. shadcn/UI хэсгийг гүйцэд уншаагүй ([~]).

## 1. Зорилго
Multi-tenant суурь: байгууллага бүртгэх (category, brand_color, logo), нэгжийн шатлал (org_units + байгууллага тус бүрийн unit_types), албан тушаалын сан (positions), хэрэглэгчийн бүртгэл (users + user_org_units + роль). Бусад бүх модуль (HR, meetings, KPI...) энд байгаа org/unit/position/user-ийг лавлана.

## 2. Үйлдлүүд ба эрх
| Объект | Үйлдэл → эрх | Файл |
|---|---|---|
| Байгууллага | жагсаалт/дэлгэрэнгүй `organizations:list`; үүсгэх `:create`; засах `:update`; идэвх `:toggle` | `server/actions/organizations.ts:32-250` |
| Нэгж | `units:list/create/update/toggle/delete`; зөөх (↑↓) `units:update` | `server/actions/org-units.ts` |
| Нэгжийн төрөл | `unit-types:list/create/update/delete`; зөөх, идэвх = `update` | `server/actions/unit-types.ts` |
| Албан тушаал | `positions:list/create/update/delete`; зөөх = `update` | `server/actions/positions.ts` |
| Хэрэглэгч | `users:list/create/update/toggle`; нууц үг шинэчлэх = `users:update` | `server/actions/users.ts` |
- Super-admin бүх org-д ажиллана; бусад нь `getSessionOrgId()`-ээр өөрийн org. Org-ийн шалгалт action бүрт гараар (`assertOrg`), RLS байхгүй.
- Org үүсгэхэд автоматаар: default unit types (Газ/Хэлтэс/Алба/Баг — `lib/unit-types-defaults.ts`), default роль, баярын өдөр, badge seed (`organizations.ts:126-135`).

## 3. Бизнесийн дүрмүүд
| # | Дүрэм | Байршил |
|---|---|---|
| R1 | Org: `slug` unique; нэрээс `slugify` | `validators/organizations.ts:28-36` |
| R2 | Org category enum 9 утга (ТУТ/ТЗ/ТТ/ТҮ/хувийн/ТӨБ/ТББ/ОУ/бусад); төрийн 4 нь `GOVERNMENT_ORG_CATEGORIES` | `db/schema/organizations.ts:3-24` |
| R3 | Нэгж идэвхгүй болгоход БҮХ үр удам cascade идэвхгүй; идэвхжүүлэхэд зөвхөн өөрөө | `org-units.ts:247-293` |
| R4 | Нэгж устгах: дэд нэгжтэй бол хориглоно; хэрэглэгчийн `user_org_units` FK cascade-аар устана | `org-units.ts:351-389`; `db/schema/users.ts:45` |
| R5 | Зөөх = ах дүү нэгжтэй `order_index` солих (tx дотор) | `org-units.ts:296-348` |
| R6 | Нэгжийн төрөл устгах: ашиглаж буй нэгж байвал хориглоно (FK set null-д найдахгүй) | `unit-types.ts:145-166` |
| R7 | Албан тушаал устгах: `user_org_units`-д хавсаргасан бол хориглоно (тоо буцаана) | `positions.ts:264-306` |
| R8 | Албан тушаал `org_unit_id` (set null), `position_type`, `sort_order` нэмэлт талбартай | `db/schema/organizations.ts:78-92` |
| R9 | Хэрэглэгч: email глобал unique (Better-Auth); register org дотор unique, гадаад иргэнд null | `users.ts:164-199`; `db/schema/users.ts:29` |
| R10 | Монгол иргэн: register `^[А-ЯӨҮ]{2}[0-9]{8}$`, төрсөн огноо/хүйс register-ээс; гадаад: birthDate+gender заавал | `validators/users.ts:5-52` |
| R11 | Анхны нууц үг ≥8; admin нууц үг шинэчлэхэд түр нууц үг үүсгэж `mustChangePassword`, нэг удаа харуулна | `validators/users.ts:57`; `users.ts:483-568` |
| R12 | Super-admin хэрэглэгч үүсгэхдээ org-ийг формоос сонгоно (оршихыг шалгана) | `users.ts:130-146` |
| R13 | Brand: `brand_color` varchar(7) hex; accent-д л нөлөөлнө | `db/schema/organizations.ts:30`; `lib/get-org-branding.ts` |

## 4. Төлөв
Зөвхөн `is_active` (org, unit, unit_type, user) boolean. Нэгж: cascade доош (R3). Хэрэглэгч идэвхгүй → sign-in hook блоклоно, гэхдээ хүчинтэй session үлдэнэ (Асуудал #6).

## 5. Өгөгдлийн загвар
- `organizations(slug unique, register_no, logo_url, brand_color, category, is_active)`; `unit_types(org, name, icon, order_index, is_active)`; `org_units(org, unit_type_id→set null, parent_id [FK байхгүй — зөвхөн uuid], name, code, order_index, is_active)`; `positions(org, org_unit_id→set null, name, description, position_type, sort_order)`.
- `users(organization_id cascade, email unique, register_no, ...)`, `user_org_units(user cascade, org_unit cascade, position set null, is_primary, is_manager)`, Better-Auth `sessions/accounts/verifications`. `sessions.organization_id` байгаа ч хэзээ ч бөглөгддөггүй (`get-org-branding.ts:56-57`).
- `org_units.parent_id` self-FK-гүй тул мөчир/цикл/өөр org-ийн parent-ийг DB хамгаалахгүй — зөвхөн app.

## 6. UI [~]
Хуудсууд `(guarded)/organizations|units|units/types|positions|users`: DataTable + Form + shared `UnitCombobox`. `/units` мод (OrgUnitTree/Node, OrgPickerSelect — super-admin org сонгоно). Хэрэглэгч засах хуудас: хавсралт (AssignmentsSection), роль (UserRolesSection), нууц үг (PasswordResetSection). `unit-colors.ts` нэгжийн өнгийг нэрээр hash-лаж inline HSL-ээр гаргана.

## 7. Асуудлууд
### Ноцтой / Дунд (аюулгүй байдал)
1. **[Дунд] Нэгжийн төрлийн action-д org шалгалт байхгүй** — `getUnitTypes(organizationId)` auth-гүй, client-ийн org-ыг итгэнэ (`unit-types.ts:19-25`); `getUnitTypeById/update/move/delete/toggle` зөвхөн permission шалгаж org шалгахгүй (`27-31, 74-96, 100-141, 145-165, 169-181`) → өөр org-ийн төрлийг id-аар засах/устгах (cross-tenant IDOR). CLAUDE.md-ийн "never trust client orgId" зөрчсөн.
2. **[Дунд] Cross-tenant FK** — `updateOrgUnit` parentId-ийн org шалгахгүй (`org-units.ts:213-222`); `unitTypeId` org шалгалтгүй (create `:158`, update `:229`); positions `orgUnitId` шалгалтгүй (`positions.ts:161, 228`). Өөр org-ийн нэгжийг parent болгох боломжтой, цикл (өөрийн үр удмыг parent болгох) шалгалт байгаа эсэх нь баталгаагүй.
3. **[Дунд] `resetUserPassword`** — `users:update`-тэй хэн ч ижил org-ийн админ/super-admin-ы нууц үгийг шинэчилж болно (эрх дээшлүүлэх зам) (`users.ts:483-568`).
4. **[Дунд] `getPositions()` super-admin-д бүх org-ийн албан тушаал** (`positions.ts:96,112`); `users/[id]/edit/page.tsx:34` ингэж дуудаж өөр org-ийн албан тушаал сонгуулна.
5. **[Дунд] Транзакцгүй олон алхам** — `createOrganization` org + unit types + роль + баяр + badge (`organizations.ts:126-135`), `createUser` user + account (`users.ts:229-260`), нэгж cascade идэвхгүйжүүлэлт: дунд нь унавал хагас үүссэн өгөгдөл (нэвтрэх боломжгүй хэрэглэгч, роль/seed-гүй org).
6. **[Дунд] `toggleUserActive`** session цуцлахгүй, өөрийгөө идэвхгүй болгохыг хориглохгүй (`users.ts:448-477`) → идэвхгүйжүүлсэн хэрэглэгч session-ээрээ үргэлжлүүлнэ; админ өөрийгөө түгжиж болно. Мөн org-ийн сүүлчийн админыг хамгаалахгүй.
7. **[Дунд] Slug алдаа** — `slugify` кирилл нэрийг хоосон болгоно (`validators/organizations.ts:28-36`) → нэг үгтэй кирилл нэрэнд create унана, олон үгтэнд slug "-" болно (unique зөрчил). Монгол платформд суурь алдаа.
8. **[Дунд] Нэгж/албан тушаал устгахад хамаарал шалгахгүй** — нэгж устгахад user_org_units cascade-аар устаж (primary нэгжгүй хэрэглэгч), `plans/tasks/meetings` г.м org_unit_id-тэй хүснэгтэд FK зан үйл модуль бүрт өөр.

### Бага / UX / maintainability
9. `get-brand-color.ts` нь `sessions.organizationId` (хэзээ ч set болдоггүй) ашигладаг — dead/буруу зам (`get-brand-color.ts`, `get-org-branding.ts:56-57`).
10. `unit-colors.ts`: inline HSL, dark mode-гүй, `UsersTable.tsx:42-46` inline style, unitName-ээр hash (нэр солигдвол өнгө өөрчлөгдөнө) — token/palette конвенц зөрчсөн.
11. `UsersTable.tsx:109` toggle үр дүнг шалгахгүй (алдаа toast-гүй); `AssignmentsSection.tsx:143` `alert()` ашигласан (toast байх ёстой); `UserForm.tsx:213` "Сольх" алдаа боловсруулалт дутуу.
12. `UserRolesSection` эрхийн gate-гүй (UI дээр `PermissionGate` дутуу; сервер талд шалгагдах эсэх auth-rbac модулиас харна).
13. Бүх action `catch(err)` дотор `err.message`-ийг шууд хэрэглэгчид буцаадаг (DB/дотоод мессеж алдагдана).
14. Shared-ийн давхардал: `assertOrg` + try/catch + `revalidate` загвар 5 файлд давтагдсан — нэг helper (`withOrgScope`) болгож нэгтгэвэл дээрх #1/#2 нэг дор арилна.
15. `scripts/fix-order-indexes.ts` — order_index давхардлыг засах скрипт байгаа нь `createOrgUnit/Type` order_index-ийг race-тэй олгодгийн шинж (moveOrgUnit дахь `current.orderIndex === neighbor.orderIndex` тусгай салбар).

## 8. Сайжруулах санал (эрэмбээр)
1. Бүх unit-types action-д org шалгалт + `getUnitTypes`-ийг session org-оос авах (#1).
2. Нэг `assertSameOrg(table, id)` helper-ээр parentId/unitTypeId/orgUnitId/positionId шалгах; parent цикл шалгах (#2).
3. `createOrganization`, `createUser`, нэгж cascade-ийг `db.transaction` болгох (#5).
4. `toggleUserActive`: өөрийгөө хориглох, session устгах (`sessions` delete), сүүлчийн админ хамгаалалт (#6); `resetUserPassword`-д super-admin/админ зорилтот хэрэглэгчийг хязгаарлах (#3).
5. `slugify` кирилл → латин транслит эсвэл random suffix fallback (#7).
6. Нэгжийн өнгийг DB талбар/token болгож dark mode дэмжих; `alert()`/toast-гүй газрыг засах (#10-11).
7. `parent_id`-д self-FK нэмэх (db:push-ийн өмнө өгөгдөл шалгана), RLS нэвтрүүлэх үед энэ модуль эхний нэр дэвшигч.

### Нэмэлт асуудлууд (route/component уншлагаас)
16. **[Дунд] Logo upload серверт шалгалтгүй** — `createOrganization/updateOrganization` зөвхөн клиентийн `accept="image/*"`-д найдаж `storage.uploadFile(logoFile,"logos")` дуудна (төрөл/хэмжээ/magic bytes шалгахгүй; `organizations.ts:109-115, 183-200`). Public `/uploads` руу бичигддэг тул SVG/HTML upload-аар stored XSS эрсдэл. Лого org insert-ээс ӨМНӨ хадгалагдах тул create унавал өнчин файл үлдэнэ. Avatar (`users.ts` create) мөн адил.
17. **[Бага] `organizations/[id]/edit/page.tsx`** — `guard()`-гүй (FORBIDDEN raw алдаа гарч болно). `units/page.tsx` `canDelete={superAdmin}` — `units:delete` эрхтэй org-admin устгах товчийг хардаггүй (UI/сервер эрхийн зөрүү).
18. **[Бага] Үр дүн шалгаагүй дуудлага** — `OrgUnitNode.tsx:49-63` (move/toggle), `UnitTypeTable.tsx:56-66` (move/toggle), `OrganizationsTable.tsx:57`, `UsersTable.tsx:109`: `result.ok` шалгалгүй алдааг чимээгүй залгина; зөвхөн delete-д `toast.error`.
19. **[Бага] Нэгжийн parent сонголт** — `OrgUnitForm.tsx:46` өөрийн үр удмыг зөвхөн клиент талд шүүнэ; `updateOrgUnit` цикл шалгадаггүй тул шууд action дуудвал цикл үүсч мод/`collectDescendantIds` хязгааргүй давтаж болзошгүй.
20. **[Мэдээлэл] `unit-colors.ts`-ийн тайлбар "unitId → өнгө" гэх ч `UsersTable` unitName-ээр hash-лана** (мөн #10).
21. **[Мэдээлэл] Branding-ийн хоёр зам зэрэгцэнэ** — `get-org-branding.ts` зөв (users→organizations join), `get-brand-color.ts` буруу (`sessions.organizationId`); хуучныг устгах.

## 11. Хэрэглэгчийн урсгалууд
1. **Байгууллага бүртгэх (super-admin):** /organizations → "Нэмэх" → нэр, регистр, category, брэндийн өнгө (hex), лого → `createOrganization` → default unit types/роль/баяр/badge seed → жагсаалт. Super-admin биш бол /organizations/new → redirect.
2. **Нэгжийн бүтэц байгуулах:** /units (super-admin эхлээд org сонгоно) → "Нэгж нэмэх" (эсвэл мод дахь дэд нэмэх `?parent=`) → төрөл, эцэг нэгж, код, дараалал → мод. Мод дээр ↑↓ зөөх, идэвх солих (confirm, үр удмыг cascade), устгах (confirm; дэд нэгжтэй бол алдаа toast).
3. **Нэгжийн төрөл удирдах:** /units → "Нэгжийн төрлүүд" → нэмэх/засах (нэр, Lucide icon, дараалал), ↑↓, идэвх, устгах (ашиглагдаж буй бол блок).
4. **Албан тушаал:** /positions → нэмэх (нэр, тайлбар, нэгж, төрөл, "дараа нь оруулах" байрлал) → ↑↓ дараалал, засах, устгах (хавсаргасан хэрэглэгчтэй бол блок).
5. **Хэрэглэгч үүсгэх:** /users/new → овог/нэр, Монгол/Гадаад сэлгүүр, регистр (төрсөн огноо/хүйс автомат) эсвэл гараар, и-мэйл, утас, анхны нууц үг, avatar, (super-admin: org) → `createUser`.
6. **Хэрэглэгч засах:** /users/[id]/edit → профайл форм; нууц үг шинэчлэх (түр нууц үг нэг удаа харагдаж, хуулах); нэгж/албан тушаалын хавсралт нэмэх/хасах/үндсэн болгох (HR профайлтай хэрэглэгчид зөвхөн super-admin — үлдсэнийг HR модулиар); роль олгох/цуцлах.
7. **Идэвх солих:** /users, /organizations дахь confirm dialog → toggle.
8. **Branding:** `brand_color`/`logo_url` нэвтэрсний дараа layout-д `getOrgBranding*`-аар accent CSS var болж орно.

## 12. Хуудаснууд
| Route | Зорилго | Өгөгдөл | Үйлдэл | Харагдах үүрэг / гарц | Орох зам |
|---|---|---|---|---|---|
| `/organizations` | Байгууллагын жагсаалт | `getOrganizations()` (`guard`) | Нэмэх (`organizations:create`), засах (`:update`), идэвх (зөвхөн super-admin, confirm) | `organizations:list`; super-admin бүгдийг, бусад өөрийн org | Sidebar |
| `/organizations/new` | Үүсгэх | — | `createOrganization` | Зөвхөн super-admin (бусад → `/organizations`) | "Нэмэх" |
| `/organizations/[id]/edit` | Засах | `getOrganizationById` | `updateOrganization` (лого солих/хасах) | `organizations:update`; `notFound` | Жагсаалтын засах |
| `/units` | Нэгжийн мод | `getOrgUnitsWithCounts`, `getUnitTypes`, super-admin: `getOrganizationsLight`; `?org=` | Нэмэх, төрлүүд рүү, мод дээр засах/зөөх/идэвх/устгах | `units:list`; super-admin org сонгоно (`OrgPickerSelect`) | Sidebar |
| `/units/new` | Нэгж үүсгэх | `getOrgUnits`, `getUnitTypes`; `?org=&parent=` | `createOrgUnit` | `units:create` | "Нэгж нэмэх", мод дахь "+" |
| `/units/[id]/edit` | Нэгж засах | `getOrgUnitById` + org шалгалт | `updateOrgUnit` | `units:update`; өөр org → `notFound` | Мод дахь засах |
| `/units/types` | Төрлийн жагсаалт | `getUnitTypes(orgId)` | Нэмэх, ↑↓, идэвх, устгах | `unit-types:list` | `/units` дахь товч |
| `/units/types/new`, `/units/types/[id]/edit` | Төрөл үүсгэх/засах | `getUnitTypeById` (edit) | `createUnitType/updateUnitType` | `unit-types:create/update`; org шалгалт зөвхөн хуудсанд (action-д байхгүй — #1) | Жагсаалт |
| `/positions` | Албан тушаалын жагсаалт | `getPositions()` | Хайх, нэмэх, засах, ↑↓, устгах | `positions:list`; super-admin бүх org (#4) | Sidebar |
| `/positions/new`, `/positions/[id]/edit` | Үүсгэх/засах | `getOrgUnits(orgId)`, `getPositions()`, `getSessionPrimaryUnitId` | `createPosition/updatePosition` | `positions:create/update`; `notFound` | Жагсаалт |
| `/users` | Хэрэглэгчийн жагсаалт | `getUsers()` (`guard`) | Нэгжээр шүүх, нэмэх, засах, идэвх (confirm) | `users:list` | Sidebar |
| `/users/new` | Үүсгэх | super-admin: `getOrganizationsLight` | `createUser` | `users:create` (action-д) | "Нэмэх" |
| `/users/[id]/edit` | Засах + нууц үг + хавсралт + роль | `getUserById`, `getUserAssignments`, `getOrgUnits`, `getPositions`, `getUserRoles`, `getRoles`, `employeeProfiles` | `updateUser`, `resetUserPassword`, `addAssignment/removeAssignment/setPrimaryAssignment` (`actions/assignments`), `assignRoleToUser/removeRoleFromUser` (`actions/roles`) | `users:list`; нууц үгийн хэсэг `users:update` gate; роль/хавсралт UI gate-гүй | Жагсаалтын засах |

## 16. Уншсан файлууд
- [x] scripts/fix-order-indexes.ts
- [x] organizations/[id]/edit/page.tsx, new/page.tsx, page.tsx
- [x] organizations/_components/OrganizationForm.tsx (логикийн мөрөөр)
- [x] organizations/_components/OrganizationsTable.tsx (логикийн мөрөөр)
- [x] positions/page.tsx, new/page.tsx, [id]/edit/page.tsx
- [x] positions/_components/PositionForm.tsx, PositionsTable.tsx (логикийн мөрөөр)
- [x] units/page.tsx, new/page.tsx, [id]/edit/page.tsx
- [x] units/_components/OrgPickerSelect.tsx, OrgUnitForm.tsx, OrgUnitNode.tsx, OrgUnitTree.tsx (логикийн мөрөөр)
- [x] units/types/page.tsx, new/page.tsx, [id]/edit/page.tsx
- [x] units/types/_components/UnitTypeForm.tsx, UnitTypeTable.tsx (логикийн мөрөөр)
- [x] users/page.tsx, new/page.tsx, [id]/edit/page.tsx
- [x] users/_components/UserForm.tsx, UsersTable.tsx (логикийн мөрөөр)
- [x] users/[id]/edit/_components/AssignmentsSection.tsx, PasswordResetSection.tsx, UserRolesSection.tsx (логикийн мөрөөр)
- [x] src/components/shared/UnitCombobox.tsx (хэсэгчлэн)
- [x] src/db/schema/organizations.ts, users.ts
- [x] src/lib/get-brand-color.ts, get-org-branding.ts, unit-types-defaults.ts, utils/unit-colors.ts
- [x] src/lib/validators/org-units.ts, organizations.ts, positions.ts, unit-types.ts, users.ts
- [x] src/server/actions/org-units.ts, organizations.ts, positions.ts, unit-types.ts, users.ts

Тайлбар: form/table компонентуудыг className/layout-гүйгээр state, action дуудлага, эрх, toast-ын мөрөөр шүүж уншсан (бүтнээр биш). `actions/assignments.ts`, `actions/roles.ts` энэ жагсаалтад ороогүй (auth-rbac модуль).
