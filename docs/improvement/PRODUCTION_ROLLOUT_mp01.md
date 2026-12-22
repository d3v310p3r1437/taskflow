# Production: MP-01 — Ирц / цаг бүртгэл (SQL + image + эрх)

**Эх сурвалж:** branch `improve/mp01-attendance`. Spec: `docs/improvement/MP01_ATTENDANCE_DESIGN.md`.
**Гүйцэтгэгч:** хэрэглэгч (Git Bash). Claude production-д хүрэхгүй: команд бэлдэж, гаралтыг хянаж, «Гүйцэтгэлийн тэмдэглэл»-ийг бөглөнө.

**Хүрээ:** 5 шинэ хүснэгт (`attendance_settings`, `attendance_punches`, `attendance_device_users`, `attendance_import_batches`, `attendance_corrections`) + RLS (FORCE), `organization_modules.module_key` CHECK-д `attendance` нэмнэ, 3 шинэ эрх (`attendance:manage`, `attendance:manage:unit`, `attendance:kiosk`), шинэ dependency `qrcode` (image build `npm ci` — хэвийн). Env өөрчлөгдөхгүй.

**Анхаар — модуль анхдагчаар АСААЛТТАЙ** (мөр байхгүй = асаалттай, RM-23). Image гарсан даруйд «Ирц» бүх байгууллагад sidebar-т харагдана. Хүсээгүй байгууллагыг **image-ээс ӨМНӨ** (S4) унтраана: SQL (S2) CHECK-ийг шинэчилсний дараа, хуучин image ажиллаж байхад `organization_modules`-д `is_enabled=false` мөр нэмэхэд аюулгүй (хуучин код `attendance` түлхүүрийг үл тооцно). Image-ийн дараа унтраавал хэрэглэгчид завсарлагатайгаар харна, тиймээс S4 нь илүү аюулгүй. Бүгдэд нь асаахыг хүсвэл S4-ийг алгасна.

## Дараалал
**Backup → SQL → (S4 унтраалт) → image → `backfill-permissions` → шалгалт.** SQL заавал image-ээс өмнө (CHECK солих, шинэ код хүснэгтийг уншина).

- Production DB нь `taskflow-db` контейнер (127.0.0.1:5432). Dev `.env` хэзээ ч 5432 руу заахгүй.
- `master`-ийг checkout хийсний дараа ажиллуулна.
- **Эрхийн анхааруулга:** анхдагчаар зөвхөн **org-admin** (ба super-admin) attendance эрхтэй. ХН / менежерийн дүрүүдэд `attendance:manage` (эсвэл `attendance:manage:unit`) эрхийг байгууллага өөрөө `/roles`-оос ононо. Энгийн ажилтан эрхгүйгээр өөрийгөө бүртгэж, өөрийн ирцийг харна. QR дэлгэцэнд `attendance:kiosk` хэрэгтэй.

## Үе 0: урьдчилсан нөхцөл (зөвхөн уншина)
| # | Алхам | Команд | Шалгуур |
|---|---|---|---|
| P0.1 | Код | `git switch master && git pull --ff-only && git log --oneline -1` | MP-01 merge commit эсвэл түүнээс хойших |
| P0.2 | Лог | `docker compose --env-file .env.production logs --since 2h app \| grep -cE '"level":"error"\|row-level security\|42501'` | **0** |
| P0.3 | Live тэмцээн | `docker exec taskflow-db psql -U taskflow -d taskflow -Atc "select status, count(*) from live_sessions where status in ('active','question_result') group by 1"` | Хоосон (image restart tick-ийг тасалдуулна) |
| P0.4 | Диск | `docker system df`; C: дээрх сул зай | C: ≥ 5 GB |
| P0.5 | RM-23 бий | `docker exec taskflow-db psql -U taskflow -d taskflow -Atc "select to_regclass('organization_modules')"` | `organization_modules` |
| P0.6 | (мэдээлэл) `attendance` авто метрик ашигладаг KPI / OKR | `docker exec taskflow-db psql -U taskflow -d taskflow -Atc "select 'kpi', o.slug, count(*) from kpi_definitions k join organizations o on o.id=k.organization_id where k.is_active and k.source='auto' and k.auto_metric='attendance' group by 2 union all select 'okr', o.slug, count(*) from okr_key_results r join organizations o on o.id=r.organization_id where r.source='auto' and r.auto_metric='attendance' group by 2"` | Жагсаалт зөвхөн мэдээлэлд. R11: бодит ирцийг зөвхөн үечлэлийн эхлэл нь байгууллагын эхний `attendance_punches` (UB огноо)-оос хойш байх үед ашиглана; өмнөх үечлэл болон punch огт байхгүй байгууллага хуучин хуваарийн тоогоор тооцогдоно (go-live-ийн дараа түүхэн утга буурахгүй). |

