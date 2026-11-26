# 8b үе шат — RLS 2-р шат ба `uploads` хүснэгт (төлөвлөгөө)

Огноо: 2026-11-26. Branch: `improve/phase-8b-rls` (master `047b0e1`-аас).
Эх сурвалж: PHASE8_PLAN §8.4–8.6, D-24, D-39 (а), D-21 (а), RLS_DESIGN.md, `migrations/phase3-rls.sql`.

Зарчим: SQL болон schema-г эхлээд харуулж зөвшөөрөл авна (PLAN §4); RLS-ийг **хандах бүх замыг `withOrg`/`dbSystem`-д шилжүүлж, static тест ногоон болсны дараа** л DB-д асаана (fail-closed тул дутуу шилжүүлбэл апп эвдэрнэ). Backfill-ийг dry-run-аар эхлүүлнэ.

## 1. Одоогийн байдал (кодоос, 2026-11-26)
- RLS 1-р шат: 7 хүснэгт, policy-г drizzle schema-д `orgIsolation()` (`src/db/schema/rls.ts`), FORCE-ийг SQL-ээр. `db` = `taskflow_app` (NOBYPASSRLS), `dbSystem` = owner (pool 5). Static шалгалт `tests/unit/rls-access.test.ts`. **DB түвшний RLS тест байхгүй** (`with-org.test.ts` нь mock).
- Better-Auth adapter нь `db`-ээр (app role) ажилладаг (`src/lib/auth/server.ts:131`); sign-in hook л `dbSystem`.
- Хүснэгт бүрийг импортолдог файлын тоо (src/, тест хассан; одоо `@/db/with-org` импортолсон нь хаалтанд):

| Бүлэг | Хүснэгт | Файл |
|---|---|---|
| **A. ХН** | `employee_profiles` (35 (7)), `employee_appointments` (12), `employment_history` (5), `employee_leaves` (5), `employee_disability_records` (4), `employee_languages` (4), `employee_education`, `employee_competencies`, `employee_family`, `employee_military`, `employee_awards`, `employee_works`, `employee_children`, `employee_change_requests` (тус бүр 3), `employee_trainings`, `employee_legal_records` (2) | **нийт 38** |
| **B. Хэрэглэгч** | `users` (84 (21)), `user_org_units` (38 (10)) | A-тай нийлээд **94** |
| **C. Auth** | `sessions` (5), `accounts` (4), `verifications` (1) | Better-Auth + 4 файл |

- A бүлгийн 16 хүснэгт бүгд `organization_id NOT NULL`-тай (1-р шатны загвар шууд таарна). `user_org_units`-д `organization_id` байхгүй (→ `users`-ээр EXISTS). `sessions.organization_id` NULL байж болно, `accounts/verifications`-д байхгүй.
- **Гол эрсдэл:** `users`-ийг ХН биш бараг бүх модуль JOIN хийдэг (даалгавар, тест, тоглоом, чат, feed, SSE tick, jobs). Мөн «session → org» тодорхойлох олон газар `users`-ийг org контекстгүйгээр уншдаг (`src/app/uploads/[...path]/route.ts`, `rbac.getUserOrgId`, SSE `stream-session`). `users`-д RLS асаавал эдгээр бүгд 0 мөр → нэвтрэлт, файл, SSE эвдэрнэ. Better-Auth `users`-ийг уншдаг тул adapter-ийг `dbSystem` руу шилжүүлэх зайлшгүй.
- Uploads: файлыг хадгалах 14 цэг (`/api/uploads` 5 модуль, `hr-file-upload`, `my-profile`, `tasks`, `quiz-upload`, `letter-/briefing-/service-request-*-upload`), устгах 9 цэг. DB-д хэн хуулсан нь хадгалагддаггүй; эзэмшлийг URL-ийн зам (`parseOwnedUploadUrl`) ба «ашиглагдаж байгаа эсэх»-ээр л шалгадаг. Public `avatars/`, `logos/` нь хамрах хүрээнээс гадуур (нийтийн).

