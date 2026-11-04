# Модуль: Мэдээллийн урсгал (feed)

## 1. Зорилго
Байгууллагын дотоод "нийгмийн сүлжээ" маягийн мэдээллийн урсгал. Ажилтнууд энгийн пост (текст + зураг/видео), магтаал (kudos — үнэт зүйлтэй холбосон), санал асуулга (poll) нийтэлж, emoji reaction болон сэтгэгдэл үлдээнэ. Систем төрсөн өдөр, ажилласан жилийн ой, шинэ ажилтан, томилгоо, цол (badge_tier) зэрэг автомат баярын пост үүсгэнэ. Модератор (`feed:moderate`) дурын пост/сэтгэгдэл устгаж, энгийн постыг бэхэлнэ (дээд тал 3).

## 2. Үйлдлүүд
- Энгийн пост нийтлэх (≤5000 тэмдэгт, ≤10 медиа: зураг ≤10MB, видео ≤50MB).
- Магтаал илгээх: 1–20 хүлээн авагч + заавал нэг үнэт зүйл + сонголтот мессеж.
- Санал асуулга үүсгэх: асуулт, 2–10 сонголт, нэргүй/олон сонголт, дуусах хугацаа (сонголтот).
- Санал өгөх / саналаа солих.
- Emoji reaction нэмэх/хасах (зөвшөөрөгдсөн emoji жагсаалтаас).
- Сэтгэгдэл бичих, харах, устгах.
- Өөрийн пост устгах (soft delete); модератор дурын пост/сэтгэгдэл устгах.
- Модератор энгийн пост бэхлэх/бэхэлгээ цуцлах.
- Хязгааргүй гүйлгээ (cursor pagination, 10 пост/хуудас).
- Медиа lightbox-оор үзэх.

