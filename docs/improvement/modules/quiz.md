# Модуль: quiz (Тест / Уралдаан / Дадлага / Заавал тест)

> Төлөв: БҮРЭН. Жагсаалтын 78 файл бүгд бүтнээр уншигдсан. Код/DB-д хүрээгүй. Гадаад: `src/app/(app)/(guarded)/layout.tsx`, `src/lib/storage/local.ts`, `Dockerfile`, `scripts/seed.ts`, `src/lib/default-roles.ts`.

## 1. Зорилго
Байгууллагын ажилтнуудад мэдлэг шалгах 4 горимтой тест хүргэнэ: **энгийн (standard)** хугацаатай шалгалт, **дадлага (practice)** хязгааргүй/шууд хариутай, **заавал (compliance)** тэнцтэл системийн хандалт /quiz руу хаагдах тест, **уралдаан (live)** SSE-ээр синхрон, хурдны оноотой тэмцээн. Нэгдсэн асуултын сан (ангилал, хүндрэл, зураг, Excel импорт), тайлан, PDF гэрчилгээ, compliance gate агуулна. Үгийн сүлжээ / Үг олдог модулийн карт, таб энд нэгдэж харагдана (бусад модуль).

## 2. Үйлдлүүд
- **Админ (quiz:manage):** ангилал CRUD/эрэмбэ/идэвхгүй болгох; асуулт CRUD, зураг хуулах, олноор устгах, Excel загвар/preview/commit импорт; тест үүсгэх/засах(ноорог)/нийтлэх/хаах/ноорог устгах; найрлага хүрэлцэх эсэх шалгах; live сесс үүсгэх/эхлүүлэх/лоббигоос хасах; live сессийн дэлгэрэнгүй тайлан.
- **Ажилтан:** "Миний тест" самбар (6 төрөл), тест эхлүүлэх/үргэлжлүүлэх/илгээх, дүн + (тохиргоотой бол) зөв хариулт харах, PDF гэрчилгээ татах, дадлага (шууд хариу + тайлбар), live лобби нэгдэх/гарах, асуултад хариулах, дүн/review, тайлан (өөрийн/нэгжийн/байгууллагын scope).

## 3. Бизнесийн дүрмүүд
| # | Дүрэм | Байршил |
|---|---|---|
| 1 | Асуулт: 2–6 хариулт, яг 1 зөв; оноо = хүндрэлээс (easy1/medium2/hard3) серверт тооцно | validators/quiz.ts:30-48; quiz-questions.ts:479-483; schema/quiz.ts:16-20 |
| 2 | Тест оноо = Σ зөв асуултын `quiz_questions.points` (одоогийн утга, snapshot биш); % = `Math.round(score/maxScore*100)`; maxScore=0 → 0%; passed = % ≥ passThreshold | quiz-take.ts:128-177 |
| 3 | Хугацаа: `startedAt + durationMinutes`; сервер `isExpired`; хугацаа дууссан бол submitAnswer татгалзаж attempt-ийг "expired" болгоно | quiz-take.ts:99-102,477-482,553 |
| 4 | Attempt эхлэх: (quizId,userId)-ийн `pg_advisory_xact_lock`; in_progress байвал resume (expired бол хаагаад шинэ); дууссан тоо ≥ maxAttempts → татгалзах (compliance хязгааргүй) | quiz-take.ts:333-374; quiz-practice.ts:166-180 |
| 5 | Асуулт сонгох: composition мөр бүрээр org+ангилал+хүндрэл+идэвхтэй, `ORDER BY random() LIMIT n`; attempt-д snapshot (quiz_attempt_questions); огт олдохгүй бол "noqs"; дутуу олдвол чимээгүй цөөн асуулттай | quiz-take.ts:377-398 |
| 6 | Зөв хариулт клиентэд attempt үргэлжилж байхад ХЭЗЭЭ Ч очихгүй (isCorrect/correctAnswerId зөвхөн `includeCorrect`); дүнд зөвхөн `resultVisibility="answers"` үед | quiz-take.ts:780-810,615-616; quiz-take-server.ts:53-66 |
| 7 | Audience: "all/units/positions/users" → `quiz_targets` SNAPSHOT (үүсгэх/засах үед, нийтлэхэд дахин тооцохгүй); live-д "all" динамик | quiz.ts:88-140,262-270; lib/quiz/audience.ts:19-52 |
| 8 | Standard: from<to шаардлагатай, durationMinutes ≥5 (≤480), passThreshold 1–100, maxAttempts 1–5; live/compliance "үргэлж нээлттэй" (now → 2099-12-31) | validators/quiz.ts:63-104; quiz.ts:233-236 |
| 9 | Compliance: complianceDueAt заавал ба ирээдүйд; publish-д composition + ≥1 тохирох идэвхтэй асуулт шаардана; gate = published ∧ target ∧ due<now ∧ тэнцсэн attempt байхгүй | validators/quiz.ts:85-93; quiz.ts:495-522; compliance-guard.ts:34-72 |
| 10 | Gate-аас чөлөөлөгдөх: `*`, `quiz:manage`, `organizations:update`; алдаа гарвал fail-open | compliance-guard.ts:15-19,69-71; (guarded)/layout.tsx:40-54 |
| 11 | quiz:take-only хэрэглэгч allowlist-ээс гадуур → /quiz | quiz-taker-guard.ts:20-24,51-63; (guarded)/layout.tsx:22-24 |
| 12 | Дадлага: хязгааргүй оролдлого, хариулмагц зөв/буруу+тайлбар; эхний хариулт түгжигдэнэ; passed үргэлж false; тайлан "practice" tab-д л | quiz-practice.ts:251-349,391-396 |
| 13 | Live оноо: зөв бол `round(1000*(1 - t/dur*0.5))` (500..1000), буруу 0; нэг асуултад 1 хариулт (UNIQUE); хугацаа сервер цагаар | quiz-live.ts:526-555; schema/quiz.ts:366 |
| 14 | Live оролцогчийн лимит (soft cap) advisory lock-той count→insert; host лимитэд хамаарахгүй | quiz-live.ts:269-293 |
| 15 | Лоббигоос гарах/хасах зөвхөн `lobby`; EXISTS(lobby) нөхцөлтэй DELETE (TOCTOU хамгаалалт); host-ыг хасах боломжгүй | quiz-live.ts:384-396,427-451 |
| 16 | Live хөтлөлт: tick 1 сек; asктив → question_result(5 сек) → дараагийн/finished; scheduled_start_at ирвэл лобби автоматаар эхэлнэ | live-quiz-tick.ts:17,55-248 |
| 17 | Excel импорт: ≤10MB, ≤500 мөр, magic bytes, хүндрэл alias, оноо серверээс, 2–6 хариулт, "Зөв дугаар"=баганын дугаар, commit дахин parse хийнэ; дубль зөвхөн анхааруулга | quiz-import.ts:18-30,114-183; import-parse.ts:7-15,96-168 |
| 18 | Зураг: ≤10MB, jpeg/png/webp/gif, magic bytes, `quiz/{orgId}` хавтас | quiz-upload.ts:7-44 |
| 19 | Асуулт устгах: бөөнөөр устгахад ашиглагдсан (attempt/live) асуултыг алгасна, SAVEPOINT/23503; нэгээр устгахад шалгахгүй | quiz-questions.ts:738-806,654-700 |
| 20 | Ангилал устгах: асуулттай эсвэл crossword асуулттай бол татгалзана | quiz-questions.ts:266-288 |
| 21 | Тайлан scope: `hr:read`/`*` org; `hr:read:unit` нэгж(+дэд, зөвхөн primary unit); бусад self | quiz-report.ts:36-71 |
| 22 | Тайланд зөвхөн submitted/expired, mode шүүлттэй (standard ба live оноог хольдоггүй) | quiz-report.ts:209-220,913-919 |
| 23 | Live avg per question = AVG(totalScore / GREATEST(qcount − joinedAtQuestionIndex,1)); "топ" зөвхөн ≥2 уралдаан | quiz-report.ts:604-606,772-786 |

