# Модуль: platform (app shell, shared/ui, theme, storage, db, config, scripts, migrations)

> ТӨЛӨВ: ДУУССАН. Код/DB-д хүрээгүй, зөвхөн уншсан. Нотолгоо `файл:мөр`. Шалгаж чадаагүй зүйлийг "Шалгах боломжгүй" гэж тэмдэглэв.

## 1. Зорилго
Бүх бизнес модулийн доорх суурь давхарга: root/app layout (session, эрхийн gate, брэнд inject), sidebar + header + mobile drawer, shared UI (DataTable, FormField, ConfirmDialog, RichText гэх мэт), theme (next-themes + CSS token), файл хадгалалт (`LocalStorageProvider` + `/uploads/[...path]` route), DB client (postgres.js + Drizzle), build/deploy тохиргоо (Next standalone, Docker, compose), backup/cleanup/seed script-үүд, stale migration-ууд.

## 2. Үйлдлүүд (хэрэглэгч юу хийж чадах)
- Нэвтэрсний дараа sidebar-аар модуль хооронд шилжих (эрхээр шүүгдэнэ), sidebar хураах/дэлгэх (desktop), mobile дээр hamburger → drawer.
- Header: чат руу очих (уншаагүй badge), мэдэгдлийн хонх (`NotificationBell`), dark/light солих, профайл руу очих, гарах.
- Тохиргооны хуудаснаас (`/settings`) эрхтэй карт руу орох.
- Нууц үг солих шаардлагатай бол `/change-password` руу, эрхгүй бол "Админтай холбогдоно уу" дэлгэц, тест өгөгч/compliance-locked/чөлөөтэй (on_leave) бол хязгаарлагдмал цэс.
- Файл татах: `/uploads/...` (session + байгууллага + hr:read шалгалттай), avatar/logo нь public.
- Админ: DB backup (script), туршилтын өгөгдөл цэвэрлэх, seed, uploads зөөх (script).

## 3. Бизнесийн дүрмүүд
| # | Дүрэм | Нотолгоо |
|---|---|---|
| 1 | Root: `lang="mn"`, ThemeProvider `attribute="class" defaultTheme="system" enableSystem disableTransitionOnChange`, Toaster bottom-right | `src/app/layout.tsx:20-29` |
| 2 | `/` → `/dashboard` redirect | `src/app/page.tsx:3-5` |
| 3 | `proxy.ts`: public = `/login`, `/api/auth`, `/uploads/avatars/`, `/uploads/logos/`; cookie `better-auth.session_token` байхгүй бол `/login?redirect=`; нэвтэрсэн хүн `/login` орвол `/dashboard`; `x-pathname` header тавина | `src/proxy.ts:3-8,15-34` (гадаад файл) |
| 4 | `(app)/layout`: session → `users.mustChangePassword` бол `/change-password`; эрхгүй (`permissions.length===0`) бол `NoAccessScreen` (бүх gate-ээс өмнө) | `src/app/(app)/layout.tsx:49-51,82-84`; `no-access-guard.ts` |
| 5 | Тест өгөгч (зөвхөн `quiz:take`) → allowlist-ээс гадуур бол `/quiz`; ижил шалгалт `(guarded)/layout`-д давхар (defense in depth) | `(app)/layout.tsx:91,99-102`; `(guarded)/layout.tsx:22-24` |
| 6 | on_leave ажилтан, удирдлага биш → `/my-profile`-д хязгаарлана (route: guarded; цэс: restrictedMode) | `(guarded)/layout.tsx:26-31`; `(app)/layout.tsx:86-87` |
| 7 | Compliance gate: `isComplianceExempt` биш, `/quiz` дээр биш, `checkComplianceGate` блоклосон бол `/quiz`; orgId алдвал fail-open | `(guarded)/layout.tsx:40-54`; `(app)/layout.tsx:108-111` |
| 8 | HR "хүлээгдэж буй өөрчлөлтийн хүсэлт" тоо зөвхөн `*` эсвэл `hr:write`-тэйд тоологдоно | `(app)/layout.tsx:113-127` |
| 9 | Layout бүрт нэг дор 11 зэрэгцээ дуудлага (permissions, branding, overdue, due-soon, auto-feed, badges daily, leave return, unread counters, briefing) | `(app)/layout.tsx:55-67` |
| 10 | Sidebar nav: `canSee` — `*` бол бүгд; `anyPermission` (OR); `permission`; хоосон бол нээлттэй | `sidebar.tsx:224-229` |
| 11 | Sidebar active зөвхөн `startsWith` + гараар бичсэн үл хамаарах жагсаалт | `sidebar.tsx:231-245` |
| 12 | Sidebar badge: `/hr/change-requests`, `/announcements`, `/letters`, `/requests` (99+ cap) | `sidebar.tsx:247-256,281-283` |
| 13 | Sidebar горим: restricted→зөвхөн "Миний профайл"; quizTaker→"Миний тест"; complianceLocked→"Заавал тест"; тохиргооны товч эдгээрт далдлагдана | `sidebar.tsx:338-345,364-368` |
| 14 | Settings карт: `*` бүгд; `anyPermission`/`permission`; эрхгүй бол "Тохиргоонд хандах эрх байхгүй" | `settings/page.tsx:54-61,72-75` |
| 15 | uploads route: path traversal хамгаалалт, session, org изоляци, `repository` хаалттай, `hr-docs` → `hr:read` | `uploads/[...path]/route.ts:60-126` (§(г)) |
| 16 | `LocalStorageProvider`: нэр `randomUUID().{ext}`; `ext` = `file.name`-ийн сүүлийн `.` дараах (шалгалтгүй) | `storage/local.ts:23-24` |
| 17 | DB pool: `max:20, idle_timeout:30, connect_timeout:10`; нэмэлт `migrationClient max:1` | `db/index.ts:8-17` |
| 18 | `formatDate(string)` нь `substring(0,10)` (UTC shift-ээс сэргийлнэ); `formatDateTime` local цаг `yyyy-MM-dd HH:mm:ss` | `lib/utils/format.ts:7-16,46-56` |
| 19 | Zod алдаа → fieldErrors: эхний мессеж/талбар, path `.`-аар нийлнэ | `server/actions/types.ts:11-22` |
| 20 | Server Action body limit 6 MB | `next.config.ts:6-8` |
| 21 | HTML цэвэрлэгээ: DOMPurify whitelist tag/attr, `style` нь зөвхөн 12 CSS property; `a[target=_blank]` → `rel=noopener noreferrer` | `lib/sanitize.ts:4-38,40-71` |
| 22 | Container TZ = Asia/Ulaanbaatar (tzdata + /etc/localtime) | `Dockerfile:42-45`; `docker-compose.yml:32-33` |

## 4. Төлөвийн шилжилт
Domain төлөвтэй entity байхгүй. Хэрэглэгчийн "хандалтын горим" (UI state machine, `(app)/layout.tsx`): нэвтрээгүй → (shell-only) | mustChangePassword → `/change-password` | эрхгүй → NoAccess | quiz-taker → `/quiz` хязгаар | on_leave (удирдлага биш) → `/my-profile` | complianceLocked → `/quiz` | хэвийн.