## 3. Бизнесийн дүрмүүд
| # | Дүрэм | Байршил |
|---|---|---|
| 1 | Энгийн постын агуулга 1–5000 тэмдэгт заавал (медиатай ч хоосон байж болохгүй) | `src/server/actions/feed.ts:220-225` |
| 2 | Нэг постод ≤10 медиа | `src/server/actions/feed.ts:239`, `:345`; UI `PostComposer.tsx:84-85` |
| 3 | Пост + медиа оруулга нэг транзакцид | `src/server/actions/feed.ts:249-274` |
| 4 | Магтаал: өөрийгөө хүлээн авагчаас хасаж, давхардлыг Set-ээр арилгана | `src/server/actions/feed.ts:333` |
| 5 | Магтаал: 1–20 хүлээн авагч, `valueId` UUID заавал, мессеж ≤5000 (хоосон байж болно) | `src/server/actions/feed.ts:314-321` |
| 6 | Үнэт зүйл тухайн org-ийнх, `is_active=true` байх ёстой | `src/server/actions/feed.ts:349-355` |
| 7 | Хүлээн авагч тухайн org-ийн идэвхтэй хэрэглэгч байх; хүчинтэй нь 0 бол алдаа (зарим нь хүчингүй бол чимээгүй хасагдана) | `src/server/actions/feed.ts:357-371` |
| 8 | Магтаал + хүлээн авагч + медиа нэг транзакцид, `kudos_recipients` `onConflictDoNothing` | `src/server/actions/feed.ts:379-413` |
| 9 | Санал асуулга: асуулт 1–500, сонголт 2–10 (тус бүр 1–200), `closesAt` ISO datetime | `src/server/actions/feed-poll.ts:18-27` |
| 10 | Post + poll + options нэг транзакцид | `src/server/actions/feed-poll.ts:53-86` |
| 11 | Санал өгөх: poll org-д харьяалагдах, хаагдаагүй (`closesAt <= now` бол хаалттай), нэг сонголттой бол ≤1 option, option тухайн poll-ынх | `src/server/actions/feed-poll.ts:157-185` |
| 12 | Санал солих = хуучин саналыг устгаад шинээр оруулах (транзакц) ; хоосон массив = санал буцаах | `src/server/actions/feed-poll.ts:188-208` |
| 13 | Нэргүй poll-д сонгогчдын нэр буцаахгүй; нэртэй бол option бүрт ≤20 нэр | `src/server/actions/feed.ts:938-944` |
| 14 | Poll-ын хувь = `round(voteCount/total*100)`, total=0 бол 0 (0-д хуваахаас хамгаалсан) | `PollCard.tsx:47` |
| 15 | Reaction зөвхөн `ALLOWED_EMOJIS`-д байгаа emoji; toggle (байвал устгах, байхгүй бол нэмэх); unique(post,user,emoji) | `src/server/actions/feed.ts:1124-1157`, `src/db/schema/feed.ts:57` |
| 16 | Reaction tooltip-д emoji тус бүрт ≤10 нэр | `src/server/actions/feed.ts:197` |
| 17 | Сэтгэгдэл 1–1000 тэмдэгт | `src/server/actions/feed.ts:1168-1173` |
| 18 | Сэтгэгдэл ачаалал: хамгийн эртний 50 (asc, limit 50) | `src/server/actions/feed.ts:1275-1276` |
| 19 | UI-д сүүлийн 5 сэтгэгдэл, "N сэтгэгдэл цааш үзэх" | `CommentSection.tsx:12,32-33` |
| 20 | Устгах эрх: зохиогч эсвэл `feed:moderate`; авто пост (author NULL) зөвхөн модератор | `src/server/actions/feed.ts:679-681`, `:980-982` |
| 21 | Устгал нь soft delete (`deleted_at`, `deleted_by`) | `src/server/actions/feed.ts:984-987`, `:1317-1320` |
| 22 | Модератор бусдын пост/сэтгэгдэл устгавал audit log | `src/server/actions/feed.ts:989-998`, `:1322-1332` |
| 23 | Пин: зөвхөн `type="post"`, org-д дээд тал 3; `pg_advisory_xact_lock(hashtext(orgId))`-оор count→update race-ийг арилгасан | `src/server/actions/feed.ts:1010-1056` |
| 24 | Гол урсгал: зөвхөн `type="post"`; пин постууд зөвхөн эхний хуудсанд (pinned_at desc, ≤3) | `src/server/actions/feed.ts:740-778` |
| 25 | Cursor = `createdAt ISO|id`, (created_at, id) desc keyset | `src/server/actions/feed.ts:748-760`, `:787-790` |
| 26 | Хажуу багана: kudos/auto/poll тус бүр сүүлийн 10 | `src/server/actions/feed.ts:800`, `:821-825` |
| 27 | Авто постын харагдах цонх: birthday/anniversary зөвхөн тухайн өдөр, бусад сүүлийн 7 хоног (`event_date` NULL бол `created_at::date`) | `src/server/actions/feed.ts:813-819` |
| 28 | Авто пост давхардал: unique(org, auto_type, subject_user_id, event_date) + `onConflictDoNothing` | `src/db/schema/feed.ts:56`, `src/server/actions/feed-auto.ts:58-69` |
| 29 | Авто: төрсөн өдөр — идэвхтэй, `hide_birthday=false`, сар/өдөр = өнөөдөр | `src/server/actions/feed-auto.ts:37-54` |
| 30 | Авто: ажилласан жил — дотоод (`is_internal`) хамгийн эртний `start_date`-ийн сар/өдөр = өнөөдөр, ≥1 жил | `src/server/actions/feed-auto.ts:73-103` |
| 31 | Авто: шинэ ажилтан — profile үүссэн ≤7 хоног, `profile_status="active"` | `src/server/actions/feed-auto.ts:122-140` |
| 32 | Авто: томилгоо — `is_current` томилгоо ≤7 хоногт үүссэн | `src/server/actions/feed-auto.ts:160-177` |
| 33 | Авто шалгалт org бүрт өдөрт нэг удаа (process-ийн санах ойн cache, өдрийг PG `CURRENT_DATE`-аас) | `src/server/actions/feed-auto.ts:19`, `:30-34` |
| 34 | Медиа upload: MIME whitelist + өргөтгөл таарах + magic bytes шалгалт; нэрийг sanitize; `feed/{orgId}` хавтаст private storage | `src/server/actions/feed-upload.ts:10-48`, `:77-104` |
| 35 | Медиа устгах: `/uploads/feed/{orgId}/...` зам, orgId = session org, traversal шалгалт | `src/server/actions/feed-upload.ts:121-143` |

