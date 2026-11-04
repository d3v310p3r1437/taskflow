# Модуль: chat (Дотоод чат, SSE, групп, файл upload)

Шалгасан: код өөрчлөөгүй, зөвхөн уншсан. Мөрийн дугаар = `src/` дотор (repo-relative `src/...`).

## 1. Зорилго
Байгууллагын доторх ажилтнууд хоорондоо 1:1 болон групп чатаар бодит цагт (SSE) мессеж, зураг/файл, emoji reaction, @mention, reply, хайлтаар харилцана. Бүх нэвтэрсэн хэрэглэгчид нээлттэй (тусгай permission байхгүй), тенант тусгаарлалт нь `organization_id` + гишүүнчлэлийн шалгалтаар хийгдэнэ. UI нь бүтэн хуудас (`/chat`) ба аль ч хуудсан дээр хөвөх мини цонх + жагсаалтын самбар (`GlobalChatUI`) гэсэн 2 гадаргуутай.

## 2. Үйлдлүүд
- 1:1 чат эхлүүлэх (org-ийн идэвхтэй хэрэглэгч сонгох), групп чат үүсгэх (нэр + гишүүд).
- Мессеж илгээх (текст, 1 файл/зураг, reply, @mention, @бүгд зөвхөн групп), засах, устгах (зөвхөн өөрийн), reaction toggle, мессеж хайх (чат дотор, >=2 тэмдэгт), түүх дээш татах (30/хуудас).
- Бичиж байна (typing), уншсан тэмдэг (direct чат дээр "✓✓"), онлайн/офлайн presence, дууны мэдэгдэл (localStorage `chat_sound`).
- Групп: гишүүн нэмэх/хасах, админ болгох/хасах, нэр солих, гарах (ганц админ бол залгамжлагч сонгож), устгах (админ).
- Мини цонх (дээд тал нь 3), жижигсгэх, жагсаалтын самбар, mobile дээр `/chat` руу шилжинэ (`FloatingChatIcon.tsx:478-480`).

