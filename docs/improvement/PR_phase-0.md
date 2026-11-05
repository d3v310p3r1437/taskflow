# PR: improve/phase-0-baseline → master

## Товч
Сайжруулалтын 0 ба 0.5-р үе шат: орчны аюулгүй байдал, системийн зураглал, тест орчин, суурь хэмжилт, бизнесийн дүрмийн баталгаажуулалт. **Апп-ын ажиллах кодыг өөрчлөөгүй** (зөвхөн баримт, тест/seed скрипт, тохиргоо).

## Өөрчлөлтүүд
- `CLAUDE.md` — сайжруулалтын журмын холбоос + кодоос баталгаажсан runtime/ops тэмдэглэл (RLS байхгүй, db:push, prod контейнер энэ машин дээр г.м.).
- `docs/improvement/` — PLAN, PROGRESS, FILE_INVENTORY, 28 модулийн баримт, FEATURE_MAP, BASELINE_METRICS, BUSINESS_RULES (+ хариултын хуудас, 61 асуулт батлагдсан), research/, USER_SUGGESTIONS (U-01…14), DECISIONS (D-01…03), ROADMAP, хамралт/хариулт бичих жижиг tool-ууд.
- `scripts/seed-test.ts` + `npm run db:seed:test` — 2 байгууллага × 9 тест хэрэглэгч, идемпотент, production DB-д ажиллахаас татгалзана.
- `scripts/with-dev-env.mjs` — build/start-ыг `.env`-ээр (`.env.production`-оос давуу) ажиллуулах.
- `playwright.config.ts`, `tests/e2e/` — baseline screenshot (408) ба perf скрипт; суусан Chromium-ийг дахин ашиглана.
- `.gitignore` — baseline PNG, `test-results/`.

## Анхаарах (merge-ийн өмнө)
- Локал `.env` одоо тусгаарлагдсан dev DB (`127.0.0.1:5434`) руу заана. Хуучин утга `.env.backup-prod-pointing`-д.
- Энэ машин дээр энгийн `npm run build` хийвэл `.env.production`-ийн URL bundle-д орно — тест build-ийг `node scripts/with-dev-env.mjs npm run build`.
- `package.json`-д зөвхөн script нэмсэн, dependency нэмээгүй.

## Шалгалт
- `npx tsc --noEmit`: 0 алдаа · `npm test`: 219/219 · build амжилттай · eslint config эвдэрсэн (өмнөөс; 1-р үе шатны олдвор).
