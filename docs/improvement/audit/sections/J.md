# J — Хувилбар, өгөгдлийн сан, гүйцэтгэл, код, DevOps

Аудитын огноо: 2026-11-11. Код, DB, git-д хүрээгүй. Нотолгоо: `файл:мөр` (кодыг нээж уншсан) эсвэл `npm-audit.json` / `npm-outdated.json` / `static-scan.json` / `BASELINE_METRICS.md`-ийн тоо. DB-д хандаагүй — зөвхөн schema файл. Тооцоо `grep`/скриптээр хийсэн бол тэмдэглэсэн.

Давхардлын тэмдэглэл: нууц үг/session (AUTH-001/002), `organizationId` параметртэй action (SEC-001, PLAT-003) нь G1-д. Энд дахин бичээгүй.

---

## 1. Хувилбар (DEP)

`npm audit`: нийт 65 (critical 3, high 13, moderate 47, low 2); 921 хамаарал (prod 427). `npm outdated`-ийн `current` нь суулгасан хувилбар: next **16.2.6**, better-auth **1.6.23**, zod 4.4.3.

### Critical / High — хүснэгт

| Сан | Төрөл | Хүнд | Засвар | Апп-д хэрхэн хамаарах |
|---|---|---|---|---|
| `next` 16.2.6 | direct | **critical** (20 advisory) | 16.4.5 (minor, `isSemVerMajor:false`) | Доор DEP-001 |
| `better-auth` 1.6.23 | direct | **critical** | 1.7.17 (minor/wanted) | Доор DEP-002 |
| `dompurify` (isomorphic-dompurify 3.19-ээр) | transitive | **critical** | `isomorphic-dompurify` шинэчлэл (4.6.0 = major) эсвэл overrides | Доор DEP-003 |
| `xlsx` 0.18.5 | direct | high | **Засваргүй** (`fixAvailable:false`) | Доор DEP-004 |
| `@tiptap/core` (3.27.1 pin) | direct | high | 3.32.2 (`@tiptap/react`, minor) | `overrides` + pin 3.27.1 нь засварыг хаасан. Editor нь зөвхөн админ/зохиогчийн контент; `mergeAttributes __proto__`/Markdown ReDoS — апп Markdown parse ашигладаггүй (шалгаагүй). Бага эрсдэл, гэхдээ pin шинэчлэх |
| `prosemirror-view` | transitive (tiptap) | high | <1.42.3 → шинэчлэл | Paste XSS — клиент талын editor-т paste хийх хэрэглэгчийн өөрийн браузерт; хадгалагдсан HTML `sanitizeHtml`-ээр цэвэрлэгддэг (`src/lib/sanitize.ts`) тул эрсдэл дунд/бага |
| `zod` 4.4.3 | direct | high | 4.6.7 (minor) | Том коллекц validate хийхэд санах ой дүүрэх DoS. Server action бүр zod хэрэглэдэг, `bodySizeLimit 6mb` (`next.config.ts:7`) хязгаарлана. Засвар хямд — шинэчил |
| `@xmldom/xmldom` | transitive (`mammoth`/`exceljs`) | high | fix байна | Серверт хэрэглэгчийн XML parse хийх зам үгүй (exceljs зөвхөн *бичдэг*; mammoth клиентэд) — бага |
| `undici`, `vite`, `source-map-js`, `brace-expansion`, `js-yaml`, `nanoid`, `postcss`, `sharp` | transitive | high | fix байна (sharp/postcss — `next` 16.4.5-аар) | `vite`/`js-yaml`/`brace-expansion`/`source-map-js` нь dev/build хэрэгсэл — production runtime-д ороогүй. `sharp` нь `next/image`-ийн хамаарал (DEP-001-тэй хамт шийдэгдэнэ) |

Засварлах дараалал: `npm audit fix` (non-major ихэнхийг шийднэ) → next/better-auth/zod/tiptap гараар → xlsx сольж.

#### DEP-001 — `next` 16.2.6: critical RCE/SSRF/proxy bypass-тай хувилбар production-д
- Ангилал: Г (аюулгүй байдал)
- Ач холбогдол: **Ноцтой**
- Байршил: `package.json:51` (`"next": "16.2.6"` pin), `src/proxy.ts:44-46`, `next.config.ts`
- Тайлбар: Advisory-ууд 16.4.0 хүртэлх хувилбарыг хамарна, апп 16.2.6. Хамааралтай нь: (1) **Image Optimization API-ийн RCE/SSRF/DoS** — `next/image` ашиглагддаг (`hr/[id]/page.tsx:3`, `EmployeesTable.tsx:4`, `OrganizationForm.tsx:5` г.м.), `next.config.ts`-д `images` тохиргоо/`unoptimized` байхгүй, `proxy.ts` matcher нь `_next/image`-ийг тусгайлан хасдаг → endpoint нэвтрээгүй хэрэглэгчид нээлттэй. (2) **Server Actions DoS** (апп 77 `"use server"` файлтай). (3) **Middleware/Proxy bypass (Turbopack)** — `build` нь `next build --turbopack` (`package.json:9`). `proxy.ts` нь зөвхөн cookie байгаа эсэх + `x-pathname` header тавьдаг; бодит шалгалт серверт тул шууд нэвтрэлт тойрох боломжгүй, гэхдээ bypass үед `x-pathname` header-ийг клиент өөрөө өгч чадах бол `(app)/layout.tsx:99`, `(guarded)/layout.tsx:14` дахь quiz-taker/compliance хаалт тойрогдож болзошгүй (таамаглал, шалгаагүй). (4) `use cache`, `next/og`, Windows-RCE — апп ашигладаггүй (grep: `next/og`, `"use cache"` байхгүй); production Docker (Linux alpine) тул Windows-RCE хамаагүй.
- Нотолгоо: `npm-audit.json` → next `range: 9.3.4-canary.0 – 16.4.0`, `fixAvailable: next@16.4.5, isSemVerMajor:false`; `grep next/image src` 3+ хуудас.
- Санал болгох засвар: `next`, `eslint-config-next` → 16.4.5 (patch/minor), build+smoke. Түр хугацаанд reverse proxy-д `/_next/image`-ийг хаах эсвэл `images.unoptimized: true`.
- Баталгаажуулалт: Кодоор баталгаажсан (хувилбар, next/image ашиглалт, config-д images байхгүй); proxy bypass → x-pathname нөлөө: Шалгах боломжгүй (dev орчинд турших хэрэгтэй).

