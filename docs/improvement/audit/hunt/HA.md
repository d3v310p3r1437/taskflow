# Hunt HA — auth-rbac, org-structure, platform, audit, notifications, files, letters, requests, chat, feed, announcements, org-values

Хамрах хүрээ: server action, API route, lib эхэлж; UI зөвхөн XSS/эрх талаас. Хайлтын үед `docs/improvement/` (файлын жагсаалт, BUSINESS_RULES_ANSWERS-аас бусад) уншаагүй. Хайлтын ДАРАА `audit/INDEX.md` ба `audit/sections/*.md`-тэй тулгасан.

## ШИНЭ олдворууд

#### H-HA-01 — Org-admin нь ижил байгууллага дахь super-admin хэрэглэгчийг засч/нууц үгийг нь сольж/идэвхгүй болгож/дүрийг нь хасч чадна
- Ач холбогдол: Ноцтой · Ангилал: В
- Байршил: `src/server/actions/users.ts:276-291` (updateUser), `:448-465` (toggleUserActive), `:483-509` (resetUserPassword); `src/server/actions/roles.ts:450-481` (removeRoleFromUser); `scripts/seed.ts:~299` (super-admin хэрэглэгч `organizationId: org.id`-тэй)
- Тайлбар: Бүх үйлдэл зөвхөн `users:update/toggle` + "зорилтот хэрэглэгч миний org-д байна" гэж шалгана; зорилтот хэрэглэгч super-admin эсэхийг (`isSuperAdmin(target.id)`) хаана ч шалгадаггүй. Super-admin хэрэглэгч нь тодорхой нэг байгууллагад харьяалагддаг тул тэр байгууллагын org-admin `resetUserPassword(superAdminId, "Xxxx1234")` дуудаад нэвтэрч, platform-ын бүрэн эрхийг авна (мөн `removeRoleFromUser`-ээр super-admin дүрийг хасаж, `toggleUserActive`-ээр түгжиж болно). `assignRoleToUser` системийн дүр оноохыг хориглодог боловч хасах/нууц үг солих нь хориглогдоогүй.
- Санал болгох засвар: Мутаци бүрт (update/toggle/reset/assign/removeRole/assignments) `!superAdmin && await isSuperAdmin(target.id)` бол FORBIDDEN буцаа.
- Тулгалт: ШИНЭ (AUTH-003/AUTH-004 нь дүрийн org ба эрхийн таазыг, харин зорилтот super-admin-ыг хамгаалахыг огт дурдаагүй)

#### H-HA-02 — `deleteFolderCascade` нь зөвхөн root хавтасны үүсгэгчийг шалгаад дэд хавтас/файлуудыг бусдын эзэмшлээс үл хамааран устгана
- Ач холбогдол: Дунд · Ангилал: А/В
- Байршил: `src/server/actions/file-repository.ts:977-1020` (эзэмшлийн шалгалт `:988-993`, цуглуулалт `:995`, устгал `:997-1005`)
- Тайлбар: `folder.createdBy !== session.user.id` нь зөвхөн `id` хавтас дээр. `collectFolderContentsRecursively` бүх үр удмын хавтас + бүх файлыг (өөр хүний хуулсан `uploadedBy`, өөр хүний үүсгэсэн дэд хавтас) нэг tx-д устгаж, хадгалагдсан файлыг storage-аас цэвэрлэнэ. Энгийн `deleteFolder`/`deleteRepositoryFile` нь эзэмшил шаарддаг тул cascade нь энэ хамгаалалтыг тойрно. Мөн `moveFolder` нь бусдын файлтай хавтсыг өөрийн хавтас дотор нууж өгч болох бөгөөд дараа нь cascade-ээр цэвэрлэх боломж олгоно.
- Санал болгох засвар: Cascade-д үр удмын хавтас бүрийн `createdBy`, файл бүрийн `uploadedBy` өөрийх (эсвэл Q-27-ын `files:manage` админ) эсэхийг шалгаж, өөрийх биш зүйл байвал татгалз/тоог UI-д харуул.
- Тулгалт: ШИНЭ (G5 хүснэгт "Хавтас cascade устгал — Зөв" гэж тэмдэглэсэн; FILE-002 нь зөвхөн үүсгэгч-гүйгээр засах асуудал)