## 2. Шийдвэрүүд (D-44 (б), D-45 (а), D-46 (а) — хэрэглэгч баталсан 2026-11-26)

### D-44 — 2-р шатанд `users`/`user_org_units` орох уу? (D-39 (а)-г нарийвчлах)
D-39 (а)-д «2-р шат (users, employee_*, ХН) `withOrg`-оор, 3-р шат AsyncLocalStorage spike-аар» гэж баталсан. Кодыг тоолоход `users` + `user_org_units` нь 94 файлын 56-г нэмдэг, ихэнх нь ХН биш модуль — өөрөөр хэлбэл 3-р шаттай бараг ижил хэмжээ.

| | (а) A+B+C бүгд энэ үе шатанд `withOrg`-оор | (б) A (ХН 16 хүснэгт) энэ үе шатанд; B+C-г 3-р шатны ALS аргатай хамт | (в) A + зөвхөн `users`-ийн бичилтийг (INSERT/UPDATE/DELETE policy) |
|---|---|---|---|
| Файл | ~94 | ~38 | ~38 + `users` бичдэг ~10 |
| Хугацаа | 4–5 өдөр | 2–3 өдөр | 3 өдөр |
| Давхар ажил | 3-р шатанд ALS сонгогдвол `users`-ийн 60+ газрыг дахин бичнэ | үгүй | бага |
| Тусгаарлалт | `users`-ийн PII (регистр, утас) DB түвшинд | ХН-ийн PII (гэр бүл, эрүүл мэнд/хөгжлийн бэрхшээл, ял шийтгэл, цэрэг) DB түвшинд; `users` апп түвшинд (одоогийн шиг + guard e2e) | `users` уншилт апп түвшинд |

**Санал: (б).** ХН-ийн хүснэгтүүд нь хамгийн эмзэг өгөгдөл бөгөөд хандалт нь ХН модульд төвлөрсөн тул `withOrg` тохиромжтой. `users` нь бүх модульд тархсан тул 3-р шатны «хүсэлтийн org транзакц» (ALS)-тай нэг удаа хийх нь давхар ажил ба эвдрэлийн эрсдэлийг багасгана. 3-р шатны spike-ийн эхний хүснэгт нь `users` болно.

### D-45 — Auth хүснэгтүүд (`sessions`, `accounts`, `verifications`)
Org утгагүй, нууц token/нууц үгийн hash-аар хандагддаг тул RLS биш, **эрхийг хасах** нь илүү хүчтэй.
- (а) Better-Auth adapter → `dbSystem`; `REVOKE ALL ON accounts, verifications, sessions FROM taskflow_app`; `revoke.ts`, `change-password.ts` (нууц үг солих/session цуцлах) → `dbSystem` (тайлбартай); `dbSystem` pool 5 → 10 (session шалгалт request бүрт owner pool-оор явна). Апп-ын role нууц үгийн hash-ийг огт уншиж чадахгүй болно.
- (б) Хэвээр (D-44 (а) сонгогдвол (а) заавал).

**Санал: (а)** — 1 өдөр хүрэхгүй, эрсдэл бага (Better-Auth-ийн урсгалыг guard e2e бүрэн хамардаг), password hash-ийн алдагдлын эрсдэлийг хаана.

### D-46 — `uploads` хүснэгтийн хамрах хүрээ ба хуучин файлууд (D-21 (а)-г нарийвчлах)
- Бүртгэх: хадгалах 14 цэг бүгд `uploads` мөр бичнэ (`entity_id` NULL = «хавсаргаагүй»); entity-д хавсаргах үед (`sendMessage`, `createLetter`, feed post г.м.) `entity_type/entity_id`-г тавина.
- Устгах (`delete*File`): мөр байх, ижил org, `entity_id IS NULL` ба `uploader_id = би` (эсвэл модулийн удирдах эрх). Одоогийн «ашиглагдаж байна уу» шалгалт хэвээр (давхар хамгаалалт).
- Татах (`/uploads/[...path]`): одоогийн org/HR/чатын шалгалт хэвээр; `uploads` мөр байхгүй файл → (а) **backfill-ийн дараа** зөвхөн админд (D-21-ийн «эзэн тодорхойгүй бол админ-only»), (б) хуучин зан төлөв хэвээр (зөвхөн шинэ файлд мөрдөнө).
- Өнчин файл: `entity_id IS NULL` ба 24 цагаас хуучин → lazy цэвэрлэгээ (`check*` загвараар өдөрт нэг удаа, физик файл + мөр).

