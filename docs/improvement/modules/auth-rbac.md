# Модуль: auth-rbac (нэвтрэлт, session, proxy, эрхийн загвар, gate-ууд)

## 1. Зорилго
Better-Auth дээр суурилсан email+нууц үгийн нэвтрэлт, session удирдлага, Next.js `proxy.ts`-ийн cookie шалгалт, мөн role → permission загвартай RBAC-ийг хангана. Server action бүр `requirePermission()`/`requireAnyPermission()`-ээр эрх шалгадаг; UI нь `PermissionsProvider`-аар цэс/товч нуудаг. Нэмэлтээр (app)/(guarded) layout-д "эрхгүй хэрэглэгч", "тест өгөгч (quiz:take-only)", "compliance тест хэтэрсэн", "чөлөөтэй (on_leave)" гэсэн төвлөрсөн хаалтууд ажилладаг. Multi-tenant тусгаарлалт нь **зөвхөн app-level** (`organization_id` шүүлтүүр) — Postgres RLS байхгүй.

## 2. Үйлдлүүд
- Нэвтрэх (`/login`), гарах (sign-out), session 7 хоног.
- Админ үүсгэсэн хэрэглэгч анх нэвтрэхэд нууц үгээ заавал солих (`/change-password`).
- Профайлаас өөрийн нууц үгийг (одоогийнхоо нууц үгээр баталгаажуулж) солих (`/my-profile` → `changeMyPassword`).
- Дүр (role) жагсаах/үүсгэх/засах/устгах, дүрийн эрхийн багцыг тохируулах (`/roles`).
- Хэрэглэгчид дүр оноох/хасах (`/users/[id]/edit` → `UserRolesSection`).
- Эрхгүй хуудсанд орвол `/forbidden`; огт эрхгүй бол `NoAccessScreen`.

## 3. Бизнесийн дүрмүүд
### Нэвтрэлт / session
- Email+password, имэйл баталгаажуулалт шаардахгүй — `src/lib/auth/server.ts:21-24`.
- `is_active=false` хэрэглэгч нэвтэрч чадахгүй (sign-in before hook, 403 + монгол мессеж) — `src/lib/auth/server.ts:28-42`. **Байгууллагын `is_active` шалгагдахгүй** (зөвхөн хэрэглэгчийнх).
- Sign-out үед `auth.logout` audit (fire-and-forget, алдаа нь гаралтыг хаахгүй) — `src/lib/auth/server.ts:44-71`.
- Session үүсэхэд `users.last_login_at` шинэчилж, `auth.login` audit бичнэ — `src/lib/auth/server.ts:74-105`.
- Session: `expiresIn` 7 хоног, `updateAge` 1 хоног, cookie cache 5 мин — `src/lib/auth/server.ts:107-114`. Cookie cache-ийн улмаас идэвхгүй болгосон/дүр нь өөрчлөгдсөн хэрэглэгчийн session ≤5 мин хүртэл хүчинтэй хэвээр (session-ийг өөрийг нь устгадаггүй).
- `trustedOrigins` = `NEXT_PUBLIC_APP_URL` эсвэл `http://localhost:3000` — `src/lib/auth/server.ts:115`.
- Login хуудас: 403 бол серверийн мессеж, бусад алдаанд ерөнхий "Имэйл эсвэл нууц үг буруу" — `src/app/(auth)/login/page.tsx:23-29`; амжилттай бол `/dashboard` (proxy-ийн `?redirect=` параметрийг **ашигладаггүй**) — `login/page.tsx:31`.

### Proxy (`src/proxy.ts`)
- Нийтийн зам: `/login`, `/api/auth`, `/uploads/avatars/`, `/uploads/logos/` (prefix `startsWith`) — `src/proxy.ts:3-8,13`.
- Зөвхөн `better-auth.session_token` cookie **байгаа эсэхийг** шалгана (хүчинтэй эсэхийг биш); байхгүй бол `/login?redirect=<path>` — `src/proxy.ts:14-20`.
- Cookie-тэй хэрэглэгч `/login` руу орвол `/dashboard` — `src/proxy.ts:22-24`.
- Хүсэлт бүрд `x-pathname` header тавина (layout-ийн gate-д) — `src/proxy.ts:30-32`. Клиентийн илгээсэн `x-pathname`-ийг `set` дарж бичдэг тул хуурах боломжгүй.
- Matcher: `_next/static`, `_next/image`, `favicon.ico`, `api/auth`-аас бусад бүх зам — `src/proxy.ts:35-37`.