#### H-HA-03 — Магтаал (kudos) илгээхэд давтамж/хязгаар байхгүй: цолны `kudos_received` тоог хоёр хүн хамтарч хуурамчаар өсгөнө
- Ач холбогдол: Дунд · Ангилал: А/В
- Байршил: `src/server/actions/feed.ts:323-420` (createKudos, зөвхөн ≤20 хүлээн авагч/пост), `:~420-440` (notify), `src/lib/badges/metrics.ts:109-119` (kudos_received = `kudos_recipients` мөрийн тоо)
- Тайлбар: `feed:` эрх, cooldown, өдрийн лимит, нэг хүнд давтан илгээх хориг огт үгүй. А, Б хоёр бие биедээ давтан "магтаал" пост үүсгэж (бүр нь шинэ `kudos_recipients` мөр + мэдэгдэл) `kudos_received` метрикийг хязгааргүй өсгөж, цол/tier-ийг (мөн хэрэв KPI/үнэлгээнд ашиглавал оноог) авна. Мөн хүлээн авагчид мэдэгдлийн урсгалаар spam хийнэ. `createPost`/`createPoll`/`addComment`-д ч rate limit байхгүй.
- Санал болгох засвар: Хүн→хүн хосод өдөрт 1 магтаал тоолох (метрикт distinct sender-ээр), эсвэл илгээгч бүрт өдрийн лимит + `kudos_recipients`-ийн unique(sender, recipient, өдөр).
- Тулгалт: ШИНЭ (BADGE-002 нь устгасан постыг тоолох асуудал; G5 дахь "rate limit" тэмдэглэл зөвхөн typing/letter upload/findWord)

#### H-HA-04 — Зарлалын зохиогч `announcement:manage` эрхээ алдсан ч өөрийн зарлалыг засах/архивлах/пин хийх/уншилт-реакцын жагсаалт харах эрхээ хадгална
- Ач холбогдол: Бага · Ангилал: В
- Байршил: `src/server/actions/announcements.ts:126-130` (`requireAuthorOrManage`), хэрэглэгдэх газрууд `:553`, `:678`, `:839`, `:881`, `:1126`
- Тайлбар: `authorId === userId` бол эрхийн шалгалтгүйгээр нэвтрүүлнэ. Дүрээс нь `announcement:manage`-г хасуулсан (эсвэл ажлаас гарч эрх нь хасагдсан) хэрэглэгч хуучин зарлалынхаа аудитори, агуулга, хавсралтыг өөрчилж, `updateAnnouncement` нь шинэ хүлээн авагчид "Зарлал шинэчлэгдлээ" мэдэгдэл дахин явуулна.
- Санал болгох засвар: Зохиогчийн богино замыг хасаад `announcement:manage`-г үргэлж шаардах (эсвэл зохиогч + одоогийн эрх хоёуланг).
- Тулгалт: ШИНЭ

#### H-HA-05 — Группаас хасагдсан/гарсан гишүүн өөрийн мессежийг засаж/устгаж чадна (гишүүнчлэл дахин шалгагдахгүй)
- Ач холбогдол: Бага · Ангилал: В
- Байршил: `src/server/actions/chat.ts:717-775` (editMessage; `conversationMembers` шалгалтгүй, `conversations` join-д org ч байхгүй), `:777-826` (deleteMessage)
- Тайлбар: Зөвхөн `chatMessages.organizationId` + `senderId === userId` шалгана. `removeGroupMember`-оор хасагдсан хүн хуучин мессежийнхээ id-г мэдэж байвал (клиент cache) `editMessage` дуудаж текстийг дарж бичнэ — өөрчлөлт одоогийн гишүүдэд `message_edited` SSE-ээр дамжина; түүхийг хууран мэхлэх, "гарснаас хойш засвар" хийх боломж.
- Санал болгох засвар: `editMessage`/`deleteMessage`-д `sendMessage`-тэй ижил `conversationMembers` + `conversations.organizationId` join шалгалт нэм.
- Тулгалт: ШИНЭ

