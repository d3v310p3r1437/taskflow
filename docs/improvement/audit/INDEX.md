# Аудитын олдворын индекс (автомат — `tools/audit-index.mjs`)

Эх: `audit/sections/*.md` (дэлгэрэнгүй, нотолгоо, санал тэнд). Нийт **219** (#### гарчигтай) олдвор; модулийн "Бага (товч)" жагсаалтууд энд ороогүй.

| Модуль | Ноцтой | Дунд | Бага | ? |
|---|---|---|---|---|
| ANN | 1 | 7 | 0 | 0 |
| AUTH | 4 | 5 | 0 | 0 |
| BADGE | 1 | 4 | 0 | 0 |
| CW | 1 | 3 | 0 | 1 |
| DEP | 1 | 3 | 0 | 0 |
| EVAL | 1 | 7 | 0 | 0 |
| FILE | 1 | 5 | 0 | 0 |
| HR | 4 | 13 | 0 | 0 |
| KPI | 1 | 7 | 0 | 0 |
| LEAVE | 3 | 8 | 0 | 0 |
| MEET | 3 | 5 | 0 | 0 |
| OPS | 1 | 5 | 1 | 0 |
| ORG | 2 | 5 | 0 | 0 |
| PLAT | 1 | 6 | 0 | 0 |
| QUIZ | 6 | 7 | 0 | 0 |
| R360 | 1 | 6 | 0 | 0 |
| SCHED | 1 | 8 | 0 | 0 |
| WS | 1 | 2 | 2 | 1 |
| AUD | 0 | 2 | 0 | 0 |
| BRIEF | 0 | 6 | 0 | 0 |
| CHAT | 0 | 9 | 0 | 0 |
| CODE | 0 | 3 | 4 | 0 |
| DASH | 0 | 2 | 0 | 0 |
| DB | 0 | 4 | 2 | 0 |
| FEED | 0 | 5 | 0 | 0 |
| LET | 0 | 4 | 0 | 0 |
| NOTIF | 0 | 3 | 0 | 0 |
| OKR | 0 | 5 | 0 | 0 |
| PERF | 0 | 2 | 1 | 0 |
| REQ | 0 | 6 | 0 | 0 |
| SURV | 0 | 4 | 0 | 2 |
| TASK | 0 | 9 | 0 | 0 |
| VAL | 0 | 1 | 0 | 0 |
| **Нийт** | **34** | **171** | **10** | 4 |

| ID | Ач холбогдол | Ангилал | Гарчиг | Байршил | Баталгаажуулалт | Хэсэг |
|---|---|---|---|---|---|---|
| ANN-001 | Ноцтой | Б | Шинэ зарлалд хавсаргасан файл хадгалагдахгүй | `src/server/actions/announcements.ts:146-165`; `announcements/_components/NewAnnouncementF | Кодоор | G5 |
| AUTH-001 | Ноцтой | Г | `forceChangePassword` одоогийн нууц үг/төлөв шалгадаггүй: хулгайлагдсан session = данс булаалт | `src/server/actions/change-password.ts:25-61` | Кодоор | G1 |
| AUTH-002 | Ноцтой | Г/В | Идэвхгүй хэрэглэгч/байгууллага нэвтэрсэн session-ээрээ (7 хоног) ажиллаж, нэвтрэх шалгалтыг том/жижиг үсгээр тойрч болно | `src/lib/auth/server.ts:28-42`, `src/lib/rbac/index.ts:27-33,78-104`, `src/server/actions/ | Кодоор | G1 |
| AUTH-003 | Ноцтой | В | `assignRoleToUser` дүрийн байгууллагыг шалгадаггүй (Q-24) | `src/server/actions/roles.ts:~384-428` (шалгалтууд `:414`, insert `:425`) | Кодоор | G1 |
| AUTH-004 | Ноцтой | В/Г | `setRolePermissions`-д эрхийн таазгүй: org-admin өөртөө платформын түвшний эрх олгоно | `src/server/actions/roles.ts:307-361`; `src/server/actions/organizations.ts:~79-100` (`cre | Кодоор | G1 |
| BADGE-001 | Ноцтой | А | Tier босго 0 (эсвэл хоосон→0) зөвшөөрөгддөг тул бүх идэвхтэй ажилтанд tier автоматаар олгогдоно, буцаах арга үгүй | `src/server/actions/badges.ts:67,74`; `src/lib/badges/compute.ts:19-25,115-124`; `src/lib/ | Кодоор | G4 |
| CW-001 | Ноцтой | Б | Админ "Хаах" дарахад идэвхтэй оролдлого байвал raw SQL-д JS `Date` параметр дамжуулж алдаа гарна (WS-001-тэй ижил үндсэн шалтгаан) | `src/server/actions/crossword.ts:823` (`submitted_at = ${now}`); catch: `crossword.ts:888- | Кодоор | G4 |
| DEP-001 | Ноцтой | Г | `next` 16.2.6: critical RCE/SSRF/proxy bypass-тай хувилбар production-д | `package.json:51` (`"next": "16.2.6"` pin), `src/proxy.ts:44-46`, `next.config.ts` | Шалгах боломжгүй | J |
| EVAL-002 | Ноцтой | А | Эцэслэсэн (`completed`) үнэлгээг хязгааргүй, түүх/шалтгаангүй дахин бичнэ | `PE:714-729` (`wasCompleted` ч үргэлжлүүлэн UPDATE), audit `PE:744-756` | Кодоор | G3 |
| FILE-001 | Ноцтой | Б | `bodySizeLimit: "6mb"` нь модулиудын зарласан хязгаартай (10/20/50MB) зөрнө | `next.config.ts:8`; `src/server/actions/file-repository.ts:23`; `chat-upload.ts:7`; `feed- | Шалгах боломжгүй | G5 |
| HR-001 | Ноцтой | Г | `uploadHrFile` path traversal: `folder` шалгагдаагүй, бусад байгууллага/public руу файл бичдэг | `src/server/actions/hr-file-upload.ts:17-32`, `src/lib/storage/local.ts:23-31` | Кодоор | G2 |
| HR-002 | Ноцтой | В | Нэгжийн scope-той эрх (`children:read:unit`, `hr:read:unit`) нь scope шалгахгүйгээр бусад ажилтны эмзэг мэдээллийг задруулдаг | `src/server/actions/employee-extra.ts:49-55,96-99,165-168,220-223,459-462,528-531`; `src/s | Кодоор | G2 |
| HR-003 | Ноцтой | А | Q-35: ажлаас гарсан/идэвхгүй болгосон хүн нэвтэрсээр; хүлээлцэх жагсаалт, шилжүүлэлт байхгүй | `src/server/actions/employee-employment.ts:488-591` (`:569-574` зөвхөн `profileStatus="arc | Кодоор | G2 |
| HR-004 | Ноцтой | А | Q-46: өөрчлөлтийн хүсэлтийн батлах урсгал — цуцлах, өөрийгөө батлахыг хориглох, `WHERE status='pending'` guard байхгүй | `src/server/actions/employee-change-requests.ts:487-502,727-736`; цуцлах action байхгүй (` | Кодоор | G2 |
| KPI-001 | Ноцтой | А | Биелэлт % хязгааргүй (>120%) ба жингийн нийлбэр шалгалтгүй (Q-09) | `src/lib/kpi/compute.ts:77-78` (fulfillmentPct), `:96-105` (нийт оноо), `src/lib/validator | Кодоор | G3 |
| LEAVE-001 | Ноцтой | А | Q-41/Q-42: "10 сар" ба "6 сарын зай" нь хуулиас (ХТХ 99.2) зөрүүтэй, батлахад дахин шалгагдахгүй, серверийн давхцлын хориг байхгүй | `src/server/actions/annual-leave.ts:216-227,430-443,229-240,445-457,1133-1165`; `:565-659` | Кодоор | G2 |
| LEAVE-002 | Ноцтой | А | Стажийн сар тооцоо хугацааны төгсгөлийг оролцуулдаггүй тул ээлжийн амралтын нэмэгдлийн босго дутуу тоологдоно | `src/lib/utils/service-duration.ts:40-45,47-52,112-117`; `src/server/actions/annual-leave. | Кодоор | G2 |
| LEAVE-003 | Ноцтой | А | Q-57: баяр өөрчлөхөд батлагдсан/өнгөрсөн амралтын огноо чимээгүй дахин бичигдэнэ (мэдэгдэл, audit, HR баталгаажуулалт байхгүй) | `src/server/actions/public-holidays.ts:17-87,154-162,183-` (`recalcLeaveEndDate`); `notify | Кодоор | G2 |
| MEET-001 | Ноцтой | Б | Даатгагдсан мэргэжилтэн хурлыг нээж чадахгүй (даатгалын урсгал эвдэрхий) | `src/server/actions/meetings.ts:588-604` (`getMeetingById` access check), `:518-525` (`get | Кодоор | G3 |
| MEET-003 | Ноцтой | А | Дундаж оноонд үнэлэгдээгүй хариуцагч 0-ээр орно (Q-04/Q-05-ыг зөрчсөн) | `src/lib/utils/meeting-utils.ts:4-8`; `src/server/actions/meetings.ts:488-494,540-546` (SQ | Кодоор | G3 |
| MEET-004 | Ноцтой | А | Хурал/үүрэг HARD delete: үнэлсэн оноо, KPI түүх устана (Q-45) | `src/server/actions/meetings.ts:691` (`db.delete(meetings)`), `:737` (`db.delete(meetingAs | Кодоор | G3 |
| OPS-001 | Ноцтой | Г/Ж | Хувийн өгөгдөл git-д tracked: DB dump, ажилтны зураг, түр лог | tracked: `backup_before_cleanup.dump` (387 KB), `backup_before_url_fix.dump` (340 KB) (`gi | Шалгах боломжгүй | J |
| ORG-001 | Ноцтой | В | Нэгжийн төрлийн (unit_types) update/move/delete/toggle/getById-д org шалгалт огт байхгүй | `src/server/actions/unit-types.ts:27-32` (`getUnitTypeById`), `:74-95` (`updateUnitType`), | Кодоор | G1 |
| ORG-002 | Ноцтой | А/Б | `deleteOrgUnit` зөвхөн дэд нэгж шалгаж, гишүүд/томилгоо/ХАБЭА/амралтын дүрмийг чимээгүй cascade-ээр устгана | `src/server/actions/org-units.ts:~346-389` (устгал `:382`); cascade: `src/db/schema/users. | Кодоор | G1 |
| PLAT-001 | Ноцтой | Г | HR upload-ийн `folder` параметр клиентээс орж замын traversal хийнэ (мөн өөр байгууллагын хавтас руу бичнэ) | `src/server/actions/hr-file-upload.ts:17-32` (`storageFolder = superAdmin ? folder : \`${o | Кодоор | G1 |
| QUIZ-001 | Ноцтой | Б | Хугацаа дууссан in_progress attempt нээхэд "автоматаар илгээгдэж байна" overlay-д мөнхөд гацна | `src/app/(app)/(guarded)/quiz/[id]/take/_components/QuizTakeClient.tsx:40-41,67-69`; `src/ | Кодоор | G4 |
| QUIZ-002 | Ноцтой | А/Г | resultVisibility="answers" үед оролдлого үлдсэн байхад зөв хариулт ил гарна | `src/server/actions/quiz-take.ts:615-616,745-790` | Кодоор | G4 |
| QUIZ-003 | Ноцтой | Г/А | Live тэмцээн явж байхад оролцогч бүх асуултын зөв хариултыг `getLiveReview`-ээр авна | `src/server/actions/quiz-live.ts:666-741` (`correctAnswerText` ~мөр 720-735) | Кодоор | G4 |
| QUIZ-005 | Ноцтой | А | Асуулт засахад хариултыг DELETE+INSERT хийдэг; оноо `points` өнөөгийн утгаар тооцогдоно (Q-14 зөрчил) | `src/server/actions/quiz-questions.ts:580-591`; `src/server/actions/quiz-take.ts:128-177` | Кодоор | G4 |
| QUIZ-006 | Ноцтой | Г | Асуултын зургийн устгал: `imageUrl` дурын string-ийг шалгалтгүй `unlink`-д дамжуулна (path traversal) | `src/server/actions/quiz-questions.ts:24-34,598,681,813`; `src/lib/validators/quiz.ts:24,3 | Кодоор | G4 |
| QUIZ-012 | Ноцтой | Б/Ж | Live tick restart дээр сесс гацна; давхар сесс lock-гүй | `src/lib/live-quiz-tick.ts:28-43`; `src/server/actions/quiz-live.ts:90-98,169,357` | Кодоор | G4 |
| R360-001 | Ноцтой | Г | Үр дүн мөчлөг хаагдахаас өмнө нээлттэй: нэг үнэлэгчийн оноог differencing-ээр гаргаж авна | `src/server/actions/review-report.ts:82-118` (`cycleStatus` татсан ч шалгадаггүй, `:95` /  | Кодоор | G3 |
| SCHED-001 | Ноцтой | Б/А | Тайлангийн нэгжийн шүүлт үргэлж хоосон үр дүн буцаана | `src/server/actions/schedule-report.ts:141,325` vs `src/server/actions/monthly-schedule.ts | Кодоор | G2 |
| WS-001 | Ноцтой | Б | U-11б: "Хаахад алдаа гарлаа" — идэвхтэй оролдлоготой үг олдогийг хаахад raw SQL-д JS `Date` параметр алдаа өгч rollback болно | `src/server/actions/wordsearch.ts:903` (`submitted_at = ${now}`); catch: `wordsearch.ts:95 | Шалгах боломжгүй | G4 |
| ANN-002 | Дунд | Г | `attachmentUrl` шалгагдахгүй хадгалагдана (update) | `announcements.ts:704,716,761`; `src/lib/validators/announcements.ts:13`; `announcements/[ | Кодоор | G5 |
| ANN-003 | Дунд | Г | Зарлалын upload: клиентийн MIME-д итгэнэ; `createAnnouncement` дахь `attachmentFile` зам огт шалгаагүй | `announcement-file-upload.ts:26-27`; `announcements.ts:147-154` | Кодоор | G5 |
| ANN-004 | Дунд | А/Б | Хоосон `targetIds`-тэй `units`/`users` зарлал үүсэж, хэн ч харахгүй | `announcements.ts:178-208, 99-112`; `validators/announcements.ts:9` | Кодоор | G5 |
| ANN-005 | Дунд | А | Q-30: "дэд нэгжүүдийг оруулах" сонголт байхгүй, зөвхөн шууд харьяалал | `announcements.ts:99-112, 293-302`; `components/AudienceSelector.tsx` | Кодоор | G5 |
| ANN-006 | Дунд | А | Дуусах огноо UTC 00:00 → Улаанбаатарын 08:00-д зарлал алга болно | `announcements.ts:221, 760`; `EditAnnouncementForm.tsx:34-37` | Кодоор | G5 |
| ANN-007 | Дунд | А | `markAnnouncementRead` аудитори/хугацаа шалгадаггүй: уншсан тоо хэтэрнэ | `announcements.ts:516-537, 647`; `announcements/[id]/page.tsx:44` | Шалгах боломжгүй | G5 |
| ANN-009 | Дунд | А | Q-34: `content`-д дээд урт байхгүй | `src/lib/validators/announcements.ts:7` | Кодоор | G5 |
| AUD-001 | Дунд | А/Б | Q-61-ын "заавал бүртгэх" жагсаалтын ихэнх үйлдэл audit-д орохгүй; `failure` ба IP хэзээ ч бичигдэхгүй | `src/server/actions/{organizations,users,positions,org-units,unit-types,assignments}.ts` ( | Кодоор | G1 |
| AUD-002 | Дунд | Ж/А | Audit бичилт алдааг залгиж, мутацийн транзакцаас гадуур; append-only/хадгалалт хэрэгжээгүй | `src/lib/audit.ts:19-37`, `src/db/schema/audit.ts:7-9` (`organization_id … onDelete cascad | Кодоор | G1 |
| AUTH-005 | Дунд | В | `getUserRoles(userId)` org шүүлтгүй (өөр байгууллагын хэрэглэгчийн дүр уншигдана) | `src/server/actions/roles.ts:92-109` | Кодоор | G1 |
| AUTH-006 | Дунд | Б | И-мэйл том/жижиг үсгээр хадгалагдаж, үсэгтэй имэйлтэй хэрэглэгч нэвтэрч чадахгүй; давхардлын шалгалт case-sensitive | `src/server/actions/users.ts:178-188,241,~357-367,429`; `src/lib/validators/users.ts:23` | Кодоор | G1 |
| AUTH-007 | Дунд | Ж/В | Тенант тусгаарлалт бүхэлдээ app-level (RLS байхгүй); шинэ цоорхой тус бүр шууд org хоорондын алдагдал | репо даяар (`CREATE POLICY`/`set_config` 0); жишээ: ORG-001, AUTH-003, AUTH-005 | Кодоор | G1 |
| AUTH-008 | Дунд | Г | Better-Auth endpoint-ууд өргөн нээлттэй: sign-up идэвхтэй, `disableSignUp`/rate-limit тохиргоо байхгүй | `src/lib/auth/server.ts:21-24`, `src/app/api/auth/[...all]/route.ts`, `src/proxy.ts:3-8,35 | Шалгах боломжгүй | G1 |
| AUTH-009 | Дунд | В/Б | Gate-ууд (mustChangePassword, on_leave, compliance, quiz-taker, no-access) зөвхөн layout-д; server action/API-д үйлчлэхгүй | `src/app/(app)/layout.tsx:49-111`, `src/app/(app)/(guarded)/layout.tsx:22-54`, `src/lib/co | Шалгах боломжгүй | G1 |
| BADGE-002 | Дунд | А | Q-18 (1): `kudos_received` устгагдсан постыг тоолдог (хоёр метрик зөрнө) | `src/lib/badges/metrics.ts:109-119` (received), `:121-138` (given) | Кодоор | G4 |
| BADGE-003 | Дунд | Б/Ж | Өдөр тутмын тооцоо алдаа залгиж, тэр өдөр дахин оролдохгүй; layout-д блоклоно; транзакц бус claim | `src/server/actions/badges-auto.ts:26-27,38-40,55-66`; `src/app/(app)/layout.tsx:61` | Кодоор | G4 |
| BADGE-004 | Дунд | А/Ж | Q-18: `compute.ts` зэрэгцээ тооцоонд "tier буурахгүй" зөвхөн app-level | `src/lib/badges/compute.ts:116-150` | Кодоор | G4 |
| BADGE-005 | Дунд | Д/Ж | Тайлбар/icon цэвэрлэхэд өмнөх утга сэргэнэ; backfill scripts org шүүлтгүй | `src/app/(app)/(guarded)/settings/badges/_components/BadgesClient.tsx:136-145` (баримтаар) | Шалгах боломжгүй | G4 |
| BRIEF-001 | Дунд | Б/Д | Тайлангийн буруу параметр 500 алдаа өгдөг (`guard` зөвхөн FORBIDDEN барьдаг) | `src/server/actions/daily-briefing.ts:437-445`; `src/app/(app)/(guarded)/briefings/report/ | Кодоор | G2 |
| BRIEF-002 | Дунд | Б/А | Танилцсан тэмдэглэгээ: үр дүн шалгагдахгүй, version нь ack хийх мөчийнх, модал заавал биш | `src/components/shared/DailyBriefingModal.tsx:29-39`; `src/server/actions/daily-briefing.t | Кодоор | G2 |
| BRIEF-003 | Дунд | А | Тайлангийн хуваагч/дундаж: ирээдүйн, амралтын өдөр, одоогийн хүн тоо | `src/server/actions/daily-briefing.ts:600-612`; `src/app/(app)/(guarded)/briefings/report/ | Кодоор | G2 |
| BRIEF-004 | Дунд | В/А | Нэгжийн тоо/шүүлт/scope тайланд зөрүүтэй | `src/server/actions/daily-briefing.ts:518-540` (dropdown тоо: бүх `userOrgUnits`), `:552-5 | Кодоор | G2 |
| BRIEF-005 | Дунд | Г | HTML sanitizer `class` атрибут зөвшөөрдөг (UI давхарлах) | `src/lib/sanitize.ts:35` (`ALLOWED_ATTR` дотор `"class"`) | Кодоор | G2 |
| BRIEF-006 | Дунд | Ж | "Өнөөдөр" гурван өөр цагаар (серверийн local / хөтөч / UTC) | `src/server/actions/daily-briefing.ts:65-67,425-428`; `report/page.tsx:22-29`; `BriefingFi | Кодоор | G2 |
| CHAT-001 | Дунд | Г | `sendMessage` хавсралтын `fileUrl/fileName/fileType/fileSize`-ийг шалгадаггүй | `src/server/actions/chat.ts:526-531, 620-624, 644-653` | Кодоор | G5 |
| CHAT-002 | Дунд | Д | Файлтай чатад UI гацах эрсдэл (хавсралт 6–10MB) | `chat/_components/MessageArea.tsx:437-452`; `components/chat/MiniChatWindow.tsx:432` | Шалгах боломжгүй | G5 |
| CHAT-003 | Дунд | В | `markAsRead` гишүүнчлэл/org шалгахгүй: хуурамч `read_receipt` түгээнэ | `chat.ts:964-1003` | Кодоор | G5 |
| CHAT-004 | Дунд | В | `replyTo` ижил чатынх эсэх баталгаажаагүй: бусад чатын мессежийн агуулга уншигдана | `chat.ts:585-612, 637, 387-390` | Кодоор | G5 |
| CHAT-005 | Дунд | А | Q-34: чатын мессежийн урт серверт хязгааргүй (илгээхэд) | `chat.ts:538-542` (илгээх), `:724` (засах 5000) | Кодоор | G5 |
| CHAT-006 | Дунд | А | Q-60: чатын @mention-д мэдэгдэл явуулдаггүй | `chat.ts:706-707` | Кодоор | G5 |
| CHAT-007 | Дунд | Г | SSE: session дахин шалгадаггүй, холболтын лимит/нөхөн татах байхгүй | `src/app/api/chat/stream/route.ts:9-23`; `src/lib/chat-emitter.ts:23-31`; `src/hooks/use-c | Кодоор | G5 |
| CHAT-008 | Дунд | Ж | `getMyConversations` бүх мессежийг татаж JS-ээр сүүлийнхийг сонгоно | `chat.ts:234-247` | Кодоор | G5 |
| CHAT-009 | Дунд | В | `getOrgUsersForChat` бүх ажилтны утасны дугаарыг клиент рүү илгээнэ | `chat.ts:1115-1122` | Кодоор | G5 |
| CODE-001 | Дунд | Ж | ESLint config эвдэрсэн: lint бүрэн ажиллахгүй | `eslint.config.mjs:6-15`, `package.json:10` (`"lint": "eslint"`) | Кодоор | J |
| CODE-002 | Дунд | Г/Ж | `err.message`-ийг хэрэглэгчид буцаах (52 газар) | `static-scan.json` `errMessageLeak` 52 — `announcements.ts` 8 (жишээ `:265,442,475,566`),  | Кодоор | J |
| CODE-003 | Дунд | Ж | Олон алхамт бичилт транзакцгүй (static-scan: 174 / 272) | `static-scan.json` `actions`: 272 action өгөгдөл бичдэг, **99** нь `db.transaction`, **174 | Шалгах боломжгүй | J |
| CW-002 | Дунд | А | Хаахад хоосон `draft_answers`-тай in_progress оролдлого in_progress хэвээр үлдэнэ (Q-17 зөрчил) | `src/server/actions/crossword.ts:790-803` (`toFinalize` filter), `:806` (`skippedCount`) | Кодоор | G4 |
| CW-003 | Дунд | А | `unpublishCrossword` оролдлоготой тор ноорог руу буцаахыг шалгахгүй (Q-17 зөрчил); мэдэгдэл/confirm үгүй | `src/server/actions/crossword.ts:608-624`; харьцуул `src/server/actions/wordsearch.ts:667- | Кодоор | G4 |
| CW-004 | Дунд | Б | Үүсгэгч өөрийн торыг жагсаалтад харахгүй (participant боловч target биш) | `src/server/actions/crossword.ts:239-245`; `src/server/actions/crossword-play.ts:151-176` | Кодоор | G4 |
| DASH-001 | Дунд | А | "Нийт ажилтан" Q-13-ийн дүрмээс өөр | `src/app/(app)/(guarded)/dashboard/page.tsx:25` | Кодоор | G3 |
| DASH-002 | Дунд | А | Албан тушаалын төрлөөр ажилтны задаргаа join-оор үржинэ | `dashboard/page.tsx:40-59` (`employeeAppointments` `is_current=true` ба subtype `IN (undse | Кодоор | G3 |
| DB-001 | Дунд | Ж | Хамгийн халуун query-нуудын баганад index байхгүй: `tasks`, `notifications`, `user_roles`, `sessions`, `users.organization_id` | `src/db/schema/tasks.ts:32-43` (файлд ганц `index(` үгүй), `notifications.ts:5-18` (0 inde | Кодоор | J |
| DB-002 | Дунд | Ж | Бусад том FK бүлэг indexгүй (жагсаалт) | `announcements.ts` (`announcement_reads.user_id`, `_targets.user_id`), `feed.ts` (`feed_re | Кодоор | J |
| DB-003 | Дунд | Ж | Cascade-ийн эрсдэл: устгалын "дарааллын" тууштай бус | `src/db/schema/tasks.ts:41-42, 58, 73` (assigned_by/assigned_to/requested_by/actor_id → `u | Кодоор | J |
| DB-005 | Дунд | Ж | Migration stale, `db:push`-аар production схем удирдах | `src/db/migrations/` (17 sql, `0014_group_tasks.sql` хамгийн сүүлийнх), `package.json:14`  | Кодоор | J |
| DEP-002 | Дунд | Г | `better-auth` 1.6.23: critical "OAuth state → Magic Link" нэвтрэлтийн advisory | `package.json:36`, `src/lib/auth/server.ts:20-42` | Кодоор | J |
| DEP-003 | Дунд | Г | `dompurify` critical: `sanitize.ts`-д ашиглагддаг, гэхдээ эмзэг горим идэвхгүй | `src/lib/sanitize.ts:1,41`, `src/components/shared/RichTextContent.tsx:15`, `files/_compon | Кодоор | J |
| DEP-004 | Дунд | Г | `xlsx` 0.18.5: засваргүй prototype pollution + ReDoS, хэрэглэгчийн файл parse хийдэг | `package.json:62`, `src/server/actions/quiz-import.ts:44-45` (мөн `crossword-import.ts:44` | Кодоор | J |
| EVAL-001 | Дунд | А | Статус race: ажилтны өөрийн үнэлгээ `completed`-ийг дарж бичнэ, lost update | `PE:609-621` (`submitSelfEvaluation` UPDATE), `PE:717-729` (`finalizeEvaluation` UPDATE),  | Кодоор | G3 |
| EVAL-003 | Дунд | А | Оноо→зэрэг босго 6 газар өөр (Q-03) | Q-хүснэгтийн Q-03 мөрийн жагсаалт (`EV/[id]/page.tsx:152-155`, `FinalEvaluationPanel.tsx:2 | Кодоор | G3 |
| EVAL-004 | Дунд | А | Dashboard-ын "Шилдэг / Анхаарал шаардсан" босгогүй, эрэмбийн хэсгээр (Q-06) | `src/app/(app)/(guarded)/evaluations/dashboard/_components/EvalPerformerTable.tsx:49-50`,  | Кодоор | G3 |
| EVAL-005 | Дунд | А | Сервер талын шалгалт дутуу: self хүлээхгүй, идэвхтэй эсэх, огнооны нийцэл (Q-07) | `PE:297-307` (ажилтан зөвхөн org-д байгаа эсэх; `profileStatus` үгүй), `PE:295-336`/`valid | Кодоор | G3 |
| EVAL-006 | Дунд | А | Лавлагаа (KPI/хурал/OKR) snapshot-гүй: дууссан үнэлгээний хуудас өдөр бүр өөрчлөгдөнө | `PE:164-222` (`getEvaluationReferences`), дуудлага `PE:510` (`getEvaluationById` бүрт live | Кодоор | G3 |
| EVAL-007 | Дунд | В | Шинэ байгууллагын org-admin эдгээр эрхийг авдаггүй: `evaluation:manage`, `meeting:manage`, `meeting:evaluate`, `tasks:assign` | `src/lib/default-roles.ts:6-29` (`ORG_ADMIN_PERMISSION_KEYS`), харьцуулалт `scripts/seed.t | Кодоор | G3 |
| EVAL-008 | Дунд | В | `:unit` хүрээ: зөвхөн primary нэгж (Q-31) ба хэрэглэгчийн БҮХ гишүүнчлэлээр | `PE:144-162` (`getScopedEmployeeProfileIds` `isPrimary=true`), `src/lib/rbac/index.ts:175- | Кодоор | G3 |
| FEED-001 | Дунд | Б | Зөвхөн медиатай пост нийтлэгдэхгүй | `feed/_components/PostComposer.tsx:60, 126-137`; `src/server/actions/feed.ts:220-225` | Кодоор | G5 |
| FEED-002 | Дунд | Г | Клиентээс ирсэн медиа URL/төрөл шалгагдахгүй хадгалагдана | `feed.ts:260-271, 399-410` | Кодоор | G5 |
| FEED-003 | Дунд | А/Д | Сэтгэгдэл эхний 50-аар таслагдана (шинэ нь харагдахгүй) | `feed.ts:1275-1276`; `feed/_components/CommentSection.tsx:33` | Кодоор | G5 |
| FEED-004 | Дунд | А | Авто постын "өнөөдөр" DB timezone-оос хамаарна (төрсөн өдөр, ажлын ой) | `src/server/actions/feed-auto.ts:30, 51-52, 98-101, 143, 180`; `feed.ts:813-819` | Шалгах боломжгүй | G5 |
| FEED-005 | Дунд | А | Шинэ ажилтанд "Томилгоо/дэвшил" авто пост давхар гарна | `feed-auto.ts:159-177` | Кодоор | G5 |
| FILE-002 | Дунд | А | Q-27: зөвхөн үүсгэгч засна/устгана; админ, шилжүүлэх зам байхгүй; эзэмшигч устахад өнчин | `src/server/actions/file-repository.ts:583, 608, 670, 851, 914, 988, 1072, 1193`; `src/db/ | Кодоор | G5 |
| FILE-003 | Дунд | А | Ижил нэртэй файл: дурын `files:manage` бусдын файлыг дарж бичнэ; "(2)" нэр байхгүй; транзакцгүй | `file-repository.ts:758-794, 829-863` | Кодоор | G5 |
| FILE-004 | Дунд | Г | Upload-ын шалгалт модуль бүрт өөр: Q-33-ийн нэг helper байхгүй | `src/server/actions/announcement-file-upload.ts:26`; `service-request-file-upload.ts:66-68 | Кодоор | G5 |
| FILE-005 | Дунд | В | `/uploads/[...path]` нь org түвшний л хандалт; entity (чат гишүүнчлэл, захидал хүлээн авагч, хүсэлтийн тал, зарлал аудитори) шалгадаггүй | `src/app/uploads/[...path]/route.ts:13,95-121`; `src/app/api/requests/attachments/[attachm | Кодоор | G5 |
| FILE-006 | Дунд | В | `delete*File` action-ууд файлын эзэмшил/холбоог шалгадаггүй | `chat-upload.ts:95-119`; `feed-upload.ts:121-143`; `announcement-file-upload.ts:34-57`; `a | Кодоор | G5 |
| HR-005 | Дунд | А/Б | Томилгоо солиход `is_manager` чимээгүй алдагдана | `src/server/actions/employee-employment.ts:396,430,685,1037` (бүгд `isManager: false`); `: | Кодоор | G2 |
| HR-006 | Дунд | В | Томилгоонд org-unit/position-ийн байгууллага шалгагдаагүй (cross-tenant FK) | `src/server/actions/employee-employment.ts:345-350` (зөвхөн `coversUserId` шалгана), `:615 | Кодоор | G2 |
| HR-007 | Дунд | А | U-13: "…-ийн оронд" шошго нь томилгооны төрлийг үл харгалзан `covers_user_id` байвал харагдана (хавсран = орлон болно) | шошго харуулах: `src/app/(app)/(guarded)/hr/_components/EmployeesTable.tsx:189-193` (дескт | Кодоор | G2 |
| HR-008 | Дунд | Д | U-02: албан тушаалын баганад чөлөөний төрөл/хугацаа харагдахгүй (хүүхдийн бүртгэл, ажилтны жагсаалт) | `src/server/actions/employee-extra.ts:635-650,694-734` (`OrgChildRow`-д `profileStatus`/чө | Кодоор | G2 |
| HR-009 | Дунд | А | Q-37/Q-38: `hunii_oron_tur` нь "хоёрдогч" гэж кодлогдсон тул тухайн хүн үндсэн нэгж/албан тушаалгүй; чөлөөтэй хүний жагсаалтад "Орлогч:" байхгүй | `src/server/actions/employee-employment.ts:64-68,393-399,428-431` (`PRIMARY_SUBTYPES = und | Кодоор | G2 |
| HR-010 | Дунд | А/Д | `"archive"` ба `"archived"` зөрүү: дашбоардын архив=0, жагсаалтын "Архив" шүүлт хоосон | `src/app/(app)/(guarded)/hr/_components/EmployeesTable.tsx:32,38,123`; `src/server/actions | Кодоор | G2 |
| HR-011 | Дунд | Б | `on_leave` ажилтныг засахад форм хадгалагдахгүй / lifecycle-ыг тойрно | `src/app/(app)/(guarded)/hr/_components/EmployeeForm.tsx:155,420-424`; `src/lib/validators | Кодоор | G2 |
| HR-012 | Дунд | А | Q-56: тэтгэврийн нас 60/65 тогтмол — хуулийн (НДТХ 5) төрсөн оноор нэмэгдэх дүрэм биш; гадаад иргэнийг хасаагүй | `src/server/actions/hr-dashboard.ts:33-36,229-238,561-594,971-994` | Кодоор | G2 |
| HR-013 | Дунд | А | Q-13: "нийт ажилтан"-ы тодорхойлолт модуль бүрд өөр (HR нийт архивыг оруулна, dashboard `isActive`-аар) | `src/server/actions/hr-dashboard.ts:775` (`totalEmployees = Σ бүх profile_status`), `src/a | Кодоор | G2 |
| HR-014 | Дунд | В/Д | `hr:read:unit` менежерт `/hr/[id]` 500; `/hr/new` эрхгүй үед 500 (SEC-002 дэд) | `src/server/actions/employee-details.ts:47-52` (read нь `requirePermission("hr:read")`), ` | Кодоор | G2 |
| HR-015 | Дунд | Ж/Г | Audit дутуу: томилгоо, халалт, чөлөө, шилжилт, дэлгэрэнгүй табын засвар | `writeAuditLog` тоо: `employee-employment.ts` 0, `employee-details.ts` 0, `my-profile.ts`  | Кодоор | G2 |
| HR-016 | Дунд | Б | Stale-check буруу талбараар: профайлын зураг/төрсөн өдөр нуух нь хүлээгдэж буй "profile" хүсэлтийг батлагдахгүй болгоно | `src/server/actions/employee-change-requests.ts:513-527`; `src/server/actions/my-profile.t | Кодоор | G2 |
| HR-017 | Дунд | Ж | Томилгооны шилжилт tx-ээс гадна уншиж, давхар илгээлтэд хоёр current томилгоо үүсч болно | `src/server/actions/employee-employment.ts:617-636` (apt уншилт tx-ээс өмнө), `:638-689`;  | Кодоор хэсэгчлэн (index-ийг ша | G2 |
| KPI-002 | Дунд | А | Manual утга хугацаа яг таарахгүй бол "оруулаагүй" болно (Q-10) | `src/lib/kpi/compute.ts:~164-176` (`computeUserKpi` manual query: `periodStart/periodEnd`  | Кодоор | G3 |
| KPI-003 | Дунд | А | Огнооны хил DB-ийн TZ (UTC)-ээр: `::date` (Q-51/Q-12) | `src/lib/kpi/metrics.ts:43-46` (`closed_at::date`, `created_at::date`), `:77` (`evaluated_ | Шалгах боломжгүй | G3 |
| KPI-004 | Дунд | А | `attendance` метрик "хуваарьт өдөр" ч "Ажилласан өдөр" гэж нэрлэгдсэн (Q-11) | `src/lib/kpi/metric-defs.ts:~63-68` (label "Ажилласан өдөр"), `metrics.ts:~140-165` (`is_d | Кодоор | G3 |
| KPI-005 | Дунд | А | Хурлын оноо KPI-д: re-edit `evaluated_at`-ийг цэвэрлэж оноог хугацаа хооронд шилжүүлнэ; "хэмжих суурь" шошго алга (Q-05/Q-12) | `metrics.ts:77-96` (`status='evaluated'` + `evaluated_at::date`), `meetings.ts:1072-1083`  | Кодоор | G3 |
| KPI-006 | Дунд | В | Хүрээ (scope): primary-only, давхар мөр, primary-гүй хэрэглэгч алга болно (Q-31) | `src/server/actions/kpi.ts:453-465` (`isPrimary=true` join — олон primary-д давхардана), ` | Кодоор | G3 |
| KPI-007 | Дунд | А | Өгөгдөлгүй үед count метрик 0% (улаан), percent метрик null (хасагдана) — тогтворгүй | `src/lib/kpi/metrics.ts:~405-422` (resolver: `task_count ?? 0`, `request_completed ?? 0`,  | Кодоор | G3 |
| KPI-008 | Дунд | А | Тайлангийн популяци Q-13-тай зөрнө: `users.is_active` шалгахгүй, профайлгүй хасагдана | `src/server/actions/kpi.ts:455-467` (`employeeProfiles.profileStatus='active'` л) | Кодоор | G3 |
| LEAVE-004 | Дунд | А | ХТХ 99.4: "18 нас хүрээгүй" автоматаар тодорхойлогдохгүй (гар флаг); Журам А/191 (ажлын жилээр, эхний жил харьцуулсан) хэрэгжээгүй | `src/server/actions/annual-leave.ts:67-81,115-121,267-273,470-480`; `src/lib/utils/leave-e | Кодоор | G2 |
| LEAVE-005 | Дунд | Б/А | Батлах/татгалзах: өөрийгөө батлах, зэрэг үйлдлийн race; HR-ээр бүрэн цуцлах нь амарсан хугацааг эрхэд буцаана | `src/server/actions/annual-leave.ts:565-586` (өөрийгөө шалгахгүй), `:721-724` (`rejectLeav | Кодоор | G2 |
| LEAVE-006 | Дунд | Б | Шинэ хүсэлт/ажилтны цуцлалтад HR-д мэдэгдэл явдаггүй | `src/server/actions/annual-leave.ts:550-562` (`requestLeave`), `:1288-1299` (`cancelLeaveR | Кодоор | G2 |
| LEAVE-007 | Дунд | А/Ж | Super-admin баяр нэмэх/засахад `organization_id=null` → алдаа; 2029+ оны баяр, 11-р сарын сануулга байхгүй | `src/server/actions/public-holidays.ts:133-144,171-181` (`orgId = superAdmin ? null`, `org | Кодоор | G2 |
| LEAVE-008 | Дунд | В/Д | `leave:read:unit` менежерт календарь/үлдэгдлийн хуудас `/forbidden` | `src/app/(app)/(guarded)/leave/calendar/page.tsx:11-15` (`getYearlyLeaveStats` → `hr:read` | Кодоор | G2 |
| LEAVE-009 | Дунд | Д/А | Эрхийн карт UI/сервер зөрүүтэй: "боломжтой" харагдаж сервер татгалзана | `src/server/actions/annual-leave.ts:207-243,284-285` vs `:445-457` | Кодоор | G2 |
| LEAVE-010 | Дунд | Д/А | Амралтын хуанлид хатуу кодлосон баяр DB-ээс зөрнө | `src/app/(app)/(guarded)/leave/calendar/_components/LeaveTimeline.tsx:22-39`; `src/lib/mn- | Кодоор | G2 |
| LEAVE-011 | Дунд | А | Q-40: даалгавар/хурлын үүрэг оноохдоо амралттай давхцалын анхааруулга байхгүй (бусад бүлэгт хамаарна) | `annual_leave_requests`-ийг ашигладаг файл: `annual-leave.ts`, `leave-rules.ts`, `public-h | Кодоор | G2 |
| LET-001 | Дунд | Г | `sendLetter` `attachments`-ийг огт шалгадаггүй | `src/server/actions/letters.ts:144, 194-205`; `letters/[id]/page.tsx:54-72` | Кодоор | G5 |
| LET-002 | Дунд | А | Q-29/Q-34: хүлээн авагчийн тоо ба body-д дээд хязгаар байхгүй | `src/lib/validators/letters.ts:13-18`; `letters.ts:147-148` | Кодоор | G5 |
| LET-003 | Дунд | Б | Захидал нээхэд render дунд `read_at` бичигдэнэ, жагсаалтын unread тоо шинэчлэгдэхгүй | `letters.ts:621-631` | Кодоор | G5 |
| LET-004 | Дунд | Ж | Жагсаалт бүх мөрийг татаж санах ойд `slice` хийнэ | `letters.ts:366-386, 409-418, 495, 571` | Кодоор | G5 |
| MEET-002 | Дунд | В | Target хэрэглэгч хурлын бусад бүх хариуцагчийн биелэлт, оноо, үнэлгээний тайлбарыг харна | `src/server/actions/meetings.ts:606-646` (targets query — assignee шүүлтгүй), `:630` `fulf | Кодоор | G3 |
| MEET-005 | Дунд | А | "Хугацаа хэтэрсэн" UTC-ээр: UB-д 08:00-аас хэтэрсэн (Q-51) | `src/server/actions/meetings.ts:1408` (`today = new Date().toISOString().substring(0,10)`) | Кодоор | G3 |
| MEET-006 | Дунд | А | Биелэлт/үнэлгээний UPDATE-үүдэд status guard байхгүй (TOCTOU) | `src/server/actions/meetings.ts:1053` (`writeFulfillment` assigned), `:1072-1083` (re-edit | Кодоор | G3 |
| MEET-007 | Дунд | В | Өөрийгөө үнэлэх боломжтой | `src/server/actions/meetings.ts:1266-1309` (`evaluateTarget`), UI `TargetRow.tsx:54` | Кодоор | G3 |
| MEET-008 | Дунд | В | Зөвхөн `meeting:evaluate` эрхтэй хүн үнэлэх хуудсандаа хүрэхгүй | `src/server/actions/meetings.ts:120-122` (`canManageMeetings` зөвхөн `*`/`meeting:manage`) | Кодоор | G3 |
| NOTIF-001 | Дунд | Ж | Индексгүй + `getUnreadCount` бүх уншаагүй мөрийг татаж тоолно (60 сек тутам polling) | `src/server/actions/notifications.ts:~39-56` (`rows.length`), `src/db/schema/notifications | Кодоор | G1 |
| NOTIF-002 | Дунд | А/Б | Q-60-ын нэгдсэн замаас зөрсөн газрууд: `await notify`, тойрсон шууд insert, чатын @mention | `src/server/actions/tasks.ts:936,1064` (`await notify`); `src/server/actions/badges-auto.t | Кодоор | G1 |
| NOTIF-003 | Дунд | Ж | `notify` алдааг чимээгүй залгиж, олон хүнд N insert + N actor query | `src/lib/notify.ts:5-46` (`catch {}` `:44-46`; `body` функц бүрд actor `select` `:23-30`) | Кодоор | G1 |
| OKR-001 | Дунд | А | Мөчлөгийн төлөвт state machine үгүй: closed→active дахин нээх, давхар active (Q-49) | `src/server/actions/okr.ts:482-507` (`setCycleStatus` — `UPDATE ... WHERE id,org`, одоогий | Кодоор | G3 |
| OKR-002 | Дунд | А | Зорилгын төлөв дурын шилжилт, KR устгал check-in түүхийн хамгаалалтыг тойрно | `okr.ts:688-719` (`setObjectiveStatus` WHERE-д status үгүй, `:702`), `:1018-1028` (`delete | Кодоор | G3 |
| OKR-003 | Дунд | А | Авто KR-ийн хугацаа үнэлгээнд мөчлөгөөс өөр: нэг KR хоёр дэлгэцэд өөр утга | `src/lib/okr/eval-refs.ts:115-121` (`resolveAutoKrValues(..., periodStart, periodEnd)` — Ү | Кодоор | G3 |
| OKR-004 | Дунд | В | Ажлаас гарсан хэрэглэгчийн user-түвшний зорилго өнчирнө | `okr.ts:121-132` (`canManageObjective` — `level==="user"` бол зөвхөн `ownerUserId === user | Кодоор | G3 |
| OKR-005 | Дунд | А | Тайлангийн дундаж давхар тоолно (parent+child), "дундажийн дундаж" | `okr.ts:1131-1132,1180-1183`, `lib/okr/progress.ts:56-61` | Кодоор | G3 |
| OPS-002 | Дунд | Ж | CI/CD байхгүй, тестийн хамрах хүрээ нарийн | `.github/` үгүй (`ls .github` алдаа); `vitest.config.ts:8` (`include: ["src/**/*.test.ts"] | Кодоор | J |
| OPS-003 | Дунд | Ж | Логжуулалт/мониторинг/health байхгүй | `src/` бүхэлдээ (`grep console.* src` = 56; `pino/winston/sentry` = 0); `src/app/api/` (he | Кодоор | J |
| OPS-004 | Дунд | Г/Ж | Dockerfile: root-оор эхэлж су-exec, HEALTHCHECK байхгүй, DB порт, нууц | `Dockerfile:56-60, 63-66`, `docker-entrypoint.sh:8-18`, `docker-compose.yml:20-22,40-41`,  | Кодоор | J |
| OPS-005 | Дунд | Г | Security headers/next.config хоосон | `next.config.ts:3-12`, `src/proxy.ts` | Кодоор | J |
| OPS-006 | Дунд | Ж | Backup: скрипт байгаа, restore/шалгалт/гадаад хуулбар үгүй | `scripts/backup-db.sh:1-30`, `scripts/backup-db.ps1`, `DEPLOYMENT.md:69-80`, `.dockerignor | Кодоор | J |
| ORG-003 | Дунд | В | Cross-org лавлагаа баталгаажуулалтгүй (parent, unit type, position, orgUnit) | `org-units.ts:158,229` (`unitTypeId` create/update), `:230` (`parentId` update — create-д  | Кодоор | G1 |
| ORG-004 | Дунд | Б/Ж | `setPrimaryAssignment` / `addAssignment` атомик биш: буруу `assignmentId` үед хэрэглэгч үндсэн томилгоогүй болно | `src/server/actions/assignments.ts:146-175` (clear `:158-162`, set `:165-169`), `:92-118` | Кодоор | G1 |
| ORG-005 | Дунд | Б/Ж | Байгууллага/хэрэглэгч үүсгэх урсгал транзакцгүй; org-admin өөрийн байгууллагыг идэвхгүй болгож чадна | `src/server/actions/organizations.ts:~121-135` (create: 5 дараалсан insert/seed), `:175` ( | Кодоор | G1 |
| ORG-006 | Дунд | А/Б | `deletePosition` зөвхөн `user_org_units`-ийг шалгадаг; HR томилгоо, хурлын target, ээлжийн тохиргоо чимээгүй өөрчлөгдөнө | `src/server/actions/positions.ts:~264-305` (шалгалт `:286-300`); FK: `employee-employment. | Кодоор | G1 |
| ORG-007 | Дунд | В/Д | SEC-002/SEC-003-ын үндсэн шалтгаан кодод: админ хуудсууд `requirePermission` ба `guard()`-гүй | `src/app/(app)/(guarded)/units/types/page.tsx:23-29` (зөвхөн `requireSession` + `getUnitTy | Кодоор | G1 |
| PERF-001 | Дунд | Ж | Layout хуудас бүрт ~37 query, давхардсан эрхийн query | `src/app/(app)/layout.tsx:32-80`, `src/lib/rbac/index.ts:39-57` (`isSuperAdmin`), `:62-70` | Шалгах боломжгүй | J |
| PERF-002 | Дунд | Ж | Жагсаалтын pagination байхгүй / хязгаарлагдмал | `src/server/actions/` — 440 `.limit(`, 5 `.offset(` (`grep`, нийт 77 `use server` файл) | Шалгах боломжгүй | J |
| PLAT-002 | Дунд | Г | Аватар/логоны upload-д төрөл/хэмжээ/өргөтгөл шалгалт байхгүй; `ext` нь `file.name`-аас (public хавтаст) | `src/server/actions/users.ts:221-224,409-412`, `organizations.ts:111-114,194-197`, `src/li | Шалгах боломжгүй | G1 |
| PLAT-003 | Дунд | В/Г | `collectDescendantUnitIds(orgId, rootIds)` нь `"use server"` файлаас export хийгдсэн, шалгалтгүй (SEC-001-ийн ижил анги) | `src/server/actions/tasks.ts:45-64` | Кодоор | G1 |
| PLAT-004 | Дунд | Ж | `(app)/layout` render бүрд 11 query + 4 "check*" бичилт; тэдгээр нь SEC-001-ийн client-callable функцүүд | `src/app/(app)/layout.tsx:55-67`, `src/db/index.ts:11-15` (`max: 20`) | Кодоор | G1 |
| PLAT-005 | Дунд | Г | Security header байхгүй; HTTP-ээр, cookie-нэр proxy-д hardcode | `next.config.ts:1-13`, `docker-compose.yml:39-40`, `DEPLOYMENT.md:7`, `src/proxy.ts:14` | Шалгах боломжгүй | G1 |
| PLAT-006 | Дунд | Д | `dark:` variant OS-ийн `prefers-color-scheme`-ээр ажиллана, theme нь `.dark` class-аар | `src/app/globals.css` (`@custom-variant dark` байхгүй), `src/app/layout.tsx:22-24` (`attri | Кодоор | G1 |
| PLAT-007 | Дунд | А/Ж | `formatDate/formatDateTime` хоёр газар; цагийн бүсийн (Q-50) нэг helper байхгүй | `src/lib/utils.ts:9,20` vs `src/lib/utils/format.ts:7,46`; `src/server/actions/audit.ts:6- | Кодоор | G1 |
| QUIZ-004 | Дунд | В/Г | `getLiveSessionState` participant биш org-ийн хэнд ч идэвхтэй асуулт өгнө; active асуулттай хамт `explanation` клиентэд очно | `src/server/actions/quiz-live.ts:596-618`; `src/lib/live-quiz-queries.ts:167-198,255-290`; | Кодоор | G4 |
| QUIZ-007 | Дунд | А/Ж | Compliance gate-ийн fail-open алдааг log-д бүртгэдэггүй (Q-26) | `src/lib/compliance-guard.ts:69-71`; `src/app/(app)/(guarded)/layout.tsx:40-54` | Кодоор | G4 |
| QUIZ-008 | Дунд | А | Заавал тестийн аудитори snapshot: шинэ ажилтан gate-д автоматаар орохгүй, хугацаа ажилд орсон өдрөөс эхлэхгүй (Q-32) | `src/lib/compliance-guard.ts:55-58`; `src/server/actions/quiz.ts:218-270`; `src/lib/quiz/a | Кодоор | G4 |
| QUIZ-009 | Дунд | Б | Compliance: publish-ийн дараа асуулт идэвхгүй болбол чимээгүй цөөн асуулт / "noqs" (тэнцэх боломжгүй) | `src/server/actions/quiz-take.ts:380-397`; `src/server/actions/quiz.ts:495-522` | Кодоор | G4 |
| QUIZ-010 | Дунд | В/Д | `/quiz/bank` quiz:manage-гүй хэрэглэгчид /forbidden биш client error boundary харуулна (шалтгаан: loading.tsx + page доторх redirect) | `src/app/(app)/(guarded)/quiz/bank/page.tsx:9-12`; `src/app/(app)/(guarded)/quiz/bank/load | Шалгах боломжгүй | G4 |
| QUIZ-011 | Дунд | Г | Гэрчилгээний PDF: `orgName/userName/quizTitle`-ийг escape-гүй `innerHTML`-д хийдэг (XSS) | `src/app/(app)/(guarded)/quiz/attempts/[id]/_components/CertificateButton.tsx:45-65` | Кодоор | G4 |
| QUIZ-013 | Дунд | А/Ж | `deleteQuestion` ашиглагдсан эсэхийг шалгахгүй; `finalizeAttempt` status guard-гүй, `Math.round` босго | `src/server/actions/quiz-questions.ts:654-677`; `src/server/actions/quiz-take.ts:176-188,4 | Кодоор | G4 |
| R360-002 | Дунд | Г | Нууцлалын амлалт ба бодит харагдац зөрүүтэй (Q-15) | `ReviewFormClient.tsx:86-89` ("Таны санал нэр нууцаар цуглуулагдана" — manager-д ч), `revi | Кодоор | G3 |
| R360-003 | Дунд | А | Нэргүй бүлгийн доод хязгаар 2 (Q-15 → 3), текстийн хаалганд manager тоологдоно | `review-cycles.ts:78` (`min(2)`), `src/db/schema/review360.ts:42-44` (`REVIEW_PEER_MIN=2`) | Кодоор | G3 |
| R360-004 | Дунд | Б | Эхлүүлэх/хаах нөхцөл дутуу, pending үнэлгээ `expired` болдоггүй (Q-16) | `review-cycles.ts:754-758` (зөвхөн ≥1 subject), `:809-821` (хаахад pending хөндөхгүй), `re | Кодоор | G3 |
| R360-005 | Дунд | А | Мөчлөгийн статус/илгээлтэд race: UPDATE-д status guard байхгүй, tx-гүй олон алхам | `review-cycles.ts:761-764,819-822` (`start/close`), `review-take.ts:204-207` vs tx `:235-2 | Кодоор | G3 |
| R360-006 | Дунд | А | Ур чадвар мөчлөгт "хөлдөөгдөөгүй": явцад нэмэх/идэвхгүй болгох нь босгыг хуурамч болгоно | `review-take.ts:210-230` (идэвхтэй ур чадвар бүрт оноо шаардана), `review-report.ts:155-15 | Кодоор | G3 |
| R360-007 | Дунд | Б | Subject өөрийн үр дүнд UI-аас хүрэх зам алга (Q-16 "хаагдсаны дараа subject-д") | `ReviewCycleDetailClient.tsx:253` (цорын ганц холбоос), `MyReviewsClient.tsx`, `src/compon | Кодоор | G3 |
| REQ-001 | Дунд | А/Б | Төлөвийн шилжилт race: `UPDATE` нь `status` guard-гүй (Q-47) | `src/server/actions/service-requests.ts:422-444, 498-520` | Кодоор | G5 |
| REQ-002 | Дунд | В | Хавсралтын "зөвхөн талууд" хязгаарлалт `/uploads` замаар тойрогдоно | `src/app/api/requests/attachments/[attachmentId]/route.ts:48-50`; `src/app/uploads/[...pat | Кодоор | G5 |
| REQ-003 | Дунд | А | Q-47: хариуцагч нээхэд GET-render дотор автоматаар `in_progress` болно | `service-requests.ts:368-381`; `requests/_components/RequestDetail.tsx:76` | Кодоор | G5 |
| REQ-004 | Дунд | А | Q-28: `request:manage` эрх, дахин хуваарилах (reassign) байхгүй; хариуцагч гарвал хүсэлт гацна | `service-requests.ts:127-129, 362-366`; `scripts/seed.ts` (permission байхгүй) | Кодоор | G5 |
| REQ-005 | Дунд | Г | Хавсралтын мета (fileType/fileName/fileSize) клиентээс; magic bytes шалгадаггүй | `service-requests.ts:154-167`; `validators/service-requests.ts:9-14`; `service-request-fil | Кодоор | G5 |
| REQ-006 | Дунд | А | Тайлан: `createdAt::date` DB timezone-оор; огноо Zod-гүй | `service-requests.ts:614-621, 667-687, 742-764` | Шалгах боломжгүй | G5 |
| SCHED-002 | Дунд | А | U-01: Сарын хуваарьт гарсан/шилжсэн ажилтны өмнөх хугацааны хуваарь харагдахгүй (шалтгаан) | `src/server/actions/monthly-schedule.ts:142-185` (`fetchRotatingEmployees`), `:309-327,330 | Кодоор | G2 |
| SCHED-003 | Дунд | Ж/Д | U-14: "Зураг татах" html2canvas-д дэмжигдээгүй өнгөний функцээс болж унадаг | `src/app/(app)/(guarded)/work-schedule/monthly/_components/MonthlyScheduleClient.tsx:242-3 | Кодоор | G2 |
| SCHED-004 | Дунд | А | Q-53: сарын хуваарьт төлөв (ноорог→батлагдсан→түгжигдсэн), мэдэгдэл, audit байхгүй | `src/db/schema/shift-types.ts:72-84` (status багана үгүй); `src/server/actions/monthly-sch | Кодоор | G2 |
| SCHED-005 | Дунд | А | Q-54: "Өдрийн цаг" сөрөг болно; 24 цагийн ээлжид хуулийн анхааруулга үгүй; custom цаг тайланд тооцогдохгүй | `src/app/(app)/(guarded)/work-schedule/report/_components/ScheduleReportClient.tsx:119`; ` | Кодоор | G2 |
| SCHED-006 | Дунд | Ж | Матриц ачаалах нь бичлэг үүсгэнэ; `year/month` Zod-гүй; NULL `org_unit_id` дээр UNIQUE ажиллахгүй | `src/server/actions/monthly-schedule.ts:96-139,309-323`; `src/db/schema/shift-types.ts:84` | Кодоор | G2 |
| SCHED-007 | Дунд | В/Ж | `bulkSetEntries`: өөр байгууллагын `shiftTypeId` шалгагдаагүй, чимээгүй `DoNothing` | `src/server/actions/monthly-schedule.ts:566-651` (`:649` `onConflictDoNothing`; `shiftType | Кодоор | G2 |
| SCHED-008 | Дунд | А | Тайлан одоогийн ээлжийн цагаар тооцдог (snapshot үгүй) — ээлжийн цаг засахад өнгөрсөн сарын тайлан өөрчлөгдөнө | `src/server/actions/schedule-report.ts:128-130,195-196`; `src/server/actions/monthly-sched | Кодоор | G2 |
| SCHED-009 | Дунд | В/Д | `/work-schedule/positions` эрхгүй ажилтанд 500 (SEC-002) | `src/app/(app)/(guarded)/work-schedule/positions/page.tsx:7-10` | Кодоор | G2 |
| SURV-001 | Дунд | А | Q-48 (2): хариулагчид "нэр нууц" гэж мэдэгдэх ч системд user_id хадгалагддаг гэсэн мэдэгдэл байхгүй; админы формын текст буруу | `src/app/(app)/(guarded)/surveys/[id]/respond/_components/SurveyRespondClient.tsx:101-105` | Кодоор | G4 |
| SURV-002 | Дунд | А | Q-48 (2): нэр нууц тайлангийн доод босго (≥5) байхгүй — цөөн хариулагчтай үед хүн таарна | `src/server/actions/survey-report.ts:58-221` (босго үгүй), `:181-186` (текст хариулт DB да | Кодоор | G4 |
| SURV-003 | Дунд | А | Q-48 (3): `closes_at` өнгөрсөн ч статус `published` хэвээр (автомат closed болгодоггүй) | `src/server/actions/survey-take.ts:67-71,181-183,299-301`; `src/server/actions/survey.ts:5 | Кодоор | G4 |
| SURV-004 | Дунд | Б/Ж | `publishSurvey`/`closeSurvey` check→act атомик биш; draft-ыг шууд closed болгож болно | `src/server/actions/survey.ts:447,461-464,523-528` | Кодоор | G4 |
| TASK-001 | Дунд | А | Статусын шилжилтэд race: UPDATE-д `status` guard байхгүй | `src/server/actions/tasks.ts:653,697,754,809,870` (SELECT нь `:642-648,680-686,741-748,792 | Кодоор | G3 |
| TASK-002 | Дунд | В | `getLatestExtensionRequest` org/оролцогчийн шалгалтгүй | `src/server/actions/tasks.ts:992-1013` | Кодоор | G3 |
| TASK-003 | Дунд | В | `collectDescendantUnitIds` эрх/session шалгалтгүй public action | `src/server/actions/tasks.ts:45-71` (импорт: `annual-leave.ts:798,950,957`, `employee-extr | Кодоор | G3 |
| TASK-004 | Дунд | В | Primary нэгжгүй авагчид unit-scope шалгалт алгасагдана | `src/server/actions/tasks.ts:552` | Кодоор | G3 |
| TASK-005 | Дунд | В | `tasks:assign` эрхтэй хэн ч байгууллагын БҮХ даалгаврын дэлгэрэнгүйг харна | `src/server/actions/tasks.ts:414-420` | Кодоор | G3 |
| TASK-006 | Дунд | А | Сунгалт: "нэг pending" шалгалт race, шийдвэр status guard-гүй | `src/server/actions/tasks.ts:1038-1052` (pending шалгалт ба insert tx-гүй), `:1093-1130` ( | Кодоор | G3 |
| TASK-007 | Дунд | А | "Хугацаа дөхсөн" мэдэгдэл атомик биш, хуудас бүрт дуудагдана | `src/server/actions/tasks.ts:907-950` (`:936` `await notify`, `:945` flag шинэчлэл); дуудл | Кодоор | G3 |
| TASK-008 | Дунд | А | Q-44 шилжилтийн зөрүү: `in_progress` хүрэх боломжгүй, `returned` цуцлагдахгүй, reopen үгүй | `src/server/actions/tasks.ts:638-669` (`startTask` — ямар ч UI дуудахгүй), `:865` (`["new" | Кодоор | G3 |
| TASK-009 | Дунд | А | Q-51 "хугацаа" дүрэм зөрж байна (яг цаг, UTC `min`) | `src/lib/validators/tasks.ts:15-17,58-61` (`d <= new Date()`), `tasks.ts:559` (`new Date(d | Кодоор | G3 |
| VAL-001 | Дунд | Ж | Үнэт зүйлийн CRUD audit log-гүй | `src/server/actions/org-values.ts:134-275` (imports `:1-12`, `writeAuditLog` үгүй) | Кодоор | G5 |
| WS-002 | Дунд | В/Д | `/wordsearch/report` эрхгүй хэрэглэгчид HTTP 500 (/forbidden биш) | `src/server/actions/wordsearch-report.ts:174-175`; `src/app/(app)/(guarded)/wordsearch/rep | Кодоор | G4 |
| WS-003 | Дунд | Б | Q-59 (оролцогчоос үг цуглуулах урсгал) хэрэгжээгүй | `src/db/schema/wordsearch.ts` (collect/submission хүснэгт үгүй); `src/server/actions/words | Кодоор | G4 |
| CODE-004 | Бага | Ж | `await notify(...)` (2) ба `notify` дотор шууд insert | `src/server/actions/tasks.ts:936`, `tasks.ts:1064` (`await notify({`) — CLAUDE.md: `void n | Кодоор | J |
| CODE-005 | Бага | Ж | Давхардсан логик (formatDate, төлөвийн map) | локал `function formatDate` — `DisabilityBreakdownCard.tsx:6`, `LeaveBreakdownCard.tsx:33` | Кодоор | J |
| CODE-006 | Бага | Ж | Хэт том файлууд | `hr/[id]/_components/EmploymentTab.tsx` 1939 мөр, `server/actions/annual-leave.ts` 1610, ` | Кодоор | J |
| CODE-007 | Бага | Ж | `any` / `eslint-disable` (бага) | `grep -rnE ": any\b/as any\b/<any>/any\[\]" src` = **24**; `eslint-disable` = **40** | Кодоор | J |
| DB-004 | Бага | Ж | Soft delete тууштай бус | `chat.ts:21,62`, `feed.ts:46,94` (`deleted_at`); `users.ts`, `organizations.ts`, `kpi.ts`, | Кодоор | J |
| DB-006 | Бага | Ж | Төлөвийн баганууд CHECK/enum-гүй (varchar) | schema бүхэлдээ: 0 `pgEnum`, 0 `check(`; ~27 `status/type/mode/kind` varchar (`feed.ts:33  | Кодоор | J |
| OPS-007 | Бага | Ж | `.env.example` ба тохиргооны баримт | `.env.example` (`POSTGRES_PASSWORD, DATABASE_URL, NEXT_PUBLIC_APP_URL, BETTER_AUTH_URL, BE | Кодоор | J |
| PERF-003 | Бага | Ж | Bundle: том сангууд (dynamic import хийсэн, гэхдээ шалгаж баталгаажуул) | `file-preview-dialog.tsx:70,83` (`import("mammoth")`, `import("xlsx")`), `MonthlyScheduleC | Шалгах боломжгүй | J |
| WS-005 | Бага | В | SSE stream: org тусгаарлалт зөв; оролцогч хасагдсан/puzzle төлөв шалгахгүй | `src/app/api/wordsearch/[id]/stream/route.ts:17-70` | Кодоор | G4 |
| WS-006 | Бага | Г/А | Тоглогчид үгийн жагсаалт + бүтэн `gridLetters` клиентэд очно; `findWord` rate limit үгүй | `src/server/actions/wordsearch-play.ts:446-520` | Кодоор | G4 |
| CW-005 | ? |  | Q-32 (аудитори): "all" динамик, бусад snapshot — код нийцнэ; `joinCrossword`-д audience шалгалт зөв | `src/server/actions/crossword-play.ts:176-190,306-320`; `src/lib/crossword/audience.ts:20- | Кодоор | G4 |
| SURV-005 | ? |  | Q-48 (1): `isMandatory` зөвхөн сануулга — код нийцнэ (эерэг) | `src/server/actions/survey.ts:477-490` | Кодоор | G4 |
| SURV-006 | ? |  | Q-32: targeting уншихад динамик — шинэ ажилтан автоматаар харна (нийцнэ) | `src/lib/survey/targeting.ts:12-117` | Кодоор | G4 |
| WS-004 | ? |  | Q-17 нэгдсэн дүрэм: wordsearch хэсэг нийцнэ; crossword-тэй зөрүү (CW-002/003) | `src/server/actions/wordsearch.ts:667-672,860-905` | Кодоор | G4 |
