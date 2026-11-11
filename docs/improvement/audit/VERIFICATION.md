# Давхар шалгалтын үр дүн (1.5-р үе шат)

Эх: `audit/verify/out-*.md` (бие даасан Sonnet шалгагч, аудитыг харалгүй, "үгүйсгэх" даалгавартай). Эцсийн ач холбогдол = шалгагчийн санал, **KEEP** гэснийг зохицуулагч хэвээр үлдээсэн (зөрүү — хэрэглэгчид мэдэгдсэн).

| | Тоо |
|---|---|
| Шалгасан (Ноцтой+Дунд) | 214 |
| Баталгаажсан | 207 |
| Хэсэгчлэн (зарим хэсэг худал) | 3 |
| Тодорхойгүй | 4 |
| Худал дохио | 0 |
| Шалгагдаагүй | 0 |
| Эцсийн Ноцтой | 29 |
| Эцсийн Дунд | 131 |
| Эцсийн Бага | 54 |

| ID | Анх | Эцсийн | Дүгнэлт | Тэмдэглэл | Хэсэг |
|---|---|---|---|---|---|
| ANN-001 | Ноцтой | Ноцтой | Баталгаажсан | `NewAnnouncementForm.tsx:47` UI нь файлыг `attachmentUrl` нэрээр FormData-д хийдэг бол `announcements.ts:147-165` нь зөвхөн `attachmentFile` талбарыг уншиж `att | G5 |
| AUTH-001 | Ноцтой | Дунд | Баталгаажсан | `change-password.ts:25-61`: `requireSession` л байгаа, `mustChangePassword` төлөв ч, одоогийн нууц үг ч шалгадаггүй, бусад session цуцалдаггүй (`changeMyPasswor | G1 |
| AUTH-002 | Ноцтой | Ноцтой | Баталгаажсан | (a) `toggleUserActive` `users.ts:467-470` зөвхөн флаг солино, `sessions` устгадаггүй (харьцуул: `users.ts:547` бусад газар устгадаг); `rbac/index.ts:27-33` `req | G1 |
| AUTH-003 | Ноцтой | Дунд | Баталгаажсан | `roles.ts:406-425`: `role.organizationId` хэзээ ч харьцуулагдахгүй (зөвхөн `isSystem` шалгана). Org-admin өөр байгууллагын custom дүрийн UUID мэдвэл өөрийн хэрэ | G1 |
| AUTH-004 | Ноцтой | Ноцтой | Баталгаажсан | `roles.ts:307-361`: `parsed.data.permissionIds` дурын permission id хүлээн авна (`validators/roles.ts` зөвхөн uuid), `getAllPermissions` `:84-90` бүгдийг буцаан | G1 |
| BADGE-001 | Ноцтой | Ноцтой | Баталгаажсан | `badges.ts:67,74` `.min(0)` + `z.coerce.number` (хоосон→0); `compute.ts:19-25` `value >= 0` үргэлж үнэн; `compute.ts:115-124` шинэ badge үүсгэнэ, `Math.max` тул | G4 |
| CW-001 | Ноцтой | Ноцтой | Баталгаажсан | `crossword.ts:823` raw `sql` дотор `${now}` (JS Date). `db/index.ts` drizzle postgres-js; `drizzle-orm/postgres-js/driver.js:17-19` нь 1184 serializer-ийг trans | G4 |
| DEP-001 | Ноцтой | Ноцтой | Баталгаажсан | `package.json:51` `"next": "16.2.6"` pin. `npm audit`: next `>=16.0.0 <=16.4.0` дотор critical RCE (Image Optimization SVG/AVIF, `use cache`, next/og), high SSR | J |
| EVAL-002 | Ноцтой | Ноцтой | Баталгаажсан | `performance-evaluations.ts:714-729` — `wasCompleted` зөвхөн мэдэгдлийн текст/audit-д; UPDATE `status='completed'` үед ч гүйцэтгэгдэнэ, `WHERE`-д status/эрх хуг | G3 |
| FILE-001 | Ноцтой | Ноцтой | Баталгаажсан | `next.config.ts:8` `serverActions.bodySizeLimit: "6mb"` нь бүх Server Action-д үйлчилнэ; `file-repository.ts:23,726` (50MB, `uploadRepositoryFile` нь "use serve | G5 |
| HR-001 | Ноцтой | Ноцтой | Баталгаажсан | `src/server/actions/hr-file-upload.ts:17-32` — `folder` нь клиентээс ирсэн string, шалгалтгүй `${orgId}/${folder}` болж `local.ts:23` `path.join`-д орно (`..` n | G2 |
| HR-002 | Ноцтой | Ноцтой | Баталгаажсан | `employee-extra.ts:49-55` `getReadScope` нь `isScoped` буцаадаг ч `listFamily:96`, `getMilitary:165`, `listAwards:220`, `listWorks:459`, `listChildren:528` зөвх | G2 |
| HR-003 | Ноцтой | Ноцтой | Баталгаажсан | `employee-employment.ts:569-574` зөвхөн `profileStatus="archive"` тавьдаг, `users.isActive` хөндөхгүй (файлд `users` update байхгүй); `lib/auth/server.ts:32-36` | G2 |
| HR-004 | Ноцтой | Ноцтой | Баталгаажсан | `employee-change-requests.ts:487-502` өөрийгөө батлахыг (`request.requestedBy`/employeeId vs `session.user.id`) шалгадаггүй; статусыг tx-ээс ӨМНӨ уншина (`:500` | G2 |
| KPI-001 | Ноцтой | Дунд | Баталгаажсан | `lib/kpi/compute.ts:77-78` `fulfillmentPct` cap-гүй; `:96-105` нийт оноо cap-гүй жинтэй дундаж, `weightTotal` нь зөвхөн утгатай KPI-ийн жин; `validators/kpi.ts: | G3 |
| LEAVE-001 | Ноцтой | Ноцтой (KEEP) | Баталгаажсан | 10 сар `annual-leave.ts:216-227,430-443,445-457,1133-1165` бодитой; BUSINESS_RULES Q-41 нь 6 сар + 6 сарын зайг тохиргоо болгохоор шийдсэн тул код зөрнө. `appro | G2 |
| LEAVE-002 | Ноцтой | Ноцтой (KEEP) | Баталгаажсан | `service-duration.ts:40-45` `monthsBetween` нь `end.getDate() < start.getDate()` үед сар хасна ба интервал бүрийг тусад нь floor хийж нийлбэрлэнэ (`:47-52`) → д | G2 |
| LEAVE-003 | Ноцтой | Ноцтой | Баталгаажсан | `public-holidays.ts:17-87` `recalcLeaveEndDate` нь org-ийн БҮХ `approved`+`pending` хүсэлтийг (огноо шүүлтгүй, өнгөрсөн ч) дахин бичнэ; `addPublicHoliday:154-16 | G2 |
| MEET-001 | Ноцтой | Ноцтой | Баталгаажсан | `meetings.ts:588-604` access check зөвхөн `assigneeUserId = me`; `getMeetings` non-manager салбар (`:518-525`) мөн ижил. `delegatedToUserId` зөвхөн `writeFulfil | G3 |
| MEET-003 | Ноцтой | Ноцтой (KEEP) | Баталгаажсан | `lib/utils/meeting-utils.ts:4-8` `t.score ?? 0`; `meetings.ts:488-494,540-546` SQL `COALESCE(score,0)/COUNT(target)`. Q-04/Q-05 (зөвхөн үнэлэгдсэн) зөрчсөн. Хар | G3 |
| MEET-004 | Ноцтой | Ноцтой | Баталгаажсан | `meetings.ts:691` `db.delete(meetings)` ба `:737` `db.delete(meetingAssignments)`; cascade-аар targets (оноо, evalNote) устна. Үнэлсэн оноотой эсэхийн шалгалт б | G3 |
| OPS-001 | Ноцтой | Ноцтой | Баталгаажсан | `git ls-files`: `backup_before_cleanup.dump`, `backup_before_url_fix.dump` tracked (commit 35655ca-аас хойш). `.gitignore:50` `*.dump` нь хожим нэмэгдсэн тул tr | J |
| ORG-001 | Ноцтой | Ноцтой | Баталгаажсан | `unit-types.ts:27-31` `getUnitTypeById`, `:74-96` `updateUnitType`, `:100-141` `moveUnitType`, `:145-165` `deleteUnitType`, `:169-181` `toggleUnitTypeActive` —  | G1 |
| ORG-002 | Ноцтой | Ноцтой | Баталгаажсан | `org-units.ts:~346-389`: зөвхөн `parentId` дэд нэгж шалгана, дараа нь `db.delete(orgUnits)`. FK cascade: `users.ts:45` (`user_org_units`), `rbac.ts:45` (нэгжээр | G1 |
| PLAT-001 | Ноцтой | Ноцтой | Баталгаажсан | `hr-file-upload.ts:29-30` `storageFolder = ${orgId}/${folder}` — `folder` клиентийн string, цэвэрлэгээгүй; `local.ts:25-26` `path.join(baseDir, folder)` `..`-ий | G1 |
| QUIZ-001 | Ноцтой | Дунд | Баталгаажсан | `QuizTakeClient.tsx:41` `expired = remaining <= 0` анхны утга; `:69` `if (expired) return` тул interval/`doAutoSubmit` хэзээ ч ажиллахгүй; `:287-296` overlay "а | G4 |
| QUIZ-002 | Ноцтой | Дунд | Баталгаажсан | `quiz-take.ts:615` `includeAnswers = resultVisibility === "answers"` — үлдсэн оролдлого (`maxAttempts` `:372`) эсвэл `availableTo` шалгахгүй. Админ "answers" со | G4 |
| QUIZ-003 | Ноцтой | Ноцтой | Баталгаажсан | `quiz-live.ts:666-741` `getLiveReview` нь зөвхөн org + participant шалгана; `liveSessions.status` (finished эсэх) огт шалгахгүй, `:720-735` бүх асуултын `correc | G4 |
| QUIZ-005 | Ноцтой | Ноцтой | Баталгаажсан | `quiz-questions.ts:580-582` DELETE+INSERT нь шинэ answer id үүсгэнэ; `quiz-take.ts:125-128` finalize оноог `quiz_questions.points`-оос (өнөөгийн) тооцно; `quiz_ | G4 |
| QUIZ-006 | Ноцтой | Ноцтой | Баталгаажсан | `validators/quiz.ts:24,33` `imageUrl` дурын string (≤500); `quiz-questions.ts:24-28` зөвхөн `/uploads/` prefix шалгаад `slice`; `storage/local.ts:38-39` `path.j | G4 |
| QUIZ-012 | Ноцтой | Дунд | Баталгаажсан | `live-quiz-tick.ts:30-43` tick нь зөвхөн `ensureLiveQuizTickRunning()` дуудахад эхэлнэ; дуудагч нь зөвхөн `quiz-live.ts:169,357` (create/start). Процесс restart | G4 |
| R360-001 | Ноцтой | Дунд | Баталгаажсан | `review-report.ts:95` `cycleStatus` татаж `:291` буцаахаас өөр ашиглахгүй — `getReviewResult` active/draft үед ч aggregate буцаана (шалгалт: `:82-118`). Peer/re | G3 |
| SCHED-001 | Ноцтой | Ноцтой | Баталгаажсан | `monthly-schedule.ts:318-324` `getOrCreateScheduleMatrix` үргэлж `orgUnitId=null` толгой (header) үүсгэнэ (өөр газар `findOrCreateSchedule` дуудагдахгүй); харин | G2 |
| WS-001 | Ноцтой | Ноцтой | Баталгаажсан | `wordsearch.ts:903` ижил `submitted_at = ${now}`; catch `:955-958` "Хаахад алдаа гарлаа". CW-001-тэй ижил үндсэн шалтгаан. | G4 |
| ANN-002 | Дунд | Дунд | Баталгаажсан | `announcements.ts:704,716,761` + `validators/announcements.ts:13` `attachmentUrl: z.string()` — дурын string (гадаад URL, өөр org-ын `/uploads/...` зам) шууд ха | G5 |
| ANN-003 | Дунд | Дунд | Баталгаажсан | `announcement-file-upload.ts:26-27` `file.type` нь клиентийн толгой, magic bytes шалгахгүй; `local.ts:23` өргөтгөл нь `file.name`-ээс шүүлтгүй авагдана. `announ | G5 |
| ANN-004 | Дунд | Дунд | Баталгаажсан | `announcements.ts:178-208` `targetIds.length > 0` үед л шалгана; хоосон бол алдаагүй, target бичлэггүй зарлал үүснэ. `getMyAnnouncements` нь `exists(unitsSubque | G5 |
| ANN-005 | Дунд | Дунд | Баталгаажсан | `announcements.ts:99-112` `userOrgUnits.orgUnitId = ANY(targetIds)` — зөвхөн шууд харьяалал; `resolveUnitAudience`/"дэд нэгж оруулах" код src дотор байхгүй (gre | G5 |
| ANN-006 | Дунд | Бага | Баталгаажсан | `announcements.ts:221,760` `new Date("YYYY-MM-DD")` = UTC 00:00 = УБ 08:00; хэрэглэгч сонгосон өдрийн 08:00-д зарлал алга болно (`gt(expiresAt, now)` `:339,428, | G5 |
| ANN-007 | Дунд | Бага | Баталгаажсан | `announcements.ts:516-537` зөвхөн org шалгана; detail page (`[id]/page.tsx:44`) нь `getAnnouncementById`-ээр харагдац шалгасан боловч manager нь аудитор бус зар | G5 |
| ANN-009 | Дунд | Дунд | Баталгаажсан | `validators/announcements.ts:7` `content: z.string().min(1, m.required)` — `.max` байхгүй; `title` л 500. Q-34 (20 000)-аас зөрнө. | G5 |
| AUD-001 | Дунд | Дунд | Баталгаажсан | `writeAuditLog` дуудлага: `organizations.ts`, `positions.ts`, `org-units.ts`, `unit-types.ts`, `assignments.ts` = 0; `users.ts` зөвхөн `:551` (нууц үг reset). ` | G1 |
| AUD-002 | Дунд | Дунд | Баталгаажсан | `audit.ts:19-37` `catch {}` залгина, `void writeAuditLog` мутацийн tx-ээс гадуур (жишээ `roles.ts:158`). `db/schema/audit.ts:8-9` `onDelete: "cascade"` → org ус | G1 |
| AUTH-005 | Дунд | Бага | Баталгаажсан | `roles.ts:92-109`: зөвхөн `users:update` шалгалт, `where userId` org-гүй. Өөр байгууллагын хэрэглэгчийн UUID мэдэж байж л дүрийн нэр/тайлбар уншина; мутаци биш. | G1 |
| AUTH-006 | Дунд | Дунд | Баталгаажсан | `validators/users.ts:23` `.email()` — lowercase/trim хийдэггүй; `users.ts:241,429` тэр чигээр хадгална; Better-Auth 1.6.23 `internal-adapter.mjs:440,477` хайлта | G1 |
| AUTH-007 | Дунд | Дунд | Баталгаажсан | Grep `CREATE POLICY` / `set_config` `src`, `scripts`: 0. CLAUDE.md "Runtime & operations" ч мөн баталсан. ORG-001/AUTH-003/AUTH-005 бодит жишээ. | G1 |
| AUTH-008 | Дунд | Бага | Баталгаажсан | `auth/server.ts:21-24` `disableSignUp` байхгүй, `route.ts` бүх endpoint-ыг нээсэн, `proxy.ts:4,34` `/api/auth`-ыг public. ГЭВЧ `db/schema/users.ts:7-9` `organiz | G1 |
| AUTH-009 | Дунд | Дунд | Баталгаажсан | `(app)/layout.tsx:49-111` дахь `mustChangePassword`, `on_leave`, `hasNoAccess`, quiz-taker, compliance gate-үүд зөвхөн layout render-д; server action-ууд `requi | G1 |
| BADGE-002 | Дунд | Дунд | Баталгаажсан | `metrics.ts:109-119` `kudosRecipients`-ийг feed_posts-той JOIN хийхгүй, `deleted_at` шүүхгүй; `:121-138` given нь `isNull(deletedAt)`. Q-18 "хоёр метрикт устгаг | G4 |
| BADGE-003 | Дунд | Дунд | Баталгаажсан | `badges-auto.ts:26-27` `orgDailyCache.set` нь тооцооноос ӨМНӨ, `:38-40` catch хоосон → алдаа гарвал тэр өдөр (process дотор) дахин оролдохгүй; `layout.tsx:55-61 | G4 |
| BADGE-004 | Дунд | Бага | Баталгаажсан | `compute.ts:80-100,115-150` existing-ийг unlocked уншиж app-level `Math.max`, UPDATE нь `WHERE id` зөвхөн — зэрэгцээ хоёр run хуучин уншилтаар tier-ийг бууруулж | G4 |
| BADGE-005 | Дунд | Бага | Баталгаажсан | `BadgesClient.tsx:361` цэвэрлэхэд `description: undefined` дамжина → `:138` `(patch.description ?? badge.description)` хуучин утгыг сэргээнэ (icon мөн адил `:13 | G4 |
| BRIEF-001 | Дунд | Дунд | Баталгаажсан | `daily-briefing.ts:437-445` `throw new Error("Оролт буруу.")` ба огнооны шалгалтууд энгийн `Error`; `briefings/report/page.tsx:41` `guard()` (`lib/rbac/index.ts | G2 |
| BRIEF-002 | Дунд | Дунд | Баталгаажсан | `daily-briefing.ts:149-206` `acknowledgeBriefing` нь ack мөчийн одоогийн version-г DB-ээс уншиж бичдэг (хэрэглэгчийн үзсэн version биш); `DailyBriefingModal.tsx | G2 |
| BRIEF-003 | Дунд | Дунд | Баталгаажсан | `daily-briefing.ts:582-612` `pct = acked / totalEmployees` (одоогийн хүн тоо) бүх өдөрт, ирээдүй/амралтын өдөр оролцуулан; `avgPct` нь `total>0` бүх өдрийн дунд | G2 |
| BRIEF-004 | Дунд | Дунд | Баталгаажсан | `daily-briefing.ts:518-540` dropdown `count` нь `user_org_units` БҮХ мөр (primary биш ч) `COUNT(DISTINCT user)`, харин ажилтны матриц `:552-` зөвхөн `isPrimary= | G2 |
| BRIEF-005 | Дунд | Дунд | Баталгаажсан | `sanitize.ts:35` `ALLOWED_ATTR` дотор `"class"`; хэрэглэгчийн Tailwind класс (`fixed inset-0 z-50` г.м) зөвшөөрөгдөнө. Бичих эрхтэй (organizations:update / safe | G2 |
| BRIEF-006 | Дунд | Дунд | Баталгаажсан | `daily-briefing.ts:65-67` `todayStr()` = `formatDate(new Date())` (серверийн local, `format.ts:12`); `generateDates:421-428` UTC; `report/page.tsx:22-29` `defau | G2 |
| CHAT-001 | Дунд | Дунд | Баталгаажсан | `chat.ts:526-531,644-653` `attachments`-ийн `fileUrl/fileName/fileType/fileSize` шууд INSERT; тоо, URL prefix/org, MIME, хэмжээ шалгалт байхгүй; `msgType` нь `f | G5 |
| CHAT-002 | Дунд | Дунд | Баталгаажсан | `MessageArea.tsx:425-440` ба `MiniChatWindow.tsx:412-427` `handleSend` нь try/catch-гүй; `setUploading(true)` → `await uploadChatFile(fd)`. `chat-upload.ts:7` 1 | G5 |
| CHAT-003 | Дунд | Бага | Баталгаажсан | `chat.ts:964-1003` UPDATE нь `userId`-аар шүүгддэг тул өөр хүний `lastReadAt` өөрчлөгдөхгүй, харин гишүүнчлэл/org шалгалтгүйгээр тухайн чатын бүх гишүүдэд `read | G5 |
| CHAT-004 | Дунд | Дунд | Баталгаажсан | `chat.ts:585-612` ижил чат эсэхийг шалгаж `replyToMessage`-ийг null болгодог ч `:637` `replyTo: replyTo ?? null` нь тэр ID-г ямар ч тохиолдолд хадгална. `getMes | G5 |
| CHAT-005 | Дунд | Дунд | Баталгаажсан | `chat.ts:538-542` `sendMessage` зөвхөн хоосон эсэхийг шалгана; `editMessage` `:724` 5000 хязгаартай — тиймээс илгээхэд хязгааргүй. Q-34 (чат 5000). | G5 |
| CHAT-006 | Дунд | Дунд | Баталгаажсан | `chat.ts:706-707` тайлбар нь "Мэдэгдэл явуулахгүй (бүтээгдэхүүний шийдвэр)" гэж мэдэгдэл тусгайлан орхисон; `validMentions` хадгалж зөвхөн SSE `new_message` emi | G5 |
| CHAT-007 | Дунд | Дунд | Баталгаажсан | `api/chat/stream/route.ts:9-23` session зөвхөн холбогдохдоо шалгагдана (идэвхгүй болсон хэрэглэгчийн stream үргэлжилнэ); `chat-emitter.ts:23-31` хэрэглэгч тус б | G5 |
| CHAT-008 | Дунд | Дунд | Баталгаажсан | `chat.ts:234-247` `convIds` бүхий бүх устгаагүй мессежийг `desc(createdAt)`-аар авч, `:~275` JS Map-аар эхнийхийг сонгоно; LIMIT/DISTINCT ON байхгүй. Өгөгдөл өс | G5 |
| CHAT-009 | Дунд | Бага | Баталгаажсан | `chat.ts:1115-1122` org-ийн бүх идэвхтэй ажилтны `phone`-ыг буцаана; `NewChatModal.tsx:97-98` дэлгэцэнд үзүүлдэг тул санаатай UX боловч дундаа нь тусгаарлагдааг | G5 |
| CODE-001 | Дунд | Дунд | Баталгаажсан | `npx eslint src/proxy.ts` бодитоор унав: `eslint.config.mjs:6-15` FlatCompat `compat.extends("next/core-web-vitals","next/typescript")` дээр `@eslint/eslintrc c | J |
| CODE-002 | Дунд | Дунд | Баталгаажсан | Хэв маяг `catch (err) { return { ok:false, error: err instanceof Error ? err.message : "Алдаа гарлаа." } }` — миний тооллоор 42 газар (`announcements.ts:269,815 | J |
| CODE-003 | Дунд | Бага | Баталгаажсан | Өөрийн скрипт (`src/server/actions`, 514 export): 271 action бичдэг, 97 нь `db.transaction`, **174 нь транзакцгүй** — тоо таарна. Гэхдээ 174 нь ихэвчлэн ганц IN | J |
| CW-002 | Дунд | Дунд | Баталгаажсан | `crossword.ts:790-803` `toFinalize` нь draft-гүй/хоосон attempt-ыг алгасч `:806` skippedCount; тэд in_progress хэвээр (crosswords closed болсон тул дахин оролдо | G4 |
| CW-003 | Дунд | Дунд | Баталгаажсан | `crossword.ts:608-624` статус шалгаад шууд draft болгоно, attempt шалгахгүй; `wordsearch.ts:667-675` `wordsearchHasAttempts` шалгана. Draft болсон тор `closeCro | G4 |
| CW-004 | Дунд | Бага | Баталгаажсан | `crossword.ts:239-245` үүсгэгчийг зөвхөн `crosswordParticipants`-д нэмнэ, `crosswordTargets`-д биш; `crossword-play.ts:151-176` `audienceType !== "all"` үед зөв | G4 |
| DASH-001 | Дунд | Бага | Баталгаажсан | `dashboard/page.tsx:25` `users.isActive=true` л шалгана; employee profile-гүй (жишээ нь админ/тест) хэрэглэгч тоологдоно, Q-13 "профайлгүй хэрэглэгч орохгүй, пр | G3 |
| DASH-002 | Дунд | Бага | Тодорхойгүй | `dashboard/page.tsx:40-59` query бүтцээрээ үржих боломжтой (`is_current` unique үгүй `db/schema/employee-employment.ts:159`), ГЭВЧ `employee-employment.ts:349-3 | G3 |
| DB-001 | Дунд | Дунд | Баталгаажсан | `src/db/schema/tasks.ts` 0 `index(`, `notifications.ts` 0 (`user_id` FK, `is_read` шүүдэг — `notifications.ts` action `:58`), `rbac.ts` `user_roles` (`:35-47`)  | J |
| DB-002 | Дунд | Бага | Баталгаажсан | Оролтын мөр таслагдсан. `announcements.ts:75,87` `unique().on(announcementId, userId)` — user_id тэргүүлэх багана биш тул `user_id`-аар хайлтад index алга; `fee | J |
| DB-003 | Дунд | Бага | Баталгаажсан | `tasks.ts:41-42` `assigned_by/assigned_to → users ON DELETE CASCADE`; нийт 251 cascade vs 66 set null/restrict — тууштай бус нь үнэн. Гэвч кодонд `delete(users) | J |
| DB-005 | Дунд | Дунд | Баталгаажсан | `src/db/migrations/` 17 файл, сүүлийнх `0014_group_tasks.sql` (git: 2026-06-04); `package.json:14` `db:push`; `DEPLOYMENT.md:19-24` production схемийг host-оос  | J |
| DEP-002 | Дунд | Дунд | Баталгаажсан | `npm audit`: better-auth `>=1.4.0-beta.18 <1.7.7` critical "OAuth state → Magic Link". Суулгасан 1.6.23 муж дотор. Гэвч `src/lib/auth/server.ts:9-` дотор `plugi | J |
| DEP-003 | Дунд | Бага | Баталгаажсан | `src/lib/sanitize.ts:1` `isomorphic-dompurify`; ганц дуудлага `sanitizeHtml` `DOMPurify.sanitize(html, CONFIG)` (`:73-76`) — string гаралт. Advisory-н горимууд  | J |
| DEP-004 | Дунд | Бага | Баталгаажсан | `xlsx 0.18.5` — `npm audit` high (prototype pollution, ReDoS), `fixAvailable:false` (npm-д засвар хувилбар нийтлэгдээгүй). Хэрэглэгчийн файл parse: `quiz-import | J |
| EVAL-001 | Дунд | Дунд | Баталгаажсан | `:597-620` SELECT-ээр status уншаад (`:606` newStatus тооцно), UPDATE-д `status` guard байхгүй; зэрэг `finalizeEvaluation` (`:716-729`) хооронд `completed` болс | G3 |
| EVAL-003 | Дунд | Дунд | Баталгаажсан | `evaluations/[id]/page.tsx:152-155` босго 90/70/50 (Маш сайн/Сайн/Дундаж/Хангалтгүй) vs `EvalPerformerTable.tsx:5-9` 90/80/70/60 vs `SCORE_BUCKETS` гэх мэт — Q- | G3 |
| EVAL-004 | Дунд | Дунд | Баталгаажсан | `EvalPerformerTable.tsx:49-50` `top=slice(0,5)`, `bottom=slice(5)` — босгогүй; сервер `performance-evaluations.ts:895` зөвхөн AVG DESC. Q-06 (≥90 / <60) биелээг | G3 |
| EVAL-005 | Дунд | Дунд | Баталгаажсан | `:297-307` зөвхөн org шалгана, `profileStatus` үгүй; `validators/performance-evaluation.ts:14-17` зөвхөн start<=end (periodType-ийн нийцэл үгүй); `finalizeEvalu | G3 |
| EVAL-006 | Дунд | Дунд | Баталгаажсан | `:510` `getEvaluationById` бүрт `getEvaluationReferences` (`:164-222`) live тооцно; schema-д snapshot/jsonb багана алга (grep хоосон). Дууссан үнэлгээний лавлаг | G3 |
| EVAL-007 | Дунд | Дунд | Баталгаажсан | `default-roles.ts:6-44` `ORG_ADMIN_PERMISSION_KEYS`-д `evaluation:manage`, `meeting:manage`, `meeting:evaluate`, `tasks:assign` (мөн `leave:manage`, `schedule:m | G3 |
| EVAL-008 | Дунд | Дунд | Баталгаажсан | `performance-evaluations.ts:152-160` зорилтот ажилтныг зөвхөн `isPrimary=true`-аар шүүнэ, харин `rbac/index.ts:175-182` `getUnitScopeIds` менежерийн БҮХ гишүүнч | G3 |
| FEED-001 | Дунд | Дунд | Баталгаажсан | `PostComposer.tsx:60` `canSubmitPost = content.trim().length>0 \ | G5 |
| FEED-002 | Дунд | Дунд | Баталгаажсан | `feed.ts:260-271,399-410` `media[].fileUrl/fileType/fileName/fileSize` нь зөвхөн TS төрөл; тоог (≤10) л шалгана. URL prefix/org, MIME, хэмжээ шалгалтгүй (create | G5 |
| FEED-003 | Дунд | Дунд | Баталгаажсан | `feed.ts:1275-1276` `orderBy(asc(createdAt)).limit(50)` — 50-иас олон сэтгэгдэлтэй постод хамгийн сүүлийнх нь таслагдана; `CommentSection.tsx:33` `getComments`  | G5 |
| FEED-004 | Дунд | Бага | Баталгаажсан | `feed-auto.ts:30` `SELECT CURRENT_DATE` ба `:51-52,98-101,143` `CURRENT_DATE`, `feed.ts:813-819` ижил — аппликейшнд timezone тохиргоо огт байхгүй (DB session TZ | G5 |
| FEED-005 | Дунд | Бага | Баталгаажсан | `feed-auto.ts:159-177` "promotion" нь `isCurrent=true` & `createdAt>=7 хоног` бүх томилгоонд, "new_employee" нь `profile.createdAt>=7 хоног`-д ажиллана; `employ | G5 |
| FILE-002 | Дунд | Дунд | Баталгаажсан | `file-repository.ts:583,608,670,851,914,988,1072,1193` бүгд `createdBy/uploadedBy !== session.user.id` шалгана; админ/шилжүүлэх зам байхгүй. `db/schema/files.ts | G5 |
| FILE-003 | Дунд | Дунд | Баталгаажсан | `file-repository.ts:758-794` ижил `(folderId, name)` олдвол эзэмшигчийг шалгахгүй `update`-ээр дарж бичнэ (`uploadedBy` хуучин хэвээр, audit `file.overwritten`  | G5 |
| FILE-004 | Дунд | Дунд | Баталгаажсан | magic bytes: `chat-upload.ts:20-52`, `feed-upload.ts:25`, `quiz-upload.ts:10`, `letter-image-upload.ts:11`, `service-request-file-upload.ts:23` (зөвхөн зураг) д | G5 |
| FILE-005 | Дунд | Дунд | Баталгаажсан | `app/uploads/[...path]/route.ts:95-121` зөвхөн `fileOrgId === sessionOrgId` (ба `hr-docs`-д `hr:read`) шалгана; chat/letters/announcements/service-requests зэрэ | G5 |
| FILE-006 | Дунд | Дунд | Баталгаажсан | `chat-upload.ts:95-119`, `feed-upload.ts:121-143` зөвхөн `requireSession` + URL-ийн org prefix шалгадаг; DB-тэй холбоос/эзэмшил шалгахгүй тул org-ын дурын гишүү | G5 |
| HR-005 | Дунд | Дунд | Баталгаажсан | `employee-employment.ts:396,430,685` бүгд `isManager:false`, мөн өмнө нь `delete(userOrgUnits … isPrimary)` хийдэг тул менежерийн тэмдэг чимээгүй алдагдана (ter | G2 |
| HR-006 | Дунд | Дунд | Баталгаажсан | `employee-employment.ts:345-350` зөвхөн `coversUserId`-г шалгана; `data.orgUnitId`/`data.positionId` (`:396,430`) ба `transferAppointment` `newOrgUnitId/newPosi | G2 |
| HR-007 | Дунд | Дунд | Баталгаажсан | `employees.ts:71-90` `coversFirstName/LastName` subquery нь `appointment_subtype` шүүхгүй, зөвхөн `is_current AND covers_user_id IS NOT NULL`; `EmployeesTable.t | G2 |
| HR-008 | Дунд | Бага | Баталгаажсан | `employee-extra.ts:635-650` `OrgChildRow` төрөлд `profileStatus`/чөлөөний талбар байхгүй, query (`:694-734`) leave join хийдэггүй → хүүхдийн бүртгэлд чөлөөний м | G2 |
| HR-009 | Дунд | Дунд | Баталгаажсан | `employee-employment.ts:64-68` `SECONDARY_SUBTYPES` нь `hunii_oron_tur`-г агуулдаг, `isPrimarySubtype` false → `:393,428` `user_org_units` primary үүсэхгүй. Бод | G2 |
| HR-010 | Дунд | Дунд | Баталгаажсан | `EmployeesTable.tsx:32,38` шүүлтийн утга `"archived"`, харин бичигддэг утга `"archive"` (`employee-employment.ts:572`, `validators/employees.ts:61`, `EmployeeFo | G2 |
| HR-011 | Дунд | Дунд | Баталгаажсан | `EmployeeForm.tsx:155,420-424` select-д зөвхөн active/archive, `validators/employees.ts:61` enum нь `["active","archive"]` → `on_leave` ажилтны default утга enu | G2 |
| HR-012 | Дунд | Дунд | Баталгаажсан | `hr-dashboard.ts:33-36` 60/65 тогтмол, `:229-238,575-590` зөвхөн `gender`+`birthDate` босго; хуулийн төрсөн оноор нэмэгдэх дүрэм, `is_foreign` хасалт файлд байх | G2 |
| HR-013 | Дунд | Дунд | Баталгаажсан | `hr-dashboard.ts:774-775` `totalEmployees = Σ бүх profile_status` (архивтай), харин `:581,1159` бусад хэсэг `profileStatus="active"`. Dashboard доторх зөрүү бод | G2 |
| HR-014 | Дунд | Дунд | Баталгаажсан | `hr/[id]/page.tsx:35` `getEmployeeById` нь `hr:read`/`hr:read:unit`-ийг хүлээн авдаг, гэвч дараа нь `Promise.all` дотор `listEducation` г.м (`employee-details.t | G2 |
| HR-015 | Дунд | Дунд | Баталгаажсан | `grep -c writeAuditLog`: `employee-employment.ts` 0, `employee-details.ts` 0, `my-profile.ts` 0 (employee-extra 5, change-requests 5). Томилгоо/халалт/чөлөө/шил | G2 |
| HR-016 | Дунд | Дунд | Баталгаажсан | `employee-change-requests.ts:513-516` profile төрлийн stale check `employeeProfiles.updatedAt > request.createdAt`; `my-profile.ts:243,268` зураг/hideBirthday н | G2 |
| HR-017 | Дунд | Бага | Баталгаажсан | `employee-employment.ts:617-636` `apt` уншилт tx-ээс өмнө, `isCurrent=true` шалгалт tx дотор давтагдахгүй (`:638` update нь `eq(id)` л). Зэрэг давхар илгээлтэд  | G2 |
| KPI-002 | Дунд | Дунд | Баталгаажсан | `compute.ts:~164-176` manual query `eq(periodStart)` ∧ `eq(periodEnd)` яг тэнцүү; таарахгүй бол `manualMap`-д үгүй → `hasValue=false`, `actual=null` (`:70-73`). | G3 |
| KPI-003 | Дунд | Дунд | Баталгаажсан | `lib/kpi/metrics.ts:43-46` `closed_at::date`, `created_at::date` (timestamptz → session TZ). DB TZ нь UTC бол UB 00:00–08:00 үйлдэл өмнөх өдөрт орно; DB TZ-ийг  | G3 |
| KPI-004 | Дунд | Дунд | Баталгаажсан | `lib/kpi/metric-defs.ts:63-67` label "Ажилласан өдөр" боловч description "Хуваарьт бүртгэлтэй ажлын өдрийн тоо"; `metrics.ts:~417-419` `schedMap.workDayCount` ( | G3 |
| KPI-005 | Дунд | Дунд | Баталгаажсан | `metrics.ts:77-96` `status='evaluated'` ∧ `evaluated_at::date BETWEEN`; `meetings.ts:1072-1083` re-edit `evaluatedAt:null`, `status:'submitted'` → дахин үнэлэхэ | G3 |
| KPI-006 | Дунд | Дунд | Баталгаажсан | `server/actions/kpi.ts:453-465` `innerJoin(userOrgUnits, isPrimary=true)`: primary-гүй хэрэглэгч хасагдана (баттай); `user_org_units`-д primary-ийн unique хязга | G3 |
| KPI-007 | Дунд | Дунд | Баталгаажсан | `metrics.ts:~405-422` `task_count/request_completed ?? 0`, `attendance` → 0, харин `task_completion/meeting_score/request_rate/quiz_avg` → null. Өгөгдөлгүй үед  | G3 |
| KPI-008 | Дунд | Бага | Баталгаажсан | `kpi.ts:455-467` зөвхөн `profileStatus='active'`; `users.isActive` шалгахгүй (баттай). "Профайлгүй хасагдана" нь Q-13 ("профайлгүй хэрэглэгч орохгүй")-тай ЗӨРЧИ | G3 |
| LEAVE-004 | Дунд | Дунд | Баталгаажсан | `annual-leave.ts:115-121,267-273,470-480` эрхийн нэмэгдэл `profile.isDisabledOrMinor` гар флаг + `hasActiveDisabilityInYear`; төрсөн огнооноос 18 нас автоматаар | G2 |
| LEAVE-005 | Дунд | Дунд | Баталгаажсан | `approveLeaveRequest:565-586` `session.user.id` vs хүсэлт гаргагчийн userId шалгадаггүй (өөрийгөө батлах боломжтой, `hr:write`-тэй бол). Approve нь tx дотор sta | G2 |
| LEAVE-006 | Дунд | Дунд | Баталгаажсан | `annual-leave.ts:550-562` `requestLeave` зөвхөн `writeAuditLog`, `notify` үгүй; `cancelLeaveRequest:~1288-1299` мөн адил audit-only. HR-д мэдэгдэл явдаггүй. | G2 |
| LEAVE-007 | Дунд | Дунд | Баталгаажсан | `public-holidays.ts:133-144,171-181` super-admin үед `orgId=null`, `effectiveOrgId = orgId!` → `organization_id=null` insert (NOT NULL бол exception/500). `mn-h | G2 |
| LEAVE-008 | Дунд | Дунд | Баталгаажсан | `leave/calendar/page.tsx:11-15` `getYearlyLeaveStats` (`annual-leave.ts:1458`) нь `requirePermission("hr:read")`; `getLeaveCalendarData` нь `leave:read:unit`-ий | G2 |
| LEAVE-009 | Дунд | Дунд | Баталгаажсан | `annual-leave.ts:284-285` `eligibilityError` нь `usedDays>0` бол нуугддаг, `checkEligibility:207-243` 6 сарын шалгалт `today`-тэй харьцуулдаг бол `requestLeave: | G2 |
| LEAVE-010 | Дунд | Дунд | Баталгаажсан | `LeaveTimeline.tsx:22-39` хатуу кодлосон `FIXED_HOLIDAYS` + `TSAGAAN_SAR`; 2028 Цагаан сар нь `2028-01-27..29` харин DB seed `mn-holiday-data.ts:60-63` `2028-02 | G2 |
| LEAVE-011 | Дунд | Дунд | Баталгаажсан | `annualLeaveRequests`-ийг ашигладаг файлууд: `annual-leave.ts`, `leave-rules.ts`, `monthly-schedule.ts`, `public-holidays.ts`, `schedule-report.ts` — `tasks.ts` | G2 |
| LET-001 | Дунд | Дунд | Баталгаажсан | `letters.ts:144,194-205` `attachments` нь Zod-д огт ордоггүй (`sendLetterSchema` талбаргүй, `:~164`), `data.attachments`-ийг шууд INSERT; fileUrl/org prefix/тоо | G5 |
| LET-002 | Дунд | Дунд | Баталгаажсан | `validators/letters.ts:13-18` `targetIds` `.min(1)` боловч `.max` байхгүй, `body` `.max` байхгүй (`subject` л 500). Q-29 (500 хүлээн авагч/20 000 тэмдэгт) шийдв | G5 |
| LET-003 | Дунд | Бага | Баталгаажсан | `letters.ts:621-631` `getLetterById` дотор `readAt` UPDATE хийж, `revalidatePath` дуудахгүй (Server Component render дотор revalidate хийхийг Next хориглодог);  | G5 |
| LET-004 | Дунд | Дунд | Баталгаажсан | `letters.ts:366-386` `regularRows` (LIMIT/OFFSET байхгүй), `:409-418` `replyThreadRows` бүгдийг татаж, `:495` `merged.slice(OFFSET, OFFSET+LIMIT)`, `:571` мөн а | G5 |
| MEET-002 | Дунд | Дунд | Баталгаажсан | `meetings.ts:606-646` targets query нь `assignmentId IN (...)`, assignee шүүлтгүй; `fulfillmentText/score/evalNote` бүгд буцаана. Нэг target байхад хурлын бусад | G3 |
| MEET-005 | Дунд | Бага | Баталгаажсан | `meetings.ts:1408` `new Date().toISOString().substring(0,10)` (UTC), `:1484-1485` `dueDate < today`. UB-д 00:00–08:00 хооронд "өнөөдөр" өмнөх өдөр гэж гарч, хэт | G3 |
| MEET-006 | Дунд | Дунд | Баталгаажсан | `meetings.ts:1053-1055` draft UPDATE `.where(id)` — `status='assigned'` guard байхгүй (SELECT-ээс хойш submit болсон бол текст өөрчлөгдөнө); `:1072-1083` re-edi | G3 |
| MEET-007 | Дунд | Дунд | Баталгаажсан | `meetings.ts:1270-1309` `evaluateTarget` `target.assigneeUserId === session.user.id` шалгахгүй; UI `TargetRow.tsx:54` `canEvaluateThis = canEvaluate && status…` | G3 |
| MEET-008 | Дунд | Дунд | Баталгаажсан | `meetings.ts:120-122` `canManageMeetings` зөвхөн `*`/`meeting:manage`; `evaluate`-only хэрэглэгчид `getMeetings` зөвхөн өөрийн target хурлыг, `getMeetingById :5 | G3 |
| NOTIF-001 | Дунд | Бага | Баталгаажсан | `notifications.ts` `getUnreadCount` бүх мөрийг `select id` хийж `rows.length` тоолно (`count()` биш); `db/schema/notifications.ts` индекс зарлаагүй (зөвхөн PK). | G1 |
| NOTIF-002 | Дунд | Дунд | Баталгаажсан | `tasks.ts:936` (`await notify` давталтад), `:1064` (`await notify`); шууд `db.insert(notifications)`: `badges-auto.ts:104`, `leave-auto.ts:157`. Чат: `chat.ts:7 | G1 |
| NOTIF-003 | Дунд | Бага | Баталгаажсан | `notify.ts:44-46` `catch {}`; `:23-30` `body` функц бүрд actor `select`; олон хүнд хүн бүрт тусдаа дуудлага → N insert + N actor query. Алдаа залгих нь "fire-an | G1 |
| OKR-001 | Дунд | Дунд | Баталгаажсан | `okr.ts:482-507` `setCycleStatus` UPDATE `WHERE id,org` — одоогийн төлөв/шилжилтийн хүснэгт шалгахгүй (closed→active, draft→closed боломжтой); `db/schema/okr.ts | G3 |
| OKR-002 | Дунд | Дунд | Баталгаажсан | `okr.ts:688-719` `setObjectiveStatus` `WHERE`-д status үгүй, zod enum-ээс бусад шилжилтийн дүрэм үгүй (achieved→cancelled гэх мэт). `:1018-1028` `deleteKeyResul | G3 |
| OKR-003 | Дунд | Бага | Баталгаажсан | `okr.ts:159` `loadTree` мөчлөгийн `periodStart/End`-ээр, харин `lib/okr/eval-refs.ts:115-121` үнэлгээний хугацаагаар `resolveAutoKrValues` дуудна → нэг auto KR  | G3 |
| OKR-004 | Дунд | Дунд | Баталгаажсан | `okr.ts:121-123` `level==="user"` бол `ownerUserId === userId`-ээс өөр нөхцөл үгүй (hasManage/okr:manage ч давж чадахгүй), `:124` шалтгаанаас өмнө return. Ажлаа | G3 |
| OKR-005 | Дунд | Бага | Баталгаажсан | `okr.ts:1131-1132` `progressVals` бүх түвшний (org/unit/user) зангилааг нэг жагсаалтад дундажилна; `lib/okr/progress.ts:56-61` эцэг O нь KR-гүй бол дэд O-ийн ду | G3 |
| OPS-002 | Дунд | Дунд | Баталгаажсан | `ls .github` → "No such file". `vitest.config.ts:8` `include: ["src/**/*.test.ts"]`; нийт 11 тест файл (`src/lib/{crossword,wordsearch,utils}`), бүгд цэвэр утга | J |
| OPS-003 | Дунд | Бага | Баталгаажсан | `grep console.* src` = 56; `pino/winston/sentry` 0 (`package.json`-д ч үгүй). `src/app/api/` дэд хавтас: audit-logs, auth, chat, crossword, files, hr, quiz, req | J |
| OPS-004 | Дунд | Дунд | Хэсэгчлэн | (a) "root-оор эхэлж su-exec": `docker-entrypoint.sh:18` `exec su-exec nextjs:nodejs "$@"` — апп процесс root биш, зориуд (chown-д), эрсдэл бага → **худал хэсэг* | J |
| OPS-005 | Дунд | Дунд | Баталгаажсан | `next.config.ts:3-12` `headers()` үгүй; `grep X-Frame\ | J |
| OPS-006 | Дунд | Бага | Хэсэгчлэн | Скрипт бий (`scripts/backup-db.sh:1-58`, retention 14 хоног). **"restore үгүй" нь буруу**: `DEPLOYMENT.md:120-136` restore заавар, `:153-156` "Restore-ыг ТУРШИХ | J |
| ORG-003 | Дунд | Дунд | Баталгаажсан | `org-units.ts:120-131` create-д `parentId` org шалгалттай, харин `unitTypeId` (create `:158`, update `:229`) шалгалтгүй; update `:230` `parentId` org шалгалтгүй | G1 |
| ORG-004 | Дунд | Дунд | Баталгаажсан | `assignments.ts:158-169` `setPrimaryAssignment`: эхлээд бүх `isPrimary=false`, дараа нь `assignmentId`-аар `true` — tx-гүй; `assignmentId` буруу/өөр хэрэглэгчий | G1 |
| ORG-005 | Дунд | Бага | Баталгаажсан | `organizations.ts:126-135` insert + unitTypes + roles + holidays + badges 5 дараалсан, tx-гүй → алдвал хагас seed-тэй org. `users.ts:229-260` `users` insert ба  | G1 |
| ORG-006 | Дунд | Дунд | Баталгаажсан | `positions.ts:286-300` зөвхөн `user_org_units` тоолно. FK: `employee-employment.ts:153` (`set null`), `meetings.ts:74` (`set null`), `users.ts:46` (`set null`), | G1 |
| ORG-007 | Дунд | Бага | Баталгаажсан | `units/types/page.tsx:23-29`: зөвхөн `requireSession`; `guard(getUnitTypes(orgId))` нь `getUnitTypes` `requirePermission`-гүй тул `guard` үр дүнгүй. `units/new` | G1 |
| PERF-001 | Дунд | Дунд | Баталгаажсан | `src/app/(app)/layout.tsx:32-80`: хуудас бүрт session, users, `getProfileStatus`, `getMyPermissions`, branding, overdue, `checkDueSoonNotifications`, `checkAuto | J |
| PERF-002 | Дунд | Бага | Хэсэгчлэн | `grep .limit( src/server/actions` = 440 боловч 423 нь `.limit(1)` (ганц мөр авах) — pagination-д хамаагүй. Жинхэнэ хязгаар ~17 (`audit.ts:88-89`, `quiz-question | J |
| PLAT-002 | Дунд | Дунд | Баталгаажсан | `users.ts:222-223,408-411`, `organizations.ts:112-113,193-196`: `size>0` л шалгана, төрөл/хэмжээ/өргөтгөл шалгалт 0 (`local.ts:19-21` ч шалгадаггүй; Next `bodyS | G1 |
| PLAT-003 | Дунд | Бага | Баталгаажсан | `tasks.ts:1` `"use server"`, `:45` `export async function collectDescendantUnitIds(orgId, rootIds)` — auth 0, client-callable. Буцаах нь зөвхөн нэгжийн UUID-ууд | G1 |
| PLAT-004 | Дунд | Дунд | Баталгаажсан | `(app)/layout.tsx:55-67` нэг `Promise.all`-д 11 дуудлага (дотроо олон query) render бүрд. `checkDueSoonNotifications(userId, orgId)` `tasks.ts:907` (userId/orgI | G1 |
| PLAT-005 | Дунд | Бага | Баталгаажсан | `next.config.ts` `headers()` байхгүй (`X-Frame`/CSP/HSTS grep 0). `docker-compose.yml:38-39` `3000:3000` HTTP, `DEPLOYMENT.md:7` `http://192.168.1.100:3000`; `p | G1 |
| PLAT-006 | Дунд | Дунд | Баталгаажсан | `src` даяар `@custom-variant`/`@variant` 0; `globals.css` Tailwind `^4.3.0` default `dark:` нь `prefers-color-scheme` media; `layout.tsx:22-24` next-themes `att | G1 |
| PLAT-007 | Дунд | Бага | Баталгаажсан | Хоёр хувилбар: `utils.ts:9,20` (null→"—", HH:MM) ба `utils/format.ts:7,46` (null→"", HH:mm:ss); `lib/utils`-аас formatDate импорт 4, `utils/format`-аас 65. Цаги | G1 |
| QUIZ-004 | Дунд | Дунд | Баталгаажсан | `quiz-live.ts:596-618` org шалгана, participant/audience шалгахгүй; `live-quiz-queries.ts:167-198,255-290` active асуулт + `explanation` (query `:167-198` `getQ | G4 |
| QUIZ-007 | Дунд | Бага | Баталгаажсан | `compliance-guard.ts:69-71` `catch { return null }` — log-гүй; `(guarded)/layout.tsx:40-54` orgId алдааг `catch { orgId = "" }` мөн чимээгүй. Q-26 "fail-open хэ | G4 |
| QUIZ-008 | Дунд | Дунд | Баталгаажсан | `quiz.ts:218-270` `resolveTargetUserIds` → `quizTargets` snapshot (create-д нэг удаа); `compliance-guard.ts:55-58` gate зөвхөн `quizTargets` JOIN-оор шалгана →  | G4 |
| QUIZ-009 | Дунд | Дунд | Баталгаажсан | `quiz.ts:495-522` асуулт байгаа эсэхийг зөвхөн publish үед шалгана; `quiz-take.ts:380-397` дараа нь асуулт идэвхгүй болбол `limit(comp.questionCount)` чимээгүй  | G4 |
| QUIZ-010 | Дунд | Бага | Тодорхойгүй | `quiz/bank/page.tsx:9-12` `redirect("/forbidden")` нь page-д, `bank/loading.tsx` байна. Кодоор алдаа харагдахгүй (try/catch үгүй; бусад ~20 page ижил redirect-и | G4 |
| QUIZ-011 | Дунд | Дунд | Баталгаажсан | `CertificateButton.tsx:45-65` `data.orgName/userName/quizTitle`-ийг `wrapper.innerHTML` template-д escape-гүй оруулна; `<img onerror>` нь off-screen DOM-д ч ажи | G4 |
| QUIZ-013 | Дунд | Бага | Баталгаажсан | `quiz-questions.ts:654-677` ашиглагдсан эсэх шалгахгүй. Гэхдээ `quiz_attempt_questions.question_id` ба live_answers нь `onDelete: "restrict"` (schema/quiz.ts:23 | G4 |
| R360-002 | Дунд | Дунд | Баталгаажсан | `evaluations/360/review/[assignmentId]/_components/ReviewFormClient.tsx:88` "Таны санал нэр нууцаар цуглуулагдана" бүх relationship-д; харин `review-report.ts:~ | G3 |
| R360-003 | Дунд | Дунд | Баталгаажсан | `review-cycles.ts:78` `.min(2)`, `db/schema/review360.ts:42-44` `REVIEW_PEER_MIN=2` (Q-15 → 3); `review-report.ts:~147-148` `textGateMet = manager+peer+report > | G3 |
| R360-004 | Дунд | Дунд | Баталгаажсан | `review-cycles.ts:754-758` зөвхөн subject ≥1 шалгана (manager/peer шаардлагагүй); `:809-824` хаахад `reviewAssignments` pending хөндөхгүй, `expired` төлөв шилжү | G3 |
| R360-005 | Дунд | Бага | Баталгаажсан | `review-cycles.ts:761-764,819-822` UPDATE `WHERE id,org` — status guard үгүй (SELECT `:743-749`-аас хойш өөр хүн хаасан бол давхар audit/notify). `review-take.t | G3 |
| R360-006 | Дунд | Дунд | Баталгаажсан | `review-take.ts:210-230` илгээх үед ОДООГИЙН идэвхтэй бүх ур чадварт оноо шаардана; `review-competencies.ts` дотор мөчлөгийн төлөв шалгах/хөлдөөх логик үгүй (gr | G3 |
| R360-007 | Дунд | Дунд | Баталгаажсан | `ReviewCycleDetailClient.tsx:253` цорын ганц `/evaluations/360/result/${subjectId}` холбоос (менежерийн хуудас); `MyReviewsClient.tsx`-д result холбоос үгүй, `s | G3 |
| REQ-001 | Дунд | Бага | Баталгаажсан | `service-requests.ts:422-444,498-520` SELECT-ээр төлөв шалгаад тусдаа `UPDATE ... WHERE id` (status guard, транзакц/FOR UPDATE байхгүй); давхар дарах эсвэл comp | G5 |
| REQ-002 | Дунд | Бага | Баталгаажсан | `api/requests/attachments/[attachmentId]/route.ts:48-50` зөвхөн requester/assignee-д олгоно, харин `app/uploads/[...path]/route.ts:95-121` нь `service-requests/ | G5 |
| REQ-003 | Дунд | Дунд | Баталгаажсан | `service-requests.ts:368-381` `getRequestById` нь `requests/[id]/page.tsx:18` дээр render-ээр дуудагдаж, хариуцагч нээхэд `new`→`in_progress`, `readAt` бичнэ (Q | G5 |
| REQ-004 | Дунд | Дунд | Баталгаажсан | `service-requests.ts:127-129,362-366` харах эрх нь зөвхөн requester/assignee; `request:manage` эрх `scripts/seed.ts`/src-д байхгүй (grep: зөвхөн `scripts/fix-ch | G5 |
| REQ-005 | Дунд | Бага | Баталгаажсан | `service-requests.ts:154-167` `fileUrl` нь `expectedPrefix`-ээр шүүгддэг (хэсэгчилсэн хамгаалалт) ч `fileName/fileType/fileSize` клиентийн; `service-request-fil | G5 |
| REQ-006 | Дунд | Бага | Баталгаажсан | `service-requests.ts:614-621,667-687,742-764` `createdAt::date`/`completedAt::date`/`TO_CHAR(...,'YYYY-MM')` DB session TZ-оор (УБ 00:00–08:00-ийн бичлэг өмнөх  | G5 |
| SCHED-002 | Дунд | Дунд | Баталгаажсан | `monthly-schedule.ts:142-185` `fetchRotatingEmployees` нь `users.isActive`, `profileStatus='active'` ба ОДООГИЙН primary нэгжээр шүүнэ (`:176-182`); `getOrCreat | G2 |
| SCHED-003 | Дунд | Дунд | Тодорхойгүй | `MonthlyScheduleClient.tsx:242-310` stylesheet-ийг хасаж `getComputedStyle` утгыг inline болгодог workaround аль хэдийн бий, гэхдээ тайлбар ("browser already re | G2 |
| SCHED-004 | Дунд | Дунд | Баталгаажсан | `db/schema/shift-types.ts:72-84` `monthly_schedules`-д `status` багана байхгүй; `monthly-schedule.ts`-д `notify` import/дуудлага үгүй. Audit зөвхөн `bulkSetEntr | G2 |
| SCHED-005 | Дунд | Дунд | Баталгаажсан | `ScheduleReportClient.tsx:119` `Өдрийн цаг = totalHours - nightHours` clamp-гүй; `totalHours` нь `workHours` (завсарлага хассан), `nightHours` нь `calcNightHour | G2 |
| SCHED-006 | Дунд | Дунд | Баталгаажсан | `monthly-schedule.ts:96-139` (`findOrCreateSchedule`), `:309-323` — уншилтын action `getOrCreateScheduleMatrix` DB-д INSERT хийнэ; `year/month`-д Zod байхгүй (п | G2 |
| SCHED-007 | Дунд | Дунд | Баталгаажсан | `monthly-schedule.ts:566-651` `shiftTypeId` org-д харьяалагдах эсэх шалгагдахгүй (employee, date, leave л шалгана), `:649` `onConflictDoNothing()` → давхцсан нү | G2 |
| SCHED-008 | Дунд | Дунд | Баталгаажсан | `schedule-report.ts:128-130,195-196` `shiftTypes` хүснэгтийг live join хийж `workHours/startTime/endTime` авна; `schedule_entries` (`shift-types.ts:90-100`) цаг | G2 |
| SCHED-009 | Дунд | Дунд | Баталгаажсан | `work-schedule/positions/page.tsx:7-10` зөвхөн `listPositionShiftAssignments` `guard`-тай, `listActiveShiftTypes()` (`work-schedule.ts:77-78` `requireAnyPermiss | G2 |
| SURV-001 | Дунд | Дунд | Баталгаажсан | `SurveyRespondClient.tsx:101-105` "Хэн юу хариулсныг харуулахгүй" гэсэн ч user_id хадгалагддаг тухай мэдэгдэл байхгүй; админы форм `SurveyForm.tsx:176-178` "Хар | G4 |
| SURV-002 | Дунд | Дунд | Баталгаажсан | `survey-report.ts:58-221` доод босго (≥5) шалгах код үгүй (grep MIN/<5 хоосон); `:181-186` текст хариулт нь анонимд ч нэг бүрчлэн (нэргүй ч) бүрэн жагсагдана →  | G4 |
| SURV-003 | Дунд | Бага | Баталгаажсан | `survey-take.ts:67-71,181-183,299-301` `windowState` closes_at-аар хариулт хаана (функциональ эрсдэл үгүй), харин `survey.ts:523-528` зөвхөн гараар closed болго | G4 |
| SURV-004 | Дунд | Бага | Баталгаажсан | `survey.ts:447,461-464` publish: select→статус шалгах→`UPDATE WHERE id,org` (status нөхцөлгүй); `:523-528` closeSurvey `draft`-ыг ч хаана (зөвхөн `closed` шалга | G4 |
| TASK-001 | Дунд | Дунд | Баталгаажсан | `tasks.ts:653,697,754,809,870` UPDATE `.where(eq(tasks.id, taskId))` — status guard үгүй, SELECT-ээс хойш төлөв өөрчлөгдсөн бол (submit vs cancel/return зэрэг)  | G3 |
| TASK-002 | Дунд | Дунд | Баталгаажсан | `tasks.ts:992-1013` `requireSession()` л дуудаад `taskExtensionRequests`-ийг зөвхөн `taskId`-аар татна: org/авагч/өгөгч шалгалт үгүй → "use server" export тул а | G3 |
| TASK-003 | Дунд | Дунд | Баталгаажсан | `tasks.ts:1` `"use server"` + `:45-71` `export async function collectDescendantUnitIds(orgId, rootIds)` — session/эрх шалгалтгүй, `orgId`-г клиентээс авна → хэн | G3 |
| TASK-004 | Дунд | Дунд | Баталгаажсан | `tasks.ts:552` `validAssignees.filter((u) => u.unitId && !scopeSet.has(u.unitId))` — `unitId` null (primary нэгжгүй) бол `u.unitId &&` нөхцөлд false болж scope  | G3 |
| TASK-005 | Дунд | Дунд | Баталгаажсан | `tasks.ts:414-420` `isParty` биш үед `perms.includes("tasks:assign")` бол шууд харна — unit-scope (`resolveAssignerScope :78-98`) тооцохгүй, байгууллагын БҮХ да | G3 |
| TASK-006 | Дунд | Бага | Баталгаажсан | `tasks.ts:1038-1052` pending SELECT ба INSERT тусдаа; schema-д pending-ийн partial unique index үгүй (grep) → зэрэг хоёр хүсэлт нэвтэрнэ. `:1093-1130` approve t | G3 |
| TASK-007 | Дунд | Бага | Баталгаажсан | `tasks.ts:907-950` SELECT → `await notify` (`:936`) → дараа нь `dueWarningSent=true` (`:945`): зэрэг хоёр хуудас/таб ачаалахад хоёулаа SELECT-д ордог тул давхар | G3 |
| TASK-008 | Дунд | Дунд | Баталгаажсан | `tasks.ts:638-669` `startTask` — grep-ээр UI/бусад файлаас дуудалт олдсонгүй (in_progress хүрэх боломжгүй); `:865` цуцлахад зөвхөн `new/in_progress` (returned ц | G3 |
| TASK-009 | Дунд | Дунд | Баталгаажсан | `validators/tasks.ts:15-17,58-61` `d <= new Date()` яг цагаар; `tasks.ts:559` `new Date(dueDate)` — date-only утга UTC 00:00 (=UB 08:00) болж, "өнөөдөр" хугацаа | G3 |
| VAL-001 | Дунд | Бага | Баталгаажсан | `org-values.ts:1-12` `writeAuditLog` import байхгүй; `createOrgValue :134`, `updateOrgValue :183`, `toggleOrgValueActive :230`, `reorderOrgValues :259` аль нь ч | G5 |
| WS-002 | Дунд | Бага | Баталгаажсан | `wordsearch-report.ts:90` `requirePermission` AuthError throw → `:174-175` дахин throw; `report/page.tsx:11-12` `guard()`-гүй, зөвхөн `!result.ok` үед redirect  | G4 |
| WS-003 | Дунд | Бага | Баталгаажсан | `src/db/schema/wordsearch.ts` дотор үг цуглуулах/submission хүснэгт байхгүй (words, puzzles, placements, targets, participants, attempts, found_words л байна);  | G4 |
| SEC-001 | Ноцтой | Ноцтой (KEEP) | Тодорхойгүй | `src/server/actions/unit-types.ts:19-25` `getUnitTypes(organizationId)` — "use server" файлд экспортлогдсон, session/эрх шалгалт 0, дуудагчийн org id-д итгэнэ ( | X |
| SEC-002 | Дунд | Дунд | Баталгаажсан | `src/app` дотор `error.tsx` / `global-error.tsx` / `not-found.tsx` ХЭЗЭЭ Ч байхгүй (`find` 0) → Next default англи "This page couldn't load". `lib/rbac/index.ts | X |
| SEC-003 | Дунд | Бага | Баталгаажсан | `units/types/new/page.tsx:11-18` ба `users/new/page.tsx:6-8` зөвхөн `requireSession()` — эрх шалгахгүй, форм рендерлэнэ. `units/types/page.tsx:29` `guard(getUni | X |
| SEC-004 | Ноцтой | Ноцтой | Баталгаажсан | `src/lib/auth/server.ts:31-34` hook `eq(users.email, email)` — өгөгдсөн email-ийг яг тэр хэвээр харьцуулна. Better-Auth `node_modules/better-auth/dist/db/intern | X |
| UI-001 | Дунд | Бага | Баталгаажсан | `src/components/layout/sidebar.tsx:351` `text-[10px] ... uppercase tracking-widest text-muted-foreground/50`. Token `globals.css:67` `--muted-foreground: 220 10 | X |
| UI-002 | Дунд | Дунд | Баталгаажсан | `sidebar.tsx:267` идэвхтэй нав `bg-primary/10 text-primary`; `(app)/layout.tsx:137-139` org-ийн brand өнгийг `--primary` болгож, `--primary-foreground`-г `get-o | X |
| UI-003 | Дунд | Бага | Баталгаажсан | `src/components/layout/notification-bell.tsx:85` `aria-label="Мэдэгдэл"` нь харагдах уншаагүйн тоо (`:88-91` `{count}` badge)-г accessible name-аас хасна. WCAG  | X |
| UI-004 | Дунд | Бага | Баталгаажсан | `src` дотор 63 `<select>` ба 63 `type="date"` input. Жишээ `audit-logs/_components/AuditLogsClient.tsx:238-290`: 3 `<select>` (actor/action/result) ба 2 `<input | X |
| UI-005 | Дунд | Дунд | Баталгаажсан | `grep custom-variant\ | X |
