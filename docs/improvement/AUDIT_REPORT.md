# Аудитын тайлан (1-р үе шат — код өөрчлөхгүй)

Үнэн зөвийн эх сурвалж: `BUSINESS_RULES.md` (батлагдсан 2026-11-05). Олдвор бүр: ID, модуль, ангилал, ач холбогдол, байршил, тайлбар, нотолгоо, санал болгох засвар, баталгаажуулалт.
Ач холбогдол: PLAN.md §5. Нотолгоо: `docs/improvement/audit/*` (скан, e2e гаралт).

> Тайлан бичигдэж байна. Ноцтой олдворыг илэрмэгц энд нэмнэ.

## Аюулгүй байдал ба тусгаарлалт

### SEC-001 — Нэвтрэлтгүй (хуурамч cookie) дуудаж болох, эрх шалгадаггүй server action-ууд
- **Модуль:** platform, auth-rbac, org-structure, tasks, badges, leave, feed · **Ангилал:** В/Г (эрх, тусгаарлалт, нэвтрэлт) · **Ач холбогдол:** **Ноцтой**
- **Байршил:**
  - `src/server/actions/unit-types.ts:19` `getUnitTypes(organizationId)` — session/эрх/org шалгалтгүй, дуудагчийн org id-д итгэнэ.
  - `src/server/actions/tasks.ts:955` `getOverdueTasks(userId, orgId)` — дурын хэрэглэгчийн хугацаа хэтэрсэн даалгаврын гарчгийг буцаана.
  - `src/server/actions/tasks.ts:907` `checkDueSoonNotifications(userId, orgId)`, `src/server/actions/badges-auto.ts:20` `checkBadgesDaily(_userId, orgId)`, `src/server/actions/leave-auto.ts:49` `checkLeaveReturns(_userId, orgId)`, `src/server/actions/feed-auto.ts:23` `checkAutoFeedPosts(_userId, orgId)` — дурын байгууллагад мэдэгдэл/feed пост/цол олголт/чөлөөнөөс буцаах өгөгдлийн өөрчлөлтийг өдөөнө.
  - Үндсэн шалтгаан: эдгээр нь `"use server"` файлаас export хийгдсэн тул Next.js тэднийг клиентээс дуудагдах action болгон бүртгэдэг (`.next/server/server-reference-manifest.json`-д бүртгэлтэй — ID `40d503313e…` г.м.), харин `src/proxy.ts:15-20` зөвхөн `better-auth.session_token` cookie **байгаа эсэхийг** шалгадаг (хүчинтэй эсэхийг биш).
- **Нотолгоо (runtime, dev DB, 2026-11-05):**
  1. Б байгууллагын `emp1.b` нэвтэрч `POST /units` + `Next-Action: <getUnitTypes id>` + body `["<А байгууллагын id>"]` → HTTP 200, А байгууллагын 4 нэгжийн төрлийг буцаав.
  2. **Нэвтрээгүй**, `Cookie: better-auth.session_token=fake` → мөн HTTP 200, ижил өгөгдөл.
  3. Cookie огт байхгүй → 307 /login (proxy зөвхөн cookie-гүйг л зогсооно).
- **Нөлөө:** LAN дээрх дурын хүн (production `:3000` бүх интерфейс дээр нээлттэй — `docker-compose.yml`) хуурамч cookie-ээр эдгээр функцийг дуудаж: өөр байгууллагын бүтэц унших, хэрэглэгчийн id мэдэгдэж байвал түүний хугацаа хэтэрсэн даалгаврын гарчгийг унших, дурын байгууллагад автомат мэдэгдэл/feed/цолны тооцоог өдөөх боломжтой. Бусад 500 орчим action өөрсдөө session шалгадаг тул энэ цоорхой зөвхөн эрх шалгалтгүй action-уудад хамаарна (статик скан: 11 нэр дэвшигч, 6 нь баталгаажсан, бусад нь wrapper/өөрийн шалгалттай — `audit/static-scan.json`).
- **Санал болгох засвар:** (1) layout-д л ашиглагддаг `check*`/`getOverdueTasks`-ийг `"use server"`-гүй `server-only` модуль руу зөөх, эсвэл session-оос `userId/orgId` авдаг болгох (параметрээс авахгүй); (2) `getUnitTypes`, `getOrgUnits(explicitOrgId)`-д session + org шалгалт; (3) proxy-д найдахгүй — "use server" файлын export бүр session шалгадгийг CI-д статик шалгалтаар баталгаажуулах (`docs/improvement/tools/scan.mjs`).
- **Баталгаажуулалт:** Runtime-д баталгаажсан (дээрх 1–2). Бие даасан шалгагч: 1.5-р үе шатанд.