#### H-HA-06 — `deleteRole` нь олгогдсон хэрэглэгчдийг шалгахгүй/мэдэгдэхгүй cascade-ээр дүрийг бүх эзэмшигчээс авна
- Ач холбогдол: Бага · Ангилал: Б
- Байршил: `src/server/actions/roles.ts:263-303` (устгал `:285`), `src/db/schema/rbac.ts:42` (`user_roles.role_id` ON DELETE CASCADE)
- Тайлбар: Хэдэн хэрэглэгч энэ дүртэйг тоолохгүй, UI-д хэдэн хүнд нөлөөлөхийг харуулахгүй, audit-д `affectedUsers` бичихгүй. Дүр устахад эзэмшигчид эрхээ чимээгүй алдана (тэр дундаа "орлогч админ" дүр бол байгууллага админгүй болж болно).
- Санал болгох засвар: Оноогдсон хэрэглэгч байвал устгалыг блоклох эсвэл тоог ConfirmDialog-д харуулж, audit metadata-д хэрэглэгчийн тоог бич.
- Тайлбар-тулгалт: ШИНЭ

#### H-HA-07 — Идэвхгүй болгосон эцэг нэгжийн дор дэд нэгжийг дангаар идэвхжүүлж болно (шатлалын тууштай байдал алдагдана)
- Ач холбогдол: Бага · Ангилал: А/Б
- Байршил: `src/server/actions/org-units.ts:279-285` (toggle on), `:224-235` (updateOrgUnit `isActive`)
- Тайлбар: Идэвхгүй болгоход бүх үр удмыг cascade-ээр хаадаг (`:265-278`) боловч идэвхжүүлэхэд ба `updateOrgUnit`-ийн `isActive=true`-д эцэг нэгж идэвхтэй эсэхийг шалгадаггүй. Тиймээс идэвхгүй салбарын дор "идэвхтэй" нэгж үүсч, `eq(orgUnits.isActive, true)`-аар сонгогдох жагсаалтад (зарлал, захидал) орно.
- Санал болгох засвар: Идэвхжүүлэхдээ `parent.isActive` шаардах (эсвэл эцгийг хамт идэвхжүүлэх сонголт).
- Тулгалт: ШИНЭ

#### H-HA-08 — `isSuperAdmin` нь `user_roles`-ийг `.limit(20)`-оор таслаад super-admin дүрийг алдаж болно; мөн session cookie cache нь идэвхгүй/нууц үг солилтыг 5 минут хоцрууна
- Ач холбогдол: Бага · Ангилал: В/Ж
- Байршил: `src/lib/rbac/index.ts:43-48` (`.limit(20)`, эрэмбэгүй); `src/lib/auth/server.ts:110-113` (`cookieCache.maxAge = 5*60`)
- Тайлбар: (1) 20-оос олон дүртэй хэрэглэгчийн дүрүүдээс тодорхойгүй 20-г л авч super-admin эсэхийг шийднэ → тохиолдлоор super-admin эрх алдагдана. (2) `resetUserPassword`/`changeMyPassword` нь DB-ийн `sessions`-ийг устгадаг (`users.ts:547`, `change-password.ts:291`) боловч Better-Auth cookieCache идэвхтэй тул цуцалсан session 5 минут хүртэл хүчинтэй хэвээр. AUTH-002-ийн (идэвхгүй хэрэглэгчийн session) нэмэлт.
- Санал болгох засвар: (1) `limit`-ийг арилгаж нэг JOIN-оор `EXISTS(is_system AND name='super-admin')` шалга. (2) Нууц үг reset/идэвхгүй болгох үед cookieCache-ийг идэвхгүй болгох эсвэл maxAge-ийг 30-60 сек болго.
- Тулгалт: ШИНЭ (AUTH-002 нь session-ийг 7 хоногоор дурдсан, cookieCache-ийг үгүй)

