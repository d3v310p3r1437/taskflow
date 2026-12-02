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