### SEC-002 — Эрхгүй хэрэглэгчид 500 эсвэл англи хэлтэй "This page couldn't load" дэлгэц гардаг (`/forbidden` биш)
- **Модуль:** org-structure, auth-rbac, hr, quiz, wordsearch, work-schedule · **Ангилал:** В/Д (эрхийн UX, алдааны боловсруулалт) · **Ач холбогдол:** Дунд
- **Байршил (route):** HTTP 500 — `/organizations/[id]/edit`, `/positions/new`, `/positions/[id]/edit`, `/roles/new`, `/roles/[id]/edit`, `/units/new`, `/units/[id]/edit`, `/units/types/[id]/edit`, `/hr/new`, `/hr/[id]` (manager), `/wordsearch/report`, `/work-schedule/positions`; client error boundary (200 + "This page couldn't load") — `/quiz/bank` (тест өгөгч), `/hr/dashboard` (энгийн ажилтан).
- **Тайлбар:** CLAUDE.md "Permission UX principle": FORBIDDEN-д `guard()` → `/forbidden`. Эдгээр хуудас `guard()` ашиглаагүй (эсвэл алдааг барьдаггүй) тул түүхий алдаа гарна; Б байгууллагын HR/ажилтан А-гийн id-тай edit хуудсанд 500 авна (404 байх ёстой).
- **Нотолгоо:** `docs/improvement/audit/access-matrix.json` (`serverError: true`), `audit/probe.json`; `tests/e2e/audit/access.spec.ts`.
- **Санал:** бүх (guarded) page-д `guard()` + `notFound()`; org-оор олдохгүй бол 404.
- **Баталгаажуулалт:** e2e-ээр баталгаажсан.

### SEC-003 — Админы хуудсууд эрхгүй ажилтанд нээгддэг (sidebar-д нуугдсан ч URL-аар)
- **Модуль:** org-structure · **Ангилал:** В · **Ач холбогдол:** Дунд
- **Байршил:** `/units/types` (байгууллагын нэгжийн төрлийн жагсаалтыг харуулна), `/units/types/new`, `/users/new` (хэрэглэгч нэмэх форм) — зөвхөн `employee:read-own` эрхтэй `emp1.a` 200-аар нээж, агуулгыг харсан.
- **Тайлбар:** UI-д нуух нь хангалтгүй (PLAN §1.В "Зөвхөн UI-д нуусан үйлдлүүд"). Форм илгээхэд server action эрх шалгадаг эсэхийг 1.Б-д шалгана; жагсаалт нь SEC-001-ийн `getUnitTypes`-ээр эрхгүй уншигдаж байна.
- **Нотолгоо:** `audit/probe.json` (emp1.a /units/types: "Газ 0 Идэвхтэй, Хэлтэс 1 …"; /users/new: "Хэрэглэгч нэмэх … Анхны нууц үг*").
- **Санал:** page түвшинд `requirePermission` + `guard()`.

### ISO-OK — Хуудасны түвшний байгууллага хоорондын тусгаарлалт (эерэг үр дүн)
- Б байгууллагын admin/hr/ажилтан А-гийн 12 id-тай хуудсыг (зарлал, HR профайл, хурал, байгууллага, албан тушаал, дүр, даалгавар, нэгж, нэгжийн төрөл, хэрэглэгч) нээхэд өгөгдөл харагдаагүй (404 / forbidden / 500 — SEC-002). `audit/access-matrix.json` → `leaks: []`.
- Анхаар: энэ нь зөвхөн хуудасны (GET) түвшин. Server action-ийн түвшинд SEC-001 цоорхой бий; бусад action-уудын тусгаарлалтыг 1.В-д кодоор шалгана.

### SEC-004 — Идэвхгүй хэрэглэгч имэйлийг том үсгээр бичиж нэвтэрнэ (runtime-д нотлогдсон) — G1 AUTH-002
- **Модуль:** auth-rbac · **Ангилал:** Г · **Ач холбогдол:** **Ноцтой**
- **Байршил:** `src/lib/auth/server.ts:28-42` (sign-in hook `eq(users.email, email)` — case-sensitive), Better-Auth өөрөө имэйлийг жижиг үсгээр хайдаг; `src/lib/rbac/index.ts:27-33` `requireSession` нь `users.is_active`/`organizations.is_active`-ийг шалгадаггүй.
- **Нотолгоо (dev, 2026-11-05):** `former.a@test.local` (is_active=false) → 403 "Таны бүртгэл идэвхгүй"; `FORMER.a@test.local` → 200 + session token.
- **Нөлөө:** халагдсан/идэвхгүй болгосон ажилтан системд нэвтэрч чадна (Q-22, Q-23, Q-35-ын шийдвэртэй зөрнө).
- **Санал:** hook-д `lower(email)` харьцуулалт; `requireSession`/`getMyPermissions`-д `is_active` (хэрэглэгч ба байгууллага) шалгах; идэвхгүй болгоход session устгах (Q-23).
- **Баталгаажуулалт:** Runtime-д баталгаажсан. Тэмдэглэл: `/api/auth/sign-up/email` нь 422 буцааж хэрэглэгч үүсгээгүй (dev) — endpoint идэвхтэй хэвээр тул 3-р үе шатанд `disableSignUp` тохиргоог шалгана.

