# Аудитын тайлан (1-р үе шат — код өөрчлөхгүй)

Үнэн зөвийн эх сурвалж: `BUSINESS_RULES.md` (батлагдсан 2026-11-05). Олдвор бүр: ID, модуль, ангилал, ач холбогдол, байршил, тайлбар, нотолгоо, санал болгох засвар, баталгаажуулалт.
Ач холбогдол: PLAN.md §5. Нотолгоо: `docs/improvement/audit/*` (скан, e2e гаралт).

## Хураангуй (2026-11-11)

- **Хамрах хүрээ:** 28 модуль, 7 бүлгийн аудит (`audit/sections/G1…G5.md`, `J.md`) + хөндлөн олдвор (энэ файл: SEC-001…004, UI-001…006). Автомат: эрхийн матриц (6 үүрэг × 101 хуудас), cross-org (Б→А 12 хуудас), axe (101 × 2 горим), статик скан, npm audit/outdated.
- **Тоо:** бүлгийн хэсгүүдэд 219 дэлгэрэнгүй олдвор — **Ноцтой 34, Дунд 171** (+ модуль бүрийн "Бага (товч)" жагсаалт ~200); энэ файлд нэмэлт **Ноцтой 2** (SEC-001, SEC-004), **Дунд 6**. Бүтэн индекс: `audit/INDEX.md` (`node docs/improvement/tools/audit-index.mjs`).
- **Runtime-д нотлогдсон Ноцтой:** SEC-001 (хуурамч cookie-ээр server action), SEC-004/AUTH-002 (идэвхгүй хэрэглэгч том үсгээр нэвтэрнэ), WS-001/CW-001 (U-11б: raw `sql`-д JS `Date` → "Хаахад алдаа гарлаа" — dev DB-д давтан баталгаажсан; кодонд зөвхөн `wordsearch.ts:903`, `crossword.ts:823`), OPS-001 (git-д DB dump + ажилтны зураг — `git ls-files`).
- **Давхардал:** HR-001 = PLAT-001; AUTH-002 = SEC-004; ORG-001 ⊃ SEC-001 (`getUnitTypes`); WS-002 ⊂ SEC-002.
- **Хэрэглэгчийн алдааны саналын шалтгаан:** U-01 → SCHED (G2), U-02/U-13 → HR (G2), U-11б → WS-001 (нотлогдсон), U-14 → SCHED-003 (G2, runtime-д шалгах боломжгүй), U-17 → G4.
- **Эерэг:** хуудасны түвшний cross-org тусгаарлалт (ISO-OK), `/uploads/[...path]` path traversal хамгаалалт, файл/хүсэлт/аудит экспортын API-ууд, chat/quiz/wordsearch SSE-ийн org тусгаарлалт зөв.
- **Баталгаажуулалт (1.5):** 214 олдвор бие даасан шалгагчаар — 207 баталгаажсан, 0 худал дохио (`audit/VERIFICATION.md`); давхар шалгалтаар шинээр **Ноцтой 2** (SEC-005, SEC-006) + Дунд ~9 илэрсэн (доор).

