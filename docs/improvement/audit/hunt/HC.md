# HC хайлт — quiz, crossword, wordsearch, surveys, badges

(Хайлт: эх код шууд уншсан. Тулгалт хийгдээгүй олдвор "Тулгалт: (хүлээгдэж байна)" гэж тэмдэглэгдсэн — төгсгөлд INDEX-тэй тулгана.)

## Модуль: quiz

#### H-HC-01 — Дадлагын action-ууд (submitPracticeAnswer/finishPracticeAttempt) стандарт/заавал тестийн attempt дээр ажиллаж зөв хариулт ил гаргана
- Ач холбогдол: Ноцтой · Ангилал: А
- Байршил: `src/server/actions/quiz-practice.ts:261-349`, `:354-396`
- `submitPracticeAnswer` нь attempt-ийн эзэн + in_progress эсэхийг л шалгаж, холбогдох quiz-ийн `mode === "practice"` эсэхийг ХЭЗЭЭ Ч шалгадаггүй. Standard/compliance тестийн in_progress attempt-ийн `attemptQuestionId`-аар дуудахад `correctAnswerId` + `explanation` шууд буцаана (мөр 342-345); дараа нь `submitAnswer` (quiz-take.ts:495) хариултыг чөлөөтэй дарж бичдэг тул 100% оноо авч, заавал тестийн хаалтыг давна. `finishPracticeAttempt` мөн mode-гүйгээр attempt-ийг `submitted` болгоно (хугацаа/finalize тойрно).
- Санал болгох засвар: Хоёр action-д attempt→quiz join хийж `quizzes.mode === "practice"` шаардах, submitPracticeAnswer-ийн UPDATE-д `selected_answer_id IS NULL` нөхцөл нэмэх.
- Тулгалт: ШИНЭ

#### H-HC-02 — Практис: эхний хариултын түгжээ race-ээр тойрогдоно (check-then-update)
- Ач холбогдол: Бага · Ангилал: Б
- Байршил: `src/server/actions/quiz-practice.ts:309-340`
- `selectedAnswerId` null эсэхийг уншаад нөхцөлгүй UPDATE хийдэг; зэрэг хэд хэдэн дуудалт бүгд null харж, сүүлийнх нь хожно ("эхний хариулт эцсийнх" дүрэм зөрнө).
- Санал болгох засвар: `UPDATE ... WHERE id=? AND selected_answer_id IS NULL RETURNING` ашиглах.
- Тулгалт: ШИНЭ

#### H-HC-03 — getLiveReview нь уралдаан дуусаагүй байхад бүх асуулт + зөв хариултыг буцаана
- Ач холбогдол: Ноцтой · Ангилал: А
- Байршил: `src/server/actions/quiz-live.ts:666-741`
- Session-ийн статус (`finished`) шалгахгүй; оролцогч болсон хэн ч lobby/active үед дуудаад ирээдүйн БҮХ асуултын текст + `correctAnswerText`-ийг авна (мөр 689-717, 729).
- Санал болгох засвар: `liveSessions.status === "finished"` үед л өгөгдөл буцаах.
- Тулгалт: Давхардал: QUIZ-003

#### H-HC-04 — Live асуултын `explanation` (тайлбар) хариулах үед клиентэд илгээгдэнэ
- Ач холбогдол: Дунд · Ангилал: А
- Байршил: `src/lib/live-quiz-queries.ts:167-197` (getQuestionForClient), `src/lib/live-quiz-tick.ts:203-220,230-247`, `live-quiz-queries.ts:286-291`
- `question_started` SSE болон session_state payload-д `explanation` ("Учир нь: …") асуулт идэвхтэй үед орно; UI зөвхөн result дээр харуулсан ч Network tab-аас унших боломжтой, тайлбар нь ихэвчлэн зөв хариултыг тайлбарладаг.
- Санал болгох засвар: active phase-д `explanation`-г null болгож, question_result үед л илгээх.
- Тулгалт: Давхардал: QUIZ-004