**Санал: (а)** татахад, гэхдээ эхлээд dry-run backfill тайлан (хэдэн файл эзэнгүй үлдэхийг) харуулж байж асаана.

## 3. Багцууд

### 8b.0 — Бэлтгэл (зөвшөөрөлгүй)
- DB түвшний RLS тест (`tests/integration/rls-db.test.ts`, dev DB 5434, `taskflow_app`-аар): хоёр org үүсгэж (1) `app.org_id`-гүй → 0 мөр/бичилт татгалзана, (2) org A контекстэд B-гийн мөр харагдахгүй, (3) WITH CHECK өөр org руу insert татгалзана. 1-р шатны 7 хүснэгтэд одоо ажиллуулж суурь болгоно; 2-р шатны хүснэгт бүр жагсаалтад нэмэгдэнэ. CI-д (dev DB-тэй job).
- `rls-access.test.ts`-ийг хүснэгтийн бүлгээр параметрт болгох (`STAGE2_TABLES`).
- Хуучин хэмжилт: guard e2e хугацаа, `/hr/*`, `/users/[id]` TTFB (withOrg нь BEGIN/set_config/COMMIT 3 round-trip нэмдэг — ХН-ийн хуудсанд олон query-г нэг `withOrg`-д багцлах).

### 8b.1 — ХН-ийн хүснэгтүүдийн хандалтыг шилжүүлэх (зөвшөөрөлгүй, RLS-ийг асаахгүй)
Файлаар (38): `employee-details/employment/extra/change-requests/employees/hr-dashboard/hr-file-upload/my-profile/annual-leave/leave-*/badges/kpi/okr/review-*/performance-evaluations/monthly-schedule/work-schedule/...`, `src/server/queries/{headcount,hr-recipients,leave-conflicts}.ts`, `src/lib/{leave-guard,badges/*,utils/employee-order}.ts`, `src/server/jobs/{departures,leave-auto,badges-auto}.ts`, `src/app/api/hr/children/export`.
- Server action/page: `withOrg(orgId, tx => …)` — permission шалгалт `withOrg`-оос гадна (холболт барихгүй).
- Jobs (`departures`, `leave-auto`, `badges-auto`): бүх org-оор давтдаг → org бүрт `withOrg` (давталт дотор), эсвэл тайлбартай `dbSystem` (cross-org сканнер).
- super-admin бүх org харах газар: `withOrgOrSystem`.
- Commit: модуль бүр тусдаа (HR CRUD → амралт → үнэлгээ/KPI/OKR/badge → jobs).
- Шалгалт: static тест A бүлгээр ногоон; `verify --e2e` ногоон.

### 8b.2 — ХН-ийн RLS-ийг асаах — **SQL зөвшөөрөл**
- drizzle schema: A бүлгийн 16 хүснэгтэд `orgIsolation()` (push хадгална).
- `migrations/phase8b-rls.sql` (production; dev-д эхлээд):
```sql
-- Phase 8b RLS stage 2 (D-24 / D-39 / D-44 (б)). Prereq: phase3-rls.sql (taskflow_app role).
BEGIN;
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'employee_profiles','employee_education','employee_trainings','employee_competencies',
    'employee_languages','employment_history','employee_appointments','employee_leaves',
    'employee_family','employee_military','employee_awards','employee_legal_records',
    'employee_works','employee_children','employee_change_requests','employee_disability_records'
  ] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format('DROP POLICY IF EXISTS org_isolation ON %I', t);
    EXECUTE format($p$CREATE POLICY org_isolation ON %I
      USING (organization_id = nullif(current_setting('app.org_id', true), '')::uuid)
      WITH CHECK (organization_id = nullif(current_setting('app.org_id', true), '')::uuid)$p$, t);
  END LOOP;
END $$;
COMMIT;
-- Rollback: same array → DROP POLICY org_isolation; NO FORCE; DISABLE ROW LEVEL SECURITY.
```
- Deploy-д: SQL-ийг **шинэ image-ийн дараа** ажиллуулна (хуучин код RLS-тэй хүснэгтэд withOrg-гүй хандвал эвдэрнэ); буцаах бол эхлээд rollback SQL, дараа нь image.
- Шалгалт: DB түвшний тест (8b.0) A бүлгээр; guard e2e cross-org; ХН-ийн 7 tab, амралт, бүртгэлийн хүсэлт, тайлан, jobs-ийг гараар нэг удаа.

