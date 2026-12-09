# Production: RM-07 Batch 1 — 16 гол хүснэгтэд RLS (SQL)

**Эх сурвалж:** PR #23 (`749122a`) + CI засвар `8d6ec4d`, e2e тестийн засвар PR #24 (`81fea35`). `DEPLOYMENT.md` «RLS 3-р шат», D-52, `research/RLS_STAGE3_SPIKE.md`.
**Гүйцэтгэгч:** хэрэглэгч. Claude production-д хүрэхгүй — команд бэлдэж, гаралтыг хянаж, дараагийн алхмыг зөвшөөрнө, доорх «Гүйцэтгэлийн тэмдэглэл»-ийг бөглөнө.

**Хүрээ:** зөвхөн SQL — `docs/improvement/migrations/rm07-batch1-rls.sql`. Image, env, schema өөрчлөгдөхгүй. Downtime байхгүй; 16 хүснэгтэд түр ACCESS EXCLUSIVE түгжээ авна (миллисекунд).
Хүснэгтүүд: `unit_types, org_units, positions, tasks, task_extension_requests, meetings, meeting_assignments, meeting_assignment_targets, shift_types, position_shift_types, position_allowed_shift_types, employee_shift_settings, monthly_schedules, schedule_entries, announcements, public_holidays`.

## Яагаад image шинэчлэх шаардлагагүй
- Production-д Step 0-ийн image (`latest` = `2e08c39c`, код `a869fd5`) ажиллаж байгаа. Энэ image query бүрийг хүсэлтийн байгууллагын pool руу (`app.org_id` startup параметр) чиглүүлдэг — RLS policy үүн дээр тулгуурлана.
- `a869fd5..81fea35`-ийн runtime ялгаа нь үйлдлийн хувьд ижил:
  - drizzle schema-д policy-г тунхагласан (`orgIsolation()`) — runtime-д нөлөөгүй;
  - `createDefaultHolidaysForOrg`-ийн параметрийн дараалал өөрчлөгдсөн — хуучин image ч байгууллага үүсгэхдээ `withOrg` tx дамжуулдаг.
- Хүсэлтийн гаднах код (timer, instrumentation) эдгээр хүснэгтэд хүрдэггүй (`tests/unit/rls-outside-request.test.ts`). Super-admin нь owner pool-оор явдаг тул нөлөөлөхгүй.
- Image-ийг дараагийн ердийн deploy-оор `master` болгоход хангалттай.

## ⚠ Анхаарах
- **Batch 1-ийн дараа `DB_ORG_ROUTING=0` нь буцаах арга БИШ.** Routing унтарвал app role эдгээр хүснэгтээс 0 мөр харж, бүтэц, даалгавар, хуваарь хоосон болно. Буцаахдаа **эхлээд** `rm07-batch1-rls-rollback.sql`-ийг ажиллуулна (доор «Буцаах»).
- Production ба dev нэг хавтас `D:\taskflow` — эхлээд **`master`** checkout (SQL файлууд, шалгах скрипт).
- `npx tsx scripts/...` нь `.env` (dev :5434)-ийг уншина. Энэ журамд tsx скрипт хэрэггүй — бүгд `docker exec … psql`.
- Шалгах скрипт owner (superuser `taskflow`)-оор ажиллаж, `SET LOCAL ROLE taskflow_app`-аар апп-ын харахыг дуурайна. Бүхэлдээ `BEGIN … ROLLBACK` дотор — юу ч бичихгүй.