#### H-HC-05 — quiz_targets snapshot: "all" аудитори ба шинэ ажилтан заавал тестэд хамрагдахгүй (Q-32 зөрчил)
- Ач холбогдол: Дунд · Ангилал: А
- Байршил: `src/server/actions/quiz-take.ts:203-212,309-314`, `quiz-practice.ts:48-56,146-151`, `src/lib/compliance-guard.ts:52-66`, `quiz.ts:218` (snapshot үүсгэх)
- Q-32: заавал тестийн аудитори динамик байх ёстой. Гэтэл targets нь ноорог үүсгэх/засах мөчид л snapshot хийгдэж, `startAttempt`, `getMyQuizzes`, `getMyComplianceQuizzes`, `checkComplianceGate` бүгд `quiz_targets`-ээс уншдаг (`audience.ts` динамик логик зөвхөн live/мэдэгдэлд). Ноорог → publish хооронд ажилд орсон хүн ба publish-ийн дараах шинэ ажилтан заавал тестэд огт хамрагдахгүй (gate хаахгүй, өгөх ч боломжгүй).
- Санал болгох засвар: `audienceType==="all"` үед динамик `isQuizAudienceMember`-ыг startAttempt, getMy*, gate-д ашиглах.
- Тулгалт: Давхардал: QUIZ-008 (Q-32)

#### H-HC-06 — Асуулт засахад хариултыг delete+insert хийж шинэ UUID өгдөг: явагдаж буй/өмнөх attempt эвдэрнэ
- Ач холбогдол: Дунд · Ангилал: Б
- Байршил: `src/server/actions/quiz-questions.ts:581-593`, schema `src/db/schema/quiz.ts:236` (selected_answer_id-д FK байхгүй)
- Асуулт засах бүрт `quiz_answers` устгагдаж шинэ id-тай дахин үүснэ. Явагдаж буй attempt-ийн `selected_answer_id` хуучин id-д заасан хэвээр → finalize-д буруу гэж тооцогдоно; өмнөх attempt-ийн үр дүнгийн харагдац таарахгүй. Q-14 "snapshot" дүрэмд харшилна.
- Санал болгох засвар: Хариултыг id-аар нь update/upsert хийх (эсвэл in_progress attempt-тэй асуултыг засахыг хориглох).
- Тулгалт: Давхардал: QUIZ-005

#### H-HC-07 — Асуултын imageUrl-ээр дамжуулан дурын файл устгах (path traversal + cross-org)
- Ач холбогдол: Ноцтой · Ангилал: А
- Байршил: `src/server/actions/quiz-questions.ts:27-35,595-599,678-682,813`; `src/lib/validators/quiz.ts:24,33`; `src/lib/storage/local.ts` deleteFile
- `imageUrl` нь зөвхөн `z.string().max(500)`; `deleteStorageFile` нь `/uploads/` угтвараар л шалгаад `path.join(baseDir, key)`-д өгнө (`..` шүүхгүй, өөрийн org-ийн зам эсэхийг шалгахгүй). quiz:manage хэрэглэгч imageUrl=`/uploads/../../.env` эсвэл өөр org-ийн `/uploads/quiz/<бусад-org>/x.png` гэж хадгалаад дараа нь асуултыг засах/устгахад сервер тэр файлыг unlink хийнэ.
- Санал болгох засвар: imageUrl-ийг `/uploads/quiz/${orgId}/<uuid>.<ext>` regex-ээр баталгаажуулж, deleteFile дотор resolve хийсэн зам baseDir доторх эсэхийг шалгах.
- Тулгалт: Давхардал: QUIZ-006

#### H-HC-08 — Excel импорт: xlsx@0.18.5 (мэдэгдэж буй CVE) + хуудасны хэмжээ/zip bomb хязгааргүй
- Ач холбогдол: Дунд · Ангилал: А
- Байршил: `src/server/actions/quiz-import.ts:44-49`, `package.json` (xlsx ^0.18.5)
- SheetJS 0.18.5 нь prototype pollution (CVE-2023-30533) ба ReDoS (CVE-2024-22363)-д өртөмтгий; 10MB zip задрахад хэдэн зуун MB болох, `!ref` маш том хуудсыг `sheet_to_json` бүтнээр нь массив болгох (мөрийн cap нь parse-ийн ДАРАА, :92/:127) тул quiz:manage хэрэглэгч серверийн санах ойг дуустал ачаалж чадна.
- Санал болгох засвар: `sheetRows: IMPORT_MAX_ROWS+2` option өгч, `!ref` хэмжээг урьдчилан шалгах, xlsx-ийг шинэчлэх эсвэл exceljs руу шилжих.
- Тулгалт: Давхардал: DEP-004 (CVE хэсэг); `sheet_to_json` хуудасны хэмжээ/zip-bomb DoS хэсэг ШИНЭ (мөн crossword-import.ts:44, wordsearch-import.ts:~45)