## 4. Төлөвийн шилжилт
- Пост: идэвхтэй → устгагдсан (soft, `deleted_at`) — зохиогч эсвэл модератор (`feed.ts:965-1006`). Сэргээх үйлдэл байхгүй.
- Пост: пиндээгүй ↔ пиндсэн — зөвхөн модератор, зөвхөн `post` төрөл (`feed.ts:1012-1112`).
- Poll: нээлттэй → хаалттай (цаг хугацаагаар, `closes_at <= now`; тусдаа төлөвийн багана байхгүй) (`feed.ts:925`, `feed-poll.ts:161-164`).
- Сэтгэгдэл: идэвхтэй → устгагдсан (soft) (`feed.ts:1299-1339`).

## 5. Файлууд
- **Routes:** `src/app/(app)/(guarded)/feed/page.tsx`
- **Components:** `feed/_components/` — `FeedPageClient.tsx` (төлөв, мобайл таб), `FeedList.tsx` (пин + хязгааргүй гүйлгээ), `FeedPost.tsx` (төрлөөр чиглүүлэгч + энгийн пост), `KudosCard.tsx`, `AutoCelebrationCard.tsx`, `PollCard.tsx`, `FeedSidebar.tsx`, `FeedReactionBar.tsx`, `CommentSection.tsx`, `MediaGrid.tsx`, `MediaViewer.tsx`, `PostComposer.tsx`; shared: `src/components/shared/EmojiPicker.tsx`
- **Actions:** `src/server/actions/feed.ts`, `feed-poll.ts`, `feed-upload.ts`, `feed-auto.ts`
- **Schema:** `src/db/schema/feed.ts`
- **Lib:** `src/lib/emoji-categories.ts` (chat-ийн emoji өгөгдлийг re-export), `src/lib/utils/emoji.ts` (`isEmojiOnly`, `countEmoji`)
- Холбогдох гадаад файл: `src/app/(app)/layout.tsx:60` (авто шалгалт дуудах), `src/server/actions/org-values.ts` (үнэт зүйл/хэрэглэгч жагсаалт), `src/server/actions/badges-auto.ts:118` (badge_tier авто пост), `src/lib/badges/featured.ts`, `src/app/uploads/[...path]/route.ts` (медиа үйлчлэх), `src/lib/default-roles.ts:19`, `scripts/seed.ts:136,263`.