## 3. Бизнесийн дүрмүүд
| # | Дүрэм | Байршил |
|---|---|---|
| 1 | Өөртэйгөө чатлах хориотой; нөгөө хэрэглэгч ижил org + `is_active` байх ёстой | `server/actions/chat.ts:101-115` |
| 2 | 1:1 давхардал: `directKey = sort([a,b]).join("_")` UNIQUE + tx дотор дахин шалгалт + `onConflictDoNothing` + legacy (directKey NULL) double-join | `chat.ts:118-184`, `db/schema/chat.ts:163` |
| 3 | Мессеж идэвхтэй чатад: гишүүн + `conversations.organization_id = orgId` + `deleted_at IS NULL` — бүх action-д давтагдана | `chat.ts:341-355, 544-558, 835-847, 895-909, 1031-1045` |
| 4 | Хоосон мессеж хориотой (текст ба файл хоёул байхгүй). **Текстийн дээд урт сервер дээр хязгаарлагдаагүй** (edit-д 5000) | `chat.ts:538-542`, `chat.ts:724` |
| 5 | Mention: сервер дахин баталгаажуулна — max 50, давхардал хасна, label<=100, `everyone` зөвхөн групп, бусад нь гишүүн байх | `chat.ts:567-583` |
| 6 | Mention-д мэдэгдэл (`notify`) явуулахгүй — зориуд (тайлбар коммент) | `chat.ts:706-707` |
| 7 | msg type серверээр тодорхойлогдоно: attachments байвал эхний файлын `fileType` "image/*" → image, үгүй бол file; `system`-ийг зөвхөн групп action үүсгэнэ | `chat.ts:620-624`, `chat-group.ts:56-70` |
| 8 | Мессеж + хавсралт + `conversations.updated_at` нэг `db.transaction`-д | `chat.ts:627-670` |
| 9 | Засах/устгах: зөвхөн илгээгч, `system` мессеж өөрчлөгдөхгүй, устгасан мессежийг засахгүй. Устгах = soft (`deleted_at`), контент/хавсралт/reaction хариунаас хасагдана | `chat.ts:730-746, 785-801`, `chat.ts:489-513` |
| 10 | Unread = илгээгч биш, system биш, `created_at > last_read_at` (NULL бол бүгд) | `chat.ts:249-269` |
| 11 | Reaction: UNIQUE(message,user,emoji); байвал устгана, үгүй бол оруулна (toggle); emoji<=16 тэмдэгт | `chat.ts:1012, 1047-1061`, schema `:242` |
| 12 | Групп нэр 1..100; групп үүсгэхэд >=1 өөр гишүүн, бүгд ижил org + идэвхтэй; үүсгэгч = admin | `chat-group.ts:127-148, 157-160` |
| 13 | Админ шаардах үйлдэл: add/remove/setRole/rename/delete; "дор хаяж 1 админ" — `pg_advisory_xact_lock(hashtext(convId))` дор | `chat-group.ts:250, 318, 368, 436, 613`, lock `:373, 472, 549` |
| 14 | Гарах: сүүлийн гишүүн → групп soft-delete; ганц админ + бусад байвал татгалзана, `leaveGroupWithSuccessor` атомик | `chat-group.ts:481-504, 547-579` |
| 15 | Файл: 10MB, MIME whitelist (jpg/png/gif/webp/pdf/docx/xlsx), өргөтгөл MIME-тэй таарах, magic bytes, нэр sanitize, хадгалах зам `chat/<orgId>/<uuid>.<ext>` | `server/actions/chat-upload.ts:6-18, 458-474, 437-444` |
| 16 | Устгах файл: URL `/uploads/chat/<orgId>/…`, `..`/NUL хориг, org таарах | `chat-upload.ts:487-502` |
| 17 | Presence: SSE холбогдох үед org-ийн онлайн жагсаалт өгч, бусдад `online` эвент; бүх tab хаагдсанд л `offline` | `api/chat/stream/route.ts:36-41, 51-58`, `lib/chat-emitter.ts:103-112` |
| 18 | Sound/unread: system мессеж unread/дуу өгөхгүй; дуу = харагдахгүй/жижигсгэсэн/tab нуугдсан үед | `components/chat/ChatProvider.tsx:166-201` |

## 4. Төлөвийн шилжилт
Төлөвт машин байхгүй. Амьдралын мөчлөг:
- Мессеж: active → edited (`edited_at`) → deleted (`deleted_at`, буцаахгүй). Зөвхөн илгээгч (`chat.ts:746, 801`).
- Conversation: active → soft-deleted (`deleted_at`) — group admin `deleteGroup` (`chat-group.ts:627-630`) эсвэл сүүлийн гишүүн гарах (`:487`). Direct чатыг устгах/нуух боломжгүй.
- Гишүүний role: member ⇄ admin (`chat-group.ts:390`), хамгийн сүүлийн админыг буулгах боломжгүй (`:385-388`).

## 5. Файлууд
- **Route/хуудас**: `app/(app)/(guarded)/chat/page.tsx`; SSE `app/api/chat/stream/route.ts`; файл татах `app/uploads/[...path]/route.ts` (гадаад).
- **Компонент (бүтэн хуудас)**: `chat/_components/{ChatClient,ConversationList,MessageArea,NewChatModal,GroupChatModal,GroupInfoModal,ReactionBar,emoji-categories,message-utils}`.
- **Глобал UI**: `components/chat/{ChatProvider,GlobalChatUI,FloatingChatIcon,ChatListPanel,MiniChatWindow}.tsx`; mount: `app/(app)/layout.tsx:131,162`.
- **Action**: `server/actions/{chat,chat-group,chat-upload}.ts`.
- **Lib/hook**: `lib/chat-emitter.ts`, `hooks/use-chat-sse.ts`.
- **Schema**: `db/schema/chat.ts`.
- **Холбогдох гадаад**: `lib/rbac/index.ts` (`requireSession`, `getSessionOrgId`), `lib/storage/{index,local}.ts`, `lib/audit` (`writeAuditLog`), `lib/badges/featured`, `components/layout/{header,sidebar}.tsx` (unread badge, nav `/chat` "Дотоод чат"), `next.config.*` (serverActions.bodySizeLimit).