> Бүлгийн дэлгэрэнгүй олдворууд: `audit/sections/G1.md` (auth-rbac, org-structure, platform, audit, notifications — Ноцтой 7, Дунд 21).

## UI/UX ба хүртээмж (Д) — автомат хэмжилт

Хэрэгсэл: axe-core 4.14 (WCAG 2.1 A/AA), 101 хуудас × light/dark (dark = апп dark + OS light), org-admin. Түүхий: `audit/a11y-light.json`, `audit/a11y-dark.json`, `audit/a11y-summary.json`; скрипт `tests/e2e/audit/a11y.spec.ts`.

| Дүрэм | Нөлөө | Хуудас (light/dark) | Зангилаа (light/dark) |
|---|---|---|---|
| color-contrast | serious | 99 / 99 | 495 / 437 |
| label-content-name-mismatch | serious | 99 / 100 | 99 / 100 |
| select-name | critical | 22 / 22 | 35 / 35 |
| label | critical | 21 / 21 | 42 / 42 |
| button-name | critical | 11 / 11 | 24 / 24 |
| aria-input-field-name | serious | 4 / 4 | 5 / 5 |
| scrollable-region-focusable | serious | 2 / 2 | 2 / 2 |
| link-name | serious | 1 / 1 | 1 / 1 |

### UI-001 — Sidebar-ын бүлгийн гарчиг тодосгол хангалтгүй (бүх хуудсанд)
- **Ач холбогдол:** Дунд · **Байршил:** `src/components/layout/sidebar.tsx` (бүлгийн гарчиг `uppercase tracking-widest` + `text-muted-foreground/50`) · **Нотолгоо:** axe color-contrast, 85 хуудас × 2 горим, target `div:nth-child(2|3) > .mb-1\.5.uppercase.tracking-widest`.
- **Санал:** `/50` opacity-г хасаж token-оор (≥4.5:1). 5-р үе шатанд (THEME_TOKENS).

### UI-002 — Брэнд өнгөтэй идэвхтэй цэс / primary товч тодосгол хангалтгүй
- **Ач холбогдол:** Дунд · **Байршил:** идэвхтэй nav `.bg-primary/10 > .leading-none.flex-1`, товч `.hover:bg-primary/90`, `.border-primary` (38+ хуудас) · **Тайлбар:** org-ийн `brand_color` (`#6366f1`) `--primary`-г хоёр горимд ижил дардаг, foreground босго 0.4 (platform.md §15) — CLAUDE.md "brand color → accent only, contrast хадгална" зарчимтай зөрнө.
- **Санал:** брэнд өнгөнөөс горим тус бүрт тодосгол хангах foreground/tint тооцох (5-р үе шат).

### UI-003 — Мэдэгдлийн хонхны нэр харагдах текстээс өөр (бүх хуудсанд)
- **Ач холбогдол:** Бага · **Байршил:** `src/components/layout/notification-bell.tsx` `button[aria-label="Мэдэгдэл"]` — дүрсэнд уншаагүйн тоо харагддаг ч accessible name-д ороогүй (WCAG 2.5.3).
- **Санал:** `aria-label="Мэдэгдэл, уншаагүй N"`.

### UI-004 — Нэргүй select / label-гүй input / нэргүй товч
- **Ач холбогдол:** Дунд (critical a11y, хуудас 11–22) · **Байршил:** `audit/a11y-light.json`-д хуудас бүрийн target (жишээ: огнооны шүүлтүүр `input[type=date]`, шүүлтүүрийн `select`) · **Санал:** 9-р үе шатанд label/aria-label; 2-р үе шатны a11y тестэд хамруулах.

### UI-005 — `dark:` utility-ууд OS-ийн тохиргоог дагадаг (апп доторх toggle-ыг биш)
- **Ач холбогдол:** Дунд · **Байршил:** `src/app/globals.css` (`@custom-variant dark` байхгүй), `src/app/layout.tsx:23` (`attribute="class"`); 108 файлд 585 `dark:` class · **Нотолгоо:** эмхэтгэсэн CSS-д `@media (prefers-color-scheme:dark){.dark\:…}` (BASELINE_METRICS §6). · **Санал:** `@custom-variant dark (&:where(.dark, .dark *));` (5-р үе шат, UI өөрчлөлт тул зөвшөөрлөөр).

### UI-006 — Шууд бичигдсэн өнгө (статик скан)
- **Ач холбогдол:** Бага–Дунд · **Тоо:** 170 файлд — palette class `dark:`-гүй 419, `bg-white/text-black` г.м. 166, hex 288, inline style өнгө 61 (`audit/static-scan.json` → `colors`). · **Санал:** 5-р үе шатны THEME_TOKENS зураглалаар солих.
