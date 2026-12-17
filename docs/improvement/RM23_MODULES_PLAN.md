# RM-23 Байгууллагын модулийн тохиргоо (Module entitlements) — хэрэгжүүлэх төлөвлөгөө

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Супер админ байгууллага бүрт модулийг асааж/унтраадаг болгох. Унтраалттай модуль нуугдаж, хандалт хаагдаж, ажил нь хөлдөнө. Өгөгдөл устахгүй.

**Architecture:** Модулийн жагсаалт кодонд нэг газар байна (`src/lib/modules/registry.ts`, pure). Байгууллагын төлөв `organization_modules` хүснэгтэд хадгалагдана; мөр байхгүй бол модуль асаалттай гэж үзнэ. Шалгалт 4 давхарга:
1. Эрх (permission) — унтраалттай модулийн эрхийн түлхүүрүүд `getAuthContext`/`getMyPermissions`-аас автоматаар хасагдана.
2. Route — `(guarded)/layout`.
3. Server action / API — `requireModule()` + static test.
4. Хажуугийн нөлөө — layout job-ууд, live quiz timer, compliance gate, нэгдсэн оноо, цол.

**Tech Stack:** Next.js 16 App Router, Drizzle, PostgreSQL RLS, Zod, vitest, Playwright (guard).

**Spec:** `docs/improvement/MODULE_PROPOSALS.md` §2 + §5 (шийдвэрүүд 2026-12-16).

## Global Constraints
- Модулийг **зөвхөн супер админ** асааж/унтраана. Үүнд шинэ эрх `organizations:modules` (scope `platform`, dangerous) хэрэглэнэ. Org-admin зөвхөн харна (`/settings/modules`).
- Унтраах = **шууд нууж хөлдөөх**. Өгөгдөл, статус өөрчлөгдөхгүй. Дахин асаахад бүх зүйл хэвээр байна.
- Мөр байхгүй = асаалттай. Энэ өөрчлөлтийн дараа одоогийн байгууллагуудад юу ч өөрчлөгдөхгүй.
- Super-admin-д тусгай чөлөөлөлт (bypass) **байхгүй**. Модуль унтарсан бол тухайн байгууллагад хүн бүрт унтарсан.
- **Үндсэн хэсгүүд (модуль биш, үргэлж асаалттай):** dashboard, бүтэц/нэгж/албан тушаал, хэрэглэгч, дүр, тохиргоо, мэдэгдэл, аудит, my-profile, **hr**, delegation, public holidays.
  - `hr` үндсэнд орох шалтгаан: `my-profile`, `leave-guard`, dashboard, departures нь `employee_profiles`-оос хамаардаг.
- Toggle хийгдэх 22 модуль: `feed, announcements, chat, letters, requests, files, leave, work-schedule, briefings, tasks, plans, meetings, evaluations, review360, kpi, okr, org-values, quiz, crossword, wordsearch, surveys, badges`.
- UI текст бүгд Монгол. Өнгийг зөвхөн theme token-оор өгнө. Огноо: `formatDateTime`.
- Шинэ RLS хүснэгтэд `drizzle push` policy-г USING-гүй үүсгэдэг. Тиймээс production SQL + `src/db/rls-tables.ts` + `tests/integration/rls-db.test.ts` заавал хийнэ (`rm01b-evaluation-config.sql`-ийн загвараар).
- Шинэ dependency нэмэхгүй.

## Review Focus
1. **Core хуудас модулийн action дуудах.** Core хуудас (users, my-profile, dashboard, settings) унтраалттай модулийн action-ийг дуудвал хуудас 500 эсвэл /forbidden руу унана. Хүлээгдэх үр дүн: core хуудас бүрэн ажиллаж, зөвхөн тэр хэсэг нь нуугдана. → Task 6-д dashboard/settings/my-profile-ийн e2e шалгалт.
2. **Тест өгөгч + quiz унтраалттай.** Зөвхөн `quiz:take` эрхтэй хэрэглэгч `/quiz` руу redirect loop-д орж болзошгүй. Хүлээгдэх үр дүн: эрх хасагдсан тул «Админтай холбогдоно уу» (NoAccessScreen) гарна. → Task 3-ийн тест.
3. **Compliance gate + quiz унтраалттай.** Хугацаа хэтэрсэн заавал тесттэй ажилтан системээс түгжигдэж болзошгүй. Хүлээгдэх үр дүн: gate ажиллахгүй, ажилтан ердийнхөөрөө ажиллана. → Task 5-ын тест.
4. **Хуваалцсан `/quiz/report` зам.** quiz унтарсан, crossword асаалттай үед тоглоомын тайлан хаагдаж болзошгүй. Хүлээгдэх үр дүн: гурвын аль нэг асаалттай бол нээгдэнэ, унтраалттай модулийн таб нуугдана. → Task 1-ийн тест + Task 3.
5. **Хуучин мэдэгдлийн холбоос / хуучин redirect зам.** Хүлээгдэх үр дүн: `/module-disabled` найрсаг хуудас гарна, 500 гарахгүй. → Task 3-ийн e2e.

