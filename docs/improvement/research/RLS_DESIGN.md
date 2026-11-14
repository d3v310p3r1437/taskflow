# 3.7 RLS — дизайн ба SQL (зөвшөөрөл хүлээж буй)

Q-19 (батлагдсан): «3-р үе шатанд эмзэг ~10 хүснэгтэд RLS (FORCE RLS, NOBYPASSRLS app role, tx-scoped set_config), SQL-ийг урьдчилан батлуулна».

## 1. Одоогийн байдал (кодоос)
- `src/db/index.ts`: postgres-js pool (`max: 20`), нэг глобал `db`. Query бүр pool-оос дурын холболт авна, транзакц хэрэглэдэггүй.
- Апп DB-д **`taskflow`** хэрэглэгчээр холбогддог (`docker-compose.yml`). Энэ хэрэглэгч хүснэгтүүдийн **owner** тул RLS-ийг анхдагчаар тойрно.
- Байгууллагын тусгаарлалт бүхэлдээ кодын түвшинд (`organization_id` шүүлтүүр + 3.3-ын `assertSameOrg`). Guard e2e-ийн cross-org тест алдагдал 0 харуулж байгаа.
- Хүснэгт хэдэн файлаас хандагддаг вэ: `users` 46, `employee_profiles` 19, `user_roles` 7, `annual_leave_requests` 5, `notifications` 4, `roles` 3, `audit_logs` 3, `chat_messages` 2, `letters` 1.
- **Байгууллагын контекстгүй хандалт** зайлшгүй байдаг газрууд:
  - Better-Auth: нэвтрэхэд имэйлээр бүх байгууллагаас хайна, session/account хүснэгт;
  - super-admin (бүх байгууллага);
  - layout-ийн jobs (`src/server/jobs`);
  - seed/backfill скриптүүд;
  - SSE stream-ийн session шалгалт.

## 2. Гол асуудал
RLS-ийн policy `organization_id = current_setting('app.org_id')::uuid` нь холболт дээр `app.org_id` тохируулагдсан байхыг шаарддаг. Pool-той орчинд үүнийг зөвхөн **транзакц дотор** (`set_config(..., true)`) найдвартай тохируулж болно. Тиймээс RLS-тэй хүснэгтэд хандах **бүх** query `withOrg(orgId, tx => …)` дотор ажиллах ёстой. Нэг ч query мартагдвал fail-closed болно: 0 мөр буцаана, апп-ын тэр хэсэг эвдэрнэ.

## 3. Сонголтууд

| | (А) Бүрэн — 10 хүснэгт, `users` орно | (Б) Үе шаттай — бага хандалттай 7 хүснэгт эхэлж | (В) Хойшлуулах |
|---|---|---|---|
| Хүснэгт | users, employee_profiles, user_roles, roles, notifications, audit_logs, chat_messages, letters, annual_leave_requests, attachments | **user_roles, roles, notifications, audit_logs, chat_messages, letters, annual_leave_requests** | — |
| Өөрчлөх файл | ~90 (users 46) | ~25 | 0 |
| Better-Auth | `users`-д тусгай privileged холболт шаардлагатай | Хамаарахгүй (`users` орохгүй) | — |
| Эрсдэл | Өндөр: мартсан query бүр нэвтрэлт/HR-ийг эвдэнэ | Дунд: хамрах хүрээ бага, e2e урсгалууд хамарна | Тусгаарлалт кодонд л үлдэнэ |
| Хугацаа | 4–6 өдөр | ~2 өдөр | — |

**Санал: (Б).** Q-19-ийн зарчмыг (FORCE RLS, NOBYPASSRLS role, tx-scoped тохиргоо) бүрэн хэрэгжүүлэх ч эхлээд эрсдэл багатай 7 хүснэгтэд хийнэ. `users` болон `employee_profiles`-ийг 8-р үе шатанд, PERF-001-ийн нэгдсэн `getAuthContext`-тэй хамт өргөтгөнө.

## 4. (Б)-ийн бүтэц
- **Хоёр DB role:**
  - `taskflow` (owner, BYPASSRLS): migration, seed, Better-Auth, super-admin, jobs-д. Код дээр `dbSystem` гэж нэрлэж, хэрэглээг static тестээр хянана.
  - Шинэ **`taskflow_app`** (NOBYPASSRLS, owner биш): апп-ын ердийн query. `DATABASE_URL_APP`.