#### DEP-002 — `better-auth` 1.6.23: critical "OAuth state → Magic Link" нэвтрэлтийн advisory
- Ангилал: Г
- Ач холбогдол: **Дунд** (advisory critical, гэхдээ апп-д ашиглагдах функц үгүй)
- Байршил: `package.json:36`, `src/lib/auth/server.ts:20-42`
- Тайлбар: Critical (OAuth state → magic link), high (OAuth Proxy, Device login) нь OAuth/magic-link/device плагин ашиглахад хамаарна. Апп зөвхөн `emailAndPassword` (`server.ts:22-25`), плагин/OAuth үгүй → шууд ашиглагдах зам байхгүй. Харин сан нь auth цөм тул нэг minor-ийн шинэчлэл хямд, эрсдэл бага. `drizzle-adapter` (low): PostgreSQL дээр rate limit давах — нэвтрэх endpoint-ийн rate-limit-д хамаарна.
- Нотолгоо: `npm-audit.json` better-auth range `1.3.8-beta.3 – 1.7.6`; `npm-outdated.json` wanted 1.7.17.
- Санал болгох засвар: `better-auth@^1.7.17` (минор), нэвтрэлт/session/`changePassword` тест.
- Баталгаажуулалт: Кодоор баталгаажсан

#### DEP-003 — `dompurify` critical: `sanitize.ts`-д ашиглагддаг, гэхдээ эмзэг горим идэвхгүй
- Ангилал: Г
- Ач холбогдол: **Дунд**
- Байршил: `src/lib/sanitize.ts:1,41`, `src/components/shared/RichTextContent.tsx:15`, `files/_components/file-preview-dialog.tsx:73`
- Тайлбар: `sanitize.ts` `isomorphic-dompurify` ашигладаг (RichTextContent — сервер+клиент; docx preview — клиент). Critical нь `SAFE_FOR_TEMPLATES` bypass, high/moderate нь `IN_PLACE` горим. Апп CONFIG-д (`sanitize.ts:30-35`) эдгээрийг ашигладаггүй (`grep IN_PLACE|SAFE_FOR_TEMPLATES|RETURN_DOM` — 0), `ALLOWED_TAGS` whitelist. Ашиглагдах зам үгүй тул бодит нөлөө бага; гэхдээ sanitizer нь XSS-ийн цорын ганц хамгаалалт тул шинэчлэх нь зүйтэй. Anchor: `dangerouslySetInnerHTML` ердөө 2 газар, хоёулаа sanitize-аар дамждаг.
- Нотолгоо: `npm-audit.json` dompurify `<=3.4.16`, via `SAFE_FOR_TEMPLATES`/`IN_PLACE`; `sanitize.ts:30 CONFIG` нь тэдгээрийг агуулаагүй.
- Санал болгох засвар: `isomorphic-dompurify`-г 4.x руу (major — API ижил, `sanitizeHtml` unit тест нэм) эсвэл `overrides: { dompurify: ">=3.5" }`.
- Баталгаажуулалт: Кодоор баталгаажсан

#### DEP-004 — `xlsx` 0.18.5: засваргүй prototype pollution + ReDoS, хэрэглэгчийн файл parse хийдэг
- Ангилал: Г
- Ач холбогдол: **Дунд**
- Байршил: `package.json:62`, `src/server/actions/quiz-import.ts:44-45` (мөн `crossword-import.ts:44`, `wordsearch-import.ts:45`), `files/_components/file-preview-dialog.tsx:83`
- Тайлбар: npm-ийн `xlsx` нь засваргүй (SheetJS npm-д шинэчлэгдэхээ больсон). Серверт 3 import action хэрэглэгчийн `.xlsx`-ийг `XLSX.read`-ээр parse хийнэ (эрх: quiz:manage г.м. — ердийн ажилтан биш, `sniffExcel` magic bytes + 10MB хязгаартай). Клиентэд файл хадгалагчийн preview. ReDoS нь сервер процессыг гацаана (нэг instance, SSE/in-process timer-тэй — DoS нөлөө бүх хэрэглэгчид).
- Нотолгоо: `npm-audit.json` xlsx `fixAvailable:false`, `range:*`; `quiz-import.ts:45 XLSX.read(...)`.
- Санал болгох засвар: SheetJS-ийн CDN tarball (0.20.x) эсвэл бусад сан (`exceljs` аль хэдийн хамаарал — унших хэсэгт шилжүүл → `xlsx`-ийг хас). Parse-ийг цагийн хязгаартай/тусгаарлаж.
- Баталгаажуулалт: Кодоор баталгаажсан

### Major шинэчлэлүүд (breaking change эрсдэл)

| Сан | Одоо → Сүүлийн | Эрсдэл |
|---|---|---|
| `typescript` 5.9 → 7.0 | **Өндөр** — шинэ компилятор (native), `tsc`/`next` plugin тохирол, 1100 файлд шинэ алдаа гарч болно | Хойш тавь, Next-ийн дэмжлэг батлагдсаны дараа |
| `eslint` 9 → 10 | Дунд — flat config заавал, `eslint-config-next` дэмжлэг шалга; одоогийн config эвдэрсэн (CODE-001) | Config засахтай хамт |
| `vitest` 4 → 5 | Бага-дунд — 11 тест файл; config энгийн | Аюулгүй |
| `isomorphic-dompurify` 3.19 → 4.6 | Дунд — sanitize.ts API (`addHook`, `sanitize`) тохирно уу шалга; DEP-003-ыг шийднэ | Тестээр |
| `postgres` 3.4 → 4.0 | Дунд — `src/db/index.ts` pool сонголтууд (`max`, `idle_timeout`) өөрчлөгдсөн байж магадгүй; drizzle-orm 0.45 дэмжлэг шалга | Хойш тавь |
| `@hookform/resolvers` 5 → 7 | Дунд — zod 4 + `zodResolver` cast (CLAUDE.md-н `as Resolver<...>`) төрлийн өөрчлөлт | zod шинэчлэлтэй хамт |
| `dotenv` 17 → 18 | Бага | Аюулгүй |
| `@types/node` 20 → 26 | Бага — Docker image Node 22, `@types/node@22` таарна | 22 болго |

Мөн `react` 19.2.6 → 19.3.1, `drizzle-orm` 0.45.2 → 0.45.4, `drizzle-kit` 0.31.10 → 0.31.11: минор, хамт шинэчил.

---

## 2. Өгөгдлийн сан (DB)

Хэмжилт (schema файлаас скриптээр, 126 хүснэгт): `.references(` бүхий 319 FK; үүнээс **ямар ч index/unique-ийн тэргүүлэх багана биш 231 FK** (organization_id 83). Эвристик — олон баганат unique-ийн *эхний* баганыг л хамгаалсан гэж тооцсон. 0 `pgEnum`, 0 `check(`.

