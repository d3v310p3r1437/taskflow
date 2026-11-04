# Модуль: notifications (in-app мэдэгдэл)

## 1. Зорилго
Системийн үйлдлүүдийн (даалгавар, хурал, HR, чат, шагнал…) хэрэглэгчид чиглэсэн in-app мэдэгдлийг `notifications` хүснэгтэд хадгалж, header-ийн хонх (dropdown) болон `/notifications` хуудсаар харуулна. И-мэйл/push байхгүй.

## 2. Үйлдлүүд
- Хонх: уншаагүй тоо (60 сек тутам polling), нээхэд сүүлийн 20, нэгийг уншсан болгох + link руу очих, бүгдийг уншсан болгох — `components/layout/notification-bell.tsx`.
- `/notifications`: сүүлийн 100, мөр дарахад уншсан + link, "Бүгдийг уншсан болгох" — `notifications/page.tsx`, `NotificationItem.tsx`, `MarkAllReadButton.tsx`.
- Илгээх: `notify()` (`src/lib/notify.ts`) — 21 файлаас, ~73 `void notify(...)` дуудлага.

## 3. Бизнесийн дүрмүүд
- `notify`: `userId === actorId` бол өөртөө илгээхгүй — `notify.ts:19`. `body` функц бол actor-ийг DB-ээс уншиж "Х.Нэр" (`lastName[0].firstName`) болгоно — `:22-31`. Алдаа бүгд залгигдана — `:44-46`.
- Уншигдсан/уншаагүйг `is_read` boolean-оор; `read_at` байхгүй.
- `getMyNotifications`/`getUnreadCount`/`markAllAsRead` нь `user_id = session` + `organization_id = session org`-оор шүүнэ — `actions/notifications.ts:22-63,93-114`.
- `markAsRead`: `row.userId === session.user.id` шалгана (өөрийнх биш бол "олдсонгүй") — `:67-91`. Org шалгадаггүй ч user-ээр хангалттай.
- Icon: зөвхөн 4 type (`task_assigned`, `fulfillment_approved|rejected`, `evaluation_received`) emoji-тай, бусад бүгд 🔔 — `NotificationItem.tsx:9-14`, `notification-bell.tsx:15-20` (хоёр газар давхардсан).
- Мөр: уншаагүй бол bold + `bg-accent/5` + цэг. Цаг `timeAgo`.
- Schema (`db/schema/notifications.ts`): `type varchar(50)`, `title`, `body`, `link`, `is_read`, org/user FK cascade. Индекс **байхгүй**.
- Notification-г шууд `db.insert(notifications)`-оор `notify`-г тойрч бичдэг газрууд: `badges-auto.ts:104`, `leave-auto.ts:157` (actor-skip, error-swallow дүрмийг дагахгүй).
- `await notify` 2 газар (`tasks.ts:936,1064`) — CLAUDE.md-ийн "never await" дүрмийг зөрчинө.

## 4. Төлөвийн шилжилт
`is_read`: false → true (нэг чиглэлтэй; дахин "уншаагүй" болгох үйлдэл байхгүй). Устгах/архивлах үйлдэл байхгүй.

## 5. Файлууд
- `src/db/schema/notifications.ts` — схем; `src/lib/notify.ts` — `notify()` helper; `src/server/actions/notifications.ts` — унших/уншсан болгох.
- `src/components/layout/notification-bell.tsx` — header-ийн хонх (dropdown, polling); `header.tsx:67` дотор холбогдоно.
- `notifications/page.tsx`, `_components/NotificationItem.tsx`, `_components/MarkAllReadButton.tsx` — `/notifications` хуудас.

## 6. Өгөгдлийн хүснэгтүүд
`notifications(id, organization_id, user_id, type, title, body, link?, is_read, created_at)`.

## 7. Server action / API route
| Нэр | Зорилго | Эрх | Org шүүлтүүр | Транзакц | Revalidate |
|---|---|---|---|---|---|
| `getMyNotifications(limit=50)` (`actions/notifications.ts:22`) | миний мэдэгдлүүд | `requireSession` (тусгай эрхгүй) | `user_id`=session + `organization_id`=session org | — | — |
| `getUnreadCount` (`:47`) | уншаагүй тоо | `requireSession` | ижил | — | — |
| `markAsRead(id)` (`:67`) | нэгийг уншсан болгох | `requireSession` + `row.userId===session` | user-ээр (org-ийг шалгахгүй) | — (SELECT дараа UPDATE; where-д user байхгүй) | `/notifications` |
| `markAllAsRead` (`:93`) | бүгдийг уншсан | `requireSession` | user + org | — | `/notifications` |
| `notify(params)` (`lib/notify.ts:18`) | мэдэгдэл үүсгэх helper | шалгахгүй (дуудагч шалгана) | дуудагч `organizationId` дамжуулна | — (дуудагчийн транзакцаас гадуур) | — |