## 5. Файлууд
**Routes/layout:** `src/app/layout.tsx`, `src/app/page.tsx`, `src/app/page.module.css` (create-next-app үлдэгдэл, хаана ч import хийгдээгүй), `src/app/(app)/layout.tsx`, `src/app/(app)/(guarded)/layout.tsx`, `src/app/(app)/(guarded)/settings/page.tsx`, `src/app/uploads/[...path]/route.ts`, `src/app/globals.css`.
**Layout comps:** `components/layout/{app-shell,header,sidebar}.tsx` (+ `notification-bell.tsx` гадуур), `components/theme-provider.tsx`, `components/theme-toggle.tsx`, `components/providers/permissions-provider.tsx` (гадуур).
**Shared:** `components/shared/{AudienceSelector,ConfirmDialog,DataTable,EmptyState,FileAttachment,LocationCombobox,MapLocationPicker,PageHeader,RichTextContent,RichTextEditor,StatusBadge,UserAvatar}.tsx`, `form/{FormActions,FormField,index}.ts(x)`, `map/MapLocationPickerClient.tsx`, `index.ts`.
**UI primitives (shadcn):** `components/ui/{badge,button,checkbox,dialog,input,label,select,separator,sheet,switch,tabs,textarea}.tsx`.
**Lib:** `lib/storage/{index,local,types}.ts`, `lib/utils.ts`, `lib/utils/{format,format-short-name,format.test}.ts`, `lib/format-time.ts`, `lib/sanitize.ts`, `lib/validators/messages.ts`, `lib/data/mongolia-locations.ts`, `hooks/use-is-mobile.ts`, `types/index.ts`, `server/actions/types.ts`.
**DB:** `db/index.ts`, `db/schema/index.ts` (30 файлын barrel), `db/migrations/*` (stale).
**Config:** `package.json`, `next.config.ts`, `tsconfig.json`, `eslint.config.mjs`, `vitest.config.ts`, `drizzle.config.ts`, `postcss.config.mjs`, `components.json`, `.env.example`, `.gitignore`, `.dockerignore`, `.gitattributes`, `Dockerfile`, `docker-compose.yml`, `docker-entrypoint.sh`.
**Scripts:** `scripts/{seed.ts,cleanup-test-data.ts,migrate-uploads-to-private.ts,backup-db.ps1,backup-db.sh,kill-idle-pg.sh}`.
**Docs/junk:** `DEPLOYMENT.md`, `README.md` (create-next-app загвар), `push*.txt`, `dbpush*.txt`, `public_uploads_backup_before_move/`.
**Холбогдох гадаад файл:** `src/proxy.ts`, `src/lib/rbac/index.ts`, `src/lib/auth/server.ts`, `src/lib/get-org-branding.ts`, `src/lib/no-access-guard.ts`, `src/lib/quiz-taker-guard.ts`, `src/server/actions/{hr-file-upload,users,organizations}.ts`, `src/lib/utils/unit-colors.ts`.

## 6. Өгөгдлийн хүснэгтүүд
Модуль өөрөө хүснэгт эзэмшдэггүй. Дараахыг уншина: `users` (`mustChangePassword`, `organizationId`, `avatarUrl`), `organizations` (`name`, `logoUrl`, `brandColor`), `sessions`, `user_roles/roles/role_permissions/permissions`, `employee_change_requests` (pending тоо). Схем 126 `pgTable` (`db/schema/*`, 30 файл). **RLS policy байхгүй** (`pgPolicy/enableRLS/CREATE POLICY/set_config` хайхад олдсонгүй) — зөвхөн app-level `organization_id` шүүлт. `src/db/migrations` нь ~26 хүснэгт л тусгасан (§Migrations).

## 7. Server action / API route
| Нэр | Зорилго | Эрх | Org шүүлт | Бусад |
|---|---|---|---|---|
| `GET /uploads/[...path]` (`route.ts:57`) | Private файл үйлчлэх | session; `hr-docs`→`hr:read`; super-admin (`*`) org шалгалтыг тойрно | `fileOrgId` (path-ийн UUID) ≡ `users.organizationId` | DB-д 3 query/хүсэлт (user, roles, perms), `readFile` бүтнээр |
| `(guarded)/layout` | session + gate | `getMyPermissions` | `getSessionOrgId` (compliance) | redirect-ууд |
| `(app)/layout` | shell data | — | users.organizationId | §3 #9 |
| `storage.uploadFile/deleteFile` | `local.ts:22,44` | дуудагч action-ий үүрэг | дуудагч `folder`-д orgId оруулна | `deleteFile` нь `path.join(baseDir,key)` — key-г шалгахгүй |
| `zodFieldErrors` | helper | — | — | — |
Транзакц/revalidate: энэ давхаргад байхгүй.

## 8. Background / цагийн ажил / lazy check
- **Lazy check-ууд** `(app)/layout.tsx:59-62`: `checkDueSoonNotifications`, `checkAutoFeedPosts`, `checkBadgesDaily`, `checkLeaveReturns` — layout render бүрд (хэрэглэгч бүрийн бүрэн page load/refresh-д) ажиллана.
- **Backup**: host scheduler (Windows Task Scheduler 02:00 / cron) → `backup-db.ps1/.sh`: `pg_dump -F c` + 2 volume tar.gz + 14 хоногийн retention (`backup-db.ps1:10,59-68`; `backup-db.sh:10,56-60`).
- **Entrypoint**: container эхлэх бүрд `chown -R nextjs:nodejs` upload хавтаст, `su-exec` (`docker-entrypoint.sh:9-17`).
- SSE/timer: энэ модульд байхгүй (бусад модуль).

## 9. Мэдэгдэл
Энэ давхарга `notify` дууддаггүй. Layout-аас дуудагддаг `checkDueSoonNotifications`, `checkLeaveReturns`, `checkBadgesDaily` өөр модульд мэдэгдэл үүсгэнэ (`(app)/layout.tsx:59-62`).

## 10. Үүрэг бүрийн эрх (shell/route түвшин)
| Үүрэг | Sidebar | /settings | Файл татах | Тэмдэглэл |
|---|---|---|---|---|
| super-admin (`*`) | бүх цэс | бүх карт | бүх org-ийн файл (`route.ts:119`) | `isSuperAdmin` system role `super-admin` |
| org-admin | seed-ийн 47 эрхээр (`seed.ts:243-273`) | values, vision(`organizations:update`), competencies, badges, ХАБЭА | өөрийн org | `users:delete/roles:delete/organizations:create` байхгүй |
| HR (`hr:read/write`, `employee:read-own`) | ХҮНИЙ НӨӨЦ бүлэг | ХАБЭА-д `safety:manage` байхгүй тул үгүй | өөрийн org + `hr-docs` | `seed.ts:274` |
| Нэгжийн удирдлага (`*:unit` эрх) | зөвхөн `:unit` цэс (HR dash, leave, KPI тайлан, OKR, 360, evaluations) | ХАБЭА (`safety:manage:unit`) | өөрийн org | |
| Энгийн ажилтан | эрх шаардахгүй цэсүүд (§(а)) | хоосон ("эрх байхгүй") | өөрийн org (`hr-docs` үгүй) | |
| Тест өгөгч (`quiz:take`) | "Миний тест" ганц | далдлагдсан | өөрийн org | route-аар `/quiz`,/notifications,/my-profile,/forbidden, crossword/wordsearch play |
| on_leave (удирдлага биш) | "Миний профайл" ганц | далдлагдсан | — | |
| Эрхгүй (0 permission) | `NoAccessScreen` | — | route өөрөө session+org шалгана | |