---

### Task 1: Модулийн registry (pure)

**Files:**
- Create: `src/lib/modules/registry.ts`
- Test: `src/lib/modules/registry.test.ts`

**Interfaces:**
- Produces:
  - `MODULE_KEYS` (`as const`, дээрх 22), `type ModuleKey`
  - `type ModuleGroup = "communication" | "hr" | "performance" | "learning" | "rewards"`
  - `type ModuleDef = { key: ModuleKey; label: string; group: ModuleGroup; routes: string[]; permissionPrefixes: string[]; actionFiles: string[]; apiRoutes: string[]; softRequires?: ModuleKey[] }`
  - `MODULES: readonly ModuleDef[]`, `MODULE_BY_KEY: Map<ModuleKey, ModuleDef>`
  - `modulesForPath(pathname: string): ModuleKey[] | null` — `null` = үндсэн зам. Хамгийн урт prefix ялна. `SHARED_ROUTES` (`"/quiz/report"` → `["quiz","crossword","wordsearch"]`) хамгийн түрүүнд шалгагдана.
  - `moduleForPermission(key: string): ModuleKey | null` (`:unit` дагавар prefix-ээр мөн таарна)
  - `effectivePermissions(perms: string[], enabled: ReadonlySet<ModuleKey>): string[]` (`"*"` хэвээр үлдэнэ)
  - `isPathEnabled(pathname: string, enabled: ReadonlySet<ModuleKey>): boolean`
  - `softRequirementWarnings(enabled: ReadonlySet<ModuleKey>): { module: ModuleKey; missing: ModuleKey[] }[]`

**Mapping-ууд (spec-ийн утга):**
| key | label | routes | permissionPrefixes | actionFiles (`src/server/actions/`) | apiRoutes (`src/app/api/`) |
|---|---|---|---|---|---|
| feed | Мэдээллийн урсгал | /feed | feed: | feed, feed-poll, feed-upload | — |
| announcements | Зарлал | /announcements | announcement: | announcements, announcement-file-upload | — |
| chat | Дотоод чат | /chat | — | chat, chat-group, chat-upload | chat/stream |
| letters | Албан захидал | /letters | — | letters, letter-image-upload | — |
| requests | Үйлчилгээний хүсэлт | /requests | request: | service-requests, service-request-file-upload | requests/attachments/[attachmentId] |
| files | Файлын сан | /files | files: | file-repository | files/[fileId]/download |
| leave | Ээлжийн амралт | /leave | leave: | annual-leave, leave-rules, leave-overlap | — |
| work-schedule | Цагийн хуваарь | /work-schedule, /my-schedule | schedule: | work-schedule, monthly-schedule, schedule-report | — |
| briefings | Өдрийн мэдээ, ХАБЭА | /briefings, /settings/safety | briefing:, safety: | daily-briefing, briefing-image-upload | — |
| tasks | Даалгавар | /tasks | tasks: | tasks | — |
| plans | Төлөвлөгөө | /plans | plan: | plans | — |
| meetings | Хурлын үүрэг | /meetings | meeting: | meetings | — |
| evaluations | Гүйцэтгэлийн үнэлгээ | /evaluations, /my-evaluations, /settings/evaluation | evaluation:, evaluation-config: | performance-evaluations, evaluation-config | — |
| review360 | 360° санал | /evaluations/360, /settings/competencies | review: | review-competencies, review-cycles, review-report, review-take | — |
| kpi | KPI | /kpi | kpi: | kpi | — |
| okr | OKR | /okr | okr: | okr | — |
| org-values | Үнэт зүйл, алсын хараа | /settings/values, /settings/vision | values:, vision: | org-values | — |
| quiz | Тест | /quiz | quiz:, compliance: | quiz, quiz-import, quiz-live, quiz-practice, quiz-questions, quiz-report, quiz-take, quiz-take-server, quiz-upload | quiz/import-template, quiz/live/[sessionId]/stream, quiz/[attemptId]/certificate |
| crossword | Үгийн сүлжээ | /crossword | crossword: | crossword* (5 файл) | crossword/import-template |
| wordsearch | Үг олдог | /wordsearch | wordsearch: | wordsearch* (6 файл) | wordsearch/import-template, wordsearch/signals, wordsearch/[id]/stream |
| surveys | Судалгаа | /surveys | survey: | survey, survey-report, survey-take | — |
| badges | Цол | /settings/badges | badge: | badges, my-badges | — |

