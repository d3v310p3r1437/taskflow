# Эрхийн систем (RBAC): одоогийн байдал ба сайжруулах санал

Судалсан: 2026-11-12 (branch `improve/phase-2-tests`, кодоос). Хэрэглэгч саналыг зөвшөөрч, багцуудыг үе шатуудад хуваахаар шийдсэн. Энэ нь «RBAC v2» гэсэн тусдаа ажил биш.

## 1. Одоогийн бүтэц
- `roles`: байгууллагын дүр, эсвэл `organization_id` NULL бол системийн дүр. Холбоос: `role_permissions` → `permissions` (67 энгийн түлхүүр, бүх байгууллагад нэг хүснэгт) → `user_roles` (хэрэглэгч ↔ дүр). Schema: `src/db/schema/rbac.ts`.
- `user_roles.org_unit_id` ашиглагддаггүй. Q-20-ын шийдвэрээр хасагдана.
- Нэгжийн хүрээ тусдаа `:unit` түлхүүрээр тодорхойлогдоно (10 ширхэг: `hr:read:unit`, `leave:manage:unit`, `evaluation:manage:unit`, `review:manage:unit`, `okr:manage:unit`, `safety:manage:unit`, `briefing:report:unit`, `children:read:unit`, `leave:read:unit`). Хүрээ нь `user_org_units` мод дээр тооцогдоно (`getUnitScopeIds`).
- Super-admin = `is_system` ба нэр `"super-admin"` дүр (`src/lib/rbac/match.ts`). Түүнд `getMyPermissions` → `["*"]`.
- Шалгалтын цэгүүд:
  - `requirePermission`, `requireAnyPermission`, `getMyPermissions` (`src/lib/rbac/index.ts`);
  - UI талд `PermissionsProvider` / `PermissionGate`.
- Анхдагч дүрүүд: `src/lib/default-roles.ts` (org-admin 41 түлхүүр, ХН, Тест өгөгч) болон `scripts/seed.ts` (67 түлхүүр, org-admin-д илүү олон). Шинэ эрх нэмэхэд `scripts/backfill-permissions.ts`-ийг гараар ажиллуулна.
- UI:
  - `/roles` жагсаалт, үүсгэх, засах;
  - `roles/[id]/edit/_components/PermissionsSection.tsx` (түлхүүрийн угтвараар бүлэглэсэн checkbox);
  - `users/[id]/edit/_components/UserRolesSection.tsx` (хэрэглэгчид дүр оноох).

## 2. Асуудлууд

### Аюулгүй байдал (аудитын олдвор)
| ID | Ач холбогдол | Товч | Байршил |
|---|---|---|---|
| AUTH-004 | Ноцтой | `setRolePermissions` хязгааргүй: org-admin дурын эрх, тэр дундаа платформын `organizations:create`-ийг өөрийн дүрд олгоно | `roles.ts:307-361` |
| AUTH-003 | Ноцтой | Дүрийн байгууллагыг шалгахгүйгээр оноодог (cross-tenant, Q-24). knownBug тестээр тэмдэглэсэн | `roles.ts:~384-428`, `src/lib/rbac/assign-role.ts` |
| SEC-005 | Ноцтой | Org-admin ижил байгууллагын super-admin-ий нууц үг/имэйл/дүрийг өөрчилнө | AUDIT_REPORT SEC-005 |
| AUTH-005 | Дунд | `getUserRoles` байгууллагаар шүүдэггүй | `roles.ts:92-109` |
| — | Дунд | `role_permissions(role_id, permission_id)` ба `user_roles(user_id, role_id)` UNIQUE хязгаарлалтгүй | `src/db/schema/rbac.ts` |
| Q-23 | Шийдвэр | Дүр өөрчлөгдөх, идэвхгүй болох, нууц үг сэргээх бүрт session устгах (одоо устгадаггүй) | — |

### Уян хатан байдал ба ойлгомж
- **UI шошго:** `GROUP_LABELS` 9 угтварт л Монгол нэртэй. Тэдгээрийн 4 нь (`plans`, `plan-items`, `fulfillments`, …) хуучирсан. Үлдсэн ~25 бүлэг `hr`, `okr`, `review` гэх мэт түүхий түлхүүрээр харагдана. Нэрлэгээ тууштай биш: `meeting`/`meetings`, `evaluation`/`evaluation-config` тусдаа бүлэг болж хуваагдсан.
- **Нэгжийн хүрээ:** `:unit` хувилбар нь тусдаа checkbox. Энгийн болон `:unit` хувилбарыг хоёуланг нь олгож болох бөгөөд утга нь тайлбарлагдаагүй. Зөвхөн 10 модульд л байдаг.
- **RBAC-аас гадуурх далд эрх** («энэ хүн юу хийж чадах вэ»-г нэг газраас харах боломжгүй):
  - `organizations:update` нь 17 газарт «байгууллагын админ» гэсэн тэмдэг болж ашиглагдана (Q-21);
  - `isSuperAdmin(` 95 удаа, 19 action файлд дуудагдана;
  - «Тест өгөгч» дүрийг нэрээр нь таньдаг (`src/lib/quiz-taker-guard.ts`);
  - `user_org_units.is_manager` тугийг 4 action файл шууд ашиглана (assignments, daily-briefing, employee-employment, review-cycles);
  - зарим шалгалт зөвхөн эзэмшигч эсэхийг хардаг (файлын сан: FILE-002 / D-17).