## 11. Хэрэглэгчийн урсгалууд
1. **Нэвтрэх → shell**: `/login` → cookie → `proxy` дамжуулна → `(app)/layout` session уншина → `mustChangePassword`? → permissions+branding+... (11 query) → gate-үүд → `PermissionsProvider` + `ChatProvider` + брэнд CSS var wrapper + `AppShell` + `GlobalChatUI` + модалууд (`(app)/layout.tsx:129-173`).
2. **Цэс**: `usePermissions()` → `canSee` → харагдахгүй цэс DOM-д ордоггүй; route нь тус бүр өөрийн `guard()`/`requirePermission`-оор хамгаалагдана (UI нуух ≠ хамгаалалт).
3. **Mobile drawer**: Header hamburger → `Sheet(side=left)` дотор `Sidebar variant="drawer"` → Link дарахад `onNavigate` хаана (`app-shell.tsx:41-66`).
4. **Файл татах**: `<img src="/uploads/{prefix}/{orgId}/{uuid}.ext">` → route: `..`/`\`/`//`/NUL шалгах → session → users.organizationId → prefix/UUID задлах → org + hr шалгалт → `fs.readFile(private/uploads/...)` → MIME (ext-ээр) → `Cache-Control: private, no-cache`.
5. **Файл хуулах** (дуудагч action): `privateStorage.uploadFile(file, "{prefix}/{orgId}")` → `private/uploads/{folder}/{uuid}.{ext}` → `url=/uploads/{key}`.
6. **Deploy**: `.env.production` → `docker compose --env-file .env.production up -d --build` → host-оос `db:push` → `docker cp` uploads → restart (entrypoint chown) (`DEPLOYMENT.md:13-60`).

## 12. Хуудаснууд
| Route | Зорилго | Өгөгдөл | Харагдах | Орох зам |
|---|---|---|---|---|
| `/` | redirect → `/dashboard` | — | бүгд | URL |
| `/settings` | тохиргооны карт | `SETTINGS_CARDS` (5 карт, client) | карт бүр эрхээр | sidebar доод товч |
| `/forbidden`, `/my-profile`, `/change-password`, `/notifications` | (app)/(change-password) доорх; shell-д ороно | бусад модуль | | |
| `/uploads/**` | файл үйлчилгээ | `private/uploads`; `public/uploads/{avatars,logos}` static | session/org | `<img>`/`<a>` |
Settings картууд: `/settings/values`(`values:manage`), `/vision`(`organizations:update`), `/settings/competencies`(`review:manage`), `/settings/badges`(`badge:manage`), `/safety-briefings`(`safety:manage` эсвэл `:unit`) — `settings/page.tsx:8-49`. `/settings/evaluation` (CLAUDE.md-д дурдсан `evaluation-config`) карт **байхгүй**.

## 13. Бусад модультай хамаарал
Бүх модуль `PageHeader/DataTable/FormField/ConfirmDialog/StatusBadge/UserAvatar`, `storage`, `db`, `format*`, `m` messages, `ActionResult` ашиглана. `AudienceSelector` нь quiz schema-аас импорт хийнэ (`AudienceSelector.tsx:6`) — quiz-д уяагдсан. `RichTextEditor` default-оор `uploadBriefingImage` (briefings) (`RichTextEditor.tsx:19,333`). `FileAttachment` → `hr-file-upload` (`FileAttachment.tsx:6`). Layout нь tasks, feed-auto, badges-auto, leave-auto, announcements, letters, service-requests, daily-briefing, chat, quiz-taker/compliance/no-access guard-уудыг дууддаг.

## 14. Хэрэгжилтийн байдал
| Хэсэг | Төлөв | Нотолгоо |
|---|---|---|
| App shell/sidebar/header/drawer | Бүрэн | §3 |
| Theme dark/light/system | **Дутуу** — toggle зөвхөн dark↔light, "system"-д буцах UI үгүй | `theme-toggle.tsx:20` |
| Header: search, breadcrumb, org logo | **Орхисон** (CLAUDE.md шаардсан) — search/org logo header-д байхгүй (лого sidebar-д), breadcrumb зөвхөн `PageHeader` prop | `header.tsx:44-103`; `sidebar.tsx:315-321` |
| Брэнд inject | Ажиллана (primary-г л) | §(в) |
| RLS | **Байхгүй** | §6 |
| Migrations | **Орхигдсон / stale** | §Migrations |
| Cleanup script | **Ажиллахгүй (guard-аар зогсоно)** | §15 #7 |
| Geist фонт | **Ажиллахгүй** (хэрэглэгдэхгүй) | §15 #3 |
| `prose` (typography) | **Ажиллахгүй** — plugin суугаагүй | §15 #8 |
| RichTextEditor placeholder | Шалгах: `Placeholder` extension import байхгүй | `RichTextEditor.tsx:298-307,557-558` |
| README | create-next-app загвар | `README.md` |