API route байхгүй. Анхаар: `markAsRead` UPDATE-ийн `where` нь зөвхөн `id` (SELECT-ээр user шалгасан тул TOCTOU эрсдэл бага).

## 8. Background / lazy check
Модульд өөрийн background ажил байхгүй. Хонх client тал `setInterval` 60 сек-ээр `getUnreadCount` дууддаг. Серверийн lazy check-үүд (`task_due_soon` г.м., `badges-auto`, `leave-auto`) мэдэгдэл үүсгэнэ — шууд insert хийдэг.

## 9. Мэдэгдэл
Энэ модуль нь мэдэгдлийн дэд бүтэц өөрөө. Дуудагчид (`notify(` тоогоор): employee-extra 13, meetings 13, employee-details 10, employee-employment 10, tasks 9, annual-leave 4, employee-change-requests 4, crossword/letters/performance-evaluations/service-requests/wordsearch тус бүр 3, announcements/feed/review-cycles 2, бусад (badges-auto, employees, quiz, quiz-live, survey) 1. Төрлүүд: `task_assigned|submitted|returned|closed|cancelled|due_soon|extension_*`, `meeting_*`, `change_request_submitted`, `hr_profile_updated`, `leave_approved`, `self_evaluation_submitted`, `survey.published` г.м. Хоёр газар `await notify` (`tasks.ts:936,1064`), хоёр газар шууд insert (`badges-auto.ts:104`, `leave-auto.ts:157`).

## 10. Эрхийн загвар — үүрэг × эрх
Тусгай permission key байхгүй — бүх нэвтэрсэн хэрэглэгч зөвхөн **өөрийн** мэдэгдлийг (`user_id=session`) унших/уншсан болгоно.

| Үйлдэл | super-admin | org-admin | HR | Бусад |
|---|---|---|---|---|
| Өөрийн мэдэгдэл харах / уншсан болгох | ✓ | ✓ | ✓ | ✓ |
| Бусдын мэдэгдэл харах | — | — | — | — |

Sidebar-д "Мэдэгдэл" цэс нь permission-гүй; хонх header-д бүгдэд харагдана.

## 11. Хэрэглэгчийн урсгалууд
**Хүлээн авах:** өөр хэрэглэгч үйлдэл хийнэ → `void notify(...)` → `notifications` insert → хонхны polling (≤60 сек) тоог шинэчилнэ.

**Хонхоор:** хонх дарна → сүүлийн 20 → мэдэгдэл дарна → `markAsRead` + dropdown хаагдаж `link` руу очно; "Бүгдийг уншсан болгох" → `markAllAsRead`; "Бүгдийг харах" → `/notifications`.

**Хуудсаар:** `/notifications` → сүүлийн 100 → мөр дарна → `markAsRead` + `router.push(link)` (линкгүй бол refresh); "Бүгдийг уншсан болгох" товч (уншаагүй байвал).

## 12. Хуудаснууд
| Route | Зорилго | Өгөгдөл | Үйлдэл | Харагдах | Орох зам |
|---|---|---|---|---|---|
| `/notifications` | бүх мэдэгдэл | төрөл icon, гарчиг, бие, цаг, уншсан эсэх (сүүлийн 100) | нээх+уншсан болгох, бүгдийг уншсан | session-тэй хэн ч, өөрийнхөө | хонхны "Бүгдийг харах" |
| Header хонх (хуудас биш) | хурдан харах | уншаагүй тоо, сүүлийн 20 | уншсан болгох, link руу очих | бүх (app) хэрэглэгч | header |

Empty state байна (`Bell` icon), skeleton/error state байхгүй.

## 13. Бусад модультай хамаарал
Header (`header.tsx:67`), tasks, meetings, HR/change-request, leave, badges, letters, service_request, feed (kudos/poll), survey, quiz, chat-ээс дуудагдана. Real-time (SSE) холбоогүй — зөвхөн polling.

## 14. Хэрэгжилтийн байдал
- Үүсгэх (`notify`), хонх, жагсаалт, уншсан болгох — **бүрэн** (in-app).
- Real-time (SSE/push) — **байхгүй** (60 сек polling).
- И-мэйл/push, тохиргоо (mute), устгах/архив, retention, pagination — **байхгүй**.
- Type→icon — **хэсэгчлэн** (4 төрөл).

