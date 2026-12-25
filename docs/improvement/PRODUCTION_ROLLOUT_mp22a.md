# Production: MP-22 (А хэсэг) — ХАБЭА: зөрчил, осол (SQL + image + эрх)

**Гүйцэтгэгч:** хэрэглэгч (Git Bash, `D:\taskflow`, `master`). Claude production-д хүрэхгүй: гаралтыг хянаж, тэмдэглэлийг бөглөнө.
**Хүрээ:** 5 шинэ хүснэгт (`hse_reports`, `hse_injuries`, `hse_actions`, `hse_photos`, `hse_events`) + RLS; `organization_modules`, `uploads` хүснэгтийн CHECK-д `safety`; 2 эрх (`hse:manage`, `hse:manage:unit`), аюулгүй ажиллагааны зааврын 2 эрхийн тайлбарын засвар. Env, dependency өөрчлөгдөхгүй.

**Дараалал: backup → SQL → image → эрх → шалгалт.** SQL заавал image-ээс өмнө: хүснэгтгүй бол **«Зөрчил, осол» хуудас алдаа өгч**, «Хяналтын самбар» нээгдэх бүрд лог руу алдаа бичнэ.
Модуль анхдагчаар бүх байгууллагад АСААЛТТАЙ. Унтраах бол S4.

## Үе 0: урьдчилсан шалгалт
| # | Команд | Шалгуур |
|---|---|---|
| P1 | `git switch master && git pull --ff-only && git log --oneline -1` | MP-22 А хэсэг merge |
| P2 | `docker compose --env-file .env.production logs --since 2h app \| grep -cE '"level":"error"\|row-level security\|42501'` | `0` |
| P3 | `docker exec taskflow-db psql -U taskflow -d taskflow -Atc "select status, count(*) from live_sessions where status in ('active','question_result') group by 1"` | хоосон |
| P4 | `df -h /c` | ≥ 5 GB сул |

## Үе 1: SQL
| # | Команд | Шалгуур |
|---|---|---|
| S1 | `powershell -ExecutionPolicy Bypass -File scripts/backup-db.ps1` | БҮГД АМЖИЛТТАЙ |
| S2 | `MSYS_NO_PATHCONV=1 docker exec -i -e PGOPTIONS="-c lock_timeout=5s" taskflow-db psql -U taskflow -d taskflow -X -v ON_ERROR_STOP=1 < docs/improvement/migrations/mp22a-safety.sql` | `BEGIN` … `COMMIT` (NOTICE хэвийн) |
| S3 | `docker exec taskflow-db psql -U taskflow -d taskflow -Atc "select count(*) from pg_class where relname in ('hse_reports','hse_injuries','hse_actions','hse_photos','hse_events') and relkind='r' and relrowsecurity and relforcerowsecurity"` | `5` |
| S3b | `docker exec taskflow-db psql -U taskflow -d taskflow -Atc "select conname from pg_constraint where conname like 'organization_modules_module_key_check%' or conname like 'uploads_module_check%' order by 1"` | яг 2 мөр: `organization_modules_module_key_check_a5e05969`, `uploads_module_check_edae9077` |
| S4 | (заавал биш) `docker exec taskflow-db psql -U taskflow -d taskflow -v ON_ERROR_STOP=1 -c "insert into organization_modules (organization_id, module_key, is_enabled) select id, 'safety', false from organizations where slug in ('<slug>') on conflict (organization_id, module_key) do update set is_enabled=false, updated_at=now()"` | `INSERT 0 N` |

## Үе 2: image
| # | Команд | Шалгуур |
|---|---|---|
| I1 | `docker tag taskflow-app:latest taskflow-app:pre-mp22a` | гаралтгүй, нэг удаа |
| I2 | `docker compose --env-file .env.production build --pull app && docker compose --env-file .env.production up -d` | `Built`, `Started` |
| I3 | `docker compose --env-file .env.production ps` | app `(healthy)` |
| I4 | `curl -s http://localhost:3000/api/health` | `{"status":"ok"}` |
| I5 | P2-ыг `--since 10m`-ээр | `0` |