## 15. Анзаарсан асуудлууд
| # | Ач холбогдол | Асуудал | Байршил | Яагаад / давтах зам |
|---|---|---|---|---|
| 1 | **Ноцтой** | `dark:` variant OS-ийн `prefers-color-scheme`-ээр ажиллана (Tailwind v4 анхдагч), харин theme нь `.dark` class-аар. `@custom-variant dark` тодорхойлоогүй; 585 `dark:` / 108 файл | `globals.css` (custom-variant байхгүй; `grep custom-variant src` хоосон); `layout.tsx:22-23` | OS dark + хэрэглэгч "light" сонговол `dark:` өнгө (StatusBadge `dark:bg-green-900/50 dark:text-green-300`) цагаан дэвсгэр дээр унтарна; эсрэгээр ч. Runtime-д туршаагүй (Шалгах боломжгүй) |
| 2 | **Ноцтой** | HR upload-ийн `folder` параметр клиентээс ирж, `path.join`-д шууд орно: `${orgId}/${folder}` — `../` шалгахгүй. `uploadFile` нь `folder`-ыг containment шалгадаггүй | `hr-file-upload.ts:17-32`; `local.ts:25-26` | `hr:write` эрхтэй хэрэглэгч `folder="../../public/uploads/avatars"`-аар `private`-аас гарч public/ руу бичнэ. `deleteHrFile` харин `..`-ийг шалгадаг (`:111`) — upload-д байхгүй. Үндсэн шалтгаан = provider-т `resolve+startsWith(baseDir)` байхгүй |
| 3 | **Ноцтой** | Avatar/logo upload-д MIME/өргөтгөл/хэмжээ шалгалт олдсонгүй; `ext` = `file.name`-ийн сүүлийн хэсэг; public static-аар нэвтрэлтгүй үйлчилнэ (`/uploads/avatars/`, `/uploads/logos/` public) | `users.ts:221-224,409-412`; `organizations.ts:111-114,194-197`; `proxy.ts:3-8`; `local.ts:23` | `users:create/update` эсвэл `organizations:*` эрхтэй хэрэглэгч `x.html`/`.svg` оруулбал same-origin stored XSS. (users.ts/organizations.ts-ийг бүтнээр уншаагүй — өөр газар шалгадаг эсэх "Шалгах боломжгүй"). Мөн Next standalone нь runtime-д нэмсэн `public/` файлыг үйлчилдэг эсэх Шалгах боломжгүй |
| 4 | Дунд | Geist фонт хэрэглэгдэхгүй: `--font-geist` зарласан ч `@theme`/body-д `font-family` байхгүй; `subsets:["latin"]` — Кирилл хамрахгүй. `page.module.css` нь байхгүй `--font-geist-sans` заана | `layout.tsx:7,21`; `globals.css:9-39,188-194`; `page.module.css:16` | CLAUDE.md "Cyrillic-д сайн font" шаардлага биелэхгүй; систем default font |
| 5 | Дунд | Брэнд `--primary`-г light/dark хоёуланд ижил (inline style) дарж бичнэ → dark горимд тодосгол баталгаагүй; `computeForeground` босго `L>0.4` нь AA биш (хоёр өнгө тэнцэх босго ≈0.18; L=0.4 дээр цагаан текст ≈2.3:1) | `layout.tsx:133-143`; `get-org-branding.ts:22-24`; §(в) | Ногоон `#22c55e` (L≈0.39) → цагаан текст ~2.4:1. Бараан брэнд + dark card дээр `text-primary` (цэсийн active, линк) уншигдахгүй |
| 6 | Дунд | Брэнд wrapper `div`-ээс гадуур portal (Radix Dialog/Sheet/Select/Sonner) default token-тэй: ConfirmDialog, mobile drawer доторх sidebar брэнд өнгөгүй | `(app)/layout.tsx:133-143`; `ConfirmDialog.tsx:56`; `app-shell.tsx:47-56` | Radix Portal body-д mount (Шалгах боломжгүй — runtime туршаагүй). `--brand-accent` тохируулдаг ч хаана ч хэрэглэгддэггүй (`grep`: зөвхөн `layout.tsx:138`); `--accent`/`--ring` брэндээр солигддоггүй (CLAUDE.md "accent" гэсэн) |
| 7 | Дунд | `cleanup-test-data.ts` нь схемийн ~20 хүснэгтийг (`badge_*`, `employee_badges`, `user_badge_settings`, `crossword_*`(7), `wordsearch_*`(7), `employee_disability_records`) KEEP/DELETE-д ангилаагүй → "Ангилагдаагүй хүснэгт" гээд ЗОГСОНО (fail-safe). Production DB-тэй холбогдсон эсэхийг шалгадаггүй | `cleanup-test-data.ts:150-156`, `:117-122` | Шинэ модуль нэмэгдсэнээс script ажиллахгүй; `.env` prod руу заасан бол `--confirm`-оор бүх гүйлгээний өгөгдөл устна. (хүснэгтийн жагсаалтыг `grep` ойролцоогоор харьцуулав) |
| 8 | Дунд | `prose prose-sm dark:prose-invert` ашиглаж буй ч `@tailwindcss/typography` суугаагүй (package.json-д байхгүй, `@plugin` байхгүй) → rich text гарчиг/жагсаалт preflight-аар стильгүй | `RichTextContent.tsx:14`; `RichTextEditor.tsx:554`; `package.json` | Мэдээ/зарлал/ХАБЭА-н HTML агуулга flat харагдана |
| 9 | Дунд | Sanitizer `class` + `style` зөвшөөрдөг: хэрэглэгчийн HTML-д Tailwind class (`fixed inset-0 z-50`) оруулж UI-г давхарлах (redress/phishing) боломжтой | `sanitize.ts:35` | `RichTextContent` ашигладаг бүх газар. `img src` гадны URL зөвшөөрсөн (tracking) |
| 10 | Дунд | uploads route: файл бүр зөвхөн org-level; entity-level ACL (чат, захидал, service-request, даалгавар) шалгахгүй — UUID нэр "capability URL" болж үлдэнэ. Мөн `employee-photos` гэх мэт `{orgId}/*` бүх дэд хавтас org-ийн хэн ч уншина (зөвхөн `hr-docs` хаалттай) | `route.ts:95-112,17` | Линк алдагдвал same-org хэн ч татна. Мөн `readFile` бүтнээр (Range/stream үгүй, видео/zip том) |
| 11 | Дунд | Route-д `X-Content-Type-Options: nosniff`, `Content-Disposition` байхгүй; MIME ext-ээр (ext нь хэрэглэгчийн `file.name`) | `route.ts:137-143` | svg/html ext → `octet-stream` (зөв), гэхдээ `txt/pdf` inline. Дунд-Бага |
| 12 | Дунд | `format.ts` ба `utils.ts` дахин `formatDate/formatDateTime` (өөр гаралт: "—" vs "", `HH:mm` vs `HH:mm:ss`) — CLAUDE.md стандарт `utils/format.ts`-ийг заасан | `lib/utils.ts:9-30` vs `lib/utils/format.ts:7,46` | Хоёр өөр импорт → хуудас бүр өөр формат. `formatDate("2026-06-15T20:00:00Z")` нь UTC огноо `06-15` (УБ-д 06-16) гэж slice хийнэ (`format.ts:10`; тест `format.test.ts:11-13` үүнийг баталгаажуулсан). Хүчингүй огнооны мөр `formatDateTime`-д NaN-NaN гарна (`format.ts:46-55`) |
| 13 | Дунд | `(app)/layout` render бүрд 11 зэрэгцээ query + 4 "check*" (бичих боломжтой) → 200 хэрэглэгч × pool `max:20`; мөн `isSuperAdmin` 2 query, route нь `resolveUserPermissions`-ийг rbac-аас давхардуулсан (3 query/файл) | `(app)/layout.tsx:55-67`; `route.ts:34-51`; `rbac/index.ts:39-56`; `db/index.ts:11-15` | Зургийн олон `<img>` бүр 3 DB query → pool дарамт (жагсаалт 50 avatar = 150 query) |
| 14 | Дунд | Dev HMR-д `db/index.ts` module дахин ачаалах бүрд шинэ pool (globalThis cache үгүй) → холболт алдагдана; `kill-idle-pg.sh` яг үүнийг засахад бичсэн бөгөөд `grep "postgres: taskflow"` нь prod DB-ийн idle холболтыг ч алж болно (prod ижил машинд) | `db/index.ts:8-17`; `kill-idle-pg.sh:2-5` | CLAUDE.md: prod container ижил машин дээр |
| 15 | Дунд | Migration-ууд stale/зөрчилтэй (§Migrations) | `db/migrations/meta/_journal.json` | `drizzle-kit migrate` ашиглавал буруу/тасалдсан |
| 16 | Дунд | Prod-д HTTP:3000 нээлттэй (TLS үгүй); `proxy.ts` cookie нэр `better-auth.session_token` тогтмол — HTTPS руу шилжвэл Better-Auth `__Secure-` prefix хэрэглэдэг бол proxy cookie олохгүй → /login loop | `docker-compose.yml:39-40`; `proxy.ts:15` | Prefix-ийн зан төлөв Better-Auth дотор, Шалгах боломжгүй |
| 17 | Дунд | `next.config.ts`-д security header (CSP, X-Frame-Options, nosniff, Referrer-Policy) байхгүй, `images` тохиргоо үгүй (`<img>` raw) | `next.config.ts:1-13`; `sidebar.tsx:316` | clickjacking/XSS хамгаалалт дутуу |
| 18 | Дунд | `.dockerignore`-д `backups`, `public_uploads_backup_before_move`, `docs`, `*.tar.gz`, `push*.txt` байхгүй → build context-д орно (HR-docs-ийн backup хуулбар хавтас агуулсан) | `.dockerignore:1-35`; `public_uploads_backup_before_move/` (`ls`: `hr-docs`, `briefings`, `avatars`…) | Final image-д орохгүй (runner зөвхөн `public`,`.next`), гэхдээ builder layer/context-д |
| 19 | Бага | `push.txt` логууд repo-д tracked (git status-д untracked гараагүй). `push-out.txt` зөвхөн "Pulling schema…" хүртэл, `push-input.txt` нь `y,y,Enter` гэсэн урьдчилсан хариулт (drizzle push-ийн data-loss prompt-ыг автоматаар зөвшөөрөх оролдлого); `dbpush_*`, `push_err/out`, `push-err` хоосон. Нууц утга байхгүй | root `push*.txt`, `dbpush*.txt` | Хог файл; auto-yes push аюултай |
| 20 | Бага | `seed.ts` тогтмол admin имэйл + нууц үгийг кодонд бичсэн, консолд хэвлэнэ; super-admin үүсгэнэ | `seed.ts:290-297,431-435` | Prod-д seed ажиллуулбал мэддэг нууц үгтэй super-admin (утгыг энд хуулсангүй). `.env.example`-д `POSTGRES_PASSWORD` сул placeholder |
| 21 | Бага | `ConfirmDialog.handleConfirm`: `onConfirm` throw хийвэл dialog нээлттэй үлдэж, алдаа боловсруулагдахгүй; `{ok:false}` буцаахад ч хаагдана | `ConfirmDialog.tsx:44-52` | |
| 22 | Бага | `ThemeToggle` `theme==="dark"` — "system" үед icon буруу; aria-label төлөвгүй | `theme-toggle.tsx:20,27` | |
| 23 | Бага | Sidebar active: `/surveys` ба `/surveys/manage` хоёулаа идэвхтэй харагдана (хасалт байхгүй); `<img>` лого `alt` OK, `next/image` үгүй | `sidebar.tsx:163-164,231-245` | |
| 24 | Бага | DataTable: `th` onClick-тай ч button/`aria-sort`/keyboard байхгүй; pagination товчинд aria-label үгүй; тоон багана `localeCompare` (numeric:false) → "10" < "9" | `DataTable.tsx:183-198,89,277-302` | a11y (WCAG) |
| 25 | Бага | `AudienceSelector.MultiSelect`: гаднах товшилт/Esc-ээр хаагддаггүй, option-д role/aria үгүй | `AudienceSelector.tsx:41-95` | |
| 26 | Бага | RichTextEditor: `TEXT_COLORS` hardcode hex (`#000000`, `#ffffff`) — dark горимд хар текст харагдахгүй; зураг upload алдаа чимээгүй; MapPicker `#3B82F6`/`white`/`bg-black/60` hardcode, OSM tile гадаад хэрэгцээ (дотоод сүлжээнд зураг хоосон), `lat/lng` муж шалгахгүй, label-д `htmlFor` үгүй | `RichTextEditor.tsx:233-241,334-336`; `MapLocationPickerClient.tsx:18-19,93-96,108,118` | |
| 27 | Бага | Header-т search/breadcrumb/org logo байхгүй (CLAUDE.md); no-session branch `AppShell` нь эрхгүй хэрэглэгчид no-permission цэс (dashboard, feed…) харуулна | `header.tsx`; `(app)/layout.tsx:177-188` | |
| 28 | Бага | `select.tsx` дээр Tailwind v3 синтакс `max-h-[--radix-select-content-available-height]` (v4: `(--var)`) | `ui/select.tsx:78` | Шалгах боломжгүй |
| 29 | Бага | Тохирохгүй тайлбар: `globals.css` "overridden on <body> by root layout" — бодит нь `(app)/layout` div; CLAUDE.md "semantic token missing" — одоо `--success/--warning/--star/--overdue` бий | `globals.css:99,153`; `:81-85` | Баримт шинэчлэх |
| 30 | Бага | `Dockerfile`: HEALTHCHECK үгүй, `npm ci --legacy-peer-deps`; entrypoint `chown -R` restart бүрд (олон файлтай volume-д удаан); `NEXT_SERVER_ACTIONS_ENCRYPTION_KEY` build ARG → image layer-д (DEPLOYMENT.md:186 дурдсан) | `Dockerfile:12,23-26,70`; `docker-entrypoint.sh:9-14` | |
| 31 | Бага | `backup-db.*`: backup зөвхөн нэг host дээр (offsite үгүй), `.env.production` backup-д ордоггүй; retention нь зөвхөн амжилттай backup-ийн дараа ажиллана | `backup-db.ps1:59-71`; `backup-db.sh:55-62` | |
| 32 | Бага | `types/index.ts` нь зөвхөн meeting-ийн төрлүүдийг export хийдэг (бусад модуль өөрсдөө) | `types/index.ts:10-26` | |
| 33 | Бага | Sidebar/Settings, FormActions, EmptyState, ConfirmDialog: `bg-black/50`, `bg-black/60`, `bg-black/80` overlay нь token биш (зөвшөөрөгдсөн палитр боловч ялгаатай: 50/60/80) | `ConfirmDialog.tsx:58`; `sheet.tsx:117`; `dialog.tsx:24` | Тууштай бус |
| 34 | Бага | `UserAvatar` inline style (`color.bg/text`, `outline`) — CLAUDE.md "never hardcode"-д dynamic тул зөвшөөрөгдөхүйц; `getUserColor` HSL тогтмол (light-only палитр, dark-д тохируулаагүй) | `UserAvatar.tsx:45-47,61`; `unit-colors.ts:14-30` | |