## 6. Өгөгдлийн хүснэгтүүд (`db/schema/chat.ts`)
| Хүснэгт | Гол багана | FK / unique / cascade | org_id |
|---|---|---|---|
| conversations | type(direct/group), name, created_by, direct_key, deleted_at | org→cascade; created_by→users restrict; UNIQUE(direct_key) | Тийм |
| conversation_members | conversation_id, user_id, role(member/admin), joined_at, last_read_at | conv→cascade; user→cascade; UNIQUE(conv,user); idx user | **Үгүй** (conv-оор дамжина) |
| chat_messages | conversation_id, organization_id, sender_id, content(text), type, mentions(jsonb), reply_to(self, set null), edited_at, deleted_at | conv→cascade; org→cascade; sender→restrict; idx(conv,created_at) | Тийм |
| message_attachments | message_id, organization_id, file_url(1000), file_name, file_type, file_size | message→cascade | Тийм |
| message_reactions | message_id, organization_id, user_id, emoji(16) | UNIQUE(msg,user,emoji) | Тийм |

Тэмдэглэл: `reply_to` self-FK нь ижил conversation гэдгийг DB дээр баталгаажуулдаггүй. `conversations.type`, `members.role` нь varchar (enum/CHECK байхгүй). RLS байхгүй (CLAUDE.md-ийн "actual state"-тэй нийцнэ).

## 7. Server action / API route
| Нэр | Зорилго | Эрх / org шүүлтүүр | tx | revalidate |
|---|---|---|---|---|
| `getOrCreateDirectConversation` | 1:1 нээх/үүсгэх | session + target org/active | тийм | үгүй |
| `getMyConversations` | жагсаалт (limit 50) + сүүлчийн мессеж + unread | гишүүн + conv.org | үгүй | — |
| `getMessages(convId,cursor)` | 30/хуудас + member last_read | гишүүн+conv.org | үгүй | — |
| `sendMessage` | илгээх, SSE emit | гишүүн | тийм | үгүй |
| `editMessage` / `deleteMessage` | өөрийн мессеж | msg.org + sender | үгүй (update+emit) | үгүй |
| `sendTyping` | typing эвент | гишүүн | — | — |
| `searchMessages` | ILIKE хайлт <=50 | гишүүн | — | — |
| `markAsRead` | last_read_at + read_receipt | **session л; гишүүн/org шалгахгүй** (`chat.ts:964-1003`) | үгүй | — |
| `toggleReaction` | reaction | msg.org + гишүүн | үгүй (delete→insert) | — |
| `getOrgUsersForChat` | org-ийн идэвхтэй хэрэглэгчид (+phone) | session org | — | — |
| `createGroupConversation`, `addGroupMember`, `removeGroupMember`, `setMemberRole`, `updateGroupName`, `leaveGroup`, `leaveGroupWithSuccessor`, `deleteGroup`, `getGroupMembers` | групп удирдлага | `getMembership` (type=group, org, not deleted) + role admin | create/add/remove/role/leave: тийм | үгүй (SSE) |
| `uploadChatFile`, `deleteChatFile` | upload/устгах | session + org | — | — |
| `GET /api/chat/stream` | SSE | `auth.api.getSession` + `getSessionOrgId` | — | — |

Бүх action `try/catch`-ээр ерөнхий монгол алдаа буцаана; Zod ашигладаггүй (конвенцоос хазайлт), `requirePermission` ашигладаггүй (зөвхөн `requireSession`). `revalidatePath` огт байхгүй — бодит цагийн төлөв SSE + клиент state-д тулгуурлана.

