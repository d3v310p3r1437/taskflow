# Production: 3 + 4-р үе шатыг нэг цонхонд хэрэгжүүлэх дараалал

Үндэс: `PRODUCTION_CHECKLIST.md` (2026-11-19 шалгалт) — production **2026-09-15-ны кодоор** (`taskflow-app:latest`, 09-15 22:58) ажиллаж байна; 3, 4-р үе шатаас зөвхөн `phase4-hr.sql` хэрэгжсэн. Хоёр үе шатыг тус тусад нь хийвэл хуучин код шинэ schema-тай зөрөх цонх үүснэ, тиймээс **нэг засварын цонхонд** хийнэ.
Гүйцэтгэгч: хэрэглэгч. Claude production-д хүрэхгүй — алхам бүрийн гаралтыг хянаж, дараагийн алхмыг зөвшөөрнө, `PRODUCTION_CHECKLIST.md`-г шинэчилнэ.

Schema-ийн зөрүү (09-15 → 4-р үе шатны төгсгөл) бүгд эдгээр SQL-д багтсан (`git diff 7095e19 HEAD -- src/db/schema`-аар шалгав): `phase3-rbac.sql`, `phase3-rls.sql`, `phase4-auth/leave-schedule/meetings/evaluation/quiz/communication.sql`. Бусад өөрчлөлт нь зөвхөн код (varchar төлөвийн утга, тогтмол).

## Анхаарах онцлог (энэ сервер)
- **Production ба dev нэг машин, нэг хавтас (`D:\taskflow`).** `docker compose ... up --build` нь тухайн үед **checkout хийгдсэн branch-ийг** build хийнэ → deploy-оос өмнө `master` дээр байх.
- `npx tsx scripts/...` нь `.env`-ийг (dev DB :5434) уншина. Production-д заахын тулд командын өмнө `DATABASE_URL`-ийг өгнө (dotenv байгаа env-ийг дарахгүй). Git Bash-д нэг удаа:
  `export PROD_URL='postgresql://taskflow:<одоогийн нууц үг>@127.0.0.1:5432/taskflow'` — нууц үгийг Claude-д бүү үзүүл.
- psql: `docker exec -i taskflow-db psql -U taskflow -d taskflow -v ON_ERROR_STOP=1 < <файл>`.

## Үе 0 — урьдчилсан нөхцөл (Claude + хэрэглэгч)
| # | Алхам | Хэн | Шалгуур |
|---|---|---|---|
| P0.1 | `improve/phase-4-logic` push, GitHub CI ногоон | Claude (зөвшөөрлөөр) | ✅ 2026-11-19, run 44454843390 (`a1d01a2`) |
| P0.2 | `PR_phase-4.md`-г хянаж `master` руу merge | хэрэглэгч | ✅ 2026-11-19 — PR #1, merge `2f4955b` |
| P0.3 | Засварын цонх товлох (ажлын бус цаг, ~1 цаг), ажилтнуудад мэдэгдэх | хэрэглэгч | — |

