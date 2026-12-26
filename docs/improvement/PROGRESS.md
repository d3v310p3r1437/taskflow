# Ажлын явц

## Одоогийн байдал
- **Үе шат:** 1 ✅, 1.5 ✅ → **хэрэглэгчийн хариулт хүлээж байна** (DECISIONS D-05…D-12) → дараа нь 2-р үе шат (Хамгаалалтын тест)
- **Branch:** `improve/phase-1-audit` (`improve/phase-0-baseline`-аас салгасан stacked branch — phase-0 хараахан master-т merge хийгдээгүй)
- **Commit:** `80f6c8f` CLAUDE.md · `23f8004` модулийн баримт · `6ede949` FEATURE_MAP · `7e54709` санал · `5466723` seed · `895f4cf` baseline

## Алхмууд
| # | Алхам | Төлөв |
|---|---|---|
| 0.1 | Орчны аюулгүй байдал | ✅ (доорхыг үз) |
| 0.2 | CLAUDE.md шинэчлэл | ✅ commit `80f6c8f` |
| 0.3 | Файлын жагсаалт + модулиар ангилах | ✅ `FILE_INVENTORY.md`, `modules/_files/*.txt` (788 файл, 28 модуль) |
| 0.4 | Модуль бүрийн баримт (subagent) | ✅ 28/28 — `modules/*.md` |
| 0.5 | FEATURE_MAP.md | ✅ 28 модуль, 125 хуудас, 12 API route; 10 бүрэн / 18 дутуу |
| 0.6 | Хамралтын шалгалт | ✅ Нийт 788 файлаас 788-ыг бүртгэсэн: 700 бүтэн, 88 хэсэгчлэн (lock, migration SQL, shadcn primitive, том өгөгдөл, hr/org-structure-ийн зарим UI). Шалгах: `node docs/improvement/tools/check-coverage.mjs`. Анхаар: "бүтэн" нь агентын өөрийн тайлан. |
| 0.7 | Seed (2 байгууллага, үүрэг бүрт хэрэглэгч) | ✅ `npm run db:seed:test` (seed.ts → seed-test.ts → backfill-permissions.ts). А=`taskflow-demo`, Б=`test-org-b`; байгууллага бүрт 9 хэрэглэгч `<admin|hr|manager|emp1..emp4|quiz|former>.<a|b>@test.local`, нууц үг `scripts/seed-test.ts`-ийн TEST_PASSWORD. Даалгавар, хурал, зарлал, ээлжийн амралт, мэдэгдэл, жирэмсний чөлөө + орлон/хавсран томилгоо, хүүхэд, тэтгэврийн нас дөхсөн/хэтэрсэн, гарсан ажилтан. Идемпотент (давтахад мөрийн тоо ижил). Production guard: 5432/`taskflow`/локал бус host-д ажиллахгүй. Бусад модулийн өгөгдлийг (quiz, okr, kpi, survey, 360, тоглоом, feed, chat, letters, requests, files, хуваарь, үнэлгээ) 1-р үе шатны e2e скриптүүд UI-аар үүсгэнэ. |
| 0.8 | Суурь хэмжилт | ✅ `BASELINE_METRICS.md`: tsc 0, vitest 219/219, eslint ажиллахгүй; bundle JS 8.9 MB; 17 гол хуудасны TTFB/FCP/LCP; ~37 query/хуудас; 408 screenshot (101 route + /login × light/dark × 1440/390). Скрипт: `tests/e2e/baseline/`, `playwright.config.ts`, `scripts/with-dev-env.mjs`. |

### 0.4 тэмдэглэл
- Хэсэгчлэн уншсан: hr (28 UI файл), org-structure (16 UI файл, мөн 9/10/13–15-р хэсэг дутуу), org-values (2), platform (62 — lock/migration/shadcn), chat (1 emoji өгөгдөл). 1-р үе шатны аудитад UI-г бүтэн уншина.

### Токен хэмнэх ажлын журам (2026-11-04-нөөс)
Шалтгаан: 16 Opus subagent зэрэг ажиллаж, хязгаарт 2 удаа хүрч, ихэнх нь юу ч бичээгүй тасарсан.
- Subagent-ыг **2–3-аар багцлан** дараалуулж ажиллуулна (16 зэрэг биш).
- Унших/баримтжуулах ажилд **sonnet** model; Opus-ыг зөвхөн шалгалт/дүгнэлтэд.
- Агент md файлаа **эрт үүсгэж, явцын дунд хадгална** (тасарвал алдагдахгүй).
- Тасарсан хуучин Opus агентыг resume хийхгүй (бүх transcript дахин тооцогдоно) — шинэ sonnet агент stub-ыг дуусгана.
- Механик зүйлсийг (эрх шалгалт, org шүүлтүүр, шууд бичигдсэн өнгө) скрипт/grep-ээр гаргана.
- Багц бүрийн дараа энэ файлд тэмдэглэнэ; хэрэглэгч багцын хооронд зогсоож болно.
- Brief: `docs/improvement/modules/_BRIEF.md` (scratchpad-д байсан анхны brief устсан тул repo-д шилжүүлсэн). Хамралт шалгах: `node docs/improvement/tools/check-coverage.mjs`.
- Багцууд: (1) hr, org-structure, audit+notifications+org-values → (2) work-schedule+briefings, review360+okr, letters+requests → (3) chat+announcements, badges, platform → (4) quiz, wordsearch

## 0.1 Орчны аюулгүй байдал — олдвор (2026-10-22)
- Анх локал `.env` нь **production DB** (`localhost:5432/taskflow` = энэ машин дээрх `taskflow-db` контейнер) руу заасан байв. Энэ машин (`192.168.0.154`) өөрөө production сервер; `taskflow-app` :3000 дээр ажиллаж байна.
- Засвар (хэрэглэгчийн зөвшөөрлөөр): тусдаа `taskflow-dev-db` контейнер (postgres:16, `127.0.0.1:5434`, db `taskflow_dev`, volume `taskflow_dev_pgdata`). `.env` → тэр рүү, APP/AUTH URL → `localhost:3001`. Хуучин `.env`-ийн хуулбар: `.env.backup-prod-pointing` (gitignored).
- `drizzle-kit push` → dev DB (126 хүснэгт), `scripts/seed.ts` ажилласан. Shell орчинд DATABASE_URL override байхгүй гэдгийг шалгасан.
- Redis/имэйл/job queue/S3 байхгүй. Файл: локал файлын систем.

## Урьдчилсан аудитын тэмдэглэл (1-р үе шатанд баталгаажуулна)
- RLS policy кодонд огт байхгүй (зөвхөн app-level `organization_id` шүүлтүүр) — CLAUDE.md-д RLS гэж бичсэнтэй зөрнө.
- `src/db/migrations/` 0014-д зогссон; schema-г `db:push`-аар удирддаг.
- eslint тохиргоо эвдэрсэн (`npm run lint` ажиллахгүй).
- Tailwind v4 `dark:` variant нь `@custom-variant dark` тохируулаагүй тул OS `prefers-color-scheme`-ийг дагана; next-themes `attribute="class"` (`src/app/layout.tsx:23`) → апп доторх toggle 108 файлын 585 `dark:` class-д нөлөөлөхгүй байх магадлалтай (кодоор баталгаажсан, runtime-д 0.8-д шалгана).
- UI-аар үүсгэсэн шинэ байгууллагын org-admin `createDefaultRolesForOrg`-ийн 28 эрхтэй (`src/lib/default-roles.ts:6-15`) — `scripts/seed.ts`-ийн 48 эрхээс цөөн; `backfill-permissions.ts`-ийг гараар ажиллуулахад 47 болно, `files:manage` олгогдохгүй (dev DB-д нотлогдсон).
- **`next build`/`next start` нь `.env.production`-ийг `.env`-ээс давуу уншдаг** → энэ машин дээр энгийн `npm run build` хийхэд production URL (`192.168.0.154`) client bundle-д орсон (нотлогдсон). Тест build-ийг заавал `node scripts/with-dev-env.mjs`-ээр. (Анхны build-ийн DATABASE_URL нь docker-ийн `db` host — энэ машинаас шийдэгдэхгүй тул prod DB-д хүрээгүй.)
- `dark:` олдвор эмхэтгэсэн CSS-ээр баталгаажсан (`@media (prefers-color-scheme:dark)`).

## Хэрэглэгчийн санал
- `USER_SUGGESTIONS.md` — U-01…U-14 (2026-11-05). Шинэ санал ирвэл дараагийн дугаараар нэмнэ. "Дүрэм баталгаажуулах = Тийм" саналуудыг 0.5-д BUSINESS_RULES асуулт болгоно; "1 (шалтгаан)" гэснийг 1-р үе шатанд мөшгиж, AUDIT_REPORT ID-тай холбоно.

## Нээлттэй асуулт
- (байхгүй)

## 0.5 Бизнесийн дүрэм — дууссан (2026-11-05)
- `BUSINESS_RULES.md` БАТЛАГДСАН: 61 асуулт (Q-01…Q-61) хэрэглэгчээс судалгаатай (`research/A_*, B_*, C_*` — олон улсын жишиг + Монголын хууль) сонголтоор асууж баталгаажуулсан; хариулт `BUSINESS_RULES_ANSWERS.md`-ийн ✅ баганад. Тодорхой 506 дүрэм батлагдсанд тооцсон, Таамаг 11 шийдэгдсэн.
- Хэрэглэгч зөвлөмжөөс өөрөөр сонгосон: Q-11 (бодит ирц нэмэх → RM-02), Q-25 (нууц үгийн урт 8 хэвээр), Q-29 (зөвхөн дээд хязгаар), Q-42 (ХТХ 99.3–99.6-д бүрэн нийцүүлэх), Q-55 (хүүхдийн шүүлтүүрт, анхдагч 16; амралтын босго 18 тусдаа).
- Шинэ боломжууд `ROADMAP.md` (RM-01…07).
- PR тайлбар: `PR_phase-0.md` (remote байхгүй тул хэрэглэгч локалд merge хийнэ).

## 1-р үе шат — явц
- ✅ `@axe-core/playwright@4.14.0` суулгасан (D-03).
- ✅ Seed: энгийн ажилтанд "Ажилтан" дүр (`employee:read-own`) — эрхгүй хэрэглэгч "Дүр эрх оноогоогүй" дэлгэцтэй (no-access-guard), бодит байгууллагатай нийцүүлэв.
- ✅ Автомат шалгалт: `tests/e2e/audit/access.spec.ts` (үүрэг × хуудас + cross-org), `a11y.spec.ts` (axe, light/dark), `probe.spec.ts`; `docs/improvement/tools/scan.mjs` (статик скан); npm audit/outdated → `docs/improvement/audit/`. Анхаар: Better-Auth sign-in rate limit — e2e-д нэвтрэлт хооронд 12с.
- ✅ AUDIT_REPORT: SEC-001 (Ноцтой, runtime-д нотлогдсон — нэвтрэлтгүй дуудагдах server action), SEC-002, SEC-003, ISO-OK. D-04: хэрэглэгч SEC-001-ийг 3-р үе шатанд засахаар шийдсэн.
- 🔄 Бүлгийн аудит (Sonnet, `audit/_BRIEF.md`): G1 (auth/org/platform/audit/notif), G2 (hr/leave/schedule/briefings), G3 (tasks/meetings/eval/360/kpi/okr/dashboard) ажиллаж байна; дараа нь G4 (quiz/crossword/wordsearch/surveys/badges), G5 (feed/chat/announcements/files/letters/requests/values); дараа нь Д (UI: colors scan + axe + screenshot), Е (PAGE_CONSOLIDATION), Ж (deps/DB/perf/code) → AUDIT_REPORT нэгтгэл + хэрэгжүүлэх төлөвлөгөө.

- ✅ Бүлгийн аудит G1–G5, J → `audit/sections/`; индекс `audit/INDEX.md` (219 олдвор: Ноцтой 34, Дунд 171); AUDIT_REPORT хураангуй + хэрэгжүүлэх төлөвлөгөө; PAGE_CONSOLIDATION.md (PC-01…29, SP-01…06, NV-01…12).
- ✅ Runtime-д нотлогдсон: SEC-001, SEC-004, WS-001/CW-001 (U-11б), OPS-001. D-04 (SEC-001 → 3-р үе шат), D-05 (git dump цэвэрлэх — хариулт хүлээж байна).
- ✅ U-15…U-17 бүртгэсэн (RM-08).

## 1.5-р үе шат — дууссан (2026-11-11)
- ✅ Бие даасан шалгалт: 214 Ноцтой+Дунд → 207 баталгаажсан, 3 хэсэгчлэн, 4 тодорхойгүй, 0 худал (`audit/VERIFICATION.md`, `tools/verify-merge.mjs`).
- ✅ Алгассан асуудал хайлт (аудитыг харалгүй): `audit/hunt/HA|HB|HC.md` → шинэ Ноцтой SEC-005 (org-admin→super-admin), SEC-006 (дадлагын action-оор тестийн зөв хариулт) + Дунд ~9.
- ✅ PAGE_CONSOLIDATION хяналт: Зөвлөе 8 / Нөхцөлтэй 22 / Зөвлөхгүй 5.
- ✅ AUDIT_REPORT: давхар шалгалтын дүн, KEEP зөрүү (SEC-001, LEAVE-001/002, MEET-003), "Давхар шалгалтаар илэрсэн" хэсэг. DECISIONS D-06…D-12 нэмсэн.

## Дараагийн алхам
- ✅ DECISIONS D-05…D-12: хэрэглэгч бүгдийг зөвлөмжөөр баталсан (2026-11-11).
- `improve/phase-1-audit`-ийг main-д шууд merge (D-12 б; хэрэглэгч локалд).
- **2-р үе шат** (Хамгаалалтын тест) — branch `improve/phase-2-tests`, phase-1 дээрээс.
- 3-р үе шатанд нэмэгдсэн: D-05 (а) git rm --cached, D-06 (а) next 16.4.5 + better-auth minor, D-08 (а) super-admin засах шалгалт.

## 2-р үе шат — явц (branch `improve/phase-2-tests`)
- ✅ Төлөвлөгөө `PHASE2_PLAN.md`, D-13…D-16 батлагдсан.
- ✅ 2.8: ESLint flat config + `eslint-suppressions.json` (137 алдааны суурь), `npm run verify`, `.github/workflows/ci.yml`, Playwright `audit`/`guard` project.
- ✅ 2.1: `knownBug()` (`src/test-utils/known-bug.ts`), `KNOWN_BUGS.md` генератор (`tools/known-bugs.mjs`).
- ✅ 2.4: `tests/unit/static-guards.test.ts` — guard-гүй action 7 (SEC-001 ×6, PLAT-003) known-bug; orgId параметр 10 суурь; arbitrary өнгө 0.
- ✅ D-05: түүх цэвэрлэсэн (2026-11-11) — `filter-branch`: `*.dump`, `public/uploads/**`, push/dbpush лог хасагдсан; `.claude/settings.json` дахь **production DB нууц үг** (2 commit + HEAD-д 5 psql allow мөр) → түүхэд `REDACTED`, HEAD-ээс мөрүүд хасагдсан. Backup: `D:\taskflow-history-backup-2026-11-11.bundle` (хуучин түүх, нууц үгтэй — локалд хадгалах/устгах нь хэрэглэгчийн шийдвэр).
- ✅ Remote: `https://github.com/d3v310p3r1437/taskflow` (private) — бүх branch + tag push.
- ✅ 2.2/2.3: бизнесийн дүрмийн тест U1–U4 (`phase2/coverage-U*.md` → `RULE_COVERAGE.md`): Q-01…61 бүгд хамрагдсан; гаргалт бүрийг бие даасан шалгагч "ижил" гэж баталсан; зөвхөн тест дууддаг/буруу чиглэлтэй known-bug-уудыг зассан (D-17 нэмсэн). vitest 414 + 44 expected-fail.
- ✅ 2.5: guard e2e — нэвтрэлт (SEC-004), хандалтын матриц (`access-baseline.json`), cross-org (алдагдал 0), SEC-001 шууд дуудлага; SEC-002 race (`/work-schedule/positions` 403/500) зөвшөөрсөн.
- ✅ 2.6: гол 7 урсгалын e2e (`tests/e2e/guard/flows/`, E2E· өгөгдөл afterAll-д устгагдана). REQ-003 runtime: хариуцагчийн анхны нээлт 404.
- ✅ 2.7: visual regression 15 хуудас + login × light/dark × 1440/390 (60 snapshot, win32). `/feed` хасагдсан (server CURRENT_DATE).
- ✅ CI ногоон (run 43113972496); guard локалд 2 удаа 35/35. `PR_phase-2.md` бэлэн.

## Дараагийн алхам (2-р үе шатны дараа)
- Хэрэглэгч `PR_phase-2.md`-ийг хянаж `improve/phase-2-tests`-ийг master-т merge хийх; D-17-д хариулах.
- Production DB нууц үг өмнө git-д байсан → rotate хийх эсэх, `D:	askflow-history-backup-2026-11-11.bundle`-ийг устгах эсэх (хэрэглэгчийн шийдвэр).
- Эрхийн системийн санал `research/RBAC_PROPOSAL.md` батлагдсан (2026-11-12): А+Б(хэсэг) → 3, Б+В → 4, Г → 6, Д → ROADMAP RM-09. D-17 нь В багцад шийдэгдэнэ.
- **3-р үе шат** (аюулгүй байдал, тусгаарлалт): branch `improve/phase-3-security` master-аас. Засвар бүрийн дараа холбогдох known-bug тест улаан болно → жирийн тест болгож, `node docs/improvement/tools/known-bugs.mjs`.

## 3-р үе шат — явц (branch `improve/phase-3-security`, төлөвлөгөө `PHASE3_PLAN.md`)
- ✅ 3.0: `next` 16.4.5, `better-auth` 1.7.15 (exact), `eslint-config-next` 16.4.5. better-auth 1.7-ийн schema шалгалтад `users.organization_id`-г `additionalFields`-ээр зарласан. Next 16.4 нь QUIZ-010-ийн redirect-ийг streaming дотор хэрэгжүүлдэг болсон.
- ✅ 3.1: SEC-001/PLAT-003 (`src/server/jobs`, `src/server/queries`), SEC-004/AUTH-002/Q-22 (`isAccountActive`/`getActiveSession`), Q-23 (`src/lib/auth/revoke.ts`), AUTH-001, AUTH-008, AUTH-009, cookieCache унтраасан. Шалгагчийн олсон redirect loop-ийг зассан: login-ийн шалгалт proxy-гоос `(auth)/login/layout.tsx` руу шилжсэн. Давхар шалгалт 3 удаа хийгдсэн.
- ✅ 3.2: AUTH-003/004 (`catalog.ts`, setRolePermissions + assignRoleToUser тааз), SEC-005 (`assertMayManageUser`: users/employees/roles/HR employment/photo), AUTH-005, EVAL-007 (+ parity тест). Migration-ийг хэрэглэгч баталсан (2026-11-12): UNIQUE ×2, `user_roles.org_unit_id` хасагдсан, Q-24 цэвэрлэгээ. Dev DB дээр хэрэгжүүлж backfill ажиллуулсан. **Production-д хэрэгжүүлэх:** `docs/improvement/migrations/phase3-rbac.sql` (эхлээд backup + `ALLOW_PROD_READONLY=1 npx tsx scripts/dry-run/rbac-integrity.ts`, дараа нь `scripts/backfill-permissions.ts`).
- Тэмдэглэл: dev DB-д өмнөөс байсан schema зөрүү: `pg_stat_statements` view (extension), `meeting_assignment_targets` FK-ийн нэр. Энэ зөрүүнээс болж `drizzle-kit push` dev дээр extension view-г устгах гэж оролдоод зогсдог.
- Хандалтын baseline-ийн өөрчлөлтүүд (бүгд эрхгүй хэрэглэгчид → `forbidden`): `/units/types`, `/units/new`, `loading.tsx`-тэй 3 хуудас (хуучин "ok" нь redirect-ийн өмнөх render байсан).
- Дараагийнх: 3.3 тусгаарлалт.
- ✅ 3.3 тусгаарлалт (4a59d6d + 8f76eca): ORG-001/002/003, HR-002/006, SCHED-007, TASK-002, CHAT-003/004/009, MEET-002, QUIZ-004, SEC-005-ийн үлдэгдэл. Давхар шалгалтын засвар: архивласан зарлал нэгж устгахыг хаахгүй, Q-31-ийн дагуу бүх гишүүнчлэл, `meeting:evaluate` эрхтэй хүн бүх target-ийг харна.
- ✅ 3.4 файл (5087c9a + 4f41e19 + 8edbfa3): Q-33 `validateUpload` 14 газарт, traversal, клиентийн URL/мета, `/uploads` бодлого (`.`, `%2F`, том/жижиг үсэг, 8.3 богино нэрээр тойрох замуудыг шалгагч олж хаасан), nosniff/attachment header, хуваалцсан файл, даалгаврын URL, avatar/logo дараалал. Шийдвэр: D-18…D-21.
- ✅ 3.5 (commit дор): QUIZ-002/003, SEC-006, R360-001, QUIZ-011, BRIEF-005, CODE-002 (40 газар → `logActionError` + `actionErrorMessage`, static guard), CHAT-007/SSE (30с тутам session дахин шалгах). DEP-003 → D-23, QUIZ-002 бодлого → D-22. guard 38/38. **Давхар шалгалт хийгдээгүй — дараагийн session-д эхэлж хийнэ.**
- Дараагийнх: 3.5-ын давхар шалгалт → 3.6 хуудасны хамгаалалт → 3.7 RLS (SQL-ийг урьдчилан батлуулна) → 3.8 ops. Хэрэглэгчийн шийдвэр хүлээж буй: D-18…D-23.
- ✅ 3.5-ын давхар шалгалт + D-22 (2026-11-13): хариулт зөвхөн оролдлого дууссан эсвэл тест хаагдсан үед; CODE-002-ийн guard өргөтгөсөн; D-23 dompurify 3.4.17.
- ✅ 3.6 хуудасны хамгаалалт (77308f6 + 9d1d1c6): админ хуудсууд эрхээ эхэнд шалгадаг, race засагдсан, HR-014/LEAVE-008/QUIZ-010, `(guarded)/error.tsx`; baseline 36 өөрчлөлт; guard-setup нь тасарсан ажиллуулалтын E2E· үлдэгдлийг цэвэрлэдэг.
- ✅ 3.7 RLS 1-р шат (1922fca + 43e0d17, D-24): 7 хүснэгт ENABLE+FORCE RLS, `taskflow_app` (NOBYPASSRLS), `withOrg`/`dbSystem`, policy-ууд schema-д (db:push хадгална), CI-д RLS идэвхтэй. Production-д: `DEPLOYMENT.md`-ийн «Сайжруулалтын 3-р үе шат» хэсэг.
- Дараагийнх: 3.8 (D-18 upload route, security header, Dockerfile, rate-limit IP) → `PR_phase-3.md`.
- ✅ 3.8 ops (fa3b684): `/api/uploads` (D-18), security header + CSP, Docker HEALTHCHECK/runtime түлхүүр, rate-limit IP. Шийдвэр D-25, D-26.
- ✅ **3-р үе шат дууссан** (2026-11-14). `PR_phase-3.md` бэлэн. Дараагийнх: хэрэглэгч PR-ийг хянаж master-т merge хийх → **4-р үе шат** (бизнес логик), branch `improve/phase-4-logic` master-аас.