## 6. Өгөгдлийн хүснэгтүүд
| Хүснэгт | Гол багана | FK / cascade | Unique / index | org_id |
|---|---|---|---|---|
| `org_values` | name, description, icon, color, sort_order, is_active | org cascade | (org, sort_order) | ✔ |
| `feed_posts` | author_id (NULL=систем), content, type(post/kudos/poll/auto), value_id, auto_type, subject_user_id, event_date, badge_definition_id, badge_tier_level, is_pinned, pinned_at, deleted_at, deleted_by | org cascade, author cascade, value set null, subject cascade; `badge_definition_id` FK-гүй | unique(org, auto_type, subject_user_id, event_date); (org, created_at); (org, pinned_at) | ✔ |
| `feed_post_media` | post_id, file_url, file_type, file_name, file_size, sort_order | post cascade; **org FK байхгүй** | — | ✔ (FK-гүй) |
| `feed_reactions` | post_id, user_id, emoji | post/user cascade; org FK-гүй | unique(post, user, emoji) | ✔ (FK-гүй) |
| `feed_comments` | post_id, author_id, content, deleted_at | post/org/author cascade | (post, created_at) | ✔ |
| `kudos_recipients` | post_id, user_id | post/user cascade; org FK-гүй | unique(post, user) | ✔ (FK-гүй) |
| `feed_polls` | post_id (unique), question, is_anonymous, multiple_choice, closes_at | post/org cascade | post_id unique | ✔ |
| `feed_poll_options` | poll_id, text, sort_order | poll cascade; org FK-гүй | — | ✔ (FK-гүй) |
| `feed_poll_votes` | poll_id, option_id, user_id | poll/option/user cascade | unique(poll, user, option) | ✔ (FK-гүй) |

(`src/db/schema/feed.ts:7-151`)

## 7. Server action / API route
| Нэр | Зорилго | Эрх | Org шүүлтүүр | Транзакц | Revalidate |
|---|---|---|---|---|---|
| `createPost` (`feed.ts:227`) | Энгийн пост | `requireSession` л | session orgId | ✔ | `/feed` |
| `createKudos` (`feed.ts:323`) | Магтаал | session | ✔ (value, хэрэглэгч org-оор) | ✔ | `/feed` |
| `getMainFeed` (`feed.ts:734`) | Гол урсгал | session | ✔ | — | — |
| `getSidebarFeed` (`feed.ts:802`) | Хажуу багана | session | ✔ | — | — |
| `deletePost` (`feed.ts:965`) | Soft delete | зохиогч эсвэл `feed:moderate` | ✔ | — | `/feed` |
| `pinFeedPost` (`feed.ts:1012`) | Бэхлэх | `feed:moderate` (`hasFeedModerate`, inline) | ✔ | ✔ + advisory lock | `/feed` |
| `unpinFeedPost` (`feed.ts:1078`) | Бэхэлгээ цуцлах | `feed:moderate` | ✔ | — | `/feed` |
| `toggleReaction` (`feed.ts:1116`) | Reaction | session | ✔ | — | — |
| `addComment` (`feed.ts:1175`) | Сэтгэгдэл | session | ✔ | — | `/feed` |
| `getComments` (`feed.ts:1250`) | Сэтгэгдэл жагсаах | session | comment org-оор | — | — |
| `deleteComment` (`feed.ts:1299`) | Сэтгэгдэл устгах | зохиогч эсвэл `feed:moderate` | ✔ | — | `/feed` |
| `createPoll` (`feed-poll.ts:29`) | Санал асуулга | session | ✔ | ✔ | `/feed` |
| `votePoll` (`feed-poll.ts:137`) | Санал өгөх | session | ✔ | ✔ | `/feed` |
| `uploadFeedMedia` (`feed-upload.ts:67`) | Файл хуулах | session | `feed/{orgId}` | — | — |
| `deleteFeedMedia` (`feed-upload.ts:121`) | Файл устгах | session (эзэмшигч шалгахгүй) | orgId замаар | — | — |
| `checkAutoFeedPosts` (`feed-auto.ts:23`) | Авто баярын пост | дуудагч layout (session) | ✔ | — (idempotent) | `/feed` |

Тэмдэглэл: `requirePermission()` helper огт ашиглагдаагүй; модерацийн эрхийг `getMyPermissions()`-оор inline шалгана (`feed.ts:161-164`) — CLAUDE.md-ийн "No inline permission checks" конвенцоос зөрнө.