#### DB-001 — Хамгийн халуун query-нуудын баганад index байхгүй: `tasks`, `notifications`, `user_roles`, `sessions`, `users.organization_id`
- Ангилал: Ж
- Ач холбогдол: **Дунд**
- Байршил: `src/db/schema/tasks.ts:32-43` (файлд ганц `index(` үгүй), `notifications.ts:5-18` (0 index), `rbac.ts:35-46` (`user_roles`), `users.ts:5-12, 53-61` (`users.organization_id`, `sessions.user_id`/`organization_id`), `users.ts:38-46` (`user_org_units`)
- Тайлбар: Layout хуудас бүрт (BASELINE §4) `user_roles ⋈ roles` (~3/хуудас), `users where id` (PK, ok), `notifications where user_id,org_id,is_read`, `tasks` (overdue/due-soon), `employee_badges`, `user_org_units where user_id` гүйцэтгэгддэг. Эдгээрийн фильтр баганууд (`user_roles.user_id`, `notifications.user_id`, `tasks.assigned_to`, `user_org_units.user_id`, `sessions.user_id`) indexгүй → өгөгдөл өсөхөд (одоо dev DB 2 org) seq scan. Postgres нь FK дээр автомат index үүсгэдэггүй. Baseline нь жижиг өгөгдөлтэй тул query < 2мс — энэ нь *нууцалж* байна.
- Нотолгоо: `grep -c "index(" tasks.ts notifications.ts` = 0; `rbac.ts` `userRoles`-д `(t) =>` хэсэг үгүй.
- Санал болгох засвар: `notifications(user_id, is_read, created_at desc)`, `tasks(assigned_to, status, due_date)` + `tasks(organization_id, org_unit_id)`, `user_roles(user_id)`, `user_org_units(user_id)`, `sessions(user_id)`; бусад `*.organization_id` болон `employee_id`/`user_id` FK-д ачааллаар нь (HR хүснэгтүүд: `employee_education`, `employee_family`… `employee_id`).
- Баталгаажуулалт: Кодоор баталгаажсан

#### DB-002 — Бусад том FK бүлэг indexгүй (жагсаалт)
- Ангилал: Ж
- Ач холбогдол: **Бага** (одоо), өгөгдөл өсөхөд Дунд
- Байршил: `announcements.ts` (`announcement_reads.user_id`, `_targets.user_id`), `feed.ts` (`feed_reactions.user_id`, `feed_poll_votes.user_id`, `kudos_recipients.user_id`, `feed_post_media.post_id`), `quiz.ts` (`quiz_attempts.user_id`, `quiz_targets.user_id`, `live_participants.user_id`), `crossword.ts`/`wordsearch.ts` (`*_attempts.user_id`), `letters.ts` (`letter_recipients.user_id`), `kpi.ts` (`kpi_values.user_id`), `shift-types.ts` (`schedule_entries.employee_id`), `performance-evaluations.ts` (`employee_id`), `audit.ts:10` (`audit_logs.actor_user_id`), `chat.ts` (`message_reactions.user_id`), `survey.ts` (`survey_responses.user_id`), `employee-*.ts` (`employee_id` 14 хүснэгт), `annual-leave.ts` (`annual_leave_requests.employee_id`)
- Тайлбар: "миний X" төрлийн асуулга (`where user_id =`) болон устгалын cascade-ийн лавлагаа нь seq scan болно. `audit_logs`, `chat_messages`, `feed`, `quiz`-д зарим composite index байгаа (`audit_logs_org_created_idx`, `chat_msg_conv_created_idx`, `cm_user_idx`) — сайн; `notifications` нь хамгийн хурдан өснө, гэхдээ index огт үгүй (DB-001).
- Нотолгоо: `/tmp` скрипт: 319 FK-аас 231 тэргүүлэх index-гүй.
- Санал болгох засвар: Хамгийн их уншигддаг user/employee баганаас эхэл; нэг drizzle `index()`-ийг хүснэгт бүрт нэм.
- Баталгаажуулалт: Кодоор баталгаажсан

#### DB-003 — Cascade-ийн эрсдэл: устгалын "дарааллын" тууштай бус
- Ангилал: Ж
- Ач холбогдол: **Дунд**
- Байршил: `src/db/schema/tasks.ts:41-42, 58, 73` (assigned_by/assigned_to/requested_by/actor_id → `users` **cascade**), `feed.ts:31` (`author_id` cascade), `meetings.ts:38-39` (`created_by` **restrict**), `audit.ts:7-10` (org cascade, actor **set null**), `files.ts:48` (set null)
- Тайлбар: 251 `onDelete: "cascade"` vs 66 `set null/restrict`. `users` (эсвэл `organizations`)-ийг устгахад: байгууллага → бүх org-ийн хүснэгт + **audit_logs** устна (аудит нотолгоо хамт алдагдана); хэрэглэгч → түүний `tasks` (өөр хүнд оноосон ч assigned_by cascade), feed post, review/quiz оролдлого, notification устна. Харин `meetings.created_by` restrict тул хэрэглэгч устгахад алдаа. Кодод `db.delete(users)`/`db.delete(organizations)` **байхгүй** (grep 0) → soft-delete (`is_active`) ашиглаж байгаа тул эрсдэл *нуугдмал*: гараар SQL, `scripts/cleanup-test-data.ts`, эсвэл ирээдүйн "hard delete" feature-д гэнэт өгөгдөл устна. Цагаар `tasks.assigned_by`-г cascade-аас `restrict/set null` болгох нь зөв.
- Нотолгоо: `tasks.ts:41 assignedBy ... onDelete: "cascade"`; `meetings.ts:39 onDelete: "restrict"`.
- Санал болгох засвар: Түүхэн бичлэг (`created_by`, `assigned_by`, `author_id`, audit actor) → `set null`/`restrict`; org устгах нь зөвхөн архив (is_active). Бодлогоо баримтжуул.
- Баталгаажуулалт: Кодоор баталгаажсан

#### DB-004 — Soft delete тууштай бус
- Ангилал: Ж
- Ач холбогдол: **Бага**
- Байршил: `chat.ts:21,62`, `feed.ts:46,94` (`deleted_at`); `users.ts`, `organizations.ts`, `kpi.ts`, `badges.ts` (`is_active`); бусад (tasks, meetings, plans…) hard delete эсвэл status
- Тайлбар: Зөвхөн 4 хүснэгт `deleted_at`, хэд хэдэн хүснэгт `is_active`, бусад нь тусгай төлөвгүй. Хэрэглэгч бүтэн шүүлтүүрийн (`deleted_at is null`) дүрэм тус бүрт гараар давтагдах тул алдах эрсдэлтэй. CLAUDE.md-д "No hard delete" гэж зөвхөн plans/meetings-д тодорхой.
- Нотолгоо: `grep deletedAt src/db/schema` — chat, feed л.
- Санал болгох засвар: Бодлого батал (юу soft, юу hard), нэг загвар.
- Баталгаажуулалт: Кодоор баталгаажсан