## (а) Sidebar цэсний бүтэн жагсаалт (`sidebar.tsx:65-199`)
Эрх: "—" = шаардахгүй; `A|B` = `anyPermission` (OR); `*` бүгдэд нээлттэй.
| Бүлэг | Route | Нэр | Эрх |
|---|---|---|---|
| (нэргүй) | `/dashboard` | Хяналтын самбар | — |
| | `/feed` | Мэдээллийн урсгал | — |
| | `/announcements` | Зарлал | — (badge) |
| | `/chat` | Дотоод чат | — |
| | `/letters` | Албан захидал | — (badge) |
| | `/requests` | Үйлчилгээний хүсэлт | — (badge) |
| УДИРДЛАГА | `/briefings/report` | Танилцсан тайлан | `hr:read`\|`safety:manage`\|`briefing:report:unit` |
| | `/organizations` | Байгууллагууд | `organizations:list` |
| | `/units` | Нэгжийн бүтэц | `units:list` |
| | `/positions` | Албан тушаалууд | `positions:list` |
| | `/users` | Хэрэглэгчид | `users:list` |
| | `/roles` | Дүрүүд | `roles:list` |
| | `/audit-logs` | Үйлдлийн лог | `audit:read` |
| ХҮНИЙ НӨӨЦ | `/hr/dashboard` | HR Дашбоард | `hr:read`\|`hr:read:unit` |
| | `/hr` | Ажилчид | `hr:read`\|`hr:read:unit` |
| | `/hr/children` | Хүүхдийн бүртгэл | `hr:read`\|`children:read:unit` |
| | `/hr/change-requests` | Өөрчлөлтийн хүсэлт | `hr:write` (badge) |
| | `/leave` | Ээлжийн амралт | — |
| | `/leave/requests` | Амралтын хүсэлт | `hr:write` |
| | `/leave/calendar` | Амралтын календарь | `hr:read`\|`leave:read:unit` |
| | `/leave/balances` | Үлдэгдэл хяналт | `hr:read`\|`leave:read:unit` |
| | `/leave/rules` | Амралтын дүрэм | `leave:manage`\|`leave:manage:unit` |
| | `/leave/holidays` | Баярын өдрүүд | `hr:write` |
| | `/my-schedule` | Миний хуваарь | — |
| | `/my-profile` | Миний профайл | — |
| ФАЙЛЫН САН | `/files` | Файлын сан | — |
| ДААЛГАВАР | `/tasks/my` | Миний даалгавар | — |
| | `/tasks/assigned` | Өгсөн даалгавар | `tasks:assign` |
| | `/tasks/unit` | Нэгжийн даалгавар | `tasks:assign` |
| ХУРАЛ | `/meetings` | Хурлын үүрэг | — |
| | `/meetings/dashboard` | Хурлын тайлан | `meeting:manage`\|`meeting:evaluate` |
| ҮНЭЛГЭЭ | `/evaluations` | Гүйцэтгэлийн үнэлгээ | `evaluation:manage`\|`evaluation:manage:unit` |
| | `/evaluations/dashboard` | Үнэлгээний тайлан | `evaluation:manage`\|`evaluation:manage:unit` |
| | `/evaluations/360` | 360° санал | `review:manage`\|`review:manage:unit` |
| | `/evaluations/360/my` | Миний үнэлэх санал | — |
| | `/my-evaluations` | Миний үнэлгээ | — |
| ТЕСТ/ШАЛГАЛТ | `/quiz` | Миний тест | — |
| | `/quiz/manage` | Тест удирдах | `quiz:manage` |
| | `/quiz/bank` | Асуултын сан | `quiz:manage` |
| ҮГИЙН СҮЛЖЭЭ | `/crossword/bank` · `/crossword/manage` · `/crossword/report` | Асуултын сан · Үгийн сүлжээ үүсгэх · Тайлан | `crossword:manage` (3-уулаа) |
| ҮГ ОЛДОГ | `/wordsearch/bank` · `/wordsearch/manage` · `/wordsearch/report` | Үгийн сан · Үг олдог үүсгэх · Тайлан | `wordsearch:manage` |
| СУДАЛГАА | `/surveys` | Миний судалгаа | — |
| | `/surveys/manage` | Судалгаа удирдах | `survey:manage` |
| KPI | `/kpi` | Миний KPI | — |
| | `/kpi/report` | KPI тайлан | `hr:read`\|`hr:read:unit`\|`kpi:manage` |
| | `/kpi/manage` | KPI тохиргоо | `kpi:manage` |
| OKR | `/okr` | Зорилгын мод | — |
| | `/okr/my` | Миний OKR | — |
| | `/okr/report` | OKR тайлан | `hr:read`\|`okr:manage`\|`okr:manage:unit` |
| | `/okr/manage` | OKR тохиргоо | `okr:manage` |
| ЦАГИЙН ХУВААРЬ | `/work-schedule` · `/work-schedule/positions` · `/work-schedule/monthly` · `/work-schedule/report` | Цагийн төрлүүд · Албан тушаалын тохиргоо · Сарын хуваарь · Цагийн тайлан | `schedule:manage` (4-үүлээ) |
| (доод) | `/settings` | Тохиргоо | — (restricted/compliance/quizTaker үед далдлагдана) |
Тэмдэглэл: sidebar-д байхгүй ч `(guarded)` доор route-тай: `/vision`, `/safety-briefings`, `/notifications`, `/forbidden`, `/crossword/*/play`, `/wordsearch/*/play` г.м. "Тохиргоо" нь эрх шалгадаггүй, дотор нь карт шүүнэ. Үгийн сан/crossword/wordsearch нь `seed.ts` org-admin эрхэд ордог ч `evaluation:manage:unit`, `hr:read:unit`, `review:manage:unit`, `okr:manage:unit`, `leave:*:unit` org-admin-д **үгүй** (`seed.ts:243-273`) → тэдгээр нь зөвхөн гараар үүсгэсэн дүрд.