## 8. Background / lazy check
- `checkAutoFeedPosts` — app layout бүр ачаалагдахад дуудагдана (`src/app/(app)/layout.tsx:60`), org бүрт өдөрт нэг удаа (in-memory `orgDailyCache`, `feed-auto.ts:19,33-34`). Cron/queue байхгүй. Сервер дахин эхлэхэд cache цэвэрлэгдэж, unique index давхардлаас хамгаална.
- `badge_tier` авто постыг badges модуль (`src/server/actions/badges-auto.ts:118`) үүсгэдэг.
- SSE / real-time байхгүй — шинэ пост бусдад хуудас дахин ачаалахад л харагдана.

## 9. Мэдэгдэл
| Хэзээ | Хэнд | Байршил |
|---|---|---|
| Магтаал илгээхэд | Хүлээн авагч бүр (`kudos_received`, actor нэртэй) | `feed.ts:415-425` |
| Сэтгэгдэл бичихэд | Постын зохиогч (өөрөө биш, авто пост биш) (`feed_comment`) | `feed.ts:1215-1225` |
Reaction, санал, пин, модераторын устгал мэдэгдэл явуулахгүй.

## 10. Үүрэг бүрийн эрх
| Үйлдэл | super-admin | org-admin | HR | Нэгжийн удирдлага | Энгийн ажилтан | Тест өгөгч |
|---|---|---|---|---|---|---|
| Урсгал харах, пост/магтаал/poll үүсгэх, reaction, сэтгэгдэл | ✔ | ✔ | ✔ | ✔ | ✔ | Route-оор хумигдана (`/quiz`); server action session-оор л хамгаалагдсан тул шууд дуудвал боломжтой (шалгах) |
| Өөрийн пост/сэтгэгдэл устгах | ✔ | ✔ | ✔ | ✔ | ✔ | — |
| Бусдын/авто пост устгах, сэтгэгдэл устгах (`feed:moderate`) | ✔ (`*`) | ✔ (`default-roles.ts:19`, `seed.ts:263`) | — | — | — | — |
| Пин/пин цуцлах (`feed:moderate`) | ✔ | ✔ | — | — | — | — |
| Үнэт зүйл тохируулах (`values:manage`, гадаад модуль) | ✔ | ✔ | — | — | — | — |

## 11. Хэрэглэгчийн урсгалууд
**Энгийн пост:** PostComposer "Пост" таб → текст/медиа → "Нийтлэх" → файл бүрийг `uploadFeedMedia` (MIME/ext/magic шалгалт, `feed/{orgId}`) → `createPost` (Zod 1–5000, ≤10 медиа) → транзакцаар `feed_posts` + `feed_post_media` → `revalidatePath` → клиент урсгалын эхэнд нэмнэ, toast. Алдаа гарвал хуулсан файлуудыг `deleteFeedMedia`-аар устгана (`PostComposer.tsx:102-147`).

**Магтаал:** "Магтаал" таб → `getActiveOrgValues` + `getOrgActiveUsersForKudos` lazy ачаална → хүлээн авагч + үнэт зүйл сонгох → `createKudos` → өөрийгөө хасах, Zod, value/хэрэглэгч org шалгах → транзакц → хүлээн авагч бүрт notify → хажуу баганын "Магтаал" хэсэгт нэмэгдэнэ.

**Санал асуулга:** "Санал" таб → асуулт, сонголт, тохиргоо, `datetime-local` → `createPoll` (Zod) → транзакц → хажуу баганад. Санал өгөх: нэг сонголттой бол дармагц `votePoll`; олон сонголттой бол сонгоод "Санал илгээх" → сервер хуучныг устгаж шинийг оруулна → клиент тоолуурыг локалаар засна (`FeedPageClient.tsx:79-100`).

**Reaction:** SmilePlus → portal picker → emoji → `toggleReaction` → бүх reaction-ыг дахин угсарч буцаана.

**Сэтгэгдэл:** "Сэтгэгдэл бичих" → `getComments` (эхний 50) → бичих, Ctrl+Enter → `addComment` → зохиогчид notify. Хажуу баганын картууд (`compact`) read-only.