### Нууц үг
- Албадан солих (`forceChangePassword`): шинэ ≥8 тэмдэгт, давталт таарах — `src/server/actions/change-password.ts:15-23`; `accounts.password` + `users.must_change_password=false` — `:47-55`. Одоогийн нууц үг асуухгүй, `mustChangePassword=true` эсэхийг шалгахгүй, транзакцгүй, бусад session-ийг цуцлахгүй, audit бичихгүй.
- Өөрөө солих (`changeMyPassword`): одоогийн нууц үг `verifyPassword`-оор шалгана — `change-password.ts:109-119`; шинэ нь хуучнаас өөр байх — `:75-78`; `accounts`+`users` шинэчлэлт + **бусад бүх session устгах** нэг транзакцад — `:123-138`; `user.password_changed` audit (нууц үг хадгалахгүй) — `:141-153`.
- `mustChangePassword=true` бол (app)/layout `/change-password` руу чиглүүлнэ — `src/app/(app)/layout.tsx:49-51`.

### RBAC цөм (`src/lib/rbac/index.ts`)
- `requireSession` — session-гүй бол `AuthError("UNAUTHENTICATED")` — `:27-33`.
- `isSuperAdmin` — хэрэглэгчийн дүрүүдийн дунд `is_system=true && name="super-admin"` байвал true (2 query) — `:39-56`.
- `getSessionOrgId` — `users.organization_id`-г DB-ээс уншина, React `cache()` — `:62-70`.
- `getMyPermissions` — super-admin → `["*"]`; бусад нь бүх дүрийн эрхийн key-ийн union; алдаа/session-гүй → `[]` (fail-closed) — `:78-104`.
- `requirePermission(key)` — super-admin бүгдийг алгасна; дүргүй эсвэл key байхгүй бол `FORBIDDEN` — `:211-242`.
- `requireAnyPermission(keys)` — аль нэг key байхад хангалттай, бүх granted key-г буцаана (broad vs `:unit` сонголтод) — `:140-168`.
- `getUnitScopeIds(userId, orgId)` — хэрэглэгчийн `user_org_units` дахь бүх нэгж + бүх удам (BFS, visited set-ээр циклээс хамгаална) — `:175-205`.
- `guard(promise)` — `FORBIDDEN` бол `redirect("/forbidden")` — `:124-133`.
- **`user_roles.org_unit_id` багана эрх шалгалтад огт ашиглагддаггүй** (grep: `userRoles.orgUnitId` ашиглалт 0). Unit-scope нь `:unit` суффикстэй тусдаа key + `getUnitScopeIds`-ээр (хэрэглэгчийн өөрийн нэгж) хэрэгждэг.
- Клиент талд `useHasPermission`/`PermissionGate`: `"*"` эсвэл key — `src/components/providers/permissions-provider.tsx:27-46`.