## Үе 1: SQL
| # | Алхам | Команд | Шалгуур |
|---|---|---|---|
| S1 | Backup | `powershell -ExecutionPolicy Bypass -File scripts/backup-db.ps1` | БҮГД АМЖИЛТТАЙ |
| S2 | SQL | `MSYS_NO_PATHCONV=1 docker exec -i -e PGOPTIONS="-c lock_timeout=5s" taskflow-db psql -U taskflow -d taskflow -X -v ON_ERROR_STOP=1 < docs/improvement/migrations/mp01-attendance.sql` | `BEGIN` … `COMMIT` (idempotent, дахин ажиллуулж болно) |
| S3 | Шалгалт | `docker exec taskflow-db psql -U taskflow -d taskflow -Atc "select (select count(*) from pg_class where relname like 'attendance\_%' and relkind='r' and relrowsecurity and relforcerowsecurity), (select count(*) from organization_modules where module_key='attendance')"` | `5\|0` |
| S3b | CHECK нэр | `docker exec taskflow-db psql -U taskflow -d taskflow -Atc "select conname from pg_constraint where conname like 'organization_modules_module_key_check%'"` | Зөвхөн `organization_modules_module_key_check_48174f4c` (өөр нэр үлдсэн бол хуучин CHECK-ийг устга) |
| S4 | (заавал биш) Модулийг тодорхой байгууллагад унтраах | `docker exec taskflow-db psql -U taskflow -d taskflow -v ON_ERROR_STOP=1 -c "insert into organization_modules (organization_id, module_key, is_enabled) select id, 'attendance', false from organizations where slug in ('<slug1>','<slug2>') on conflict (organization_id, module_key) do update set is_enabled=false, updated_at=now()"` | `INSERT 0 N` (N = сонгосон байгууллагын тоо). Superuser-ээр ажиллаж RLS-ийг тойрно |

## Үе 2: image
| # | Алхам | Команд | Шалгуур |
|---|---|---|---|
| I1 | Tag | `docker tag taskflow-app:latest taskflow-app:pre-mp01` | |
| I2 | Build + асаах | `docker compose --env-file .env.production build --pull app && docker compose --env-file .env.production up -d` | `docker compose ps`: healthy (build-д `npm ci` `qrcode`-ыг суулгана) |
| I3 | Техник | `curl -s http://localhost:3000/api/health`; I2-ын лог grep (P0.2) | `{"status":"ok"}`; grep хоосон |

## Үе 3: эрх
| # | Алхам | Команд | Шалгуур |
|---|---|---|---|
| B1a | Dry-run | `npx tsx scripts/dry-run/rbac-catalog-sync.ts` (production DB-ийн `DATABASE_URL`-тэй, оператор өөрөө) | Нэмэгдэх: `attendance:manage`, `attendance:manage:unit`, `attendance:kiosk` → org-admin (+ super-admin). Өөр өөрчлөлт БАЙХГҮЙ |
| B1b | Apply | `npx tsx scripts/backfill-permissions.ts` | `✅ Хэрэгжлээ`; дахин ажиллуулбал «өөрчлөлт алга» |