**Модераци:** `feed:moderate`-тэй хэрэглэгч постын Pin товч → `pinFeedPost` (advisory lock, ≤3) → audit; Trash → ConfirmDialog → `deletePost` → audit.

**Авто пост:** Хэрэглэгч аль ч (app) хуудас нээхэд layout `checkAutoFeedPosts` → өдрийн эхний хандалтад 4 төрлийн query → `onConflictDoNothing` оруулга.

## 12. Хуудаснууд
| Route | Зорилго | Өгөгдөл | Үйлдэл | Харагдах | Орох зам |
|---|---|---|---|---|---|
| `/feed` | 2 баганат урсгал (lg: 8/4; мобайл: 4 таб) | пин + энгийн пост (10/хуудас), хажуу: kudos/auto/poll ×10 | бүх 2-р хэсгийн үйлдэл | нэвтэрсэн бүх хэрэглэгч (`page.tsx:8-10` session шалгана) | Sidebar цэс (тодорхой цэсний тохиргоо: шалгах боломжгүй — энэ модулийн жагсаалтад ороогүй), мэдэгдлийн линк `/feed` |

## 13. Бусад модультай хамаарал
- **HR:** `employee_profiles` (төрсөн өдөр, `hide_birthday`, `profile_status`), `employment_history` (ажилласан жил), `employee_appointments` (томилгоо) — авто пост (`feed-auto.ts`).
- **Badges:** `badge_tier` авто пост, `resolveFeaturedTiers` аватар хүрээ (`feed.ts:636`), kudos тоо цолны метрик (`src/lib/badges/metrics.ts:125-135`).
- **Org values:** `org_values` (`/settings/values`), `org-values.ts` action.
- **Chat:** emoji жагсаалт `chat/_components/emoji-categories.ts`-ээс (`feed.ts:23`, `FeedReactionBar.tsx:10`, `src/lib/emoji-categories.ts`).
- **Notifications, audit log, storage** дэд бүтэц.