## 3-р үе шатны дараа (2026-11-14)
- ✅ `improve/phase-3-security` → master (fast-forward, `b9e55e0`), push хийсэн.
- ✅ D-17 (`files:admin`), D-25 (CSP: ажиглаад мөрдүүлэх → 9-р үе шатанд nonce), D-26 (хэрэглэгч бүрийн түгжээ) — хэрэглэгч шийдсэн; 4/9-р үе шатны төлөвлөгөөнд нэмэгдсэн.
- **Production-д хэрэгжүүлэх шийдвэр** (хэрэглэгч «чи шийд» гэсэн): 3-р үе шатыг production-д **аль болох эрт**, ажлын бус цагт (ажлын өдрийн орой эсвэл амралтын өдөр, ~1 цаг) хэрэгжүүлнэ.
  - Шалтгаан: SEC-001, SEC-004, AUTH-003/004, SEC-005, path traversal зэрэг нь production-д одоо ч нээлттэй, LAN-аас ашиглах боломжтой.
  - Хэрэгжүүлэх: `DEPLOYMENT.md`-ийн «Сайжруулалтын 3-р үе шат» 9 алхам. Мөн тэр цонхонд production DB-ийн нууц үг (өмнө нь git-д байсан) болон `NEXT_SERVER_ACTIONS_ENCRYPTION_KEY`-ийг солино.
  - Гүйцэтгэгч: хэрэглэгч (эсвэл серверийн админ). PLAN §1-ийн 2-р зарчим («Production орчин, өгөгдөлд хэзээ ч хүрэхгүй») хэвээр тул Claude production DB/контейнерт хүрэхгүй. Энэ нь хэрэглэгчийн өөрийн тогтоосон хатуу дүрэм бөгөөд эргэлт буцалтгүй migration агуулж байна.
  - Хэрэгжсэний дараа D-25-ийн CSP-ийн ажиглалт эхэлнэ (1–2 долоо хоног).
- Дараагийнх: **4-р үе шат** (бизнес логик), branch `improve/phase-4-logic` (үүссэн).

## 4-р үе шат — явц (branch `improve/phase-4-logic`, төлөвлөгөө `PHASE4_PLAN.md`)
- ✅ 4.-1 Төлөвлөгөө (2026-11-14): нээлттэй олдворыг ангилсан (А/Б Ноцтой 12, Дунд ~85 + В үлдэгдэл), багц 4.0–4.9, зөвшөөрлийн цэгүүд. D-27 (WS-003/Q-59) нэмсэн.
- ✅ Батлагдсан (2026-11-14): PHASE4_PLAN + D-27 (б) → RM-10.
- Тэмдэглэл: CW-001/WS-001 3-р үе шатанд засагдаагүй (`crossword.ts:824`, `wordsearch.ts:903` raw SQL-д `Date` параметр хэвээр) → 4.7.
- ✅ 4.0 нийтлэг суурь (2026-11-14):
  - a4f3a5a — UB өдрийн хил: `src/lib/utils/tz.ts`, DB холболт `TimeZone=Asia/Ulaanbaatar`; TASK-009 (огноо, 23:59:59 UB), MEET-005, ANN-006, PLAT-007, REQ-006; KPI-003/FEED-004-ийн SQL хэсэг холболтоор; static guard (UTC «өнөөдөр»).
  - 3d51fd8 — `src/lib/state-guard.ts` (StaleStateError, compare-and-set): TASK-001/006, MEET-006, REQ-001, EVAL-001, LEAVE-005, HR-004, SURV-004 (+Q-49 draft→closed хориг), R360-005, QUIZ-013.
  - d75509e — Q-13 headcount (HR-010/013, DASH-001/002, KPI-008), Q-03 grade.ts (EVAL-003, 11 дэлгэц). Dev: А байгууллагын нийт 9→8.
  - 69d8fb5 — notifySystem (NOTIF-002), TASK-007 давхар сануулга, AUD-001 static guard (24 дутуу = буурах baseline, 4.3-д).
  - Шийдсэн: B/D зэргийн шошго «Сайн»/«Хангалттай» (өмнө нь байгаагүй); хуучин цагтай даалгаврын хугацааг migration-гүй хэвээр үлдээсэн.
  - Давхар шалгалт (opus, бие даасан): 15 бүрэн, 7 хэсэгчлэн → засвар: CI-ийн UTC-д унах format тест (vitest TZ=UTC болгосон), REQ auto-start CAS, quiz `saveAnswer` хаагдсан оролдлогод бичихгүй, ижил төлөв рүү дахин бичихэд `unchangedSince` (updated_at), хурлын онооны тархалт A–F, байхгүй огноо (2026-02-31) татгалзах, NOTIF static guard. Үлдсэнийг PHASE4_PLAN «4.0-ийн давхар шалгалтаас хойшлуулсан»-д (4.3/4.4/4.8/8).
  - E2E (meetings flow) нь `unchangedSince`-ийн raw SQL-д JS Date дамжуулсан алдааг барьсан → ISO + `::timestamptz` болгож, регресс тест нэмсэн.
  - `verify --e2e` ногоон (38/38).
- Дараагийнх: 4.1 эрхийн систем (RBAC Б+В).
- ✅ 4.1 эрхийн систем (2026-11-14):
  - 8677662 — каталог нэг эх сурвалж (`src/lib/rbac/catalog.ts`), `scripts/lib/rbac-sync.ts` (plan/apply, идемпотент), seed/backfill/default-roles каталогоос; шинэ `compliance:exempt`/`tasks:assign:org`/`vision:manage` (Q-21) ба `files:admin` (D-17); хассан `meetings:*`, `users:delete`. Dry-run: `scripts/dry-run/rbac-catalog-sync.ts`. Dev DB-д хэрэгжүүлсэн (хэрэглэгчийн зөвшөөрлөөр).
  - 77a0282 — `getAuthContext()` (request-cached эрх).
  - f1f14f7 — D-28 (Б): хүрээг HR-ээс зээлэхээ больсон (leave:read, children:read, briefing:report, kpi/quiz/request report ± :unit), `src/server/queries/scope.ts` (`resolveScope`, `usersInUnits`, Q-31 бүх гишүүнчлэл), шилжилтийн олголт (dev: 7 дүр, 39 мөр). Raw SQL Date static guard.
  - **Production-д:** deploy-ийн дараа `ALLOW_PROD_READONLY=1 npx tsx scripts/dry-run/rbac-catalog-sync.ts` → хянах → `npx tsx scripts/backfill-permissions.ts` (DEPLOYMENT.md-д 4.9-д нэмнэ).
  - 99676d4 — Q-31 бүх гишүүнчлэл: TASK-004/005, EVAL-008, OKR-004.
  - 485eed5 — давхар шалгалтын засвар: түлхүүрийг зөвхөн sync үүсгэнэ (шилжилт алгасагдахгүй), org-admin-аас бусад анхдагч дүрийг дахин дүүргэхгүй, initiateEvaluation хүрээ, KPI цэс, meeting:assign хасах. Хойшилсон: PHASE4_PLAN «4.1-ийн давхар шалгалтаас».
  - `verify --e2e` ногоон (38/38).
  - D-29 шийдсэн: `schedule:manage:unit` (4.4), `announcement:manage:unit` (4.8); хурлын үнэлгээнд үгүй.
- Дараагийнх: 4.2 нэвтрэлт ба данс (D-26 түгжээ — schema зөвшөөрөл, HR-003/Q-35, AUTH-006 — dry-run).
  - Сургамж: memory `feedback-phase4-lessons.md`.
  - `verify --e2e` ногоон (38/38, хандалтын baseline өөрчлөгдөөгүй).
- ✅ 4.2 нэвтрэлт ба данс (2026-11-15):
  - eacff32 — D-26 түгжээ (schema 2 багана, хэрэглэгч баталсан; `docs/improvement/migrations/phase4-auth.sql`), unlockUser + UI, AUTH-006 имэйл нормчлол (dev: 0 мөр), `getUserById` password_hash клиент рүү очдог байсныг хаасан (шинэ олдвор).
  - 337d358 — Q-35/HR-003 ажлаас гарах (`src/server/jobs/departures.ts`: гарах огноонд идэвхгүй + session устгах, хүлээлцэх мэдэгдэл менежер/ХН-д), QUIZ-007 log.
  - f10c4f5 + дараагийн commit — давхар шалгалтын засвар: оролдлогыг нууц үг шалгахаас өмнө мөр түгжиж тоолох (зэрэг хүсэлтээр тойрохгүй), админы мэдэгдэл цагт 1, reset түгжээ тайлна, handover зөвхөн бүрэн гарахад, deactivation алдаа чөлөөлөлтийг унагахгүй, re-hire TOCTOU. **Better-Auth after-hook-ийг `createAuthMiddleware`-ээр ороогоогүйгээс нэвтрэлт бүхэлдээ 500 болж байсныг e2e барьж зассан.**
  - `verify --e2e` ногоон (39/39).
  - 4.2a (AUTH-009 action түвшний gate) — тусдаа дэд багц, дизайн PHASE4_PLAN-д. D-30 (дараагийн өдрөөс хаах) хэрэгжсэн, dev дээр хилийг шалгасан.
- Дараагийнх: 4.2a эсвэл 4.3 ХН ба бүтэц.
- ✅ 4.3 ХН ба бүтэц (2026-11-17), шийдвэр: 1а (дахин ажилд авах = архивласан профайлд одоогийн үндсэн томилгоо → active), 2а (HR-009 dry-run), 3а (албан тушаал ашиглагдаж байвал устгахгүй):
  - c451666 — 4.3a HR-004/HR-016 (Q-46): өөрийн хүсэлтийг шийдэхгүй, ажилтан цуцална (/my-profile), талбар бүрийн stale + зөрүү UI + баталгаажуулалт, Zod-оор шалгасан payload хадгална.
  - 8d0b2d1 — 4.3b HR-005 (`setPrimaryUnit`: ижил нэгжид is_manager хадгална), HR-009 (`hunii_oron_tur` үндсэн), HR-007 (subtype-аар шошго), Q-38 «Орлогч: … (…)», HR-017 CAS. Dry-run `scripts/dry-run/hr-009-hunii-oron-tur.ts` + `migrations/phase4-hr.sql` (dev: хэрэгжүүлэх 0, зөрчил D 2 — тест өгөгдөл).
  - a2f4a1c — 4.3c HR-011 (төлөвийг формоос хассан), HR-012 (НДТХ 5 төрсөн оноор, дөхсөн/хүрсэн, гадаад иргэн хасна), HR дашбоардын задаргаа headcountWhere + distinct, DASH-002 үлдэгдэл.
  - b17050d — 4.3d ORG-004 (оноолт атомик), ORG-005 (байгууллагыг нэг withOrg tx-д seed-тэй нь, user+account атомик, isActive зөвхөн super-admin), ORG-006.
  - 7cadb30 — 4.3e AUD-001: 24 action-д audit, static guard baseline хоосон.
  - 9dde661 — давхар шалгалтын (opus) засвар: terminate CAS, орлон авсан (hunii_oron_tur) ажилтан эзэн нь буцахад архивлагдаж гарна (departure sweep), stale-ийг харсан УТГААР баталгаажуулна, Zod, audit (томилгоо нэмэх/засах/шилжүүлэх), e2e `phase4-hr.spec.ts`.
  - **Production-д:** `ALLOW_PROD_READONLY=1 npx tsx scripts/dry-run/hr-009-hunii-oron-tur.ts` → C/D зөрчлийг ХН гараар → `docs/improvement/migrations/phase4-hr.sql` (4.9-д DEPLOYMENT-д нэмнэ).
  - Visual snapshot `/hr` шинэчлэгдсэн (шинэ шошгууд).
  - Production HR-009 dry-run (2026-11-17, хэрэглэгч ажиллуулсан, backup авсан): A 1, B 1, C/D 0. **phase4-hr.sql production-д 2026-11-17 23:18 (UB)-д хэрэгжсэн** — 2026-11-19-нд мөрийн created_at-аар батлагдсан (`PRODUCTION_CHECKLIST.md` D3b).
- Дараагийнх: 4.2a эсвэл 4.4 амралт/хуваарь.
- ✅ 4.2a AUTH-009 action түвшний gate (2026-11-18):
  - d40146f + дараагийн commit — `requireSession` нь хаагдсан (чөлөөтэй/удирдлага биш, эсвэл заавал тест хэтэрсэн/хасагдаагүй) хэрэглэгчийн server action-ийг татгалзана, `allowWhileGated("self"|"quiz")`-ээр тэмдэглэснийг л зөвшөөрнө (чөлөөтэй → self; тест → self + quiz). Зөвхөн action үе (Next `actionAsyncStorage.isAction` ∧ !isAppRoute ∧ phase "action") — хуудас, layout, action-ий дараах рендер, route handler хөндөгдөхгүй.
  - Давхар шалгалт (opus) **ноцтой цоорхой** барьсан: JS-гүй (MPA multipart) form POST `Next-Action` header-гүй тул эхний хувилбарыг тойрдог байсан → action store-оор засаж, e2e-д хамруулсан.
  - Шийдвэр: чат зөвшөөрнө (харагдах UI), тоглоом хаана (layout-тай нийцтэй).
  - e2e `action-gate.spec.ts` 6/6; тест хийх үед зогсоосон verify-ийн `next start` :3001-д үлдэж хуучин build-ийг ашиглуулсныг илрүүлж зассан (сургамж: TaskStop-ийн дараа порт шалгах).
- ✅ 4.4 Ээлжийн амралт, ажлын хуваарь, өдрийн мэдээ (2026-11-18). Хуулийн текстийг legalinfo.mn-ээс шууд тулгасан (ХТХ 2021: 97, 99, 90–95):
  - 9786d51 — 4.4a: эрх 6 сар (99.2), зай = байгууллагын тохиргоо (анхдагч 0), 99.8 ≥10 өдрийн хэсэг, давхцал хориг + ХН давах, батлахад дахин шалгах, **99.5 нэмэгдлийн босго нэг жил хоцорч байсныг зассан** (дууссан жилээр), стаж төгсгөлийн өдрийг оруулна, 18 нас төрсөн огнооноос, өөрийн амралтыг өөр ХН/админ шийднэ (шийдвэр 2026-11-18), ХН-д мэдэгдэл.
  - 2e66925, 25add34 — 4.4b: тогтмол баяр 97.1-ээр (Наадам 7/10, хуулийн нэр, «Их дэлхийн гэгээрэл» → «Бурхан багшийн Их дүйчин өдөр»); билгийн тооллын огноог кодод таамаглахгүй (хуучин 2026 Цагаан сар 2 хоног зөрж байсан), ХН жил бүр оруулна + сануулга; баяр өөрчлөгдөхөд зөвхөн дуусаагүй амралт, pending автомат + мэдэгдэл, батлагдсаныг ХН баталгаажуулна.
  - d1f8eb0 — 4.4c: сарын хуваарь ноорог → батлагдсан → түгжигдсэн, батлахад snapshot + мэдэгдэл, дараах өөрчлөлт мэдэгдэл + audit, `schedule:manage:unit` (D-29), тайлангийн нэгжийн шүүлт томилгооны түүхээр, гарсан ажилтны мөр, 12 цагаас урт ээлжийн хуулийн анхааруулга.
  - 8f0035d — 4.4d: BRIEF-001/002/003, Q-40 амралттай давхцал анхааруулга (даалгавар, хурлын үүрэг).
  - 22d195a — давхар шалгалтын (opus) засвар: эхэлсэн амралтыг ХН бүрэн цуцлахад эдэлсэн өдөр буцдаг байсан (N2), batch бөглөлт snapshot дардаг байсан (N1), баяр устгахад өөр байгууллагад нөлөөлөх (N3) г.м.
  - Schema (зөвшөөрөгдсөн): `organizations.leave_min_gap_months`, `monthly_schedules` status/approved_*/locked_*, `schedule_entries` snap_*. drizzle push нь хуучин pg_stat_statements зөрүүгээс болж унадаг тул dev-д SQL-ээр хэрэгжүүлсэн.
  - Dev dry-run: амралтын эрх өөрчлөгдөх 0 (16 ажилтан); баяр — байгууллага бүрт 24 тогтмол баяр нэмэгдэх, 5 нэр засагдах, ХН шалгах ирээдүйн билгийн тооллын 10 мөр — хэрэглэгчийн зөвшөөрлөөр dev-д хэрэгжсэн (48 баяр, 10 нэр; дахин тайлан 0/0).
  - **Production-д (4.9):** `docs/improvement/migrations/phase4-leave-schedule.sql` (backup-ын дараа, апп эхлэхээс өмнө) + өмнө нь `ALLOW_PROD_READONLY=1 npx tsx scripts/dry-run/leave-entitlement-4.4.ts`, `…/holidays-4.4.ts`, дараа нь `npx tsx scripts/backfill-permissions.ts` (schedule:manage:unit).
- ✅ 4.5 Даалгавар, хурал, хүсэлт, захидал (2026-11-18). Шийдвэр (хэрэглэгч баталсан): дахин нээсэн даалгавар → `in_progress`; `in_progress` авто = авагчийн анхны сунгалтын хүсэлт ба дахин нээх; үүргийг ч soft delete; `approved`-ийг кодоос хасах (багана 8-р үе шатанд); KPI-005 = анхны `evaluated_at`; `request:manage` зөвхөн org-admin. TASK-007 4.0-д засагдсан байсан.
  - 4.5a TASK-008: шилжилтийн хүснэгт `TASK_TRANSITIONS` (сервер + UI нэг эх сурвалж), returned цуцлах, `startTask` хассан, `reopenTask` (шалтгаан, одыг цэвэрлэнэ, audit + мэдэгдэл).
  - 4.5b MEET-001/007/008, MEET-003 (`summarizeScores`, Top-10 ≥3 үнэлгээ), MEET-004 soft delete (хурал + үүрэг, үнэлэгдсэн байвал хориг, delete FOR UPDATE ↔ evaluate/addTargets/addAssignment FOR SHARE), уншигчид `liveMeetingTarget` (KPI, departures, positions), Q-45 `approved` хасав, KPI-005 (re-edit `evaluated_at` хадгална, coalesce; метрик бүрт `basis` шошго).
  - 4.5c REQ-003 (render дотор бичихгүй, `markRequestRead`, «Хүлээн авлаа» `acceptRequest`), REQ-004 (`request:manage`, «Бүх хүсэлт» таб, `reassignRequest` audit + 3 мэдэгдэл, хавсралт татах эрх, хүлээн авагчийн тодорхой шалтгаан).
  - 4.5d LET-002 (20 000 / 500, нэгж/албан тушаалаас шийдвэрлэсний дараа ч), Q-34 хариу 20 000, LET-003 (`MarkLetterRead` клиентээс).
  - Давхар шалгалт (opus): ноцтой 0; засварласан — хавсралт татах `request:manage` (Дунд), addTargets FOR SHARE, positionUsages устгасан хурлыг тоолохгүй, авто in_progress-ийн timeline мөр, mark-read uuid шалгалт, e2e finally/assertion, хурлын жагсаалтад «үнэлэгдсэн N/нийт».
  - Schema (зөвшөөрөгдсөн): `meetings`/`meeting_assignments` `deleted_at`, `deleted_by` — dev-д SQL-ээр (`docs/improvement/migrations/phase4-meetings.sql`). Dev-д `request:manage` sync (org-admin ×2, super-admin).
  - Dry-run `scripts/dry-run/meeting-scores-4.5.ts` (dev): 2 тест хурал 0 → «—», `approved` мөр 0. Захидлын урт (Q-34): dev-д захидал байхгүй тул хэмжээгүй — production-д deploy-ийн өмнө `select max(length(body)) from letters / letter_replies` шалгах (>20 000 бол хэрэглэгчид мэдэгдэх; хуучин бичлэг хэвээр уншигдана, зөвхөн шинэ бичилт хязгаарлагдана).
  - E2E: шинэ — даалгавар дахин нээх, даатгагдсан мэргэжилтэн хурал нээх (өмнө /forbidden), устгах хориг, soft delete, «Хүлээн авлаа». `verify --e2e` ногоон (60/60).
  - **Production-д (4.9):** `ALLOW_PROD_READONLY=1 npx tsx scripts/dry-run/meeting-scores-4.5.ts` → `phase4-meetings.sql` (апп эхлэхээс өмнө) → `npx tsx scripts/backfill-permissions.ts` (request:manage).
- ✅ 4.6 Үнэлгээ, KPI, OKR, 360, цол (2026-11-18). Төлөвлөгөө ба 8 шийдвэр: PHASE4_PLAN «4.6 — батлагдсан».
  - dc4864e 4.6a EVAL-002 (reopenEvaluation, org evaluation:manage), EVAL-004 (≥90/<60, оноор), EVAL-005 (self хүлээх, active, isConsistentPeriod), EVAL-006 (reference_snapshot jsonb).
  - d05401f 4.6b KPI-001 (нийтэд ≤120%, Σжин≠100 анхааруулга), KPI-002 (гар утга сар/улирал/жил), KPI-004, KPI-007 (ажиллаагүй үед null).
  - 57b0af4 4.6c OKR-001 (advisory lock, нэг active, reopenOkrCycle), OKR-002, OKR-003, OKR-005, OKR тайлан `okr:read(:unit)` (D-28 шилжилт).
  - 4d20196 4.6d R360-002/003/004/006/007 (нэргүй бүлэг ≥3, менежер нэртэй, expired, ур чадвар түгжих, «Миний 360°»).
  - 94e716d 4.6e BADGE-001..004 (зөвхөн автомат цолд босго ≥1 — гар цолын seed 0 босготой гэдгийг dry-run илрүүлсэн; revokeBadge; after()).
  - 66e43cd давхар шалгалтын (opus) засвар: OKR тайлангийн навчийн тодорхойлолт (өөрийн KR-тай эцэг хасагддаг байсан), цолны алдаатай ажлыг 15 мин тутам, revokeBadge AuthError, tier дарааллыг түгжээтэй, snapshot default.
  - Schema: `performance_evaluations.reference_snapshot(_at)` — dev-д SQL-ээр (`migrations/phase4-evaluation.sql`). Dev-д okr:read sync (HR ×2, org-admin ×2, нэгжийн удирдлага ×2 → okr:read:unit).
  - Dry-run (dev, бүгд 0): `scripts/dry-run/kpi-4.6.ts`, `review360-4.6.ts`, `badges-4.6.ts`.
  - 7fb475b цуцлах (хэрэглэгч баталсан): дуусаагүй үнэлгээг org evaluation:manage шалтгаантай цуцална, тухайн хугацааг дахин эхлүүлж болно.
  - `verify --e2e` ногоон (60/60), давхар шалгалтын засвар + цуцлахыг хамарсан.
  - Дараагийнх: 4.7 тест, тоглоом, судалгаа.
  - **Production-д (4.9):** дээрх 3 dry-run (ALLOW_PROD_READONLY=1) → `phase4-evaluation.sql` → `backfill-permissions.ts` (okr:read — апп эхлэхээс ӨМНӨ, эс бөгөөс hr:read-тэй дүрүүд OKR тайлангаа алдана).