`softRequires`: `evaluations: ["plans","meetings"]`, `kpi: ["tasks","leave","work-schedule"]`. Group: communication = feed…files; hr = leave, work-schedule, briefings; performance = tasks…org-values; learning = quiz…surveys; rewards = badges.

- [ ] **Step 1: Тест бичих** (`registry.test.ts`):
  - `modulesForPath("/evaluations/360/my")` → `["review360"]`; `"/evaluations"` → `["evaluations"]`; `"/settings/evaluation"` → `["evaluations"]`; `"/settings"` → `null`; `"/users"` → `null`; `"/hr"` → `null`; `"/quiz/report"` → `["quiz","crossword","wordsearch"]`; `"/quizzes"` → `null` (prefix нь зөвхөн `/` эсвэл төгсгөл дээр таарна).
  - `moduleForPermission("quiz:manage")` → `"quiz"`; `"compliance:manage"` → `"quiz"`; `"okr:manage:unit"` → `"okr"`; `"hr:read"` → `null`.
  - `effectivePermissions(["quiz:take","users:list"], new Set())` → `["users:list"]`; `effectivePermissions(["*"], new Set())` → `["*"]`.
  - `isPathEnabled("/quiz/report", new Set(["crossword"]))` → `true`.
  - **Бүрэн байдлын тест:**
    - `src/server/actions/*.ts` (types*-ээс бусад) файл бүр нэг модулийн `actionFiles`-д эсвэл тест доторх `CORE_ACTION_FILES` жагсаалтад байна.
    - `src/app/api/**/route.ts` бүр `apiRoutes`-д эсвэл `CORE_API_ROUTES` (`auth/[...all]`, `csp-report`, `health`, `uploads`, `audit-logs/export`, `hr/children/export`)-д байна.
    - `nav-config.ts`-ийн `href` бүрийн `modulesForPath` нь registry-д байгаа key буцаана эсвэл `null`.
    - catalog-ийн бүх permission key-д `moduleForPermission` нь `null` эсвэл MODULE_KEYS-ийн утга буцаана.
- [ ] **Step 2:** `npx vitest run src/lib/modules/registry.test.ts` → FAIL (module not found).
- [ ] **Step 3:** `registry.ts`-ийг хэрэгжүүлэх.
- [ ] **Step 4:** Тест → PASS.
- [ ] **Step 5:** Commit `feat(modules): module registry (RM-23)`.

### Task 2: `organization_modules` хүснэгт + унших/шалгах helper

**Files:**
- Create: `src/db/schema/organization-modules.ts`; Modify: `src/db/schema/index.ts`, `src/db/rls-tables.ts`
- Create: `docs/improvement/migrations/rm23-organization-modules.sql` (CREATE TABLE + RLS policy + FORCE, `rm01b-evaluation-config.sql`-ийн загвараар)
- Create: `src/lib/modules/state.ts` (server-only)
- Test: `tests/integration/rls-db.test.ts` (нэмэх), `src/lib/modules/state.test.ts`

