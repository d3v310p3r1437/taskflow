# Production: MP-18 — Дүрэм, журмын сан (SQL + image + эрх)

**Гүйцэтгэгч:** хэрэглэгч (Git Bash, `D:\taskflow`, `master`). Claude production-д хүрэхгүй: гаралтыг хянаж, тэмдэглэлийг бөглөнө.
**Хүрээ:** 4 шинэ хүснэгт (`policies`, `policy_versions`, `policy_targets`, `policy_acks`) + RLS; `organization_modules`, `uploads` хүснэгтийн CHECK-д `policies`; 3 эрх (`policy:manage`, `policy:report`, `policy:report:unit`). Env, dependency өөрчлөгдөхгүй.

**Дараалал: backup → SQL → image → эрх → шалгалт.** SQL заавал image-ээс өмнө: хүснэгтгүй бол **«Дүрэм, журам» хуудас алдаа өгч**, «Хяналтын самбар» нээгдэх бүрд лог руу алдаа бичнэ.
Модуль анхдагчаар бүх байгууллагад АСААЛТТАЙ. Унтраах бол S4.

## Үе 0: урьдчилсан шалгалт
| # | Команд | Шалгуур |
|---|---|---|
| P1 | `git switch master && git pull --ff-only && git log --oneline -1` | MP-18 merge |
| P2 | `docker compose --env-file .env.production logs --since 2h app \| grep -cE '"level":"error"\|row-level security\|42501'` | `0` |
| P3 | `docker exec taskflow-db psql -U taskflow -d taskflow -Atc "select status, count(*) from live_sessions where status in ('active','question_result') group by 1"` | хоосон |
| P4 | `df -h /c` | ≥ 5 GB сул |

## Үе 1: SQL
| # | Команд | Шалгуур |
|---|---|---|
| S1 | `powershell -ExecutionPolicy Bypass -File scripts/backup-db.ps1` | БҮГД АМЖИЛТТАЙ |
| S2 | `MSYS_NO_PATHCONV=1 docker exec -i -e PGOPTIONS="-c lock_timeout=5s" taskflow-db psql -U taskflow -d taskflow -X -v ON_ERROR_STOP=1 < docs/improvement/migrations/mp18-policies.sql` | `BEGIN` … `COMMIT` (NOTICE хэвийн) |
| S3 | `docker exec taskflow-db psql -U taskflow -d taskflow -Atc "select count(*) from pg_class where relname in ('policies','policy_versions','policy_targets','policy_acks') and relkind='r' and relrowsecurity and relforcerowsecurity"` | `4` |
| S3b | `docker exec taskflow-db psql -U taskflow -d taskflow -Atc "select conname from pg_constraint where conname like 'organization_modules_module_key_check%' or conname like 'uploads_module_check%' order by 1"` | яг 2 мөр: `organization_modules_module_key_check_6d9b440e`, `uploads_module_check_cf402124` |
| S4 | (заавал биш) `docker exec taskflow-db psql -U taskflow -d taskflow -v ON_ERROR_STOP=1 -c "insert into organization_modules (organization_id, module_key, is_enabled) select id, 'policies', false from organizations where slug in ('<slug>') on conflict (organization_id, module_key) do update set is_enabled=false, updated_at=now()"` | `INSERT 0 N` |

## Үе 2: image
| # | Команд | Шалгуур |
|---|---|---|
| I1 | `docker tag taskflow-app:latest taskflow-app:pre-mp18` | гаралтгүй, нэг удаа |
| I2 | `docker compose --env-file .env.production build --pull app && docker compose --env-file .env.production up -d` | `Built`, `Started` |
| I3 | `docker compose --env-file .env.production ps` | app `(healthy)` |
| I4 | `curl -s http://localhost:3000/api/health` | `{"status":"ok"}` |
| I5 | P2-ыг `--since 10m`-ээр | `0` |

## Үе 3: эрх
| # | Команд | Шалгуур |
|---|---|---|
| B0 | `export PROD_URL="$(grep '^DATABASE_URL=' .env.production \| cut -d= -f2- \| tr -d '"\r' \| sed 's/@db:/@127.0.0.1:/')"` | гаралтгүй |
| B1 | `ALLOW_PROD_READONLY=1 DATABASE_URL="$PROD_URL" npx tsx scripts/dry-run/rbac-catalog-sync.ts` | зөвхөн `policy:manage`, `policy:report`, `policy:report:unit` → org-admin, super-admin; хасах эрх 0 |
| B2 | `DATABASE_URL="$PROD_URL" npx tsx scripts/backfill-permissions.ts` | `✅ Хэрэгжлээ` |
| B3 | B1 дахин | `Өөрчлөлт алга` |

## Үе 4: browser (TaskFlow Demo)
1. Demo-гийн админ: «Дүрэм, журам» → «Журам нэмэх» → «Бүх ажилтан»-ыг болиулж нэг нэгж сонгоно, бичвэр эсвэл PDF оруулна → «Ноорог хадгалах» → «Нийтлэх».
2. Тэр нэгжийн ажилтан: «Хяналтын самбар» дээр «Танилцах журам 1» → нээж, файл татагдана → «Журмыг уншиж, ойлголоо» → «Баталгаажуулах».
3. Өөр нэгжийн ажилтан: жагсаалтад харагдахгүй.
4. Админ: «Танилцсан тайлан» → ажилтан «Танилцсан», Excel татагдана.
5. Админ: «Архивлах» → ажилтанд харагдахаа болино. Журам устдаггүй тул туршилтынх нь Demo-д архивласан хэвээр үлдэнэ.
6. ХН / менежерийн дүрд эрх өгөх бол `/roles`-оос `policy:manage` эсвэл зөвхөн тайлангийн `policy:report`, `policy:report:unit`.

## Буцаах (эхлээд image, дараа нь SQL)
1. `docker tag taskflow-app:pre-mp18 taskflow-app:latest && docker compose --env-file .env.production up -d` — ихэвчлэн хангалттай; хүснэгтүүд үлдэхэд аюулгүй.
2. Бүрэн буцаах: backup аваад `mp18-policies.sql`-ийн толгойн «Rollback» блок (журам, танилцсан бүртгэл устна).

## Гүйцэтгэлийн тэмдэглэл
| Алхам | Огноо / цаг | Үр дүн |
|---|---|---|
| P1–P4 | 2026-12-24 | Хэрэглэгч ажиллуулж, «Амжилттай» гэж мэдэгдсэн |
| S1–S3 | 2026-12-24 | Хэрэглэгч ажиллуулж, «Амжилттай» гэж мэдэгдсэн |
| I1–I5 | 2026-12-24 | Хэрэглэгч ажиллуулж, «Амжилттай» гэж мэдэгдсэн |
| B1–B3 | 2026-12-24 | Хэрэглэгч ажиллуулж, «Амжилттай» гэж мэдэгдсэн |
| Smoke | 2026-12-24 | Хэрэглэгч ажиллуулж, «Амжилттай» гэж мэдэгдсэн (алхам тус бүрийн үр дүнг тусад нь бичээгүй) |
