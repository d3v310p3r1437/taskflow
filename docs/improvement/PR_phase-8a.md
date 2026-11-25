# Сайжруулалтын 8a үе шат — Гүйцэтгэл ба кодын цэгцлэл

Branch `improve/phase-8-perf` → `master`. Төлөвлөгөө `PHASE8_PLAN.md`; шийдвэр D-39…D-43 (хэрэглэгч баталсан 2026-11-25), 8.1 index ба 8.7d бүрэн бүтэн байдлын SQL тус бүр зөвшөөрөгдсөн. RLS 2/3-р шат ба `uploads` (D-21) — **8b** (тусдаа PR).

## Юу өөрчлөгдсөн
**Хэмжилт (8.0):** `tests/e2e/baseline/queries.spec.ts` — хуудас тутмын DB query ба серверийн request (pg_stat_statements); `perf.spec` `PERF_OUT`. Өмнө/дараа: `docs/improvement/phase8/`.

**Халуун зам (8.2):**
- Better-Auth session-ийг request тутамд нэг удаа (`cache()`); sidebar prefetch hover/focus/touch дээр — `/dashboard` нэг харагдахад 42 → 10 серверийн request (өмнө нь 36 нь sidebar-ын viewport prefetch).
- NOTIF-001 уншаагүй тоо COUNT; CHAT-008 сүүлийн мессеж DISTINCT ON; NOTIF-003 `notifyMany` (олон хүнд нэг insert, 10 газар); LET-004 захидлын хуудаслалт DB-д (+ limit/offset clamp).
- PERF-002 / D-40: `/notifications` 50/хуудас сервер pagination + shared `Pager` (client JS-гүй).

**Index (8.1, DB-001/002):** 39 index drizzle schema-д + `migrations/phase8-indexes.sql` (`CONCURRENTLY`, `DESC NULLS LAST` drizzle-тэй тааруулсан).

**Транзакц (8.3, CODE-003):** нарийн scanner (`tools/multi-write-scan.mjs`) — 12 action, жинхэнэ олон алхамт 2 (`updateEmployee`, `setBadgeHidden`) → транзакц; `tests/unit/multi-write.test.ts` шинээр нэмэгдэхийг хаана.

**Бүрэн бүтэн байдал (8.7d, D-41/D-42, SCHED-006, DB-003):**
- 18 төлөвийн CHECK — кодын `as const` жагсаалтаас (`statusCheck()`), нэр нь утгын hash-тай (push өөрчлөгдсөн CHECK-ийг ижил нэртэй үед хэрэгжүүлдэггүй); schema↔const тест.
- Байгууллагын нийт хуваарийн partial unique index (`uq_monthly_schedule_org_wide`).
- FK нэр 3 (63 тэмдэгтээр тайрагдсан нэр push бүрд дахин үүсдэг байсан; `*_fkey`).
- Даалгаврын хэрэглэгчийн FK → RESTRICT (хэрэглэгчийг хатуу устгадаггүй — CLAUDE.md-д бодлого).
- CI: хоёр дахь `drizzle-kit push` «No changes detected» байхыг шаардана.
- `migrations/phase8-integrity.sql` (`scripts/gen-phase8-integrity-sql.ts`-ээр үүсгэсэн, `NOT VALID` + `VALIDATE`, дахин ажиллуулж болно), dry-run `scripts/dry-run/integrity-8.7.ts`.

**Цэгцлэл (8.7):** BRIEF-006 (UB «өнөөдөр»), SCHED-006 (он/сарын validation), BADGE-005 (цэвэрлэсэн тайлбар/icon сэргэхгүй; backfill `--org`/`--all-orgs`), HR-015/VAL-001 (дутуу audit), WS-005 (draft stream, хасагдсан тоглогч), OPS-003 (JSON logger + `/api/health`, Docker healthcheck DB-г шалгана), OPS-007 (`.env.example` — dev 5434), SP-03 (`/tasks/[id]` 432 → 62 мөр, ижил markup), CODE-005 (нэг огноо форматлагч, нэг UB «өнөөдөр»), CODE-007 (`DbTransaction` type г.м.).

## Хэмжилт (master ба 8a-г зэрэг асааж, ээлжлэн 2 удаа)
| 17 хуудасны дундаж | master | 8a |
|---|---|---|
| TTFB | 360 мс | 165 мс |
| LCP | 756 мс | 491 мс |
| Request | 70 | 42 |

## Хэрэглэгчид харагдах өөрчлөлт
- `/notifications` хуудаслалттай; уншаагүй тоо бодит нийт.
- Даалгаврын жагсаалт/дэлгэрэнгүйн цаг `yyyy-MM-dd HH:mm:ss` (системийн стандарт, UB).
- Sidebar холбоос хулгана/хүрэлтээр урьдчилан ачаална (харагдацын ялгаагүй).

## Шалгалт
- `npm run verify --e2e` ногоон (e2e 72/72, visual өөрчлөлтгүй) — review засварын өмнө ба дараа.
- Scratch DB дээр push хоёр удаа → «No changes detected»; dev дээр SQL хоёр удаа ажиллуулсан (idempotent).
- Хөтчөөр: хуваарийн PNG экспорт (SCHED-003 шийдэгдсэн баталгаа).
- Бие даасан давхар шалгалт (opus): 10-аас 9 баталгаажсан, Ноцтой 0; Дунд 2 (push CHECK өөрчлөлт, logger cause) + Бага засагдсан.

## Production
`DEPLOYMENT.md` «Сайжруулалтын 8-р үе шат»: backup → index SQL (`CONCURRENTLY`) → integrity dry-run (0/0) → integrity SQL → `build --pull` → шалгах.

## Хойшилсон
Даалгаврын жагсаалтын сервер pagination («Статистик» tab SQL aggregate шаардана), OPS-006 (backup-ийн гадаад хуулбар — дэд бүтэц), WS-006 (тоглоомын мөн чанар → ROADMAP), AUTH-007 (RLS → 8b).

🤖 Generated with [Claude Code](https://claude.com/claude-code)