#### DB-005 — Migration stale, `db:push`-аар production схем удирдах
- Ангилал: Ж
- Ач холбогдол: **Дунд**
- Байршил: `src/db/migrations/` (17 sql, `0014_group_tasks.sql` хамгийн сүүлийнх), `package.json:14` (`db:push`), `DEPLOYMENT.md:19-24`, `scripts/create-audit-logs-table.ts`, `create-children-table.ts`, `create-holidays-table.mjs`, `apply-leave-migration.mjs`; `dbpush_*.txt`, `push-*.txt` (root)
- Тайлбар: Схем 126 хүснэгт, миграци 17 (0011 давхар нэртэй: `0011_task_parent.sql`, `0011_wet_karen_page.sql`; `0012_meetings`, `0013_must_change_password` гараар нэртэй → drizzle journal-аас гадуур байж болно, `meta/_journal.json` 90 мөр). Production-д `drizzle-kit push` нь (a) интерактив, (b) багана/хүснэгт устгах асуулт гаргаж **өгөгдөл устгах** эрсдэлтэй, (c) revert/аудит/ревью үгүй, (d) `drizzle-kit` image-д ороогүй тул host-оос DB порт руу шууд ажиллуулдаг (`DEPLOYMENT.md:20-24`). Ad-hoc `create-*-table` скриптүүд нь drift-ийн нотолгоо. Давтан ажиллуулахад аюулгүй эсэх: `push` нь diff-д суурилдаг тул идемпотент боловч *нэр солих* (rename)-ийг drop+create гэж үзнэ (өгөгдөл алдагдана); `create-*.ts` скриптүүдийн идемпотент эсэхийг шалгаагүй.
- Нотолгоо: `ls src/db/migrations | wc -l` = 17 (+meta); `CLAUDE.md`: "src/db/migrations/ is stale".
- Санал болгох засвар: `drizzle-kit generate` baseline → зөвхөн `migrate` production-д; push-г зөвхөн dev.
- Баталгаажуулалт: Кодоор баталгаажсан

#### DB-006 — Төлөвийн баганууд CHECK/enum-гүй (varchar)
- Ангилал: Ж
- Ач холбогдол: **Бага**
- Байршил: schema бүхэлдээ: 0 `pgEnum`, 0 `check(`; ~27 `status|type|mode|kind` varchar (`feed.ts:33 type varchar(20) // "post"|"kudos"|"poll"|"auto"`, `audit.ts` `result`, `tasks.ts` status/priority …)
- Тайлбар: Зөвшөөрөгдсөн утгыг зөвхөн TS/Zod хамгаална; шууд SQL/скрипт/`db:push` нь буруу утга оруулж чадна. Тоон баганууд (`score 0-100`, `weight`) CHECK үгүй.
- Санал болгох засвар: Чухал төлөвт (tasks.status, plans.status, evaluations) `check()`; эсвэл `pgEnum`.
- Баталгаажуулалт: Кодоор баталгаажсан

Нэмэлт (бага): `src/db/index.ts:6` `migrationClient` модуль ачаалах бүрт үүснэ (lazy connect тул хямд); pool `max: 20` (`:13`) — layout-ийн ~37 query-тэй, ~200 зэрэг хэрэглэгчид хүрэлцэхгүй байж болзошгүй (PERF-001-ийг үз).

---

## 3. Гүйцэтгэл (PERF)

#### PERF-001 — Layout хуудас бүрт ~37 query, давхардсан эрхийн query
- Ангилал: Ж
- Ач холбогдол: **Дунд**
- Байршил: `src/app/(app)/layout.tsx:32-80`, `src/lib/rbac/index.ts:39-57` (`isSuperAdmin`), `:62-70` (`getSessionOrgId`), `:73-93` (`getMyPermissions`)
- Тайлбар: BASELINE §4: ≈37 query/хуудас (311 өвөрмөц, 30 972 дуудлага/824 хуудас). Шалтгаан (кодоор):
  1. `isSuperAdmin()` **cache() үгүй** (`rbac:39`) — `getMyPermissions` (cache), `requirePermission`, `requireAnyPermission` бүр дахин дууддаг; дотроо 2 дараалсан query (`user_roles ⋈ roles` → `roles where id in`) — нэг JOIN болно. Layout + хуудас бүрийн action → ~3 удаа (BASELINE: 2296 дуудлага).
  2. `getMyPermissions` `role_permissions ⋈ permissions` (~48 мөр) хуудас бүр 2 удаа (1784 дуудлага, 85 632 мөр) — нэг хүсэлтэд cache байх ёстой ч `requirePermission` нь `getMyPermissions`-г дахин ашигладаггүй байж магадгүй (тусдаа query).
  3. `users.organization_id where id` ~4 удаа (3295): layout `:36-45`, `getSessionOrgId`(cache), `getOrgBrandingByUserId` (`get-org-branding.ts` sessions→users→org JOIN), `getProfileStatus`, `getUnreadAnnouncementCount` г.м. тус бүр өөрөө авна.
  4. Layout дотор **4 "бичдэг" шалгалт** (`checkDueSoonNotifications`, `checkAutoFeedPosts`, `checkBadgesDaily`, `checkLeaveReturns`, `:55-58`) хуудас бүрд ажиллана — өдөрт нэг удаа л хийх ажил хуудас бүрт SELECT-ээр "өнөөдөр хийгдсэн эсэх" шалгана (`SELECT CURRENT_DATE::text` 2472 дуудлага). Нэгэн зэрэг уралдаж давхар бичих эрсдэл (SEC-001-тэй холбоотой).
  5. `getUnreadCount` (`notifications.ts:47-63`) мөр бүрийг татаад `rows.length` — COUNT биш (808 дуудлага, 4 848 мөр). `notification-bell.tsx:39` 60 сек тутам дуудна. Уншаагүй олон болбол мөр бүр дамжина.
  6. `getUnreadAnnouncementCount`, `getUnreadLetterCount`, `getUnreadRequestCount`, `getMyBriefing`, `resolveFeaturedTiers` (дараалсан, `Promise.all`-ээс гадуур `:67-73`) — хуудас бүр.
  7. `getSession` layout, guarded layout, action бүрт (cookie cache байгаа эсэх тодорхойгүй).
  Pool `max: 20` (`db/index.ts:13`) × 200 зэрэг хэрэглэгч × 37 query → холболтын дараалал үүснэ.