### Ноцтой олдворууд (давхардлыг нэгтгэсэн)
| ID | Модуль | Товч |
|---|---|---|
| SEC-001 | platform | Нэвтрэлтгүй (хуурамч cookie) дуудагдах эрхгүй server action (6) — runtime |
| SEC-004 / AUTH-002 | auth | Идэвхгүй хэрэглэгч/байгууллага нэвтэрнэ; session хүчинтэй хэвээр — runtime |
| AUTH-001 | auth | `forceChangePassword` одоогийн нууц үг/төлөв шалгахгүй |
| AUTH-003 | auth | Дүрийн байгууллагыг шалгахгүй оноох (cross-tenant, Q-24) |
| AUTH-004 | auth | `setRolePermissions` таазгүй — org-admin өөртөө платформын эрх олгоно |
| ORG-001 | org-structure | Нэгжийн төрлийн CRUD org шалгалтгүй (cross-tenant засах/устгах) |
| ORG-002 | org-structure | `deleteOrgUnit` холбоотой өгөгдлийг cascade-аар чимээгүй устгана |
| HR-001 / PLAT-001 | hr | `uploadHrFile` path traversal |
| HR-002 | hr | `:unit` scope-той эрх бусад ажилтны эмзэг мэдээлэлд scope-гүй хандана |
| HR-003, HR-004 | hr | Гарсан ажилтан нэвтэрнэ (Q-35); өөрчлөлтийн хүсэлтийг өөрөө/давхар батлах (Q-46) |
| LEAVE-001…003 | leave | 10 сар/6 сарын зай хуультай зөрнө; стажийн сар дутуу; баяр өөрчлөхөд амралт чимээгүй өөрчлөгдөнө |
| SCHED-001 | work-schedule | Тайлангийн нэгжийн шүүлт үргэлж хоосон |
| MEET-001, MEET-003, MEET-004 | meetings | Даатгалын урсгал эвдэрсэн; үнэлэгдээгүйг 0 (Q-04); hard delete (Q-45) |
| EVAL-002 | evaluations | Эцэслэсэн үнэлгээг хязгааргүй дахин бичнэ (Q-07) |
| KPI-001 | kpi | Биелэлт хязгааргүй, жин шалгалтгүй (Q-09) |
| R360-001 | review360 | Мөчлөг хаагдахаас өмнө үр дүн — нэг үнэлэгчийн оноог ялгавраар гаргах |
| QUIZ-001…003, 005, 006, 012 | quiz | Expired attempt гацах; зөв хариулт ил гарах (2); snapshot-гүй оноо; unlink path traversal; live tick гацах |
| BADGE-001 | badges | 0 босгоор бүх ажилтанд tier (буцаах аргагүй) |
| WS-001, CW-001 | wordsearch, crossword | Хаахад алдаа (U-11б) — runtime |
| ANN-001 | announcements | Шинэ зарлалын хавсралт хадгалагдахгүй |
| FILE-001 | files | `bodySizeLimit` 6MB — 10/20/50MB upload унана |
| DEP-001 | deps | `next` 16.2.6 critical (RCE/SSRF/proxy bypass) — minor 16.4.5 |
| OPS-001 | ops | DB dump, ажилтны зураг git-д (D-05) — шалгагч: Дунд (remote байхгүй) |
| SEC-005 | org/auth | Org-admin super-admin-ий нууц үгийг сэргээж эрхээ нэмэгдүүлнэ — давхар шалгалт |
| SEC-006 | quiz | Дадлагын action-оор тестийн зөв хариулт — давхар шалгалт |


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

### SEC-005 — Org-admin ижил байгууллагын super-admin-ий нууц үг/имэйл/дүрийг өөрчилж эрхээ нэмэгдүүлнэ (Давхар шалгалтаар илэрсэн — H-HA-01)
- **Модуль:** org-structure, auth-rbac · **Ангилал:** В/Г · **Ач холбогдол:** **Ноцтой**
- **Байршил:**  (:  + зөвхөн  тааруулна, зорилтот хэрэглэгч super-admin эсэхийг шалгахгүй), мөн  (засах),  (идэвхгүй болгох),  (дүр хасах).
- **Нотолгоо:** код (дээрх мөрүүд) + dev DB: super-admin  нь  байгууллагад харьяалагдана (). Тэр байгууллагын org-admin нууц үгийг нь сэргээж, super-admin-аар нэвтэрч бүх байгууллагад хандана.
- **Санал:** super-admin-ыг байгууллагагүй (organization_id NULL) эсвэл зөвхөн super-admin л super-admin хэрэглэгчийг засах/сэргээх/идэвхгүй болгох/дүр өөрчлөх шалгалт; ижил зарчим org-admin ↔ өөрөөсөө өндөр эрхтэй хэрэглэгчид.
- **Баталгаажуулалт:** Кодоор баталгаажсан (зохицуулагч өөрөө уншсан). Runtime-д давтаагүй (dev DB-ийн super-admin нууц үгийг өөрчлөхгүйн тулд).

### SEC-006 — Дадлагын action-оор жинхэнэ/заавал тестийн зөв хариултыг авах (Давхар шалгалтаар илэрсэн — H-HC-01)
- **Модуль:** quiz · **Ангилал:** Г/А · **Ач холбогдол:** **Ноцтой**
- **Байршил:** `src/server/actions/quiz-practice.ts:261-396` (`submitPracticeAnswer`, `finishPracticeAttempt`) — attempt-ийн эзэмшигч/org/`in_progress`-г шалгадаг ч quiz-ийн `mode === "practice"` эсэхийг шалгадаггүй; `correctAnswerId` + `explanation` буцаана.
- **Нөлөө:** standard/compliance тестийн in_progress attempt-ийн id-аар дуудаж асуулт бүрийн зөв хариултыг аваад `submitAnswer`-ээр 100% авах → заавал тестийн хаалт (Q-32), цол (`quiz_passed_count`, H-HC-20), гэрчилгээг хуурна.
- **Баталгаажуулалт:** Кодоор баталгаажсан (зохицуулагч өөрөө уншсан). Runtime-д давтаагүй (тестийн өгөгдөл seed-д байхгүй — 2-р үе шатны e2e).
- **Санал:** attempt-ийн quiz `mode`-ийг шалгах; практис/стандарт action-уудыг тусгаарлах.