## 14. Хэрэгжилтийн байдал
- Пост/магтаал/poll/reaction/сэтгэгдэл/пин/модераци/авто пост — **бүрэн** ажиллах код.
- Медиатай гэхдээ текстгүй пост — **ажиллахгүй** (UI зөвшөөрдөг, сервер татгалзана; доорх #1).
- Магтаалд медиа хавсаргах — сервер дэмждэг (`feed.ts:327,344-347`) ч UI илгээдэггүй (`PostComposer.tsx:154-158`) → **дутуу/орхисон**.
- Пост засах (edit) — **байхгүй**.
- Real-time шинэчлэл — **байхгүй**.
- 50-аас олон сэтгэгдэл — шинэ нь харагдахгүй (#4) → **дутуу**.

## 15. Анзаарсан асуудлууд
1. **Дунд — Медиа-only пост нийтлэгдэхгүй.** `PostComposer.tsx:60` текстгүй ч медиатай бол "Нийтлэх"-ийг идэвхжүүлдэг, харин `feed.ts:220-225` `content.min(1)` шаардана. Файлууд эхлээд хуулагдаад, дараа нь `createPost` алдаа буцааж устгагдана. Давтах: зөвхөн зураг сонгоод Нийтлэх → "Пост хоосон байж болохгүй."
2. **Дунд — Клиентээс ирсэн медиа URL/төрөл шалгагдахгүй.** `createPost`/`createKudos` (`feed.ts:227-272`, `:399-410`) `fileUrl`, `fileType`, `fileName`, `fileSize`-ийг шууд хадгална; `/uploads/feed/{orgId}/` угтвар, эзэмшил шалгахгүй. Server action-ыг шууд дуудаж гадаад URL (tracking pixel) эсвэл бусдын файлыг постонд оруулж болно; `fileType`-д дурын утга (≤10 тэмдэгт). Давтах: DevTools-оор `createPost("x",[{fileUrl:"https://evil/x.png",fileType:"image",...}])`.
3. **Дунд — `deleteFeedMedia` эзэмшигч шалгахгүй.** `feed-upload.ts:121-143` зөвхөн org-ийн хавтас шалгадаг тул тухайн org-ийн аль ч хэрэглэгч бусдын нийтлэгдсэн постын файлыг (URL-ийг нь мэдвэл — `<img src>`-ээс харагдана) диснээс устгаж чадна. DB-д `feed_post_media` мөр үлдэж, эвдэрсэн зураг болно.
4. **Дунд — Сэтгэгдэл эхний 50-аар таслагдана.** `feed.ts:1275-1276` `asc ... limit(50)` тул 50-аас хойших (хамгийн шинэ) сэтгэгдлүүд хэзээ ч ачаалагдахгүй, харин `commentCount` бүгдийг тоолно (`feed.ts:563-576`). UI "сүүлийн 5"-ыг харуулах гэж байгаа ч (`CommentSection.tsx:33`) бодит сүүлийнх биш.
5. **Дунд — Огнооны timezone.** Авто постын "өнөөдөр" нь PG `CURRENT_DATE` (`feed-auto.ts:30`, `:51-52`, `feed.ts:813-819`) — DB-ийн session timezone-оос хамаарна; UTC бол Улаанбаатарын 00:00–08:00 хооронд өмнөх өдрийг харуулна. Мөн шинэ ажилтан/томилгооны `eventDate` нь `toISOString().slice(0,10)` (UTC) (`feed-auto.ts:143`, `:180`). DB timezone тохиргоо: шалгах боломжгүй.
6. **Дунд — "Томилгоо" авто пост шинэ ажилтанд ч гарна.** `feed-auto.ts:160-177` `is_current` томилгоо 7 хоногт үүссэн бол бүгдийг "албан тушаал дэвшил" гэж үзнэ; шинэ ажилтны анхны томилгоо ч орно → нэг хүнд "Хамт олонд нэгдлээ" + "дэвшил" хоёулаа. Давтах: шинэ ажилтан + томилгоо бүртгээд /feed нээх.
7. **Бага — Өдрийн cache алдаанаас өмнө тогтоогддог.** `feed-auto.ts:33-34` cache-ийг query-ээс өмнө set хийдэг; дунд нь алдаа гарвал (catch чимээгүй, `:197-199`) тухайн өдөр дахин оролдохгүй. Олон instance-д process бүр тусдаа (Docker нэг instance тул одоогоор бага).
8. **Бага — `revalidatePath` render үед дуудагдана.** `feed-auto.ts:196` layout-ын Server Component render дотор (`layout.tsx:60`) дуудагдана; Next.js render үеийн revalidate-ийг дэмждэггүй — алдааг catch залгина. Runtime үйлдэл: шалгах боломжгүй.
9. **Бага — 2-р сарын 29-ний төрсөн өдөр/ой** биш жилүүдэд хэзээ ч тэмдэглэгдэхгүй (`feed-auto.ts:51-52`, `:98-99`).
10. **Бага — Устгасан poll-д санал өгч болно.** `votePoll` (`feed-poll.ts:146-159`) холбогдох `feed_posts.deleted_at`-ыг шалгахгүй. Мөн `createPoll` өнгөрсөн `closesAt`-ыг зөвшөөрнө (`feed-poll.ts:26,51`).
11. **Бага — `toggleReaction` select→delete/insert транзакцгүй** (`feed.ts:1138-1157`); unique index давхардлаас хамгаална, давхар даралтаар үр дүн зөрж болно (UI `isPending`-ээр хаадаг).
12. **Бага — Inline эрх шалгалт, `requirePermission` ашиглаагүй** (`feed.ts:161-164`, `:1017`, `:1083`) — конвенцоос зөрүү. `feed_post_media`, `feed_reactions`, `kudos_recipients`, `feed_poll_options`, `feed_poll_votes`-ийн `organization_id` FK-гүй (`schema/feed.ts:63,76,108,133,144`).
13. **Бага — React hooks нөхцөлт return-ий дараа.** `FeedPost.tsx:39-79` — `useState`/`useHasPermission` эрт return-ий дараа дуудагддаг (Rules of Hooks зөрчил). Post-ын төрөл тогтмол тул практикт эвдрэхгүй ч lint/ирээдүйн эрсдэл.
14. **Бага — Шууд бичигдсэн өнгө / inline style.** `KudosCard.tsx:61,120` ба `AutoCelebrationCard.tsx:115` `text-white` + DB-ээс ирсэн дурын `color` (`style={{backgroundColor}}`) — контраст баталгаагүй; `MediaGrid.tsx:61-63,77`, `MediaViewer.tsx:35-93` `bg-black/*`, `bg-white/*`, `text-black`, `text-white` (lightbox тул зөвшөөрөгдөхүйц); `AutoCelebrationCard.tsx:16-20` `bg-pink-50 dark:...` palette (зөвшөөрөгдсөн). `CommentSection.tsx:171` inline height.
15. **Бага — Монгол бус UI текст:** "Reaction-д алдаа гарлаа." (`feed.ts:1162`), "Буруу emoji." (`feed.ts:1125`), "Emoji нэмэх" (`FeedReactionBar.tsx:163`), `alt="avatar"` (`PostComposer.tsx:260`).
16. **Бага — Composer-ийн аватар** нь ачаалагдсан постуудаас хайгддаг (`FeedPageClient.tsx:126-127`) — хэрэглэгч пост бичээгүй бол "?" харагдана.
17. **Бага — Орхигдсон upload файл.** Хэрэглэгч хуулж байгаад хуудас хаавал/сүлжээ тасарвал `private/uploads/feed/...`-д эзэнгүй файл үлдэнэ; цэвэрлэгч байхгүй.
18. **Бага — Тест өгөгч (quiz:take) хэрэглэгч** feed server action-уудыг шууд дуудаж болох эсэх: action-ууд зөвхөн `requireSession` шалгадаг (`feed.ts:232` г.м.); gate нь route түвшинд. Шалгах боломжгүй (gate-ийн action хамрах хүрээ энэ модульд ороогүй).

## 16. Уншсан файлууд
- [x] src/app/(app)/(guarded)/feed/_components/AutoCelebrationCard.tsx
- [x] src/app/(app)/(guarded)/feed/_components/CommentSection.tsx
- [x] src/app/(app)/(guarded)/feed/_components/FeedList.tsx
- [x] src/app/(app)/(guarded)/feed/_components/FeedPageClient.tsx
- [x] src/app/(app)/(guarded)/feed/_components/FeedPost.tsx
- [x] src/app/(app)/(guarded)/feed/_components/FeedReactionBar.tsx
- [x] src/app/(app)/(guarded)/feed/_components/FeedSidebar.tsx
- [x] src/app/(app)/(guarded)/feed/_components/KudosCard.tsx
- [x] src/app/(app)/(guarded)/feed/_components/MediaGrid.tsx
- [x] src/app/(app)/(guarded)/feed/_components/MediaViewer.tsx
- [x] src/app/(app)/(guarded)/feed/_components/PollCard.tsx
- [x] src/app/(app)/(guarded)/feed/_components/PostComposer.tsx
- [x] src/app/(app)/(guarded)/feed/page.tsx
- [x] src/components/shared/EmojiPicker.tsx
- [x] src/db/schema/feed.ts
- [x] src/lib/emoji-categories.ts
- [x] src/lib/utils/emoji.ts
- [x] src/server/actions/feed-auto.ts
- [x] src/server/actions/feed-poll.ts
- [x] src/server/actions/feed-upload.ts
- [x] src/server/actions/feed.ts