## (б) globals.css дахь CSS token (`src/app/globals.css`)
Бүх өнгө `H S% L%` (hsl-ийн бүрэлдэхүүн), `@theme inline` нь `--color-X: hsl(var(--X))`-ээр Tailwind-д холбоно (`:9-39`). Радиус `--radius:0.625rem` (`:44`; sm=-4px, md, lg=+4px, xl=+8px).
| Token | Light (`:root` :42-101) | Dark (`.dark` :104-154) |
|---|---|---|
| `--background` | 220 20% 97% | 224 20% 10% |
| `--foreground` | 222 25% 12% | 220 15% 94% |
| `--card` / `--card-foreground` | 0 0% 100% / 222 25% 12% | 224 18% 13% / 220 15% 94% |
| `--popover` / `-foreground` | 0 0% 100% / 222 25% 12% | 224 18% 13% / 220 15% 94% |
| `--primary` / `-foreground` | 222 47% 18% / 0 0% 100% | 220 15% 94% / 224 20% 10% |
| `--secondary` / `-foreground` | 220 14% 92% / 222 25% 20% | 224 15% 20% / 220 15% 90% |
| `--muted` / `--muted-foreground` | 220 14% 93% / 220 10% 46% | 224 15% 18% / 220 10% 58% |
| `--accent` / `-foreground` | 213 80% 52% / 0 0% 100% | 213 70% 58% / 0 0% 100% |
| `--destructive` / `-foreground` | 0 78% 55% / 0 0% 100% | 0 60% 45% / 0 0% 100% |
| `--border` / `--input` | 220 13% 88% (хоёул) | 224 15% 22% (хоёул) |
| `--ring` | 213 80% 52% | 213 70% 58% |
| `--success` | 160 60% 38% | 160 60% 55% |
| `--warning` | 38 90% 44% | 43 90% 62% |
| `--star` | 48 96% 53% | 48 96% 53% |
| `--overdue` | 0 72% 51% | 0 90% 67% |
| `--badge-bronze` | hsl(28 42% 45%) | hsl(28 50% 58%) |
| `--badge-silver` | hsl(220 9% 55%) | hsl(220 12% 70%) |
| `--badge-gold` | hsl(43 74% 47%) | hsl(43 80% 60%) |
| `--badge-diamond` | hsl(196 71% 52%) | hsl(196 78% 62%) |
| `--shadow-sm/-/md/lg` | `hsl(220 20% 12% / .04–.08)` | `hsl(0 0% 0% / .18–.32)` |
Нэмэлт: `--brand-accent` globals-д тодорхойлоогүй (зөвхөн runtime inline). `@keyframes` chat-window-in, chat-avatar-in, msg-fade-up, score-pop, shimmer; utility `.animate-shimmer`, `.card-elevated(-md)`; `@media print` нь `background:white/color:black !important` (`:224-239`, hardcode). `--ring-offset` token байхгүй, `ring-offset-background` нь `--color-background`-аар. Contrast (нэр хоёрын тооцоо, WCAG-ийн томьёогоор биш ойролцоо): `--muted-foreground` light 220 10% 46% нь card дээр ≈4.6:1 орчим (Шалгах боломжгүй — тооцоолоогүй).

