# Production: 8b үе шатыг гаргах дараалал (RLS 2-р шат, auth баганын эрх, uploads)

**Эх сурвалж:** PR #8 (`b6b39e8`, merge 2026-11-27), `DEPLOYMENT.md` «8b», `PR_phase-8b.md`.
**Гүйцэтгэгч:** хэрэглэгч. Claude production-д хүрэхгүй — команд бэлдэж, гаралтыг хянаж, дараагийн алхмыг зөвшөөрнө, доорх «Гүйцэтгэлийн тэмдэглэл»-ийг бөглөнө.

**Одоогийн байдал (2026-11-27, нотолгоо — `docker images`):** `taskflow-app:latest` = `eabd911e` (2026-11-26 12:25, PR #7 quiz засвар); `pre-phase8` = 4-р үе шатны image (5→8a цонхны W2); `pre-quizfix` = `919d4f0e` (2026-11-25 21:55). → 5–8a-гийн код production-д. 8a-гийн DB SQL хэрэглэгдсэн эсэхийг **P0.2**-оор баталгаажуулна (таамаглахгүй).

## Яагаад дараалал чухал
| Алхам | Image-ээс | Шалтгаан |
|---|---|---|
| `phase8b-uploads.sql` | **өмнө** | шинэ код upload бүрийг `uploads`-д бүртгэнэ — хүснэгтгүй бол файл хуулах бүтэлгүйтнэ. Хуучин код энэ хүснэгтийг огт ашигладаггүй |
| `phase8b-rls.sql` | **дараа** | хуучин код ХН-ийн хүснэгтэд org контекстгүй хандана → 0 мөр (ХН хоосон харагдана) |
| `phase8b-auth-grants.sql` | **дараа** | хуучин кодын Better-Auth app role-оор нууц үгийн hash уншина → нэвтрэлт эвдэрнэ |

## Анхаарах онцлог (энэ сервер)
- Production ба dev нэг хавтас `D:\taskflow` — build-ийн өмнө **`master`** checkout.
- `npx tsx scripts/...` нь `.env` (dev :5434)-ийг уншина. Production-д Git Bash-д нэг удаа
  `export PROD_URL='postgresql://taskflow:<нууц үг>@127.0.0.1:5432/taskflow'` — нууц үгийг Claude-д бүү үзүүл.
- psql: `docker exec -i taskflow-db psql -U taskflow -d taskflow -v ON_ERROR_STOP=1 < <файл>`.
- Хэрэглэгчийн файлууд docker volume `taskflow_taskflow_uploads`-д (хост дээрх `private/uploads` бол dev-ийнх).

## Үе 0 — урьдчилсан нөхцөл (зөвхөн уншина, апп ажиллаж байхад)
| # | Алхам | Команд | Шалгуур |
|---|---|---|---|
| P0.1 | Код | `git switch master && git pull --ff-only && git log --oneline -1` | `b6b39e8` эсвэл түүнээс хойш (8b merge) |
| P0.2 | DB төлөв | `docker exec -i taskflow-db psql -U taskflow -d taskflow -X -A -F ' \| ' -t < scripts/prod-status-check-8b.sql` | 8a: index **39**, INVALID **0**, constraint **23**, VALIDATE хийгдээгүй **0**, `uq_monthly_schedule_org_wide` ТИЙМ; conn-д `taskflow_app` байна; 8b: uploads **ҮГҮЙ**, ХН хүснэгтүүд `false/false/no-policy`, `accounts.password SELECT` **true** (одоохондоо) |
| P0.3 | App role | `docker compose --env-file .env.production logs --tail 300 app \| grep -c "DATABASE_URL_APP is not set"` | **0** |
| P0.4 | Backfill dry-run (цонхноос өмнө) | доорх 2 команд | тайлан — Claude хянана |
| P0.5 | Дискний зай | `docker system df` | build-д хангалттай |
| P0.6 | Цонх товлох (~30–45 мин, downtime ~1 мин) | — | хэрэглэгч |

P0.4:
```bash
docker run --rm -v taskflow_taskflow_uploads:/u:ro postgres:16 find /u -type f -printf "%P|%s|%T@\n" > /tmp/uploads-listing.txt
ALLOW_PROD_READONLY=1 DATABASE_URL="$PROD_URL" npx tsx scripts/backfill-uploads.ts --listing /tmp/uploads-listing.txt
```
(`uploads` хүснэгт хараахан байхгүй тул бүх файлыг «бүртгэлгүй» гэж тоолно — юу ч бичихгүй.)

## Үе 1 — цонх
| # | Алхам | Команд | Шалгуур |
|---|---|---|---|
| W1 | Backup | `powershell -ExecutionPolicy Bypass -File scripts/backup-db.ps1` | `tail -3 backups/backup.log` — БҮГД АМЖИЛТТАЙ |
| W2 | Буцаах image | `docker tag taskflow-app:latest taskflow-app:pre-phase8b` | `docker images taskflow-app` — `pre-phase8b` = `eabd911e` |
| W3 | uploads хүснэгт (хуучин апп ажиллаж байхад) | `docker exec -i taskflow-db psql -U taskflow -d taskflow -v ON_ERROR_STOP=1 < docs/improvement/migrations/phase8b-uploads.sql` | `BEGIN … CREATE TABLE … CREATE POLICY … GRANT … COMMIT`, алдаагүй |
| W4 | Build + асаах (8b image) | `docker compose --env-file .env.production build --pull app && docker compose --env-file .env.production up -d` | `docker compose ps` — `taskflow-app` **healthy** |
| W5 | RLS 2-р шат + auth эрх (**W4-ийн дараа шууд**) | `docker exec -i taskflow-db psql -U taskflow -d taskflow -v ON_ERROR_STOP=1 < docs/improvement/migrations/phase8b-rls.sql` дараа нь `… < docs/improvement/migrations/phase8b-auth-grants.sql` | хоёулаа `COMMIT`, алдаагүй |
| W6 | DB төлөв | P0.2-ын команд | 8b: uploads `true/true`, policy ТИЙМ; ХН 16 хүснэгт `true/true/policy`; `accounts.password SELECT` **false**, `sessions.token SELECT` **false**, `verifications SELECT` **false**, INSERT / password UPDATE / sessions DELETE **true** |
| W7 | Техник шалгалт | `curl -s http://localhost:3000/api/health`; `docker compose --env-file .env.production logs --tail 200 app` | `{"status":"ok"}`; `"level":"error"`, `permission denied`, `row-level security` **алга** |
| W8 | Smoke (хэрэглэгч) | доорх жагсаалт | бүгд OK |
| W9 | Backfill dry-run (хүснэгттэй) | P0.4-ийн 2 команд (listing-ийг дахин авна) | «referenced / legacy» тоо — Claude хянана |
| W10 | Backfill apply (W9-ийг зөвшөөрсний дараа) | `ALLOW_PROD_WRITE=1 DATABASE_URL="$PROD_URL" npx tsx scripts/backfill-uploads.ts --listing /tmp/uploads-listing.txt --apply` | `written`; P0.2-д `uploads мөр` = W9-ийн тоо |

### W8 smoke жагсаалт
- **Нэвтрэлт:** гарах → нэвтрэх; буруу нууц үг → алдааны мессеж; профайлаас нууц үг солих → өөр хөтчийн session гарна.
- **ХН (RLS):** `/hr` жагсаалт ажилтнуудтай (хоосон биш!); нэг ажилтны 7 tab нээх, нэг талбар засах; `/hr/dashboard` тоонууд; «Миний профайл».
- **Амралт:** хүсэлт илгээх → батлах; амралтын үлдэгдэл харагдана.
- **Бүртгэлийн хүсэлт:** ажилтан өөрчлөлт хүсэх → ХН батлах.
- **Хуваарь:** сарын хуваарь нээх.
- **Файл (uploads):** чатад файл хавсаргаад илгээх; feed/зарлалд зураг хавсаргаад илгээхээс өмнө устгах; файлын санд файл хуулах ба татах; ажилтны зураг солих.

## Үе 2 — дараа нь
| # | Алхам |
|---|---|
| A1 | 1–2 өдөр тогтвортой бол: `docker image rm taskflow-app:pre-phase8 taskflow-app:pre-quizfix taskflow-app:pre-phase5 taskflow-app:pre-phase34`, дараа нь `pre-phase8b`; `docker builder prune` |
| A2 | `PRODUCTION_CHECKLIST.md` шинэчлэх (Claude) |
| A3 | Бүртгэлгүй файлыг зөвхөн админд харуулах (D-46) — W9/W10-ийн тайлангаар шийдэх |
| A4 | OPS-006 (backup гадаад хуулбар + restore туршилт) — шийдвэр |

## Буцаах
1. **W5-ийн дараа ноцтой алдаа:** эхлээд `phase8b-auth-grants.sql` ба `phase8b-rls.sql`-ийн төгсгөлийн «Rollback» блокийг psql-д ажиллуулна (хоёулаа хуучин код дээр ч аюулгүй), дараа нь
2. `docker tag taskflow-app:pre-phase8b taskflow-app:latest && docker compose --env-file .env.production up -d` (**`--build`-гүй**).
3. `uploads` хүснэгтийг үлдээж болно (хуучин код ашигладаггүй). Хамгийн муу тохиолдолд W1-ийн backup (`DEPLOYMENT.md` «Сэргээх»).

## Гүйцэтгэлийн тэмдэглэл
| # | Огноо / цаг (UB) | Үр дүн | Тэмдэглэл |
|---|---|---|---|
| P0.1 | | | |
| P0.2 | | | |
| P0.3 | | | |
| P0.4 | | | |
| P0.5 | | | |
| P0.6 | | | |
| W1 | | | |
| W2 | | | |
| W3 | | | |
| W4 | | | |
| W5 | | | |
| W6 | | | |
| W7 | | | |
| W8 | | | |
| W9 | | | |
| W10 | | | |