## Үе 0 — урьдчилсан нөхцөл (зөвхөн уншина, апп ажиллаж байхад)
| # | Алхам | Команд | Шалгуур |
|---|---|---|---|
| P0.1 | Код | `git switch master && git pull --ff-only && git log --oneline -1` | `81fea35` эсвэл түүнээс хойш |
| P0.2 | Image | `docker images taskflow-app --format '{{.Tag}} {{.ID}} {{.CreatedAt}}'` | `latest` = `2e08c39c` (Step 0) |
| P0.3 | Routing асаалттай, app role-тэй | `docker exec taskflow-app sh -c 'echo "routing=${DB_ORG_ROUTING:-on}"; test -n "$DATABASE_URL_APP" && echo app_url=set'` | `routing=on` (эсвэл `1`), `app_url=set`. **`routing=0` бол зогсоно** |
| P0.4 | Лог | `docker compose --env-file .env.production logs --tail 500 app \| grep -cE "DATABASE_URL_APP is not set\|row-level security"` | **0** |
| P0.5 | DB төлөв | `docker exec -i taskflow-db psql -U taskflow -d taskflow -X -v ON_ERROR_STOP=1 < scripts/prod-status-check-rm07.sql` | 1-р хэсэг: 16 мөр бүгд `f / f / -`, **`null_org` бүгд 0**; 2-р хэсэг: бүгд `t`. (3, 4-р хэсэг RLS-гүй үед утгагүй) |
| P0.6 | Дискний зай | `docker system df`; C: дээр сул зай | backup-д хангалттай (C: ≥ 5 GB) |
| P0.7 | Цонх | — | ачаалал багатай үе (~20 мин; downtime байхгүй) |

**`null_org` > 0 бол зогсоно:** тэр мөрүүд RLS-ийн дараа хэнд ч харагдахгүй болно — эхлээд мөр бүрийг шалгаж, эзэмшигч байгууллагыг тогтоох эсвэл устгах шийдвэр гаргана.

## Үе 1 — цонх
| # | Алхам | Команд | Шалгуур |
|---|---|---|---|
| W1 | Backup | `powershell -ExecutionPolicy Bypass -File scripts/backup-db.ps1` | `tail -3 backups/backup.log` — БҮГД АМЖИЛТТАЙ |
| W2 | SQL (lock_timeout 5 с) | `MSYS_NO_PATHCONV=1 docker exec -i -e PGOPTIONS="-c lock_timeout=5s" taskflow-db psql -U taskflow -d taskflow -X -v ON_ERROR_STOP=1 < docs/improvement/migrations/rm07-batch1-rls.sql` | `BEGIN`, `DO`, `COMMIT`. «policy … does not exist, skipping» NOTICE хэвийн. `lock timeout` гарвал бүх зүйл буцсан — хэдэн секундын дараа дахин ажиллуулна |
| W3 | DB төлөв | P0.5-ын команд | 1: бүгд `t / t / org_isolation`; 3: **`mismatches` = 0**, `owner_rows` = `app_rows`; 4: бүгд **0** |
| W4 | Техник шалгалт | `curl -s http://localhost:3000/api/health`; `docker compose --env-file .env.production logs --since 10m app \| grep -E '"level":"error"\|row-level security\|42501\|permission denied'` | `{"status":"ok"}`; grep **хоосон** |
| W5 | Smoke (хэрэглэгч) | доорх жагсаалт | бүгд OK. Хоосон жагсаалт эсвэл «хадгалж чадсангүй» → **Буцаах** |
| W6 | Ажиглалт | 2 цаг, дараа нь 24 цагийн дараа W4-ийн grep (`--since 2h` / `--since 24h`) | алдаа 0 |

### W5 smoke жагсаалт
Энгийн байгууллагын хэрэглэгч (org-admin) — бүх зүйл **хоосон биш** харагдах ёстой, нэг бичилт хийнэ:
- **Бүтэц:** `/units` мод (нэгжийн төрөл), `/positions`; нэгжийн нэрийг засаад буцаах.
- **Даалгавар:** `/tasks` жагсаалт (миний / өгсөн / нэгжийн); шинэ даалгавар үүсгэх → ахиц оруулах; даалгаврын хуудсанд хугацаа сунгах хүсэлт (`task_extension_requests`).
- **Хурал:** `/meetings` жагсаалт + нэг хурал нээх; үүрэг нэмэх (хариуцагчтай).
- **Хуваарь:** `/work-schedule` — сарын хуваарь (`monthly_schedules`, `schedule_entries`) нээх, нэг нүд засах; цагийн төрлүүд (`shift_types`), албан тушаалын зөвшөөрөгдсөн цаг.
- **Зарлал:** `/announcements` жагсаалт; шинэ зарлал нийтлэх (дараа нь устгаж болно).
- **Амралт / баяр:** `/leave` — баярын өдрийн tab (`public_holidays`) хоосон биш; амралт хүсэхэд өдрийн тоо баярыг хасаж тооцогдох.
- **Ажилтан:** `/my-schedule`, dashboard-ийн даалгаврын тоо, хугацаа хэтэрсэн даалгаврын цонх.