## 4. Төлөвийн шилжилт
| Объект | Шилжилт | Хэн / нөхцөл | Байршил |
|---|---|---|---|
| quiz.status | draft → published | quiz:manage; compliance бол composition+асуулт шаардана | quiz.ts:479-567 |
| | draft/published → closed | quiz:manage (ноорогийг ч хаана — зөрчил) | quiz.ts:571-606 |
| | draft → (устгал) | quiz:manage, зөвхөн draft | quiz.ts:610-641 |
| quiz засах | зөвхөн draft | | quiz.ts:332,401 |
| attempt.status | in_progress → submitted | эзэн; хугацаанд | quiz-take.ts:553-557 |
| | in_progress → expired | submitAttempt (хугацаа дууссан) / submitAnswer / startAttempt resume | quiz-take.ts:351,479,553 |
| | in_progress → submitted (practice) | finishPracticeAttempt | quiz-practice.ts:391-396 |
| live_session.status | lobby → active | quiz:manage (startLiveSession) эсвэл tick scheduled | quiz-live.ts:340-364; tick:97-118,226-248 |
| | active → question_result | tick, хугацаа дуусмагц | tick:122-170 |
| | question_result → active (дараагийн) / finished | tick, 5 сек дараа | tick:174-222 |

## 5. Файлууд
- **Routes (app):** `quiz/page.tsx` (Миний тест); `quiz/[id]/take`; `quiz/practice/[id]/take`; `quiz/attempts/[id]`; `quiz/bank`; `quiz/manage`, `manage/new`, `manage/[id]`, `manage/[id]/edit`, `manage/live/new`; `quiz/live/[sessionId]`; `quiz/report`.
- **API routes:** `api/quiz/[attemptId]/certificate/route.ts`, `api/quiz/import-template/route.ts`, `api/quiz/live/[sessionId]/stream/route.ts` (SSE).
- **Components:** `_components/My*List/MyQuizBoard`; take: `QuizTakeClient`, `PracticeTakeClient`; result: `AttemptResultClient`, `CertificateButton`; bank: `QuizBankClient`, `QuestionFormDialog`, `CategoryManager`, `ImportQuestionsDialog`, `QuizImageUpload`, `DeleteQuestionButton`; live: `LiveQuizClient`, `LobbyView`, `QuestionView`, `QuestionResultView`, `FinishedView`, `Category/DifficultyBadge`; manage: `QuizForm`, `CompositionBuilder`, `QuizManageClient`, `QuizDetailClient`, `LiveSessionForm`; report: 15 файл (`QuizReportClient`, `QuizCombinedTab`, `QuizLiveTab`, `QuizModeTab`, chart-ууд, `LiveSessionDetailDialog` г.м.).
- **Actions:** `server/actions/quiz.ts`, `quiz-questions.ts`, `quiz-take.ts`, `quiz-take-server.ts` (RSC helper), `quiz-practice.ts`, `quiz-live.ts`, `quiz-import.ts`, `quiz-upload.ts`, `quiz-report.ts`.
- **Validators:** `lib/validators/quiz.ts`. **Schema:** `db/schema/quiz.ts`.
- **Lib:** `compliance-guard.ts`, `quiz-taker-guard.ts`, `live-quiz-tick.ts`, `live-quiz-emitter.ts`, `live-quiz-queries.ts`, `quiz/audience.ts`, `quiz/import-parse.ts`.
- **Scripts:** `scripts/cleanup-quiz-instances.ts`.

