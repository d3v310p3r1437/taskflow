# Production: RM-23 — байгууллагын модулийн тохиргоо (SQL + image + эрх)

**Эх сурвалж:** branch `improve/rm23-module-entitlements`. Spec: `docs/improvement/MODULE_PROPOSALS.md` §2, §5.
**Гүйцэтгэгч:** хэрэглэгч. Claude production-д хүрэхгүй: команд бэлдэж, гаралтыг хянаж, «Гүйцэтгэлийн тэмдэглэл»-ийг бөглөнө.

**Хүрээ:** шинэ хүснэгт `organization_modules` (RLS) + шинэ эрх `organizations:modules`. Env өөрчлөгдөхгүй. Мөр байхгүй = модуль асаалттай, тиймээс одоогийн байгууллагуудад юу ч өөрчлөгдөхгүй (супер админ унтраах хүртэл).

## Дараалал
**SQL → image → `backfill-permissions` → шалгалт.** SQL заавал image-ээс өмнө (шинэ код хүснэгтийг уншина; хүснэгт байхгүй үед уншилт fail-open — асаалттай гэж үзнэ, гэхдээ тохиргоо хадгалагдахгүй).

- Production DB нь `taskflow-db` контейнер (127.0.0.1:5432). Dev `.env` хэзээ ч 5432 руу заахгүй.
- `master`-ийг checkout хийсний дараа ажиллуулна.

## Үе 0: урьдчилсан нөхцөл (зөвхөн уншина)
| # | Алхам | Команд | Шалгуур |
|---|---|---|---|
| P0.1 | Код | `git switch master && git pull --ff-only && git log --oneline -1` | RM-23 merge commit эсвэл түүнээс хойших |
| P0.2 | Лог | `docker compose --env-file .env.production logs --since 2h app \| grep -cE '"level":"error"\|row-level security\|42501'` | **0** |
| P0.3 | Live тэмцээн | `docker exec taskflow-db psql -U taskflow -d taskflow -Atc "select status, count(*) from live_sessions where status in ('active','question_result') group by 1"` | Хоосон (image restart tick-ийг тасалдуулна) |
| P0.4 | Диск | `docker system df`; C: дээрх сул зай | C: ≥ 5 GB |

## Үе 1: SQL
| # | Алхам | Команд | Шалгуур |
|---|---|---|---|
| S1 | Backup | `powershell -ExecutionPolicy Bypass -File scripts/backup-db.ps1` | БҮГД АМЖИЛТТАЙ |
| S2 | SQL | `MSYS_NO_PATHCONV=1 docker exec -i -e PGOPTIONS="-c lock_timeout=5s" taskflow-db psql -U taskflow -d taskflow -X -v ON_ERROR_STOP=1 < docs/improvement/migrations/rm23-organization-modules.sql` | `BEGIN` … `COMMIT` (idempotent, дахин ажиллуулж болно) |
| S3 | Шалгалт | `docker exec taskflow-db psql -U taskflow -d taskflow -Atc "select count(*), (select relrowsecurity from pg_class where relname='organization_modules') from organization_modules"` | `0|t` |

## Үе 2: image
| # | Алхам | Команд | Шалгуур |
|---|---|---|---|
| I1 | Tag | `docker tag taskflow-app:latest taskflow-app:pre-rm23` | |
| I2 | Build + асаах | `docker compose --env-file .env.production build --pull app && docker compose --env-file .env.production up -d` | `docker compose ps`: healthy |
| I3 | Техник | `curl -s http://localhost:3000/api/health`; I2-ын лог grep (P0.2) | `{"status":"ok"}`; grep хоосон |

## Үе 3: эрх
| # | Алхам | Команд | Шалгуур |
|---|---|---|---|
| B1 | Backfill | `npx tsx scripts/backfill-permissions.ts` (production DB-ийн `DATABASE_URL`-тэй, оператор өөрөө) | `organizations:modules` эрх үүсч super-admin дүрд олгогдсон (урьдчилан харах: `npx tsx scripts/dry-run/rbac-catalog-sync.ts`) |