## Үе 1 — бэлтгэл, зөвхөн уншина (хуучин апп ажиллаж байхад, цонхоос 1–2 хоногийн өмнө)
Бүгд `DATABASE_URL="$PROD_URL" ALLOW_PROD_READONLY=1 npx tsx <скрипт>` — гаралтыг Claude-д өгнө.
| # | Скрипт / шалгалт | Юуг харах |
|---|---|---|
| P1.1 | `scripts/dry-run/rbac-integrity.ts` | `phase3-rbac.sql`-ийн устгах давхар/өөр байгууллагын мөрүүд — ✅ 2026-11-19 (0) |
| P1.2 | `scripts/dry-run/rbac-catalog-sync.ts` | нэмэгдэх эрх, дүрүүдэд олгогдох шилжилтийн эрх — ✅ 2026-11-19 (шийдвэр → W6b) |
| P1.3 | `scripts/dry-run/email-normalize.ts` | 8 том үсэгтэй имэйл — давхардал гарвал гараар шийднэ — ✅ 2026-11-19 (давхардал 0) |
| P1.4 | `scripts/dry-run/leave-entitlement-4.4.ts`, `holidays-4.4.ts` | амралтын эрхийн өөрчлөлт, нэмэгдэх баяр, ХН шалгах мөрүүд — ✅ 2026-11-19 |
| P1.5 | `scripts/dry-run/meeting-scores-4.5.ts` | хурлын дундаж оноо — ✅ 2026-11-19 (0) |
| P1.6 | `scripts/dry-run/kpi-4.6.ts`, `review360-4.6.ts`, `badges-4.6.ts` | KPI оноо, 360 нуугдах үр дүн, 0 босготой цол — ✅ 2026-11-19 (0) |
| P1.7 | `scripts/dry-run/quiz-games-4.7.ts` | **3-р хэсэг:** deploy-ийн даруйд заавал тестээр хаагдах шинэ ажилтан → урьдчилан мэдэгдэх — ✅ 2026-11-19 (заавал тест 0) |
| P1.8 | `scripts/dry-run/communication-4.8.ts` | давхар авто пост, давхар нэртэй файл, урт зарлал/чат — ✅ 2026-11-19 (давхар пост 21, бусад 0) |
| P1.9 | `DEPLOYMENT.md` 4-р үе шат 2-р алхмын 2 SQL | захидлын хамгийн урт, ажлаас гарах sweep-ийн тоо — ✅ 2026-11-19 (захидал 0, sweep 0) |
Claude тайлан бүрийг хянаж «цонх руу орж болно» эсвэл «эхлээд гараар засах зүйл» гэж хариулна.
**Дүн (2026-11-19):** Үе 1 бүрэн — цонхыг саатуулах зүйл алга. Шийдвэр: W6b (харах дүрээс зарлал нийтлэх эрх хасах). Цонхны дараах ХН-ийн гар ажил: Цагаан сар 2027/2028 4 өдөр → 3 (ХТХ 97.1.2), «asdfasdf» тест бичлэг, 21 давхар авто пост (сонголттой).

