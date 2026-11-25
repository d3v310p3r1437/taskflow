# Production: 5 → 8a үе шатыг нэг цонхонд гаргах дараалал

**Одоогийн байдал (2026-11-25, нотолгоо):** `taskflow-app:latest` = image `25c9d4f5`, build 2026-11-19 13:20 (+08) — master `2f4955b` (4-р үе шат). Контейнер 6 хоног `healthy`. `pre-phase5` tag ижил image-ийг заадаг (5-р үе шатны build хийгдээгүй). `pre-phase34` (09-15) image хэвээр.

**Гаргах зүйл:** 5 (dark/light), 6 (навигаци, D-34), 7 (хувилбар, xlsx → exceljs), 8a (гүйцэтгэл, бүрэн бүтэн байдал).
- 5–7: **schema өөрчлөлтгүй** (`git diff 2f4955b d632ec8 -- src/db/schema` хоосон) — зөвхөн код.
- 8a: schema-ийн бүх өөрчлөлт (24 файл) `migrations/phase8-indexes.sql` + `migrations/phase8-integrity.sql`-д. Хоёулаа **хуучин кодтой нийцнэ** (төлөвийн жагсаалт 4-р үе шатнаас хойш өөрчлөгдөөгүй; кодонд хэрэглэгчийг хатуу устгах зам байхгүй) → апп ажиллаж байхад хийж болно, буцаахад DB сэргээх шаардлагагүй.
- `.env.production`-д шинэ хувьсагч **байхгүй**. Base image Node 22 (`--pull` — `engines ^22.22.2`).

Гүйцэтгэгч: хэрэглэгч. Claude production-д хүрэхгүй — гаралтыг хянаж дараагийн алхмыг зөвшөөрнө, `PRODUCTION_CHECKLIST.md`-г шинэчилнэ.

## Анхаарах онцлог (энэ сервер)
- Production ба dev нэг хавтас `D:\taskflow` — build-ийн өмнө **`master`** checkout (dev branch-ийг build хийхгүй).
- `npx tsx scripts/...` нь `.env` (dev :5434)-ийг уншина. Production-д: Git Bash-д нэг удаа
  `export PROD_URL='postgresql://taskflow:<нууц үг>@127.0.0.1:5432/taskflow'` — нууц үгийг Claude-д бүү үзүүл.
- psql: `docker exec -i taskflow-db psql -U taskflow -d taskflow -v ON_ERROR_STOP=1 < <файл>`.

## Үе 0 — урьдчилсан нөхцөл
| # | Алхам | Хэн | Шалгуур |
|---|---|---|---|
| P0.1 | PR #6 (8a) CI ногоон | Claude | GitHub Actions — tsc/lint/unit/push idempotency/build/e2e |
| P0.2 | PR #6 `master` руу merge | хэрэглэгч | `git log origin/master -1` = 8a merge |
| P0.3 | Цонх товлох (ажлын бус цаг, ~30–45 мин; downtime зөвхөн контейнер солих ~1 мин) | хэрэглэгч | — |

## Үе 1 — бэлтгэл, зөвхөн уншина (хуучин апп ажиллаж байхад)
| # | Алхам | Команд | Шалгуур |
|---|---|---|---|
| P1.1 | Бүрэн бүтэн байдлын dry-run | `ALLOW_PROD_READONLY=1 DATABASE_URL="$PROD_URL" npx tsx scripts/dry-run/integrity-8.7.ts` | 1-р хэсэг (төлөвийн буруу утга) **0**, 2-р хэсэг (давхардсан хуваарь) **0**, 3-р хэсэг ≤ 3 FK нэр. 0 биш бол **зогсоож** гаралтыг Claude-д үзүүл |
| P1.2 | Дискний зай (build) | `docker system df` | build cache + image-д хангалттай |