#### H-HC-09 — submitAnswer/finalize: UPDATE-д төлвийн нөхцөл байхгүй (race)
- Ач холбогдол: Бага · Ангилал: Б
- Байршил: `src/server/actions/quiz-take.ts:495-498`, `:179-188`, `:555-557`
- Статус/хугацааг уншаад дараа нь `quiz_attempt_questions`-ийг status guard-гүй UPDATE хийдэг; finalize болон submitAnswer зэрэгцвэл оноо тооцсоны дараа selected_answer_id өөрчлөгдөж хадгалсан score-той зөрнө. `finalizeAttempt`-ийн attempts UPDATE-д `status='in_progress'` нөхцөл байхгүй тул давхар submit `submitted_at`-ийг дахин дарна. `selectedAnswerId` нь тухайн асуултынх эсэх шалгагдахгүй.
- Санал болгох засвар: UPDATE ... WHERE attempt.status='in_progress' ба answerId-г асуултад хамаарах эсэхээр баталгаажуулах.
- Тулгалт: Давхардал: QUIZ-013 (finalize status guard); `submitAnswer` нөхцөлгүй UPDATE + answerId баталгаажуулалтгүй нь ШИНЭ

#### H-HC-10 — Live tick: сервер дахин эхлэхэд явагдаж буй уралдаан/scheduled auto-start гацна; doStartSession давхар emit
- Ач холбогдол: Дунд · Ангилал: Б
- Байршил: `src/lib/live-quiz-tick.ts:28-43,226-248`; `src/server/actions/quiz-live.ts:169,357`
- `ensureLiveQuizTickRunning()` зөвхөн createLiveSession/startLiveSession дотор дуудагдана (grep: өөр дуудлага байхгүй); процесс restart/deploy-ийн дараа DB дэх active/question_result session болон scheduled lobby-г тэжээх tick шинэ session үүсгэх хүртэл эхлэхгүй. `doStartSession` UPDATE нь `status='lobby'` guard-тай ч өөрчлөгдсөн мөрийг шалгалгүй `question_started` emit хийдэг (гараар эхлүүлэх + scheduled tick зэрэгцвэл давхар emit).
- Санал болгох засвар: Server boot / SSE stream / getLiveSessionState дээр tick-ийг lazy эхлүүлэх, UPDATE...RETURNING үр дүнгээр emit хийх.
- Тулгалт: Давхардал: QUIZ-012

#### H-HC-11 — Live session: асуултын sortOrder/давхардлыг клиентээс авдаг, идэвхтэй session шалгалт атомик биш
- Ач холбогдол: Бага · Ангилал: Б
- Байршил: `src/server/actions/quiz-live.ts:89-98,129-139`; `src/lib/validators/quiz.ts:109-113`
- Manual горимд `questions[].sortOrder` клиентээс орж, давхардсан questionId/sortOrder шалгагдахгүй (tick `ORDER BY sort_order OFFSET idx` тогтворгүй дараалал → асуулт алгасах/давтагдах). "Идэвхтэй session байхгүй" шалгалт insert-тэй нэг tx/lock-гүй тул зэрэг дуудахад нэг quiz-д хоёр идэвхтэй session үүснэ.
- Санал болгох засвар: sortOrder-ийг сервер index-ээр дахин олгож, questionId давхардлыг татгалзах; quizId-аар advisory lock.
- Тулгалт: Давхардал: QUIZ-012 (давхар session); sortOrder/давхардлыг клиентээс авах нь ШИНЭ

#### H-HC-12 — Тайлангийн unit scope зөвхөн primary гишүүнчлэлээр (Q-31 зөрчил)
- Ач холбогдол: Бага · Ангилал: В
- Байршил: `src/server/actions/quiz-report.ts:55-69`
- Q-31: харах эрх = үндсэн + хавсран бүх гишүүнчлэл. Код `isPrimary=true`-ээр хязгаарлаж байна.
- Санал болгох засвар: `isPrimary` нөхцөлийг хасах.
- Тулгалт: ШИНЭ (ижил анги: KPI-006, EVAL-008; quiz-report бүртгэгдээгүй)

