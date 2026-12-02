# TaskFlow

Байгууллагын гүйцэтгэлийн удирдлагын олон байгууллагат (multi-tenant) платформ: төлөвлөгөө → даалгавар → биелэлт → үнэлгээ, хүний нөөц, амралт, цагийн хуваарь, хурал, хүсэлт, захидал, мэдээллийн урсгал, тест/судалгаа/тоглоом. Хэрэглэгчийн текст бүгд Монгол хэлээр.

Төслийн дүрэм, архитектур, өгөгдлийн загвар: [`CLAUDE.md`](CLAUDE.md). Production-д гаргах: [`DEPLOYMENT.md`](DEPLOYMENT.md). Сайжруулалтын ажлын баримт: [`docs/improvement/`](docs/improvement/) (`PLAN.md`, `PROGRESS.md`, `FINAL_REPORT.md`, `ROADMAP.md`).

## Технологи
Next.js 16 (App Router, Turbopack) · React 19 · TypeScript · Tailwind CSS v4 + shadcn/ui · Drizzle ORM · PostgreSQL 16 (байгууллагаар тусгаарласан, хэсэгчлэн RLS) · Better-Auth · Zod · next-themes · Vitest · Playwright. Node `^22.22.2 || >=24.15.0`.

## Хөгжүүлэлтийн орчин
> ⚠ Production DB энэ машин дээр `127.0.0.1:5432`-д ажилладаг. Хөгжүүлэлтэд **хэзээ ч 5432 бүү заа** — `scripts/with-dev-env.mjs` ийм `.env`-ийг татгалздаг.

1. Тусгаарлагдсан dev DB контейнер (`postgres:16`, `127.0.0.1:5434`, db `taskflow_dev`):
   ```bash
   docker run -d --name taskflow-dev-db -p 127.0.0.1:5434:5432 \
     -e POSTGRES_USER=taskflow_dev -e POSTGRES_PASSWORD=<pw> -e POSTGRES_DB=taskflow_dev \
     -v taskflow_dev_pgdata:/var/lib/postgresql/data postgres:16
   ```
2. `.env.example` → `.env`, `DATABASE_URL`-ийг дээрх DB руу, `NEXT_PUBLIC_APP_URL` / `BETTER_AUTH_URL` = `http://localhost:3001`, нууц түлхүүрүүдийг (`openssl rand -base64 32`) бөглөнө.
3. Хамаарал, схем, seed:
   ```bash
   npm ci                     # (Docker build нь `--legacy-peer-deps`-ээр — тестийн peer `vite`-ийг алгасдаг тул хөгжүүлэлтэд хэрэглэхгүй)
   npm run db:push:dev        # схем (dev DB-ийн pg_stat_statements-ийг алгасна)
   npm run db:seed:test       # суурь + 2 туршилтын байгууллага, үүрэг бүрт хэрэглэгч
   APP_DB_PASSWORD=<16+ тэмдэгт> npx tsx scripts/rls-setup.ts   # taskflow_app role + RLS policy (DATABASE_URL_APP-тай ижил нууц үг)
   ```
4. Dev сервер: `npx next dev --turbopack -p 3001` → http://localhost:3001

## Шалгалт
| Команд | Юу хийдэг |
|---|---|
| `npm run verify` | typecheck → lint → unit (vitest) → build |
| `npm run verify -- --e2e` | дээрх + guard e2e (Playwright, dev DB + :3001 build) — PR-ийн өмнө заавал |
| `npm test` | unit тест (static guard: server action эрх, theme token, modal, loading/notFound …) |
| `npm run test:db` | DB integration (RLS, транзакц) |
| `npm run test:e2e` | guard e2e: эрхийн матриц, урсгалууд, a11y, CSP, 390px overflow, visual snapshot |

Visual snapshot-ыг зориуд өөрчилсөн бол: `npm run test:e2e -- visual --update-snapshots` (зөвхөн win32 snapshot хадгалагддаг). Lint-ийн хуучин зөрчлийн суурь: `eslint-suppressions.json`. CI: `.github/workflows/ci.yml`.

## Бүтэц
```
src/app/(auth)/                 нэвтрэх
src/app/(app)/(guarded)/<модуль>  хуудсууд (эрхээр хамгаалагдсан)
src/app/api/                    upload, SSE stream, export, health, csp-report
src/components/ui/              shadcn primitive
src/components/shared/          DataTable, ModalFrame, FormField/FieldShell, StatusScreen, PageSkeleton …
src/server/actions/             Server Action (Zod → requirePermission → Drizzle → revalidate)
src/db/schema/                  Drizzle схем (эх сурвалж; production SQL: docs/improvement/migrations/)
src/lib/                        rbac, theme, validators, utils, work-schedule …
tests/unit · tests/e2e          vitest · Playwright
```

## Production
Docker нэг instance (`Dockerfile`, `docker-compose.yml`): `taskflow-app` (:3000) + `taskflow-db`. Шинэчлэх алхам, backup, буцаах журам — [`DEPLOYMENT.md`](DEPLOYMENT.md); үе шат бүрийн гүйцэтгэлийн тэмдэглэл — `docs/improvement/PRODUCTION_ROLLOUT_*.md`.