## 15. Анзаарсан асуудлууд
| # | Түвшин | Асуудал | Байршил |
|---|---|---|---|
| 1 | Дунд | Индекс байхгүй. Бүх query `(user_id, organization_id [, is_read], created_at desc)`-ээр шүүгддэг, хэрэглэгч бүр 60 сек тутам polling хийдэг (200 хэрэглэгч → ~3.3 req/сек) → хүснэгт өсөхөд seq scan. `(user_id, is_read, created_at desc)` индекс нэм. | `db/schema/notifications.ts` |
| 2 | Дунд | `getUnreadCount` бүх уншаагүй мөрийг татаж `rows.length` тоолно; `count(*)` хэрэглэх. Polling-ийг visibility-д (`document.hidden`) зогсоох, эсвэл SSE (repo-д SSE бүтэц бий). | `actions/notifications.ts:47-63`, `notification-bell.tsx:37-41` |
| 3 | Дунд | Retention/цэвэрлэгээ байхгүй — хүснэгт хязгааргүй өснө. Уншсанаас 90 хоногийн дараа устгах lazy sweep (project-д cron байхгүй, "check on request" загвар). | schema |
| 4 | Дунд | `notify` алдааг чимээгүй залгидаг (`catch {}`) — алдагдсан мэдэгдлийг мэдэх аргагүй; дор хаяж `console.error`. Мөн дуудагч мутацийн транзакцаас гадуур тул rollback-д мэдэгдэл үлдэж болно. | `notify.ts:44` |
| 5 | Дунд | `notify` тойрсон шууд insert (badges-auto, leave-auto) — actor-skip/нэг форматгүй; нэг helper (`notifyMany`) руу нэгтгэх. Олон хүнд илгээхэд (meeting, announcement) `notify`-г давталтаар дууддаг (N insert + body функц бол N actor query). Batch insert + actor нэг удаа уншдаг болгох. | `notify.ts`, `badges-auto.ts:104`, `leave-auto.ts:157` |
| 6 | Дунд | `await notify` 2 газар CLAUDE.md-тэй зөрчилдөнө (хариу удаашруулна). | `tasks.ts:936,1064` |
| 7 | Бага | Type→icon map 4 type-д л; ~25+ бодит type (`meeting_*`, `task_*`, `leave_approved`, `survey.published`, `kudos`…) 🔔 үзүүлнэ. Map давхардсан (2 файл) → нэг shared модуль; emoji-ийн оронд lucide icon (design convention), type нэршил нийцгүй (`survey.published` vs `task_assigned`). | `NotificationItem.tsx:9`, `notification-bell.tsx:15` |
| 8 | Бага | `/notifications` хуудас 100-аар таслагдана, pagination/шүүлт (уншаагүй, төрөл) байхгүй; нэг мэдэгдлийг устгах/архивлах боломжгүй; empty/skeleton OK. | `page.tsx:8` |
| 9 | Бага | Хонх a11y: `aria-expanded`/`aria-haspopup` байхгүй, Esc хаахгүй, focus trap/буцаалт байхгүй; уншаагүй тоог screen reader-т хэлэхгүй (`aria-label` статик). `handleMarkOne`/`handleMarkAll` алдаа/optimistic rollback байхгүй (action `ok:false` үл хэрэгсэнэ). | `notification-bell.tsx:82-93` |
| 10 | Бага | `link` нээлттэй редирект: `router.push(item.link)` — link-ийг сервер тал үүсгэдэг тул эрсдэл бага, гэхдээ `/`-ээр эхэлдэг эсэхийг шалгадаггүй (хэрэв эх сурвалж хэрэглэгчийн оролт бол). | `NotificationItem.tsx:23` |
| 11 | Бага | Мэдэгдлийн тохиргоо (төрлөөр хаах/mute), и-мэйл/push дамжуулалт байхгүй; "Хэрэглэгч" fallback нэр. `markAsRead` `revalidatePath("/notifications")` хийх ч хонхны тоо client state-аас л шинэчлэгдэнэ (өөр таб синк болохгүй). | — |

## 16. Уншсан файлууд
- [x] src/app/(app)/(guarded)/notifications/_components/MarkAllReadButton.tsx
- [x] src/app/(app)/(guarded)/notifications/_components/NotificationItem.tsx
- [x] src/app/(app)/(guarded)/notifications/page.tsx
- [x] src/components/layout/notification-bell.tsx
- [x] src/db/schema/notifications.ts
- [x] src/lib/notify.ts
- [x] src/server/actions/notifications.ts