## Давхар шалгалтаар илэрсэн бусад олдвор (1.5-р үе шат)

Бие даасан хайлт (аудитыг харалгүй, дараа нь INDEX-тэй тулгасан): `audit/hunt/HA.md`, `HB.md`, `HC.md`. ШИНЭ: HA 9, HB 12, HC ~10 (бусад нь давхардал — файл бүрийн "Давхардал" хүснэгт).

| ID | Ач холбогдол | Товч | Байршил |
|---|---|---|---|
| SEC-005 (H-HA-01) | **Ноцтой** | Org-admin super-admin-ий нууц үг/имэйл/дүрийг өөрчилнө | `users.ts:488-509`, `roles.ts:450-481` |
| SEC-006 (H-HC-01) | **Ноцтой** | Дадлагын action-оор тестийн зөв хариулт | `quiz-practice.ts:261-396` |
| H-HC-20 | Дунд | SEC-006-ийн дам нөлөө: хуурамч `passed` → цол, гэрчилгээ | quiz, badges |
| H-HA-02 | Дунд | `deleteFolderCascade` бусдын дэд хавтас/файлыг устгана | `file-repository.ts:977-1020` |
| H-HA-03 | Дунд | Магтаал (kudos) лимитгүй — цолыг хуурамчаар өсгөх, мэдэгдэл үерлэх | `feed.ts:323` |
| H-HB-01 | Дунд | Үнэлэгдсэн/илгээсэн хурлын үүргийн агуулга, хугацааг засна (оноо хэвээр) | `meetings.ts:416` |
| H-HB-02 | Дунд | Бусдын хувийн OKR, check-in тэмдэглэл дурын ажилтанд харагдана | `okr.ts:314,411` |
| H-HB-03 | Дунд (баталгаажуулах) | Амралтын нэмэгдэл хоногийн сүүлийн муж ХТХ 99.5-тай зөрж магадгүй (Q-42) | `leave-entitlement.ts:62-69` |
| H-HC-15 | Дунд | Нэргүй судалгааны текст хариулт ORDER BY-гүй — асуулт хооронд хариулагчийг холбож болно | survey report |
| H-HC-08 | Дунд | xlsx import: хуудасны хэмжээ / zip-bomb DoS (CVE хэсэг нь DEP-004) | quiz/crossword/wordsearch import |
| H-HC-17 | Дунд | `checkBadgesDaily` (SEC-001 анги) — badge талын нөлөө | `badges-auto.ts:20` |
| Бага | Бага | HA 6, HB 9, HC ~7 — тус тусын файлд | `audit/hunt/*.md` |

Мөн: survey create/update/delete `/surveys`-г revalidate хийдэггүй (page-consolidation-review §4); `src/app` дотор `error.tsx` байхгүй (SEC-002-ын нэмэлт, out-X).

## Давхар шалгалтын дүн

- Бүлгийн 214 Ноцтой+Дунд олдвор бие даасан шалгагчаар: **Баталгаажсан 207, Хэсэгчлэн 3, Тодорхойгүй 4, Худал дохио 0** — `audit/VERIFICATION.md`. Ач холбогдлын шинэчлэлийн дараа: Ноцтой 29, Дунд 131, Бага 54 (+ SEC-005, SEC-006 Ноцтой).
- **Зохицуулагч ба шалгагчийн зөрүү (KEEP — хэрэглэгчид мэдэгдсэн):** SEC-001 (шалгагч: Дунд — "action ID олох хэрэгтэй"; зохицуулагч: Ноцтой — нэвтрэлтгүй дуудлагыг runtime-д давтсан, ID клиент bundle-д байдаг), LEAVE-001, LEAVE-002, MEET-003 (шалгагч: Дунд; зохицуулагч: Ноцтой — амралтын эрх/үнэлгээний оноонд нөлөөлөх, PLAN §5).
- **Шалгагчийн нэмэлт дүгнэлтийг няцаасан:** `src/lib/storage/local.ts:23` өргөтгөлөөр traversal — `ext` нь `split(".").pop()` тул `..` агуулж чадахгүй (худал); `folder` traversal (HR-001/PLAT-001) хүчинтэй хэвээр.
- **Хэсэгчлэн засагдсан:** LEAVE-001 ("сервер давхцлын хориггүй" хэсэг худал — `annual-leave.ts:521,1219` OVERLAP шалгалт бий), HR-002 (зөвхөн `children:read:unit`), OPS-004 (su-exec-ээр эрх бууруулдаг; DB порт 127.0.0.1), OPS-006 (restore DEPLOYMENT.md:120-156-д бий), PERF-002, CODE-003 (ихэнх нь ганц бичилт).
- **PAGE_CONSOLIDATION хяналт:** Зөвлөе 8, Нөхцөлтэй 22, Зөвлөхгүй 5 (PC-03A, PC-06, PC-19, PC-27, PC-28) — `audit/verify/page-consolidation-review.md`.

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