## 8. Background / SSE / lazy
- **SSE** `GET /api/chat/stream` (`route.ts:9-69`): session шалгана, `orgId`-г DB-ээс (`getSessionOrgId`, клиентэд найдахгүй), `ReadableStream`, 25 сек heartbeat (`:43-49`), `cancel()`-д unsubscribe + (сүүлийн tab бол) `offline` эвент.
- **Emitter** `lib/chat-emitter.ts`: `global._chatControllers: Map<userId,{ctrls:Set,orgId}>` — in-memory, нэг instance (коммент `:1-2`). Эвентийг **userId-аар** хаяглаж явуулдаг (`emit`), org-ийн хэмжээнд зөвхөн presence (`emitToOrg`). Хаяг нь action-уудад DB-ээс авсан гишүүдийн жагсаалтаас гардаг тул эрх/org тусгаарлалт action түвшинд хэрэгжинэ (SSE stream нь өөрөө зөвхөн өөрийн userId-ийн хоолойг сонсдог → өөр хүний эвент авах боломжгүй). Эвентүүд: new_message, message_edited/deleted, reaction_update, typing, read_receipt, conversation_read(self), conversation_created/deleted, member_added/removed/role_changed, group_updated, presence_update/changed (`hooks/use-chat-sse.ts:7-83`).
- **Клиент** `use-chat-sse.ts`: нэг `EventSource`, exponential backoff 500ms..30s (`:373`), `ChatProvider` нэг холболтоор бүх surface-д `subscribeSSE`-ээр түгээнэ.
- Lazy/cron байхгүй.

## 9. Мэдэгдэл
`notify()` дуудлага **байхгүй**. Mention-д мэдэгдэл зориуд өгдөггүй (`chat.ts:706-707`). Зөвхөн in-page SSE + дууны сэрэмжлүүлэг + header unread badge (`components/layout/header.tsx:41-63`). Группын үүсгэх/устгах нь `writeAuditLog`-д бичигдэнэ (`chat-group.ts:168-178, 632-642`); бусад үйлдэл (гишүүн нэмэх/хасах, мессеж устгах) audit-д ордоггүй.

## 10. Үүрэг бүрийн эрх
| Үйлдэл | super-admin | org-admin | HR / удирдлага | энгийн ажилтан | Групп admin |
|---|---|---|---|---|---|
| Чат нээх/мессеж илгээх | тийм (өөрийн org) | тийм | тийм | тийм | — |
| Бусдын мессеж засах/устгах | үгүй | үгүй | үгүй | үгүй | үгүй (модерац байхгүй) |
| Групп үүсгэх | тийм | тийм | тийм | тийм | — |
| Гишүүн нэмэх/хасах, role, нэр, групп устгах | — | зөвхөн тухайн группын admin бол | зөвхөн admin бол | зөвхөн admin бол | тийм |
| Файл татах | `/uploads` route-д super-admin org-оос үл хамааран (`route.ts:119`) | өөрийн org-ийн аль ч chat файл | ижил | ижил | — |

Тэмдэглэл: org-admin-д чатыг модераци хийх эрх (feed-д `feed:moderate` байдгийн адил) байхгүй.

## 11. Хэрэглэгчийн урсгалууд
1. **1:1 эхлүүлэх**: "Шинэ чат" → `NewChatModal` (org users) → `getOrCreateDirectConversation` → org/идэвхтэй шалгалт → directKey fast-path / tx → `{conversationId,isNew}` → клиент жагсаалтад нэмж `getMessages` + `markAsRead`.
2. **Илгээх**: textarea Enter → (файл бол `uploadChatFile`: эрх, MIME, ext, magic, хадгалах) → `sendMessage` (гишүүн, mention баталгаажуулалт, reply preview, tx insert) → `chatEmitter.emit` бүх гишүүнд (илгээгч өөрт нь ч) → клиент dedupe by id → unread/ дуу.
3. **Алдаатай илгээлт**: sendMessage амжилтгүй бол клиент `deleteChatFile` дуудна (`MessageArea.tsx:460`).
4. **Групп гарах (ганц админ)**: `GroupInfoModal` → залгамжлагч сонгох → `leaveGroupWithSuccessor` (advisory lock, promote, delete member, 2 system msg) → broadcast.
5. **Reconnect**: SSE тасрахад backoff-оор дахин холбогдоно; тасарсан хугацааны эвент **сэргээгддэггүй** (доор №3 асуудал).

