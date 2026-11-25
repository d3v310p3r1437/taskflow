# 8.7d — Өгөгдлийн бүрэн бүтэн байдлын SQL санал (D-41, SCHED-006, FK нэр) — зөвшөөрөл хүлээж буй

Dry-run: `scripts/dry-run/integrity-8.7.ts` (dev 2026-11-25): буруу төлөвийн утга **0** (18 багана), давхардсан хуваарь **0**, drizzle-тэй таарахгүй FK нэр **3**. Production-д deploy-ийн өмнө `ALLOW_PROD_READONLY=1`-ээр дахин ажиллуулж 0 байгааг баталгаажуулна (0 биш бол зогсоож танд мэдэгдэнэ).

Хэрэгжүүлэх зарчим: бүгд **drizzle schema-д** (`check()`, partial `uniqueIndex().where()`, `foreignKey({ name })`) тодорхойлогдоно — `db:push` тэдгээрийг устгахгүй, хоёр дахь push «өөрчлөлтгүй» байхыг scratch DB дээр шалгана (D-42-ийн CI шалгалтыг үүний дараа нэмнэ). Production-д `migrations/phase8-integrity.sql`.

## A. Төлөвийн CHECK (DB-006) — 18 багана
`<table>_status_check_<hash8> CHECK (status IN (…))` (нэрэнд утгын жагсаалтын hash — drizzle-kit push ижил нэртэй CHECK-ийн өөрчлөгдсөн илэрхийллийг хэрэгжүүлдэггүй тул жагсаалт өөрчлөгдөхөд нэр солигдож push хуучныг устгаж шинийг нэмнэ), утгууд кодын тогтмолоос (`TASK_STATUS`, `ANNUAL_LEAVE_STATUSES`, `QUIZ_STATUS` …): `annual_leave_requests, crosswords, crossword_attempts, meeting_assignment_targets, okr_cycles, okr_objectives, performance_evaluations, quizzes, quiz_attempts, live_sessions, review_cycles, service_requests, surveys, tasks, task_extension_requests, wordsearch_puzzles, wordsearch_attempts, monthly_schedules`.
Production: `ADD CONSTRAINT … NOT VALID` → `VALIDATE CONSTRAINT` (бичилтийг хаахгүй түгжээ).
Нөлөө: кодонд шинэ төлөв нэмэхэд тогтмол + schema хамт өөрчлөгдөнө (нэг эх сурвалж).

## B. SCHED-006 — partial unique index `uq_monthly_schedule_org_wide … WHERE org_unit_id IS NULL`
_(Хэрэгжүүлэлт: `NULLS NOT DISTINCT`-ийг drizzle-kit introspect хийдэггүй тул push бүрд дахин үүсгэдэг байсан — partial unique index-ээр сольсон.)_
`org_unit_id IS NULL` (байгууллагын нийт хуваарь) мөрөнд UNIQUE ажилладаггүй байсан — зэрэг нээхэд хоёр header үүсэх боломжтой. Constraint-ийг дахин үүсгэнэ (dev/prod давхардал 0 байх ёстой).

## C. FK нэр (D-42 — push-ийн мөнхийн зөрүү)
| Хүснэгт | Одоо | Шинэ |
|---|---|---|
| `meeting_assignment_targets.assignment_id` | 63 тэмдэгтээр тайрагдсан нэр (drizzle-ийн нэр 66 тэмдэгт тул push бүрд дахин үүсгэдэг) | `mat_assignment_id_fk` (schema-д `foreignKey({ name })`) |
| `monthly_schedules.approved_by` | `monthly_schedules_approved_by_fkey` (гар SQL) | `monthly_schedules_approved_by_users_id_fk` (`RENAME CONSTRAINT`) |
| `monthly_schedules.locked_by` | `monthly_schedules_locked_by_fkey` | `monthly_schedules_locked_by_users_id_fk` |
Өгөгдөл/ажиллагаа өөрчлөгдөхгүй.

## D. Cascade бодлого (DB-003)
Кодонд хэрэглэгч/байгууллагыг **хатуу устгах зам байхгүй** (soft delete: `users.is_active`, `organizations.is_active`). Гэвч DB-д гараар устгавал түүхэн бичлэг хамт устна:
- `tasks.assigned_by / assigned_to`, `task_extension_requests.requested_by`, `task_actions.actor_id` → `users` **cascade** → **restrict** болгоно (хэрэглэгчийг хатуу устгах гэвэл DB татгалзана; түүх хадгалагдана).
- Бусад (feed `author_id`, audit `organization_id` cascade г.м.) — бодлогыг `DEPLOYMENT.md`/CLAUDE.md-д баримтжуулна: «хэрэглэгч, байгууллагыг хэзээ ч хатуу устгахгүй».
- DB-004 soft delete тууштай бус байдал — зөвхөн баримтжуулна (D-41 (а)).

## Шалгалт
dev: SQL → `db:push` хоёр удаа (хоёр дахь нь өөрчлөлтгүй) → `verify --e2e`; unit тест: CHECK-ийн утга = кодын тогтмол (schema ↔ const синк).