## Үе 4: шалгалт (smoke)
- Супер админ: `/organizations/<id>/modules` нээгдэж 22 модуль харагдана.
- **Тест байгууллагад** нэг модуль (жишээ `feed`) унтрааж → тэр байгууллагын хэрэглэгчид sidebar-аас алга болж, `/feed` → `/module-disabled`; dashboard, my-profile, settings хэвийн. Дараа нь **буцааж асаана** → бүх зүйл хэвээр.
- Org-admin: `/settings/modules` зөвхөн харагдана (товч алга).
- Бусад байгууллагууд өөрчлөгдөөгүй (бүх модуль асаалттай).
- Лог (P0.2) 2 цагийн дараа 0.

## Мэдэгдэж буй хязгаарлалт
- Модуль унтрах үед аль хэдийн нээлттэй SSE stream дахин холбогдох хүртэл ажиллана (чатын stream мэдэгдлийн төлөө зориуд нээлттэй, гэхдээ чат/presence event илгээхгүй).
- Өөрөө `/forbidden` руу чиглүүлдэг хуудсанд client навигаци хийвэл `/module-disabled`-ийн оронд `/forbidden` гарна.
- Зөвхөн модулийн эрхээс бүтсэн өөрийн дүртэй хэрэглэгч, тэр модулиуд унтарсан үед «Админтай холбогдоно уу» (no-access) дэлгэц дээр үлдэнэ.
- Модуль (feed) унтраалттай үед цолны feed зарлал алгасагдана (дараалалд орохгүй).
- Супер админ унтраалттай модулийн эрхээр хамгаалагдсан action-уудыг шууд дуудаж чадна (супер админ эрхийн шалгалтыг алгасдаг; route нь хаагдсан хэвээр) — итгэмжлэгдсэн оролцогч.
- Унтраалттай модулийн хувийн файлууд `/uploads/[...path]`-аар URL-ээр татагдсаар (гишүүнчлэл/байгууллагын шалгалт хэвээр).

## Буцаах
- **Хүснэгтийг үлдээнэ**, зөвхөн image-ийг `pre-rm23` tag руу буцаана: `docker tag taskflow-app:pre-rm23 taskflow-app:latest && docker compose --env-file .env.production up -d`. Мөр байхгүй = асаалттай тул өгөгдөл аюулгүй; хуучин image хүснэгтийг мэдэхгүй. Хэрэв хүснэгт алга болсон ч шинэ код уншилтад fail-open.
- Унтраалттай модуль байсан бол буцаахаас өмнө эхлээд асаа (хуучин image унтраалтыг мэдэхгүй тул тэд дахин харагдана).
- Хүснэгтийг бүр устгах нь зөвхөн хуучин image-тэй хамт: SQL файлын «Rollback» хэсэг.

## Гүйцэтгэлийн тэмдэглэл
| Алхам | Огноо / цаг | Үр дүн |
|---|---|---|
| P0 | 2026-12-17 | Лог 0, live тэмцээн байхгүй, C: 7.2 GB сул (97%) |
| S1–S3 SQL | 2026-12-17 | Backup «БҮГД АМЖИЛТТАЙ»; SQL хэрэгжсэн; S3 `0\|t` |
| I1–I3 image | 2026-12-17 | tag `pre-rm23`; build 150s; app healthy, `/api/health` ok, лог 0 |
| B1 backfill | 2026-12-17 | dry-run: зөвхөн `organizations:modules` → super-admin; хэрэгжсэн; дахин dry-run «Өөрчлөлт алга» |
| Smoke | 2026-12-17 | Хэрэглэгч OK гэж баталсан |

**Үлдсэн:** 2 цагийн дараа P0.2 лог = 0 шалгах; 1–2 өдрийн дараа `docker image rm taskflow-app:pre-rm23`.
