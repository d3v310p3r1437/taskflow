# Шалгах олдворууд — G5

| ID | Ач холбогдол | Гарчиг | Байршил |
|---|---|---|---|
| ANN-001 | Ноцтой | Шинэ зарлалд хавсаргасан файл хадгалагдахгүй | `src/server/actions/announcements.ts:146-165`; `announcements/_components/NewAnnouncementF |
| FILE-001 | Ноцтой | `bodySizeLimit: "6mb"` нь модулиудын зарласан хязгаартай (10/20/50MB) зөрнө | `next.config.ts:8`; `src/server/actions/file-repository.ts:23`; `chat-upload.ts:7`; `feed- |
| ANN-002 | Дунд | `attachmentUrl` шалгагдахгүй хадгалагдана (update) | `announcements.ts:704,716,761`; `src/lib/validators/announcements.ts:13`; `announcements/[ |
| ANN-003 | Дунд | Зарлалын upload: клиентийн MIME-д итгэнэ; `createAnnouncement` дахь `attachmentFile` зам огт шалгаагүй | `announcement-file-upload.ts:26-27`; `announcements.ts:147-154` |
| ANN-004 | Дунд | Хоосон `targetIds`-тэй `units`/`users` зарлал үүсэж, хэн ч харахгүй | `announcements.ts:178-208, 99-112`; `validators/announcements.ts:9` |
| ANN-005 | Дунд | Q-30: "дэд нэгжүүдийг оруулах" сонголт байхгүй, зөвхөн шууд харьяалал | `announcements.ts:99-112, 293-302`; `components/AudienceSelector.tsx` |
| ANN-006 | Дунд | Дуусах огноо UTC 00:00 → Улаанбаатарын 08:00-д зарлал алга болно | `announcements.ts:221, 760`; `EditAnnouncementForm.tsx:34-37` |
| ANN-007 | Дунд | `markAnnouncementRead` аудитори/хугацаа шалгадаггүй: уншсан тоо хэтэрнэ | `announcements.ts:516-537, 647`; `announcements/[id]/page.tsx:44` |
| ANN-009 | Дунд | Q-34: `content`-д дээд урт байхгүй | `src/lib/validators/announcements.ts:7` |
| CHAT-001 | Дунд | `sendMessage` хавсралтын `fileUrl/fileName/fileType/fileSize`-ийг шалгадаггүй | `src/server/actions/chat.ts:526-531, 620-624, 644-653` |
| CHAT-002 | Дунд | Файлтай чатад UI гацах эрсдэл (хавсралт 6–10MB) | `chat/_components/MessageArea.tsx:437-452`; `components/chat/MiniChatWindow.tsx:432` |
| CHAT-003 | Дунд | `markAsRead` гишүүнчлэл/org шалгахгүй: хуурамч `read_receipt` түгээнэ | `chat.ts:964-1003` |
| CHAT-004 | Дунд | `replyTo` ижил чатынх эсэх баталгаажаагүй: бусад чатын мессежийн агуулга уншигдана | `chat.ts:585-612, 637, 387-390` |
| CHAT-005 | Дунд | Q-34: чатын мессежийн урт серверт хязгааргүй (илгээхэд) | `chat.ts:538-542` (илгээх), `:724` (засах 5000) |
| CHAT-006 | Дунд | Q-60: чатын @mention-д мэдэгдэл явуулдаггүй | `chat.ts:706-707` |
| CHAT-007 | Дунд | SSE: session дахин шалгадаггүй, холболтын лимит/нөхөн татах байхгүй | `src/app/api/chat/stream/route.ts:9-23`; `src/lib/chat-emitter.ts:23-31`; `src/hooks/use-c |
| CHAT-008 | Дунд | `getMyConversations` бүх мессежийг татаж JS-ээр сүүлийнхийг сонгоно | `chat.ts:234-247` |
| CHAT-009 | Дунд | `getOrgUsersForChat` бүх ажилтны утасны дугаарыг клиент рүү илгээнэ | `chat.ts:1115-1122` |
| FEED-001 | Дунд | Зөвхөн медиатай пост нийтлэгдэхгүй | `feed/_components/PostComposer.tsx:60, 126-137`; `src/server/actions/feed.ts:220-225` |
| FEED-002 | Дунд | Клиентээс ирсэн медиа URL/төрөл шалгагдахгүй хадгалагдана | `feed.ts:260-271, 399-410` |
| FEED-003 | Дунд | Сэтгэгдэл эхний 50-аар таслагдана (шинэ нь харагдахгүй) | `feed.ts:1275-1276`; `feed/_components/CommentSection.tsx:33` |
| FEED-004 | Дунд | Авто постын "өнөөдөр" DB timezone-оос хамаарна (төрсөн өдөр, ажлын ой) | `src/server/actions/feed-auto.ts:30, 51-52, 98-101, 143, 180`; `feed.ts:813-819` |
| FEED-005 | Дунд | Шинэ ажилтанд "Томилгоо/дэвшил" авто пост давхар гарна | `feed-auto.ts:159-177` |
| FILE-002 | Дунд | Q-27: зөвхөн үүсгэгч засна/устгана; админ, шилжүүлэх зам байхгүй; эзэмшигч устахад өнчин | `src/server/actions/file-repository.ts:583, 608, 670, 851, 914, 988, 1072, 1193`; `src/db/ |
| FILE-003 | Дунд | Ижил нэртэй файл: дурын `files:manage` бусдын файлыг дарж бичнэ; "(2)" нэр байхгүй; транзакцгүй | `file-repository.ts:758-794, 829-863` |
| FILE-004 | Дунд | Upload-ын шалгалт модуль бүрт өөр: Q-33-ийн нэг helper байхгүй | `src/server/actions/announcement-file-upload.ts:26`; `service-request-file-upload.ts:66-68 |
| FILE-005 | Дунд | `/uploads/[...path]` нь org түвшний л хандалт; entity (чат гишүүнчлэл, захидал хүлээн авагч, хүсэлтийн тал, зарлал аудитори) шалгадаггүй | `src/app/uploads/[...path]/route.ts:13,95-121`; `src/app/api/requests/attachments/[attachm |
| FILE-006 | Дунд | `delete*File` action-ууд файлын эзэмшил/холбоог шалгадаггүй | `chat-upload.ts:95-119`; `feed-upload.ts:121-143`; `announcement-file-upload.ts:34-57`; `a |
| LET-001 | Дунд | `sendLetter` `attachments`-ийг огт шалгадаггүй | `src/server/actions/letters.ts:144, 194-205`; `letters/[id]/page.tsx:54-72` |
| LET-002 | Дунд | Q-29/Q-34: хүлээн авагчийн тоо ба body-д дээд хязгаар байхгүй | `src/lib/validators/letters.ts:13-18`; `letters.ts:147-148` |
| LET-003 | Дунд | Захидал нээхэд render дунд `read_at` бичигдэнэ, жагсаалтын unread тоо шинэчлэгдэхгүй | `letters.ts:621-631` |
| LET-004 | Дунд | Жагсаалт бүх мөрийг татаж санах ойд `slice` хийнэ | `letters.ts:366-386, 409-418, 495, 571` |
| REQ-001 | Дунд | Төлөвийн шилжилт race: `UPDATE` нь `status` guard-гүй (Q-47) | `src/server/actions/service-requests.ts:422-444, 498-520` |
| REQ-002 | Дунд | Хавсралтын "зөвхөн талууд" хязгаарлалт `/uploads` замаар тойрогдоно | `src/app/api/requests/attachments/[attachmentId]/route.ts:48-50`; `src/app/uploads/[...pat |
| REQ-003 | Дунд | Q-47: хариуцагч нээхэд GET-render дотор автоматаар `in_progress` болно | `service-requests.ts:368-381`; `requests/_components/RequestDetail.tsx:76` |
| REQ-004 | Дунд | Q-28: `request:manage` эрх, дахин хуваарилах (reassign) байхгүй; хариуцагч гарвал хүсэлт гацна | `service-requests.ts:127-129, 362-366`; `scripts/seed.ts` (permission байхгүй) |
| REQ-005 | Дунд | Хавсралтын мета (fileType/fileName/fileSize) клиентээс; magic bytes шалгадаггүй | `service-requests.ts:154-167`; `validators/service-requests.ts:9-14`; `service-request-fil |
| REQ-006 | Дунд | Тайлан: `createdAt::date` DB timezone-оор; огноо Zod-гүй | `service-requests.ts:614-621, 667-687, 742-764` |
| VAL-001 | Дунд | Үнэт зүйлийн CRUD audit log-гүй | `src/server/actions/org-values.ts:134-275` (imports `:1-12`, `writeAuditLog` үгүй) |
