# Production: RM-07 Batch 3b — identity хүснэгтүүдэд RLS (image + SQL)

**Эх сурвалж:** PR #31, merge commit `8bef8c7`. `DEPLOYMENT.md`-ийн «RLS 3-р шат» хэсэг, D-52, `PRODUCTION_ROLLOUT_rm07-batch2.md`.
**Гүйцэтгэгч:** хэрэглэгч. Claude production-д хүрэхгүй: команд бэлдэж, гаралтыг хянаж, дараагийн алхмыг зөвшөөрөөд «Гүйцэтгэлийн тэмдэглэл»-ийг бөглөнө.

**Хүрээ:** эхлээд **image**, дараа нь **SQL** (`docs/improvement/migrations/rm07-batch3b-rls.sql`). Env болон баганын schema өөрчлөгдөхгүй.
- Image солих үед апп хэдэн секунд restart хийнэ.
- SQL ажиллахад 9 хүснэгтэд миллисекундын ACCESS EXCLUSIVE түгжээ авна.

| Хүснэгт | Policy |
|---|---|
| `users` | `organization_id = app.org_id` (зөвхөн энэ — өөр хүснэгт заавал policy рекурс болно) |
| `organizations` | `id = app.org_id` |
| `sessions`, `accounts` | хэрэглэгч нь харагдвал (`EXISTS users`). 8b-ийн column grant хэвээр |
| `role_permissions` | Унших: role харагдвал (системийн role-ууд орно). Бичих: зөвхөн өөрийн байгууллагын role |
| `conversation_members`, `announcement_targets/reads/reactions` (3a) | Бичихэд хэрэглэгч нь өөрийн байгууллагынх байх шалгалт нэмэгдэнэ (FK нь RLS-гүй шалгагддаг) |

`permissions` (нийтийн каталог) ба `verifications` (зөвхөн Better-Auth) RLS-гүй үлдэнэ.

## Яагаад эхлээд image хийх ёстой вэ
Нэвтрэх хүсэлтэд session хараахан байхгүй тул routed `db` байгууллагагүй pool руу очно. Хуучин image-ээр RLS асаавал:

| Газар (`src/lib/auth/server.ts`) | Хуучин image + RLS үед | Batch 3b image |
|---|---|---|
| Sign-in before-hook: идэвхгүй хэрэглэгч / байгууллага | `users` хоосон харагдаж шалгалт **алгасагдана** — идэвхгүй болгосон хүн нэвтэрнэ | `dbSystem` |
| `registerSignInAttempt` (lockout, D-26) | Буруу нууц үгийг тоолохгүй — lockout ажиллахгүй | `dbSystem` |
| `session.create` after-hook | `last_login_at` шинэчлэгдэхгүй, тоолуур цэвэрлэгдэхгүй | `dbSystem` |
| Амжилтгүй нэвтрэлт / гарах audit | Бичигдэхгүй | `dbSystem` |

Шинэ image RLS-гүй үед ч зөв ажиллана. Тиймээс image → (smoke) → SQL дараалал аюулгүй, эсрэг дараалал нь **аюулгүй байдлын** хамгаалалтыг алдагдуулна.

## ⚠ Анхаарах
- **`DB_ORG_ROUTING=0` нь буцаах арга БИШ:** бүх RLS хүснэгт (одоо `users` ч) хоосон харагдана — хэн ч нэвтэрч ажиллаж чадахгүй. Эхлээд rollback SQL.
- Production ба dev нэг `D:\taskflow` хавтсанд байдаг тул эхлээд **`master`**-ийг checkout хийнэ.
- Super-admin owner pool-оор явдаг тул түүний харагдац өөрчлөгдөхгүй. Smoke-ыг **org-admin болон энгийн ажилтнаар** заавал хийнэ.
- Шалгах скрипт `scripts/prod-status-check-rm07.sql` бүх batch-ийг харуулна. `role_permissions`-д `null_org` = системийн role-ийн эрхийн тоо — **зогсох шалгуур биш** (`shared`). 2-р хэсэгт `sessions` ins/upd = f, `accounts` del = f нь 8b-ийн grant-ын дагуу хэвийн.