- **`withOrg(orgId, fn)`** (`src/db/with-org.ts`): `db.transaction(async tx => { await tx.execute(sql\`select set_config('app.org_id', ${orgId}, true)\`); return fn(tx); })`. 7 хүснэгтэд хандах action-уудыг энэ рүү шилжүүлнэ.
- **Fail-closed:** `app.org_id` тохируулаагүй бол policy 0 мөр буцааж, бичих үйлдлийг татгалзана.
- **Static тест:** 7 хүснэгтэд `withOrg`-оос гадуур (`dbSystem`-ээс бусад) хандвал унана.
- **Production deploy:** шинэ role-ийн нууц үгийг `.env.production`-д нэмнэ, `DATABASE_URL`-ийг хоёр болгоно (`DEPLOYMENT.md`-д).

## 5. SQL (санал, dev дээр туршина)
```sql
BEGIN;
-- app role (нууц үгийг deploy үед тавина)
CREATE ROLE taskflow_app LOGIN PASSWORD :'app_password' NOBYPASSRLS;
GRANT CONNECT ON DATABASE taskflow TO taskflow_app;
GRANT USAGE ON SCHEMA public TO taskflow_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO taskflow_app;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO taskflow_app;
ALTER DEFAULT PRIVILEGES FOR ROLE taskflow IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO taskflow_app;

-- хүснэгт бүрт (organization_id-тай 6 хүснэгт)
-- notifications, audit_logs, chat_messages, letters, annual_leave_requests, roles
ALTER TABLE notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE notifications FORCE ROW LEVEL SECURITY;
CREATE POLICY org_isolation ON notifications
  USING (organization_id = nullif(current_setting('app.org_id', true), '')::uuid)
  WITH CHECK (organization_id = nullif(current_setting('app.org_id', true), '')::uuid);
-- … ижил загвараар audit_logs, chat_messages, letters, annual_leave_requests

-- roles: системийн дүр (organization_id NULL) бүгдэд уншигдана, бичихгүй
ALTER TABLE roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE roles FORCE ROW LEVEL SECURITY;
CREATE POLICY org_isolation_read ON roles FOR SELECT
  USING (organization_id IS NULL OR organization_id = nullif(current_setting('app.org_id', true), '')::uuid);
CREATE POLICY org_isolation_write ON roles FOR ALL
  USING (organization_id = nullif(current_setting('app.org_id', true), '')::uuid)
  WITH CHECK (organization_id = nullif(current_setting('app.org_id', true), '')::uuid);

-- user_roles: organization_id багана байхгүй → users-ээр дамжуулна (users өөрөө RLS-гүй)
ALTER TABLE user_roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE user_roles FORCE ROW LEVEL SECURITY;
CREATE POLICY org_isolation ON user_roles
  USING (EXISTS (SELECT 1 FROM users u WHERE u.id = user_roles.user_id
                 AND u.organization_id = nullif(current_setting('app.org_id', true), '')::uuid))
  WITH CHECK (EXISTS (SELECT 1 FROM users u WHERE u.id = user_roles.user_id
                 AND u.organization_id = nullif(current_setting('app.org_id', true), '')::uuid));
COMMIT;

-- Rollback (хүснэгт бүрт):
-- DROP POLICY org_isolation ON <t>; ALTER TABLE <t> NO FORCE ROW LEVEL SECURITY; ALTER TABLE <t> DISABLE ROW LEVEL SECURITY;
-- DROP POLICY org_isolation_read ON roles; DROP POLICY org_isolation_write ON roles;
-- REVOKE ALL ON ALL TABLES IN SCHEMA public FROM taskflow_app; DROP ROLE taskflow_app;
```
Тэмдэглэл: `FORCE` нь owner-ийг ч хамаардаг. Иймд `taskflow` owner-оор ажилладаг `dbSystem` нь `ALTER ROLE taskflow BYPASSRLS`-тэй байх шаардлагатай (эсвэл тусдаа admin role). Энэ нь production-ий role-ийн тохиргооны өөрчлөлт юм.

## 6. Шалгалт
- Unit: `withOrg` нь `set_config`-ийг транзакц дотор хийдэг эсэх.
- Static: 7 хүснэгтийн хандалт `withOrg`/`dbSystem`-ээр л явдаг эсэх.
- e2e: guard бүхэлдээ (урсгалууд нь мэдэгдэл, амралт, захидал, чатыг хамарна). Нэмж: `app.org_id`-гүй холболтоор 0 мөр буцаадаг эсэхийг DB түвшинд шалгана.