- Нотолгоо: `rbac/index.ts:39 export async function isSuperAdmin` (React `cache` үгүй); `notifications.ts:62 return rows.length`; `layout.tsx:67 await resolveFeaturedTiers` (Promise.all-ээс гадуур).
- Санал болгох засвар: `isSuperAdmin`-г нэг JOIN болгож `cache()`-д ороо; зөвшөөрлийг нэг cached `loadAuthContext(userId)` (orgId, isSuperAdmin, permissions) болго, `requirePermission` түүнийг ашигла; `getUnreadCount` → `count()`; өдөр тутмын 4 шалгалтыг `users.last_daily_check_date` эсвэл in-process Map-аар 1 query/өдөр болго (эсвэл cron); `resolveFeaturedTiers`-г Promise.all-д оруул.
- Баталгаажуулалт: Кодоор баталгаажсан (тоо — BASELINE; кодын мөр — шалгасан). Хуудас бүрийн яг query-ийн тоо: Шалгах боломжгүй (DB-д хандаагүй).

#### PERF-002 — Жагсаалтын pagination байхгүй / хязгаарлагдмал
- Ангилал: Ж
- Ач холбогдол: **Дунд**
- Байршил: `src/server/actions/` — 440 `.limit(`, 5 `.offset(` (`grep`, нийт 77 `use server` файл)
- Тайлбар: Бараг бүх жагсаалт (users, employees, tasks, audit) бүгдийг эсвэл тогтмол `limit`-ээр татаж, клиент талд шүүнэ. `getAuditLogs` `limit` параметртэй (`audit.ts:88`), `getNotifications` `limit` (`notifications.ts:44`) — гэхдээ cursor/offset үгүй. Offset-тай нь 5 газар л. `audit_logs` хамгийн хурдан өсөх хүснэгт (index байгаа: org+created_at). 10 байгууллага × олон мянган ажилтан/даалгавар дээр `/users`, `/hr`, `/tasks` бүгдийг татна.
- Нотолгоо: `grep -rn "offset(" src/server | wc -l` = 5.
- Санал болгох засвар: Том хүснэгтүүдэд (users, hr, tasks, audit-logs, notifications, chat) server-side pagination; `DataTable` shared-д хуудаслалт.
- Баталгаажуулалт: Кодоор баталгаажсан (тоо); хуудас тус бүрийн нөлөө: Шалгах боломжгүй

#### PERF-003 — Bundle: том сангууд (dynamic import хийсэн, гэхдээ шалгаж баталгаажуул)
- Ангилал: Ж
- Ач холбогдол: **Бага**
- Байршил: `file-preview-dialog.tsx:70,83` (`import("mammoth")`, `import("xlsx")`), `MonthlyScheduleClient.tsx:318` (`import("exceljs")`), `quiz-import.ts:44` (server), `api/*/route.ts` (server-д статик `exceljs`)
- Тайлбар: Бүх клиент талын xlsx/exceljs/mammoth нь **dynamic import** → гол bundle-д орохгүй (BASELINE: ихэнх хуудас 383–510 KB JS; хамгийн том chunk 909 KB xlsx+exceljs, 576 KB mammoth, 412 KB tiptap нь lazy). `ImportQuestionsDialog.tsx` хоёр газар `xlsx` үгийг агуулсан боловч статик import олдсонгүй (grep: `from "xlsx"` 0) — сайн. `jspdf`/`html2canvas` зөвхөн `CertificateButton.tsx`, `MonthlyScheduleClient.tsx`-д (шалгаагүй: dynamic эсэх). Tiptap editor-ийг ашигладаг хуудсууд дээр 412 KB ачаална. 285 `"use client"` файл; хамгийн том клиент компонентууд: `EmploymentTab.tsx` 1939 мөр, `MessageArea.tsx` 1173, `MiniChatWindow.tsx` 1057 — хуваагдаагүй.
- Нотолгоо: `grep "from \"xlsx\"\|from \"exceljs\|from \"mammoth" src` → зөвхөн server файл; клиентэд `import(`.
- Санал болгох засвар: `jspdf`/`html2canvas`/tiptap-г `next/dynamic`-аар; `EmploymentTab`-ийг tab тус бүрээр хуваа.
- Баталгаажуулалт: Кодоор баталгаажсан (xlsx/exceljs/mammoth); jspdf/html2canvas dynamic эсэх: Шалгах боломжгүй

Бага: `/tasks` TTFB 9 мс, 14 хүсэлт (BASELINE §3) — бусдаас зөрүүтэй, redirect байж болзошгүй (шалгаагүй).

---

## 4. Код (CODE)

#### CODE-001 — ESLint config эвдэрсэн: lint бүрэн ажиллахгүй
- Ангилал: Ж
- Ач холбогдол: **Дунд**
- Байршил: `eslint.config.mjs:6-15`, `package.json:10` (`"lint": "eslint"`)
- Тайлбар: `FlatCompat().extends("next/core-web-vitals","next/typescript")` нь `eslint-config-next@16.2.6` (одоо **native flat config** экспортлодог: `exports` → `./core-web-vitals`, `./typescript`) plugin объектуудыг legacy хөрвүүлэхдээ circular structure үүсгэж "Converting circular structure to JSON" алдаагаар унадаг (BASELINE §1). Үр дүн: lint 0 хамгаалалт, 1100 файлд `react-hooks`, `no-explicit-any`, a11y дүрэм шалгагдахгүй.
- Нотолгоо: `eslint.config.mjs:6 new FlatCompat(...)`; `node_modules/eslint-config-next/package.json` exports `./core-web-vitals`.
- Санал болгох засвар: `import next from "eslint-config-next/core-web-vitals"; import ts from "eslint-config-next/typescript";` гэж `export default [...next, ...ts, {ignores}]`; `@eslint/eslintrc` хамаарлыг хас.
- Баталгаажуулалт: Кодоор баталгаажсан (config + exports); яг crash-ийн stack: BASELINE-ээс

