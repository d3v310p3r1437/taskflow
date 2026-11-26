# Сайжруулалтын 8b үе шат — RLS 2-р шат, auth баганын эрх, uploads registry

Branch `improve/phase-8b-rls` → `master`. Төлөвлөгөө `PHASE8B_PLAN.md`; шийдвэр D-44 (б), D-45 (а), D-46 (а) (хэрэглэгч баталсан 2026-11-26). SQL (8b.2, 8b.3) ба `uploads` schema (8b.4) тус бүр зөвшөөрөгдсөн, dev-д хэрэглэгдсэн.

## Юу өөрчлөгдсөн
**8b.0 — шалгалтын суурь**
- `src/db/rls-tables.ts`: RLS-тэй хүснэгтийн нэг жагсаалт (static ба DB тест хоёулаа уншина).
- `tests/integration/rls-db.test.ts` (`npm run test:db`, CI-д seed-ийн дараа): `taskflow_app`-аар RLS+FORCE, `app.org_id`-гүй бол 0 мөр, org бүр owner-ийн тоотой яг ижил мөр, WITH CHECK өөр org-ийн бичилтийг татгалзана, auth баганын эрх — 90 шалгалт.

**8b.1 — ХН-ийн хандалт org контекстэд (38 файл)**
- 16 ХН хүснэгтийн (employee_profiles + employee_* + employment_history + employee_change_requests + employee_disability_records) бүх query `withOrg` / `withOrgOrSystem`-оор. Эрх баталгаажсаны дараах query нь бичлэгийн өөрийн org-оор (super-admin-ийн бичилт ч RLS-тэй); жагсаалт (super-admin = бүх org) `withOrgOrSystem`.
- `hr-dashboard`-ийн 25 зэрэг query → нэг транзакц (pool 20); `getUserOrgId` → `src/lib/rbac/user-org.ts` (leave-guard-ийн цикл).
- `rls-access.test.ts` одоо raw SQL, SQL fragment helper, локал fragment (дамжуулалттай), `db`-г аргумент болгох (`// rls-ok:`)-ыг барина.
- RLS асаахаас өмнө олдсон: `departures`-ийн бичих үеийн NOT EXISTS шалгалт org-гүй ажиллаж, дахин томилогдсон хүнийг идэвхгүй болгох байсан; `loadSnapshot/staleInfo(db, …)`.

**8b.2 — RLS 2-р шат:** schema-д `orgIsolation()`, `migrations/phase8b-rls.sql` (ENABLE + FORCE + policy), `scripts/rls-setup.ts` 1+2-р шат (dev/CI).

**8b.3 — auth хүснэгт (D-45, баганын түвшинд нарийвчилсан)**
- Better-Auth adapter, SSE session шалгалт, одоогийн нууц үгийн hash унших → `dbSystem` (pool 10); нууц үг солиход session-ийг `id`-аар цуцлана.
- `migrations/phase8b-auth-grants.sql`: app role `accounts`-д INSERT/UPDATE(password)/SELECT(нууц бус багана), `sessions`-д DELETE/SELECT(нууц бус), `verifications`-д эрхгүй — password hash, OAuth/session token уншиж чадахгүй. `REVOKE ALL` нь хэрэглэгч/ажилтан үүсгэх, нууц үг шинэчлэх, session цуцлах атомик урсгалыг эвдэх байсан.

**8b.4 — uploads registry (D-21, D-46)**
- `uploads` хүснэгт (RLS-тэй), `src/lib/storage/{upload-key,upload-references,registry}.ts`; бүх 9 хадгалах дуудлага бүртгэдэг (амжилтгүй бол файлыг устгана — static тест хамгаална).
- Чат/feed/зарлалын «хавсаргаагүй файл устгах» = зөвхөн uploader; бүртгэлгүй файл → татгалзана (FILE-006).
- Өнчин файл: өдөрт нэг удаа, 7 хоногоос хуучин, 27 URL/HTML баганаас лавлагаа хайж олдвол «хавсаргасан» гэж тэмдэглэнэ, үгүй бол устгана.
- `scripts/backfill-uploads.ts` (dry-run анхдагч, prod хамгаалалттай).
- **Олдвор:** `drizzle-kit push` policy-г USING/WITH CHECK-гүй (нээлттэй) үүсгэдэг, FORCE тавьдаггүй → `migrations/phase8b-uploads.sql` эх сурвалж; DB тест policy-ийн нөхцөлийг шалгадаг.

**8b.5 — хаалт:** давхар шалгалт (Ноцтой 0, Дунд 2, Бага 4 — бүгд засагдсан: амралт батлахад түгжээ барьж нэмэлт холболт авах, цэвэрлэгээ 24 ц → 7 хоног, локал fragment-ийн static шалгалт, employee-details 0 мөрийн шинэчлэл, чат/feed мессежийн дараалал, ашиглагдаагүй helper). FINDING_STATUS (WS-005 засагдсан, WS-006 → RM-12, AUTH-007 хэсэгчлэн), ROADMAP RM-07 (3-р шат = `users` + бусад, ALS spike), DEPLOYMENT «8b».

## Хэмжилт (master ба 8b зэрэг, ээлжлэн 2 удаа)
| 17 хуудас | master | 8b |
|---|---|---|
| TTFB, халсан давталт | 83 мс | 72 мс |
| LCP, халсан давталт | 333 мс | 287 мс |
| ХН-ийн 5 хуудас TTFB | 92 мс | 75 мс |
`withOrg`-ийн нэмэлт round-trip хэмжигдэхүйц удаашрал өгөөгүй (`BASELINE_METRICS.md`, `phase8b/`).

## Шалгалт
`npm run verify -- --e2e` (tsc, lint, vitest 783, build, guard e2e 72/72) RLS + grant + uploads асаалттай dev DB дээр; `npm run test:db` 90/90; хоёр дахь push «No changes».

## Production (DEPLOYMENT.md «8b»)
Дараалал: backup → `phase8b-uploads.sql` → 8b image → `phase8b-rls.sql` + `phase8b-auth-grants.sql` → smoke → backfill dry-run → `--apply`. Буцаах: grant/RLS rollback блок → өмнөх image.

## Үлдсэн / дараагийн
- Бүртгэлгүй файлыг зөвхөн админд харуулах (D-46) — production backfill-ийн тайлангийн дараа.
- RLS 3-р шат (`users`, `user_org_units`, бусад) — ROADMAP RM-07.
- 8a-аас: даалгаврын сервер pagination («Статистик» SQL aggregate), OPS-006 (backup гадаад хуулбар — шийдвэр хүлээж байна).

🤖 Generated with [Claude Code](https://claude.com/claude-code)