## Үе 2 — засварын цонх (дарааллыг яг баримтална)
| # | Алхам | Команд | Шалгуур |
|---|---|---|---|
| W1 | Шинэ backup | `powershell -File scripts/backup-db.ps1` | `backup.log` — БҮГД АМЖИЛТТАЙ |
| W2 | Хуучин image-ийг буцаахад зориулж хадгалах | `docker tag taskflow-app:latest taskflow-app:pre-phase34` | `docker images` |
| W3 | Аппыг зогсоох (DB ажиллаж байна) | `docker compose --env-file .env.production stop app` | `docker ps` — taskflow-app алга |
| W4 | 4-р үе шатны SQL (нэмэлт; `phase4-hr` хийгдсэн) | `phase4-auth.sql` → `phase4-leave-schedule.sql` → `phase4-meetings.sql` → `phase4-evaluation.sql` → `phase4-quiz.sql` → `phase4-communication.sql` | тус бүр `COMMIT` |
| W5 | 3-р үе шатны RBAC SQL | `phase3-rbac.sql` | `COMMIT` (апп зогссон тул `org_unit_id`-г уншигч алга) |
| W6 | Эрхийн sync (W5-ын UNIQUE шаардана) | `DATABASE_URL="$PROD_URL" npx tsx scripts/backfill-permissions.ts` | P1.2 тайлантай таарна |
| W6b | Харах дүрээс зарлал нийтлэх эрхийг хасах (P1.2 шийдвэр) | psql: доорх «W6b SQL» | `DELETE 1` |
| W7 | Нууц үг солих (B1) ба app role (C5) | psql: `ALTER ROLE taskflow PASSWORD '<шинэ>';` дараа нь `DEPLOYMENT.md` 3-р үе шатны 5-р алхмын `CREATE ROLE taskflow_app …` + GRANT | `\du` |
| W8 | RLS (C6) | `phase3-rls.sql` | `COMMIT` |
| W9 | `.env.production` шинэчлэх (эхлээд хуулбар: `copy .env.production .env.production.pre-phase34`) | `POSTGRES_PASSWORD` + `DATABASE_URL` (шинэ нууц үг), `DATABASE_URL_APP=postgresql://taskflow_app:<нууц үг>@db:5432/taskflow`, шинэ `NEXT_SERVER_ACTIONS_ENCRYPTION_KEY` (C9: `openssl rand -base64 32`) | файл хадгалагдсан |
| W10 | DB төлөв | `docker exec -i taskflow-db psql -U taskflow -d taskflow -X -A -F ' \| ' < scripts/prod-status-check.sql` | C4–C6, D3, D4 бүгд **ТИЙМ**, имэйл 0, «Их дэлхийн гэгээрэл» 0 |
| W11 | Шинэ кодыг build + асаах (`master` дээр) | `git checkout master` → `docker compose --env-file .env.production up -d --build` | `docker ps` — `healthy` |
| W12 | Шалгах | `prod-status-check` C7 = `taskflow_app`; `docker compose logs app` — `[db] DATABASE_URL_APP is not set`, `[compliance-gate]` алдаа алга; `curl -sI http://localhost:3000/login` — `Content-Security-Policy` байна | бүгд ✓ |
| W13 | Гараар smoke test (D6) | нэвтрэх (түгжээ), зарлал, чат, тест өгөх, амралтын хуанли, сарын хуваарь, HR профайл | хэрэглэгч батална |
Цонх дууссаны дараа ажилтнууд **дахин нэвтэрнэ** (түлхүүр солигдсон тул нээлттэй form/session нэг удаа эвдэрнэ — хэвийн).

### W6b SQL
Sync-ийн шилжилтийн олголт `hr:read:unit`-тэй бүх дүрд `announcement:manage:unit` өгдөг; «Ажилчид болон хүүхэд харах» нь зөвхөн харах дүр тул хасна (хэрэглэгч 2026-11-19). Түлхүүр W6-д үүссэн тул дараагийн sync дахин нэмэхгүй.
```sql
BEGIN;
SELECT r.name, o.name AS org FROM roles r JOIN organizations o ON o.id = r.organization_id
 WHERE r.name = 'Ажилчид болон хүүхэд харах';               -- 1 мөр байх ёстой
DELETE FROM role_permissions rp
 USING roles r, permissions p
 WHERE rp.role_id = r.id AND rp.permission_id = p.id
   AND r.name = 'Ажилчид болон хүүхэд харах' AND p.key = 'announcement:manage:unit';
COMMIT;
```

## Үе 3 — дараа нь
| # | Алхам |
|---|---|
| A1 | 1–2 өдөр тогтвортой ажилласны дараа: `docker image rm taskflow-app:pre-phase34`, `docker builder prune` (C9-ийн build cache) |
| A2 | B2: `D:\taskflow-history-backup-2026-11-11.bundle`-ийг устгах эсэх (нууц үг солигдсоны дараа хор хөнөөлгүй; устгал буцаагдахгүй — хэрэглэгч шийднэ) |
| A3 | C10: CSP report-only зөрчлийг 1–2 долоо хоног ажиглах (D-25) |
| A4 | D7: ХН билгийн тооллын баярыг (Цагаан сар г.м.) «Баярын өдрүүд»-д оруулах |
| A5 | `PRODUCTION_CHECKLIST.md`-ийн бүх мөрийг шинэчлэх |

