# 8-р үе шат — Гүйцэтгэл ба кодын цэгцлэл (төлөвлөгөө)

Огноо: 2026-11-25. Branch: `improve/phase-8-perf` (master `d632ec8`-аас).
Эх сурвалж: PLAN.md §8, FINDING_STATUS «Хойшилсон → 8-р үе шат» (32 олдвор), D-24/RM-07 (RLS 2/3-р шат), D-21 (`uploads`), D-09 → SP-03, BASELINE_METRICS.

Зарчим: олдвор бүрийг засахаас өмнө кодоор дахин баталгаажуулна (зарим нь өмнөх үе шатанд шийдэгдсэн байж болно — тэр тохиолдолд «Шийдэгдсэн (N-р үе шат)» гэж тэмдэглэнэ). Schema/index/RLS SQL-ийг эхлээд харуулж зөвшөөрөл авна (PLAN §4). Өгөгдөлд нөлөөлөх бол dry-run.

## Одоогийн байдал (2026-11-25)
- RLS 1-р шат (3-р үе шат): 7 хүснэгт (`user_roles, roles, notifications, audit_logs, chat_messages, letters, annual_leave_requests`), `taskflow_app` role, `withOrg()` (28 файл), `dbSystem` (7 файл), `tests/unit/rls-access.test.ts`.
- Хэмжээ: schema-д ~200 хүснэгт, ихэнх нь `organization_id`-тай; `users` 154 файлд, `employee_profiles` 36 файлд хандагддаг.
- Баталгаажсан жишээ: NOTIF-001 хэвээр (`notifications.ts:49` — уншаагүй бүх мөрийг татаж тоолно, 60 с polling).

## Багцууд

### 8.0 — Суурь хэмжилт (зөвшөөрөлгүй)
`tests/e2e/baseline/` perf скриптээр 17 гол хуудасны TTFB/FCP/LCP/JS, bundle, хуудас тутмын query тоо (postgres log / `pg_stat_statements` dev-д) → `BASELINE_METRICS.md`-д «8-р үе шатны өмнө» багана. Хамгийн удаан query-нуудын жагсаалт (8.1–8.2-ын эрэмбэ).

### 8.1 — Index (DB-001, DB-002) — **SQL зөвшөөрөл**
- `EXPLAIN ANALYZE`-аар халуун query (tasks, notifications, user_roles, sessions, users, user_org_units, FK-ууд) → index-ийн жагсаалт + SQL (`CREATE INDEX CONCURRENTLY IF NOT EXISTS`), drizzle schema-д `index()` тодорхойлолт (db:push-тай нийцнэ).
- Өгөгдөл өөрчлөгдөхгүй; production-д `CONCURRENTLY` (түгжихгүй).

### 8.2 — Халуун замын query засвар (зөвшөөрөлгүй, ажиллагаа хэвээр)
- NOTIF-001 `count(*)`; CHAT-008 сүүлийн мессеж DISTINCT ON / lateral; LET-004 DB-д limit/offset; NOTIF-003 `notify` олон хүнд нэг insert + actor нэг query, алдааг логлох; CODE-004 `await notify` → `void`.
- PLAT-004 `(app)/layout`: 11 query + 4 `check*` бичилт → `cache()`-ээр давхардлыг хасах, `check*`-ийг өдөрт нэг удаа (сүүлд ажилласан огноо) болгох.
- PERF-002 pagination → **D-40** (хэрэглэгчид харагдана).

### 8.3 — Транзакц (CODE-003)
Static scan-ийн 174 олон алхамт бичилтийг эрсдэлээр эрэмбэлж (бүрэн бус бичилт өгөгдөл эвдэх: үнэлгээ, томилгоо, амралт, тест, эрх) `db.transaction()`-д оруулна; notify/revalidate транзакцаас гадна. Тест: алдааг дуурайлгаж хэсэгчилсэн бичилт үлдэхгүйг шалгах (гол 10 урсгалд).

### 8.4 — RLS 2-р шат (D-24): `users`, `employee_profiles`, ХН-ийн хүснэгтүүд — **SQL зөвшөөрөл**
- `employee_*` (≈20 хүснэгт), `employment_history`, `employee_change_requests`, `user_org_units`, `users`, `sessions`.
- Better-Auth (имэйлээр бүх байгууллагаас хайх, session) → `dbSystem` (тайлбартай, static тестээр хянана).
- Хандах замуудыг `withOrg`-д шилжүүлэх; `rls-access.test.ts`-ийн жагсаалтыг өргөтгөх; guard e2e (cross-org) + DB түвшний «`app.org_id`-гүй бол 0 мөр» тест.
- Арга → **D-39**.