**Interfaces:**
- Consumes: `ModuleKey`, `MODULE_KEYS` (Task 1)
- Produces:
  - Хүснэгт `organization_modules(id uuid pk, organization_id → organizations CASCADE, module_key varchar(40), is_enabled bool not null, changed_by → users, created_at, updated_at)`, `unique(organization_id, module_key)`, `check` module_key IN MODULE_KEYS (`statusCheck()` загвар), `orgIsolation()`.
  - `getOrgModules(orgId: string): Promise<ReadonlySet<ModuleKey>>` — React `cache`. Утга нь асаалттай key-үүдийн олонлог: бүх MODULE_KEYS-ээс `is_enabled=false` мөрүүдийг хасна. `withOrg(orgId)` дотор уншина.
  - `getOrgModulesSystem(orgId: string)` — `dbSystem`-ээр уншина (timer/job-д, request-гүй).
  - `getMyModules(): Promise<ReadonlySet<ModuleKey>>` — session-ий org. Session байхгүй бол бүгд асаалттай.
  - `isModuleEnabled(orgId: string, key: ModuleKey): Promise<boolean>`
  - `requireModule(key: ModuleKey): Promise<void>` — асаалтгүй бол `AuthError("FORBIDDEN", "Энэ модуль таны байгууллагад идэвхгүй байна.")`.
- [ ] **Step 1: Тест бичих**
  - `state.test.ts` (pure хэсэг): `enabledFromRows([{moduleKey:"quiz",isEnabled:false}])` нь `quiz`-гүй, `feed`-тэй олонлог буцаана. Мөр байхгүй үед бүгд асаалттай.
  - `rls-db.test.ts`: өөр org-ийн `organization_modules` мөр харагдахгүй. Энэ нь `evaluation_criteria`-гийн кейстэй ижил хэлбэртэй.
- [ ] **Step 2:** Тестүүд FAIL.
- [ ] **Step 3:** Schema + helper хэрэгжүүлэх (`enabledFromRows` pure, export). `npm run db:push`-ийг dev DB (5434) дээр, дараа нь SQL файлыг dev DB-д ажиллуулна.
- [ ] **Step 4:** `npx vitest run src/lib/modules` PASS. `npm run test:integration` (эсвэл rls-db тестийн одоогийн команд) PASS. Хоёр дахь `db:push` → "No changes".
- [ ] **Step 5:** Commit `feat(modules): organization_modules table + state helpers`.

### Task 3: Эрх хасах + route guard + nav + `/module-disabled`

**Files:**
- Modify: `src/lib/rbac/index.ts` (`getAuthContext`, `getMyPermissions`), `src/app/(app)/(guarded)/layout.tsx`, `src/app/(app)/layout.tsx` (provider-т modules дамжуулах), `src/components/providers/permissions-provider.tsx`, `src/lib/navigation/nav-config.ts` (өөрчлөлтгүй — `modulesForPath(href)` ашиглана), `src/components/layout/sidebar.tsx`
- Create: `src/app/(app)/(guarded)/module-disabled/page.tsx`
- Test: `tests/unit/navigation.test.ts` (нэмэх), `tests/e2e/guard/flows/modules.spec.ts`

**Interfaces:**
- Consumes: `effectivePermissions`, `isPathEnabled`, `modulesForPath` (T1); `getOrgModules`, `getMyModules` (T2)
- Produces:
  - `PermissionsProvider` шинэ prop `modules: ModuleKey[]`.
  - `useModuleEnabled(key: ModuleKey): boolean`, `useIsPathEnabled(): (href: string) => boolean`.
  - `<ModuleGate module="…">` (`PermissionGate`-тэй ижил хэлбэртэй).
- [ ] **Step 1: Тест бичих**
  - `navigation.test.ts`: `visibleNavItems(perms, modules)`-ийг шалгана. Энэ pure функцийг sidebar-ын `canSee`-ээс гаргаж авна. `modules` дотор `chat` байхгүй бол `/chat` нуугдана; `/settings` үргэлж харагдана.
  - e2e `modules.spec.ts`: `_db.ts`-ээр тестийн org-д `quiz` болон `chat`-ийг унтраагаад (`afterAll`-д мөрийг устгана) дараахыг шалгана:
    - (а) sidebar-д «Дотоод чат» байхгүй;
    - (б) `/chat`, `/quiz/manage` → `/module-disabled`, «Энэ модуль идэвхгүй байна» текст;
    - (в) `/dashboard`, `/settings`, `/my-profile` 200, алдааны хил (error boundary) гарахгүй;
    - (г) зөвхөн `quiz:take` эрхтэй хэрэглэгч → NoAccessScreen («Админтай холбогдоно уу»), redirect loop үүсэхгүй.