## (в) Брэнд өнгө inject
1. Хадгалалт: `organizations.brand_color` (`#rrggbb`, zod `HEX_COLOR`, `validators/organizations.ts:9`); форм default `#6366f1` (`OrganizationForm.tsx:36`); seed `#6366f1` (`seed.ts:43`).
2. Унших: `getOrgBrandingByUserId(userId)` (users→organizations join) (`get-org-branding.ts:93-120`); `getOrgBranding(token)` нь sessions join (`:63-91`). Алдвал `null` (try/catch).
3. Хөрвүүлэлт: `#rrggbb` regex → `hexToHslComponents` → `"H S% L%"` (бүхэл тоо руу бөөрөнхийлнө; `:30-56`); `#rgb` 3 оронтой бол `null` → брэндгүй. Foreground = `L>0.4` ? `224 20% 10%` : `0 0% 100%` (`:22-24`).
4. Inject: `(app)/layout.tsx:133-143` — гаднах `<div style={{--primary, --brand-accent, --primary-foreground}}>` дотор AppShell, GlobalChatUI, OverdueModal, DailyBriefingModal. Зөвхөн нэвтэрсэн салбарт (no-session branch-д брэнд үгүй). Утга нь regex-ээр баталгаажсан тоон → CSS injection-ээс хамгаалагдсан.
5. Нөлөө: зөвхөн `--primary`/`--primary-foreground` (товч, идэвхтэй цэс `bg-primary/10 text-primary`, badge, progress, линк). `--accent` (hover bg, `ghost/outline` товч), `--ring` солигдохгүй.
6. **Dark горимд тодосгол**: ХАНГАХГҮЙ. Inline style нь `.dark` селекторыг давна, тиймээс брэнд өнгө light/dark-д ижил; dark-д `lightness` тохируулалт, `L` доод/дээд хязгаар, `contrast ratio` шалгалт байхгүй. `foreground` босго AA-д таарахгүй (§15 #5). Portal-д (dialog/sheet/toast) inject хүрэхгүй байх магадлалтай (§15 #6). Эсрэг тал: нейтрал фон/текст токен нь dark/light-аас үлдэж (CLAUDE.md зарчим) биелнэ.

## (г) `uploads/[...path]/route.ts` ба `lib/storage/*` — хандалт + path traversal
**Хандалтын матриц** (`route.ts`):
| Нөхцөл | Хариу |
|---|---|
| `joined` хоосон / `..` / NUL / `//` / `\` агуулсан | 400 (`:62-64`) |
| session байхгүй | 401 (`:67-70`) |
| users мөр байхгүй | 403 (`:78`) |
| `first==="repository"` | 403 — `/api/files/{id}/download` ашигла (`:84-89`) |
| `first` ∈ {chat, letters, briefings, announcements, tasks, service-requests, feed, quiz} ба `segments[1]` UUID биш | 403 (хуучин бүтэц, fail-closed; `:95-102`) |
| `first` UUID (`{orgId}/…`) | `fileOrgId=first`; `segments[1]==="hr-docs"` → `hr:read` (`:103-109`) |
| өөр `first` (avatars, logos, crossword…) | 403 (`:110-111`) |
| `fileOrgId ≠ session org` ба super-admin биш | 403 (`:119-121`) |
| `requireHrRead` ба `hr:read` үгүй, super-admin биш | 403 (`:124-126`) |
| бусад | `readFile` → 200 эсвэл 404 |
**Path traversal**: `segments` нь Next-ийн decode-доор ирэх тул `%2e%2e` ч `..` болж блоклогдоно; `\`, NUL, хоосон сегмент блоклогдоно. Эцсийн зам `path.join(cwd,"private","uploads",...segments)` (`:129`) — `resolve().startsWith(root)` containment шалгалт БАЙХГҮЙ (defense-in-depth дутуу), `..`-тэй хуурамч эерэг (`a..b.pdf`) нэр 400 болно. Symlink хамгаалалт үгүй. **Хэрэглэгчийн ext → MIME** map (`:19-32`), үл мэдэгдэх → `octet-stream` (svg/html inline болохгүй).
**Public**: `public/uploads/{avatars,logos}` нь route-оор бус Next static + proxy PUBLIC_PATHS (нэвтрэлтгүй). Route өөрөө эдгээрт 403 өгнө.
**Storage** (`lib/storage/*`): `storage` → `public/uploads` (baseUrl `/uploads`), `privateStorage` → `private/uploads` (`index.ts:12-16`). `uploadFile(file, folder)` → `{baseDir}/{folder}/{uuid}.{ext}`; `folder` болон `ext` ХЯЗГААРГҮЙ (`local.ts:23-26`; ext нь `.`-гүй тул `..` агуулахгүй, гэхдээ `/`,`\` агуулж болно → writeFile ENOENT; харин `folder` traversal боломжтой — §15 #2). `deleteFile(key)` → `path.join(baseDir,key)` containment үгүй, алдааг залгина (`:44-49`); дуудагч нь key-г шалгах ёстой (`deleteHrFile` шалгадаг `:111`, бусад дуудагчид `chat-upload.ts:115`, `feed-upload.ts:139` г.м. энэ ажилд бүтнээр уншаагүй). Хэмжээ/MIME шалгалт provider-д үгүй — дуудагч бүр өөрөө (hr-file-upload: 5MB, PDF/JPG/PNG/WebP — `file.type` клиентээс, `:12-14,28`).

## Migrations (бүтцээр; `[~]`)
- `src/db/migrations`: 16 SQL (0000…0014, `0011` хоёр) + 12 snapshot (0000-0011) + `_journal.json` (idx 0-11 = `0011_wet_karen_page` хүртэл).
- **Зөрчил**: `0011_task_parent`, `0012_meetings`, `0013_must_change_password`, `0014_group_tasks` journal-д БАЙХГҮЙ (drizzle-kit migrate алгасна). `meetings` CREATE нь `0011_wet_karen_page` ба `0012_meetings` хоёуланд; `tasks.parent_task_id` нь `0011_task_parent` ба `0011_wet_karen_page`-д; `users.must_change_password` нь `0011_wet…` ба `0013`-д давхардсан → дараалан ажиллуулбал алдаа.
- Хамрах хүрээ: ~26 хүснэгт (org/user/rbac/plans/plan_items/tasks/fulfillments/evaluations/evaluation_criteria/grade_scale/meetings…) — `plans`, `evaluations` схемд одоо байхгүй; схем 126 хүснэгт. RLS-ийн SQL ямар ч migration-д үгүй (`grep` 0).
- Үнэн: `npm run db:push` (`DEPLOYMENT.md:19-26`; CLAUDE.md). `drizzle.config.ts` `out: ./src/db/migrations`, `dotenv.config()`, `DATABASE_URL!` шалгахгүй.

## Config / Docker товч
- **Stack**: Next 16.2.6 `--turbopack` build/dev, React 19.2.6, Tailwind 4.3 (`@tailwindcss/postcss`), drizzle-orm 0.45 + drizzle-kit 0.31 (devDep), zod 4, better-auth 1.6, vitest 4 (`include: src/**/*.test.ts`, зөвхөн `format.test.ts` 1 файл; node env), playwright devDep (тест хавтас байхгүй). `package.json:5-16`. Dependencies-д `xlsx 0.18.5` (мэдэгдэж буй CVE-тэй хувилбар, `exceljs` давхар), `bcryptjs`/`@types/bcryptjs` devDependencies-д (seed `@better-auth/utils`-ийг ашигладаг, `package.json`-д шууд байхгүй), `@types/dompurify` dependencies-д, `html2canvas`+`jspdf` (certificate).
- **tsconfig**: strict, target ES2017, `@/*`→`src/*`. **eslint**: `next/core-web-vitals` + `next/typescript` (FlatCompat), custom дүрэм үгүй.
- **next.config.ts**: `output:"standalone"`, `serverActions.bodySizeLimit:"6mb"`.
- **Dockerfile**: node:22-alpine, 3 stage; build ARG `NEXT_PUBLIC_APP_URL`, `NEXT_SERVER_ACTIONS_ENCRYPTION_KEY`; runner `TZ=Asia/Ulaanbaatar`, `su-exec`, uid 1001 `nextjs`; `public`, `.next/standalone`, `.next/static` хуулна; upload хавтас volume.
- **compose**: `db` postgres:16 `127.0.0.1:5432`, `app` `:3000`, 3 named volume (давхар prefix нэр, `docker-compose.yml:52-58`), `POSTGRES_PASSWORD` `:?` шаардлагатай, `env_file .env.production`.
- **.env.example**: `POSTGRES_PASSWORD`, `DATABASE_URL`, `NEXT_PUBLIC_APP_URL`, `BETTER_AUTH_URL`, `BETTER_AUTH_SECRET`, `NEXT_SERVER_ACTIONS_ENCRYPTION_KEY` (placeholder утгууд).
- **Scripts**: `seed.ts` идемпотент (permissions `onConflictDoNothing`, role/unit select-first; 65 permission түлхүүр `:83-148`, роль: super-admin, org-admin, "Хүний нөөцийн ажилтан", "Тест өгөгч"; цол seed). `migrate-uploads-to-private.ts` public→private зөөнө (avatars/logos алгасна; `copyFile`+`unlink`, идемпотент). `cleanup-test-data.ts` §15 #7. `backup-db.*` §8. `kill-idle-pg.sh` §15 #14.
- **Логууд (`push*.txt`, `dbpush*.txt`)**: 7 файл; 5 нь 0 байт, `push-out.txt` 319 байт (drizzle banner + "Pulling schema from database…"), `push-input.txt` 8 байт (`y`,`y`,Enter). Нууц утга агуулаагүй.

## 16. Уншсан файлууд
- [x] .dockerignore
- [x] .env.example
- [x] .gitattributes
- [x] .gitignore
- [x] CLAUDE.md (context-д бүтнээр өгөгдсөн)
- [x] DEPLOYMENT.md
- [x] Dockerfile
- [x] README.md
- [x] components.json
- [x] dbpush_err.txt (0 байт)
- [x] dbpush_out.txt (0 байт)
- [x] docker-compose.yml
- [x] docker-entrypoint.sh
- [x] drizzle.config.ts
- [x] eslint.config.mjs
- [x] next.config.ts
- [~] package-lock.json (даалгавраар унших хориотой)
- [x] package.json
- [x] postcss.config.mjs
- [~] public/uploads/logos/.gitkeep (хоосон placeholder, нээгээгүй; `ls`-ээр хавтас байгааг л шалгав)
- [~] public_uploads_backup_before_move/logos/.gitkeep (хоосон placeholder; хавтасны дээд түвшний нэрсийг л `ls`-ээр харав)
- [x] push-err.txt (0 байт)
- [x] push-input.txt
- [x] push-out.txt
- [x] push_err.txt (0 байт)
- [x] push_out.txt (0 байт)
- [x] scripts/backup-db.ps1
- [x] scripts/backup-db.sh
- [x] scripts/cleanup-test-data.ts
- [x] scripts/kill-idle-pg.sh
- [x] scripts/migrate-uploads-to-private.ts
- [x] scripts/seed.ts
- [x] src/app/(app)/(guarded)/layout.tsx
- [x] src/app/(app)/(guarded)/settings/page.tsx
- [x] src/app/(app)/layout.tsx
- [x] src/app/globals.css
- [x] src/app/layout.tsx
- [x] src/app/page.module.css
- [x] src/app/page.tsx
- [x] src/app/uploads/[...path]/route.ts
- [x] src/components/layout/app-shell.tsx
- [x] src/components/layout/header.tsx
- [x] src/components/layout/sidebar.tsx
- [x] src/components/shared/AudienceSelector.tsx
- [x] src/components/shared/ConfirmDialog.tsx
- [x] src/components/shared/DataTable.tsx
- [x] src/components/shared/EmptyState.tsx
- [x] src/components/shared/FileAttachment.tsx
- [x] src/components/shared/LocationCombobox.tsx
- [x] src/components/shared/MapLocationPicker.tsx
- [x] src/components/shared/PageHeader.tsx
- [x] src/components/shared/RichTextContent.tsx
- [x] src/components/shared/RichTextEditor.tsx
- [x] src/components/shared/StatusBadge.tsx
- [x] src/components/shared/UserAvatar.tsx
- [x] src/components/shared/form/FormActions.tsx
- [x] src/components/shared/form/FormField.tsx
- [x] src/components/shared/form/index.ts
- [x] src/components/shared/index.ts
- [x] src/components/shared/map/MapLocationPickerClient.tsx
- [x] src/components/theme-provider.tsx
- [x] src/components/theme-toggle.tsx
- [x] src/components/ui/badge.tsx
- [x] src/components/ui/button.tsx
- [~] src/components/ui/checkbox.tsx (shadcn primitive; зөвхөн className grep)
- [~] src/components/ui/dialog.tsx (shadcn primitive; зөвхөн className grep)
- [~] src/components/ui/input.tsx (shadcn primitive; className grep)
- [~] src/components/ui/label.tsx (shadcn primitive; className grep)
- [~] src/components/ui/select.tsx (shadcn primitive; className grep)
- [~] src/components/ui/separator.tsx (shadcn primitive; className grep)
- [x] src/components/ui/sheet.tsx
- [~] src/components/ui/switch.tsx (shadcn primitive; className grep)
- [~] src/components/ui/tabs.tsx (shadcn primitive; className grep)
- [~] src/components/ui/textarea.tsx (shadcn primitive; className grep)
- [x] src/db/index.ts
- [~] src/db/migrations/0000_peaceful_living_tribunal.sql (бүтцээр: CREATE/ALTER тоо)
- [~] src/db/migrations/0001_little_the_renegades.sql (бүтцээр)
- [~] src/db/migrations/0002_open_molly_hayes.sql (бүтцээр)
- [~] src/db/migrations/0003_flashy_johnny_storm.sql (бүтцээр)
- [~] src/db/migrations/0004_small_dreaming_celestial.sql (бүтцээр)
- [~] src/db/migrations/0005_futuristic_annihilus.sql (бүтцээр)
- [~] src/db/migrations/0006_late_cannonball.sql (бүтцээр)
- [~] src/db/migrations/0007_rainy_wallow.sql (бүтцээр)
- [~] src/db/migrations/0008_cooing_eternals.sql (бүтцээр)
- [~] src/db/migrations/0009_tense_thunderbolts.sql (бүтцээр)
- [~] src/db/migrations/0010_normal_talisman.sql (бүтцээр)
- [~] src/db/migrations/0011_task_parent.sql (бүтцээр; 2 мөр бүтнээр харсан)
- [~] src/db/migrations/0011_wet_karen_page.sql (бүтцээр; эхний 20 мөр)
- [~] src/db/migrations/0012_meetings.sql (бүтцээр)
- [~] src/db/migrations/0013_must_change_password.sql (1 мөр, бүтнээр харсан)
- [~] src/db/migrations/0014_group_tasks.sql (4 мөр, бүтнээр харсан)
- [~] src/db/migrations/meta/0000_snapshot.json (snapshot, нээгээгүй)
- [~] src/db/migrations/meta/0001_snapshot.json (snapshot, нээгээгүй)
- [~] src/db/migrations/meta/0002_snapshot.json (snapshot, нээгээгүй)
- [~] src/db/migrations/meta/0003_snapshot.json (snapshot, нээгээгүй)
- [~] src/db/migrations/meta/0004_snapshot.json (snapshot, нээгээгүй)
- [~] src/db/migrations/meta/0005_snapshot.json (snapshot, нээгээгүй)
- [~] src/db/migrations/meta/0006_snapshot.json (snapshot, нээгээгүй)
- [~] src/db/migrations/meta/0007_snapshot.json (snapshot, нээгээгүй)
- [~] src/db/migrations/meta/0008_snapshot.json (snapshot, нээгээгүй)
- [~] src/db/migrations/meta/0009_snapshot.json (snapshot, нээгээгүй)
- [~] src/db/migrations/meta/0010_snapshot.json (snapshot, нээгээгүй)
- [~] src/db/migrations/meta/0011_snapshot.json (snapshot, нээгээгүй)
- [x] src/db/migrations/meta/_journal.json
- [x] src/db/schema/index.ts
- [x] src/hooks/use-is-mobile.ts
- [~] src/lib/data/mongolia-locations.ts (агуулгыг нээгээгүй — том өгөгдлийн файл; `LocationCombobox` options-д ашиглагдана)
- [x] src/lib/format-time.ts
- [x] src/lib/sanitize.ts
- [x] src/lib/storage/index.ts
- [x] src/lib/storage/local.ts
- [x] src/lib/storage/types.ts
- [x] src/lib/utils.ts
- [x] src/lib/utils/format-short-name.ts
- [x] src/lib/utils/format.test.ts
- [x] src/lib/utils/format.ts
- [x] src/lib/validators/messages.ts
- [x] src/server/actions/types.ts
- [x] src/types/index.ts
- [x] tsconfig.json
- [x] vitest.config.ts

Холбогдох гадаад файл (энэ жагсаалтад үгүй): `src/proxy.ts`, `src/lib/rbac/index.ts`, `src/lib/auth/server.ts`, `src/lib/get-org-branding.ts`, `src/lib/no-access-guard.ts`, `src/lib/quiz-taker-guard.ts`, `src/components/providers/permissions-provider.tsx`, `src/server/actions/hr-file-upload.ts`, `users.ts`/`organizations.ts` (upload хэсэг), `src/lib/utils/unit-colors.ts` (эхний 30 мөр).