## Үе 0: урьдчилсан нөхцөл (зөвхөн уншина)
| # | Алхам | Команд | Шалгуур |
|---|---|---|---|
| P0.1 | Код | `git switch master && git pull --ff-only && git log --oneline -1` | Batch 3b-ийн merge commit эсвэл түүнээс хойших |
| P0.2 | Лог | `docker compose --env-file .env.production logs --since 2h app \| grep -cE '"level":"error"\|row-level security\|42501'` | **0** |
| P0.3 | Routing | `docker exec taskflow-app sh -c 'echo "routing=${DB_ORG_ROUTING:-on}"; test -n "$DATABASE_URL_APP" && echo app_url=set'` | `routing=on`, `app_url=set` |
| P0.4 | DB төлөв | `docker exec -i taskflow-db psql -U taskflow -d taskflow -X -v ON_ERROR_STOP=1 < scripts/prod-status-check-rm07.sql` | 1: batch 1/2/3a `t/t/org_isolation`; batch `3b` 5 мөр `f/f/-`, `null_org` 0 (`role_permissions`-аас бусад). **1b, 1c бүгд 0**. 2: `t` (дээрх 3 үл хамаарах) |
| P0.5 | Live тэмцээн | `docker exec taskflow-db psql -U taskflow -d taskflow -Atc "select status, count(*) from live_sessions where status in ('active','question_result') group by 1"` | Хоосон (image restart tick-ийг тасалдуулна) |
| P0.6 | Диск | `docker system df`; C: дээрх сул зай | C: ≥ 5 GB |

**1c > 0 бол зогсоно:** өөр байгууллагын хэрэглэгчтэй чатын гишүүн / зарлалын мөр — SQL-ийн дараа тэр мөрийг хөндөх update унана. Эхлээд шалгаж засна.

## Үе 1: image
| # | Алхам | Команд | Шалгуур |
|---|---|---|---|
| I1 | Backup + tag | `powershell -ExecutionPolicy Bypass -File scripts/backup-db.ps1`; `docker tag taskflow-app:latest taskflow-app:pre-rm07-3b` | backup.log: БҮГД АМЖИЛТТАЙ |
| I2 | Build + асаах | `docker compose --env-file .env.production build --pull app && docker compose --env-file .env.production up -d` | `docker compose ps`: healthy |
| I3 | Техник | `curl -s http://localhost:3000/api/health`; `docker compose --env-file .env.production logs --since 10m app \| grep -E '"level":"error"\|row-level security\|42501'` | `{"status":"ok"}`; grep хоосон |
| I4 | Smoke (RLS-гүй) | нэвтрэх / гарах; буруу нууц үг нэг удаа | Хэвийн |

## Үе 2: SQL
| # | Алхам | Команд | Шалгуур |
|---|---|---|---|
| W1 | Backup | `powershell -ExecutionPolicy Bypass -File scripts/backup-db.ps1` | БҮГД АМЖИЛТТАЙ |
| W2 | SQL | `MSYS_NO_PATHCONV=1 docker exec -i -e PGOPTIONS="-c lock_timeout=5s" taskflow-db psql -U taskflow -d taskflow -X -v ON_ERROR_STOP=1 < docs/improvement/migrations/rm07-batch3b-rls.sql` | `BEGIN` … `COMMIT`. «does not exist, skipping» NOTICE хэвийн. `lock timeout` → бүгд буцсан, дахин ажиллуулна |
| W3 | DB төлөв | P0.4-ийн команд | 1: бүх batch `t/t/org_isolation` (`role_permissions`: `org_isolation_read,org_isolation_write`). 3: batch бүрт **`mismatches` = 0**. 4: `app_n` = `expected` (зөвхөн `role_permissions` > 0) |
| W4 | Техник | I3-ын команд | grep хоосон |
| W5 | Smoke | доорх жагсаалт | Бүгд OK. Нэвтэрч чадахгүй / хоосон жагсаалт / «хадгалж чадсангүй» → **Буцаах** (тусад нь өгнө) |
| W6 | Ажиглалт | 2 цагийн дараа W4 (`--since 2h`) | Алдаа 0 |

### W5 smoke жагсаалт
**Нэвтрэлт (хамгийн чухал):**
- Org-admin болон энгийн ажилтан нэвтэрч, гарна.
- Идэвхгүй хэрэглэгч (байгаа бол) нэвтэрч **чадахгүй**.
- Нэг тест хэрэглэгчээр буруу нууц үг 1 удаа → `users.failed_login_count` 1 болно; зөв нууц үгээр нэвтрэхэд 0 болж `last_login_at` шинэчлэгдэнэ:
  `docker exec taskflow-db psql -U taskflow -d taskflow -Atc "select failed_login_count, last_login_at from users where email = '<имэйл>'"`