- [ ] **Step 2:** FAIL.
- [ ] **Step 3:** Хэрэгжүүлэх:
  - `getAuthContext`: `perms = new Set(effectivePermissions(keys, await getOrgModules(orgId)))`.
  - `getMyPermissions`: super-admin биш бол мөн адил хасна.
  - `(guarded)/layout`: quiz-taker шалгалтаас **өмнө** `if (!isPathEnabled(pathname, await getMyModules())) redirect("/module-disabled")`. `/module-disabled` өөрөө үндсэн зам тул loop үүсэхгүй.
  - Хуудас: «Энэ модуль идэвхгүй байна» + «Байгууллагын админтай холбогдоно уу» + «Хяналтын самбар руу» товч (`/forbidden`-ийн загвараар).
- [ ] **Step 4:** `npx vitest run tests/unit/navigation.test.ts` PASS; `npm run test:e2e -- modules` PASS.
- [ ] **Step 5:** Commit `feat(modules): permission stripping, route guard, nav filtering`.

### Task 4: Server action + API хамгаалалт (static guard)

**Files:**
- Create: `tests/unit/module-guards.test.ts` (`tests/unit/server-action-guards.ts`-ийн `listServerActions()`-ийг дахин ашиглана)
- Modify: registry-ийн `actionFiles`-д буй action-ууд ба `apiRoutes` route-ууд (тест заасан газар бүрт)

**Interfaces:**
- Consumes: `MODULES` (T1), `requireModule`, `isModuleEnabled` (T2)
- **Дүрэм:** модулийн файл дахь export хийгдсэн action бүр (эсвэл түүний дууддаг same-file helper, fixpoint) дараахын **аль нэгийг** хийнэ:
  - (а) `requireModule("<өөрийн key>")` дуудна;
  - (б) `requirePermission("…")` / `requireAnyPermission(["…"])`-ийг литерал key-ээр дуудах ба тэр key-ийн `moduleForPermission` нь өөрийн key-тэй тэнцүү байна.
  - Хэрэв (б) нь өөр модулийн key бол хүчинтэйд тооцохгүй.
  - API route бүр `requireModule(` эсвэл `isModuleEnabled(` агуулна. `uploads` route `?module=` параметрийг registry key-тэй тааруулж шалгана (upload модулийн нэр → ModuleKey map-ийг `src/lib/storage/`-ийн registry-д нэмнэ).
- [ ] **Step 1:** Тест бичих (`it("every module action is module-guarded")`, `it("every module API route checks its module")`). Алдаатай мөрүүдийг `file#action` хэлбэрээр жагсааж харуулна.
- [ ] **Step 2:** FAIL. Жагсаалт гарна; гол нь chat, feed, letters, plans, quiz-take, *-play, review-*, survey-take, my-badges.
- [ ] **Step 3:** Тест заасан action бүрийн эхэнд `await requireModule("<key>")` нэмнэ. `allowWhileGated(...)`-ийн **дараа**, `requireSession`-ээс **өмнө** байрлана. SSE stream route-ууд модуль асаалтгүй бол `404` буцаана.
- [ ] **Step 4:** `npx vitest run tests/unit/module-guards.test.ts tests/unit/static-guards.test.ts` PASS. `npx tsc --noEmit` цэвэр.
- [ ] **Step 5:** Commit `feat(modules): requireModule in module actions + API routes`.

### Task 5: Хажуугийн нөлөө (хөлдөөх)

**Files:**
- Modify: `src/app/(app)/layout.tsx`, `src/lib/live-quiz-tick.ts`, `src/lib/compliance-guard.ts`, `src/lib/badges/metric-defs.ts` + `src/lib/badges/compute.ts`, `src/server/actions/performance-evaluations.ts` (нэгдсэн онооны утга авдаг газар), `src/app/(app)/(guarded)/settings/evaluation/` (анхааруулга), `src/app/(app)/(guarded)/dashboard/page.tsx`, `/quiz/report` хуудасны табууд
- Test: `src/lib/compliance-guard.test.ts`, `src/lib/badges/*.test.ts`, `src/lib/evaluations/composite` тест (байгаа бол)