## 12. Хуудаснууд
| Route | Зорилго | Өгөгдөл | Харагдах | Орох зам |
|---|---|---|---|---|
| `/chat` (`chat/page.tsx`) | 2 баганат чат (жагсаалт + мессеж); mobile дээр 1 pane | `getMyConversations`, `getOrgUsersForChat` SSR | нэвтэрсэн бүх хэрэглэгч (`(guarded)` layout) | sidebar "Дотоод чат" (permission байхгүй, `sidebar.tsx:71`), header chat icon |
| Глобал (route биш) | Хөвөх icon + самбар + мини цонх, `/chat` дээр нуугдана | `ChatProvider` → `getMyConversations` client | бүх `(app)` хуудас | `layout.tsx:162` |

## 13. Бусад модультай хамаарал
- `rbac` (session/org), `storage` + `/uploads` route (файл татах, org-only шалгалт), `audit` (групп үүсгэх/устгах), `badges/featured` (avatar tier хүрээ), `shared/UserAvatar`, `shared/ConfirmDialog`, layout/header (unread), `quiz-taker-guard` (layout-ийн guarded-д; чатын widget нь тест өгөгчид харагдах эсэх — Шалгах боломжгүй: `GlobalChatUI` нь `quizTakerMode`-оос үл хамаарч render хийдэг `layout.tsx:162`).
- Мэдэгдлийн (`notify`) модульд холбогдохгүй.

## 14. Хэрэгжилтийн байдал
Үндсэн функцууд **бүрэн ажиллагаатай** (чат, групп, reaction, mention, reply, upload, presence, read receipt). Дутуу/сул: reconnect-ийн дараах нөхөн синк, 6MB vs 10MB хязгаарын зөрүү, модерац, хайлтын үр дүнд очих (клик дээр үйлдэл байхгүй `MessageArea.tsx:712`), хавсралтын серверийн баталгаажуулалт, rate limit, Zod, нэг instance-д түгжигдсэн emitter.