- ✅ 4.7 Тест, тоглоом, судалгаа (2026-11-18). Төлөвлөгөө ба 6 шийдвэр: PHASE4_PLAN «4.7 — батлагдсан».
  - 3a09d28 4.7d CW-001/WS-001 (raw SQL Date → ISO ::timestamptz), CW-002 (хаахад бүх in_progress, хоосон=0), CW-003 (оролдлоготой бол draft-гүй), CW-004 (нэгдсэн үүсгэгч жагсаалтад), crossword нээлттэй үед буруу үгийн хариулт нууна. Static guard baseline хоосон.
  - c22487c 4.7a QUIZ-005 (хариултын id хадгална, ашиглагдсан хариулт устгахгүй, илгээхэд points_possible + correct_answer_id snapshot, review snapshot-оос, regrade CLI `scripts/quiz-regrade.ts`), QUIZ-001 (expired-ийг mount дээр илгээнэ), QUIZ-013 (яг харьцаагаар тэнцэнэ, хувь доош, нэг устгалд ашиглалт шалгана, хариулт асуултынх эсэх), QUIZ-009 (дутуу найрлага → алдаа, нийтлэхэд мөр бүр, идэвхгүй болгоход анхааруулга).
  - 524d1ea 4.7b QUIZ-008 динамик заавал тестийн аудитори (`src/lib/quiz/compliance-audience.ts`): «Бүгд» динамик, шинэ тестэд түүхий сонголт, хуучин нь snapshot; хувь хүний хугацаа = max(due, ажилд орсон + N), N тест бүрт (анхдагч 14).
  - b52fc31 4.7c QUIZ-012 (`src/instrumentation.ts` + SSE дээр tick сэргээнэ, advisory lock), answer_confirmed оноогүй + явагдаж буй асуултын оноог leaderboard-оос хасна, дадлагын сан нээлттэй жинхэнэ тестийн ангилал+түвшнийг хасна.
  - abb28cc 4.7e SURV-001 (текст), SURV-002 (нэргүйд <5 бол нууна, текст холино), SURV-003 (lazy auto-close + audit).
  - d302109 давхар шалгалтын (opus) засвар: ноцтой 0; Дунд — ажилд орсон өдөр шилжүүлэлтээр шинэчлэгддэг байсан (тасралтгүй үеийн эхлэл болгосон), найрлага дутуу заавал тестээр системийг түгжихгүй (gate хасна), gate-ийн SQL урьдчилсан шүүлт; Бага — unpublish түгжээтэй, submitAnswer FOR SHARE, «Миний тэмцээн» оноог асуулт явагдаж байхад нууна, асуулт тус бүрийн нэргүй босго, regrade тойруулгын сануулга, migration total_letters_count.
  - Schema (зөвшөөрөгдсөн): `quiz_attempt_questions.points_possible/correct_answer_id`, `quizzes.audience_selection/compliance_grace_days` — dev-д SQL-ээр (`migrations/phase4-quiz.sql`).
  - Dry-run (dev, бүгд 0): `scripts/dry-run/quiz-games-4.7.ts`.
  - E2E шинэ: `flows/phase4-games.spec.ts` (CW-003, хаах CW-001/002, SURV-002/003).
  - Засагдаагүй, бүртгэв (Бага): тест нийтлэгдэхээс өмнө эхэлсэн дадлагын оролдлого үргэлжилнэ; админы тестийн дэлгэрэнгүйн targetCount snapshot (шинэ ажилтныг тоолохгүй); SURV-002 5→6 хариултын зөрүүгээр таах боломж (угийн шинж); QuizForm-ын шинэ талбар гар validation (хуучин хэв маяг).
  - **Production-д (4.9):** `ALLOW_PROD_READONLY=1 npx tsx scripts/dry-run/quiz-games-4.7.ts` → 3-р хэсэг: «Бүгд» заавал тест динамик болоход хугацаа нь өнгөрсөн шинэ ажилтнууд deploy-ийн даруйд түгжигдэнэ — тоог хэрэглэгчид мэдэгдэх → `phase4-quiz.sql` (апп эхлэхээс өмнө).
  - Дараагийнх: 4.8 харилцаа (зарлал, чат, feed, файл).
- ✅ 4.8 Харилцаа (зарлал, чат, feed, файл) (2026-11-19). Төлөвлөгөө ба 5 шийдвэр: PHASE4_PLAN «4.8 — батлагдсан». ANN-001 3-р үе шатанд засагдсан байсан.
  - 8acbe1f 4.8a: аудиторийн нэг эх сурвалж `src/lib/announcements/audience.ts` (харагдац, мэдэгдэл, уншсан), ANN-005 «Дэд нэгжүүдийг оруулах» (`announcement_targets.include_subunits`), ANN-004/009 (known-bug → жирийн тест), ANN-007 (аудиторийн уншилт л, клиентээс тэмдэглэнэ), D-29 `announcement:manage:unit` (`hr:read:unit`-тэй дүрүүдэд sync — dev: «Нэгжийн удирдлага» ×2 + super-admin, хэрэгжүүлсэн).
  - ab284e7 4.8b CHAT-005 (илгээхэд 5 000), CHAT-006 (@mention мэдэгдэл, `/chat?c=` харилцаа нээнэ).
  - d11dd1a 4.8c FEED-001 (медиа-only пост), FEED-003 (сүүлийн 50 + «Өмнөх сэтгэгдлүүд»), FEED-005 (албан тушаал бодитоор өөрчлөгдөхөд л дэвшил пост; eventDate UB + 8 хоногийн dedup — 4.0-аас хойшилсон).
  - b2bbd05 4.8d FILE-002 (`files:admin` бусдын/эзэнгүй зүйл, эзэмшил шилжүүлэх + audit + мэдэгдэл), FILE-003 (давхар нэр «(2)», хавтсаар түгжээ). b0d79cd RLS stage 1 guard (эрхийн хүснэгт withOrg дотор).
  - 1c09250 давхар шалгалтын (opus) засвар: **Ноцтой** — нэгжийн удирдлага хүрээнээс гадуурх зарлалыг нээхэд дэлгэрэнгүй хуудас унадаг байсан (e2e access matrix ч барьсан) → `canManageAnnouncement`; Дунд — эрхээ алдсан зохиогч аудиторийг «all» болгож тэлж болдог байсан, удирдах жагсаалтын «all» хүлээн авагчийг нэг удаа; Бага — form data зөвхөн нийтлэгчид, visibility cache, текстэд байхгүй mention-д мэдэгдэлгүй.
  - Засагдаагүй, бүртгэв (Бага): сэтгэгдлийн cursor ms нарийвчлал (нэг ms-д 2 сэтгэгдэл зааг дээр алгасагдаж болно); 8 хоногт хоёр жинхэнэ дэвшил бол хоёр дахь нь постгүй; гишүүнгүй нэгж рүү зарлал үүсгэж болно; нэгжийн удирдлага org admin-ий зохиосон, өөрийн нэгжид чиглэсэн зарлалыг засах/архивлах боломжтой (D-29-ийн утгаар зориуд).
  - Schema (зөвшөөрөгдсөн): `announcement_targets.include_subunits` — dev-д SQL-ээр (`migrations/phase4-communication.sql`).
  - Dry-run (dev) `scripts/dry-run/communication-4.8.ts`: FEED-005 давхар пост 14 (seed, устгахгүй), давхар нэртэй файл 0, эзэнгүй 0, уншсан тоо буурах 0, хамгийн урт зарлал 29 / чат 0.
  - E2E шинэ: `flows/phase4-communication.spec.ts`; access baseline: manager.a `/announcements/new|manage` ok (D-29).
  - **Production-д (4.9):** dry-run (ALLOW_PROD_READONLY=1) → `phase4-communication.sql` → `rbac-catalog-sync` dry-run → `backfill-permissions.ts` (announcement:manage:unit).
  - Дараагийнх: 4.9 хаалт (DEPLOYMENT, PR тайлбар).
- ✅ 4.9 Хаалт (2026-11-19):
  - `tools/finding-status.mjs` → `FINDING_STATUS.md`: 219 олдвор — засагдсан 179 (Ноцтой 34/34), хойшилсон 36 (Д→5, DEP→7, Ж→8; LEAVE-009 → LEAVE-004 дэд багц), эерэг 4, нээлттэй 0. Sweep нээлттэй үлдсэн 2-ыг илрүүлж зассан (f93314a): BRIEF-004 (тайлан аль ч томилгоогоор), LEAVE-010 (хуанли зөвхөн DB баяр).
  - `tools/flow-status.mjs`: audit/sections урсгалын хүснэгт — 124 мөр «Засагдсан», 5 «Хэсэгчлэн» (үлдсэн нь 5/8-р үе шат), ID-гүй Бага 7 мөр хэвээр.
  - `KNOWN_BUGS.md`: 0 тест (бүх known-bug жирийн тест болсон).
  - `DEPLOYMENT.md` «Сайжруулалтын 4-р үе шат» (backup → dry-run-ууд → 6 SQL → эрхийн sync → deploy → шалгах), `PR_phase-4.md`.
  - `verify --e2e` ногоон (69/69), BRIEF-004/LEAVE-010 засварыг opus давхар шалгасан (бүрэн, шинэ Ноцтой/Дунд 0).
  - Нээлттэй: branch push + GitHub CI (хэрэглэгчийн зөвшөөрлөөр).
  - Дараагийнх: PR хянаж master руу merge → 5-р үе шат (dark/light, UI) шинэ branch-аар; эсвэл LEAVE-004 дэд багц.

## 5-р үе шат — явц (branch `improve/phase-5-theme`, төлөвлөгөө `THEME_TOKENS.md`)
- ✅ 5.0 `THEME_TOKENS.md` (2026-11-19) — хэрэглэгч бүгдийг баталсан (D-31…D-33 = (а)).
- ✅ 5.1 d258284 `@custom-variant dark` (PLAT-006), status×4 / chart-1…8 / overlay token, `tests/unit/theme-contrast.test.ts`, `theme-guard.test.ts` (+`theme-baseline.json`, зөвхөн буурна).
- ✅ 5.3 13a534c brand: `src/lib/theme/brand.ts` хоёр горимд ≥4.5:1, `[data-brand]` → primary/ring; `get-brand-color.ts` устгасан. CLAUDE.md (D-32) шинэчилсэн.
- ✅ 5.4 92d4e05 график 27 файл: `hsl(var(--chart-N))` + `CHART_TOOLTIP_STYLE`, `useTheme`/`mounted` хассан (dark flash алга), дараалсан шатлал opacity-оор.
- ✅ 5.2/5.5–5.10 fda8a83 codemod (`tools/theme-codemod.mjs`) 146 файл/759 мөр, StatusBadge гараар, 40 modal `bg-overlay`. Шууд өнгө 2 203 → 61 (үлдсэн нь зураг дээрх текст/хэрэглэгчийн өнгө/preset). eslint suppression 115 мөр prune.
- ✅ 5.11 86b7d45 dark горимоос хэвлэхэд light token. Апп-д тусгай хэвлэх хуудас, имэйл байхгүй.
- ✅ 5.12 6af3ed3 CHAT-002 (upload 3-р үе шатанд засагдсан; sendMessage throw → текст сэргээнэ), 712e23a HR-008 (идэвхтэй урт чөлөөний богино шошго + tooltip).
- ✅ Visual: 9294125 + 712e23a snapshot шинэчилсэн (dark badge/icon жинхэнэ бараан болсон). `verify --e2e` — 67/69, унасан 2 нь HR-008-ын санаатай /hr snapshot → шинэчилж 5/5 ногоон.
  - Сургамж: `npm run build`-ийг dev env-гүй ажиллуулбал `NEXT_PUBLIC_APP_URL` алга болж client `:3000` (production) руу заана — үргэлж `node scripts/with-dev-env.mjs npx next build` эсвэл `npm run verify`.
- ✅ 5.13 `UI_REPORT.md` + бие даасан шалгалт (opus): Ноцтой 0, 7 мэдэгдлээс 6 баталгаажсан, 1 хэсэгчлэн (ангиллын/status өнгө давхцал, Дунд) → зассан + тест. `verify --e2e` ногоон (69/69). PR: `PR_phase-5.md`.
  - Засагдаагүй (Бага): `text-chart-6/7` жижиг текстэд light-д 3.0–3.6:1; TopPerformersTable мөнгөн rank-ийн бүдэг ring; D-31 (б) modal → Dialog 9-р үе шатанд.
  - Дараагийнх: PR хянаж merge → 6-р үе шат (хуудас нэгтгэх, навигаци) шинэ branch-аар.

## 6-р үе шат — явц (branch `improve/phase-6-navigation`, төлөвлөгөө `PHASE6_PLAN.md`)
- 5-р үе шат PR #2 master-т merge (a07b072, 2026-11-19). Production deploy-ийн заавар: `DEPLOYMENT.md` «Сайжруулалтын 5-р үе шат» (зөвхөн код).
- ✅ 6.0 `PHASE6_PLAN.md` (2026-11-19): багц 6.0–6.5, хойшлуулах/татгалзах санал, 6 асуулт (D-09, D-10 г.м.). Хэрэглэгч бүгдийг баталсан (2026-11-19; D-09, D-10 = A).
- ✅ 6.0 78264e3 nav-config нэг эх сурвалж, хамгийн урт prefix-ээр идэвхтэй цэс, URL breadcrumb (AutoBreadcrumbs), ?tab= (TabNav сервер / useUrlTab client), redirect бүртгэл + unit/e2e тест.
- ✅ 6.1 1a9deee PC-01+PC-04 (+SP-04), 3ab7681 PC-08, 62cf839 PC-13/14, 928aa0e PC-23, 92d1c5d PC-24/26. 10 redirect. verify --e2e: функц бүгд ногоон, visual зөвхөн tab-тай хуудсууд → snapshot шинэчилсэн.
  - Тэмдэглэл: хуучин /crossword/report-д forbidden байсан hr/manager/emp1 одоо /quiz/report (өөрийн статистик) руу очно — үгийн сүлжээний өгөгдөл crossword:manage-гүйд харагдахгүй хэвээр.
  - Ажиглалт (Шалгах): зарлалын картын урьдчилсан текстэд `<p>` HTML шошго харагдана.
  - Сургамж: `.next/types` хуучирвал устгасан хуудсыг заан tsc унана → `rm -rf .next/types .next/dev/types`.
- ✅ 6.2 ae0b877 PC-11 (/tasks), dbcb68e PC-15/16 (/leave, HR-д «Хүсэлтүүд» анхдагч; мэдэгдлийн link тодорхой tab руу), 497311e PC-17 (/work-schedule «ХҮНИЙ НӨӨЦ»-д; хуваарийн мэдэгдэл ажилтанд эрхгүй /work-schedule руу заадаг байсныг /my-schedule болгосон), 57203ac PC-18 (/hr; дашбоардын loading → tab Suspense skeleton; хүсэлтийн badge «Хүний нөөц»-д). 380601d access baseline: зөвхөн шинэ /tasks нэмэгдсэн (эрхийн бусад өөрчлөлт 0).
- ✅ 6.3 3075bab PC-22 «Байгууллагын бүтэц» (/units tab; нэгжийн төрлийн tab unit-types:list шаардана — SEC-003), 3ae8222 PC-05 (/settings дэд цэс; /vision → /settings/vision, /safety-briefings → /settings/safety, эрхийн ангилал хуучнаар baseline-д), 46ff9e5 PC-20 A (/users = нэвтрэх эрх, томилгоо → /hr/[id], «Профайлгүй / Нэгж сонгоогүй» шүүлтүүр).
- ✅ 6.4 cd0bfb5 /roles засварлагч (RBAC Г): каталогийн модуль/Монгол шошго, «Бүх байгууллага / Өөрийн нэгж» нэг сонголт, implies + :list түгжээтэй, Эмзэг/Платформ тэмдэг, таазын (AUTH-004) сануулга, «Хэнд?» (getPermissionHolders), дүр хуулах (duplicateRole, тааз шалгана), хэрэглэгчийн «Нийт эрх». Тест: `permission-groups.test.ts`, e2e `flows/phase6-roles.spec.ts`.
- Тоо: хуудас 125 → 101, redirect 28 (байнгийн), sidebar ≈59 → 39 цэг, бүлэг 14 → 11, breadcrumb: PageHeader-тэй бүх дэд хуудсанд автомат.
- ✅ 6.5 хаалт (2026-11-24): verify --e2e ногоон (71/71). Замдаа: seed-ийн emp1 даалгаврын хугацаа 2026-11-20 өнгөрч хугацаа хэтэрсэн modal ажилтны 7 урсгалыг хааж байсан → 2027-12-31 + seed байгаа мөрийн огноог сэргээдэг (d101c23); засварлагчид гараар сонгосон ч шаардлагатай эрх түгжээтэй болсон (da43472).
  - Давхар шалгалт (opus, бие даасан): 7 мэдэгдэл бүгд баталгаажсан, Ноцтой 0. Засварласан: duplicateRole нэр varchar(100) хэтрэх (Дунд), roleId uuid шалгалт (Дунд), roles:update-гүй хүн хуулсны дараа /forbidden, breadcrumb redirect хоп, OverdueModal/unit-types/тайлбарын цэвэрлэгээ (Бага).
  - Нээлттэй шийдвэр: **D-34** — тааз `x` эзэмшигчид `x:unit` олгохыг зөвшөөрөх үү (одоо org-admin нэгжийн хүрээтэй дүр үүсгэж чадахгүй).
  - PR тайлбар: `PR_phase-6.md`. PR #3 master-т merge (6893b4d, 2026-11-25).
- ✅ D-34 (2026-11-25, branch `fix/d34-unit-scope-ceiling`): тааз `x` эзэмшигчид каталогт байгаа `x:unit`-ийг олгохыг зөвшөөрнө — `editorCanGrant` (catalog.ts) нэг эх сурвалж: setRolePermissions, assignRoleToUser, duplicateRole, `/roles` UI. Тест: catalog.test.ts (D-34 ×2), e2e phase6-roles (org-admin хүрээг «Өөрийн нэгж» болгож хадгална). Эрхийн өгөгдөл өөрчлөгдөхгүй. verify --e2e ногоон (71/71). Давхар шалгалт (opus): 4/4 баталгаажсан, Ноцтой/Дунд 0; санал — шинэ `:unit` түлхүүр үндсэн түлхүүрийн дэд олонлог байх ёстой → тайлбар + тест нэмсэн.
  - Дараагийнх: PR → merge → 7-р үе шат (хувилбар шинэчлэх).