**Interfaces:**
- Consumes: `getMyModules`, `getOrgModulesSystem`, `isModuleEnabled` (T2)
- Produces: `BadgeMetricDef.sourceModule?: ModuleKey`
- [ ] **Step 1: Тест бичих**
  - compliance: org-д `quiz` унтраалттай үед `checkComplianceGate` → `null`.
  - badges: `sourceModule` нь унтраалттай метрикийг compute алгасна. Метрик тооцоологдохгүй тул tier хэвээр үлдэнэ.
  - Нэгдсэн оноо: `plans` унтраалттай үед `plan_fulfillment` утга `null` болно; `compositeScore`-ийн `redistributed === true`.
- [ ] **Step 2:** FAIL.
- [ ] **Step 3:** Хэрэгжүүлэх:
  - `(app)/layout`: `modules`-ийг нэг удаа уншина. Модулийн job/тоог тухайн модуль асаалттай үед л ажиллуулна:
    - `getOverdueTasks` / `checkDueSoonNotifications` / `OverdueModal` → tasks
    - `checkAutoFeedPosts` → feed
    - `checkBadgesDaily` / `headerTier` → badges
    - `checkLeaveReturns` — модульд хамаарахгүй (core HR: `employee_leaves` + profile_status автоматаар дуусгана), үргэлж ажиллана
    - `getUnreadAnnouncementCount` → announcements
    - `getMyBriefing` / `DailyBriefingModal` → briefings
    - `getUnreadLetterCount` → letters
    - `getUnreadRequestCount` → requests
    - `GlobalChatUI` → chat
    - Унтраалттай модулийн хувьд тоо `0` байна. `checkDepartures` болон `checkOrphanUploads` хэвээр ажиллана.
  - `live-quiz-tick` `checkScheduledStarts`: session-ий org-д `quiz` унтраалттай бол алгасна. Хуваарьт эхлэлт хөлдөж, асаахад гүйцэж эхэлнэ.
  - `/settings/evaluation`: `softRequirementWarnings` нь мөр буцаавал «Төлөвлөгөө модуль идэвхгүй тул энэ шалгуурын жинг бусад шалгуурт хуваарилна» гэсэн `bg-warning-subtle text-warning-emphasis` анхааруулга харуулна.
  - dashboard: унтраалттай модулийн widget/карт нуугдана.
  - `/quiz/report`: асаалттай модулийн табууд л харагдана.
- [ ] **Step 4:** Холбогдох vitest PASS. Task 3-ийн e2e дахин PASS.
- [ ] **Step 5:** Commit `feat(modules): freeze jobs, timers and cross-module effects of disabled modules`.

### Task 6: Супер админы «Модулиуд» UI + org-admin-ий харах хуудас

**Files:**
- Modify: `src/lib/rbac/catalog.ts` (`organizations:modules`, scope platform, dangerous), `src/app/(app)/(guarded)/organizations/_components/OrganizationsTable.tsx` (мөрөнд «Модулиуд» холбоос, `PermissionGate`)
- Create: `src/lib/validators/organization-modules.ts`, `src/server/actions/organization-modules.ts`, `src/lib/modules/open-items.ts`, `src/app/(app)/(guarded)/organizations/[id]/modules/page.tsx` + `_components/ModulesClient.tsx`, `src/app/(app)/(guarded)/settings/modules/page.tsx` (зөвхөн харах)
- Modify: `src/app/(app)/(guarded)/settings/_components/SettingsNav.tsx`
- Test: `src/server/actions/organization-modules` (validator тест), `tests/e2e/guard/flows/modules.spec.ts` (нэмэх), `tests/unit/static-guards.test.ts`-ийн audit coverage жагсаалт

