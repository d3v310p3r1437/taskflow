# 8.1 — Index санал (DB-001, DB-002) — зөвшөөрөл хүлээж буй

Эх сурвалж: dev DB catalog (`pg_indexes`, FK-ийн тэргүүлэх index — `fk-without-index.txt`: **232 FK index-гүй**), 8.0-ын `pg_stat_statements` (хуудас бүрт давтагддаг query), аудитын DB-001/002.

## Хэрхэн хэрэгжүүлэх
- **Drizzle schema-д `index()`** болгон нэмнэ (`db:push` schema-д байхгүй index-ийг устгадаг тул SQL-ээр л нэмж болохгүй). Нэр нь доорх SQL-тэй яг ижил.
- **Dev:** `npm run db:push`.
- **Production:** `migrations/phase8-indexes.sql` (`CREATE INDEX CONCURRENTLY IF NOT EXISTS …`, транзакцгүй — түгжихгүй) → дараа нь `db:push` index-үүдийг аль хэдийн байгаа гэж үзэж юу ч өөрчлөхгүй (dev дээр шалгана).
- Өгөгдөл өөрчлөгдөхгүй. Бичилтэд бага зэрэг зардал нэмнэ (~10 байгууллага/200 хэрэглэгчид мэдэгдэхгүй).

## A. Халуун замууд (DB-001) — хуудас бүр / polling
| # | Index | Хэрэглэгддэг query |
|---|---|---|
| 1 | `notifications_user_created_idx ON notifications (user_id, created_at DESC)` | хонх, `/notifications` жагсаалт |
| 2 | `notifications_user_unread_idx ON notifications (user_id) WHERE is_read = false` | `getUnreadCount` (60 с polling) |
| 3 | `tasks_assignee_status_idx ON tasks (assigned_to, status)` | layout-ийн хугацаа хэтэрсэн/дөхсөн, «Миний даалгавар» |
| 4 | `tasks_assigned_by_idx ON tasks (assigned_by)` | «Миний өгсөн» |
| 5 | `tasks_org_unit_idx ON tasks (organization_id, org_unit_id)` | нэгжийн даалгавар |
| 6 | `user_org_units_user_idx ON user_org_units (user_id)` | layout-ийн үндсэн нэгж, эрхийн хүрээ |
| 7 | `user_org_units_unit_idx ON user_org_units (org_unit_id)` | нэгжийн гишүүд |
| 8 | `sessions_user_idx ON sessions (user_id)` | session цуцлах (идэвхгүй болгох, нууц үг солих) |
| 9 | `accounts_user_idx ON accounts (user_id)` | нэвтрэлт |
| 10 | `users_org_idx ON users (organization_id)` | ажилтан/хэрэглэгчийн жагсаалт, аудитор сонголт |
| 11 | `employee_profiles_org_idx ON employee_profiles (organization_id)` | `/hr` |
| 12 | `letter_recipients_user_idx ON letter_recipients (user_id, organization_id)` | ирсэн захидал, уншаагүй тоо (layout) |
| 13 | `letters_sender_sent_idx ON letters (sender_id, sent_at DESC)` | илгээсэн захидал (LET-004 pagination) |
| 14 | `employee_change_requests_org_status_idx ON employee_change_requests (organization_id, status)` | layout-ийн ХН хүлээгдэж буй тоо |
| 15 | `annual_leave_requests_org_status_idx ON annual_leave_requests (organization_id, status)` | амралтын хүсэлтүүд |
| 16 | `annual_leave_requests_employee_idx ON annual_leave_requests (employee_id)` | ажилтны амралт, үлдэгдэл |
| 17 | `audit_logs_actor_idx ON audit_logs (actor_user_id)` | хэрэглэгчээр шүүх |
| 18 | `announcement_reads_user_idx ON announcement_reads (user_id)` | layout-ийн уншаагүй зарлал |
| 19 | `employee_appointments_employee_idx ON employee_appointments (employee_id)` | томилгоо, орлон/хавсран |
| 20 | `employment_history_employee_idx ON employment_history (employee_id)` | ажилтны түүх, ажилласан жил |

## B. «Миний X» (DB-002, `user_id` FK)
`quiz_attempts (user_id)`, `quiz_targets (user_id)`, `live_participants (user_id)`, `crossword_attempts (user_id)`, `crossword_targets (user_id)`, `crossword_participants (user_id)`, `wordsearch_attempts (user_id)`, `wordsearch_targets (user_id)`, `wordsearch_participants (user_id)`, `survey_responses (user_id)`, `kpi_values (user_id)`, `feed_reactions (user_id)`, `feed_poll_votes (user_id)`, `kudos_recipients (user_id)`, `announcement_targets (user_id)`, `announcement_reactions (user_id)`, `message_reactions (user_id)`, `schedule_entries (employee_id)`, `performance_evaluations (employee_id)` — нэр `<table>_user_idx` / `<table>_employee_idx`. (19)

## C. Хамрахгүй (тэмдэглэв)
Үлдсэн ~190 FK (ихэнх нь `organization_id` нь өөр composite-ийн эхэнд биш, эсвэл зөвхөн cascade-д хэрэглэгддэг; soft delete тул устгал ховор) — Бага; ачаалал өсөхөд `fk-without-index.txt`-ээс нэмнэ.

## Шалгалт
`EXPLAIN` (dev, `enable_seqscan=off`-гүйгээр жижиг өгөгдөлд seq scan сонгоно — тиймээс төлөвлөгөөний ашиглалтыг `enable_seqscan=off`-оор шалгана), `queries.spec.ts` өмнө/дараа, `verify --e2e`.
