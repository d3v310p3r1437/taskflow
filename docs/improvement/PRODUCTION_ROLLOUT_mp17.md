# Production: MP-17 — Албан томилолт (SQL + image + эрх)

**Гүйцэтгэгч:** хэрэглэгч (Git Bash, `D:\taskflow`, `master`). Claude production-д хүрэхгүй: гаралтыг хянаж, тэмдэглэлийг бөглөнө.
**Хүрээ:** 3 шинэ хүснэгт (`business_trips`, `business_trip_members`, `business_trip_attachments`) + RLS; `organization_modules`, `uploads` хүснэгтийн CHECK-д `trips`; 2 эрх (`trip:manage`, `trip:manage:unit`). Env, dependency өөрчлөгдөхгүй.

**Дараалал: backup → SQL → image → эрх → шалгалт.** SQL заавал image-ээс өмнө: шинэ код ирцийг тооцохдоо `business_trips`-ийг уншдаг тул хүснэгтгүй бол **«Ирц» хуудас алдаа өгнө**.
Модуль анхдагчаар бүх байгууллагад АСААЛТТАЙ. Унтраах бол S4.

## Үе 0: урьдчилсан шалгалт
| # | Команд | Шалгуур |
|---|---|---|
| P1 | `git switch master && git pull --ff-only && git log --oneline -1` | MP-17 merge |
| P2 | `docker compose --env-file .env.production logs --since 2h app \| grep -cE '"level":"error"\|row-level security\|42501'` | `0` |
| P3 | `docker exec taskflow-db psql -U taskflow -d taskflow -Atc "select status, count(*) from live_sessions where status in ('active','question_result') group by 1"` | хоосон |
| P4 | `df -h /c` | ≥ 5 GB сул |

## Үе 1: SQL
| # | Команд | Шалгуур |
|---|---|---|
| S1 | `powershell -ExecutionPolicy Bypass -File scripts/backup-db.ps1` | БҮГД АМЖИЛТТАЙ |
| S2 | `MSYS_NO_PATHCONV=1 docker exec -i -e PGOPTIONS="-c lock_timeout=5s" taskflow-db psql -U taskflow -d taskflow -X -v ON_ERROR_STOP=1 < docs/improvement/migrations/mp17-trips.sql` | `BEGIN` … `COMMIT` (NOTICE хэвийн) |
| S3 | `docker exec taskflow-db psql -U taskflow -d taskflow -Atc "select count(*) from pg_class where relname like 'business\_trip%' and relkind='r' and relrowsecurity and relforcerowsecurity"` | `3` |
| S3b | `docker exec taskflow-db psql -U taskflow -d taskflow -Atc "select conname from pg_constraint where conname like 'organization_modules_module_key_check%' or conname like 'uploads_module_check%' order by 1"` | яг 2 мөр: `organization_modules_module_key_check_acd9a9a8`, `uploads_module_check_19aca816` |
| S4 | (заавал биш) `docker exec taskflow-db psql -U taskflow -d taskflow -v ON_ERROR_STOP=1 -c "insert into organization_modules (organization_id, module_key, is_enabled) select id, 'trips', false from organizations where slug in ('<slug>') on conflict (organization_id, module_key) do update set is_enabled=false, updated_at=now()"` | `INSERT 0 N` |

## Үе 2: image
| # | Команд | Шалгуур |
|---|---|---|
| I1 | `docker tag taskflow-app:latest taskflow-app:pre-mp17` | гаралтгүй, нэг удаа |
| I2 | `docker compose --env-file .env.production build --pull app && docker compose --env-file .env.production up -d` | `Built`, `Started` |
| I3 | `docker compose --env-file .env.production ps` | app `(healthy)` |
| I4 | `curl -s http://localhost:3000/api/health` | `{"status":"ok"}` |
| I5 | P2-ыг `--since 10m`-ээр | `0` |

## Үе 3: эрх
| # | Команд | Шалгуур |
|---|---|---|
| B0 | `export PROD_URL="$(grep '^DATABASE_URL=' .env.production \| cut -d= -f2- \| tr -d '"\r' \| sed 's/@db:/@127.0.0.1:/')"` | гаралтгүй |
| B1 | `ALLOW_PROD_READONLY=1 DATABASE_URL="$PROD_URL" npx tsx scripts/dry-run/rbac-catalog-sync.ts` | зөвхөн `trip:manage`, `trip:manage:unit` → org-admin, super-admin; хасах эрх 0 |
| B2 | `DATABASE_URL="$PROD_URL" npx tsx scripts/backfill-permissions.ts` | `✅ Хэрэгжлээ` |
| B3 | B1 дахин | `Өөрчлөлт алга` |

## Үе 4: browser (TaskFlow Demo)
1. Энгийн ажилтан: «Албан томилолт» → «Хүсэлт гаргах» → өнөөдрийн огноогоор илгээнэ.
2. Demo-гийн админ: «Батлах» таб → хүсэлтийг нээж «Батлах».
3. Ажилтан: «Ирц» → өнөөдрийн мөр «Томилолттой» (ажлын өдөр бол). Томилолтын хуудсан дээр тайлан бичиж, файл хавсаргаж илгээнэ.
4. Админ: ирцийн табель «ТО», тайлангийн файл татагдана.
5. ХН / менежерийн дүрд батлах эрх өгөх бол `/roles`-оос `trip:manage` эсвэл `trip:manage:unit`.

## Буцаах (эхлээд image, дараа нь SQL)
1. `docker tag taskflow-app:pre-mp17 taskflow-app:latest && docker compose --env-file .env.production up -d` — ихэвчлэн хангалттай; хүснэгтүүд үлдэхэд аюулгүй.
2. Бүрэн буцаах: backup аваад `mp17-trips.sql`-ийн толгойн «Rollback» блок (томилолтын өгөгдөл устна).

## Гүйцэтгэлийн тэмдэглэл
| Алхам | Огноо / цаг | Үр дүн |
|---|---|---|
| P1–P4 | 2026-12-24 | OK (хэрэглэгч ажиллуулсан) |
| S1–S3 | 2026-12-24 | OK |
| I1–I5 | 2026-12-24 | OK; буцаах image `taskflow-app:pre-mp17` |
| B1–B3 | 2026-12-24 | OK |
| Smoke | 2026-12-24 | OK. Олдсон 2 зүйл (өөрийн хүсэлтээ батлах, тооны бүлэглэл) PR #73-аар засагдаж, мөн өдөр production-д гарсан (зөвхөн image, буцаах tag `pre-pr73`) |