#### CODE-002 — `err.message`-ийг хэрэглэгчид буцаах (52 газар)
- Ангилал: Г/Ж
- Ач холбогдол: **Дунд**
- Байршил: `static-scan.json` `errMessageLeak` 52 — `announcements.ts` 8 (жишээ `:265,442,475,566`), `roles.ts` 6, `org-units.ts` 5, `unit-types.ts` 5, `positions.ts` 4, `users.ts` 4 …
- Тайлбар: `catch (err) { return { ok:false, error: err instanceof Error ? err.message : "Алдаа гарлаа." } }` загвар. DB/Drizzle алдаа (FK violation, constraint нэр, SQL хэсэг), `AuthError` дотоод мессеж хэрэглэгч рүү шууд гарна — мэдээлэл алдагдал + Монгол бус англи мессеж (CLAUDE.md: бүх текст Монгол). G1 шалгалтаар: байгууллага байхгүй үеийн FK алдаа `err.message`-ээр гарна.
- Нотолгоо: `announcements.ts:265 error: err instanceof Error ? err.message : "Алдаа гарлаа."`
- Санал болгох засвар: `toActionError(err)` helper (`AuthError`/тодорхой `UserError` → мессеж; бусад → лог + ерөнхий Монгол мессеж); 52 газрыг солих.
- Баталгаажуулалт: Кодоор баталгаажсан

#### CODE-003 — Олон алхамт бичилт транзакцгүй (static-scan: 174 / 272)
- Ангилал: Ж
- Ач холбогдол: **Дунд**
- Байршил: `static-scan.json` `actions`: 272 action өгөгдөл бичдэг, **99** нь `db.transaction`, **174** нь бичдэг боловч транзакцгүй
- Тайлбар: CLAUDE.md: "Multi-step mutations ... must be wrapped in db.transaction()". 174-ийн ихэнх нь нэг INSERT/UPDATE (зөв) боловч эвристик нь олон алхмыг ялгаагүй. Нийтлэг дүр зураг: үндсэн бичилт → хоёрдогч INSERT (audit/нэмэлт мөр) → `revalidatePath`; дунд нь унавал хагас хадгалагдсан өгөгдөл (жишээ нь G1: `forceChangePassword` 2 UPDATE, `setPrimaryAssignment`). `notify` дотроо `catch {}`-д залгидаг тул үндсэн үйлдэлд нөлөөгүй ч мэдэгдэл алдагдана.
- Нотолгоо: `static-scan.json`: `actions.filter(writes && !transaction).length` = 174.
- Санал болгох засвар: Эхлээд `writes && !transaction`-ийг гараар ангилж (олон `await db.insert|update`-тэйг) ~30-60-г tx-д ороо; ESLint/тест дүрэм нэм.
- Баталгаажуулалт: Кодоор баталгаажсан (тоо); алийг нь хэрэгтэйг ангилах: Шалгах боломжгүй (нэг бүрчлэн шалгаагүй)

#### CODE-004 — `await notify(...)` (2) ба `notify` дотор шууд insert
- Ангилал: Ж
- Ач холбогдол: **Бага**
- Байршил: `src/server/actions/tasks.ts:936`, `tasks.ts:1064` (`await notify({`) — CLAUDE.md: `void notify(...)`; `src/lib/notify.ts:36` (`db.insert(notifications)`), `badges-auto.ts:104`, `leave-auto.ts:157` (`rawInsertNotify` — `notify`-г тойрсон шууд insert)
- Тайлбар: `await notify` нь хүсэлтийг удаашруулна (actor нэр SELECT + INSERT). `notify` нь `catch {}` тул алдаа хаагдана. `rawInsertNotify` 3: `notify.ts:36` өөрөө (зөв), `badges-auto`/`leave-auto` actorId байхгүй системийн мэдэгдэл тул `notify`-г тойрсон — actor-aware dedup/нэр дүрмээс гадуур.
- Нотолгоо: `tasks.ts:936 await notify({`
- Санал болгох засвар: `void notify(...)`; системийн мэдэгдэлд `notifySystem()` helper.
- Баталгаажуулалт: Кодоор баталгаажсан

#### CODE-005 — Давхардсан логик (formatDate, төлөвийн map)
- Ангилал: Ж
- Ач холбогдол: **Бага**
- Байршил: локал `function formatDate` — `DisabilityBreakdownCard.tsx:6`, `LeaveBreakdownCard.tsx:33`, `BatchList.tsx:34`, `MyTasksTabs.tsx:32`, `UnitTasksTabs.tsx:44`, `tasks/[id]/page.tsx:42` (+ `formatDateShort`, `formatDateRange`); `toLocaleDateString|Intl.DateTimeFormat` 21 газар; `STATUS_LABELS|statusLabels` 38 файл; `const PRIORITY|STATUS_* =` 33
- Тайлбар: CLAUDE.md: "All formatting goes through src/lib/utils/format.ts — never inline". Дор хаяж 6 локал `formatDate` + 21 inline форматлалт стандартыг зөрчинө. Төлөв/чухлын шошго, өнгөний map-ууд (38 файл) ижил утгыг давтана (`StatusBadge` shared байгаа ч).
- Нотолгоо: `grep -rn "function formatDate" src` → 6 локал.
- Санал болгох засвар: `format.ts`-д шилжүүл; `src/lib/constants/status.ts`-д нэг map.
- Баталгаажуулалт: Кодоор баталгаажсан

#### CODE-006 — Хэт том файлууд
- Ангилал: Ж
- Ач холбогдол: **Бага**
- Байршил: `hr/[id]/_components/EmploymentTab.tsx` 1939 мөр, `server/actions/annual-leave.ts` 1610, `meetings.ts` 1575, `feed.ts` 1339, `file-repository.ts` 1327, `okr.ts` 1191, `tasks.ts` 1179, `announcements.ts` 1177, `chat/MessageArea.tsx` 1173, `hr-dashboard.ts` 1168 …
- Тайлбар: CLAUDE.md "small, single-purpose" зөрчинө. `EmploymentTab` нь клиент компонент (bundle + re-render). 1000+ мөртэй 14+ файл; action файл бүр (`"use server"`) бүх export-ийг клиентэд ил болгодог тул том файл = том хандалтын гадаргуу (SEC-001-ийн шалтгаан).
- Нотолгоо: `wc -l` дээр топ жагсаалт.
- Санал болгох засвар: Модуль тус бүрээр `queries.ts`/`mutations.ts`/`internal.ts` (`"use server"`-гүй дотоод helper) болгон хуваа.
- Баталгаажуулалт: Кодоор баталгаажсан

#### CODE-007 — `any` / `eslint-disable` (бага)
- Ангилал: Ж
- Ач холбогдол: **Бага**
- Байршил: `grep -rnE ": any\b|as any\b|<any>|any\[\]" src` = **24**; `eslint-disable` = **40**
- Тайлбар: TS 0 алдаа (BASELINE), `any` цөөхөн, сайн. `eslint-disable` 40 — lint ажиллахгүй (CODE-001) тул одоо утгагүй, config засмагц дахин үнэлэх.
- Санал болгох засвар: CODE-001-ийн дараа `no-explicit-any`-г шалга.
- Баталгаажуулалт: Кодоор баталгаажсан