### Дүр / эрх удирдлага (`src/server/actions/roles.ts`)
- Super-admin бус хэрэглэгч зөвхөн өөрийн org-ийн, системийн бус дүрийг харна — `roles.ts:32-34`, `:68-71`.
- Дүрийн нэр org дотор давхардахгүй (app-level select-first; DB unique байхгүй) — `roles.ts:135-146`, `:213-231`.
- Системийн дүрийг засах/устгах/эрхийг өөрчлөх боломжгүй — `roles.ts:192`, `:274`, `:326`.
- Super-admin дүр үүсгэхдээ `organizationId` сонгож болно (оршин буй эсэхийг шалгахгүй) — `roles.ts:120-121`.
- `:list` хамаарал: аливаа `prefix:xxx` эрх сонгогдвол `prefix:list` автоматаар нэмэгдэнэ (сервер — `roles.ts:335-350`; UI түгжээ — `PermissionsSection.tsx:47-68`).
- Эрхийн багцыг delete+insert нэг транзакцад солих — `roles.ts:354-361`.
- Дүр устгахад `user_roles`, `role_permissions` cascade-аар устна (`src/db/schema/rbac.ts:26-31,40-42`); UI баталгаажуулах dialog — `RolesTable.tsx:166-174`.
- Дүр оноох: зорилтот хэрэглэгч ижил org-д байх — `roles.ts:399-404`; super-admin бус нь системийн дүр оноож болохгүй — `:414-416`; давхар оноолтыг select-first-ээр хориглоно (DB unique байхгүй) — `:418-423`. **Дүрийн `organization_id` нь хэрэглэгчийн org-той таарч буй эсэхийг шалгадаггүй** (асуудал #2).
- Аудит: `role.created/updated/deleted`, `permission.role_updated`, `permission.granted/revoked` — `roles.ts:158,242,287,363,427,484`.

### Default дүрүүд
- Байгууллага үүсэхэд `createDefaultRolesForOrg` 3 дүр (org-admin, "Хүний нөөцийн ажилтан", "Тест өгөгч") idempotent байдлаар үүсгэж, дутуу эрхийг нэмнэ — `src/lib/default-roles.ts:82-91`; дуудагдах газар `src/server/actions/organizations.ts:133`.
- Эдгээр дүр `is_system=false` тул org-admin засах/устгах боломжтой (`default-roles.ts:55`).

### Gate-ууд (дарааллаар)
1. Session байхгүй → (guarded)/layout `/login` — `src/app/(app)/(guarded)/layout.tsx:12`.
2. `must_change_password` → `/change-password` — `src/app/(app)/layout.tsx:49-51`.
3. Эрхгүй (permissions `[]`) → `NoAccessScreen` (sidebar/children-гүй) — `src/app/(app)/layout.tsx:82-84`, `src/lib/no-access-guard.ts:18-20`.
4. Тест өгөгч (зөвхөн `quiz:take`): allowlist-ээс гадуур бол `/quiz` — `src/app/(app)/layout.tsx:99-102` ба давхар `(guarded)/layout.tsx:22-24`. Allowlist: `/quiz*`, `/notifications`, `/my-profile`, `/forbidden`, crossword/wordsearch play + attempts — `src/lib/quiz-taker-guard.ts:51-63`. `"*"` хэзээ ч хумигдахгүй; өөр нэг эрх нэмэгдвэл горимоос гарна — `quiz-taker-guard.ts:20-24`.
5. On-leave (ажилтны профайл `on_leave`) ба удирдлагын эрхгүй → `/my-profile` — `(guarded)/layout.tsx:26-31`; удирдлагын жагсаалт `src/lib/leave-guard.ts:10-16`.
6. Compliance: нийтлэгдсэн, `compliance_due_at` өнгөрсөн, тэнцээгүй compliance тест байвал `/quiz` (зөвхөн /quiz биш замд) — `(guarded)/layout.tsx:40-54`, query `src/lib/compliance-guard.ts:34-72`. Чөлөөлөгдөх: `"*"`, `quiz:manage`, `organizations:update` — `compliance-guard.ts:15-19`. Алдаа гарвал fail-open (`null`) — `:69-71`.

## 4. Төлөвийн шилжилт
- `users.must_change_password`: `true` → `false` (хэрэглэгч өөрөө, `forceChangePassword` эсвэл `changeMyPassword`) — `change-password.ts:52-55`, `:129-132`.
- `users.is_active`: энэ модульд өөрчлөгдөхгүй (users модуль); `false` бол шинэ нэвтрэлт хаагдана — `auth/server.ts:36-40`.
- Тест өгөгч горим ↔ ердийн горим: эрхийн жагсаалтаас динамикаар (`isQuizTakerOnly`).

## 5. Файлууд
- **routes/pages:** `src/app/(auth)/layout.tsx`, `src/app/(auth)/login/page.tsx`, `src/app/(change-password)/layout.tsx`, `src/app/(change-password)/change-password/page.tsx`, `src/app/(app)/(guarded)/forbidden/page.tsx`, `src/app/(app)/(guarded)/roles/page.tsx`, `roles/new/page.tsx`, `roles/[id]/edit/page.tsx`
- **API:** `src/app/api/auth/[...all]/route.ts` (Better-Auth handler)
- **components:** `roles/_components/RoleForm.tsx`, `roles/_components/RolesTable.tsx`, `roles/[id]/edit/_components/PermissionsSection.tsx`, `src/components/providers/permissions-provider.tsx`, `src/components/shared/NoAccessScreen.tsx`
- **actions:** `src/server/actions/roles.ts`, `src/server/actions/change-password.ts`
- **validators:** `src/lib/validators/roles.ts`
- **schema:** `src/db/schema/rbac.ts`
- **lib:** `src/lib/auth/server.ts`, `src/lib/auth/client.ts`, `src/lib/rbac/index.ts`, `src/lib/default-roles.ts`, `src/lib/no-access-guard.ts`, `src/proxy.ts`
- **scripts:** `scripts/backfill-permissions.ts`, `scripts/check-org-roles.ts`
- **Холбогдох гадаад файл:** `scripts/seed.ts`, `src/lib/quiz-taker-guard.ts`, `src/lib/compliance-guard.ts`, `src/lib/leave-guard.ts`, `src/app/(app)/layout.tsx`, `src/app/(app)/(guarded)/layout.tsx`, `src/server/actions/organizations.ts`, `src/app/(app)/(guarded)/users/[id]/edit/*`, `src/app/(app)/my-profile/_components/ChangePasswordSection.tsx`

## 6. Өгөгдлийн хүснэгтүүд (`src/db/schema/rbac.ts`)
| Хүснэгт | Гол багана | FK / cascade | Unique | organization_id |
|---|---|---|---|---|
| `roles` | name(100), description, is_system | organization_id → organizations CASCADE (nullable; системийн дүр NULL) | **байхгүй** (org+name давхардлыг app шалгана) | nullable |
| `permissions` | key(100), description | — | `key` UNIQUE | **байхгүй** (глобал) |
| `role_permissions` | role_id, permission_id | хоёулаа CASCADE | **байхгүй** (role_id, permission_id) | байхгүй |
| `user_roles` | user_id, role_id, org_unit_id? | бүгд CASCADE | **байхгүй** (user_id, role_id) | байхгүй |
Better-Auth хүснэгтүүд (`users`, `sessions`, `accounts`, `verifications`) — `src/db/schema` (users модульд), adapter mapping `auth/server.ts:12-17`.

## 7. Server action / API route
| Нэр | Зорилго | Эрх | Org шүүлтүүр | Транзакц | Revalidate |
|---|---|---|---|---|---|
| `getRoles` | дүрийн жагсаалт + эрхийн тоо | `roles:list` | JS filter (бүх дүрийг уншаад шүүнэ) `roles.ts:20-34` | — | — |
| `getRoleById` | дүр + permissionIds | `roles:list` | тийм `:68-71` | — | — |
| `getAllPermissions` | бүх эрх | `roles:list` | глобал | — | — |
| `getUserRoles(userId)` | хэрэглэгчийн дүрүүд | `users:update` | **үгүй** `:92-109` | — | — |
| `createRole` | дүр нэмэх | `roles:create` | session org (SA сонгож болно) | — | `/roles` |
| `updateRole` | нэр/тайлбар | `roles:update` | тийм | — | `/roles`, `/roles/[id]/edit` |
| `deleteRole` | устгах | `roles:delete` | тийм | — | `/roles` |
| `setRolePermissions` | эрхийн багц солих | `roles:update` | тийм (дүрийн org) | **тийм** | `/roles/[id]/edit` |
| `assignRoleToUser` | дүр оноох | `users:update` | хэрэглэгчийн org — тийм; дүрийн org — **үгүй** | — | `/users/[id]/edit` |
| `removeRoleFromUser` | дүр хасах | `users:update` | тийм (хэрэглэгчийн org) | — | `/users/[id]/edit` |
| `forceChangePassword` | албадан солих | `requireSession` | өөрийнх | **үгүй** | — |
| `changeMyPassword` | өөрөө солих | `requireSession` | өөрийнх | тийм | `/my-profile` |
| `GET/POST /api/auth/*` | Better-Auth | нийтийн | — | — | — |

## 8. Background / lazy check
Модульд өөрийн background ажил байхгүй. (app)/layout нь хүсэлт бүрд lazy check-үүдийг (due-soon, auto feed, badges, leave returns) дууддаг (`src/app/(app)/layout.tsx:55-67`) — бусад модулийнх.

## 9. Мэдэгдэл
Энэ модульд `notify` дуудлага байхгүй (grep). Зөвхөн audit log бичдэг.

## 10. Эрхийн загвар — permission key бүр × default role
Эх сурвалж: `scripts/seed.ts:83-149` (тодорхойлолт), `seed.ts:243-275` (seed org-ийн хуваарилалт), `src/lib/default-roles.ts:6-36` (шинэ org үүсэхэд), `scripts/backfill-permissions.ts:18-100` (одоо байгаа org-уудад). Super-admin нь seed/backfill-аар **бүх** эрхийг DB-д авдаг (`seed.ts:278`, `backfill-permissions.ts:132`) бөгөөд кодонд `isSuperAdmin` bypass-тай тул ямар ч байсан бүгдийг хийнэ.

Тэмдэглэгээ: SA=super-admin, OA-s = org-admin (seed.ts), OA-d = org-admin (default-roles.ts, шинэ org), OA-b = org-admin (backfill), HR="Хүний нөөцийн ажилтан", QT="Тест өгөгч". ✓ = олгоно.

| key | SA | OA-s | OA-d | OA-b | HR | QT |
|---|---|---|---|---|---|---|
| organizations:list | ✓ | ✓ | ✓ | ✓ | | |
| organizations:create | ✓ | | | | | |
| organizations:update | ✓ | ✓ | ✓ | ✓ | | |
| organizations:toggle | ✓ | | | | | |
| units:list / create / update / toggle | ✓ | ✓ | ✓ | ✓ | | |
| units:delete | ✓ | | | | | |
| unit-types:list / create / update | ✓ | ✓ | ✓ | ✓ | | |
| unit-types:delete | ✓ | | | | | |
| users:list / create / update / toggle | ✓ | ✓ | ✓ | ✓ | | |
| users:delete | ✓ | | | | | |
| positions:list / create / update | ✓ | ✓ | ✓ | ✓ | | |
| positions:delete | ✓ | | ✓ | | | |
| roles:list / create / update | ✓ | ✓ | ✓ | ✓ | | |
| roles:delete | ✓ | | | | | |
| hr:read | ✓ | ✓ | ✓ | ✓ | ✓ | |
| hr:write | ✓ | ✓ | ✓ | ✓ | ✓ | |
| hr:read-sensitive | ✓ | ✓ | ✓ | ✓ | | |
| employee:read-own | ✓ | | | | ✓ | |
| meetings:list / create / update | ✓ | ✓ | ✓ | ✓ | | |
| evaluation-config:read / update | ✓ | ✓ | ✓ | ✓ | | |
| tasks:assign | ✓ | ✓ | | ✓ | | |
| leave:manage | ✓ | ✓ | | ✓ | | |
| announcement:manage | ✓ | ✓ | ✓ | ✓ | | |
| safety:manage | ✓ | ✓ | ✓ | ✓ | | |
| meeting:manage | ✓ | ✓ | | ✓ | | |
| meeting:evaluate | ✓ | ✓ | | ✓ | | |
| evaluation:manage | ✓ | ✓ | | ✓ | | |
| evaluation:manage:unit | ✓ | | | | | |
| hr:read:unit | ✓ | | | | | |
| children:read:unit | ✓ | | | | | |
| leave:read:unit | ✓ | | | | | |
| leave:manage:unit | ✓ | | | | | |
| safety:manage:unit | ✓ | | | | | |
| briefing:report:unit | ✓ | | | | | |
| schedule:manage | ✓ | ✓ | | ✓ | | |
| audit:read | ✓ | ✓ | ✓ | ✓ | | |
| files:manage | ✓ | ✓ | | (PERM_DEFS-д ч байхгүй) | | |
| feed:moderate | ✓ | ✓ | ✓ | (PERM_DEFS-д ч байхгүй) | | |
| values:manage | ✓ | ✓ | ✓ | (PERM_DEFS-д ч байхгүй) | | |
| quiz:manage | ✓ | ✓ | ✓ | ✓ | | |
| crossword:manage | ✓ | ✓ | ✓ | ✓ | | |
| wordsearch:manage | ✓ | ✓ | ✓ | ✓ | | |
| survey:manage | ✓ | ✓ | ✓ | ✓ | | |
| review:manage | ✓ | ✓ | ✓ | ✓ | | |
| review:manage:unit | ✓ | | | | | |
| kpi:manage | ✓ | ✓ | ✓ | ✓ | | |
| okr:manage | ✓ | ✓ | ✓ | ✓ | | |
| okr:manage:unit | ✓ | | | | | |
| badge:manage | ✓ | ✓ | ✓ | ✓ | | |
| quiz:take | ✓* | | | | | ✓ |

\* SA DB-д `quiz:take` авдаг ч `isQuizTakerOnly` нь `"*"`-ыг хасдаг тул хумигдахгүй (`quiz-taker-guard.ts:21`).

Дүгнэлт:
- `:unit` эрхүүд ямар ч default дүрд олгогддоггүй — "нэгжийн удирдлага" дүрийг org-admin гараар (custom role) үүсгэх ёстой.
- `seed.ts`-ийн `meeting:assign` хуучирсан эрхийг устгадаг — `seed.ts:69-80`.
- Энгийн ажилтан (дүргүй) → `getMyPermissions()=[]` → `NoAccessScreen`. Тиймээс "энгийн ажилтан" ч гэсэн дор хаяж нэг эрхтэй дүр шаардлагатай; default-аар ийм дүр (жишээ `employee:read-own`-той "Ажилтан") үүсгэгддэггүй (`default-roles.ts:86-90`).

### Үүрэг × үйлдэл (энэ модулийн хүрээнд)
| Үйлдэл | super-admin | org-admin | HR | нэгжийн удирдлага (custom) | энгийн ажилтан | тест өгөгч |
|---|---|---|---|---|---|---|
| Нэвтрэх / нууц үг солих | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ (`/change-password`, `/my-profile` allowlist) |
| Дүр харах (`roles:list`) | бүх org + системийн | өөрийн org | — | эрхээс хамаарна | — | — |
| Дүр үүсгэх/засах | ✓ (org сонгоно) | ✓ | — | — | — | — |
| Дүр устгах (`roles:delete`) | ✓ | — (default-д байхгүй) | — | — | — | — |
| Хэрэглэгчид дүр оноох (`users:update`) | ✓ (системийн дүр ч) | ✓ (системийн бус) | — | — | — | — |
| Compliance gate-ээс чөлөөлөгдөх | ✓ | ✓ | — | — | — | — |

## 11. Хэрэглэгчийн урсгалууд
**Нэвтрэх:** `/login` → `signIn.email` (client) → `POST /api/auth/sign-in/email` → before hook `is_active` шалгана → Better-Auth нууц үг шалгаж session үүсгэнэ → `databaseHooks.session.create.after`: `last_login_at` + `auth.login` audit → client `/dashboard` → proxy cookie байгааг шалгана → (app)/layout: `mustChangePassword`? → permissions → gate-ууд → AppShell.

**Албадан нууц үг солих:** (app)/layout `/change-password` руу redirect → form → `forceChangePassword` (session шалгана, Zod) → `accounts.password`, `must_change_password=false` → `window.location.href="/dashboard"`.

**Дүрийн эрх тохируулах:** `/roles` → засах → `/roles/[id]/edit` (`getRoleById`, `getAllPermissions`, `roles:list`) → checkbox (`:list` түгжигдэнэ) → "Хадгалах" → `setRolePermissions` (`roles:update`, Zod uuid[], org шалгалт, `:list` нэмэлт, транзакц delete+insert) → audit → revalidate → `router.refresh()`.

**Дүр оноох:** `/users/[id]/edit` → `UserRolesSection` → `assignRoleToUser` (`users:update`, хэрэглэгчийн org шалгалт, системийн дүр хориг, давхардал шалгалт) → insert → audit.

## 12. Хуудаснууд
| Route | Зорилго | Өгөгдөл | Үйлдэл | Харагдах | Орох зам |
|---|---|---|---|---|---|
| `/login` | нэвтрэх | — | нэвтрэх, theme toggle | нийтийн | proxy redirect |
| `/change-password` | албадан солих | — | солих | session-тэй | (app)/layout redirect |
| `/forbidden` | эрхгүй мессеж | — | нүүр рүү буцах | session-тэй | `guard()` redirect |
| `/roles` | дүрийн жагсаалт | нэр, тайлбар, төрөл, эрхийн тоо | шинэ (`roles:create`), засах (`roles:update`), устгах (`roles:delete`, ConfirmDialog) | `roles:list` (`guard`) | sidebar |
| `/roles/new` | дүр нэмэх | SA-д org сонголт | үүсгэх → edit руу | `roles:create` (**`guard` ороогүй** — FORBIDDEN нь error boundary руу унана) | "Шинэ дүр" товч |
| `/roles/[id]/edit` | нэр + эрх | дүр, бүх эрх (бүлэглэсэн) | хадгалах; системийн дүр read-only | `roles:list` (**`guard` ороогүй**) | хүснэгтийн засах икон |

## 13. Бусад модультай хамаарал
- **audit:** `writeAuditLog` — login/logout/role/permission/password.
- **organizations:** org үүсэхэд `createDefaultRolesForOrg`.
- **users:** дүр оноох UI (`users/[id]/edit`), `users.is_active`, `must_change_password`.
- **quiz:** `quiz:take`, compliance gate (`quizzes`, `quiz_targets`, `quiz_attempts`).
- **hr/leave:** `getProfileStatus`, `isManagementUser` on_leave gate.
- **Бүх модуль:** `requirePermission`, `requireAnyPermission`, `getUnitScopeIds`, `getSessionOrgId`, `guard`, `PermissionGate`.

## 14. Хэрэгжилтийн байдал
- Нэвтрэлт/гаралт/session/албадан нууц үг/өөрөө солих — **бүрэн**.
- Дүр CRUD + эрхийн матриц — **бүрэн** (UI дахь `GROUP_LABELS` зөвхөн 9 бүлэгт монгол нэртэй, бусад нь англи prefix — `PermissionsSection.tsx:21-31,161`).
- `user_roles.org_unit_id`-ээр scope хийх — **орхисон** (багана бий, ашиглалт байхгүй).
- Multi-tenant RLS — **хэрэгжээгүй**: `CREATE POLICY` / `set_config` / `ROW LEVEL` repo-д 0 (grep `src`, `scripts`). CLAUDE.md-ийн "Phase 0: multi-tenant RLS" тэмдэглэл бодит байдалтай зөрнө.
- Нууц үг сэргээх (forgot password), rate limit, 2FA — **байхгүй** (`auth/server.ts`-д plugin/тохиргоо алга).
- Байгууллага идэвхгүй болоход нэвтрэлт хаах — **байхгүй**.

## 15. Анзаарсан асуудлууд
1. **Ноцтой — Эрх дээшлүүлэх (privilege escalation) `setRolePermissions`.** `src/server/actions/roles.ts:307-361`. `roles:update`-тэй org-admin өөрийн org-ийн дүрд **ямар ч** эрх (жишээ `organizations:create`, `roles:delete`, `users:delete`, `units:delete`) оноож, түүнийгээ өөртөө `assignRoleToUser`-аар өгч чадна. Өөрт байхгүй эрхийг олгохыг хориглосон шалгалт алга. `createOrganization` зөвхөн `requirePermission("organizations:create")` шалгадаг (`organizations.ts:91`) тул org-admin шинэ байгууллага үүсгэх боломжтой болно. Давтах: org-admin-аар нэвтэрч шинэ дүр → бүх checkbox → хадгалах → өөртөө оноох → `/organizations` дээр шинэ org үүсгэх.
2. **Ноцтой — `assignRoleToUser` дүрийн org-ийг шалгадаггүй.** `roles.ts:406-416`. Зорилтот хэрэглэгч өөрийн org-д байгааг шалгадаг ч `role.organizationId === orgId` шалгалт байхгүй → өөр байгууллагын (системийн бус) дүрийн UUID-г мэдвэл өөрийн хэрэглэгчид оноож, тэр дүрийн эрхийг авна (эрхийн key глобал тул `getMyPermissions` union-д орно, `rbac/index.ts:86-100`). Давтах: server action-ийг өөр org-ийн roleId-тай шууд дуудах.
3. **Ноцтой — RLS байхгүй, тенант тусгаарлалт бүхэлдээ app-level.** Repo-д `CREATE POLICY`/`set_config` 0. Нэг action-д org шүүлтүүр мартагдвал шууд cross-tenant алдагдал болно (жишээ #4). CLAUDE.md-ийн архитектурын зарчимтай зөрнө.
4. **Дунд — `getUserRoles(userId)` org шүүлтүүргүй.** `roles.ts:92-109`. `users:update`-тэй хэн ч өөр org-ийн хэрэглэгчийн дүрийн нэр/тайлбарыг уншиж чадна (userId UUID мэдэгдэх шаардлагатай). Давтах: `/users/<өөр org-ийн id>/edit` (тухайн хуудас өөрөө хамгаалагдсан эсэх — users модульд шалгах).
5. **Дунд — `forceChangePassword` нь `mustChangePassword` шалгадаггүй, одоогийн нууц үг асуудаггүй.** `change-password.ts:25-61`. Нэвтэрсэн ямар ч session (хулгайлагдсан cookie) `/change-password`-оор одоогийн нууц үггүйгээр нууц үгийг сольж бүртгэлийг булаана. Мөн транзакцгүй 2 update, бусад session цуцлахгүй, audit бичихгүй (`changeMyPassword`-тэй харьцуулахад). Давтах: ердийн хэрэглэгчээр `/change-password` руу шууд орж солих.
6. **Дунд — Seed-ийн default admin нууц үг кодонд.** `scripts/seed.ts` (6-р алхам, `hashPassword("Admin1234!")`), `mustChangePassword` тавьдаггүй. Production-д seed ажиллуулбал мэдэгдэж буй нууц үгтэй super-admin үүснэ.
7. **Дунд — Org-admin эрхийн жагсаалт 3 газарт зөрсөн.** `default-roles.ts:6-29` нь `tasks:assign, leave:manage, meeting:manage, meeting:evaluate, evaluation:manage, schedule:manage, files:manage`-гүй (харин `positions:delete`-тэй); `seed.ts:243-273` нь `positions:delete`-гүй; `backfill-permissions.ts:86-100` нь `files:manage, feed:moderate, values:manage, positions:delete`-гүй бөгөөд PERM_DEFS-д ч эдгээр 3 key алга (`backfill-permissions.ts:18-81`, "must stay in sync with seed.ts" гэсэн тайлбартай зөрнө). Үр дагавар: UI-аар шинээр үүсгэсэн байгууллагын org-admin хурал удирдах, даалгавар өгөх, үнэлгээ эхлүүлэх, файл удирдах эрхгүй. Давтах: `/organizations`-оос шинэ org үүсгээд org-admin-ийн эрхийн тоог seed org-той харьцуулах.
8. **Дунд — DB unique constraint байхгүй.** `role_permissions(role_id, permission_id)`, `user_roles(user_id, role_id)`, `roles(organization_id, name)` — `src/db/schema/rbac.ts:5-47`. Select-first шалгалт (`roles.ts:418-425`, `default-roles.ts:46-73`) race-д давхар мөр үүсгэж болно; `createDefaultRolesForOrg` нь `Promise.all`-аар зэрэг ажиллана (`default-roles.ts:86`).
9. **Дунд — Идэвхгүй болгосон хэрэглэгчийн одоогийн session цуцлагдахгүй.** Hook зөвхөн шинэ sign-in-ийг хаана (`auth/server.ts:28-42`); `requireSession`/`getMyPermissions` `users.is_active`-ыг шалгадаггүй (`rbac/index.ts:27-33,78-104`) → 7 хоног хүртэл ажиллана (users модульд session устгадаг эсэхийг шалгах — энд шалгах боломжгүй). Мөн байгууллагын `is_active` хаана ч шалгагдахгүй.
10. **Дунд — Proxy cookie нэр HTTPS-д таарахгүй байж болзошгүй.** `src/proxy.ts:14` зөвхөн `better-auth.session_token`-ыг уншина; Better-Auth secure cookie горимд `__Secure-` угтвартай нэр хэрэглэдэг. HTTPS deploy-д redirect loop үүсэх эсэхийг **шалгах боломжгүй** (runtime тохиргоо).
11. **Бага — `user_roles.org_unit_id` ашиглагддаггүй.** `rbac.ts:43-45`. Схем scope-той дүр санал болгодог ч `requirePermission` үл хэрэгсдэг — төөрөгдөл.
12. **Бага — Эрх шалгалт хүсэлт бүрд 3-4 DB query, `requirePermission` cache-гүй.** `rbac/index.ts:211-242` (`isSuperAdmin` 2 query + roles + perms). `getMyPermissions` cache-тэй ч action бүр дахин query хийнэ.
13. **Бага — `/roles/new`, `/roles/[id]/edit` `guard()`-гүй.** `roles/new/page.tsx:7`, `roles/[id]/edit/page.tsx:12-15` → FORBIDDEN нь `/forbidden` биш error boundary руу унана (CLAUDE.md "Never show a raw error" зарчимтай зөрнө).
14. **Бага — Login `?redirect=` параметрийг үл тоодог.** `login/page.tsx:31` үргэлж `/dashboard`.
15. **Бага — `PUBLIC_PATHS` prefix тааруулалт.** `proxy.ts:13` `startsWith("/login")` нь `/login…` бүх замыг нийтийн болгоно (одоогоор ийм route байхгүй).
16. **Бага — Hardcoded өнгө.** `roles/[id]/edit/page.tsx:31` (`amber-*`, dark: хувилбартай), `PermissionsSection.tsx:135` (`text-green-600 dark:text-green-400`) — palette зөвшөөрөгдсөн ч semantic token (`--warning`, `--success`) зорилттой зөрнө.
17. **Бага — Монгол бус UI текст.** `PermissionsSection.tsx:161` `GROUP_LABELS`-д байхгүй бүлгүүд (hr, meetings, quiz, okr, …) англи prefix-ээр харагдана; мөн `GROUP_LABELS` дахь `plans`, `plan-items`, `fulfillments` нь одоо эрхийн жагсаалтад байхгүй (хуучирсан).
18. **Бага — `getRoles` бүх org-ийн дүрийг DB-ээс уншаад JS-д шүүдэг.** `roles.ts:20-34` — тенант өгөгдлийг шаардлагагүй ачаална.
19. **Бага — `createRole` дахь SA-ийн `organizationId` баталгаажаагүй.** `roles.ts:120-121` — байхгүй org id бол FK алдааны түүхий мессеж `err.message`-ээр хэрэглэгчид харагдана (`roles.ts:172`). Бусад action-ууд ч `err.message`-ийг шууд буцаадаг.

## 16. Уншсан файлууд
- [x] scripts/backfill-permissions.ts
- [x] scripts/check-org-roles.ts
- [x] src/app/(app)/(guarded)/forbidden/page.tsx
- [x] src/app/(app)/(guarded)/roles/[id]/edit/_components/PermissionsSection.tsx
- [x] src/app/(app)/(guarded)/roles/[id]/edit/page.tsx
- [x] src/app/(app)/(guarded)/roles/_components/RoleForm.tsx
- [x] src/app/(app)/(guarded)/roles/_components/RolesTable.tsx
- [x] src/app/(app)/(guarded)/roles/new/page.tsx
- [x] src/app/(app)/(guarded)/roles/page.tsx
- [x] src/app/(auth)/layout.tsx
- [x] src/app/(auth)/login/page.tsx
- [x] src/app/(change-password)/change-password/page.tsx
- [x] src/app/(change-password)/layout.tsx
- [x] src/app/api/auth/[...all]/route.ts
- [x] src/components/providers/permissions-provider.tsx
- [x] src/components/shared/NoAccessScreen.tsx
- [x] src/db/schema/rbac.ts
- [x] src/lib/auth/client.ts
- [x] src/lib/auth/server.ts
- [x] src/lib/default-roles.ts
- [x] src/lib/no-access-guard.ts
- [x] src/lib/rbac/index.ts
- [x] src/lib/validators/roles.ts
- [x] src/proxy.ts
- [x] src/server/actions/change-password.ts
- [x] src/server/actions/roles.ts
