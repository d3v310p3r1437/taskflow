# Шалгах олдворууд — J

| ID | Ач холбогдол | Гарчиг | Байршил |
|---|---|---|---|
| DEP-001 | Ноцтой | `next` 16.2.6: critical RCE/SSRF/proxy bypass-тай хувилбар production-д | `package.json:51` (`"next": "16.2.6"` pin), `src/proxy.ts:44-46`, `next.config.ts` |
| OPS-001 | Ноцтой | Хувийн өгөгдөл git-д tracked: DB dump, ажилтны зураг, түр лог | tracked: `backup_before_cleanup.dump` (387 KB), `backup_before_url_fix.dump` (340 KB) (`gi |
| CODE-001 | Дунд | ESLint config эвдэрсэн: lint бүрэн ажиллахгүй | `eslint.config.mjs:6-15`, `package.json:10` (`"lint": "eslint"`) |
| CODE-002 | Дунд | `err.message`-ийг хэрэглэгчид буцаах (52 газар) | `static-scan.json` `errMessageLeak` 52 — `announcements.ts` 8 (жишээ `:265,442,475,566`), |
| CODE-003 | Дунд | Олон алхамт бичилт транзакцгүй (static-scan: 174 / 272) | `static-scan.json` `actions`: 272 action өгөгдөл бичдэг, **99** нь `db.transaction`, **174 |
| DB-001 | Дунд | Хамгийн халуун query-нуудын баганад index байхгүй: `tasks`, `notifications`, `user_roles`, `sessions`, `users.organization_id` | `src/db/schema/tasks.ts:32-43` (файлд ганц `index(` үгүй), `notifications.ts:5-18` (0 inde |
| DB-002 | Дунд | Бусад том FK бүлэг indexгүй (жагсаалт) | `announcements.ts` (`announcement_reads.user_id`, `_targets.user_id`), `feed.ts` (`feed_re |
| DB-003 | Дунд | Cascade-ийн эрсдэл: устгалын "дарааллын" тууштай бус | `src/db/schema/tasks.ts:41-42, 58, 73` (assigned_by/assigned_to/requested_by/actor_id → `u |
| DB-005 | Дунд | Migration stale, `db:push`-аар production схем удирдах | `src/db/migrations/` (17 sql, `0014_group_tasks.sql` хамгийн сүүлийнх), `package.json:14` |
| DEP-002 | Дунд | `better-auth` 1.6.23: critical "OAuth state → Magic Link" нэвтрэлтийн advisory | `package.json:36`, `src/lib/auth/server.ts:20-42` |
| DEP-003 | Дунд | `dompurify` critical: `sanitize.ts`-д ашиглагддаг, гэхдээ эмзэг горим идэвхгүй | `src/lib/sanitize.ts:1,41`, `src/components/shared/RichTextContent.tsx:15`, `files/_compon |
| DEP-004 | Дунд | `xlsx` 0.18.5: засваргүй prototype pollution + ReDoS, хэрэглэгчийн файл parse хийдэг | `package.json:62`, `src/server/actions/quiz-import.ts:44-45` (мөн `crossword-import.ts:44` |
| OPS-002 | Дунд | CI/CD байхгүй, тестийн хамрах хүрээ нарийн | `.github/` үгүй (`ls .github` алдаа); `vitest.config.ts:8` (`include: ["src/**/*.test.ts"] |
| OPS-003 | Дунд | Логжуулалт/мониторинг/health байхгүй | `src/` бүхэлдээ (`grep console.* src` = 56; `pino/winston/sentry` = 0); `src/app/api/` (he |
| OPS-004 | Дунд | Dockerfile: root-оор эхэлж су-exec, HEALTHCHECK байхгүй, DB порт, нууц | `Dockerfile:56-60, 63-66`, `docker-entrypoint.sh:8-18`, `docker-compose.yml:20-22,40-41`, |
| OPS-005 | Дунд | Security headers/next.config хоосон | `next.config.ts:3-12`, `src/proxy.ts` |
| OPS-006 | Дунд | Backup: скрипт байгаа, restore/шалгалт/гадаад хуулбар үгүй | `scripts/backup-db.sh:1-30`, `scripts/backup-db.ps1`, `DEPLOYMENT.md:69-80`, `.dockerignor |
| PERF-001 | Дунд | Layout хуудас бүрт ~37 query, давхардсан эрхийн query | `src/app/(app)/layout.tsx:32-80`, `src/lib/rbac/index.ts:39-57` (`isSuperAdmin`), `:62-70` |
| PERF-002 | Дунд | Жагсаалтын pagination байхгүй / хязгаарлагдмал | `src/server/actions/` — 440 `.limit(`, 5 `.offset(` (`grep`, нийт 77 `use server` файл) |
