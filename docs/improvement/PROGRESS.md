# Ажлын явц

## Одоогийн байдал
- **Үе шат:** 0 — Орчин, аюулгүй байдал ба зураглал
- **Branch:** `improve/phase-0-baseline` (`master`-аас; repo-д `main` байхгүй — хэрэглэгч зөвшөөрсөн)
- **Commit:** `80f6c8f` (CLAUDE.md), `23f8004` (модулийн баримтууд), дараагийнх FEATURE_MAP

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
| 0.8 | Суурь хэмжилт | 🔄 tsc: 0 алдаа; vitest: 11 файл / 219 тест бүгд давсан; **eslint ажиллахгүй** (config crash: `FlatCompat` + `next/core-web-vitals` → "Converting circular structure to JSON"); screenshot/Lighthouse ⏳ |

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

## Хэрэглэгчийн санал
- `USER_SUGGESTIONS.md` — U-01…U-14 (2026-11-05). Шинэ санал ирвэл дараагийн дугаараар нэмнэ. "Дүрэм баталгаажуулах = Тийм" саналуудыг 0.5-д BUSINESS_RULES асуулт болгоно; "1 (шалтгаан)" гэснийг 1-р үе шатанд мөшгиж, AUDIT_REPORT ID-тай холбоно.

## Нээлттэй асуулт
- (байхгүй)

## Дараагийн алхам
1. **0.7 Seed:** `scripts/seed-test.ts` — 2 байгууллага, үүрэг бүрт тест хэрэглэгч (super-admin, org-admin, HR, нэгжийн менежер, энгийн ажилтан, тест өгөгч), модуль бүрт бодит төстэй өгөгдөл; идемпотент; DATABASE_URL нь 5432 порт/`taskflow` db руу заавал ажиллахгүй guard. Тест нууц үгийг seed файлд хадгална.
2. **0.8 Суурь хэмжилт:** dev server `-p 3001`; Playwright screenshot (1440/390, light/dark, анимаци унтраасан) → `screenshots/baseline/`; Lighthouse гол хуудсууд; удаан query (pg_stat_statements эсвэл log_min_duration); bundle хэмжээ (`next build` гаралт) → `BASELINE_METRICS.md`. Дараа нь dark: variant олдворыг runtime-д шалгах.
3. Дараа нь **зогсоож** FEATURE_MAP хураангуйг хэрэглэгчид харуулна (0-р үе шатны төгсгөл).