## 15. Анзаарсан асуудлууд
| # | Ач холбогдол | Байршил | Тайлбар / давтах зам |
|---|---|---|---|
| 1 | **Ноцтой→Дунд** | `chat.ts:526-531, 644-653`; `MessageArea.tsx:912-925` | `sendMessage` нь клиентийн `attachments[]`-ийн `fileUrl/fileName/fileType/fileSize`-ийг **огт шалгахгүй** хадгална (тоо, URL угтвар, MIME, нэр). Үр дагавар: (a) `fileUrl` дурын гадаад URL → `<img src>`/`<a href>`-ээр бусдын браузер гадаад хост руу хандана (IP/онлайн leak, фишинг линк "файл" мэт); (b) өөр байгууллага/мессежийн файлын URL-г дахин хавсаргах; (c) `fileType`-аар type='image' хуурах; (d) нэг мессежид хязгааргүй хавсралт. React 19 `javascript:` URL-г блоклодог тул шууд XSS биш гэж үзсэн, гэхдээ нотлоогүй. Давтах: server action-ийг гараар `fileUrl:"https://evil/x.png"` гэж дуудах. Засвар: `chat/<orgId>/` угтвар + `uploadChatFile`-ийн үр дүнтэй (нэг удаагийн токен/DB) холбох, max 1-5. |
| 2 | **Ноцтой→Дунд** | `next.config.*:7-9` vs `chat-upload.ts:6`, `message-utils.tsx:11` | Server Actions `bodySizeLimit: "6mb"` боловч чат 10MB зөвшөөрнө. 6–10MB файл framework-ийн түвшинд унана; `handleSend` нь `uploadChatFile`-г try/catch-гүй await-лэдэг тул throw гарвал `setUploading(false)` дуудагдахгүй, textarea/товч `disabled` болж гацаж болзошгүй (`MessageArea.tsx:438-442`, `MiniChatWindow.tsx:~410-418`). Runtime-д шалгаагүй. |
| 3 | Дунд | `hooks/use-chat-sse.ts:360, 369-376` | Reconnect дараа алдагдсан эвент (шинэ мессеж, unread, group өөрчлөлт) нөхөн татагддаггүй (Last-Event-ID байхгүй, `onopen`-д refetch байхгүй). Sleep/сүлжээ тасралтын дараа жагсаалт/идэвхтэй чат хуучирна. Давтах: SSE тасрах үед өөр хэрэглэгч бичих. |
| 4 | Дунд | `chat-upload.ts:482-506` | `deleteChatFile` нь зөвхөн org-ийн замыг шалгана — файлыг **хэн оруулсан/мессежид хавсарсан эсэхийг шалгахгүй**. Org-ийн дурын гишүүн (URL мэдвэл) бусдын илгээсэн файлыг физикээр устгаж чадна (URL нь UUID тул таахад хэцүү, гэхдээ чат түүхээс харагдана). |
| 5 | Дунд | `app/uploads/[...path]/route.ts:95-121` (гадаад) | Чатын файл татах эрх нь **org-level** — conversation-ийн гишүүнчлэл шалгахгүй. Группын гишүүн биш org-ийн хэн ч URL-тэй бол татна. URL нь санамсаргүй UUID (capability) тул зөвхөн URL гоожвол эрсдэл; мөн `nosniff`/`Content-Disposition` header байхгүй (`:137-144`). |
| 6 | Дунд | `chat.ts:964-1003` | `markAsRead` нь гишүүнчлэл/org шалгахгүй: UPDATE нь хоосон боловч дараа нь тухайн `conversationId`-ийн бүх гишүүнд `read_receipt` (хуурамч userId/lastReadAt) emit хийнэ. conversationId мэдсэн ямар ч нэвтэрсэн хэрэглэгч (бусад org-ийнх ч) хуурамч уншсан тэмдэг түгээж чадна. Бусад action-уудын загвараас хазайсан. |
| 7 | Дунд | `chat.ts:585-612, 637, 389-390` | `replyTo` нь ижил conversation-д харьяалагддаг эсэхийг INSERT-д баталгаажуулдаггүй (SELECT нь олдохгүй бол зүгээр `replyToMessage=null` болгоод `replyTo` ID-г хадгална). Дараа нь `getMessages` нь `reply_msg` JOIN-д conversation шүүлтүүргүй тул **өөр чатын мессежийн агуулга + илгээгчийн нэр** уншигдана (мессежийн UUID мэдвэл). |
| 8 | Дунд | `chat.ts:538-542` | Мессежийн урт сервер дээр хязгааргүй (edit-д 5000, `editMessage:724`). Хэт том `content` DB/SSE payload-ыг хавдруулна. |
| 9 | Дунд | `chat.ts:234-247` | `getMyConversations` нь 50 чатын **бүх** устгагдаагүй мессежийг татаад JS-ээр сүүлийнхийг сонгодог (limit байхгүй). Түүх өсөх тусам удаан, санах ой их; мөн >50 чат харагдахгүй. Засвар: `DISTINCT ON`/lateral. |
| 10 | Дунд | `chat.ts:1115-1122` | `getOrgUsersForChat` нь org-ийн бүх идэвхтэй хэрэглэгчийн **утасны дугаар**-г бүх ажилтанд клиент рүү илгээнэ (NewChatModal-д харуулна). Хувийн мэдээллийн хамрах хүрээ — HR эрхгүй хүнд шаардлагагүй. |
| 11 | Дунд | `lib/chat-emitter.ts:93-100`, `route.ts:13-23` | SSE холболтыг нээх үед л session шалгана; session дуусах/хэрэглэгч идэвхгүй болгох (is_active=false) эсвэл logout хийсний дараа ч урсгал үргэлжилнэ (нэвтрэлтийн hook зөвхөн sign-in-д блоклоно). Нэг хэрэглэгчид холболтын дээд хязгаар байхгүй (tab олноор нээж server-ийн fd/timer нэмэх). |
| 12 | Дунд | `route.ts:37-41`; `ChatProvider.tsx:239-249` | Presence нь org-ийн бүх хэрэглэгчид хаана ч харагдана (opt-out байхгүй), `emitToOrg` нь холболт бүрд бүх org-ийн холболтод broadcast (200 хэрэглэгчийн хувьд O(n)) — болзошгүй хувийн нууцлал + дуу чимээ. |
| 13 | Дунд | `lib/chat-emitter.ts:1-2, 86-90` | In-memory, нэг instance: олон instance/restart-д эвент алдагдана (мэдэгдсэн хязгаарлалт). `enqueue` алдаа залгиж, үхсэн controller `Set`-д `cancel()` хүртэл үлдэнэ. |
| 14 | Дунд | `chat-group.ts:239-299, 303-348` | `addGroupMember`/`removeGroupMember` advisory lock-гүй (setRole/leave-тэй зөрүүтэй): зэрэгцээ нэмэлт нь UNIQUE зөрчилд орж ерөнхий "алдаа" буцаана; гишүүний тоон дээд хязгаар байхгүй (`createGroupConversation` ч мөн). |
| 15 | Бага | `chat.ts:749-752` | `editMessage` нь `mentions` jsonb-г шинэчлэхгүй/дахин баталгаажуулдаггүй → хуучин mention highlight үлдэнэ; түүхгүй (edit history байхгүй); засах/устгах хугацааны хязгааргүй. |
| 16 | Бага | `chat.ts:1007-1105` | Reaction toggle: DELETE→INSERT нь tx-гүй; хэрэглэгч emoji төрлөөр хязгааргүй (UNIQUE нь per-emoji) — нэг мессежид олон emoji spam. Серверийн тал дээр emoji жинхэнэ emoji эсэхийг шалгахгүй (16 тэмдэгтийн дурын текст). |
| 17 | Бага | `chat.ts:829-877` | `sendTyping` rate limit-гүй (клиент 3 сек throttle) — сервер бүр дуудлагад DB-ээс 3 query хийж emit хийнэ. Чатад нийт rate limit байхгүй (sendMessage, upload). |
| 18 | Бага | `chat-group.ts:481-490, 627-630` | Групп устгахад мессеж/хавсралтын физик файл (`private/uploads/chat/...`) цэвэрлэгддэггүй; `deleteMessage` ч файлыг устгадаггүй → хадгалалт өсөх, "устгасан" файл татагдсаар (URL-тэй бол). |
| 19 | Бага | `chat-upload.ts:410-435` | Magic byte нь эхний 16 байт; docx/xlsx нь зөвхөн `PK\3\4` (дурын zip `.docx` нэрээр) — polyglot эрсдэл бага (inline pdf/зураг л үйлчилнэ). |
| 20 | Бага | `chat.ts` (бүх), `chat-group.ts` | Zod validation байхгүй (конвенц: "Validate ALL input with Zod"); `requirePermission()` байхгүй (зориуд: бүх хэрэглэгч). Параметрийн UUID формат шалгагдахгүй → буруу UUID Postgres алдаа → ерөнхий алдаа. |
| 21 | Бага (UI) | `MessageArea.tsx:521` vs `MiniChatWindow.tsx handleDelete` | Бүтэн хуудас `window.confirm`, мини цонх огт баталгаажуулалтгүй устгана; `ConfirmDialog` стандарт ашиглаагүй. |
| 22 | Бага (a11y) | `NewChatModal.tsx:709`, `GroupChatModal.tsx:842`, `GroupInfoModal.tsx` (overlay), `ChatListPanel.tsx` backdrop | Modal-ууд `role="dialog"`/`aria-modal`/Escape/focus trap-гүй; icon товчууд `aria-label`-гүй (зөвхөн `title`); `FloatingChatIcon` чирэлт зөвхөн mouse (touch/keyboard байхгүй) `:445-473`. |
| 23 | Бага (UI) | `MiniChatWindow.tsx` header `bg-white/20`, `hover:bg-white/20`; lightbox `text-white/80`, `bg-black/80`; `ConversationList.tsx:502-506` inline `style` tier outline | Шууд өнгө (токен биш) — `white/black` нь theme-тэй уялдахгүй. Tier өнгө нь өгөгдлөөс (зөвшөөрөгдөх inline style). |
| 24 | Бага (конвенц) | `ConversationList.tsx:395`, `ChatListPanel.tsx:34`, `MessageArea.tsx:49`, `MiniChatWindow.tsx:41` | Огноо/цаг `lib/utils/format.ts`-ээс бус өөрсдийн `shortTime/formatMsgTime`-ээр (жил байхгүй "MM-dd", брaузерийн local TZ — UTC+8 тохируулгатай уялдахгүй). |
| 25 | Бага (UI текст) | `MiniChatWindow.tsx` `title="Emoji"`, `alt="preview"`; `ReactionBar` | Англи шошго (`Emoji`, `preview`). |
| 26 | Бага | `MessageArea.tsx:712` | Хайлтын үр дүн дээр дарахад тухайн мессеж рүү очдоггүй (cursor: pointer харуулдаг боловч `onClick` байхгүй) — ажиллахгүй функц мэт. |
| 27 | Бага | `chat-group.ts:320` | `removeGroupMember` нь `fetchName(db, targetUserId)`-г гишүүн мөн эсэхийг шалгахаас өмнө хийнэ (org шүүлтүүргүй) — зөвхөн нэр уншина, эрсдэл бага; хуучин/өөр org-ийн userId-д "Хэрэглэгч" нэр гарна. |