#### H-HC-13 — Live уралдаанд хуудас нээхэд (GET render) автоматаар join хийгддэг
- Ач холбогдол: Бага · Ангилал: Б
- Байршил: `src/app/(app)/(guarded)/quiz/live/[sessionId]/page.tsx:39-44`
- RSC render дотор `joinLiveSession` дуудагдаж participant мөр үүсгэж, SSE broadcast хийдэг (crossword/wordsearch нь Link prefetch/hover-оос болгоомжилж зөвхөн click action-аар хийдэг, тэмдэглэл `crossword-play.ts:251-253`). Линк нээсэн/prefetch хийсэн хүн участник болж, participantLimit-ийн слот эзэлж, active session-д дундаас нэгдэнэ.
- Санал болгох засвар: Lobby хуудсанд тодорхой "Нэгдэх" товч (action) ашиглах.
- Тулгалт: ШИНЭ

## Модуль: crossword

#### H-HC-14 — Crossword: хаасны/ноорог руу буцаасны дараа ч үлдсэн in_progress оролдлого submit/autosave хийж болно
- Ач холбогдол: Дунд · Ангилал: А
- Байршил: `src/server/actions/crossword-play.ts:526-619` (submit), `:627-660` (autosave); `src/server/actions/crossword.ts:608-624,796-807`
- `submitCrosswordAnswers`/`autosaveCrosswordAnswers` нь crossword-ийн `status` (closed/draft) эсвэл phase-ийг ХЭЗЭЭ Ч шалгадаггүй, зөвхөн attempt.status. closeCrossword хоосон draft-тай in_progress attempt-ийг орхидог (CW-002) тул тэдгээр нь хаагдсан тэмцээний дараа ч илгээж, оноо авч, leaderboard-д орно; unpublish (CW-003) хийсэн ноорог тор дээр ч адил.
- Санал болгох засвар: submit/autosave-д `crosswords.status='published'` шалгах (эсвэл close-д БҮХ in_progress-ийг 0 оноогоор auto_finish хийх, Q-17).
- Тулгалт: Давхардал: CW-002, CW-003 (submit/autosave-д status шалгахгүй байх нь ШИНЭ нэмэлт)

## Модуль: wordsearch

(Нарийвчлан уншсан: wordsearch-play.ts findWord/submit/start, close/unpublish/remove, stream route, grading/scoring. Q-17 нэгдсэн дүрэм нийцсэн, FOR UPDATE claim зөв, org шүүлт бүрэн, SSE org+participant шалгалттай. Шинэ ноцтой олдвор алга; findWord rate limit/бүтэн grid илгээх нь WS-006, SSE хасагдсан оролцогч WS-005-д бүртгэлтэй.)

## Модуль: surveys

#### H-HC-15 — Нэргүй судалгаа: хариултын эрэмбээр асуултуудын хооронд хариулагчийг холбож болно (ORDER BY-гүй)
- Ач холбогдол: Дунд · Ангилал: Г
- Байршил: `src/server/actions/survey-report.ts:120-131,179-186`; `src/server/actions/survey-take.ts:400-411`
- `survey_answers` нь response бүрийн мөрүүдийг дараалан insert хийж, тайлан ORDER BY-гүй уншдаг тул heap/insert дараалал хадгалагдаж, text асуулт бүрийн N-р хариулт ихэвчлэн ижил хариулагчийнх болно. Админ нэргүй судалгаанд хариулагчийн бүх текст хариултыг хооронд нь холбож (нэг хүний олон хариулт) харна; цөөн хариулагчтай үед ялгах нь амархан (босго байхгүй — SURV-002).
- Санал болгох засвар: Нэргүй текст хариултыг санамсаргүй холих (shuffle) эсвэл эрэмбэлэх (алфавит) хийж, response-ийн индексийг нууцлах.
- Тулгалт: ШИНЭ (босго хэсэг: SURV-002)

#### H-HC-16 — Судалгааны оролт: асуулт/сонголт/target массивын дээд хязгаар байхгүй
- Ач холбогдол: Бага · Ангилал: В
- Байршил: `src/lib/validators/survey.ts:56-75` (questions, options, targets `.max` үгүй); `src/lib/validators/quiz.ts:36,67,80` (quiz targetIds, compositions); `quiz.ts:30-33` (question.text, answer.text хязгааргүй)
- Zod-д `.max()` байхгүй массив/текст нь том payload-оор нэг tx дотор мянга мянган insert (survey асуулт×сонголт), `inArray` 65535 параметрийн хязгаарт давагдах (quizFormSchema.targetIds), хязгааргүй урт `text` багана хадгалахад хүргэнэ (wordsearch-д `targetIds.max(2000)` байгаа — тууштай бус).
- Санал болгох засвар: questions≤200, options≤50, targets≤2000, text max-ийг нэмэх.
- Тулгалт: ШИНЭ