## Үе 3: эрх
| # | Команд | Шалгуур |
|---|---|---|
| B0 | `export PROD_URL="$(grep '^DATABASE_URL=' .env.production \| cut -d= -f2- \| tr -d '"\r' \| sed 's/@db:/@127.0.0.1:/')"` | гаралтгүй |
| B1 | `ALLOW_PROD_READONLY=1 DATABASE_URL="$PROD_URL" npx tsx scripts/dry-run/rbac-catalog-sync.ts` | шинэ эрх зөвхөн `hse:manage`, `hse:manage:unit` → org-admin, super-admin; тайлбар шинэчлэх 2 (`safety:manage`, `safety:manage:unit`); хасах эрх 0 |
| B2 | `DATABASE_URL="$PROD_URL" npx tsx scripts/backfill-permissions.ts` | `✅ Хэрэгжлээ` |
| B3 | B1 дахин | `Өөрчлөлт алга` |

## Үе 4: browser (TaskFlow Demo)
Мэдээлэл устдаггүй тул туршилтынх нь Demo-д үлдэнэ. Жинхэнэ хүний эрүүл мэндийн мэдээлэл бүү бичээрэй.
1. Энгийн ажилтан (утсаар): «Зөрчил, осол» → «Мэдээлэх» → «Үйлдвэрлэлийн осол», болсон цаг, зурагтай, нэрээ нууцалж илгээнэ → `ХБ-2026-0001`.
2. Админ: «ЯАРАЛТАЙ» мэдэгдэл ирнэ → мэдээлсэн хүн «Нэрээ нууцалсан», «Ажил олгогчийн хуулиар хүлээсэн үүрэг», 48 цагийн хугацаа харагдана → судлах хариуцагч томилно → осолдогч (зохиомол нэр), залруулах арга хэмжээ нэмнэ.
3. Арга хэмжээний хариуцагч: «Хяналтын самбар» дээрх мэдэгдлээр орж «Хийсэн» болгоно. Өөрөө баталгаажуулах товч байхгүй.
4. Судлах хариуцагч: баталгаажуулна → дүгнэлт бичнэ → хаана.
5. Өөр ажилтан: тэр мэдээлэл жагсаалтад нь байхгүй.
6. Админ: «Тайлан» → Excel, дотор нь мэдээлсэн хүн, осолдогчийн нэр байхгүй.
7. `/roles`: ХАБЭА-н ажилтанд `hse:manage`, нэгжийн удирдлагад `hse:manage:unit` (осолдогчийн бүртгэл харахгүй).

## Буцаах (эхлээд image, дараа нь SQL)
1. `docker tag taskflow-app:pre-mp22a taskflow-app:latest && docker compose --env-file .env.production up -d` — ихэвчлэн хангалттай; хүснэгтүүд үлдэхэд аюулгүй.
2. Бүрэн буцаах: backup аваад `mp22a-safety.sql`-ийн толгойн «Rollback» блок (бүх зөрчил, ослын бүртгэл устна), дараа нь `mp19-petitions.sql`-ийг дахин ажиллуулж өмнөх CHECK-ийг сэргээнэ.

## Гүйцэтгэлийн тэмдэглэл
| Алхам | Огноо / цаг | Үр дүн |
|---|---|---|
| P1–P4 | 2026-12-25 | Хэрэглэгч «Амжилттай» гэж мэдэгдсэн (гаралт илгээгээгүй) |
| S1–S3b | 2026-12-25 | Хэрэглэгч «Амжилттай» гэж мэдэгдсэн (гаралт илгээгээгүй) |
| I1–I5 | 2026-12-25 | Image 2026-12-25 17:46, `pre-mp22a` tag. PR #77 (утасны харагдац) хамт гарсан |
| B1–B3 | 2026-12-25 | B1 зөв (2 шинэ эрх, хасах 0). B2, B3: MP-22 Б хэсгийн эрхийн алхамтай хамт амжилттай |
| Smoke | 2026-12-25 | Б хэсгийн дараа хамт шалгахаар үлдээсэн; тусдаа үр дүн мэдэгдээгүй |