## Үе 4: шалгалт (smoke)
- Org-admin: sidebar-д «Ирц» харагдана; `/dashboard`-ын «Өнөөдрийн ирц» картын «Ирлээ» товч (2026-12-22-ны image-д `/attendance` дээр товч байхгүй) → бүртгэл хадгалагдаж төлөв харагдана; 60 секунд дотор дахин дарвал татгалзана.
- `/attendance/settings` нээгдэж хадгалагдана (анхдагч 09:00–18:00, Да–Ба). `/attendance/kiosk` QR дэлгэц 25 секунд тутам шинэчлэгдэнэ; утсаар уншуулахад бүртгэгдэнэ.
- `/attendance/import`: жижиг CSV → урьдчилан харах → хадгалах; **ижил файлыг дахин** оруулбал шинэ мөр 0.
- `/attendance/report` сарын табель + Excel татах (`/api/attendance/export`).
- Энгийн ажилтан: `/attendance` өөрийн ирцийг харна; `/attendance/settings`, `/attendance/report` → `/forbidden`.
- Унтраасан (S4) байгууллага: sidebar-д «Ирц» алга, `/attendance` → `/module-disabled`; бусад байгууллага өөрчлөгдөөгүй.
- KPI: ирцийн модуль асаалттай байгууллагад `attendance` автомат метрик бодит ирсэн өдрөөр (зөвхөн эхний бүртгэлээс хойш эхэлсэн үечлэлд — R11; go-live болсон сар хуваарийн тоогоор хэвээр харагдах нь хэвийн), унтраалттайд хуваарьт өдрөөр.
- Лог (P0.2) 2 цагийн дараа 0.

## Мэдэгдэж буй хязгаарлалт
- Нэвтрээгүй үед QR уншуулбал токен алдагдана (proxy query-г хаяж, `/login` redirect-ийг үл тооцдог) — эхлээд нэвтэрч, дараа нь QR-ыг дахин уншуулна.
- ~60 секундийн дотор дамжуулсан QR-ыг ижил байгууллагын өөр нэвтэрсэн ажилтан ашиглаж чадна (2-р шат: GPS/IP шалгалт).
- Засварыг батлахад `source=correction` бүртгэл үүсэхгүй: ачаалагч (loader) батлагдсан засварыг өдрийн ирсэн/явсан цагт шууд хэрэглэнэ.
- Унтраалттай модулийн мэдэгдэж буй хязгаарлалтууд `PRODUCTION_ROLLOUT_rm23.md`-тэй ижил.

## Буцаах
Дараалал нь эсрэгээрээ: **ЭХЛЭЭД image, дараа нь SQL**.
1. Image: `docker tag taskflow-app:pre-mp01 taskflow-app:latest && docker compose --env-file .env.production up -d`. Хүснэгтүүд хэвээр үлдэж, хуучин image тэднийг мэдэхгүй — аюулгүй. Энэ нь ихэвчлэн хангалттай.
2. SQL-ийг бүр буцаах (зөвхөн хуучин image ажиллаж байхад; ирцийн өгөгдөл устна — өмнө нь backup): `docs/improvement/migrations/mp01-attendance.sql`-ийн толгойн «Rollback» блок. **Эхний мөр нь заавал** `DELETE FROM organization_modules WHERE module_key='attendance'` — үгүй бол хуучин CHECK нэмэхэд `attendance` мөр зөрчиж алдаа өгнө. Дараа нь 5 хүснэгтийг DROP, CHECK-ийг хуучнаар сольно.
3. Эрх (`attendance:*`) хэвээр үлдэж болно (хуучин код үл тооцно).

## Гүйцэтгэлийн тэмдэглэл
| Алхам | Огноо / цаг | Үр дүн |
|---|---|---|
| P0 | 2026-12-22 | live тэмцээн байхгүй, C: 5.4 GB, `NEXT_PUBLIC_APP_URL` LAN хаяг |
| S1–S3 SQL | 2026-12-22 15:36 | backup OK; COMMIT; `5\|0`; CHECK зөвхөн `_48174f4c` |
| S4 унтраалт | — | алгассан: бүх байгууллагад асаалттай (хэрэглэгчийн шийдвэр) |
| I1–I3 image | 2026-12-22 | tag `pre-mp01`; healthy; health ok; лог 0 |
| B1 backfill | 2026-12-22 | 3 эрх → org-admin ×2, super-admin; дахин ажиллуулахад өөрчлөлтгүй |
| Smoke | 2026-12-22 | OK (хэрэглэгч); dashboard-ын «Ирлээ» товчны шалгалт тусад нь баталгаажаагүй |

**Үлдсэн:** 2 цагийн дараа P0.2 лог = 0; 1–2 өдрийн дараа `docker image rm taskflow-app:pre-mp01`.