Бусад: 934 hardcoded өнгө (static-scan `colors`) — Ж-ийн хэсэг биш, UI хэсэгт. `alertCalls` 1: `users/[id]/edit/_components/AssignmentsSection.tsx:143` (Бага).

---

## 5. DevOps (OPS)

#### OPS-001 — Хувийн өгөгдөл git-д tracked: DB dump, ажилтны зураг, түр лог
- Ангилал: Г/Ж
- Ач холбогдол: **Ноцтой**
- Байршил: tracked: `backup_before_cleanup.dump` (387 KB), `backup_before_url_fix.dump` (340 KB) (`git ls-files`), `public_uploads_backup_before_move/**` (16 файл, ажилтны зураг `employee-photos/…png`, avatars), `public/uploads/avatars/*` (tracked), `dbpush_err.txt`, `dbpush_out.txt`, `push-err.txt`, `push-input.txt`, `push-out.txt`, `push_err.txt`, `push_out.txt`, `test-hr.mjs`, `test-hr-debug.mjs`; `.gitignore:48-50` (`/backups/`, `*.dump`) нь **хожим** нэмэгдсэн тул аль хэдийн tracked файлд нөлөөгүй. Эхний commit `35655ca`.
- Тайлбар: DB dump (HR өгөгдөл: register_no, утас, нууц үгийн hash — `users.password_hash`/`accounts.password` агуулсан байж болно) болон ажилтны зураг нь repo-д, түүхэнд. Remote одоогоор тохируулаагүй (`git remote -v` хоосон) тул хараахан гадагш гараагүй; гэхдээ push/clone/GitHub-д оруулахад бүх түүх хамт гарна. `push-input.txt` г.м. файлд `DATABASE_URL`/нууц байж болзошгүй (агуулгыг уншаагүй — Шалгах).
- Нотолгоо: `git ls-files | grep -i dump` → 2 файл; `git ls-files | grep -c public_uploads_backup` = 16.
- Санал болгох засвар: `git rm --cached` + түүхээс цэвэрлэх (`git filter-repo`) remote нэмэхээс өмнө; dump-д орсон нууц үгийн hash-ыг солих; `.gitignore`-д `public/uploads/*`, `public_uploads_backup*`, `push*.txt`, `dbpush*`.
- Баталгаажуулалт: Кодоор баталгаажсан (tracked байдал); dump/txt-ийн агуулга: Шалгах боломжгүй (нээгээгүй)

#### OPS-002 — CI/CD байхгүй, тестийн хамрах хүрээ нарийн
- Ангилал: Ж
- Ач холбогдол: **Дунд**
- Байршил: `.github/` үгүй (`ls .github` алдаа); `vitest.config.ts:8` (`include: ["src/**/*.test.ts"]`); `tests/e2e/` (Playwright: audit/baseline зөвхөн аудитын харнесс)
- Тайлбар: Pipeline үгүй → `tsc`, `lint` (эвдэрсэн), `test`, `build`, `npm audit` автоматаар ажиллахгүй. Unit тест 11 файл / 219 тест нь зөвхөн цэвэр функц (`format`, `leave-entitlement`, `night-hours`, `parse-register`, `service-duration`, `meeting-utils`, crossword/wordsearch generate/scoring/import-parse). **77 server action файл (≈512 export), RBAC, multi-tenant тусгаарлалт, үнэлгээний тооцоо, `calcAssignmentScore`-д тест үгүй**. `environment: "node"`, `src/**/*.test.ts` тул `.tsx` тест тохируулаагүй. E2E зөвхөн аудитын харнесс (`tests/e2e/audit`, `baseline`), регрессийн багц биш.
- Нотолгоо: `find . -name "*.test.ts*"` → 11 файл (src/lib).
- Санал болгох засвар: GitHub Actions: install → tsc → lint → vitest → build → `npm audit --omit=dev`; RBAC/org-isolation integration тест (access-matrix харнессыг CI-д).
- Баталгаажуулалт: Кодоор баталгаажсан

#### OPS-003 — Логжуулалт/мониторинг/health байхгүй
- Ангилал: Ж
- Ач холбогдол: **Дунд**
- Байршил: `src/` бүхэлдээ (`grep console.* src` = 56; `pino|winston|sentry` = 0); `src/app/api/` (health endpoint үгүй); `Dockerfile`, `docker-compose.yml` (`HEALTHCHECK`/`healthcheck:` үгүй)
- Тайлбар: Бүтэцлэсэн лог, алдаа цуглуулалт, метрик, `/api/health` үгүй. `notify`, `getMyBriefing().catch(() => null)` (`layout.tsx:60`), `getMyPermissions` `catch { return [] }` (`rbac:96`) алдааг чимээгүй залгина → эрхийн query унавал хэрэглэгч "эрхгүй" болж харагдана (fail-closed боловч оношлох боломжгүй). Docker `restart: unless-stopped` байгаа боловч app гацвал (in-process timer, SSE, DB холболт) илрүүлэх health үгүй. Архитектур: нэг instance (SPOF).
- Нотолгоо: `grep -rln "healthcheck" Dockerfile docker-compose.yml` → 0.
- Санал болгох засвар: `/api/health` (DB ping), compose `healthcheck`, `console.error` → нэг `logger` + (сонголт) Sentry; `catch {}`-д хамгийн багадаа лог.
- Баталгаажуулалт: Кодоор баталгаажсан

#### OPS-004 — Dockerfile: root-оор эхэлж су-exec, HEALTHCHECK байхгүй, DB порт, нууц
- Ангилал: Г/Ж
- Ач холбогдол: **Дунд**
- Байршил: `Dockerfile:56-60, 63-66`, `docker-entrypoint.sh:8-18`, `docker-compose.yml:20-22,40-41`, `Dockerfile:12` (`npm ci --legacy-peer-deps`)
- Тайлбар: (1) Процесс `su-exec nextjs` ашиглан non-root болдог — сайн, гэхдээ entrypoint root-оор `chown -R` (volume том бол удаан). `USER` тавиагүй (зориуд, тайлбарласан). (2) `HEALTHCHECK` үгүй (OPS-003). (3) `docker-compose.yml:20` DB порт зөвхөн `127.0.0.1` — сайн; `app` порт `3000:3000` бүх интерфейс (TLS/reverse proxy байхгүй; `NEXT_PUBLIC_APP_URL`/`BETTER_AUTH_URL` http байх магадлал → cookie `secure` тохиргоо шалгах). (4) `--legacy-peer-deps` нь peer зөрчлийг нууна. (5) Нууц (`BETTER_AUTH_SECRET`, `NEXT_SERVER_ACTIONS_ENCRYPTION_KEY`, DB нууц үг) `.env.production`/build ARG-аар; `NEXT_SERVER_ACTIONS_ENCRYPTION_KEY` нь build ARG → `docker history`-д харагдана. (6) Суурь image `node:22-alpine` pin-гүй digest. (7) `private/` нь `.dockerignore`-д орсон (сайн).
- Нотолгоо: `Dockerfile:12`, `docker-compose.yml:41 ports "3000:3000"`.
- Санал болгох засвар: HEALTHCHECK; reverse proxy (TLS) ард 127.0.0.1:3000; encryption key-г runtime env болго эсвэл build secret (`--mount=type=secret`).
- Баталгаажуулалт: Кодоор баталгаажсан