## 7-р үе шат — явц (branch `improve/phase-7-deps`, төлөвлөгөө `PHASE7_PLAN.md`)
- D-34 PR #4 master-т merge (ff7266f, 2026-11-25).
- ✅ 7.0 caba9d4 `PHASE7_PLAN.md` + D-35…D-37 — хэрэглэгч бүгдийг зөвлөмжөөр баталсан (2026-11-25).
- ✅ 7.1 3a4412a minor/patch: next 16.4.6, react 19.3.1, better-auth 1.7.28, @tiptap/* 3.35.0 (pin + overrides хэвээр — tiptap peer нь core/pm-ийн яг хувилбар шаарддаг), zod 4.6.7, drizzle-orm 0.45.4, radix/lucide/rhf/recharts/tailwind/vitest 4.1.12 г.м. `npm audit` 55 (high 10) → 7 (high 1). verify --e2e ногоон (71/71, visual өөрчлөлтгүй).
- ✅ D-37 82c96ed Node 22: CI 22, `@types/node ^22`, `engines ^22.22.2 || >=24.15.0` (production v22.23.5).
- ✅ 7.2 bb27063 DEP-004: `xlsx` → `src/lib/excel/read-sheet.ts` (exceljs), 3 импорт + файлын preview; `.xls` тодорхой мессежээр татгалзана (D-35-ын сул тал). Хуучин/шинэ гаралтыг харьцуулсан (ижил, хоосон мөр `[]`). E2E шинэ: `flows/phase7-excel-import.spec.ts`.
  - Давхар шалгалт (opus): **Ноцтой** — exceljs `<mergeCell>`/`<dataValidation>` range-ийг ачаалахдаа нүд бүрээр задалдаг (6 KB файл → OOM, нэг instance) → 8fd1563 `ignoreNodes` + мөр/баганын хязгаар (A1:Z50000 merge: 850 ms/375 MB → 19 ms/21 MB), merge-ийн slave нүд хоосон (Дунд), өргөн sheet 64 баганаар (Дунд, хуучнаас үлдсэн). Бага — Docker base image: DEPLOYMENT-д `build --pull`.
  - Засварын давхар шалгалт (opus): merge/slave баталгаажсан, гэхдээ **Ноцтой ×2** шинэ зам — `<cols max>` ба workbook `<definedNames>` range задрал (`ignoreNodes` хүрэхгүй), бүх sheet/zip entry бүтнээр задардаг (Дунд). → **D-38 (а)** хэрэглэгч баталсан: 3d02760 jszip (exceljs-ийн хамаарал, 3.10.2) шууд хамаарал, pre-pass — зөвхөн workbook/rels/sharedStrings/styles/эхний sheet (workbook дарааллаар) задлах явцад байт хязгаартай, бусдыг хаяна, definedNames/cols хасна; нүд/мөр 256, импорт 1 000 мөр, preview 5 000. Bomb тест 4 (pre-pass-гүй бол heap OOM — mutation-оор баталсан).
  - D-38-ын давхар шалгалт (opus): задралын замууд хаагдсан нь баталгаажсан; **Ноцтой** — pre-pass-ийн `[sS]*?` regex хаагдаагүй таг дээр O(n²) (7 KB zip → 18–35 с) → 7352198 indexOf-д суурилсан шугаман scan (regex зөвхөн ≤4 KB нэг таг дээр), Дунд — EOCD-оос entry ≤ 1 000, rich-text run ≤ 100 000; Бага — single-quote атрибут. Mutation: хуучин хувилбар шинэ тест дээр 235 с. Засагдаагүй (Бага): preview бүх алдаанд ерөнхий мессеж.
  - Дөрөв дэх давхар шалгалт: regex O(n²) хаагдсан нь баталгаажсан; **Ноцтой** — `stripElement` хасалтын хоёр талыг залгаж шинэ таг үүсгэдэг (`<defined<definedNames/>Names>` → OOM) → 03c176b зай үлдээж дахин шалгана; Дунд — EOCD тоог хуурч болдог (JSZip бүх header-ийг уншина) → `PK` тоолно; хамгийн муу тохиолдол ~0.5 GB → sharedStrings 6 MB + процесс дотор уншилтыг дараалалд оруулна. Mutation: өмнөх commit шинэ splice тест дээр OOM.
  - Тав дахь давхар шалгалт: splice, EOCD, queue (fuzz 400 давталт, 0 hang) баталгаажсан; Дунд — хязгаар дотор нэг upload ~1.1 GB (32 MB inline кирилл текст) → 744df10 sheet 8 MB, нүд/мөр 128, нийт 20 MB, уншилт 30 с timeout; ижил хэлбэр одоо +84 MB / 157 ms (өөрөө хэмжсэн, давхар шалгалтаар дахин шалгаагүй — зөвхөн параметр). Засагдаагүй (Бага): `</definedNames >` зайтай хаалт → unreadable (fail-closed, Excel/LibreOffice/Google ингэж бичдэггүй), preview-ийн ерөнхий алдааны мессеж, sheet нэрийн утга дотор `x:id=` → буруу sheet (аюулгүй).
  - Хөтчөөр шалгасан: файлын хадгалагчийн `.xlsx` preview (формулын үр дүн, rich text, merge) — console алдаагүй; түр хавтас/файлыг устгасан.
- ✅ 7.3 major (D-36 а): 3ba1ebf dotenv 18, a3d2aea isomorphic-dompurify 4 (overrides.dompurify хэвээр — jspdf ^3.3.1), 4d7d91c @hookform/resolvers 7, 25932db vitest 5. Хойшилсон → ROADMAP RM-11: postgres 4 (`infer:false`, timestamp UTC, транзакцийн дүрэм, drizzle дэмжлэг тодорхойгүй), eslint 10 (eslint-plugin-react/import дэмжээгүй), typescript 7.
- ✅ 7.4 хаалт: `npm audit` 55 → 6 moderate (drizzle-kit→esbuild dev-only ×4, exceljs→uuid `buf` ашиглагдаагүй ×2; `audit fix --force` нь бууруулна — хэрэглэхгүй). FINDING_STATUS: DEP-004 засагдсан (нээлттэй 0). DEPLOYMENT «Сайжруулалтын 7-р үе шат», `PR_phase-7.md`.
  - Ажиглалт (Шалгах, хувилбартай холбоогүй): `(guarded)/layout.tsx:46` compliance gate-ийн `getSessionOrgId()` redirect-ийг `catch` барьж «org lookup failed» лог бичдэг (e2e-д 3 удаа).
  - Дараагийнх: PR → merge → 8-р үе шат (гүйцэтгэл ба кодын цэгцлэл; RLS 2/3-р шат).

## 8-р үе шат — явц (branch `improve/phase-8-perf`, төлөвлөгөө `PHASE8_PLAN.md`)
- 7-р үе шат PR #5 master-т merge (d632ec8, 2026-11-25).
- ✅ 8.0 ffc74b4 `PHASE8_PLAN.md` + D-39…D-43 — хэрэглэгч бүгдийг зөвлөмжөөр баталсан (2026-11-25). PR-ийг 8a (8.0–8.3, 8.7) / 8b (RLS + uploads) болгоно.
- ✅ 8.0 хэмжилт: `tests/e2e/baseline/queries.spec.ts` (хуудас тутмын query + серверийн request, pg_stat_statements), `perf.spec` `PERF_OUT`. Үр дүн `phase8/perf-before.json`, `queries-after-8.2a.json`.
  - Олдвор: /dashboard нэг харагдахад 42 серверийн request — 36 нь sidebar-ын 18 холбоосын viewport prefetch; Better-Auth session request бүрт хэд хэдэн удаа. Хуудас тутамд ~90–100 query (dev-д тус бүр < 0.1 мс) — ихэнх нь request бүрийн auth шалгалт.
- ✅ 8.2 (418ffa6, 1719e61, 3306222, 2006ca3): session `cache()` (perf ажиллуулалтад session lookup 877 → 426), sidebar prefetch hover/focus дээр (/dashboard 42 → 10 request), NOTIF-001 COUNT, CHAT-008 DISTINCT ON, NOTIF-003 `notifyMany` (11 давталт), LET-004 DB pagination (+ limit/offset clamp), PERF-002 `/notifications` 50/хуудас + shared `Pager`. CODE-004 өмнө нь засагдсан. Audit log аль хэдийн сервер pagination-тай.
  - Хойшилсон (шийдвэр шаардлагагүй, хэмжээ): даалгаврын жагсаалтын сервер pagination — «Статистик» tab бүх мөрөөр тооцдог тул SQL aggregate refactor хэрэгтэй (8.7-ийн дараа эсвэл 8b).
- ✅ 8.1 5179422 (зөвшөөрсөн 2026-11-25): 39 index drizzle schema-д + `migrations/phase8-indexes.sql` (CONCURRENTLY, DESC NULLS LAST — drizzle-тэй тааруулсан; эс бол push дахин үүсгэдэг). Dev-д хэрэглэж EXPLAIN-ээр бүгд ашиглагдаж байгааг баталсан.
  - Олдвор: dev дээр `db:push` баталгаажуулалтгүй гүйцэтгэдэг; өмнөх зөрүү — 63 тэмдэгтээр тайрагдсан FK нэр (push бүрд дахин үүсгэнэ), `monthly_schedules_*_fkey` (гар SQL). → 8.7d.
- ✅ 8.3 a6ffce1 CODE-003: нарийн scanner (`tools/multi-write-scan.mjs`) 12 action (аудитын 174 эвристик байсан); жинхэнэ олон алхамт 2 (updateEmployee, setBadgeHidden) → транзакц; `tests/unit/multi-write.test.ts` шинээр нэмэгдэхийг хаана.
- ✅ 8.7 (9cb9317, 1a57db5, 20a6388, efb8e5d, 085d1d9): BRIEF-006 (UB өнөөдөр), SCHED-006 validation (year/month), SCHED-003 хөтчөөр шалгаж шийдэгдсэн (PNG 45 KB, алдаагүй), BADGE-005 (цэвэрлэсэн тайлбар/icon сэргэдэггүй, backfill `--org`/`--all-orgs`), HR-015/VAL-001 audit, WS-005 (draft stream, хасагдсан тоглогч), OPS-003 (JSON logger, `/api/health`, Docker healthcheck), OPS-007 `.env.example` (dev 5434!). WS-006 — тоглоомын мөн чанар (ROADMAP).
- ✅ 8.7d 957e9f1 + 28fa5b0 (зөвшөөрсөн 2026-11-25) D-41/DB-006/DB-003/SCHED-006/D-42/DB-005: 18 төлөвийн CHECK (нэр нь утгын hash-тай — push ижил нэртэй өөрчлөгдсөн CHECK-ийг хэрэгжүүлдэггүй), `uq_monthly_schedule_org_wide` partial unique (NULLS NOT DISTINCT-ийг drizzle introspect хийдэггүй), FK нэр 3, даалгаврын user FK → RESTRICT, CI «хоёр дахь push = No changes». `migrations/phase8-integrity.sql` (generated, дахин ажиллуулж болно; dev-д 2 удаа). DB-004 soft delete бодлого CLAUDE.md-д (b60e4ac).
- ✅ 8.7 үлдсэн: 8bf9142 SP-03/CODE-006 (`/tasks/[id]` 432 → 62), 7c83b57 CODE-005, 9a35ce9 + d8f9d6e CODE-007, PERF-003 (том chunk бүгд dynamic, bundle 7.2 MB), OPS-002 (CI 2-р үе шатнаас ажиллаж байгаа), PLAT-004 (418ffa6: session cache, prefetch; layout-ийн `check*` нь өдөрт нэг удаа lazy байсан), WS-005 (efb8e5d).
- ✅ 8a хаалт: давхар шалгалт (opus) 10-аас 9 баталгаажсан, Ноцтой 0; Дунд 2 (push CHECK өөрчлөлт, logger `cause`) + Бага → 28fa5b0. `verify --e2e` ногоон (72/72) засварын өмнө ба дараа. A/B хэмжилт (зэрэгцээ build): TTFB 360 → 165 мс, LCP 756 → 491 мс, request 70 → 42 (`BASELINE_METRICS.md`). PR тайлбар `PR_phase-8a.md`.
  - Хойшилсон: даалгаврын жагсаалтын сервер pagination (SQL aggregate refactor), OPS-006 (backup гадаад хуулбар — дэд бүтэц), WS-006 (ROADMAP), Бага: notifyMany нэг insert бүтэлгүйтвэл бүгд алдагдана, employee-extra upsert 0 мөр шинэчлэгдсэн ч audit.
  - Дараагийнх: PR (8a) → merge → 8b (RLS 2-р шат + `uploads`, D-39 (а)).

## 8b үе шат — явц (branch `improve/phase-8b-rls`, төлөвлөгөө `PHASE8B_PLAN.md`)
- 8a PR #6 master-т merge (60d75e9); PR #7 quiz карт (047b0e1).
- ✅ `PHASE8B_PLAN.md` + D-44 (б), D-45 (а), D-46 (а) — хэрэглэгч зөвлөмжөөр баталсан (2026-11-26). SQL (8b.2/8b.3) ба `uploads` schema (8b.4) тус бүр хэрэглэхийн өмнө зөвшөөрөл.
- 8a-аас хойшилсон (мартахгүй, PHASE8B_PLAN §4): даалгаврын сервер pagination (SQL aggregate), OPS-006 (шийдвэр), WS-006 → ROADMAP, WS-005 бүртгэлийн зөрүү (efb8e5d).
- ✅ 8b.0 344bf64: `src/db/rls-tables.ts` (нэг жагсаалт), DB түвшний RLS тест `tests/integration/rls-db.test.ts` (`npm run test:db`, CI-д seed-ийн дараа; 23 тест, буруу тохиолдлыг барьдгийг баталсан), static тестэд `PENDING_STAGE2`.
- ✅ 8b.1 ed758ca + cd258dc: ХН-ийн 16 хүснэгтийн бүх query org контекстэд (38 файл). Static тест raw SQL, SQL fragment helper, `db`-г аргумент болгох (`// rls-ok:`)-ыг барьдаг болсон. Олдвор: `departures` бичих үеийн NOT EXISTS шалгалт RLS-тэй үед дахин томилогдсон хүнийг идэвхгүй болгох байсан; `loadSnapshot/staleInfo(db, …)` static тестээс гадуур байсан. hr-dashboard 25 query → нэг транзакц. `verify --e2e` 72/72.
- ✅ 8b.2 (зөвшөөрсөн 2026-11-26): `migrations/phase8b-rls.sql` dev-д хэрэглэгдсэн (`scripts/rls-setup.ts` 1+2-р шатыг хэрэглэдэг — CI ч мөн), 16 хүснэгтэд `orgIsolation()` drizzle schema-д, push «No changes». `npm run test:db` 71/71, `verify --e2e` 72/72 RLS асаалттай. Dev push нь `pg_stat_statements` view-оос болж унадаг (3-р үе шатнаас) → `npm run db:push:dev` (view-уудыг шүүдэг config). **Production:** 8b image-ийн ДАРАА SQL.
- ✅ 8b.3 b67ff4a + (энэ commit) (зөвшөөрсөн 2026-11-26): D-45-ыг баганын түвшний эрхээр нарийвчилсан — `REVOKE ALL` нь хэрэглэгч/ажилтан үүсгэх, нууц үг шинэчлэх, session цуцлах атомик урсгалыг эвдэх байсан. Апп-ын role: `accounts` INSERT + UPDATE(password) + SELECT(id, user_id, …), `sessions` DELETE + SELECT(id, user_id, …); password/token/verifications уншихгүй. Better-Auth, SSE session шалгалт, одоогийн hash унших → `dbSystem`; system pool 10. `migrations/phase8b-auth-grants.sql` dev-д (rls-setup-аар CI ч мөн). `test:db` 85/85, `verify --e2e` 72/72 (grant-гүй ба grant-тай аль алинд).
- ✅ 8b.4 6fbd671 + (энэ commit) (schema зөвшөөрсөн 2026-11-26): `uploads` registry — бүх 9 хадгалах дуудлага бүртгэдэг, чат/feed/зарлалын cleanup зөвхөн uploader + хавсаргаагүй, өнчин цэвэрлэгээ (>24 ц, лавлагааг 27 баганаас хайж өөрөө тэмдэглэнэ), `scripts/backfill-uploads.ts` (dev dry-run: 7 файл бүгд устгагдсан тестийн org-ынх). **Олдвор:** `drizzle-kit push` policy-г USING/WITH CHECK-гүй (нээлттэй) үүсгэдэг, FORCE тавьдаггүй → `migrations/phase8b-uploads.sql` эх сурвалж (rls-setup ч хэрэглэнэ), DB тест `qual`-ийг шалгадаг. `test:db` 90/90; `verify --e2e` нэг ажиллалтад 2 flake (бүртгэл цуцлах, амралт — upload-той холбоогүй, дангаар 22/22, дахин бүтнээр 72/72).
  - **Deploy дараалал (8b):** `phase8b-uploads.sql` → 8b image → `phase8b-rls.sql` → `phase8b-auth-grants.sql` → backfill dry-run (ALLOW_PROD_READONLY) → тайлан харж `--apply`. Бүртгэлгүй файлыг админ-only болгох (D-46) — backfill-ийн дараа тусдаа.
- ✅ 8b.5 1291aaf + (энэ commit): давхар шалгалт (code-reviewer) — Ноцтой 0, Дунд 2 (амралт батлах түгжээн дотор нэмэлт транзакц; өнчин цэвэрлэгээ 24 ц → 7 хоног), Бага 4 (локал SQL fragment static шалгалт, employee-details 0 мөр, чат/feed мессежийн дараалал, ашиглагдаагүй withOrgOrSystemTx) — бүгд засагдсан. A/B хэмжилт: халсан давталтад TTFB 83 → 72 мс, ХН 92 → 75 мс (master owner role-оор), `BASELINE_METRICS.md`. FINDING_STATUS: WS-005 засагдсан (override хуучирсан байсан), WS-006 → ROADMAP RM-12, AUTH-007 хэсэгчлэн. ROADMAP RM-07 шинэчлэгдсэн. DEPLOYMENT «8b», `PR_phase-8b.md`.
  - Хүлээгдэж буй: OPS-006 шийдвэр; бүртгэлгүй файлыг админ-only болгох (prod backfill-ийн дараа); даалгаврын сервер pagination.
- ✅ 8b production (2026-11-27, хэрэглэгчтэй алхам алхмаар, `PRODUCTION_ROLLOUT_8b.md`): backup → uploads SQL → image `25e0a461` → RLS + auth grant → smoke → backfill (PR #10 Date засвар) — 11 файл бүртгэлтэй. Үлдсэн: A1 (image/cache prune 1–2 өдрийн дараа), A5 (DB-ийн 3 эвдэрсэн файлын линк), OPS-006.

## 9-р үе шат — явц (branch `improve/phase-9-ux`, төлөвлөгөө `PHASE9_PLAN.md`)
- ✅ `PHASE9_PLAN.md` + D-47 (а), D-48 (а), D-49 (б), D-50 (а) — хэрэглэгч зөвлөмжөөр баталсан (2026-11-27). PR-ийг 9a (CSP, a11y, локализаци) / 9b (modal, төлөв, form, responsive, санал) болгоно.
- ✅ 9.0 8aaa43c: axe суурь (77 хуудас) + статик скан (`PHASE9_PLAN.md` §6).
- ✅ 9.2 (энэ commit): хүртээмж — axe light 527 → 86 contrast зангилаа (dark 489 → 41), label 31 → 0*, select-name 25 → 0*, button-name 14 → 0, label-content-name-mismatch 76 → 0, editor/link/scroll → 0 (*CompositionBuilder-ийг засаад). Гол шалтгаан: `FormField` `<label htmlFor>` гаргадаг ч input-д `id` өгдөггүй байсан (бүх RHF форм); sidebar бүлгийн гарчиг `/50` (UI-001 нээлттэй байсан), мэдэгдлийн badge `bg-accent`, brand текст өөрийн tint дээр (`bg-primary/10 text-primary` 17 файл → `text-foreground`), тунгалаг muted текст `/50–/80` 32 файл, tab-ийн muted текст. UI-003 хонхны нэрэнд уншаагүйн тоо. Англи текст 3 → Монгол. Guard: `tests/e2e/guard/a11y.spec.ts` — 20 хуудас × 2 горим, нэр/шошгоны зөрчил 0, contrast зөвхөн буурна (`a11y-baseline.json`, нийт 33). `verify --e2e` 73/73.
  - Үлдсэн (Бага): `--destructive` token текстэд (352 газар) light-д ~3.9:1 — текст ба цагаан тексттэй товчны дэвсгэрт хоёуланд нь хэрэглэгддэг тул тусдаа token шийдвэр; `chart-6/7` жижиг текст.
- ✅ 9.1 (энэ commit, D-47 (а)): strict CSP — `src/proxy.ts` хүсэлт бүрт 128-bit nonce, `script-src 'self' 'nonce-…' 'strict-dynamic'` (unsafe-inline/unsafe-eval-гүй, style-src unsafe-inline хэвээр), Next хүсэлтийн CSP header-ээс nonce уншдаг, root layout `x-nonce` → next-themes; бүх хуудас динамик (static ○ 0). Анхдагч Report-Only, `CSP_MODE=enforce` бол мөрдөнө. `/api/csp-report` (нээлттэй, 16 KB, IP тутам 30/мин, зам/origin л — query хасна) → `csp.violation` JSON лог. Олдвор: Zod v4 `allowsEval` нь `Function("")` probe хийдэг (/leave дээр зөрчил) → `src/instrumentation-client.ts`-д клиент дээр `jitless`. Тест: unit (csp, csp-report), e2e `csp.spec.ts` (nonce давтагдахгүй, server HTML-ийн бүх script nonce-тэй, 16 хуудас × 2 горимд зөрчил 0, endpoint). Бүтэн guard e2e **CSP_MODE=enforce** горимд 77/77, Report-Only-д `verify --e2e` 77/77.
  - Production: 9a deploy → 1 долоо хоног `docker compose logs app | grep csp.violation` → 0 бол `.env.production`-д `CSP_MODE=enforce` (DEPLOYMENT «9»).

## 9b — явц (branch `improve/phase-9b-ux`, master `27bb048`-аас)
- ✅ 41298af: `PRODUCTION_ROLLOUT_9a.md` (9a production-ий runbook).
- ✅ 9.3 (энэ commit, D-48 (а)): modal → Radix Dialog. Шинэ shared `ModalFrame` (гарчиг/тайлбар, Escape, focus trap, focus буцах, `busy` үед хаагдахгүй, формд эхний талбарт focus). Гар modal 17 → 0: хурал 9 (`meetings/[id]/_components`), хүсэлт 3 (`RequestDetail`), чат 3 (шинэ чат, шинэ групп, групп мэдээлэл + залгамжлагч), аудитын дэлгэрэнгүй, захидлын хүлээн авагчид; зарлал устгах → `ConfirmDialog`. Modal биш (зориуд үлдсэн): live quiz тайз ×2, медиа viewer, чатын зургийн lightbox ×2, чатын самбарын click-away давхарга; тестийн «Хугацаа дууслаа» → `role="alertdialog"`. `ui/dialog` хаах товчны нэр «Close» → «Цонхыг хаах» («Хаах» нэртэй үйлдлийн товчтой давхцахгүй). Guard: `static-guards.test.ts` — allow-list-ээс гадуур гар `fixed inset-0` overlay нэмэгдвэл унана. `meetings.spec` selector `div.fixed.inset-0` → `getByRole("dialog")`. `verify --e2e` 77/77.
- ✅ 9.4 (энэ commit): хуудасны төлөв. Shared `StatusScreen`, `ErrorScreen` (Монгол текст, «Дахин оролдох» + «Нүүр хуудас», зөвхөн Next-ийн digest — `error.message` хэзээ ч гарахгүй), `PageSkeleton` (list/cards/detail, `role="status"`). Error boundary 4 түвшинд: `(guarded)/error.tsx` (shell хэвээр), `(app)/error.tsx`, `app/error.tsx`, `global-error.tsx`. Not-found: `app/not-found.tsx` («Хуудас олдсонгүй», Next-ийн англи 404-ийн оронд), `(guarded)/not-found.tsx` («Бичлэг олдсонгүй», shell хэвээр). `ui/dialog`/barrel экспорт. Loading: `dashboard/loading.tsx` л нэмэгдсэн — **олдвор:** `loading.tsx` хуудсыг Suspense-д ороодог тул (1) хуудас доторх `guard()`/`redirect("/forbidden")` stream дундуур ажиллана (QUIZ-010), (2) `notFound()` 404 биш 200 буцаана (access matrix барьсан). Бүлгийн/дэлгэрэнгүй хуудасны loading-ийг хассан, шийдвэр D-51. Guard: QUIZ-010 тест эцэг сегментийн loading-ийг ч шалгадаг; loading-ийн доор `notFound()` хориглоно; error.tsx бүр `ErrorScreen`. e2e `page-states.spec.ts` (2). `verify --e2e` 79/79.
  - EmptyState-ийн тууштай байдал / toast-гүй үйлдлийн скан → 9.5-ын формын скантай хамт.
- ✅ 9.5 (энэ commit, хөнгөн загвар — хэрэглэгч сонгосон 2026-12-02; RHF руу бүрэн шилжүүлэхгүй): `FieldShell` — `FormField`-ийн RHF-гүй хувилбар (label↔id, `aria-invalid`, `aria-describedby`, inline алдаа `role="alert"`); `FormField` одоо түүн дээр суурилна. RHF-гүй 22 формд 40 талбар `FieldShell` руу (codemod + гараар), үлдсэн label-гүй control-уудад `htmlFor`/`id` эсвэл `aria-label` (хайлтын талбар, амралтын давхцлын дүрэм, үнэлгээний оноо, тестийн лимит/тоо). Серверийн `fieldErrors`: судалгааны форм огт харуулдаггүй байсан → `questions.N.*` → асуултын доор. Санал хүсэлтгүй үйлдэл: «бүгдийг уншсан», хүсэлтийн тайлангийн шүүлтүүр, feed «цааш үзэх» алдаанд toast. Нэвтрэх/нууц үгийн хуудсууд аль хэдийн шаардлага хангасан. Хийгээгүй: client дээр shared Zod-оор урьдчилан шалгах (одоо зөвхөн survey/quiz өөрийн шалгалттай; бусад нь серверийн алдааг inline харуулна). `verify --e2e` 79/79.
- ✅ 9.6 (энэ commit, D-49 (б)): 9.0-ийн статик скан хуучирсан байсан — өдөр тутмын хуудсууд (даалгавар, амралт, мэдэгдэл, ажилтан, хүсэлт) ба бүх 5 `DataTable` аль хэдийн mobile карттай, картгүй гар хүснэгтүүд наалттай эхний баганатай. Бодит хэмжилт: шинэ guard `mobile-overflow.spec.ts` — 77 хуудсыг 390px-д нээж, хуудасны scroller (`<main>`, shell нь overflow-hidden) хэвтээ гүйлгэлтгүй эсэхийг шалгана; эхний ажиллалт 4 хуудас барьсан: `PageHeader`-ийн товч мөр шилждэггүй (бүх хуудас, /announcements/[id] +68px), даалгаврын tab мөр (+30px), хүсэлтийн tab (+6px), нэгжийн мод (+53px; үйлдлийн товч hover-оор л харагддаг байсан тул утсанд огт хүрэх боломжгүй байсан). Засвар: header `flex-wrap`, tab мөр `overflow-x-auto` + `whitespace-nowrap`, нэгжийн модонд утсан дээр үйлдэл үргэлж харагдана (desktop: hover/focus-within), код badge ба дээш/доош зөөх зөвхөн ≥sm. 390px snapshot 12 шинэчлэгдсэн (зориуд, desktop өөрчлөгдөөгүй). `verify --e2e` 80/80.
- ✅ 9.7 (энэ commit, D-50 (а)): хэрэглэгчийн санал. **U-12** — уншаагүй цэг өөрөө товч (`UnreadDot`, мөрийн товчны хажуу элемент): хулгана 600 мс (зөвхөн mouse pointer — гүйлгэхэд санамсаргүй уншихгүй), дарах/Enter → нээхгүйгээр уншсан; хонх ба /notifications хоёуланд, алдаа гарвал буцаана. **U-06** — `UnitCombobox`-д `block`/`id`/`emptyText`/Escape/aria-expanded; ХН-ийн «Томилгоо нэмэх» ба хэрэглэгчийн «Томилгоо» dialog-ийн нэгж + албан тушаал хайлттай (шатлал догол мөрөөр хадгалагдсан). **U-03** — эцэг биш бол шинэ хүүхдийн овгийг хамгийн бага хүүхдийн овгоор бөглөнө. **U-09** — албан тушаалын жагсаалтад төрөл + идэвхтэй хүний тоо (`count(distinct user_id)`, нэг хүн 2 нэгжид бол 1), бүлгийн толгойд нийт. **U-15** — давхацсан нүдэнд сүүлд олсон үгийн өнгө дүүргэлт, өмнөх үгийн өнгө гадна `ring` (`foundCellClass`, тоглох + үр дүнгийн тор, unit тест). Шинэ санал U-18/U-19 бүртгэж шийдвэрийг тэмдэглэсэн (9b PR-ийн дараа). `verify --e2e` 80/80.
- ✅ 9.9 (энэ commit): хаалт. axe 9b-ийн дараа (`audit/a11y-*-after9b.json`): contrast зангилаа 86/41 → 70/36, бусад дүрэм 0 (`BASELINE_METRICS.md`). Бие даасан code-reviewer: Ноцтой 0, Дунд 5, Бага 10 — Дунд бүгд + Бага 7 засагдсан (combobox-ийн Escape бүх dialog-ийг хааж өгөгдөл устгадаг байсан, «бүгдийг уншсан»-ы дараа мөр уншаагүй хэвээр, wordsearch updater доторх setter, guard тестүүд хоосон тэнцэх боломж, хүсэлт шилжүүлэх dropdown хумигдах, хонхны тоолуур, subquery-д org шүүлт, судалгааны сонголтын алдаа, `(app)/error` давхар scroll, групп үүсгэх үед хаагдах, таблет, ижил өнгөтэй ring). Үлдсэн Бага-г `PR_phase-9b.md`-д. `USER_SUGGESTIONS` U-03/06/09/12/15 → Хийгдсэн; DEPLOYMENT «9b»; `PR_phase-9b.md`. `verify --e2e` 80/80.

## 9b-ийн дараах — сарын хуваарь (branch `improve/schedule-shift-options`)
- ✅ U-18 / U-19 (энэ commit; шийдвэр 2026-12-02, schema зөвшөөрсөн 2026-12-02): шинэ `position_allowed_shift_types` (албан тушаал × цагийн төрөл; FK нэр тодорхой — урт нэр огтлогдож push давтагддаг байсан; `migrations/schedule-allowed-shifts.sql` drizzle-тэй ижил, давтан push «No changes»). Нүдэнд эхэнд: албан тушаалын default ∪ нэмэлт ∪ ажилтны override (тохиргоогүй бол бүгд); цагийн уртаар бүлэглэсэн, эхлэх–дуусах цагтай, «Бусад цаг…» нээгддэг хэсэг (одоогийн утга тэнд байвал нээлттэй). Popover portal + fixed байрлалд шилжсэн (хүснэгтийн scroll container хумидаг байсан). «Албан тушаалын тохиргоо»-нд «Нэмэлт цагууд» багана + `ModalFrame` цонх, `setPositionAllowedShifts` (Zod → `schedule:manage` → org шалгалт → транзакц → audit). U-19: ачаалахад 1-ний өдөр ажиллах нь эхэнд (эхлэх цагаар), дараа нь нэрээр. **Засвар (smoke 2026-12-02):** client дээр шууд (нүд сонгоход) эрэмбэлнэ — сарын эхний ажлын өдрөөр (1-ний, дараа нь 2-ны, …), ижил өдөр эхлэх цагаар, дараа нь нэрээр; ээлжгүй хүмүүс хамгийн доор (`sortByFirstWorkDay`). Unit `schedule-shift-options.test.ts`. Dev DB дээр түр өгөгдлөөр нүдээр шалгаж, цэвэрлэсэн.

## 10–11-р үе шат — хаалт (branch `improve/phase-10-11-closing`, 2026-12-02)
- ✅ 10: `ROADMAP.md` эцэслэсэн — 22 санал (RM-03→RM-10, RM-09→RM-04 нэгтгэсэн), бүгд үнэ цэнэ / хүндрэл / хэмжээ / хамааралтай, 3 ээлжээр эрэмбэлсэн; 9b-ийн үлдэгдэл (D-51, client Zod, destructive token, UnitCombobox гар, position_id index), OPS-006, даалгаврын pagination, U-11(а)/U-17 нэмэгдсэн. `USER_SUGGESTIONS` хуучирсан 12 төлөв засагдсан (U-01, U-02, U-13, U-14 г.м. аль хэдийн засагдсан байсан).
- ✅ 11: `CHANGELOG.md` (шинэ), README (create-next-app загвар → TaskFlow: орчин, dev DB, шалгалт, бүтэц), `.env.example` (`CSP_MODE`, `ALLOW_PROD_WRITE`, `APP_DB_PASSWORD`). Эцсийн хэмжилт: axe (`audit/a11y-*-final.json`: contrast 71/36, бусад 0), бүх хуудасны screenshot (`screenshots/final/`, 78 × 4, 4xx/5xx 0; `SHOTS_OUT` env нэмсэн — baseline-ийг дардаггүй), perf (`screenshots/final/perf.json`), bundle 7.2 MB. `FINAL_REPORT.md`. FINDING_STATUS дахин үүсгэсэн (нээлттэй 0).
  - Олдвор: `npm audit`-д шинэ **critical** `cross-spawn` 7.0.6 (dev-only, eslint) — `npm update` lockfile-ийг (npm 11) 674 мөрөөр өөрчилж optional wasm багц хассан тул буцаасан → RM-22. `read-sheet` zip-bomb тест ачаалалтай машин дээр 5 с-ийн анхдагч хугацаанаас хэтэрч flaky болсон (fixture үүсгэх ~5 с) → тусгай 30 с (уншигчийн 2 с-ийн хязгаар хэвээр). Perf: `/dashboard`-ийн 1.1 с нь нэвтэрсний дараах анхны хүсэлт (давтан 146–512 мс; `loading.tsx`-тэй/гүй ялгаагүй) — машин production-тэй зэрэг ажиллаж хэлбэлзэл их, тайланд тэмдэглэсэн.

## Ops — 2026-12-03 (branch `ops/a5-ops006`)
- ✅ OPS-006 (хэсэгчлэн — гадаад хавтасны замыг хэрэглэгч өгнө): **өдөр бүрийн автомат backup огт ажилладаггүй байсан** (DEPLOYMENT-д бичигдсэн task бүртгэгдээгүй; backup зөвхөн deploy бүрт гараар) → `TaskFlow-Backup` 02:00 бүртгэж Task Scheduler-ээс туршсан (result 0). `backup-db.ps1` — гадаад хуулбар (robocopy, хэмжээ тулгах, 28 хоног, амжилтгүй бол exit 2; амжилттай / зам олдохгүй хоёр замыг туршсан). Шинэ `scripts/restore-test.ps1` — түр container-т сэргээж мөрийн тоог production-тэй тулгана; анхны туршилт 26 с, 7 хүснэгт таарсан, архив уншигдсан.
- ✅ 8b A5 хаагдсан: `backfill-uploads.ts` dry-run одоо файлгүй DB линк бүрийг нэрлэнэ — 3 нь soft delete хийгдсэн 2 feed нийтлэлийн зураг (файл устгалтаар цэвэрлэгдсэн, media мөр үлдсэн); харагддаггүй тул өгөгдөл засахгүй.
- ℹ 9a A2: CSP — хадгалагдсан ~17 цагийн логт зөрчил 0; docker лог deploy бүрт эхэлдэг тул 12-08-нд дахин шалгана.
- Шийдвэр (хэрэглэгч 2026-12-03): Docker-ийн өгөгдөл C: дээр үлдэнэ.

## RM-07 — RLS 3-р шат (D-52 (а), хэрэглэгч баталсан 2026-12-03)
- ✅ Spike: `research/RLS_STAGE3_SPIKE.md` (branch `spike/rm-07-org-routing`).
- ✅ Step 0 (branch `improve/rm-07-step0-org-routing`): `db` анхдагчаар org-ийн pool руу (startup параметр `app.org_id`), super-admin → owner pool (өнөөгийн `withOrgOrSystem` → `dbSystem`-тэй ижил), session-гүй → org-гүй pool (өнөөгийнхтэй ижил). `asOrg(orgId, fn)` — хүсэлтийн гаднах код (timer) org-ийг тодорхой заана; query үүсэх үеийн scope-ийг барина. Resolver routed `db`-г ашиглахгүй (deadlock-оос сэргийлж owner pool-оор). `DB_ORG_ROUTING=0` — яаралтай унтраалга. Unit `org-routing.test.ts` (8). Шинэ RLS асаагаагүй. `verify --e2e` 80/80.
- ✅ Batch 1 (branch `improve/rm-07-batch1`): 16 хүснэгт RLS-д (unit_types, org_units, positions, tasks, task_extension_requests, meetings ×3, shift_types, position_shift_types, position_allowed_shift_types, employee_shift_settings, monthly_schedules, schedule_entries, announcements, public_holidays) — schema `orgIsolation()` (public_holidays-ийн хуучин объект хэлбэрийн тохиргоог массив болгосон), `migrations/rm07-batch1-rls.sql` (ENABLE + FORCE + буцаах блок), `rls-tables.ts` stage 3 `routed: true` (rls-access-ийн `withOrg` дүрэм тэдэнд хамаарахгүй), rls-setup, DB тест — routed холболт (startup параметр) org бүрийн мөрийг owner-тэй тулгана. NULL-org мөр dev/prod-д 0 (шалгасан). `db:push` «No changes», `test:db` 154/154, `verify --e2e` 80/80, логт RLS алдаа 0. Production: зөвхөн SQL (Step 0-ийн image дээр).
- ✅ Batch 1 CI засвар (PR #23): `db:seed:test` `public_holidays`-д RLS алдаа — seed-test `createDefaultHolidaysForOrg`-ийг client-гүй дуудаж, routed `db` хүсэлтийн гадна org-гүй pool руу очсон. `client` заавал болсон (seed → owner client, байгууллага үүсгэх → `withOrg` tx). Нэмж олдсон: `scripts/dry-run/kpi-4.6.ts` KPI метрикийг (tasks/хурал/хуваарь) routed `db`-ээр уншдаг — org бүрийг `asOrg`-оор. Guard `tests/unit/rls-outside-request.test.ts`: scripts/ + хүсэлтийн гаднах entry point-оос import-ыг дагаж, routed `db` + stage-3 хүснэгт + `asOrg`-гүй модулийг унагана; server талын timer бүр бүртгэлтэй байх ёстой.
- ✅ **Batch 1 production-д хэрэгжсэн 2026-12-09** (зөвхөн SQL, Step 0 image `2e08c39c` дээр): `PRODUCTION_ROLLOUT_rm07-batch1.md` — backup `taskflow_20261209_0742.dump`, parity зөрүү 0 (726 мөр, 2 байгууллага), org-гүй үед 0, smoke хэвийн, логт алдаа алга. Буцаах командыг нэг удаа санамсаргүй ажиллуулж, дахин хэрэгжүүлсэн (өгөгдөл хөндөгдөөгүй). Үлдсэн: 24 цагийн лог шалгалт (W6); дараагийнх — Batch 2.
- ✅ Batch 2 (branch `improve/rm-07-batch2`): 61 engagement хүснэгт RLS-д. Модулиуд: quiz ×8, live ×4, crossword ×7, wordsearch ×7, survey ×6, okr ×4, kpi ×2, performance_evaluations, review ×6, badges ×5, feed ×8 (`kudos_recipients` орно), файлын сан ×3. `org_values` нь Batch 3-т орно.
  - Хэрэгжүүлэлт: schema-д `orgIsolation()`; `migrations/rm07-batch2-rls.sql` болон тусдаа `rm07-batch2-rls-rollback.sql`; `rls-tables.ts`-д `stage3batch2`; rls-setup; `prod-status-check-rm07.sql`-д `batch` багана нэмж хоёр batch-ийг хамруулсан.
  - Хүсэлтийн гаднах код:
    - `live-quiz-tick`: бүх org-ийг хамарсан хайлт `dbSystem`-ээр, session бүрийг `asOrg(organizationId)` дотор боловсруулна.
    - `wordsearchEmitter.scheduleBroadcast(puzzleId, orgId, fn)` нь `fn`-г `asOrg`-оор ажиллуулна.
    - `checkBadgesDaily` (`after()`) бүхэлдээ `asOrg` дотор.
    - `instrumentation` нь `dbSystem` ашиглана.
    - Wordsearch stream-ийн `participantStillIn` (watch timer) `asOrg` дотор.
  - Guard `rls-outside-request`:
    - dynamic `import("@/db/schema…")`-г илрүүлнэ.
    - `after()` дууддаг файлууд (`AFTER_CALLERS`) болон тэдгээрийн job-ууд entry point болж бүртгэгдсэн.
    - Файлд `asOrg` байхад бүхэлд нь чөлөөлдөггүй болсон: `SCOPED_MODULES` дотор routed `db`-г ашиглаж болох функцуудыг нэрээр нь заана (mutation тестээр шалгасан).
    - `live-quiz-queries` ALLOWLIST-д орсон.
  - Шалгалт:
    - RLS асаалттай шинэ DB дээр `db:seed:test` амжилттай, `test:db` 398/398, status-check-ийн зөрүү 0, org-гүй үед 0 мөр.
    - `verify --e2e`: unit 820, e2e 80/80, логт RLS алдаа 0.
    - code-reviewer: Ноцтой 0, Дунд 4 (guard хэт өргөн чөлөөлдөг, хоосон сөрөг тест, `org_values`, stream timer) → засагдсан эсвэл тайлбарласан.
  - Production: **эхлээд image, дараа нь SQL** (`PRODUCTION_ROLLOUT_rm07-batch2.md`). Batch 1-ийн W6-ийн дараа хэрэгжүүлнэ.
- ✅ **Batch 2 production-д хэрэгжсэн 2026-12-09** (PR #27 `edd20ce`): `PRODUCTION_ROLLOUT_rm07-batch2.md`.
  - Дараалал: эхлээд image (`pre-rm07-2` = `2e08c39c`, build-ийн өмнө Docker cache 3.6 GB цэвэрлэсэн), дараа нь SQL.
  - Backup: `taskflow_20261209_1155.dump`.
  - Status-check: 77 хүснэгт `t/t/org_isolation`, зөрүү 0 (batch 1: 726, batch 2: 60 063), org-гүй үед 0 мөр.
  - Smoke хэвийн: live тэмцээн, wordsearch, тест, feed, цол, super-admin. Логт алдаа алга.
  - Batch 1 W6: хэрэглээнд ороогүй тул 24 цаг хүлээгээгүй (хэрэглэгчийн шийдвэр).
  - Дараагийнх: Batch 3.
- ✅ Batch 3a (branch `improve/rm-07-batch3a`): 20 хүснэгт RLS-д. Batch 3-ыг хоёр хуваасан: 3a эрсдэл багатай, 3b нь identity хэсэг (users, organizations, sessions, accounts, role_permissions).
  - `organization_id`-тай 14 хүснэгт (`orgIsolation()`): чат (conversations, message_attachments, message_reactions), албан бичгийн хүүхэд ×3, хүсэлт ×2, org_vision, safety_briefings, briefing_acknowledgments, org_values, leave_overlap_rules, leave_conflict_pairs.
  - `organization_id`-гүй 6 хүүхэд хүснэгт (`viaParent()` — эцэг мөр RLS-ээр харагдвал харагдана): conversation_members→conversations, announcement_targets/reads/reactions→announcements, task_actions→tasks, user_org_units→org_units (бичихэд хэрэглэгчийн org-ийг `USER_IN_ORG`-оор шалгана).
  - `rls-tables.ts`-д `kind: "via-parent"` + `parent`; `rls-db` тест эцгээр нь тооцож, policy-ийн холбоосыг шалгана; шинэ probe-ууд (A org-д эцэг+хүүхэд бичээд B руу шилжихэд алга болох, өөр org-ийн хэрэглэгч/даалгаврыг татгалзах) — mutation-оор баталсан.
  - `prod-status-check-rm07.sql`: `batch` текст (1, 2, 3a), хүүхэд хүснэгтийн org-ийг эцгээс тооцох `org_expr`, 1b — хэрэглэгч ба нэгжийн org зөрсөн `user_org_units` мөр.
  - Runtime код өөрчлөгдөөгүй → production-д зөвхөн SQL (`PRODUCTION_ROLLOUT_rm07-batch3a.md`).
- ✅ **Batch 3a production-д хэрэгжсэн 2026-12-09** (PR #29 `78f27fc`, зөвхөн SQL): `PRODUCTION_ROLLOUT_rm07-batch3a.md`.
  - Backup: `taskflow_20261209_2206.dump`.
  - Status-check: 97 хүснэгт `t/t/org_isolation`, зөрүү 0 (batch 3a: 174 мөр, 2 байгууллага), org-гүй үед 0, 1b = 0.
  - Smoke хэвийн (ажилтны нэгж, чат, dashboard, feed, амралтын дүрэм, зарлал). W6 (2 цагийн лог) үлдсэн.
  - Дараагийнх: Batch 3b (users, organizations, sessions, accounts, role_permissions).
  - Шалгалт: RLS асаалттай шинэ DB-д `db:seed:test` OK, `test:db` 487/487, parity 0 (3 batch); code-reviewer: Ноцтой 0, 🟡 4 → засагдсан.
  - 3b-ийн өмнө анхаарах: `users`-ийн policy зөвхөн `organization_id`-аар (user_org_units-ийг заавал policy рекурс болно).
- ✅ Batch 3b (branch `improve/rm-07-batch3b`): identity хүснэгтүүд RLS-д — `users` (зөвхөн `organization_id`), `organizations` (`id = app.org_id`), `sessions`/`accounts` (users-ээр, 8b column grant хэвээр), `role_permissions` (унших — role харагдвал, системийн role орно; бичих — зөвхөн өөрийн role). `permissions`, `verifications` RLS-гүй.
  - Код: Better-Auth-ийн hook-ууд (sign-in-ийн идэвхгүй шалгалт, lockout `registerSignInAttempt`, амжилтгүй/гарах audit, `session.create`) routed `db` → `dbSystem`. Нэвтрэх хүсэлтэд session байхгүй тул RLS-тэй `users` хоосон уншигдаж шалгалтууд fail-open болох байсан. `default-roles.ts`-ийн ашиглагдаагүй `db` import хасагдсан.
  - 3a-гийн 4 хүүхэд хүснэгтэд (`conversation_members`, `announcement_targets` (nullable), `announcement_reads/reactions`) хэрэглэгчийн org-ийн бичих шалгалт (`USER_IN_ORG`) — FK нь RLS-гүй шалгагддаг тул users-ийн RLS үүнийг өөрөө хаадаггүй.
  - `rls-tables.ts`: `stage3batch3b`, шинэ төрөл `own-org`, `via-role`. Guard: `src/lib/auth/server.ts` routed `db` import хийхгүй байх тест.
  - Status-check: batch `3b`, `shared` (системийн role-ийн эрх — бүх context-д харагдана), 1c (3a-гийн хүүхдийн хэрэглэгч ба эцгийн org зөрүү), `has_any_column_privilege` (8b column grant).
  - Шалгалт: RLS асаалттай шинэ DB — push ×2 «No changes», `db:seed:test` OK; `test:db` 514/514 (3b probe-ууд: өөр org-ийн users/org/accounts/session харагдахгүй, засагдахгүй, устгагдахгүй; хэрэглэгчийг өөр org руу шилжүүлэх, системийн role-ийн эрх өөрчлөх, өөр org-ийн хэрэглэгчийг чат/зарлалд нэмэхийг татгалзана — policy сулруулахад 4 тест улаан). `verify --e2e`: unit 822, e2e 81/81 (шинэ: амжилттай нэвтрэлт `last_login_at` + тоолуур), логт RLS алдаа 0.
  - code-reviewer: 🔴 0, 🟡 2 (role_permissions тестийн flaky сонголт, sessions/accounts-ийн cross-org бичих probe) → засагдсан; 🔵 comment-ууд (`getUserOrgId` null = unknown, `DB_ORG_ROUTING=0`) засагдсан. Үлдсэн 🔵: super-admin-ий SSE watch-д `isSuperAdmin` routed `db`-ээр (fail-closed edge), super-admin өөр org-д контент үүсгэвэл `innerJoin(users)` мөрийг нууна (одоо хүрэхгүй).
  - Production: **эхлээд image, дараа нь SQL** (`PRODUCTION_ROLLOUT_rm07-batch3b.md`).
  - Тэмдэглэл: dev DB (`taskflow_dev`) дээр `drizzle-kit push` `pg_stat_statements` extension-ий view-г устгах гэж унадаг (өмнөх хэмжилтийн үлдэгдэл) — шинэ DB дээр push хэвийн.
- ✅ **Batch 3b production-д хэрэгжсэн 2026-12-09** (PR #31 `8bef8c7`, image + SQL): `PRODUCTION_ROLLOUT_rm07-batch3b.md`.
  - Image: `pre-rm07-3b` = `059e0228`, backup `taskflow_20261209_2319.dump`; SQL-ийн өмнө `taskflow_20261209_2327.dump`.
  - Status-check: 102 хүснэгт RLS-тэй, зөрүү 0 (3b: 614), org-гүй үед 0 (`role_permissions` — системийн role-ийн 79 эрх). RLS-ийн дараах нэвтрэлт `last_login_at`-ийг шинэчилсэн. Smoke хэвийн. W6 (2 цаг) үлдсэн.
  - **RM-07 дууссан:** `organization_id`-тай бүх хүснэгт + хүүхэд хүснэгтүүд DB түвшинд тусгаарлагдсан. RLS-гүй: `permissions` (каталог), `verifications` (Better-Auth).

## RM-17 — Даалгаврын жагсаалтын сервер pagination (D-40)
- ✅ Branch `improve/rm-17-task-pagination`: `/tasks`-ийн 3 таб бүх мөрийг татахаа больж, сервер дээр 50 мөрөөр хуудаслана.
  - URL төлөв: `?tab=&view=&q=&priority=&overdue=1&page=&period=` (`src/lib/tasks/list-params.ts` — буруу утга default руу буцна, LIKE escape, page clamp).
  - Табын тоо `count(*) FILTER`-ээр SQL-д. «Өгсөн» таб батчаар хуудаслана (`GROUP BY batch_id` + `bool_or/bool_and` HAVING; review > closed > active хуучин дүрэм). Батчийн хугацаа = нээлттэй даалгаврын хамгийн эртийн хугацаа.
  - «Нэгжийн» таб: хамрах хүрээ хэвээр (TASK-005); wide харагдац нэгжээр эрэмбэлэгдэж, бүлгийн толгойд нэгжийн нийт тоо. Статистик таб SQL `GROUP BY` ажилтан (thisMonth = УБ цагаар).
  - UI: дотоод табууд Link (`TaskViewTabs`), шүүлтүүр `TaskListFilters` (300 ms debounce, `router.replace`), shared `Pager`-т `hrefFor`. Жагсаалтын компонентууд server component болсон (client JS багассан).
  - Индекс: `tasks_assigned_by_created_idx`, `tasks_org_status_due_idx`; `tasks_assigned_by_idx` хасагдсан — production SQL `migrations/rm17-task-indexes.sql` (CONCURRENTLY, image-ээс өмнө ч хойно ч болно).
  - Тест: `tests/unit/task-list-params.test.ts`, e2e `flows/tasks-pagination.spec.ts` (55 даалгавар: хуудас, хайлт, хэтэрсэн, зэрэг, `%`/`_` escape, page=999, батч, нэгж, статистикийн тоо DB-тэй тулгах).
  - code-reviewer: 🔴 0; 🟡 3 (debounce хуучин URL сэргээх, бичиж байх үед input дарагдах, батчийн хугацаанд хаагдсан даалгавар) → засагдсан; 🔵 unit tab-ийн query зэрэгцүүлсэн.
- ✅ **Production-д хэрэгжсэн 2026-12-10** (PR #33 `c9dd842`): backup `taskflow_20261210_0820.dump`, image tag `pre-rm17` = `7c73e6c2`; `rm17-task-indexes.sql` → 2 индекс + хуучныг устгасан; build + health ok, лог 0; smoke (3 таб, хайлт, хэтэрсэн, багц, статистик) OK.

## Ops — 9a A2 CSP enforce
- ✅ 2026-12-10: `csp.violation` 0 → production `CSP_MODE=enforce` (build-гүй, `up -d`); header мөрдөх горимд, smoke OK (`PRODUCTION_ROLLOUT_9a.md` A2).

## Wordsearch — RM-14, RM-13, RM-12
- ✅ Branch `improve/wordsearch-rm13-14-12`:
  - RM-14: live тэргүүлэгчдийн мөрөнд `finished` (submitted); «✓ Бүгд» / «Дуусгасан» шошго (`wordsearch/_components/LeaderboardStatus.tsx`) — тоглогч ба админ хоёуланд.
  - RM-13: `/wordsearch/manage/[id]` «Тоглолтын явц» — тоглогчдын одоо байгаа SSE-ийн `leaderboard`/`word_progress` эвентээр live хүснэгт (олсон/нийт, хугацаа, оноо, төлөв); мөр дэлгэхэд тоглогчийн олсон үгс (`getParticipantFoundWords`, `wordsearch:manage`, координатгүй); үг бүрийг хэдэн оролцогч олсон. Live тор хийгдээгүй (хүсвэл дараа).
  - RM-12: шийдвэр — үгийн жагсаалт харагдсан хэвээр. `findWord` хэрэглэгч тутам 30 оролдлого / 10 с (`src/lib/security/rate-limit.ts`, csp-report-оос гаргасан); хэтэрвэл мессеж.
  - Тест: `rate-limit.test.ts`, `tests/unit/wordsearch-rate-limit.test.ts` (limiter `findWord` дотор, DB-ээс өмнө), wordsearch-ийн анхны e2e `flows/wordsearch-live.spec.ts` (SQL-ээр тоглоом; админы явц, шошго, олсон үгс, үгийн тоо, тоглогчид хориотой).
  - code-reviewer: 🔴 1 (rate limit хөрш `getWordSearchPlayGrid`-д орсон) → засагдсан + байршлын тест; 🟡 3 (SSE payload шалгалт, хасагдсан тоглогчийн нээлттэй мөр, дахин оролдох товч) → засагдсан.
  - Production: зөвхөн image (схемгүй). ✅ **2026-12-10 хэрэгжсэн** — backup `taskflow_20261210_0934.dump`, rollback tag `pre-ws-rm13` = `3ec1ddca`, health ok, log error/RLS/CSP 0, smoke OK.

## Жижиг багц — RM-19, RM-20, RM-21
- ✅ Branch `improve/rm19-20-21`:
  - RM-19: `text-destructive` → `text-danger-emphasis` (~120 файл, 300 орчим газар; dark горимд ч уншигдахгүй байсныг засав). `--destructive` light 55%→44%, dark 45%→48% (цагаан шошго ≥4.5:1, дэвсгэр дээр ≥3:1). Тест: `theme-contrast` destructive хос, `theme-guard` `text-destructive` хориг. Шинэ token нэмээгүй — `danger-emphasis` яг энэ зорилготой аль хэдийн байсан.
  - RM-20: `UnitCombobox` → ARIA combobox (`role="combobox"` + `aria-activedescendant`, listbox/option), ↑↓/Home/End/Enter/Esc/Tab, бичихэд шүүнэ (typeahead), сонгосны дараа focus trigger руу буцна. e2e `flows/unit-combobox.spec.ts`.
  - RM-21: `user_org_units_position_idx` (schema + `migrations/rm21-position-index.sql`, CONCURRENTLY).
  - code-reviewer: 🔴 1 (shell-ээр бичихэд guard тестийн regex-ийн backslash алга болж юу ч шалгахгүй байсан) → засагдсан, probe-оор улаан болохыг баталсан; 🟡 3 (олдоогүй хайлт дээр Enter утгыг арилгадаг, hover-тай scroll давхцал, давхар тодрол) → засагдсан; 🔵 a11y (listbox доторх <p>, aria-controls), илүүдэл class, SQL INVALID тайлбар → засагдсан.
  - Production: image + индексийн SQL (дараалал хамаагүй). ✅ **2026-12-10 хэрэгжсэн** — backup `taskflow_20261210_1042.dump`, rollback tag `pre-rm19` = `3228c714`, `CREATE INDEX` (INVALID 0), health ok, log error/RLS/CSP 0, smoke OK.

## RM-04 — Огноотой орлогч + даалгавар шилжүүлэх (Q-36)
- ✅ Branch `improve/rm04-delegation`:
  - Шийдвэр (2026-12-10): орлогч даалгаврын **өгөгч** ба хүсэлтийн **хүлээн авагчийн** үйлдлийг орлоно; эрх (role) шилжихгүй; ажил эзэндээ үлдэж, мэдэгдэл эзэн + орлогч хоёуланд очно; томилгоо — ажилтан өөрөө эсвэл `hr:write`, амралт хүсэхдээ орлогч сонговол батлагдахад автоматаар.
  - Схем: `user_delegations` (RLS 3-р шат, `source` manual|leave, хүчингүй = `revoked_at`, устгахгүй), `task_actions.on_behalf_of`, `annual_leave_requests.substitute_user_id`; production SQL `migrations/rm04-delegations.sql` (image-ээс ӨМНӨ).
  - Дүрэм (`src/lib/delegation/rules.ts`): идэвхтэй = starts_on ≤ өнөөдөр(UB) ≤ ends_on, хүчингүй биш; гинжлэхгүй; ашиг сонирхлын зөрчил — орлогч өөрөө авагч/илгээгч бол шийдэхгүй; нэг хүнд нэг өдөр нэг орлогч (advisory lock); ≤ 180 хоног.
  - Даалгавар: хаах/буцаах/сунгалт шийдэх — өгөгч эсвэл орлогч (түүхэнд «X (Y-г орлон)», өгөгчид мэдэгдэл); `/tasks` «Орлож буй» таб; «Шилжүүлэх» (`reassignTask`: өгөгч/орлогч/`tasks:assign:org`, шалтгаантай, төлөв `new`, нэгж шинэ авагчийнх, хүлээгдэж буй сунгалт хаагдана).
  - Хүсэлт: хүлээн авах/гүйцэтгэх/татгалзах — хүлээн авагч эсвэл орлогч; «Надад ирсэн»-д «…-г орлон», хавсралт нээгдэнэ, хүлээн авагчид мэдэгдэл.
  - Тохиргоо: `/my-profile` болон `/hr/[id]` (hr:write) «Орлогч» хэсэг (`DelegationsSection`); амралтын маягтад орлогч; ХН цуцлах/богиносгох, баярын дахин тооцоо орлолтыг дагуулна.
  - Тест: `delegation/rules.test.ts`, `requests/rules.test.ts`, `rls-db.test.ts` (user_delegations), e2e `flows/delegation.spec.ts` (орлогч буцаах + «орлон», өөрийн даалгавар харагдахгүй, хүсэлт хүлээн авах, өөрөө томилох/хүчингүй болгох).
  - code-reviewer: 🔴 1 (орлогч сунгалтын хүсэлтийг харахгүй байсан) → засагдсан; 🟡 4 (хавсралт 403, шилжүүлэхэд төлөв/нэгж/сунгалт, амралтын орлолтын lifecycle + log, сунгалтын мэдэгдэл) → засагдсан; 🔵 давхцлын lock, 180 хоног, `requesterId` заавал, UI текст/aria → засагдсан. Нээлттэй: batch-д давхар авагч болох, орлогч өөрөө амралттай эсэхийг шалгахгүй (бодлого).
  - Production: SQL эхлээд, дараа нь image. ✅ **2026-12-10 хэрэгжсэн** (PR #40 `163a92b`) — backup `taskflow_20261210_1351.dump`, rollback tag `pre-rm04` = `2fe9a9c5`; `rm04-delegations.sql` → COMMIT, RLS `t|t`, шинэ багана 2/2; health ok, log error/RLS/CSP 0, smoke OK.

## ХН — хүүхдийн бүртгэлийн засварууд (2026-12-10)
- ✅ PR #39 `529c244`: зөвхөн `children:read:unit`-тэй дүр (`unit-hr`) «Хүний нөөц»-д `/forbidden` руу шилждэг байсан — хүүхдийн табын нэгжийн шүүлтүүр `hr:read` шаарддаг байв (`getHrOrgUnitsForFilter("children")`); `/hr/[id]` холбоос зөвхөн `hr:read(:unit)`-тэй үед. e2e `flows/unit-hr-children.spec.ts`. Production-д хэрэгжсэн (tag `pre-unit-hr`).
- ✅ PR #42 `93bfa63`: Excel экспорт — «Хүүхдийн нэр» зөвхөн нэр, дараа нь «Регистрийн дугаар»; ажлаас чөлөөлөгдсөн/идэвхгүй ажилтны хүүхэд «Бүгд нэгж»-д харагддаг байсныг Q-13 «нийт» дүрмээр (`headcountWhere("total")`) хассан (хуудас + экспорт; on_leave хэвээр). e2e `flows/children-export.spec.ts`. ✅ **Production-д 2026-12-10 хэрэгжсэн** (зөвхөн image, rollback tag `pre-children-export`), health ok, log 0, экспорт шалгагдсан.

## RM-15 — модулийн skeleton (2026-12-10)
- D-51-ийн (б) хувилбарын нарийвчилсан хэлбэр: модулийн **жагсаалтын хуудсыг** `X/(index)/page.tsx` route group руу нүүлгэж (URL хэвээр), тэнд `loading.tsx` (`PageSkeleton`, `tabs` горим нэмсэн) — ингэснээр `[id]`/`new`/`edit` хуудсууд loading-аас гадуур үлдэж `notFound()` → 404 хэвээр. Дэд хуудасгүй модуль (audit-logs, feed, kpi, leave, my-evaluations, notifications, work-schedule) — `loading.tsx` модулийн хавтсанд.
- Хязгаартай 7 модульд (audit-logs, organizations, roles, users, units, hr, work-schedule) loading-ийн хажууд `layout.tsx` — `guard(requireAnyPermission([...]))` = хуудасны харагдах табуудын нэгдэл; эрхгүй хэрэглэгч Suspense-ээс өмнө жинхэнэ 307 redirect авна. Үлдсэн 10 нь анхдагч таб нь бүх ажилтанд нээлттэй (`static-guards` OPEN жагсаалт, шалтгаантай).
- Хасагдсан: chat (клиент талын бүрэн дэлгэц), my-schedule (sync хуудас), dashboard/briefings/quiz-bank (өмнө нь байсан), settings.
- code-reviewer: 🔴 0; 🟡 1 (`(index)` хуудасны `../_components`-ийг notFound тест шалгахгүй болсон) → засагдсан; 🔵 OPEN тайлбарууд (/leave-ийн хүрээнээс гадуур `?unitId`, /evaluations) → засагдсан.
- Тест: `static-guards` route group-ийг URL-аас хасдаг болсон; e2e `flows/loading-redirect.spec.ts` (hr layout-ийг авахад улаан болдгийг probe-оор баталсан); access matrix-ийн STREAMING_ROUTES `(index)/loading.tsx`-ийг таньдаг.
- Илэрсэн (өмнөх) алдаа: client компонентод `Intl` `mn-MN` огноо/`RelativeTimeFormat` — Node «2026 оны 12-р сарын 10», «5 минутын өмнө» vs Mongolian ICU-гүй Chromium «2026 M12 10», «-5 min» → hydration #418 (notifications, leave, announcements). Loading boundary-тэй үед React тэр хэсгийг дахин зурж нээлттэй dialog-ийг хаадаг болсон (3 e2e унасан). Засвар: `formatDate` (AnnouncementCard, LeaveRequestsTable, MyLeaveRequestsTable), `timeAgo` гараар бичсэн Монгол текст, цагийн зөрүүнд `suppressHydrationWarning`; static тест — `"use client"` файлд Intl огноо/`toLocaleDateString` хориотой (lib модуль хамрагдахгүй).
- verify --e2e: unit 855 (+1 expected fail), e2e 96/96.
- Production: зөвхөн image. ✅ **2026-12-10 хэрэгжсэн** (PR #45 + #46, master `4c39516`) — rollback tag `pre-rm15`; health ok, log error/RLS/CSP 0, smoke OK (skeleton, эрхгүй → /forbidden, огноо `yyyy-MM-dd`, /leave dialog, /hr/[id]).

## AGENTS.md (2026-12-10)
- ✅ PR #46: Next 16.4-ийн `next dev` төслийн үндсэнд ерөнхий `AGENTS.md` үүсгэдэг байсан (RM-15-ийн debug dev серверээр илэрсэн) → `next.config.ts` `agentRules: false`; заавар зөвхөн `CLAUDE.md`. Production-д нөлөөгүй.

## RM-18 — client талын Zod шалгалт (2026-12-10, branch `improve/rm18-client-validation`)
- ✅ react-hook-form-гүй формууд илгээхээсээ өмнө серверийн action-ийн **ижил** Zod schema-аар шалгана (`checkFields`, `src/lib/validators/field-errors.ts`); алдаа талбарын доор (FieldShell `aria-invalid`), focus илгээсэн форм доторх эхний алдаатай талбар руу, input-гүй алдаа (хүлээн авагч, жагсаалт) toast-оор (`showClientErrors`, `components/shared/form/client-errors.ts`). Сервер шалгалтаа хэвээр хийнэ. `zodFieldErrors` client-safe файл руу шилжиж `server/actions/types.ts`-ээс re-export.
- 16 форм: хурал 8 (шинэ, засах, үүрэг нэмэх/засах, хүн нэмэх, даатгах, биелэлт, үнэлгээ), зарлал шинэ/засах, файлын сан хавтас үүсгэх/нэр солих, захидал, үйлчилгээний хүсэлт, нууц үг солих (schema `validators/change-password.ts` руу, `noValidate` + aria), орлогч томилох. Хөндөөгүй: тест/судалгаа (өөрийн `validate()`), захидлын хариу/файл хуулах/эзэмшигч шилжүүлэх (schema-гүй эсвэл аль хэдийн шалгадаг), login/change-password хуудас (9.5).
- Засвар: хурлын үнэлгээнд хоосон оноо 0% болж хадгалагддаг байсан (`z.coerce` "" → 0) → «Энэ талбарыг бөглөнө үү.»; хүсэлтийн хүлээн авагч хоосон бол «Хүлээн авагч сонгоно уу.» («Зөв ID оруулна уу.»-ийн оронд).
- Тест: `field-errors.test.ts`, `meetings.test.ts` (unit); e2e `client-validation.spec.ts` — хоосон илгээхэд алдаа inline + focus, тухайн формын Server Action хүсэлт 0 (зөв илгээхэд яг 1 — тоологчийн эерэг хяналт).
- Code review: 🔴 0; 🟡 3 засагдсан (focus бүх хуудсаас хайдаг байсан → илгээсэн форм дотор; биелэлтийн inline алдаа; хоосон оноо); 🔵 хэсэгчлэн. `verify --e2e`: unit 861 (+1 хүлээгдэж буй), e2e 98/98.
- Production: зөвхөн image. ✅ **2026-12-11 хэрэгжсэн** (PR #48, master `142b062`) — rollback tag `pre-rm18`; health ok, log error/RLS/CSP 0, smoke OK (хоосон форм → inline алдаа + focus, хүлээн авагч, хоосон оноо, нууц үгийн форм, хэвийн илгээлт).
- PR #48-ийн CI-д илэрсэн тогтворгүй e2e: (1) `void writeAuditLog`-ийг шууд уншдаг 2 тест → `expect.poll`; (2) RM-15-ийн loading boundary-тэй хуудсанд React 19 бэлэн хуудсыг `<div hidden id="S:…">`-д ~150–450ms (load-оос хойш) барьдаг → текст DOM-д 2 удаа, strict-mode зөрчил. Засвар: `tests/e2e/helpers.ts` `settleContext` — `asUser`/`login`-оор нээгдсэн бүх хуудасны `goto`/`reload` хуулбар арилтал хүлээнэ (≤5s, тест унагаахгүй). Guard e2e 98/98, 16.2 → 17.7 мин.

## RM-08 — wordsearch «Уралдаант» горим (2026-12-11, branch `improve/rm08-wordsearch-race`)
- Production: ✅ 2026-12-11 хэрэгжсэн (PR #50, master `4ec0ada`) — rollback tag `pre-rm08`; SQL эхэлж (багана 2/2, index 1, хуучин тоглоом бүгд `classic`), дараа image; health ok, log error/RLS/CSP 0, smoke OK.
- Шийдвэр (хэрэглэгч, 2026-12-11): оноо = авсан үгийн тоо (хурдны бонусгүй); тэнцвэл сүүлийн үгээ эрт авсан нь түрүүлнэ;
  авагдсан үг бусдын тор дээр саарал + авсан хүний нэр; бүх үг авагдмагц автоматаар дуусна; горимыг үүсгэхэд сонгоно (дараа солихгүй).
- DB: `wordsearch_puzzles.mode` (classic|race, CHECK) + `wordsearch_found_words.race_claim` ба partial unique
  `(placement_id) WHERE race_claim` — нэг үгийг зэрэг хоёр хүн олоход DB зөвхөн эхнийхийг бичнэ.
  Production: `docs/improvement/migrations/rm08-wordsearch-race.sql` → дараа нь image (SQL-ийн дараа db:push "No changes").
- `src/lib/wordsearch/close.ts`: admin «Хаах» ба уралдааны автомат хаалтын нийтлэг цөм; хаахдаа attempt-уудыг
  FOR UPDATE түгжинэ (зэрэг олсон үгийн +1 оноонд орно — classic-д ч байсан алдаа засагдав). `closed` SSE → тоглогч үр дүн рүү.
  Автомат хаалт findWord, submit, play хуудсаар дахин оролдогдоно (идемпотент).
- Уралдааны үед аваагүй үгийн байрлал үр дүнгийн хуудсанд ч нуугдана (хаагдах хүртэл).
- Тест: DB integration (зэрэг claim) 3, unit 4, e2e `wordsearch-race.spec.ts`. Бүтэн `verify --e2e`: unit 865 (+1 хүлээгдэж буй), e2e 99/99;
  review засварын дараа wordsearch e2e + unit дахин давсан. code-reviewer: 🔴 0, 🟡 2 → засагдсан.
- Тэмдэглэл: dev DB-д `pg_stat_statements` extension суусан тул `drizzle-kit push` түүний view-г устгах гэж унадаг —
  түр config-д `tablesFilter: ["!pg_stat_statements", "!pg_stat_statements_info"]` ашиглаж шалгав.

## RM-05 — тэтгэврийн хөнгөлөлттэй нас (2026-12-11, branch `improve/rm05-pension-concession`)
- Production: ✅ 2026-12-11 хэрэгжсэн (PR #52, master `14446b5`) — rollback tag `pre-rm05`; SQL эхэлж (багана 2/2, CHECK 1, бүх профайл `general`), дараа нь image; health ok, log error/RLS/CSP 0, smoke OK.
- Эх сурвалж: «Нийгмийн даатгалын сангаас олгох тэтгэврийн тухай» хууль (шинэчилсэн найруулга 2023-07-07, хүчин төгөлдөр 2024-01-01),
  5.1 + 5.1.1-ийн тайлбар (ndaatgal.mn дээрх legalinfo PDF-ээс уншсан). Төрсөн оноор нэмэгдэх нас зөвхөн 5.1.1-д; хөнгөлөлттэй нас тогтмол:
  5.1.2 эр 60/эм 55 (25 жил шимтгэл, шилжилт 2023 онд 21ж6с +3с/жил); 5.1.3 эм 50 (4+ хүүхэд); 5.1.4 эр 50/эм 45; 5.1.5, 5.1.6 эр 55/эм 50; 5.1.7 насгүй.
  2026-07-02-нд батлагдсан нэмэлт өөрчлөлт (суурь тэтгэвэр, хуримтлал өвлүүлэх) 5.1-ийн насыг өөрчилсөн мэдээлэл олдсонгүй —
  legalinfo.mn автомат хандалтыг хаадаг тул эх бичвэрийг хэрэглэгч баталгаажуулна.
- Шийдвэр (хэрэглэгч, 2026-12-11): үндэслэлийг ХН нийгмийн даатгалын баримтаар гараар сонгоно; 5.1.7-д эрх үүсэх огноог ХН оруулна;
  анхдагч = ерөнхий 5.1.1 (одоогийнх).
- DB: `employee_profiles.pension_basis` (CHECK, default `general`) + `pension_eligible_date`.
  Production: `docs/improvement/migrations/rm05-pension-basis.sql` → дараа нь image (SQL-ийн дараа db:push "No changes").
- `src/lib/hr/pension-basis.ts` (цэвэр модуль: жагсаалт, нас, шошго), `retirement.ts` `retirementResult/effectiveBasis`
  (хөнгөлөлт ерөнхий огнооноос хэзээ ч хожуу биш; 5.1.3 эрэгтэйд, огноогүй 5.1.7 → ерөнхий). Ажилтны форм + детальд үндэслэл,
  өөрчлөлт бүрт `employee.pension_basis_changed` audit. Дашбоардын SQL урьдчилсан шүүлт 50/45 руу бууж, 5.1.7-ийг бүгдийг авна; карт заалтын badge.
- Тест: unit (`pension-basis.test.ts`), e2e `pension-basis.spec.ts`. Бүтэн `verify --e2e`: e2e 101/101; review засварын дараа unit 870 + HR e2e дахин давсан.
  code-reviewer: 🔴 0, 🟡 3 (огноогүй 5.1.7 мөр хаягдах, буруу огноо PG алдаа, hint-д хатуу он) + 🔵 3 (badge үндэслэл, update дээр default general, badge a11y) → засагдсан.

## RM-10 — оролцогчдоос үг цуглуулах (Q-59 / U-10 / WS-003) (2026-12-11, branch `improve/rm10-wordsearch-collect`)
- Шийдвэр (хэрэглэгч, 2026-12-11): зөвшөөрсөн үг үгийн санд «Оролцогчдын үг» ангиллаар орно; торын хэмжээг зөвшөөрсөн үгийн тоо/уртаар
  санал болгож админ засна; үгийн сангаас нэмэлт үг сонголтоор (анхдагч 0). Q-59-ийн өмнөх дүрэм: тусдаа үе, хүн бүр 3–5 үг, админ модераци, зохиогч нууц.
- Урсгал: үүсгэхдээ «Оролцогчдоос цуглуулах» → `collecting` (тор хоосон, бүртгэлийн хугацаа авахгүй) → оролцогч /quiz-ээс 3–5 үг
  (үсэг, 3–15) илгээнэ/засна (шийдвэрлэгдсэнийг хасахгүй) → админ ижил үгийг нэг мөрөөр (×N, зохиогч зөвхөн админд) зөвшөөрөх/татгалзах →
  «Цуглуулга хааж тор үүсгэх» → `draft` → одоогийн нийтлэх/бүртгэл/тоглох урсгал.
- DB: `wordsearch_puzzles.word_source`, `collection_closes_at`, status CHECK-д `collecting`; шинэ `wordsearch_submissions` (RLS org).
  Production: `docs/improvement/migrations/rm10-wordsearch-collect.sql` → дараа нь image.
- Код: `src/lib/wordsearch/collect.ts` (дүрэм, торын санал, бүлэглэлт), `src/server/actions/wordsearch-collect.ts` (submit/review/close — puzzle мөрийг
  FOR UPDATE), `WordSubmitDialog`, `CollectionReviewClient`; SSE stream тоглогчоос `collecting`-ийг нууна.
- Тест: unit `collect.test.ts`, DB RLS (`rls-db.test.ts`), e2e `wordsearch-collect.spec.ts`.
  code-reviewer: 🔴 0; 🟡 3 (бусдын шийдвэрийг өвлөх нь зөвшөөрсөн үгийг задлах oracle, бүртгэлийн хугацаа цуглуулгын хооронд дуусах,
  SSE collecting) + 🔵 хэсэг (notify .catch, хаах мессеж, жагсаалтын харагдац/устгах) → засагдсан.
- Production: PR #54 (`7ebc95c`) 2026-12-11 хэрэгжсэн (хэрэглэгч баталсан; SQL → image, rollback tag `pre-rm10`).

## RM-10b — үг цуглуулалтын засвар (2026-12-11, branch `improve/rm10b-wordsearch-collect`)
- Хэрэглэгчийн туршилтаас 4 асуудал + 1 нэмэлт: (1) оролцож буй үүсгэгч үг илгээх боломжгүй; (2) 3–5 тогтмол, аль нь заавал нь
  харагдахгүй; (3) үг илгээсэн ч нийтэлсний дараа дахин «Нэгдэх» дарах шаардлагатай; (4) realtime байхгүй; (+) бөөнөөр шийдэх.
- Шийдэл: тоглоом бүр `collect_min_words`/`collect_max_words` (анхдагч 3/5, 1–10, CHECK) — эхний N талбар «Заавал», бусад «Нэмэлт»;
  үг илгээх эрх = хүрээ ЭСВЭЛ нэгдсэн (`canSubmitWords`), хянах хуудсанд «Миний үгс»; илгээхэд автомат нэгдэнэ; SSE дохио
  `collection_updated` / `status_changed` (агуулгагүй — client зөвхөн өөрт харагдах өгөгдлөө дахин уншина), collect тоглоомын нэгдсэн
  оролцогч `collecting`/`draft` үед stream-д холбогдоно (leaderboard/progress/claims илгээхгүй); /quiz-д «Тор бэлтгэж байна» карт;
  `reviewCollectedWords` (олон үг) + мөрийн checkbox, төлөвийн шүүлтүүр, «Бүгдийг зөвшөөрөх (N)» (ConfirmDialog).
- DB + production дараалал: `docs/improvement/migrations/rm10b-wordsearch-collect-limits.sql` (2 багана + CHECK + одоо үг илгээсэн
  хүмүүсийг нэгдсэнд бүртгэх backfill, idempotent) → дараа нь image.
- Production: PR #55 (`c1df08c`) 2026-12-11 хэрэгжсэн — SQL (2 багана + CHECK + backfill) → image; rollback tag `pre-rm10b`;
  health ok, log error/RLS/CSP 0, smoke OK (хэрэглэгч баталсан).
- Тест: unit `collect.test.ts` (хязгаар), `validators/wordsearch.test.ts`; e2e `wordsearch-collect.spec.ts` (заавал/нэмэлт, автомат
  нэгдэх, хоёр context-ийн хооронд live шинэчлэлт, үүсгэгчийн үг, бүгдийг зөвшөөрөх, тор → нийтлэх).
- code-reviewer: 🔴 0; 🟡 4 → засагдсан: (1) backfill зөвхөн `collecting`/`draft` collect тоглоомд; (2) карт бүр тусдаа EventSource
  нээдэг байсныг /quiz хуудсанд НЭГ multiplexed урсгал `/api/wordsearch/signals?ids=…` болгосон (≤50 id, зөвхөн нэгдсэн тоглоом,
  `{type,puzzleId}` л дамжина, session/нэгдэлт шалгана) — HTTP/1.1-ийн 6 холболтын хязгаараас сэргийлнэ; (3) «Бүгдийг зөвшөөрөх»
  серверт `approveAllPendingWords` (FOR UPDATE, хуучин хуудаснаас бусдын шийдвэрийг дарахгүй); (4) Zod массив 5000. 🔵: refine зөвхөн
  collect-д, тор үүсэхээс өмнө оролцогчдын нэр нуух, бөөн үйлдэл зөвхөн харагдаж буй сонголтод.
- Шалгалт: `verify --e2e` 102/103 (унасан `visual light-1440` = компьютер унтсан `ERR_NETWORK_IO_SUSPENDED`); review засварын дараа
  дахин build → wordsearch collect/live/race + visual 4 + signals 403 сөрөг тест давсан; tsc/lint/unit 51 цэвэр.

## «Миний тест» realtime (2026-12-11, branch `improve/quiz-board-realtime`)
- Асуудал: /quiz нээлттэй байхад шинэ тест/уралдаан/үгийн сүлжээ/үг олдог гарч ирдэггүй (дахин ачаалах шаардлагатай); мэдэгдлийн
  хонх 60 секундийн poll-оор л шинэчлэгддэг.
- (A) `notify`/`notifyMany`/`notifySystem` мөр бичсний ДАРАА хүлээн авагчдын нээлттэй таб руу агуулгагүй дохио
  `{ type: "notification", kind }` — апп даяар нэг л холболт болох `/api/chat/stream`-ээр (`chatEmitter.emitToUsers`), шинэ холболт
  нээхгүй. ChatProvider үүнийг DOM event болгон дамжуулна (`src/lib/notifications/live.ts`); хонх тоогоо (нээлттэй бол жагсаалтаа)
  шууд шинэчилнэ; /quiz самбар `quiz|quiz_live|crossword|wordsearch` төрөлд `router.refresh()`.
- (B) таб ≥10 секунд нуугдаад буцахад /quiz дахин уншина — мэдэгдэлгүй өөрчлөлтийг хамарна (хаах, дахин нээх, шууд уралдаан эхлэх,
  «бүгд» хүрээний тест шинэ ажилтанд).
- Ачаалал: нуугдсан таб дохиог зөвхөн тэмдэглээд харагдах үед ажиллуулна; /quiz refresh 300 мс + ≤1.5 с санамсаргүй сааталтай
  (байгууллага даяар нийтлэхэд RSC рендер нэг агшинд давхцахгүй). Single-instance (in-memory emitter) — chat-тай ижил хязгаар.
- Тест: unit `live.test.ts`; e2e `quiz-board-live.spec.ts` (админ нийтлэхэд ажилтны нээлттэй /quiz-д гарч ирнэ + хонхны тоо +1).
- code-reviewer: 🔴 0; 🟡 3 → засагдсан (нуугдсан таб/jitter, хонхны debounce, e2e хонхны тогтворгүй шалгалт); 🔵 хонхны нээлттэй
  жагсаалт шинэчлэх → хийсэн. Production: зөвхөн image.
- Production: PR #56 (`cfa8298`) 2026-12-11 хэрэгжсэн — зөвхөн image; rollback tag `pre-quiz-live`; health ok, log error/RLS/CSP 0,
  smoke OK (шууд гарч ирэх, таб руу буцах, чат хэвийн).

## RM-01a — Төлөвлөгөөний модуль (2026-12-11, branch `improve/rm01a-plans`)
- Шийдвэр (хэрэглэгч): 70%-ийн эх сурвалж = шинэ төлөвлөгөөний модуль (CLAUDE.md-ийн plans/plan_items/fulfillments загвар,
  өмнө нь кодод байгаагүй); 30% = хурлын үүргийн үнэлгээ; нэгдсэн оноо = санал (менежер ±10-аас их зөрвөл тайлбар), жин
  байгууллага бүр (анхдагч 70/30). Хоёр PR: **RM-01a** = энэ модуль, **RM-01b** = жингийн тохиргоо + нэгдсэн оноо + A–F.
- Схем: `plans` (хугацаа он/улирал/сар → start/end автомат, draft → active → closed, буцаахгүй, hard delete-гүй),
  `plan_items` (мод, суурь/хүрэх үр дүн, тоон зорилт + нэгж, жин 0–100, хариуцагч), `plan_item_collaborators`
  (UNIQUE, хариуцагчийг серверт хасна), `fulfillments` (draft/submitted/approved/rejected, хувь 0–200, нэг зорилтод нэг л
  нээлттэй тайлан — partial unique index). Бүгд `organization_id` + RLS (FORCE, `org_isolation`), DB тест.
- Эрх: `plan:manage` (байгууллага даяар, байгууллагын түвшний төлөвлөгөө; org-admin-д) ба `plan:manage:unit` (өөрийн
  нэгж + дэд нэгж, хүн оноох нь тэдгээр нэгжийн гишүүдээр хязгаарлагдана). Хариуцагч/хамтрагч зөвхөн өөрийн зорилтын
  биелэлтийг бичнэ; оролцоогүй хүн төлөвлөгөөг нээхгүй (/forbidden).
- Дүрэм: тоон зорилттой бол хувь = бодит ÷ зорилт × 100 (≤200), үгүй бол гараар; жинтэй төлөвлөгөөнд нэг түвшний жин = 100
  (Phase 3B); идэвхжүүлэхэд ≥1 зорилт, бүгд хариуцагчтай; батлагдсан ≥100% → зорилт «Дууссан».
- UI `/plans`: «Миний зорилтууд» (бүгдэд) / «Төлөвлөгөө» / «Хянах (N)» (менежерт); `/plans/[id]` мод, зорилт нэмэх/засах/дэд
  зорилт, идэвхжүүлэх/хаах баталгаажуулалттай; client Zod шалгалт (RM-18). Мэдэгдэл: идэвхжүүлэхэд оноогдсон бүх хүнд,
  илгээхэд төлөвлөгөө үүсгэгчид, шийдвэрт илгээгчид; audit бүх үйлдэлд.
- Production дараалал: (1) хуучин stale migration-ий хүснэгт байгаа эсэхийг унших шалгалт (SQL дотор DO-шалгалт бас бий) →
  (2) `docs/improvement/migrations/rm01a-plans.sql` → (3) `scripts/backfill-permissions.ts` (plan:manage → org-admin) → (4) image.
- Тест: unit `plans/rules.test.ts`; DB `rls-db.test.ts` (RLS + CHECK + нэг нээлттэй тайлан); e2e `plans.spec.ts` (үүсгэх →
  зорилтгүй идэвхжүүлэх татгалзал → идэвхжүүлэх + мэдэгдэл → 75% автомат → шалтгаантай буцаах → дахин илгээх → батлах =
  «Дууссан» → оролцоогүй хүн /forbidden); access baseline-д `/plans`.
- code-reviewer: 🔴 0; 🟡 5 → засагдсан: (1) өөрийн илгээсэн биелэлтийг өөрөө батлах/буцаахгүй (хянах жагсаалтаас ч хасна);
  (2) идэвхтэй төлөвлөгөөнд зорилтын тоон зорилт/нэгж/жин/байрлал түгжигдэнэ, хариуцагч заавал, жинтэй бол шинэ зорилт
  нэмэхгүй, шинээр оноогдсон хүнд мэдэгдэл; (3) илгээхэд мэдэгдэл тухайн нэгжийг хамарсан бүх `plan:manage(:unit)` эзэмшигчид
  (`planManagerIds`); (4) жагсаалтын дундаж = навч зорилтууд, батлагдаагүй = 0; (5) `plan:manage:unit` тест seed-ийн
  «Нэгжийн удирдлага»-д + e2e (байгууллагын түвшний төлөвлөгөө → /forbidden). 🔵: 23505 → ойлгомжтой мессеж, огноо бодит эсэх,
  `z.boolean`, Монгол мессеж, SQL-ийн `table_schema`. Үлдсэн 🔵 (RM-01b-д): статусыг transaction дотор дахин унших, users-in-org
  RLS extraCheck, ActionResult-д code.
- Шалгалт: `verify --e2e` (засварын өмнөх build) — typecheck/lint/unit 901/e2e 109 давсан; засварын дараа дахин build → plans
  e2e 6 + client-validation, DB 546, unit давсан.
- Production: ХН-д `plan:manage:unit`-ийг нэгжийн удирдлагын дүрд гараар нэмэх (seed зөвхөн тестэд).

## RM-01a засвар — хариуцагч сонгогч, нэгжийн хүрээ, realtime (2026-12-11, branch `improve/rm01a-plans-live`)
- Хэрэглэгчийн мэдэгдсэн асуудал (production smoke): хариуцагчийн `Select` олон хүнтэй үед скролл гүйхгүй, багтахгүй, хайлтгүй;
  жагсаалтад нэгжээс гадуурх хүмүүс гарна; бусдын өөрчлөлт шууд харагдахгүй.
- Хариуцагч сонгогч: shared `UnitCombobox` (хайлттай, гараар удирдах — RM-20) шинэ `inline` горимтой — dialog дотор жагсаалт
  урсгалдаа нээгдэж, dialog-оо дагаж скроллдоно (absolute dropdown dialog-ийн ирмэгт тасардаг байсан). Бусад хэрэглээ хэвээр.
- Хүрээ: нэгжийн төлөвлөгөөнд зөвхөн тухайн нэгж + дэд нэгжийн (үндсэн/давхар томилгоо) идэвхтэй ажилтан, байгууллагын
  төлөвлөгөөнд бүх идэвхтэй ажилтан (`filterAssignableUsers(ids, planUnitId)`); сервер ч мөн шалгана.
- Realtime: төлөвлөгөө/зорилт/биелэлтийн өөрчлөлт бүрийн дараа агуулгагүй дохио `live:plan` (`signalLive`, апп даяарх нэг SSE
  холболт) — хүлээн авагч = хүрээний менежерүүд + хариуцагч/хамтрагчид (хасагдсан/устгагдсан зорилтын хүмүүс ч); `/plans`,
  `/plans/[id]` өөрсдийгөө дахин уншина (нуугдсан табд буцахад). Мэдэгдлийн хонх `live:*` дохиог үл тооно.
- Тест: unit `live.test.ts`; e2e `plans-live.spec.ts` (хайлт + нэгжээс гадуурх хүн олдохгүй; хоёр хэрэглэгч — зорилт нэмэх,
  илгээх, батлах шууд харагдана), `plans.spec.ts`, `unit-combobox.spec.ts` давсан. Production: зөвхөн image.

### RM-01a + засвар — production-д хэрэгжсэн (2026-12-11)
- PR #58 (модуль) + #59 (хайлттай хариуцагч, нэгжийн хүрээ, realtime) — master `7c6d7c1`.
- Дараалал: backup → tag `pre-rm01a` → хуучин хүснэгт шалгах (0) → `rm01a-plans.sql` (RLS `t|t`) → rbac dry-run
  (2 шинэ эрх, org-admin +plan:manage ×2 байгууллага, super-admin +2, хасах 0) → `backfill-permissions.ts` → image.
- health ok, log error/RLS/CSP 0, smoke OK (хайлт, нэгжийн хүрээ, хоёр хэрэглэгчийн realtime).
- ХН гар ажил: нэгжийн удирдлагын дүрд `plan:manage:unit` нэмэх. Дараагийнх RM-01b (жин 70/30, нэгдсэн оноо, A–F).

## RM-01b — нэгдсэн оноо + A–F (2026-12-16, branch `improve/rm01b-composite-score`)
- Шинэ хүснэгт `evaluation_criteria` (жин, нийлбэр 100) + `grade_scale` (A–F), RLS; SQL `migrations/rm01b-evaluation-config.sql`
  (хуучин 0010-ийн enum хүснэгт байвал зогсоно). Хадгалахаас өмнө кодын анхдагч 70/30, A 90–100…F 0–59.
- Нэгдсэн оноо = төлөвлөгөөний биелэлт (зорилт бүр 100%-д тасална, батлагдаагүй = 0) + хурлын үүргийн дундаж; дутуу хэсгийн
  жин дахин хуваагдана. Эцэслэхэд санал + тохиргоо snapshot-д хадгалагдана; саналаас >10 зөрвөл тайлбар заавал (сервер ч).
- UI: `/settings/evaluation` (evaluation-config:read/update), үнэлгээний хуудсанд «Нэгдсэн оноо» карт, эцсийн оноо урьдчилан бөглөгдөнө.
- Тест: unit 910, DB 556, бүтэн verify --e2e (access baseline шинэчилсэн), e2e `evaluation-composite.spec.ts`. code-reviewer: 🔴 0; 🟡 жинтэй төлөвлөгөө, хугацаагаар хязгаарлах, Zod мессеж → засагдсан.
- Production дараалал: хуучин хүснэгт шалгах → SQL → image. Шинэ эрх байхгүй.
- Шийдвэр (хэрэглэгч, 2026-12-16): хугацаанд батлагдсан тайлангүй зорилт 0% хэвээр (гүйцэтгээгүйг шийтгэнэ);
  хурлын хэсэгт үнэлэгдээгүй үүрэг тооцогдохгүй — энэ тэгш бус байдлыг мэдсээр сонгосон.

### RM-01b — production-д хэрэгжсэн (2026-12-16)
- PR #61 (master `976c20c`): backup → tag `pre-rm01b` → хуучин хүснэгт шалгах (хоосон) → `rm01b-evaluation-config.sql`
  (RLS `t|t` ×2) → image; health ok, log error/RLS/CSP 0, smoke OK. RM-01 бүхэлдээ дууссан.

## Үг олдог — үг цуглуулах үеийн оролцогчид (backlog, 2026-12-16, branch `improve/wordsearch-collect-roster`)
- Хэрэглэгчийн санал: «Үг цуглуулж байна» үед үүсгэгч оролцогчдын жагсаалт, хэн үг илгээсэн/илгээгээгүйг харахгүй байсан.
- Удирдах хуудсанд «Оролцогчид (N/M илгээсэн)»: хамрах хүрээ (dynamic «бүгд» эсвэл targets) ∪ нэгдсэн ∪ илгээсэн хүмүүс;
  хүн бүрийн илгээсэн тоо, төлөв Бүрэн (≥ доод тоо) / Дутуу / Илгээгээгүй; шүүлтүүр + нэрээр хайх; үг илгээгдэхэд шууд шинэчлэгдэнэ.
- «Сануулах»: дутуу/илгээгээгүй хүмүүст дотоод мэдэгдэл (баталгаажуулах цонхтой), тоглоом бүрт 10 минутад нэг удаа —
  audit_logs-ийн `wordsearch.collect_reminded` мөр нь хязгаарын тэмдэг; шалгалт + бичилт нэг tx-д advisory lock-той
  (`claimCollectReminder`, RLS 1-р шат → withOrg) — 5 зэрэг товшилтоос 1 л амжина (dev дээр шалгасан). Идэвхгүй хүнд сануулахгүй,
  жагсаалтад «Идэвхгүй» badge; сануулгын дараа бусад админд live шинэчлэгдэж, хязгаарын үед товч идэвхгүй.
- Тест: unit `rosterStatus`; e2e `wordsearch-collect-roster.spec.ts` (жагсаалт, шүүлтүүр, хайлт, сануулга + хязгаар). verify --e2e: unit 911, e2e 117.
  code-reviewer: 🔴 1 (зэрэг товшилтоор хязгаар давах) + 🟡 2 → засагдсан. Production: зөвхөн image.
- Production (2026-12-16): master `a1adc49` — backup → tag `pre-ws-roster` → image; smoke OK (хэрэглэгч). DB өөрчлөлтгүй.

## Үг олдог — хүн бүрт сануулах + эрэмбэ (backlog, 2026-12-16, branch `improve/wordsearch-remind-each`)
- Хэрэглэгчийн санал (PR #62-ийн дараа): «Сануулах»-ыг хүн бүрт тус тусад нь илгээх боломж; илгээсэн хүмүүс жагсаалтын дээр.
- Эрэмбэ: Бүрэн → Дутуу → Илгээгээгүй, бүлэг дотроо нэрээр (`compareRoster`).
- Мөр бүрт хонхны товч (идэвхтэй, бүрэн биш, өөрөө биш хүнд) + «Бүгдэд сануулах (N)». Хязгаар НЭГ ХҮНД 10 минутад 1 —
  тусад нь ч, бүгдэд ч хамаарна; «Бүгдэд» саяхан сануулсан хүмүүсийг алгасна. Тоглоомын түвшний хязгаарыг хассан.
- Хадгалалт: сануулга бүр нэг audit мөр, `metadata.userIds` = хүлээн авагчид (schema өөрчлөлтгүй). `claimCollectReminder`
  lock → хүн бүрийн сүүлийн сануулга → шүүх → бичих нэг tx-д (withOrg). #62-ийн metadata-гүй мөрүүд тооцогдохгүй.
  dev DB: 3 ганц + 3 бүгдэд зэрэг → хүн бүрт яг 1.
- Мөр бүрт «Сүүлд сануулсан» цаг; хязгаарын төлөв (`coolingDown`) серверээс ачааллын үеийнх (дарахад сервер дахин шалгана).
- Тест: unit `compareRoster`/`remindEligible`; e2e roster (эрэмбэ, нэг хүнд → мөр идэвхгүй → «Бүгдэд» тэр хүнийг алгасна). Production: зөвхөн image.
- Production (2026-12-16): master `f78c7c5` — backup → tag `pre-ws-remind-each` → image; smoke OK (хэрэглэгч). DB өөрчлөлтгүй.

### Ops — A1 image/cache цэвэрлэгээ (2026-12-16)
- `taskflow-app`: 20 хуучин `pre-*` tag устгасан → `latest` + `pre-ws-remind-each` үлдсэн; `docker image prune -f`,
  `docker builder prune -f --filter until=24h` (5.9 GB); npm cache + 1 өдрөөс хуучин %TEMP%.
- C: сул зай 7.7 GB — `docker_data.vhdx` (68 GB) автоматаар жижгэрдэггүй. vhdx шахалт (Docker зогсоох = 3–5 мин тасалдал)
  хэрэглэгчийн шийдвэрээр хойшилсон; хүнд ажлын өмнө C:-ийн зайг шалгана.

## Засвар — цагийн хуваарийн «Зураг татах» (2026-12-16, branch `fix/schedule-png-oklab`)
- Хэрэглэгчийн мэдэгдэл: /work-schedule «Зураг татах» → «Зураг татахад алдаа гарлаа», зураг хадгалагддаггүй.
- Шалтгаан: html2canvas 1.4 зөвхөн rgb/hex уншина; Chrome хагас тунгалаг Tailwind v4 өнгийг (`bg-muted/40` г.м.) тооцоолсон
  утгад `oklab(… / a)` гэж буцаадаг → `Attempting to parse an unsupported color function "oklab"` (dev дээр давтаж баталсан).
- Засвар: `src/lib/utils/canvas-color.ts` — oklab/oklch/color() утгыг 1×1 canvas-аар rgba() болгоно (cache-тэй, шинэ dependency-гүй).
  Нэмэлтээр: overflow-x-auto доторх хүснэгтийг бүтэн өргөнөөр (1–31 + Нийт) авна, зургийн дэвсгэр хуудасны өнгө (dark/light).
- Шалгалт: dev дээр түр ээлжийн өгөгдөлтэй — засварын өмнө алдаа, дараа нь 2996×470 PNG (dark + light, өнгөт нүдтэй); өгөгдлийг устгасан.
  unit 915 (+2 `canvas-color`). Гэрчилгээ (`CertificateButton`) зөвхөн hex inline өнгө ашигладаг тул өртөхгүй (шинжилгээгээр). Production: зөвхөн image.
- Production (2026-12-16): master `4551b80` — backup → tag `pre-schedule-png` → image; smoke OK (хэрэглэгч). DB өөрчлөлтгүй.

## RM-23 — Байгууллагын модулийн тохиргоо (2026-12-16, branch `improve/rm23-module-entitlements`)
- Зорилго: супер админ байгууллага бүрт 22 модулийг асаах/унтраах. Унтраах = нууж хөлдөөх, өгөгдөл устахгүй; `organization_modules` мөр байхгүй = асаалттай (одоогийн байгууллагуудад өөрчлөлтгүй).
- Registry `src/lib/modules/registry.ts` (route, эрх, actionFiles, apiRoutes); төлөв `state.ts`/`state-system.ts` (хүснэгт байхгүй/алдаатай үед fail-open).
- 4 давхарга: (1) эрх — унтраалттай модулийн эрх `getAuthContext`/`getMyPermissions`-аас хасагдана; (2) route — `(guarded)/layout` + client `ModuleRouteGuard` → `/module-disabled`; (3) `requireModule` модулийн action бүрт + API route 404 + uploads + static test `module-guards.test.ts`; (4) хажуугийн нөлөө — layout job, live quiz товлосон эхлэл, compliance gate, цол `sourceModule`, нэгдсэн оноо жингийн дахин хуваарилалт.
- Core хуудас (dashboard, settings, my-profile) унтраалттай модулийг дуудахгүй, зөвхөн тэр хэсэг нь нуугдана. Vision action-ууд `org-values.ts` руу шилжсэн.
- UI: `/organizations/[id]/modules` (супер админ, `organizations:modules`), `/settings/modules` (org-admin харах).
- RLS: `organization_modules` — SQL `docs/improvement/migrations/rm23-organization-modules.sql`, `rls-tables.ts`, `rls-db.test.ts`.
- Production: эхлээд SQL → image → `scripts/backfill-permissions.ts` → smoke. Дэлгэрэнгүй `PRODUCTION_ROLLOUT_rm23.md` (мэдэгдэж буй хязгаарлалт тэнд).
- PR #67 merged 2026-12-17; production-д 2026-12-17 хэрэгжсэн (SQL → image `pre-rm23` → backfill → smoke OK).

## MP-01 — Ирц / цаг бүртгэл (2026-12-17, branch `improve/mp01-attendance`)
- Модуль `attendance` (23-р, RM-23 registry): вэб товч, эргэдэг QR kiosk (HMAC, 30 с), CSV/xlsx импорт (idempotent), засварын хүсэлт, сарын табель + Excel, тохиргоо; түүхий бүртгэлээс өдрийн төлөвийг уншихад тооцно (`src/lib/attendance/`).
- 5 шинэ хүснэгт + RLS (stage 3): `docs/improvement/migrations/mp01-attendance.sql` (organization_modules CHECK-д `attendance` нэмнэ). Эрх: attendance:manage / :unit / :kiosk (зөвхөн org-admin анхдагчаар).
- KPI `attendance` метрик: модуль асаалттай бол бодит ирсэн өдрийн тоо, унтраалттай бол хуваарьт өдрийн тоо (өмнөх шигээ). Тест `src/lib/kpi/attendance-metric.test.ts`.
- Шинэ dependency: `qrcode` (хэрэглэгч зөвшөөрсөн). Мэдэгдэж буй хязгаарлалт: гараагүй үед QR токен алдагдана; QR дамжуулалт ~60 с (2-р шат: GPS/IP).
- PR #69 merged; production-д 2026-12-22 хэрэгжсэн — `PRODUCTION_ROLLOUT_mp01.md`.

## Ирц, томилгоо, цагийн хуваарийн сайжруулалт (2026-12-22, branch `feat/attendance-schedule-improvements`)
- «Өнөөдрийн ирц» карт (Ирлээ/Явлаа) `/attendance` дээр ч харагдана.
- Томилгоо: хавсран / түр орлон томилгоог дуусгахад ижил нэгж дэх үндсэн нэгж устдаг алдааг зассан (`terminateEmployment`). Үндсэн томилгоогүй хүнд ийм томилгоо хадгалахад анхааруулж, түр орлонд «Хүний оронд түр»-ийг санал болгоно (хориглохгүй).
- Ажилтны «Цагийн хуваарь» таб: албан тушаалын цаг сонгогдсон харагдана; хэвээр үлдээвэл хувийн override хадгалахгүй тул албан тушаалын өөрчлөлтийг дагана.
- Хуваарийн тайлан (2 хэсэг): ажилтны нэрээр хайх, нийт дүн шүүлтээр тооцогдоно (`matchesPersonName`).
- Тест: `appointment-shift.spec.ts`, `name-match.test.ts`, `attendance.spec.ts`. DB өөрчлөлтгүй.
- PR #70 merged; production-д 2026-12-22 хэрэгжсэн (зөвхөн image, буцаах tag `pre-pr70`; smoke OK).

## Модулийн бэлэн багц (2026-12-22, branch `feat/module-presets`)
- «Байгууллага нэмэх» формд багц: Бүрэн (23, анхдагч) / Төрийн байгууллага (16) / Жижиг компани (8); үүсгэхээс өмнө модуль бүрийг өөрчилж болно. Дизайн: `MODULE_PRESETS_DESIGN.md`.
- `src/lib/modules/presets.ts` (тогтмол); `createOrganization` зөвхөн унтраасан модулийн мөрийг нэг transaction-д бичнэ, `requireModuleAdmin`, аудит metadata `disabledModules`.
- Тест: `presets.test.ts`, `modules.spec.ts`. DB өөрчлөлт, шинэ эрх байхгүй.
- PR #71 merged; production-д 2026-12-23 хэрэгжсэн (зөвхөн image, буцаах tag `pre-pr71`; smoke OK).

## MP-17 — Албан томилолт (2026-12-23, branch `improve/mp17-trips`)
- Модуль `trips` (24-р): хүсэлт (хамт явах хүмүүстэй) → батлах/татгалзах → цуцлах → тайлан, 5 хүртэл хавсралт. `/trips`, `/trips/new`, `/trips/[id]`.
- Ирц: батлагдсан/тайлагнасан томилолтын ажлын өдөр «Томилолттой» (табель «ТО»), KPI-д ирсэнд тооцно; модуль унтарсан ч хэвээр.
- 3 хүснэгт + RLS (stage 3): `migrations/mp17-trips.sql` (organization_modules болон uploads CHECK-д `trips` нэмнэ). Эрх: `trip:manage`, `trip:manage:unit` (анхдагчаар org-admin).
- Тест: `trip-day.test.ts`, `rules.test.ts`, `trips-db.test.ts`, `trips.spec.ts`. Шинэ dependency байхгүй.
- PR #72 merged; production-д 2026-12-24 (SQL → image, буцаах tag `pre-mp17` → эрх). Smoke OK. Дараагийн засвар (PR #73, production 2026-12-24, `pre-pr73`): батлах эрхтэй хүн өөрийн томилолтоо батална; тоо, мөнгөний оролт `NumberInput`-ээр бүлэглэгдэнэ (томилолт, KPI, OKR, төлөвлөгөө).

## MP-18 — Дүрэм, журмын сан (2026-12-24, branch `improve/mp18-policies`)
- Модуль `policies` (25-р): ноорог → нийтлэх → шинэ хувилбар → архивлах; хамрах хүрээ (бүгд / нэгж / албан тушаал); «Журмыг уншиж, ойлголоо» баталгаа. `/policies`, `/policies/new`, `/policies/[id]`, `/edit`, `/report`; «Хяналтын самбар»-т «Танилцах журам N».
- Нийтэлсэн хувилбар засагдахгүй; ирээдүйд мөрдөх хувилбар өдрөө болоход хүчинтэй болно. Тайлан нэгжийн хүрээгээр, Excel, сануулга (журамд 10 минутад нэг).
- 4 хүснэгт + RLS (stage 3): `migrations/mp18-policies.sql` (dev контейнерын түр санд 2 удаа туршсан, схем dev-тэй ижил). Эрх: `policy:manage`, `policy:report`, `policy:report:unit` (анхдагчаар org-admin).
- Тест: `ack-state.test.ts`, `audience.test.ts`, `policies-db.test.ts`, `policies.spec.ts`. Шинэ dependency байхгүй. Production: `PRODUCTION_ROLLOUT_mp18.md`.
- PR #74 merged; production-д 2026-12-24 (SQL → image, буцаах tag `pre-mp18` → эрх). Хэрэглэгч амжилттай гэж мэдэгдсэн.

## MP-19 — Иргэдийн өргөдөл, гомдол (2026-12-24, branch `improve/mp19-petitions`)
- Модуль `petitions` (26-р): бүртгэх (`ӨГ-2026-0001`) → хуваарилах → ажиллаж эхлэх → хариу → хаах; дахин нээх, хугацаа өөрчлөх (анхных нь үлдэнэ), хамаарахгүй. `/petitions`, `/new`, `/[id]`, `/[id]/edit`, `/report` (улирал/жил, Excel), `/settings`; «Хяналтын самбар»-т «Хариу өгөх өргөдөл N».
- Иргэний нэр, утас, хаяг, хавсралтыг зөвхөн `petition:manage`, бүртгэсэн бүртгэгч, хариуцагч харна. Нэгжийн удирдлага, жагсаалт, тайлан, Excel, мэдэгдэл, аудит лог-д гарахгүй.
- Дурдсан ажилтанд хуваарилахгүй (сервер + DB CHECK), өөрийнхөө тухай өргөдлийг хэн ч шийдвэрлэхгүй. Хугацааны анхдагч утга байхгүй: тохируулаагүй бол бүртгэгч гараар сонгоно (хуулийн хугацаа баталгаажаагүй).
- 5 хүснэгт + RLS (stage 3): `migrations/mp19-petitions.sql` (dev контейнерын түр санд 2 удаа туршсан, схем dev-тэй ижил). Эрх: `petition:register`, `petition:manage`, `petition:manage:unit` (анхдагчаар org-admin).
- Тест: `petitions.test.ts`, `petitions-db.test.ts`, `petitions.spec.ts`. Шинэ dependency байхгүй. Production: `PRODUCTION_ROLLOUT_mp19.md`.
- PR #75 merged; production-д 2026-12-24 (SQL → image, буцаах tag `pre-mp19` → эрх). Хэрэглэгч амжилттай гэж мэдэгдсэн.

## MP-22 А хэсэг — ХАБЭА: зөрчил, осол (2026-12-24, branch `improve/mp22-safety-a`)
- Модуль `safety` (27-р): мэдээлэх (`ХБ-2026-0001`, 5 хүртэл зураг, нэрээ нууцлах) → үнэлж, судлах хариуцагч томилох → залруулах арга хэмжээ (хийсэн → өөр хүн баталгаажуулна/буцаана) → дүгнэлт → хаах. `/safety`, `/new`, `/[id]`, `/report` (улирал/жил, Excel); «Хяналтын самбар»-т хийх арга хэмжээний мэдэгдэл.
- Нэр томьёо, ангилал, хугацаа хууль, Засгийн газрын 2015 оны 269 дүгээр тогтоол, MNS ISO 45001:2018-аас: `MP22_SAFETY_TERMS.md` (эх сурвалж, хязгаар). Осол, хурц хордлогыг «Үндэслэлгүй» болгохгүй; актын 48 цагийг тооцно. Албан акт, маягтыг орлохгүй.
- Нууцалсан мэдээлэгчийн нэр өөр хэнд ч (админд ч) харагдахгүй. Осолдогчийн бүртгэл зөвхөн `hse:manage`, судлах хариуцагчид. Зургийн EXIF/GPS илгээхийн өмнө арилна.
- 5 хүснэгт + RLS (stage 3): `migrations/mp22a-safety.sql` (dev контейнерын түр санд 2 удаа туршсан, схем dev-тэй ижил). Эрх: `hse:manage`, `hse:manage:unit` (анхдагчаар org-admin). Шинэ dependency байхгүй.
- Тест: `safety.test.ts`, `safety-db.test.ts`, `safety.spec.ts`. Production: `PRODUCTION_ROLLOUT_mp22a.md`. Б хэсэг (үзлэг) үлдсэн: эхлээд хэрэглэгчээс хяналтын хуудасны маягт авна.

## PWA 1-р үе — Утасны харагдац (2026-12-25, branch `improve/mobile-shell`, MP-22 А хэсгийн дээр)
- Утсанд (`md`-ээс доош): доод мөр (Нүүр, Даалгавар, ＋, Чат, Цэс), ＋ түргэн үйлдэл, хайлттай бүтэн дэлгэцийн Цэс, «Буцах». Загвар солих, гарах нь Цэсэнд. Модуль унтарсан бол оронд нь дараагийнх нь орно. Чөлөөтэй, тест өгөгч, заавал тесттэй үеийн хязгаарлалт хэвээр. Тест, тоглоомын явцад доод мөр нуугдана.
- Нүүр: «Ирлээ», «Танаас хүлээж буй» (8 эх сурвалж, `src/lib/inbox/load.ts`), «Түргэн үйлдэл». Компьютерын харагдац өөрчлөгдөөгүй (1440 px жишиг зураг хэвээр).
- `dvh`, safe area; toast доод мөрийг халхлахгүй; `/leave?tab=my&new=1` маягтыг шууд нээнэ.
- Тест: `mobile.test.ts`, `inbox-db.test.ts`, `mobile-shell.spec.ts`; 390 px-ийн 28 жишиг зураг шинэчлэгдсэн. Өгөгдлийн сан, эрх, dependency өөрчлөгдөөгүй: production-д зөвхөн image.

## MP-22 Б хэсэг — ХАБЭА-н үзлэг (2026-12-25, branch `improve/mp22-safety-b`)
- Хяналтын хуудас (байгууллага өөрөө бичнэ, хэсэг + мөр бүрд нэг асуулт) → үзлэг эхлүүлэх → утсаар бөглөх (хариулт бүр автоматаар хадгалагдана, сүлжээ тасарвал дахин илгээнэ) → дуусгах → «Үгүй» бүрээс арга хэмжээ. `/safety/inspections`, `/new`, `/[id]`, `/safety/checklists`, `/new`, `/[id]`; `/safety/report` болон Excel-д үзлэгийн хэсэг; «Танаас хүлээж буй»-д дуусгаагүй үзлэг.
- Үзлэг асуултын хуулбартай: хуудсыг засахад эхэлсэн, дууссан үзлэг өөрчлөгдөхгүй. Дууссан үзлэг засагдахгүй, устахгүй. Нэг үзлэгийн арга хэмжээнүүд нэг `ХБ-…` мэдээлэлд нэгдэнэ.
- Эрх `hse:inspect` (бүх нэгжид үзлэг хийнэ, зөвхөн өөрийнхийг харна; анхдагчаар org-admin); `hse:manage` хуудас засна; `hse:manage:unit` өөрийн нэгжид.
- 4 хүснэгт + RLS (stage 3): `migrations/mp22b-inspections.sql` (dev контейнерын түр санд 2 удаа туршсан, схем dev-тэй ижил). Шинэ dependency байхгүй.
- Тест: `inspection-rules.test.ts`, `safety-inspections-db.test.ts`, `safety-inspections.spec.ts`. Production: `PRODUCTION_ROLLOUT_mp22b.md` (А хэсгийн дараа).
- PR #76, #77, #78 merged; production-д 2026-12-25: А хэсэг + утасны харагдац нэг build (`pre-mp22a`), дараа нь Б хэсэг (SQL → image, `pre-mp22b` → эрх). Хэрэглэгч командууд амжилттай гэж мэдэгдсэн; жинхэнэ утсан дээрх шалгалтын тусдаа үр дүн ирээгүй.

## Хугацаа хэтэрсэн даалгаврын цонх + PWA 2-р үеийн эхний хэсэг (2026-12-25, branch `improve/pwa-install`)
- «Хугацаа хэтэрсэн даалгавар» цонх хуудас бүрт биш, хүн бүрт төхөөрөмж тутамд өдөрт нэг удаа (Улаанбаатарын цагаар). Browser-т хадгална: `src/lib/tasks-overdue-seen.ts`.
- PWA: manifest, дүрс, `sw.js` (зөвхөн `offline.html` хадгална), «Утсандаа суулгах» карт ба `/install` заавар. HTTPS болтол production-д идэвхгүй, харагдахгүй.
- Deploy-ийн дараа нээлттэй хуудсанд «Системийн шинэ хувилбар гарлаа → Шинэчлэх»: build бүрийн `NEXT_PUBLIC_BUILD_ID` (`next.config.ts`) ба `/api/version`. Одоогийн http дээр ч ажиллана.
- Тест: `tasks-overdue-seen.test.ts`, `pwa.test.ts`, `pwa.spec.ts`. Өгөгдлийн сан, эрх, dependency, env өөрчлөгдөөгүй: production-д зөвхөн image.
- PR #79 merged; production-д 2026-12-25 22:37 (зөвхөн image, буцаах хувилбар `pre-pr79`). Health ok, `manifest.webmanifest`, `sw.js`, `offline.html` 200, алдааны лог 0. Browser, утасны smoke test-ийн тусдаа үр дүн ирээгүй.

## Утасны мэдэгдэл (PWA 3-р үе, 2026-12-25, branch `improve/pwa-push`)
- `src/lib/push/` (rules.ts цэвэр, send.ts), `src/lib/pwa/push.ts` (browser тал), `public/sw.js`, `/notifications/settings`. `notify`, `notifyMany`, `notifySystem` мөр бичсэний дараа `sendPush` дуудна; чатад зөвхөн шууд зурвас ба дурдалт, нэг чатаас минутад нэг.
- Серверээс зөвхөн **гарчиг, дотоод холбоос, уншаагүй тоо** гарна. Бүртгэл нэвтрэлтийн session-д холбоотой (FK CASCADE): гарах, нууц үг солих, идэвхгүй болгоход устна. Зөвхөн танигдсан push серверийн хаяг (SSRF).
- Анхдагч: бүх төрөл асаалттай, 22:00–07:00 амрах цаг (нөхөж илгээхгүй). `VAPID_*` env байхгүй бол бүхэлдээ идэвхгүй, харагдахгүй.
- Шинэ dependency: `web-push` 3.6.7 (MPL-2.0; хэрэглэгч зөвшөөрсөн), dev `@types/web-push`. 4.0.0 нь төрлийн тодорхойлолтгүй, шинэ тул аваагүй.
- Тест: `rules.test.ts`, `push-db.test.ts`, `push.spec.ts`; Chrome-д FCM-ээр нэг удаа бодитоор илгээж шалгасан. Production: `PRODUCTION_ROLLOUT_pwa_push.md`.
- PR #80 merged; production-д 2026-12-26 (SQL → image, `pre-pwa-push`). VAPID түлхүүргүй тул идэвхгүй, HTTPS хүлээж байна.

## Апп доторх QR уншигч (PWA 4-р үе, 2026-12-26, branch `improve/pwa-qr`)
- ＋ → «Ирц уншуулах», ирцийн картын «QR уншуулах» (утсанд) → `/attendance/scan` → одоо байгаа `/attendance/qr` цагийг бүртгэнэ. Серверийн дүрэм өөрчлөгдөөгүй.
- Зураг утаснаас гарахгүй. Кодын хаягийг дагахгүй, зөвхөн `o`, `t` утгыг авч өөрийн хуудсаа нээнэ. Хуудаснаас гарах, апп далдлагдахад камер унтарна.
- Камер зөвхөн HTTPS (эсвэл localhost) дээр: одоогийн http production-д товчнууд харагдахгүй. `Permissions-Policy: camera=(self)`.
- Шинэ dependency: `jsqr` 1.4.0 (Apache-2.0, хамааралгүй; хэрэглэгч зөвшөөрсөн). iPhone-ийн browser QR-ыг өөрөө уншдаггүй тул хэрэгтэй.
- Тест: `scan.test.ts`, `qr-scan.spec.ts` (browser-ийн хуурамч камерт QR-ын бичлэг тоглуулна). Жинхэнэ утсан дээр шалгаагүй. Production: зөвхөн image.