## Үе 2 — цонх
| # | Алхам | Команд | Шалгуур |
|---|---|---|---|
| W1 | Backup | `powershell -ExecutionPolicy Bypass -File scripts/backup-db.ps1` | `tail -3 backups/backup.log` — БҮГД АМЖИЛТТАЙ |
| W2 | Буцаах image | `docker tag taskflow-app:latest taskflow-app:pre-phase8` | `docker images taskflow-app` |
| W3 | Index (8.1) — апп ажиллаж байхад, транзакцгүй | `docker exec -i taskflow-db psql -U taskflow -d taskflow -v ON_ERROR_STOP=1 < docs/improvement/migrations/phase8-indexes.sql` | 39 × `CREATE INDEX` (давтан ажиллуулахад NOTICE … skipping) |
| W3b | INVALID index үлдээгүй | `docker exec -i taskflow-db psql -U taskflow -d taskflow -Atc "select indexrelid::regclass from pg_index where not indisvalid;"` | хоосон (байвал тэр index-ийг `DROP INDEX CONCURRENTLY` → W3 дахин) |
| W4 | Бүрэн бүтэн байдал (8.7d) | `docker exec -i taskflow-db psql -U taskflow -d taskflow -v ON_ERROR_STOP=1 < docs/improvement/migrations/phase8-integrity.sql` | `BEGIN … COMMIT`, `VALIDATE` бүгд алдаагүй, `CREATE INDEX` |
| W5 | Код | `git switch master && git pull --ff-only && git log --oneline -1` | 8a-ийн merge commit |
| W6 | Build + асаах | `docker compose --env-file .env.production build --pull app && docker compose --env-file .env.production up -d` | `docker compose ps` — `taskflow-app` **healthy** (healthcheck одоо `/api/health`, DB ping) |
| W7 | Техник шалгалт | `curl -s http://localhost:3000/api/health` → `{"status":"ok"}`; `docker compose logs --tail 200 app` | `[db] DATABASE_URL_APP is not set` **алга**; алдаа JSON мөрөөр (`"level":"error"`) гарахгүй байх |
| W8 | Smoke (хэрэглэгч) | доорх жагсаалт | бүгд OK |

### W8 smoke жагсаалт
- **5:** «Цайвар» тохиргоо + OS бараан (ба эсрэгээр) — badge/icon, графикууд анивчихгүй; brand өнгөтэй товч/цэс уншигдана.
- **6:** хуучин URL redirect (жишээ нь `/crossword/report` → `/quiz/report?tab=crossword`, `/kpi/manage` → `/kpi?tab=manage`); sidebar бүлэг 11; `/roles` засварлагч, «Хэнд?»; org-admin дүрд «Өөрийн нэгж» хүрээ хадгалагдана (D-34).
- **7:** нэвтрэх/гарах; тестийн сан → Excel импорт (урьдчилан харах → импорт), `.xls` → тодорхой мессеж; файлын санд `.xlsx` урьдчилан харах; зарлалын editor (текст, зураг, өнгө).
- **8a:** мэдэгдлийн хонх + `/notifications` хуудаслалт; чатын жагсаалт (сүүлийн мессеж зөв); захидал «цааш үзэх»; даалгаврын дэлгэрэнгүй (`/tasks/[id]`); сарын хуваарь нээх; ажилтны профайлын таб засах → «Үйлдлийн лог»-д бичлэг.

## Үе 3 — дараа нь
| # | Алхам |
|---|---|
| A1 | 1–2 өдөр тогтвортой бол: `docker image rm taskflow-app:pre-phase34 taskflow-app:pre-phase5`, дараа нь `taskflow-app:pre-phase8`; `docker builder prune` |
| A2 | `PRODUCTION_CHECKLIST.md` шинэчлэх (Claude, хэрэглэгчийн гаралтаар) |
| A3 | 11-19-ний үлдэгдэл: B2 history bundle (хэрэглэгч шийднэ), C10 CSP report-only ажиглалт (D-25), D7 ХН-ийн өгөгдөл (2027/2028 Цагаан сар 4 → 3 өдөр, «asdfasdf», 21 давхар авто пост) |
| A4 | Dev ажлаа үргэлжлүүлэхдээ: `git switch <dev branch>` |

## Буцаах (W6-ийн дараа ноцтой алдаа гарвал)
1. `docker tag taskflow-app:pre-phase8 taskflow-app:latest && docker compose --env-file .env.production up -d` (**`--build`-гүй**) — 4-р үе шатны код буцна.
2. DB-г **сэргээх шаардлагагүй**: W3/W4-ийн index ба constraint хуучин кодтой нийцнэ (үлдээж болно).
3. Зөвхөн W4 өөрөө асуудал үүсгэвэл (жишээ нь хуучин кодын бичилт CHECK-д тээглэх — dry-run 0 байсан тул хүлээгдэхгүй): тухайн `ALTER TABLE <t> DROP CONSTRAINT <нэр>` (нэрс `phase8-integrity.sql`-д).
4. Хамгийн муу тохиолдолд W1-ийн backup-аас сэргээх (`DEPLOYMENT.md` «Сэргээх»).
