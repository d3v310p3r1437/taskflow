# Production rollout — 9b (2026-12-02)

`master` `1feb181` (PR #13). Schema / SQL / env өөрчлөлтгүй — зөвхөн код.

| Алхам | Үйлдэл | Үр дүн |
|---|---|---|
| P0 | `git switch master && git pull --ff-only` | ✅ `1feb181` |
| W1 | `scripts/backup-db.ps1` | ✅ `taskflow_20261202_0858.dump` (3936 KB) + uploads, public_uploads — «БҮГД АМЖИЛТТАЙ» |
| W2 | `docker tag taskflow-app:latest taskflow-app:pre-phase9b` | ✅ `pre-phase9b` = `6fdc47b6` (9a) |
| W3 | `build --pull app` + `up -d` | ✅ шинэ `latest` = `e3d8e327`; `healthy` |
| W4 | health, CSP header, лог | ✅ `{"status":"ok"}`; Report-Only header `nonce-` + `strict-dynamic` хэвээр (9a-ийн ажиглалт үргэлжилнэ); лог: зөвхөн `Failed to find Server Action` ×2 — deploy-ийн өмнө нээлттэй байсан tab-ын хуучин хүсэлт (хэвийн, дахин ачаалахад арилна) |
| W5 | Smoke (browser) | ✅ хэрэглэгч шалгасан: 404 дэлгэц, modal Escape, томилгооны хайлт, албан тушаалын багана, мэдэгдлийн цэг, утсан дээрх /tasks, /units. Олдвор: /tasks-ийн дээд tab мөр (`TabNav`) утсан дээр хөндлөн гүйлгэгддэг → `improve/phase-9b-mobile-tabs` |

Build үеийн `BetterAuth … default secret` / `Base URL is not set` анхааруулга нь build дотор env байхгүйгээс (өмнөх deploy-уудад ч гардаг); runtime-д `.env.production`-аас уншина.

**Буцаах:** `docker tag taskflow-app:pre-phase9b taskflow-app:latest && docker compose --env-file .env.production up -d` (build-гүй, DB өөрчлөгдөөгүй).

**Үлдсэн:** A1 — 1–2 өдрийн дараа `docker image rm taskflow-app:pre-phase9a` + `docker builder prune -f`; 9a-ийн A2 (2026-12-08, `CSP_MODE=enforce`).

## Нэмэлт — PR #14 (утсан дээр tab мөр гүйлгэгдэхгүй), 2026-12-02
| Алхам | Үр дүн |
|---|---|
| Код | ✅ `master` `e042a15` |
| Backup + буцаах image | ✅ `pre-mobiletabs` = `e3d8e327` (9b) |
| Build + up | ✅ `latest` = `c87887f1`; `healthy`; `/api/health` ok; лог цэвэр |
| Smoke | ✅ хэрэглэгч шалгасан (/tasks, /hr, /leave, /settings утсан дээр) |

**Image-ууд одоо:** `latest` c87887f1 · `pre-mobiletabs` e3d8e327 (9b) · `pre-phase9b` 6fdc47b6 (9a) · `pre-phase9a` 3f584044 (8b).
**A1 (2026-12-03/04):** `docker image rm taskflow-app:pre-phase9a taskflow-app:pre-phase9b` + `docker builder prune -f`; `pre-mobiletabs` үлдэнэ.

## Нэмэлт — PR #15 (U-18 / U-19 сарын хуваарь), 2026-12-02
| Алхам | Үр дүн |
|---|---|
| Код | ✅ `master` `34ec71d` |
| Backup | ✅ `taskflow_20261202_1313.dump` (3937 KB) + uploads — «БҮГД АМЖИЛТТАЙ» |
| Буцаах image | ✅ `pre-u18` = `c87887f1` |
| SQL `schedule-allowed-shifts.sql` | ✅ `CREATE TABLE`, `CREATE INDEX`; `\dp` → `taskflow_app=arwd` |
| Build + up | ✅ `latest` = `c178005b`; `healthy`, `/api/health` ok, лог цэвэр |
| Smoke | ✅ U-18 OK; U-19 олдвор: эрэмбэ зөвхөн ачаалахад, зөвхөн 1-ний өдрөөр → `improve/schedule-sort-live` |

**A1:** доорх PR #16 хэсгийг үз.

## Нэмэлт — PR #16 (U-19 шууд эрэмбэ), 2026-12-02
| Алхам | Үр дүн |
|---|---|
| Код | ✅ `master` `3fb1025` |
| Backup + буцаах image | ✅ `pre-u19` = `c178005b` (PR #15) |
| Build + up | ✅ `latest` = `785476e2`; `healthy`; `/api/health` ok; лог цэвэр |
| Smoke | ✅ хэрэглэгч шалгасан |

**Image-ууд одоо:** `latest` 785476e2 · `pre-u19` c178005b · `pre-u18` c87887f1 · `pre-mobiletabs` e3d8e327 · `pre-phase9b` 6fdc47b6 · `pre-phase9a` 3f584044.
**A1:** ✅ 2026-12-03 — доорх «Ops» хэсгийг үз.

## Ops — C: диск дүүрсэн, Docker restart, A1 (2026-12-02/03)
| Алхам | Үр дүн |
|---|---|
| Илрэл | `npx` → ENOSPC: **C: 0 GB сул**. Production Docker диск (`%LOCALAPPDATA%\Docker\wsl\disk\docker_data.vhdx`, 62 GB) C: дээр — DB бичилт эрсдэлд. Апп үйлчилсээр (`/api/health` ok), Docker CLI/API гацсан |
| Зай гаргах (хэрэглэгч зөвшөөрсөн) | npm cache 8.7 GB, %TEMP% (>1 өдөр) 0.65 GB → C: 9.4 GB сул |
| Docker Desktop restart (хэрэглэгч зөвшөөрсөн, 2026-12-03 07:01) | process + `wsl --shutdown` → engine ~40 с, апп healthy ~55 с; DB «not properly shut down» → WAL recovery амжилттай, `ready to accept connections` |
| A1 | `docker image rm` pre-phase9a / pre-phase9b / pre-mobiletabs / pre-u18; `docker builder prune -f` 5.69 GB. Үлдсэн: `latest` 785476e2, `pre-u19` c178005b. VM доторх зай чөлөөлөгдсөн (vhdx өөрөө C: дээр жижгэрээгүй — compact хийхэд дахин зогсолт хэрэгтэй) |

**Санал:** Docker-ийн өгөгдлийг D: руу (570 GB сул) шилжүүлэх (Docker Desktop → Settings → Resources → Disk image location; зогсолттой) — хэрэглэгчийн шийдвэр. Энэ машин дээр өөр төслийн Docker stack (supabase, infra) ажилладаг — тэдний image 22.9 GB «reclaimable» (бидний хүрээнд биш).

## RM-07 Step 0 — org-ийн холболтын pool (PR #21), 2026-12-03
| Алхам | Үр дүн |
|---|---|
| Код | ✅ `master` `a869fd5` |
| Backup | ✅ `taskflow_20261203_1428.dump` + uploads (гадаад хуулбар тохируулаагүй — OPS-006) |
| Буцаах image | ✅ `pre-rm07-0` = `785476e2` |
| Build + up | ✅ `latest` = `2e08c39c`; `healthy`; `/api/health` ok; login 200; лог цэвэр (алдаа/deadlock/timeout 0) |
| Холболт | ✅ `taskflow_app` 1, `taskflow` (owner) 3 — хязгаар 100 |
| Smoke | ✅ хэрэглэгч шалгасан (super-admin нууц үгийг `scripts/reset-password.ts`-ээр шинэчилж; `?org=` орно); 2 цагийн логт алдаа 0 |

Яаралтай унтраах: `.env.production`-д `DB_ORG_ROUTING=0` → `up -d`.
