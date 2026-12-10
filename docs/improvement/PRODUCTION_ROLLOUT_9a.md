# Production: 9a үе шатыг гаргах (strict CSP Report-Only, хүртээмж)

**Эх сурвалж:** PR #12 (`27bb048`, merge 2026-12-01), `DEPLOYMENT.md` «9a», `PR_phase-9a.md`.
**Гүйцэтгэгч:** хэрэглэгч; Claude команд бэлдэж, гаралтыг хянаж, тэмдэглэнэ.
**Онцлог:** schema / SQL өөрчлөлтгүй — зөвхөн код. `.env.production`-д шинэ заавал хувьсагч байхгүй (`CSP_MODE` анхдагч = Report-Only). Downtime ~1 мин (контейнер солих).
**Одоогийн production (8b):** image `3f584044` (`docker images` ID; build гаралтын config hash `25e0a461`, 2026-11-27 09:28, `master` `2e3c350`), буцаах `pre-phase8b` = `eabd911e`.

## Алхмууд
| # | Алхам | Команд | Шалгуур |
|---|---|---|---|
| P0 | Код | `git switch master && git pull --ff-only && git log --oneline -1` | `27bb048` эсвэл түүнээс хойш |
| W1 | Backup | `powershell -ExecutionPolicy Bypass -File scripts/backup-db.ps1` + `tail -3 backups/backup.log` | «БҮГД АМЖИЛТТАЙ» |
| W2 | Буцаах image | `docker tag taskflow-app:latest taskflow-app:pre-phase9a` | `pre-phase9a` = `latest` (8b image `3f584044`) |
| W3 | Build + асаах | `docker compose --env-file .env.production build --pull app && docker compose --env-file .env.production up -d` | build амжилттай; `ps` — healthy |
| W4 | Техник шалгалт | `curl -s http://localhost:3000/api/health`; `curl -sI http://localhost:3000/login \| grep -i content-security-policy`; лог | health ok; Report-Only header-т `nonce-` + `strict-dynamic` + `report-uri /api/csp-report`; лог цэвэр |
| W5 | Smoke (хэрэглэгч) | доорх жагсаалт | бүгд OK |
| W6 | Ажиглалт эхлэх | огноо тэмдэглэх | +7 хоногт `logs --since 168h app \| grep csp.violation` |

### W5 smoke
- Нэвтрэх / гарах; бараан ↔ цайвар горим солих (анивчихгүй, дахин ачаалахад сонголт хадгалагдана — next-themes nonce).
- Sidebar: бүлгийн гарчиг тод, идэвхтэй цэс уншигдана; мэдэгдлийн хонхонд уншаагүйн тоо (улаан).
- Нэг форм илгээх (жишээ нь даалгавар үүсгэх) — хоосон заавал талбарт алдааны мессеж талбарын доор.
- `/leave`, `/hr`, `/feed` (зураг), `/kpi` (график), `/settings/vision` (editor) — хэвийн нээгдэнэ.
- Хөтчийн DevTools → Console: `Content-Security-Policy` гэсэн улаан/шар мөр гарахгүй байх (Report-Only зөрчил энд ч харагдана).

## Дараа нь
| # | Алхам |
|---|---|
| A1 | (8b-ээс) хуучин image: `docker image rm taskflow-app:pre-phase8 taskflow-app:pre-quizfix taskflow-app:pre-phase5 taskflow-app:pre-phase34 taskflow-app:pre-phase8b`; `docker builder prune -f` (~21 GB). `pre-phase9a` үлдэнэ. |
| A2 | +7 хоног: `csp.violation` 0 бол `.env.production`-д `CSP_MODE=enforce` → `docker compose --env-file .env.production up -d` (build-гүй); дахин smoke + `curl -sI … \| grep -i '^content-security-policy:'` — nonce-тэй. |

## Буцаах
`docker tag taskflow-app:pre-phase9a taskflow-app:latest && docker compose --env-file .env.production up -d` (**`--build`-гүй**). DB өөрчлөгдөөгүй.

## Гүйцэтгэлийн тэмдэглэл
**Цонх хаагдсан 2026-12-01:** 9a production-д (image `6fdc47b6`, master `27bb048`), strict CSP Report-Only. Үлдсэн: A2 (2026-12-08 ажиглалтын дараа `CSP_MODE=enforce`).

| # | Огноо / цаг (UB) | Үр дүн | Тэмдэглэл |
|---|---|---|---|
| P0 | 2026-12-01 | ✅ | master `27bb048` (already up to date) |
| W1 | 2026-12-01 23:31 | ✅ | taskflow_20261201_2331.dump (3936 KB) + uploads/public_uploads tar.gz; 11-17-ны 6 файл retention-оор устсан |
| W2 | 2026-12-01 | ✅ | `pre-phase9a` = `3f584044e3d1` (= latest, 8b) |
| W3 | 2026-12-01 ~23:36 | ✅ | build 126 с, image manifest list `6fdc47b6` (config `dc0042a8`); бүх route ƒ (prerender 0), `/api/csp-report` шинэ; Better-Auth анхааруулга = build үе (хэвийн) |
| W4 | 2026-12-01 | ✅ | healthy, health ok; `Content-Security-Policy` (frame-ancestors/base-uri/form-action) + `content-security-policy-report-only` — nonce, strict-dynamic, report-uri; unsafe-eval/ws алга (production); лог: error/csp.violation/BetterAuthError = 0 |
| W5 | 2026-12-01 | ✅ | хэрэглэгч: нэвтрэлт, theme солих (анивчихгүй, хадгалагдана), sidebar/badge, формын inline алдаа, /hr /leave /feed /kpi /settings/vision, DevTools Console-д CSP мөр алга — бүгд OK |
| W6 | 2026-12-01 | ⏳ | ажиглалт эхэлсэн; **2026-12-08**-нд `docker compose --env-file .env.production logs --since 168h app | grep csp.violation` → A2 |
| W6+ | 2026-12-03 | ℹ | Одоогийн container 2026-12-02 14:16 (UB)-д үүссэн — **docker лог container дахин үүсэх (deploy) бүрт эхэлдэг** тул 12-01–12-02-ны 4 deploy-ийн өмнөх лог алга. Хадгалагдсан ~17 цагт `csp.violation` **0**. 12-08-нд дахин шалгаад 0 бол A2 |
| A1 | 2026-12-01 | ✅ | pre-phase8/pre-phase5/pre-phase34/pre-quizfix/pre-phase8b устсан; `docker builder prune` 22.28 GB; үлдсэн: `latest` 6fdc47b6 (9a), `pre-phase9a` 3f584044 (8b) |
| A2 | 2026-12-10 | ✅ | Контейнер 12-10 08:3x-д дахин үүссэн тул лог тэр цагаас хойш; `csp.violation` **0** → `.env.production`-д `CSP_MODE=enforce`, `up -d`; header `content-security-policy:` (nonce, `strict-dynamic`); smoke (`/tasks`, `/leave`, `/chat`, `/quiz`) OK, дараах лог 0. **9a хаагдсан.** |