#### H-HA-09 — Бага зэргийн оролтын шалгалтын цоорхойнууд (org-values, notifications, чат/feed)
- Ач холбогдол: Бага · Ангилал: Г
- Байршил: `src/server/actions/org-values.ts:34-39` (`color`/`icon` дурын мөр; KudosCard `style={{backgroundColor: color}}` `KudosCard.tsx:37,62`), `:259-271` (`reorderOrgValues(orderedIds)` — хэмжээ/UUID/давхардал шалгалтгүй, N update); `src/server/actions/notifications.ts:22-44` (`getMyNotifications(limit)` клиентийн limit хязгааргүй, offset/хуудаслалтгүй); `src/server/actions/chat.ts:1007-1015` (mention label `:566-577` нь бодит нэртэй тулгагддаггүй — жинхэнэ гишүүний id-д дурын харагдах нэр өгч болно)
- Тайлбар: `color` hex эсэхийг шалгадаггүй тул CSS утга (`url(...)` г.м) хадгалагдаж feed-д инлайн style болно; `limit=1e9` өгвөл хэрэглэгч өөрийн бүх мэдэгдлийг татна; mention `{id: <жинхэнэ гишүүн>, label: "Захирал"}` нь бусдад хуурамч нэрээр highlight харуулна.
- Санал болгох засвар: `color` → `/^#[0-9a-f]{6}$/i`; `reorderOrgValues` → `z.array(z.string().uuid()).max(100)`; `limit` → `min(…, 100)` + cursor; mention label-ийг серверт гишүүний бодит нэрээр дарж бич.
- Тулгалт: ШИНЭ

## Давхардал (шалгаж, өмнө бүртгэгдсэн болохыг баталгаажуулсан)

| Олдсон зүйл | Давхардал |
|---|---|
| `unit-types` update/move/delete/toggle/getUnitTypes org/эрхгүй | ORG-001 / SEC-001 |
| `deleteOrgUnit` чимээгүй cascade (user_org_units) | ORG-002 |
| `forceChangePassword` одоогийн нууц үг/төлөв шалгадаггүй | AUTH-001 |
| Идэвхгүй хэрэглэгч session; sign-in hook имэйл case bypass; имэйл case | AUTH-002 / AUTH-006 |
| `assignRoleToUser` дүрийн org; `setRolePermissions` таазгүй | AUTH-003 / AUTH-004 |
| `getUserRoles` org шүүлтгүй; `getUserById` passwordHash | AUTH-005 / G1:207 |
| mustChangePassword зөвхөн layout-д | AUTH-009 |
| sign-up/rate-limit | AUTH-008 |
| org create tx-гүй, org-admin `isActive` | ORG-005 |
| org-unit parent/unitType/position cross-org; assignments атомик биш | ORG-003 / ORG-004 |
| avatar/logo upload шалгалтгүй (public/uploads) | PLAT-002 |
| `checkAutoFeedPosts(orgId)` client-callable | PLAT-004 / SEC-001 |
| Sanitizer `class` (UI overlay) | BRIEF-005 |
| audit дутуу/IP/failure; export 5000, limit/offset | AUD-001 / G1:310 |
| `/uploads/[...path]` org түвшний л хандалт | FILE-005 |
| `delete*File` эзэмшил шалгадаггүй (chat/feed/announcement) | FILE-006 |
| bodySizeLimit 6mb vs 10/20/50MB | FILE-001 |
| файл зөвхөн үүсгэгч засна; getFolderPath/searchFiles label leak | FILE-002 / G5:371 |
| letters `attachments` шалгагдаагүй; body/recipients хязгааргүй; жагсаалт slice | LET-001 / LET-002 / LET-004 |
| requests status race, auto in_progress, attachment meta, `::date` TZ | REQ-001 / REQ-003 / REQ-005 / REQ-006 |
| chat attachment, markAsRead, replyTo cross-conv, phone leak, SSE | CHAT-001 / 003 / 004 / 009 / 007 |
| feed media URL, comment 50 limit, poll deleted post | FEED-002 / FEED-003 / G5:323 |
| announcements attachmentUrl, empty targets, markRead, getReactionSummary | ANN-002 / ANN-004 / ANN-007 / G5:136 |
| org-values audit | VAL-001 |

## Тоо

ШИНЭ олдвор: **9** — Ноцтой 1 (H-HA-01), Дунд 2 (H-HA-02, H-HA-03), Бага 6 (H-HA-04..09).

Анхаарах: UI-ийн компонентуудыг зөвхөн XSS/эрх талаас (`dangerouslySetInnerHTML` 2 газар: `RichTextContent` ба docx preview — хоёул `sanitizeHtml`-ээр) хурдан шалгасан; `chat-group.ts`, `feed.ts` (getMainFeed/getSidebarFeed) бүрэн мөр мөрөөр биш түлхүүр функцүүдийг уншсан.