### 8b.3 — Auth хүснэгтүүд (D-45 (а) батлагдвал) — **SQL зөвшөөрөл**
- `src/lib/auth/server.ts`: `drizzleAdapter(dbSystem, …)` (тайлбартай); `revoke.ts`, `change-password.ts` → `dbSystem`; `src/db/index.ts` system pool `max: 10`.
- `migrations/phase8b-auth-grants.sql`:
```sql
REVOKE ALL ON TABLE accounts, verifications, sessions FROM taskflow_app;
-- Rollback: GRANT SELECT, INSERT, UPDATE, DELETE ON accounts, verifications, sessions TO taskflow_app;
```
  `ALTER DEFAULT PRIVILEGES` нь шинэ хүснэгтэд л хамаарах тул эдгээрт нөлөөлөхгүй. drizzle-kit push GRANT-ийг удирддаггүй (push «No changes» хэвээр).
- Static тест: `accounts/verifications/sessions`-ийг `db`-ээр хандвал унана.

### 8b.4 — `uploads` хүснэгт (D-21 (а), D-46) — **schema зөвшөөрөл**
- Schema (`src/db/schema/uploads.ts`), RLS-тэй анхнаасаа:
```ts
export const UPLOAD_MODULES = ["chat","letters","briefings","announcements","tasks",
  "service-requests","feed","quiz","repository","hr-docs","employee-photos"] as const;
export const uploads = pgTable("uploads", {
  id:             uuid("id").primaryKey().defaultRandom(),
  organizationId: uuid("organization_id").notNull().references(() => organizations.id, { onDelete: "cascade" }),
  uploaderId:     uuid("uploader_id").notNull().references(() => users.id, { onDelete: "restrict" }),
  module:         varchar("module", { length: 30 }).notNull(),
  storageKey:     text("storage_key").notNull().unique(),   // "<module>/<orgId>/…/<uuid>.<ext>"
  entityType:     varchar("entity_type", { length: 40 }),   // NULL = хавсаргаагүй
  entityId:       uuid("entity_id"),
  fileName:       varchar("file_name", { length: 255 }),
  mimeType:       varchar("mime_type", { length: 100 }).notNull(),
  sizeBytes:      bigint("size_bytes", { mode: "number" }).notNull(),
  createdAt:      timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  attachedAt:     timestamp("attached_at", { withTimezone: true }),
}, (t) => [
  orgIsolation(),
  statusCheck("uploads_module_check", t.module, UPLOAD_MODULES),
  index("uploads_entity_idx").on(t.organizationId, t.entityType, t.entityId),
  index("uploads_orphan_idx").on(t.createdAt).where(sql`${t.entityId} IS NULL`),
]);
```
  + `migrations/phase8b-uploads.sql` (CREATE TABLE … + FORCE RLS, push-тэй ижил нэр/CHECK hash).