## 16. Уншсан файлууд
- [x] src/app/(app)/(guarded)/chat/_components/ChatClient.tsx
- [x] src/app/(app)/(guarded)/chat/_components/ConversationList.tsx
- [x] src/app/(app)/(guarded)/chat/_components/GroupChatModal.tsx
- [x] src/app/(app)/(guarded)/chat/_components/GroupInfoModal.tsx
- [x] src/app/(app)/(guarded)/chat/_components/MessageArea.tsx
- [x] src/app/(app)/(guarded)/chat/_components/NewChatModal.tsx
- [x] src/app/(app)/(guarded)/chat/_components/ReactionBar.tsx
- [~] src/app/(app)/(guarded)/chat/_components/emoji-categories.ts (emoji өгөгдлийн массив, бүтцийг уншсан)
- [x] src/app/(app)/(guarded)/chat/_components/message-utils.tsx
- [x] src/app/(app)/(guarded)/chat/page.tsx
- [x] src/app/api/chat/stream/route.ts
- [x] src/components/chat/ChatListPanel.tsx
- [x] src/components/chat/ChatProvider.tsx
- [x] src/components/chat/FloatingChatIcon.tsx
- [x] src/components/chat/GlobalChatUI.tsx
- [x] src/components/chat/MiniChatWindow.tsx
- [x] src/db/schema/chat.ts
- [x] src/hooks/use-chat-sse.ts
- [x] src/lib/chat-emitter.ts
- [x] src/server/actions/chat-group.ts
- [x] src/server/actions/chat-upload.ts
- [x] src/server/actions/chat.ts

Гадаад (унших): `src/app/uploads/[...path]/route.ts`, `src/lib/storage/{index,local}.ts`, `src/lib/rbac/index.ts` (хэсэг), `next.config.*` (bodySizeLimit), `src/app/(app)/layout.tsx` (хэсэг).