**Org-admin:**
- Ажилтны жагсаалт, нэг ажилтны профайл; хэрэглэгчийн нэр header-т, avatar.
- Шинэ хэрэглэгч үүсгэх (нууц үгтэй) → тэр хэрэглэгчээр нэвтрэх. Нууц үг reset хийх.
- Role-ийн эрх засах (өөрийн байгууллагын role) → хадгалагдана. Системийн role байвал засах боломжгүй хэвээр.
- Байгууллагын тохиргоо (нэр, лого, брэнд өнгө) харагдаж, хадгалагдана; брэнд өнгө layout-д.
- Чат: шинэ харилцан яриа эхлүүлэх (гишүүн нэмэх); зарлал нээх (уншсан), reaction; нэгж/хүнд чиглэсэн зарлал.
- Хэрэглэгчийг идэвхгүй болгох → тэр хүний session дуусна (дараагийн хүсэлтээр /login).

**Энгийн ажилтан:** dashboard, өөрийн профайл, чат, зарлал, даалгавар.
**Super-admin:** байгууллагын жагсаалт, `?org=`-оор ажилтны жагсаалт (owner pool — өөрчлөгдөхгүй).

## Гүйцэтгэлийн тэмдэглэл
| Алхам | Огноо / цаг | Үр дүн |
|---|---|---|
| P0.1–P0.6 | 2026-12-09 | `8bef8c7`; лог 0 (3a-гийн W6 хаагдсан); routing=on, app_url=set; batch 1/2/3a `t/t/org_isolation`, зөрүү 0; 3b 5 × `f/f/-`, `null_org` 0 (`role_permissions` 79 = системийн role); 1b, 1c = 0; идэвхтэй live тэмцээн алга. Build cache 3.2 GB цэвэрлэсэн |
| I1–I3 image | 2026-12-09 23:19–23:26 | ✅ backup `taskflow_20261209_2319.dump` (4028 KB) + uploads; `pre-rm07-3b` = `059e0228`; build 196 с (Better-Auth secret/baseURL WARN, `/quiz` dynamic мөр build үед хэвийн); `{"status":"ok"}`, лог хоосон |
| I4 smoke | 2026-12-09 | ✅ нэвтрэх / гарах хэвийн |
| W1 Backup | 2026-12-09 23:27 | ✅ `taskflow_20261209_2327.dump` (4028 KB) + uploads, БҮГД АМЖИЛТТАЙ |
| W2 SQL | 2026-12-09 ~23:28 | ✅ `BEGIN` … `COMMIT`, NOTICE-ууд хэвийн |
| W3 DB төлөв | 2026-12-09 | ✅ 102 хүснэгт `t/t`; зөрүү 0 (batch 1: 726, 2: 60 145, 3a: 174, 3b: 614); org-гүй үед бүгд 0, `role_permissions` 79 = expected. **RM-07 бүх batch production-д асаалттай** |
| W4–W5 | 2026-12-09 | ✅ health ok, лог хоосон. RLS-ийн дараах нэвтрэлт (23:30) `last_login_at` шинэчлэгдэж, `failed_login_count` 0. Smoke (ажилтан, хэрэглэгч үүсгэх, role, тохиргоо, чат, зарлал, super-admin) бүгд OK (хэрэглэгч) |
| W6 2 ц | | |

---

## Буцаах
Буцаах командуудыг цонхны үеэр **тусад нь** өгнө (бусад алхмын хамт хуулахаас сэргийлж). Файл: `docs/improvement/migrations/rm07-batch3b-rls-rollback.sql` — секундэд, image/env өөрчлөхгүй, өгөгдөл хөндөхгүй; batch 1, 2, 3a-гийн бусад хүснэгтэд хүрэхгүй (4 хүүхэд хүснэгт 3a-гийн policy руугаа буцна). Batch 3b image RLS-гүй үед ч зөв ажиллах тул үлдэж болно. Шалгуур: P0.4 → batch `3b` бүгд `f/f/-`.

**Image (зөвхөн I-шатанд, SQL-ээс ӨМНӨ асуудал гарвал):** `pre-rm07-3b` tag руу буцаана. ⚠ SQL аль хэдийн ажилласан бол **эхлээд** SQL-ийг буцаана: хуучин image + 3b RLS = идэвхгүй хэрэглэгч ба lockout-ийн шалгалт алгасагдана.