## Модуль: badges

#### H-HC-17 — `checkBadgesDaily(_userId, orgId)` нь "use server" файлаас export хийгдсэн, auth-гүй, клиентийн orgId-аар ажиллана
- Ач холбогдол: Дунд · Ангилал: В
- Байршил: `src/server/actions/badges-auto.ts:1,20-41`
- Файл "use server" тул client-callable; функц `requireSession` дууддаггүй, `orgId`-г параметрээс авч ямар ч байгууллагын бүх ажилтны цолыг тооцож, notification + feed пост бичнэ. `orgDailyCache.set(...)` тооцооноос ӨМНӨ тавигддаг тул алдаа гарвал тэр өдөр дахин оролдохгүй (BADGE-003), мөн хууль ёсны layout дуудалтыг өөр хүн "түрүүлж" ажиллуулж болно.
- Санал болгох засвар: Файлыг "use server"-гүй server-only helper болгох (эсвэл session-аас orgId авах).
- Тулгалт: Давхардал: PLAT-004 / BADGE-003 (SEC-001 анги); client-callable + auth-гүй + орчны orgId параметр нь ШИНЭ нэмэлт

#### H-HC-18 — `awardManualBadge`/`updateBadgeTier`: идэвхгүй цолонд олгох, tier босго өсөхгүй байх шалгалтгүй
- Ач холбогдол: Бага · Ангилал: А
- Байршил: `src/server/actions/badges.ts:179-216,344-362`
- `awardManualBadge` нь `badgeDefinitions.isActive` шалгадаггүй (идэвхгүй цолыг олгож болно, дараа нь announce нь `badgeActive` шүүлтээр чимээгүй алгасна); `updateBadgeTier` нь tier-үүдийн босго монотон өсөх эсэхийг шалгадаггүй (tier2 < tier1 болгож болно, compute.resolveTier нь level-ээр давтдаг тул буруу tier олгоно). BADGE-001 (босго 0) -той ижил анги.
- Санал болгох засвар: isActive шалгах, tier бүрийн босго өмнөхөөсөө их байхыг тулгах.
- Тулгалт: Давхардал: BADGE-001 (босго зөрчил хэсэг); isActive шалгалтгүй нь ШИНЭ

#### H-HC-19 — Цол: `kudos_received` устгагдсан постыг тоолно (Q-18 зөрчил)
- Ач холбогдол: Дунд · Ангилал: А
- Байршил: `src/lib/badges/metrics.ts:109-119`
- `kudos_received` нь `kudosRecipients`-аас шууд COUNT хийж `feedPosts.deletedAt`-ийг шалгадаггүй (`kudos_given` шалгадаг, :121-138); Q-18 хоёуланд устгасныг тоолохгүй гэсэн.
- Санал болгох засвар: kudosRecipients-ийг feedPosts-тэй join хийж `deleted_at IS NULL` нөхцөл нэмэх.
- Тулгалт: Давхардал: BADGE-002

#### H-HC-20 — Практис/дэлгэц дээрх хуурамч `passed` нь цол/гэрчилгээнд нөлөөлнө (H-HC-01-ийн үр дагавар)
- Ач холбогдол: Дунд · Ангилал: А
- Байршил: `src/lib/badges/metrics.ts:79-97` (quiz_passed_count: mode standard/compliance), `src/app/api/quiz/[attemptId]/certificate/route.ts:50`
- H-HC-01-ээр 100% оноо авсан attempt `passed=true` болж `quiz_passed_count` метрик, гэрчилгээ, compliance gate-ийг хуурамчаар хангана; засвар нь H-HC-01.
- Тулгалт: ШИНЭ (H-HC-01-ийн дам нөлөө)

---

## Нийт (ШИНЭ олдвор, ач холбогдлоор)

- Ноцтой: 1 (H-HC-01)
- Дунд: 4 (H-HC-15, H-HC-20; H-HC-08 хэсэгчилсэн, H-HC-17 хэсэгчилсэн ШИНЭ нэмэлт)
- Бага: 6 (H-HC-02, H-HC-12, H-HC-13, H-HC-16, H-HC-18; H-HC-09/11 хэсэгчилсэн)
- Давхардал (INDEX-д аль хэдийн бүртгэлтэй): H-HC-03, 04, 05, 06, 07, 10, 14(үндсэн), 19, мөн 08/09/11/17-ийн гол хэсэг.