## Хэрэгжүүлэх төлөвлөгөө

Дараалал PLAN.md-ийн дагуу: аюулгүй байдал ба тусгаарлалт → бизнес логик → урсгалын алдаа → dark/light ба UI → хуудас нэгтгэх → шинэчлэл → гүйцэтгэл → бусад UX. Ажлын хэмжээ ойролцоо (Claude-тэй хамтарсан ажлын өдөр), 1.5-р үе шатны баталгаажуулалтын дараа нарийсгана.

| Үе шат | Агуулга (гол олдворууд) | Зөвшөөрөл шаардах | Хэмжээ |
|---|---|---|---|
| **2. Хамгаалалтын тест** | Батлагдсан дүрэм (Q-01…61) бүрт unit тест, одоо буруу ажиллаж буйг "мэдэгдэж буй алдаа" (олдворын ID-тай); 2 байгууллага × үүрэг бүрийн тусгаарлалт/эрхийн тест (`access.spec.ts`-ээс), SEC-001 шиг "use server" export-ийн статик шалгалт; гол урсгалын e2e; light/dark visual regression; GitHub Actions (lint засварын дараа) | — | 3–4 |
| **3. Аюулгүй байдал, тусгаарлалт** | SEC-001 (6 action), SEC-004/AUTH-002 (имэйл case, `is_active`, session устгах — Q-22/23), AUTH-001/003/004, ORG-001/002, HR-001/002, QUIZ-002/003/006, нэгдсэн `validateUpload` + `bodySizeLimit` (Q-33, FILE-001), cross-tenant FK шалгалт, SEC-002/003 (`guard()`), эмзэг ~10 хүснэгтэд RLS (Q-19); **DEP-001 `next` 16.4.5** (critical тул 7-р үе шатнаас урагшлуулах санал); OPS-001 (D-05) | RLS SQL, migration, D-05 | 4–6 |
| **4. Бизнес логик, урсгал** | Q-шийдвэрүүдийн дагуу: LEAVE-001…003 (ХТХ 99), тэтгэврийн нас (Q-56), MEET-003/004, EVAL-002, KPI-001, R360-001, BADGE-001, QUIZ-001/005/012, WS-001/CW-001 (U-11б), ANN-001, SCHED-001 (U-01), HR U-02/U-13, U-14, TASK/REQ төлвийн шилжилт (Q-44/47/49), TZ helper (Q-50/51); өгөгдөлд нөлөөлөх бүрт dry-run тайлан | dry-run + migration | 6–9 |
| **5. Dark/light, UI** | UI-005 (`@custom-variant dark`), THEME_TOKENS (UI-001/002/006, 934 шууд өнгө), брэндийн тодосгол, график/модал/имэйл/хэвлэх | THEME_TOKENS зураглал | 3–4 |
| **6. Хуудас нэгтгэх, навигаци** | `PAGE_CONSOLIDATION.md`-ийн батлагдсан саналууд, breadcrumb, U-05/U-17 | санал бүр | 2–5 |
| **7. Хувилбар** | minor/patch багцаар (next, better-auth, tiptap, zod, radix…), major тус бүрээр (typescript 7, vitest 5, eslint 10, postgres 4, dompurify 4, hookform 7…); xlsx (засваргүй) орлуулах эсэх | сан солих | 2–3 |
| **8. Гүйцэтгэл, код** | PERF-001 (layout ~37 query), DB-001 (index), `getUnreadCount` COUNT, pagination, bundle (xlsx/exceljs/mammoth dynamic), CODE-001 (eslint), err.message, транзакц | index migration | 3–4 |
| **9. Бусад UX** | UI-003/004 (axe), U-03/U-06/U-09/U-12/U-15, loading/empty/error, responsive | UI өөрчлөлт | 2–3 |

Шинэ боломжууд (U-10/RM-03, U-16/RM-08, Q-11/RM-02 г.м.) → `ROADMAP.md`, сайжруулалтын дараа.