- **Анхдагч дүрүүд:**
  - UI-аар үүсгэсэн байгууллагын org-admin-д seed-ийнхээс цөөн эрх олгогдоно;
  - «Ажилтан» (`employee:read-own`) дүр үүсдэггүй тул шинэ ажилтан «Дүр эрх оноогоогүй» дэлгэцтэй тулгарна;
  - шинэ эрх нэмэхэд seed засаж, backfill-ийг гараар ажиллуулах хэрэгтэй;
  - `users:delete` seed-д бий ч кодод огт ашиглагдаагүй.
- **Дутуу боломжууд:**
  - дүр хуулах/загвар;
  - «энэ эрх хэнд байгаа вэ» харагдац;
  - хэрэглэгчийн нийт эрхийг (аль дүрээс ирснийг) харах;
  - хугацаатай орлон гүйцэтгэх эрх (RM-04; `getActiveSubstitutes` бий).
- **Гүйцэтгэл:** `requirePermission` / `requireAnyPermission` дуудлага бүр `isSuperAdmin` + `user_roles` + `role_permissions` гэсэн 3–4 query хийдэг бөгөөд request дотор кэшлэгддэггүй. Харин `getMyPermissions` л `cache()`-тэй. Энэ нь PERF-001-ийн (layout ~37 query) нэг шалтгаан.

## 3. Санал ба байршил

| Багц | Агуулга | Үе шат | Зөвшөөрөл |
|---|---|---|---|
| **А. Хамгаалалт** | Эрх олгох тааз: зөвхөн өөрт байгаа эрхийг олгоно, `platform` тэмдэгтэй эрх org-admin-д хаалттай (AUTH-004). Дүр оноохдоо байгууллага шалгах (AUTH-003/Q-24, зөрүүтэй оноолтыг dry-run-аар цэвэрлэх). Super-admin-ийг зөвхөн super-admin засна (SEC-005, D-08 а). `getUserRoles`-д байгууллагаар шүүх. UNIQUE хязгаарлалт (давхар мөрийг dry-run-аар цэвэрлэх). Q-23 session устгах. | **3** | migration, dry-run |
| **Б. Эрхийн каталог** | `src/lib/rbac/catalog.ts` нэг эх сурвалж болно: `key`, `module`, `label` (Монгол), `description`, `scope: "platform" \| "org"`, `unitScoped`, `implies` (жишээ нь `update ⇒ list`), `dangerous`. 3-р үе шатанд зөвхөн тааз-д хэрэгтэй хэсгийг (`scope`). 4-р үе шатанд бүрэн: seed болон анхдагч дүрүүд (Ажилтан дүр орно) каталогоос идемпотентоор синк хийгдэж, backfill-ийг гараар ажиллуулах шаардлагагүй болно. Нэрлэгээг (`meeting`/`meetings`) migration-аар нэгтгэнэ. | **3 (хэсэг), 4** | эрхийн өгөгдлийн migration |
| **В. Нэг шалгалтын цөм** | Request бүрт нэг удаа кэшлэгдэх `getAuthContext()`: `{ userId, orgId, isSuperAdmin, perms: Set, unitScope (lazy) }`. `requirePermission` түүнийг ашиглана, гаднаас харах интерфейс өөрчлөгдөхгүй. Далд тэмдгийг тодорхой эрхээр солино: Q-21 (`compliance:exempt`, `tasks:assign:org`, `vision:manage`), D-17 (`files:admin`), тест өгөгч, `is_manager`-ийн хэрэглээг баримтжуулах. | **4** (кэш нь 8-р үе шатны PERF-001-д нөлөөлнө) | бизнесийн дүрэм |
| **Г. /roles UI** | Каталогоос модулиар бүлэглэсэн Монгол шошго, «засах ⇒ харах»-ыг автоматаар сонгох, нэгжийн хүрээг «Бүх байгууллага / Өөрийн нэгж» гэсэн сонголтоор харуулах, аюултай эрхийг тэмдэглэх. Хэрэглэгчийн нийт эрх (аль дүрээс ирсэн), «энэ эрх хэнд байгаа вэ», дүр хуулах. | **6** | UI өөрчлөлт |
| **Д. Шинэ боломжууд** | Хугацаатай орлон гүйцэтгэх эрх (RM-04, амралтын орлогчтой холбох). Нэгжийн хүрээг дүр оноох үед тохируулах нь `:unit` түлхүүрийн оронд болох бөгөөд Q-20-ийг эргэн харах шаардлагатай. Deny дүрэм нэмэхийг зөвлөхгүй (нарийн төвөгтэй, алдааны эх үүсвэр болно). | **ROADMAP RM-09** | шинэ боломж |

## 4. Хамгаалалтын сүлжээ
- `tests/e2e/guard/access-baseline.json` (5 үүрэг × 101 хуудас) ба cross-org тест нь refactor-ын үеэр эрх санамсаргүй өөрчлөгдөхийг шууд барина. Зориуд өөрчилбөл `UPDATE_ACCESS_BASELINE=1`.
- `tests/unit/static-guards.test.ts`: guard-гүй action шинээр нэмэгдэхгүй.
- `src/lib/rbac/rbac.test.ts`: тааруулалтын дүрэм, AUTH-003 known-bug.
