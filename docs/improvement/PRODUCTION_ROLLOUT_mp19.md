# Production: MP-19 — Иргэдийн өргөдөл, гомдол (SQL + image + эрх)

**Гүйцэтгэгч:** хэрэглэгч (Git Bash, `D:\taskflow`, `master`). Claude production-д хүрэхгүй: гаралтыг хянаж, тэмдэглэлийг бөглөнө.
**Хүрээ:** 5 шинэ хүснэгт (`petitions`, `petition_events`, `petition_attachments`, `petition_topics`, `petition_settings`) + RLS; `organization_modules`, `uploads` хүснэгтийн CHECK-д `petitions`; 3 эрх (`petition:register`, `petition:manage`, `petition:manage:unit`). Env, dependency өөрчлөгдөхгүй.

**Дараалал: backup → SQL → image → эрх → шалгалт.** SQL заавал image-ээс өмнө: хүснэгтгүй бол **«Өргөдөл, гомдол» хуудас алдаа өгч**, «Хяналтын самбар» нээгдэх бүрд лог руу алдаа бичнэ.
Модуль анхдагчаар бүх байгууллагад АСААЛТТАЙ. Унтраах бол S4.

## Үе 0: урьдчилсан шалгалт
| # | Команд | Шалгуур |
|---|---|---|
| P1 | `git switch master && git pull --ff-only && git log --oneline -1` | MP-19 merge |
| P2 | `docker compose --env-file .env.production logs --since 2h app \| grep -cE '"level":"error"\|row-level security\|42501'` | `0` |
| P3 | `docker exec taskflow-db psql -U taskflow -d taskflow -Atc "select status, count(*) from live_sessions where status in ('active','question_result') group by 1"` | хоосон |
| P4 | `df -h /c` | ≥ 5 GB сул |

## Үе 1: SQL
| # | Команд | Шалгуур |
|---|---|---|
| S1 | `powershell -ExecutionPolicy Bypass -File scripts/backup-db.ps1` | БҮГД АМЖИЛТТАЙ |
| S2 | `MSYS_NO_PATHCONV=1 docker exec -i -e PGOPTIONS="-c lock_timeout=5s" taskflow-db psql -U taskflow -d taskflow -X -v ON_ERROR_STOP=1 < docs/improvement/migrations/mp19-petitions.sql` | `BEGIN` … `COMMIT` (NOTICE хэвийн) |
| S3 | `docker exec taskflow-db psql -U taskflow -d taskflow -Atc "select count(*) from pg_class where relname in ('petitions','petition_events','petition_attachments','petition_topics','petition_settings') and relkind='r' and relrowsecurity and relforcerowsecurity"` | `5` |
| S3b | `docker exec taskflow-db psql -U taskflow -d taskflow -Atc "select conname from pg_constraint where conname like 'organization_modules_module_key_check%' or conname like 'uploads_module_check%' order by 1"` | яг 2 мөр: `organization_modules_module_key_check_5c7a4f29`, `uploads_module_check_faeaafdb` |
| S4 | (заавал биш) `docker exec taskflow-db psql -U taskflow -d taskflow -v ON_ERROR_STOP=1 -c "insert into organization_modules (organization_id, module_key, is_enabled) select id, 'petitions', false from organizations where slug in ('<slug>') on conflict (organization_id, module_key) do update set is_enabled=false, updated_at=now()"` | `INSERT 0 N` |

## Үе 2: image
| # | Команд | Шалгуур |
|---|---|---|
| I1 | `docker tag taskflow-app:latest taskflow-app:pre-mp19` | гаралтгүй, нэг удаа |
| I2 | `docker compose --env-file .env.production build --pull app && docker compose --env-file .env.production up -d` | `Built`, `Started` |
| I3 | `docker compose --env-file .env.production ps` | app `(healthy)` |
| I4 | `curl -s http://localhost:3000/api/health` | `{"status":"ok"}` |
| I5 | P2-ыг `--since 10m`-ээр | `0` |

## Үе 3: эрх
| # | Команд | Шалгуур |
|---|---|---|
| B0 | `export PROD_URL="$(grep '^DATABASE_URL=' .env.production \| cut -d= -f2- \| tr -d '"\r' \| sed 's/@db:/@127.0.0.1:/')"` | гаралтгүй |
| B1 | `ALLOW_PROD_READONLY=1 DATABASE_URL="$PROD_URL" npx tsx scripts/dry-run/rbac-catalog-sync.ts` | зөвхөн `petition:register`, `petition:manage`, `petition:manage:unit` → org-admin, super-admin; хасах эрх 0 |
| B2 | `DATABASE_URL="$PROD_URL" npx tsx scripts/backfill-permissions.ts` | `✅ Хэрэгжлээ` |
| B3 | B1 дахин | `Өөрчлөлт алга` |

## Үе 4: browser (TaskFlow Demo)
Өргөдөл устдаггүй тул туршилтынх нь Demo-д үлдэнэ. Иргэний жинхэнэ нэр, утас бүү ашиглаарай.
1. Demo-гийн админ: «Өргөдөл, гомдол» → «Тохиргоо» → хугацаа (хоног, календарь эсвэл ажлын өдөр), нэг сэдэв нэмнэ.
2. Админ: «Бүртгэх» → зохиомол нэр, утастай өргөдөл, PDF хавсаргана → `ӨГ-2026-0001` дугаартай болно → «Хариуцагч хуваарилах»-аар ажилтан сонгоно.
3. Тэр ажилтан: «Хяналтын самбар» дээр «Хариу өгөх өргөдөл 1» → нээхэд утас, файл харагдана → «Ажиллаж эхлэх» → «Хариуг хадгалах».
4. Өөр ажилтан: «Өргөдөл, гомдол» жагсаалт хоосон.
5. Админ: «Өргөдлийг хаах» → «Тайлан» → Excel татагдана, файлд иргэний нэр, утас байхгүй.
6. `/roles`: бүртгэгчид `petition:register`, нэгжийн удирдлагад `petition:manage:unit` (иргэний мэдээлэл харахгүй), өргөдөл хариуцсан хүнд `petition:manage`.

## Буцаах (эхлээд image, дараа нь SQL)
1. `docker tag taskflow-app:pre-mp19 taskflow-app:latest && docker compose --env-file .env.production up -d` — ихэвчлэн хангалттай; хүснэгтүүд үлдэхэд аюулгүй.
2. Бүрэн буцаах: backup аваад `mp19-petitions.sql`-ийн толгойн «Rollback» блок (бүх өргөдөл устна), дараа нь `mp18-policies.sql`-ийг дахин ажиллуулж өмнөх CHECK-ийг сэргээнэ.

## Гүйцэтгэлийн тэмдэглэл
| Алхам | Огноо / цаг | Үр дүн |
|---|---|---|
| P1–P4 | 2026-12-24 | Хэрэглэгч ажиллуулж, «Амжилттай» гэж мэдэгдсэн |
| S1–S3b | 2026-12-24 | Хэрэглэгч ажиллуулж, «Амжилттай» гэж мэдэгдсэн |
| I1–I5 | 2026-12-24 | Хэрэглэгч ажиллуулж, «Амжилттай» гэж мэдэгдсэн |
| B1–B3 | 2026-12-24 | Хэрэглэгч ажиллуулж, «Амжилттай» гэж мэдэгдсэн |
| Smoke | 2026-12-24 | Хэрэглэгч ажиллуулж, «Амжилттай» гэж мэдэгдсэн (алхам тус бүрийн үр дүнг тусад нь бичээгүй) |