## Буцаах (W11-ийн дараа ноцтой алдаа гарвал)
1. `docker compose --env-file .env.production stop app`
2. DB-г W1-ийн backup-аас сэргээх (`DEPLOYMENT.md` «Сэргээх» — `pg_restore --clean --if-exists`).
3. `.env.production`-ийг цонхны өмнөх хуулбараар сэргээх (W9-ийн өмнө хуулбарлаж хадгална: `copy .env.production .env.production.pre-phase34`).
4. `docker tag taskflow-app:pre-phase34 taskflow-app:latest` → `docker compose --env-file .env.production up -d` (**`--build`-гүй**).
Хуучин код шинэ schema-тай ажиллахгүй (`user_roles.org_unit_id` хасагдсан) тул DB-г заавал backup-аас сэргээнэ.

## Цонхны явц (2026-11-19)
| # | Цаг (UB) | Дүн |
|---|---|---|
| W1 | 13:06 | ✅ backup `taskflow_20261119_1306.dump` (3845 KB) + 2 volume — БҮГД АМЖИЛТТАЙ |
| W2 | 13:06 | ✅ `taskflow-app:pre-phase34` (= latest, ID 2fef0b30aefa); `.env.production.pre-phase34` хуулбар |
| W3 | 13:1x | ✅ `taskflow-app` зогссон |
| W4 | 13:1x | ✅ 6 SQL бүгд COMMIT — имэйл UPDATE 8, баяр INSERT 48 + нэр UPDATE 9, schedule 8 багана, meetings/evaluation/quiz/communication баганууд; quiz өгөгдөл UPDATE 0/0/0 |
| W5 | 13:2x | ✅ `phase3-rbac.sql` — DELETE 0/0/0, 2 UNIQUE + `org_unit_id` хасагдсан |
| W6 | 13:2x | ✅ эрхийн sync — P1.2-той ижил (18 эрх, «Ажилтан» ×2, 94 мөр, 4 хасагдсан). Эхний оролдлого `$PROD_URL` хоосон байснаас бичилтгүй унасан |
| W6b | 13:2x | ✅ «Ажилчид болон хүүхэд харах»-аас `announcement:manage:unit` — DELETE 1 |
| W9 | 13:3x | ✅ `.env.production`: шинэ DB нууц үг (POSTGRES_PASSWORD + DATABASE_URL), `DATABASE_URL_APP`, шинэ `NEXT_SERVER_ACTIONS_ENCRYPTION_KEY` (openssl, дэлгэцэнд гараагүй) |
| W7 | 13:3x | ✅ `ALTER ROLE taskflow` (B1), `taskflow_app` NOBYPASSRLS + grant (C5); TCP нэвтрэлт хоёулаа шалгагдсан (`taskflow_app|f`) |
| W8 | 13:3x | ✅ `phase3-rls.sql` — 7 хүснэгт ENABLE+FORCE+policy (C6) |
| W10 | 13:3x | ✅ prod-status-check: C4–C6, D3, D4 бүгд ТИЙМ; имэйл 0, «Их дэлхийн гэгээрэл» 0, Наадам 2/2 |
| W11 | 13:2x–13:3x | ✅ `master` (`2f4955b`)-ээс build (234 сек) → `taskflow-app` healthy; лог: `[live-quiz-tick] starting`, хуучин tab-аас «Failed to find Server Action» (хүлээгдэх) |
| W12 | 13:4x | ✅ холболт `taskflow_app` 2 (+ `taskflow` 1 = шалгалтын psql / dbSystem); `DATABASE_URL_APP` анхааруулга алга, compliance-gate алдаа алга; CSP + Report-Only, nosniff, X-Frame-Options DENY |
| W13 | 13:5x | ✅ гараар smoke test 9/9 хэвийн (хэрэглэгч); 10 минутын логт алдаа 0; холболт тогтворжсон (`taskflow_app` idle 2) |

**Цонх хаагдсан (2026-11-19, ~13:06–13:55 UB, ажлын цагт).** Production одоо `master` `2f4955b`-ээр, 3 + 4-р үе шатны бүх DB өөрчлөлттэй, RLS-тэй (`taskflow_app`) ажиллаж байна. Үлдсэн нь «Үе 3 — дараа нь».