- Код: `src/lib/storage/registry.ts` — `registerUpload(tx, …)`, `attachUploads(tx, keys, entity)`, `assertDeletableUpload(tx, key, userId)`; хадгалах 14 цэг, хавсаргах ~10 action, устгах 9 action-д холбоно. Хадгалалт амжилттай ч мөр бичигдэхгүй бол физик файлыг устгана (одоогийн rollback загвар).
- Backfill: `scripts/backfill-uploads.ts --dry-run|--apply [--org]` — `private/uploads`-ийг гүйлгэж DB-ийн URL баганатай (`message_attachments.file_url`, `letters.file_url` + HTML доторх зураг, `feed` media, `announcements.attachment_url`, `tasks.attachment_url`, `service_request_attachments.file_url`, `repository_files.file_url`, `quiz.image_url`, briefings HTML, `employee_*.{diploma,certificate,award,order}_file_url`, `employee_profiles.photo_url`) тулгана. Тайлан: холбогдсон / эзэнгүй / DB-д байгаа ч дискэнд байхгүй. Эзэнгүй → `uploader_id` = org-ийн анхны админ, `entity_id` NULL биш «legacy» тэмдэглэгээ (`entity_type = 'legacy'`) — өнчин цэвэрлэгээнд орохгүй.
- Өнчин цэвэрлэгээ: `checkOrphanUploads()` lazy, өдөрт нэг удаа, 24 цаг, нэг удаад ≤ 200.
- Тест: unit (registry, delete эрх: өөр хүн/хавсаргасан/өөр org → татгалзана), e2e: upload → attach → өөр хэрэглэгч устгах оролдлого 403.

### 8b.5 — Хаалт
- `rls-access.test.ts`, DB түвшний тест, `verify --e2e` ногоон; давхар шалгалт (opus) 8b.1–8b.4 заавал.
- `BASELINE_METRICS.md` — 8b.0-ийн хэмжилттэй харьцуулалт (`withOrg`-ийн нэмэлт round-trip).
- `FINDING_STATUS`: FILE-005/006 үлдэгдэл (D-21) хаах; **WS-005-ийг «Засагдсан (efb8e5d)» болгож засах** (одоо «Хойшилсон» гэж буруу харагдаж байна).
- `PROGRESS.md`, `DEPLOYMENT.md` («8b»: SQL дараалал — image → `phase8b-rls.sql` → `phase8b-auth-grants.sql` → `phase8b-uploads.sql` → backfill dry-run/apply; rollback дараалал эсрэгээр), `PRODUCTION_ROLLOUT`-д нэмэх, `PR_phase-8b.md`.
- RM-07-г шинэчлэх: 3-р шат = `users`, `user_org_units` (D-44 (б)) + бусад бүх `organization_id`-тай хүснэгт, ALS spike-аас эхэлнэ.

## 4. 8a-аас хойшилсон зүйлс (8b-д ороогүй, мартахгүй)
| Зүйл | Төлөв | Хаана шийдэх |
|---|---|---|
| Даалгаврын жагсаалтын сервер pagination | «Статистик» tab-ийг SQL aggregate болгох refactor шаардлагатай | 8b-ийн дараа тусдаа жижиг PR (D-40 (а)-ийн үлдэгдэл) |
| OPS-006 backup-ийн гадаад хуулбар + restore туршилт | Дэд бүтцийн ажил — **таны шийдвэр хэрэгтэй** (хаана хадгалах, давтамж) | 8b хаалтын өмнө асууж шийднэ |
| WS-006 | Тоглоомын дизайны асуулт | ROADMAP-д шилжүүлнэ (10-р үе шат) |
| WS-005 бүртгэлийн зөрүү | FINDING_STATUS-д «хойшилсон», бодитоор `efb8e5d`-д засагдсан | 8b.5 хаалтад засна |
| Бага: `notifyMany` нэг insert бүтэлгүйтвэл бүгд алдагдана; employee-extra upsert 0 мөр шинэчлэгдсэн ч audit | 8a давхар шалгалтаас | 8b.1-д ХН файлуудыг хөндөх үед засна |

## 5. Ажлын хэмжээ (D-44 (б), D-45 (а), D-46 (а))
8b.0 ½ өдөр · 8b.1 1½–2 · 8b.2 ½ · 8b.3 ½ · 8b.4 1½–2 · 8b.5 ½. Нийт ≈ 5–6 өдөр, нэг PR.
D-44 (а) сонгогдвол +2–3 өдөр, PR-ийг 2 хуваана (ХН / users).