## 6. Өгөгдлийн хүснэгтүүд (schema/quiz.ts)
Бүгд `organization_id` (FK organizations CASCADE) агуулна. RLS байхгүй (төслийн хэмжээнд).
| Хүснэгт | Гол багана / FK / unique |
|---|---|
| quiz_categories | name, sort_order, is_active; unique(org,name) БАЙХГҮЙ (:24-40) |
| quiz_questions | category_id→categories RESTRICT, difficulty, points, explanation, image_url, is_active, created_by→users RESTRICT |
| quiz_answers | question_id→questions CASCADE, is_correct; "яг 1 зөв" зөвхөн app-д (:69) |
| quizzes | mode, status, audience_type, available_from/to, duration_minutes, pass_threshold, max_attempts, result_visibility, certificate_enabled, compliance_due_at, live_start_type, live_scheduled_at |
| quiz_composition | quiz_id CASCADE, category_id RESTRICT, difficulty, question_count |
| quiz_targets | quiz_id CASCADE, user_id CASCADE, UNIQUE(quiz,user) |
| quiz_attempts | quiz/user CASCADE, attempt_number, score/max_score/percentage (integer), passed, status; unique/partial-unique in_progress БАЙХГҮЙ |
| quiz_attempt_questions | attempt CASCADE, question RESTRICT, selected_answer_id (FK-гүй :236), is_correct, points_earned |
| live_sessions | quiz CASCADE, status, participant_limit, host_plays, scheduled_start_at, current_question_index, question_started_at, created_by RESTRICT |
| live_session_questions | session CASCADE, question RESTRICT, sort_order, duration_seconds |
| live_participants | UNIQUE(session,user), total_score, joined_at_question_index |
| live_answers | UNIQUE(session,participant,question), selected_answer_id (FK-гүй :359), answer_time_ms, score |

## 7. Server action / API route
Бүх action `getSessionOrgId()`-ээр org авч бичлэгийг org-оор шүүнэ (клиентийн orgId хэрэглэхгүй). `db.transaction` = тэмдэглэсэн.
| Action | Эрх | Тэмдэглэл |
|---|---|---|
| quiz.ts: createQuiz / updateQuiz / publishQuiz / closeQuiz / deleteQuizDraft / getQuizzes / getQuizDetail / getQuizForEdit / checkCompositionFeasibility / getQuestionsForLivePicker / getTargetOptions | quiz:manage | create/update: transaction; revalidate `/quiz/manage`,`/quiz`; audit; publish notify |
| quiz-questions.ts: get/create/update/toggle/delete Category, reorder; getQuestions, getQuestionDetail, create/update/toggle/delete/bulkDelete Question, getQuestionStats | quiz:manage | create/update/bulk: transaction; audit; revalidate `/quiz/bank` |
| quiz-take.ts: getMyQuizzes, startAttempt, submitAnswer, submitAttempt, getAttemptResult, getMyComplianceQuizzes | requireSession (тусгай эрхгүй) | startAttempt transaction+advisory lock; submitAttempt transaction |
| quiz-practice.ts: getMyPracticeQuizzes, startPracticeAttempt, submitPracticeAnswer, finishPracticeAttempt | requireSession | start: transaction+lock; бусад transaction-гүй |
| quiz-live.ts: createLiveSession | quiz:manage | transaction; notify; tick эхлүүлнэ |
| joinLiveSession / leaveLiveSession / submitLiveAnswer / getLiveSessionState / getLiveLeaderboard / getLiveReview / getMyLiveSessions | requireSession (+audience шалгалт зөвхөн join) | join: лимиттэй бол advisory lock |
| startLiveSession / getActiveLiveSessionsForQuiz | quiz:manage | |
| removeParticipant | host (createdBy) эсвэл quiz:manage | audit |
| quiz-import.ts: previewQuizImport, commitQuizImport | quiz:manage | commit: transaction |
| quiz-upload.ts: uploadQuizImage | quiz:manage | |
| quiz-report.ts: getQuizReport, getLiveQuizReport, getQuizModeReport, getQuizTabAvailability | requireSession + scope | scope тооцно |
| getLiveSessionDetail | quiz:manage | |
| GET /api/quiz/[attemptId]/certificate | session, attempt-ийн эзэн, passed, certificate_enabled | JSON буцаана, PDF клиентэд |
| GET /api/quiz/import-template | quiz:manage | exceljs, `guardCell` |
| GET /api/quiz/live/[sessionId]/stream | session + org + participant | initial `session_state` + emitter |

## 8. Background / SSE / lazy
- **Tick** (`live-quiz-tick.ts`): global `setInterval` 1 сек, reentrancy guard (5 сек stale), `checkScheduledStarts` + active/question_result шилжилт, lobby/active/question_result сесс байхгүй бол өөрөө зогсоно (:28-93). Зөвхөн `createLiveSession`/`startLiveSession` эхлүүлнэ (quiz-live.ts:169,357).
- **SSE emitter** in-memory Map (sessionId→userId→controllers), single instance (live-quiz-emitter.ts:1-74); keepalive 15 сек (stream/route.ts:75-78); client watchdog 3 сек (LiveQuizClient.tsx:282-292) forward-only DB sync.
- **Lazy:** attempt-ийн дуусах хугацаа зөвхөн action дуудахад шалгагдана (cron байхгүй) — expired in_progress attempt-ыг хаах sweep байхгүй. Compliance gate хүсэлт бүрт (react `cache()`).