#### OPS-005 — Security headers/next.config хоосон
- Ангилал: Г
- Ач холбогдол: **Дунд**
- Байршил: `next.config.ts:3-12`, `src/proxy.ts`
- Тайлбар: Зөвхөн `output: standalone` ба `serverActions.bodySizeLimit`. `headers()` үгүй: CSP, `X-Frame-Options`/`frame-ancestors` (clickjacking), `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy`, HSTS алга; `poweredByHeader` идэвхтэй (`X-Powered-By: Next.js` — хувилбар тодорхойлоход тусална, DEP-001-тэй хамт). `serverActions.allowedOrigins` тохируулаагүй (reverse proxy ард Origin/Host зөрүү). `dangerouslySetInnerHTML` (2) + хэрэглэгчийн файл upload (`/uploads/*`, `api/files/*/download` нь `Content-Disposition` тавьдаг — `route.ts:188`) → CSP нь нэмэлт хамгаалалт болно.
- Нотолгоо: `next.config.ts` бүтэн 12 мөр — `headers` үгүй.
- Санал болгох засвар: `headers()` функцээр дээрх header-үүд (CSP `frame-ancestors 'self'`, nosniff), `poweredByHeader:false`, `allowedOrigins`.
- Баталгаажуулалт: Кодоор баталгаажсан

#### OPS-006 — Backup: скрипт байгаа, restore/шалгалт/гадаад хуулбар үгүй
- Ангилал: Ж
- Ач холбогдол: **Дунд**
- Байршил: `scripts/backup-db.sh:1-30`, `scripts/backup-db.ps1`, `DEPLOYMENT.md:69-80`, `.dockerignore`
- Тайлбар: Сайн тал: өдөр бүр `pg_dump` custom format + upload volume tar.gz, 14 хоног retention, лог (`backups/backup.log`). Дутуу: (1) backup нь **ижил машин/дискэнд** (`$PROJECT_DIR/backups`, production DB-тэй адил host) — диск/машин алдагдвал хамт алдагдана, off-site/encrypted хуулбар үгүй. (2) **Restore скрипт/журам, restore турших** тэмдэглэл үгүй. (3) Backup файл шифрлэгдээгүй (HR өгөгдөл). (4) Repo-д гараар үүссэн `backup_before_*.dump` (root, 4) — OPS-001. (5) `.dockerignore` `backups`-ийг агуулаагүй (`*.dump` л) → `backups/*.tar.gz` (public uploads — ажилтны зураг) `COPY . .` build context-д орж builder stage-д хүрнэ (runner-т хуулагдахгүй тул image-д үлдэхгүй, гэхдээ context-ийг том болгоно); HR docs `private/` нь хасагдсан. (6) Scheduler (Windows Task) идэвхтэй эсэх, backup амжилттай эсэх мониторинг үгүй.
- Нотолгоо: `backup-db.sh:20 BACKUP_DIR="$PROJECT_DIR/backups"`; `.dockerignore` — `backups` мөр үгүй.
- Санал болгох засвар: Off-site (өөр диск/сервер) + шифрлэлт; `restore-db.sh` ба улирал тутам restore дасгал; `.dockerignore`-д `backups`, `public_uploads_backup*`, `*.tar.gz`, `dbpush*`, `push*`.
- Баталгаажуулалт: Кодоор баталгаажсан

#### OPS-007 — `.env.example` ба тохиргооны баримт
- Ангилал: Ж
- Ач холбогдол: **Бага**
- Байршил: `.env.example` (`POSTGRES_PASSWORD, DATABASE_URL, NEXT_PUBLIC_APP_URL, BETTER_AUTH_URL, BETTER_AUTH_SECRET, NEXT_SERVER_ACTIONS_ENCRYPTION_KEY`)
- Тайлбар: Кодод ашиглагдах `process.env.*` — `DATABASE_URL` (23), `NEXT_PUBLIC_APP_URL` (2) — бүгд жагсаалтад бий; `BETTER_AUTH_*` Better-Auth дотоод. Дутуу/зөрүү: `TZ`, `NODE_ENV`, `PORT` compose/Dockerfile-д тохируулагдсан; dev портууд (5434, 3001) `.env.example`-д тайлбарлагдаагүй (CLAUDE.md-д л). `DATABASE_URL` сервер талд `!` non-null assertion-аар (`db/index.ts:5`, `drizzle.config.ts:13`) — тохиргоо дутуу үед ойлгомжгүй унана (env validation zod үгүй).
- Санал болгох засвар: `src/lib/env.ts` zod-аар эхлэх үед шалгах; `.env.example`-д коммент.
- Баталгаажуулалт: Кодоор баталгаажсан

---

## Дүн

Ж бүлгийн тоо: **Ноцтой 2** (DEP-001, OPS-001), **Дунд 16** (DEP-002/003/004, DB-001/003/005, PERF-001/002, CODE-001/002/003, OPS-002/003/004/005/006), **Бага 9** (DB-002/004/006, PERF-003, CODE-004/005/006/007, OPS-007). Мөн major шинэчлэлийн хүснэгт (8 сан) тусдаа.

**Шалгах боломжгүй:** (1) DEP-001 proxy bypass → `x-pathname` header-ээр quiz/compliance gate тойрох — dev орчинд турших; (2) OPS-001 tracked dump/`push-*.txt`-ийн агуулга (нууц агуулсан эсэх) — нээгээгүй; (3) PERF-001 хуудас бүрийн бодит query тоо, DB-001/002 index-ийн бодит нөлөө (production хэмжээний өгөгдөл, `EXPLAIN` — DB-д хандаагүй); (4) CODE-003 174 транзакцгүй action-аас алийг нь нь бодитоор олон алхамт гэдгийг нэг бүрчлэн ангилаагүй; (5) PERF-003 `jspdf`/`html2canvas` dynamic import эсэх; (6) Production `.env.production` (BETTER_AUTH_URL http/https, cookie secure) — `.env*`-д хүрэхгүй.