### 8.5 — RLS 3-р шат: бусад `organization_id`-тай бүх хүснэгт — **D-39**
Модуль модулиар (tasks/meetings → evaluations/kpi/okr → quiz/games → feed/announcements/files → бусад), модуль бүр тусдаа commit + SQL + e2e.

### 8.6 — D-21 `uploads` хүснэгт (батлагдсан (а)) — **schema зөвшөөрөл**
`uploads(id, organization_id, uploader_id, entity_type, entity_id, path, created_at)`; letters/feed/зарлал/даалгаврын файл хуулахад бичнэ, устгах/татахад эзэмшил/entity хандалт шалгана. Байгаа файлуудыг backfill хийх dry-run (эзэн тодорхойгүй бол админ-only).

### 8.7 — Кодын цэгцлэл ба бусад Ж олдвор
| ID | Ажил | Зөвшөөрөл |
|---|---|---|
| SP-03 / CODE-006 | `tasks/[id]/page.tsx` (432 мөр) URL өөрчлөхгүй задлах; бусад хэт том файлыг (жагсаалт 8.0-д) задлах | үгүй (батлагдсан) |
| CODE-005 | давхардсан formatDate/төлөвийн map → `src/lib/utils/format.ts`, нэг status map | үгүй |
| CODE-007 | `any`/`eslint-disable` бууруулах, eslint suppression baseline prune | үгүй |
| BRIEF-006 | «өнөөдөр»-ийг нэг эх сурвалж (`src/lib/utils/tz.ts`, UB) | үгүй (алдааны засвар) |
| BADGE-005 | тайлбар/icon цэвэрлэхэд хуучин утга сэргэх; backfill скриптэд org шүүлт | үгүй |
| HR-015, VAL-001 | дутуу audit log (томилгоо, халалт, чөлөө, шилжилт, үнэт зүйл) | үгүй |
| SCHED-003 | html2canvas `oklch()`-ыг дэмждэггүй → экспортын үед тооцоолсон rgb руу хувиргах | үгүй |
| SCHED-006 | матриц ачаалахад бичлэг үүсгэхгүй, `year/month` Zod, NULL `org_unit_id` UNIQUE | UNIQUE → SQL зөвшөөрөл |
| DB-003/004/006 | cascade дараалал, soft delete, төлөвийн CHECK | **D-41** |
| DB-005 | migration стратеги | **D-42** |
| OPS-003 | логжуулалт/health | **D-43** |
| OPS-006 | backup-ийн гадаад хуулбар, restore туршилтын журам | баримт (DEPLOYMENT), скрипт |
| OPS-007 | `.env.example` (DATABASE_URL_APP г.м.) | үгүй |
| PERF-003 | bundle анализ (exceljs/mammoth/tiptap/recharts dynamic) | үгүй |
| WS-005/006 | SSE: хасагдсан оролцогч/төлөв шалгах; `findWord` rate limit | үгүй |
| OPS-002 | CI 2-р үе шатанд нэмэгдсэн — шалгаад «Шийдэгдсэн» | — |

### 8.8 — Хаалт
`BASELINE_METRICS.md`-д өмнө/дараах харьцуулалт, FINDING_STATUS, DEPLOYMENT «8-р үе шат» (index CONCURRENTLY, RLS SQL, `uploads`, env), `PR_phase-8.md`, давхар шалгалт (opus): 8.3, 8.4/8.5, 8.6 заавал.

## Ажлын хэмжээ (ойролцоо)
8.0 ½ өдөр · 8.1 ½–1 · 8.2 1 · 8.3 1–2 · 8.4 2–3 · 8.5 (D-39-өөс хамаарна) 3–6 · 8.6 1 · 8.7 2 · 8.8 ½. Нийт ≈ 12–17 өдөр → PR-ийг 2–3 хэсэг болгохыг санал болгож байна: **8a** (8.0–8.3, 8.7), **8b** (8.4–8.6 RLS + uploads).

## Шийдвэр шаардсан асуултууд → DECISIONS.md D-39…D-43