## 9. Мэдэгдэл
- `publishQuiz` → audience бүрт `type: quiz|quiz_live`, "Шинэ тест/уралдаан", link `/quiz` (quiz.ts:543-559).
- `createLiveSession` → audience-д "Уралдаан эхэлж байна/товлогдлоо", link `/quiz/live/{id}` (quiz-live.ts:173-193).
- Хасагдсан/нэгдсэн: зөвхөн SSE (`participant_joined/left`, `you_were_removed`) — DB мэдэгдэл биш.
- Compliance хугацаа дөхөх/хэтрэх, тэнцсэн/унасан, гэрчилгээ → мэдэгдэл БАЙХГҮЙ. Конвенци (actor нэр агуулах) биелээгүй: body-д нэр алга.

## 10. Үүрэг бүрийн эрх
| Үйлдэл | super-admin | org-admin | quiz:manage custom | HR/нэгж удирдлага | Энгийн ажилтан | Тест өгөгч (quiz:take-only) |
|---|---|---|---|---|---|---|
| Сан/тест удирдах, live үүсгэх/эхлүүлэх | ✔ | ✔ (quiz:manage авто) | ✔ | ✘ | ✘ | ✘ (route allowlist `/quiz/*` нээлттэй ч action requirePermission хаана) |
| Тест өгөх/дадлага/live | ✔ | ✔ | ✔ | ✔ (target бол) | ✔ (target бол) | ✔ |
| Compliance gate хаагдах | ✘ (`*`) | ✘ | ✘ | ✔ хаагдана | ✔ хаагдана | ✔ (/quiz дотор л) |
| Тайлан org / unit / self | org | org (hr:read) | self (hr:read байхгүй бол) | unit (hr:read:unit) | self | self |
| Live session дэлгэрэнгүй | ✔ | ✔ | ✔ | ✘ | ✘ | ✘ |
| Хасагдах (removeParticipant) | host/manage | host/manage | host/manage | host | host | host |
Анхаар: `/quiz/manage`, `/quiz/bank`, `/quiz/report` нь "/quiz/" угтвараар quiz:take-only allowlist-д орно; хуудас бүр өөрийн requirePermission-тэй (bank/page.tsx:8-11, manage/page.tsx:12-16) — report/page.tsx зөвхөн scope-оор.

## 11. Хэрэглэгчийн урсгал
**A. Энгийн тест.** /quiz → MyQuizBoard (getMyQuizzes: quiz_targets ∩ published ∩ mode=standard) → "Эхлүүлэх" → `startAttempt` (published/цонх/target шалгана → transaction+lock → in_progress шалгалт → maxAttempts → random асуулт → attempt+questions insert) → `/quiz/{id}/take?a=…` (page: эзэн+in_progress шалгана, loadAttemptForTake — isCorrect-гүй) → хариулт бүр `submitAnswer` (optimistic, алдаа бол revert) → "Дуусгах" ConfirmDialog → `submitAttempt` (finalizeAttempt: оноо/passed) → `/quiz/attempts/{id}` (getAttemptResult; certificate товч passed+enabled үед).
**B. Дадлага.** startPracticeAttempt → /quiz/practice/{id}/take → submitPracticeAnswer (шууд зөв/буруу+тайлбар, түгжинэ) → finishPracticeAttempt → дүн + "Дахин эхлэх".
**C. Compliance.** Админ mode=compliance + due → publish → target-д мэдэгдэл → due хэтэрч тэнцээгүй бол (guarded)/layout бүх хуудсыг /quiz руу redirect → ажилтан тест өгч тэнцмэгц gate суларна (дараагийн хүсэлтээс).
**D. Live.** Админ QuizForm(mode=live) → createQuiz→publishQuiz→createLiveSession (3 тусдаа дуудлага) → /quiz/live/{id}: page.tsx auto-join (host+hostPlays=false бол үгүй) → SSE session_state → host "Эхлүүлэх" → tick асуулт бүрийг эргүүлнэ → `submitLiveAnswer` → question_result (5 сек) → finished → FinishedView + getLiveReview.
**E. Excel импорт.** Загвар татах → файл сонгоход preview (parse, алдаа, шинэ ангилал, дубль) → commit (дахин parse + transaction insert).

## 12. Хуудаснууд
| Route | Зорилго | Харагдах | Орох зам |
|---|---|---|---|
| /quiz | Миний тест (live/compliance/standard/practice/crossword/wordsearch, шүүлт) | бүгд | sidebar |
| /quiz/[id]/take?a= | Тест өгөх (таймер, дот навигац) | эзэн | Эхлүүлэх/Үргэлжлүүлэх |
| /quiz/practice/[id]/take?a= | Дадлага | эзэн | PracticeCard |
| /quiz/attempts/[id] | Дүн, review, гэрчилгээ | эзэн | submit дараа, Compliance карт |
| /quiz/live/[sessionId] | Лобби/асуулт/дүн/эцсийн | org-ийн хэрэглэгч (join шалгана) | карт, мэдэгдэл link |
| /quiz/bank | Асуултын сан | quiz:manage | sidebar |
| /quiz/manage, /new, /[id], /[id]/edit, /live/new | Тест удирдах | quiz:manage | sidebar |
| /quiz/report | Тайлан (7 таб) | бүгд (scope) | /quiz "Тайлан" товч |