Энгийн ажилтан: dashboard, өөрт оноогдсон даалгавар, «Миний хуваарь», хурлын үүргээ нээх.
Super-admin: байгууллагын жагсаалт; `?org=`-оор нэг байгууллагын бүтэц / даалгавар (owner pool — өөрчлөгдөхгүй байх ёстой).
Шинэ байгууллага **үүсгэхгүй** (бодит өгөгдөл үүснэ); энэ зам CI / e2e-ээр шалгагдсан.

## Буцаах (секундэд, image / env өөрчлөхгүй)
```bash
MSYS_NO_PATHCONV=1 docker exec -i -e PGOPTIONS="-c lock_timeout=5s" taskflow-db psql -U taskflow -d taskflow -X -v ON_ERROR_STOP=1 < docs/improvement/migrations/rm07-batch1-rls-rollback.sql
```
- Шалгуур: P0.5-ын команд → 1-р хэсэг бүгд `f / f / -`. Апп-ыг restart хийх шаардлагагүй.
- Дараа нь шалтгааныг олж (лог, smoke-ийн хуудас), засвар merge хийсний дараа W2-оос дахин эхэлнэ (SQL идемпотент).
- Image-ийн буцаалт (`pre-rm07-0`) зөвхөн Step 0-ийн асуудалд — Batch 1-ийн rollback SQL-ийг **эхлээд** ажиллуулахгүйгээр бүү хий.

## Гүйцэтгэлийн тэмдэглэл
| Алхам | Огноо / цаг | Үр дүн |
|---|---|---|
| P0.1–P0.7 | 2026-12-09 | ✅ `master` `64e844d`; `latest` = `2e08c39c` (`pre-rm07-0` = `785476e2` хэвээр); `routing=on`, `app_url=set`; логт 0; 16 хүснэгт `f/f/-`, `null_org` бүгд 0, эрх бүгд `t`; 2 байгууллага, owner нийт 726 мөр (tasks / meetings / сунгалт **0** — smoke-д хоосон байх нь хэвийн; хуваарь, зарлал зөвхөн «TaskFlow Demo»-д); C: 6.9 GB сул (98%) |
| W1 Backup | 2026-12-09 07:42 | ✅ `taskflow_20261209_0742.dump` (3946 KB) + uploads, public_uploads — БҮГД АМЖИЛТТАЙ |
| W2 SQL | 2026-12-09 ~07:43 | ✅ `BEGIN` / 16 NOTICE / `DO` / `COMMIT` |
| W3 DB төлөв | 2026-12-09 | ✅ 16 × `t/t/org_isolation`; mismatches 0 (726 = 726); org-гүй үед 0 |
| W4 Техник | 2026-12-09 | ✅ `{"status":"ok"}`; логт алдаа алга |
| ↩ Санамсаргүй rollback | 2026-12-09 | ⚠ буцаах командыг санамсаргүй ажиллуулсан (`COMMIT`) → RLS унтарсан; өгөгдөл хөндөгдөөгүй. W2/W3-ыг дахин хийнэ |
| W2/W3 дахин | 2026-12-09 | ✅ `COMMIT`; 16 × `t/t/org_isolation`; mismatches 0 (726 = 726); org-гүй үед 0 — **Batch 1 production-д асаалттай** |
| W5 Smoke | 2026-12-09 | ✅ хэрэглэгч шалгасан — бүгд хэвийн (Автотээвр: уншилт; TaskFlow Demo: уншилт + бичилт; super-admin `?org=`); логт (`--since 30m`) алдаа алга |
| W6 2 ц / 24 ц | | |

Дараа нь: `PROGRESS.md`-ийн RM-07 хэсэгт «Batch 1 production-д хэрэгжсэн (огноо)», `DEPLOYMENT.md`-ийн Batch 1 хэсэгт тэмдэглэнэ; Batch 2-ийн хүснэгтийн жагсаалтыг гаргана.