**Interfaces:**
- Consumes: T1–T2
- Produces:
  - `setModuleSchema = z.object({ organizationId: z.string().uuid(m…), moduleKey: z.enum(MODULE_KEYS), enabled: z.coerce.boolean() })`. `z.output` ашиглана.
  - `getOrganizationModules(input: { id: string }): Promise<{ key: ModuleKey; label: string; group: ModuleGroup; enabled: boolean; updatedAt: string | null }[]>` — `requirePermission("organizations:modules")`.
  - `getModuleOpenItems(input: { id: string; moduleKey: ModuleKey }): Promise<{ label: string; count: number }[]>`
  - `setOrganizationModule(input: SetModuleInput): Promise<ActionResult<void>>` — validate → `requirePermission("organizations:modules")` → upsert (`onConflictDoUpdate` on `(organization_id, module_key)`) → `writeAuditLog` (`organization.module.enable|disable`, metadata `{ moduleKey }`) → `revalidatePath("/", "layout")`. Нэг транзакцид хийнэ.
  - `getMyOrgModules()` → `/settings/modules`-ийн зөвхөн харах жагсаалт (`requireSession`).
  - `open-items.ts`: `OPEN_ITEM_COUNTERS: Partial<Record<ModuleKey, (tx: OrgTx, orgId: string) => Promise<{label: string; count: number}[]>>>`. Модуль тус бүрийн тоолох нөхцөл:
    - leave: хүлээгдэж буй хүсэлт
    - tasks: `todo|in_progress|review`
    - plans: `submitted` биелэлт
    - meetings: `submitted` target
    - quiz: дуусаагүй attempt + товлогдсон/идэвхтэй live session
    - crossword / wordsearch: нээлттэй тоглолт
    - surveys: нээлттэй судалгаа
    - review360: идэвхтэй цикл
    - requests: шийдэгдээгүй хүсэлт
    - Статусуудыг схемийн `as const` жагсаалтаас авна.
- [ ] **Step 1: Тест бичих**
  - validator: буруу `moduleKey` → Монгол алдааны мессеж.
  - e2e:
    - (а) org-admin `/organizations/<id>/modules` → `/forbidden`;
    - (б) super-admin «Чат»-ыг унтраана → ConfirmDialog «Хэрэглэгчдээс нуугдана… өгөгдөл устахгүй» → батална → toast → тухайн org-ийн хэрэглэгчийн sidebar-д чат алга;
    - (в) дахин асаахад чат буцаж гарна, мессежүүд хэвээр;
    - (г) `/settings/modules` org-admin-д switch-гүй жагсаалт харуулна.
- [ ] **Step 2:** FAIL.
- [ ] **Step 3:** Хэрэгжүүлэх:
  - UI: бүлгээр карт (PageHeader + бүлэг бүр Card, мөр бүр нэр + Switch + «Сүүлд өөрчилсөн» `formatDateTime`).
  - Унтраах үед ConfirmDialog нь `getModuleOpenItems`-ийн тоог жагсаана: «Нээлттэй 3 ээлжийн амралтын хүсэлт хөлдөнө; дахин асаахад үргэлжилнэ.»
  - `softRequirementWarnings`-ийг Switch-ийн доор `text-warning-emphasis`-ээр харуулна.
  - Permission-ийг seed/backfill-ээр sync хийнэ (`scripts/backfill-permissions.ts`).
- [ ] **Step 4:** vitest + `npm run test:e2e -- modules` PASS.
- [ ] **Step 5:** Commit `feat(modules): super-admin modules page + read-only org view`.

### Task 7: Баримт, production бэлтгэл, бүрэн шалгалт

**Files:**
- Modify: `docs/improvement/ROADMAP.md` (RM-23 мөр), `docs/improvement/PROGRESS.md`, `CLAUDE.md`:
  - Data model-д `organization_modules`;
  - «Хийгдсэн ажлууд»-д 1 мөр;
  - Conventions-д: «модуль эзэмшсэн action бүр `requireModule` эсвэл тухайн модулийн эрхийг шалгана; шинэ модуль = registry мөр».
- Create: `docs/improvement/PRODUCTION_ROLLOUT_rm23.md` (дараалал: эхлээд SQL → image → `backfill-permissions` → шалгалт; rollback = хүснэгтийг үлдээж image-ийг буцаах, учир нь мөр байхгүй = асаалттай)

- [ ] **Step 1:** Баримтуудыг шинэчлэх.
- [ ] **Step 2:** `npm run verify -- --e2e` → бүгд ногоон (tsc, lint, vitest, build, guard e2e).
- [ ] **Step 3:** Commit `docs(modules): RM-23 roadmap, progress, rollout` → branch `improve/rm23-module-entitlements`, PR base = `master`.