## 13. Бусад модультай хамаарал
crossword / wordsearch (карт, тайлан таб, `crosswordQuestions.categoryId` ангилал устгалт, report tables импорт); RBAC (`quiz:manage`, `quiz:take`, `hr:read[:unit]`, `organizations:update`); notify, audit (`writeAuditLog`), storage (`privateStorage`), users/userOrgUnits/positions/orgUnits (audience), proxy.ts (`x-pathname` gate), sidebar (quiz-taker/compliance collapse), `AudienceSelector`, `format.ts`.

## 14. Хэрэгжилтийн байдал
- **Бүрэн:** асуултын сан, standard/practice/compliance, live (lobby→finished, soft cap, kick, scheduled), Excel импорт, тайлан, PDF гэрчилгээ (клиент), gate.
- **Дутуу:** attempt-ийн expired sweep; compliance мэдэгдэл; тестийн засвар (published бол огт); live host-observer SSE; "all" audience standard/compliance-д динамик биш; `MyQuizList`/`MyComplianceList`/`MyPracticeList`/`MyLiveSessionList`/`MyCrosswordList`/`MyWordSearchList` default wrapper-ууд MyQuizBoard-д ашиглагдахгүй (Card-ууд л) — dead code.
- **Ажиллахгүй:** `/quiz/{id}/result` холбоос 404 (MyQuizList.tsx:121); expired in_progress attempt нээхэд overlay гацна (§15 #1).

## 15. Анзаарсан асуудлууд
Ач холбогдол: **Ноцтой / Дунд / Бага**.

| # | Ач | Асуудал, байршил, яагаад | Давтах зам |
|---|---|---|---|
| 1 | **Ноцтой** (lockout) | Хугацаа дууссан in_progress attempt хаагддаггүй. `QuizTakeClient.tsx:40-41` `expired` эхний утгаа true болгож, `:68-69` effect эрт буцна → `doAutoSubmit` дуудагдахгүй, overlay "автоматаар илгээгдэж байна" мөнхөд. `take/page.tsx:43-58` expired эсэхийг шалгахгүй. `MyComplianceList.tsx:97-115` inProgressAttemptId байвал зөвхөн "Үргэлжлүүлэх" (Эхлүүлэх нуугдана) → шинэ attempt үүсгэж чадахгүй; gate `/quiz` руу хязгаарлах тул ажилтан системд хандахгүй. | Compliance (due хэтэрсэн) тест эхлүүлж browser хаа → duration өнгөрөөд /quiz → Үргэлжлүүлэх. Standard-д ч адил (оролдлого тоолуулж хаагдахгүй). Засах: take page-д expired бол `submitAttempt` дуудах / sweep. |
| 2 | **Ноцтой** (path traversal) | `quiz-questions.ts:24-34` `deleteStorageFile(url)` `/uploads/`-ын дараахь key-г шалгалтгүй `privateStorage.deleteFile`-д дамжуулна; `lib/storage/local.ts:44-49` `path.join(baseDir,key)` + `unlink` — `..` хамгаалалтгүй. `imageUrl` нь клиентийн дурын string (validators/quiz.ts:24,33, зөвхөн ≤500). `updateQuestion`:594-598, `deleteQuestion`:680-682, bulk:808-814 устгах/солих үед дуудна. | quiz:manage хэрэглэгч imageUrl=`/uploads/../../x`/өөр org-ийн `/uploads/quiz/<otherOrg>/…` тавьж асуулт хадгалаад устга → гадаад/бусад org-ийн файл устна (Шалгах: baseDir-ийн яг зам; local.ts зөвхөн уншсан). |
| 3 | **Ноцтой** (хууран мэхлэлт) | `getLiveReview` (quiz-live.ts:666-741) session-ийн төлөв шалгахгүй; participant бол тэмцээн явж байхад БҮХ асуултын зөв хариултын текстийг (`correctAnswerText`) авна. | Нэгдээд active үед `getLiveReview(sessionId)` server action дуудах. |
| 4 | **Ноцтой** (найдвартай байдал) | `ensureLiveQuizTickRunning` зөвхөн create/start-аас (quiz-live.ts:169,357; live-quiz-tick.ts:28-43). Сервер/контейнер restart болбол active, question_result, scheduled lobby сесс гацна — SSE route/page tick эхлүүлэхгүй, global state алдагдана. | Live явж байхад `docker restart taskflow-app`; эсвэл scheduled_start_at дөхөхөд restart. |
| 5 | **Ноцтой** | `updateQuestion` (quiz-questions.ts:580-591) хариултыг DELETE+INSERT (шинэ id). `selected_answer_id` FK-гүй (schema:236,359) → явж буй attempt-ийн сонгосон хариулт хуучин id болж `finalizeAttempt` (quiz-take.ts:168) бүгдийг буруу гэж тооцно; хуучин attempt-ийн review-д сонгосон хариулт алдагдана; points (`:128-138`) одоогийн утгаар тооцогдоно. | Хүн тест өгч байхад админ тухайн асуултыг засах. |
| 6 | **Дунд** | `quiz-take.ts:176-177` Math.round: 79.5%→80 тэнцнэ; `percentage` integer (мэдээлэл алдагдана). | threshold 80, 159/200 оноо. |
| 7 | **Дунд** | Audience snapshot: "all" ч гэсэн quiz_targets-д (quiz.ts:218-270); standard/practice/compliance зөвхөн snapshot ашиглана (quiz-take.ts:203-212,309-314; quiz-practice.ts:48-56,146-151; compliance-guard.ts:55-58); нийтлэхэд дахин resolve хийхгүй (quiz.ts:479-567). Шинэ ажилтан compliance gate-д орохгүй/тестийг харахгүй. | Compliance үүсгэсний дараа ажилтан бүртгэх. |
| 8 | **Дунд** | Compliance lockout эрсдэл: publish зөвхөн нийт асуулт >0 шалгана (quiz.ts:495-522) — composition бүрийн questionCount хүрэлцэх эсэхгүй; дараа нь асуултуудыг идэвхгүй болговол startAttempt "noqs" (quiz-take.ts:398) → тэнцэх боломжгүй, gate нээгдэхгүй. Custom role-той (quiz:manage/organizations:update-гүй) удирдлага хаагдана (compliance-guard.ts:15-19). Gate-д "админ гараар чөлөөлөх/override" байхгүй; гарц нь closeQuiz л. | Compliance-ийн ангиллын асуултуудыг идэвхгүй болгох. |
| 9 | **Дунд** | `submitAnswer` (quiz-take.ts:441-504): answerId асуултынх эсэхийг шалгахгүй; status шалгалт→UPDATE (TOCTOU), UPDATE-д `status='in_progress'` нөхцөл байхгүй → finalize-тай зэрэгцвэл is_correct/selected зөрнө. `finalizeAttempt` UPDATE (quiz-take.ts:179-188) status guard-гүй, `Promise.all` нэг tx connection дээр. Давхар submit хоёр удаа оноолно. | Хоёр tab-аас зэрэг илгээх. |
| 10 | **Дунд** | `getAttemptResult` (quiz-take.ts:615-616) resultVisibility="answers" үед оролдлого үлдсэн ч зөв хариулт ил → дараагийн оролдлогод хариулт мэдэгдэнэ. | maxAttempts=2, 1-р оролдлогын дараа review. |
| 11 | **Дунд** (XSS) | `CertificateButton.tsx:45-65` orgName/userName/quizTitle-ийг escape-гүй `innerHTML`-д хийнэ (quizTitle админы оруулсан → татагч бүрийн browser-т). `:37-41` шууд өнгө (#fff, #1a365d). Гэрчилгээний дугаар/баталгаажуулалт байхгүй. | Тестийн нэрэнд `<img src=x onerror=…>`. |
| 12 | **Дунд** | `getLiveSessionState` (quiz-live.ts:596-618) org шалгалттай ч participant/audience шалгахгүй → org-ийн хэн ч дурын сессийн идэвхтэй асуулт, оролцогчдыг харна. Question payload `explanation` агуулна (live-quiz-queries.ts:167-198; tick:203,215-221) → хариулт задруулж болно. | Өөр хэрэглэгчийн sessionId-аар дуудах. |
| 13 | **Дунд** | `createLiveSession` идэвхтэй сесс давхардал шалгалт lock/unique-гүй (quiz-live.ts:90-98); manual асуулт давхардсан ID зөвшөөрнө (:129-139) → live_answers UNIQUE хаана. | Хоёр admin зэрэг. |
| 14 | **Дунд** | Tick: UPDATE-ийн нөлөөлсөн мөр шалгахгүй emit (tick:158-169,232-247); `doStartSession` manual+scheduled зэрэг эхлэхэд давхар `question_started`; answer insert ба question_result snapshot хооронд хариулт leaderboard-аас алдагдана (tick:135-169). | Scheduled цаг дээр "Эхлүүлэх" дарах. |
| 15 | **Дунд** | Host observer (`hostPlays=false`): participant биш → SSE 403 (stream/route.ts:41-52, EventSource дахин холбогдохгүй), зөвхөн 3 сек watchdog; QuestionView host-д хариулах товч харуулж "нэгдээгүй" алдаа. Мөн GET render дотор `joinLiveSession` (page.tsx:39-44). | hostPlays=false-ээр сесс. |
| 16 | **Дунд** | `closeQuiz` (quiz.ts:571-606) ноорог тестийг хаана; compliance-ийг хаавал бүх gate суларна (зориуд эсэх тодорхойгүй); live сессийг хаахгүй. | |
| 17 | **Дунд** | Composition `categoryId` org-д хамаарах эсэх шалгахгүй (quiz.ts:250-259,436-447); `checkCompositionFeasibility` catNames query org-шүүлтгүй (:178-181). | |
| 18 | **Дунд** | `deleteQuestion` ашиглагдсан эсэхийг шалгахгүй (quiz-questions.ts:654-677) → FK restrict throw "Асуулт устгахад алдаа" (bulk шалгадаг — зөрчил). | Attempt-д орсон асуулт устгах. |
| 19 | **Дунд** | Импорт: autoCreate ангилал unique-гүй (quiz-import.ts:132-149; schema:24-40) зэрэг импортод давхардана; zip-bomb хамгаалалт зөвхөн 10MB (quiz-import.ts:18,45); `xlsx` (SheetJS) untrusted файлыг parse. | |
| 20 | **Дунд** | `quiz-report.ts:192-202,909-911` `::date` DB session timezone-оор (UTC+8 өдөр зөрнө — Шалгах: Postgres timezone); expired (хариулаагүй) attempt дундажид орно (:212,916). | |
| 21 | **Дунд** | `leaderboard` tie-break үгүй, rank=index+1 (live-quiz-queries.ts:144-146,155) — `getMyLiveSessions` competition rank (quiz-live.ts:852-856)-тай зөрнө. | Тэнцүү оноо. |
| 22 | **Дунд** | `QuizBankClient.tsx:83-85,229` + `DeleteQuestionButton.tsx:36-41` устгасны дараа `questions` local state refresh хийхгүй. `QuestionFormDialog.tsx:156` идэвхгүй ангилалтай асуулт засахад select хоосон. | Асуулт устгах. |
| 23 | **Дунд** | Тест createQuiz→publishQuiz→createLiveSession тусдаа (QuizForm.tsx:268-332): сесс амжилтгүй бол тест published, сессгүй үлдэнэ (transaction-гүй). | Асуулт хүрэлцэхгүй random. |
| 24 | Бага | `startLiveSession` дотоод `err.message` ("No questions in session") хэрэглэгчид (quiz-live.ts:360-362). | |
| 25 | Бага | `getActiveLiveSessionsForQuiz` N+1 (quiz-live.ts:908-926). | |
| 26 | Бага | `startAttempt` composition дутуу асуулттай чимээгүй (quiz-take.ts:380-396); `submitPracticeAnswer` TOCTOU "эхний хариулт эцсийнх" (quiz-practice.ts:308-340); practice-д availability/хугацаа submit-д шалгахгүй. | |
| 27 | Бага | `MyQuizList.tsx:121` `/quiz/${id}/result` route байхгүй (404); typo "Хугацаа дуусаа" (QuizTakeClient.tsx:291); `bg-white` (:225); `good>=80` hard-code (PracticeTakeClient.tsx:80). | |
| 28 | Бага | Шууд өнгө: live бүх харагдац (`bg-white/10`, `text-white`, `from-violet-950`, `#f87171` — QuestionView.tsx:83,100-103), chart-ууд hex (`#6366f1`, `#334155`… report/_components/*Chart.tsx), CertificateButton. Dark: байгаа ч token биш. | |
| 29 | Бага | `QuestionFormDialog.tsx:262` placeholder "Үе 2-т үр дүнд харуулна" (dev текст); live UI-д англи үг "Lobby", `"Сесс lobby төлөвт байх ёстой."` (quiz-live.ts:354). | |
| 30 | Бага | Мэдэгдэл конвенци: actor нэр байхгүй (quiz.ts:553-554); compliance сануулга/үр дүнгийн мэдэгдэл байхгүй. | |
| 31 | Бага | `scripts/cleanup-quiz-instances.ts:40-135` org шүүлтгүй БҮХ org-ийн тест/attempt/live устгана; `--confirm`-д асуулгүй; prod DB-ээс хамгаалах env guard алга. | |
| 32 | Бага | `QuizReportClient.tsx` NUL byte агуулсан гэж Read tool анхааруулсан (encoding/trailing NUL) — шалгах. | |
| 33 | Бага | `quiz-taker-guard.ts:53` `/quiz/` угтвар — manage/bank/report-д route-level гарц; хуудас бүр өөрийн эрхээр хамгаалагдсан тул одоогоор эрсдэл бага. | |
| 34 | Бага | attempt сонгох `random()` full-scan; индекс `quiz_attempts(user_id)` байхгүй (200 хэрэглэгчид асуудалгүй). Тайлан 9 зэрэгцээ query, хуудаслалтгүй (live detail 1000). | |
| 35 | Бага | Datetime-local string `new Date(str)` серверийн TZ-ээр (quiz.ts:234-244, quiz-live.ts:79, validators/quiz.ts:92); Dockerfile:42 `TZ=Asia/Ulaanbaatar` тул prod-д зөв, dev/өөр орчинд 8 цагийн зөрүү. | |

## 16. Уншсан файлууд
- [x] scripts/cleanup-quiz-instances.ts
- [x] src/app/(app)/(guarded)/quiz/[id]/take/_components/QuizTakeClient.tsx
- [x] src/app/(app)/(guarded)/quiz/[id]/take/page.tsx
- [x] src/app/(app)/(guarded)/quiz/_components/MyComplianceList.tsx
- [x] src/app/(app)/(guarded)/quiz/_components/MyCrosswordList.tsx
- [x] src/app/(app)/(guarded)/quiz/_components/MyLiveSessionList.tsx
- [x] src/app/(app)/(guarded)/quiz/_components/MyPracticeList.tsx
- [x] src/app/(app)/(guarded)/quiz/_components/MyQuizBoard.tsx
- [x] src/app/(app)/(guarded)/quiz/_components/MyQuizList.tsx
- [x] src/app/(app)/(guarded)/quiz/_components/MyWordSearchList.tsx
- [x] src/app/(app)/(guarded)/quiz/attempts/[id]/_components/AttemptResultClient.tsx
- [x] src/app/(app)/(guarded)/quiz/attempts/[id]/_components/CertificateButton.tsx
- [x] src/app/(app)/(guarded)/quiz/attempts/[id]/page.tsx
- [x] src/app/(app)/(guarded)/quiz/bank/_components/CategoryManager.tsx
- [x] src/app/(app)/(guarded)/quiz/bank/_components/DeleteQuestionButton.tsx
- [x] src/app/(app)/(guarded)/quiz/bank/_components/ImportQuestionsDialog.tsx
- [x] src/app/(app)/(guarded)/quiz/bank/_components/QuestionFormDialog.tsx
- [x] src/app/(app)/(guarded)/quiz/bank/_components/QuizBankClient.tsx
- [x] src/app/(app)/(guarded)/quiz/bank/_components/QuizImageUpload.tsx
- [x] src/app/(app)/(guarded)/quiz/bank/loading.tsx
- [x] src/app/(app)/(guarded)/quiz/bank/page.tsx
- [x] src/app/(app)/(guarded)/quiz/live/[sessionId]/_components/CategoryBadge.tsx
- [x] src/app/(app)/(guarded)/quiz/live/[sessionId]/_components/DifficultyBadge.tsx
- [x] src/app/(app)/(guarded)/quiz/live/[sessionId]/_components/FinishedView.tsx
- [x] src/app/(app)/(guarded)/quiz/live/[sessionId]/_components/LiveQuizClient.tsx
- [x] src/app/(app)/(guarded)/quiz/live/[sessionId]/_components/LobbyView.tsx
- [x] src/app/(app)/(guarded)/quiz/live/[sessionId]/_components/QuestionResultView.tsx
- [x] src/app/(app)/(guarded)/quiz/live/[sessionId]/_components/QuestionView.tsx
- [x] src/app/(app)/(guarded)/quiz/live/[sessionId]/page.tsx
- [x] src/app/(app)/(guarded)/quiz/manage/[id]/_components/QuizDetailClient.tsx
- [x] src/app/(app)/(guarded)/quiz/manage/[id]/edit/page.tsx
- [x] src/app/(app)/(guarded)/quiz/manage/[id]/page.tsx
- [x] src/app/(app)/(guarded)/quiz/manage/_components/QuizManageClient.tsx
- [x] src/app/(app)/(guarded)/quiz/manage/live/new/_components/LiveSessionForm.tsx
- [x] src/app/(app)/(guarded)/quiz/manage/live/new/page.tsx
- [x] src/app/(app)/(guarded)/quiz/manage/new/_components/CompositionBuilder.tsx
- [x] src/app/(app)/(guarded)/quiz/manage/new/_components/QuizForm.tsx
- [x] src/app/(app)/(guarded)/quiz/manage/new/page.tsx
- [x] src/app/(app)/(guarded)/quiz/manage/page.tsx
- [x] src/app/(app)/(guarded)/quiz/page.tsx
- [x] src/app/(app)/(guarded)/quiz/practice/[id]/take/_components/PracticeTakeClient.tsx
- [x] src/app/(app)/(guarded)/quiz/practice/[id]/take/page.tsx
- [x] src/app/(app)/(guarded)/quiz/report/_components/LiveSessionDetailDialog.tsx
- [x] src/app/(app)/(guarded)/quiz/report/_components/QuizCategoryChart.tsx
- [x] src/app/(app)/(guarded)/quiz/report/_components/QuizCombinedTab.tsx
- [x] src/app/(app)/(guarded)/quiz/report/_components/QuizCrosswordTab.tsx
- [x] src/app/(app)/(guarded)/quiz/report/_components/QuizLiveSection.tsx
- [x] src/app/(app)/(guarded)/quiz/report/_components/QuizLiveTab.tsx
- [x] src/app/(app)/(guarded)/quiz/report/_components/QuizLiveTrendChart.tsx
- [x] src/app/(app)/(guarded)/quiz/report/_components/QuizMetricCards.tsx
- [x] src/app/(app)/(guarded)/quiz/report/_components/QuizModeTab.tsx
- [x] src/app/(app)/(guarded)/quiz/report/_components/QuizReportClient.tsx
- [x] src/app/(app)/(guarded)/quiz/report/_components/QuizResultChart.tsx
- [x] src/app/(app)/(guarded)/quiz/report/_components/QuizStandardSection.tsx
- [x] src/app/(app)/(guarded)/quiz/report/_components/QuizTrendChart.tsx
- [x] src/app/(app)/(guarded)/quiz/report/_components/QuizWordSearchTab.tsx
- [x] src/app/(app)/(guarded)/quiz/report/page.tsx
- [x] src/app/api/quiz/[attemptId]/certificate/route.ts
- [x] src/app/api/quiz/import-template/route.ts
- [x] src/app/api/quiz/live/[sessionId]/stream/route.ts
- [x] src/db/schema/quiz.ts
- [x] src/lib/compliance-guard.ts
- [x] src/lib/live-quiz-emitter.ts
- [x] src/lib/live-quiz-queries.ts
- [x] src/lib/live-quiz-tick.ts
- [x] src/lib/quiz-taker-guard.ts
- [x] src/lib/quiz/audience.ts
- [x] src/lib/quiz/import-parse.ts
- [x] src/lib/validators/quiz.ts
- [x] src/server/actions/quiz-import.ts
- [x] src/server/actions/quiz-live.ts
- [x] src/server/actions/quiz-practice.ts
- [x] src/server/actions/quiz-questions.ts
- [x] src/server/actions/quiz-report.ts
- [x] src/server/actions/quiz-take-server.ts
- [x] src/server/actions/quiz-take.ts
- [x] src/server/actions/quiz-upload.ts
- [x] src/server/actions/quiz.ts

**Холбогдох гадаад файл (зөвхөн хэсэгчлэн/grep):** `src/app/(app)/(guarded)/layout.tsx` (бүтэн), `src/lib/storage/local.ts` (deleteFile), `Dockerfile`/`docker-compose.yml` (TZ), `scripts/seed.ts` + `src/lib/default-roles.ts` (quiz эрх, grep).

Нийт: 78 / 78 `[x]`, `[~]` 0.
